import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CreateJobResponseSchema,
  JobResultResponseSchema,
  JobStatusResponseSchema,
  SPLAT_LIMITS,
} from '../../shared/splatJobs';
import { INSTALL_ID, JOB_ID, mockFetch, call, fakeLimiter, fakeQuota, jsonResponse, makeEnv } from './helpers';

const VIDEO = 'fake-video-bytes';

beforeAll(() => {
  vi.stubGlobal(
    'FixedLengthStream',
    class extends TransformStream<Uint8Array, Uint8Array> {
      constructor(_expectedLength: number) {
        super();
      }
    },
  );
});

function splatEnv(overrides: Parameters<typeof makeEnv>[0] = {}) {
  return makeEnv({ KIRI_API_KEY: 'kiri-test-key', ...overrides });
}

function createRequest(headers: Record<string, string> = {}, body: string = VIDEO): Request {
  return new Request('https://worker.test/v1/splats', {
    method: 'POST',
    headers: {
      'content-type': 'video/mp4',
      'content-length': String(body.length),
      'x-install-id': INSTALL_ID,
      'cf-connecting-ip': '203.0.113.7',
      ...headers,
    },
    body,
  });
}

function getRequest(path: string, headers: Record<string, string> = { 'x-install-id': INSTALL_ID }): Request {
  return new Request(`https://worker.test${path}`, { headers });
}

async function parsed(response: Response) {
  return { status: response.status, body: (await response.json()) as Record<string, any> };
}

describe('splat endpoints without a KIRI key', () => {
  it.each([
    ['create', () => createRequest()],
    ['status', () => getRequest(`/v1/splats/${JOB_ID}`)],
    ['result', () => getRequest(`/v1/splats/${JOB_ID}/result`)],
  ])('%s returns 503 splat_service_unconfigured', async (_name, request) => {
    const result = await parsed(await call(request(), makeEnv()));
    expect(result.status).toBe(503);
    expect(result.body.error.code).toBe('splat_service_unconfigured');
  });
});

describe('POST /v1/splats', () => {
  it('streams the video to KIRI as multipart and returns the job id', async () => {
    const quota = fakeQuota();
    const fetchMock = mockFetch(jsonResponse({ code: 0, msg: 'success', data: { serialize: JOB_ID, calculateType: 3 }, ok: true }));
    const result = await parsed(await call(createRequest(), splatEnv({ SPLAT_QUOTA: quota.namespace }), fetchMock));

    expect(result).toEqual({ status: 201, body: { jobId: JOB_ID } });
    expect(CreateJobResponseSchema.safeParse(result.body).success).toBe(true);
    expect(quota.namespace.idFromName).toHaveBeenCalledWith(INSTALL_ID);
    expect(quota.consume).toHaveBeenCalledWith(SPLAT_LIMITS.jobsPerInstallPerHour, 3_600_000);

    const [url, init] = fetchMock.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    expect(String(url)).toBe('https://api.kiriengine.app/api/v1/open/3dgs/video');
    expect(init?.method).toBe('POST');
    expect(headers.get('authorization')).toBe('Bearer kiri-test-key');
    const boundary = headers.get('content-type')!.split('boundary=')[1]!;
    const sent = await new Response(init?.body as ReadableStream).text();
    expect(Number(headers.get('content-length'))).toBe(new TextEncoder().encode(sent).byteLength);
    expect(sent).toContain(`name="isMesh"\r\n\r\n0\r\n`);
    expect(sent).toContain(`name="isMask"\r\n\r\n1\r\n`);
    expect(sent).toContain(`name="videoFile"; filename="capture.mp4"\r\nContent-Type: video/mp4\r\n\r\n${VIDEO}\r\n--${boundary}--\r\n`);
  });

  it('names QuickTime uploads .mov', async () => {
    const fetchMock = mockFetch(jsonResponse({ code: 0, data: { serialize: JOB_ID } }));
    await call(createRequest({ 'content-type': 'video/quicktime' }), splatEnv(), fetchMock);
    const sent = await new Response(fetchMock.mock.calls[0]![1]?.body as ReadableStream).text();
    expect(sent).toContain('filename="capture.mov"');
  });

  it('requires an install id', async () => {
    expect((await call(createRequest({ 'x-install-id': 'nope' }), splatEnv())).status).toBe(401);
  });

  it('rejects other content types', async () => {
    expect((await call(createRequest({ 'content-type': 'application/json' }), splatEnv())).status).toBe(415);
  });

  it('rejects videos over the size limit from Content-Length', async () => {
    const request = createRequest({ 'content-length': String(SPLAT_LIMITS.maxVideoBytes + 1) });
    const result = await parsed(await call(request, splatEnv()));
    expect(result.status).toBe(413);
    expect(result.body.error.code).toBe('payload_too_large');
  });

  it('enforces the hourly job quota with Retry-After', async () => {
    const env = splatEnv({ SPLAT_QUOTA: fakeQuota(false, 1200).namespace });
    const response = await call(createRequest(), env);
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('1200');
  });

  it('enforces the per-minute install and IP limiters', async () => {
    expect((await call(createRequest(), splatEnv({ SPLAT_IP_LIMITER: fakeLimiter(false) }))).status).toBe(429);
    expect((await call(createRequest(), splatEnv({ SPLAT_INSTALL_LIMITER: fakeLimiter(false) }))).status).toBe(429);
  });

  it('returns 502 when KIRI reports an error', async () => {
    const fetchMock = mockFetch(jsonResponse({ code: 2001, msg: 'invalid key', data: null, ok: false }));
    const result = await parsed(await call(createRequest(), splatEnv(), fetchMock));
    expect(result.status).toBe(502);
    expect(result.body.error.code).toBe('upstream_error');
  });
});

describe('GET /v1/splats/:jobId', () => {
  it.each([
    [-1, 'uploading'],
    [0, 'processing'],
    [1, 'failed'],
    [2, 'done'],
    [3, 'queued'],
    [4, 'expired'],
  ])('maps KIRI status %i to %s', async (status, state) => {
    const fetchMock = mockFetch(jsonResponse({ code: 0, data: { serialize: JOB_ID, status } }));
    const result = await parsed(await call(getRequest(`/v1/splats/${JOB_ID}`), splatEnv(), fetchMock));
    expect(result).toEqual({ status: 200, body: { state } });
    expect(JobStatusResponseSchema.safeParse(result.body).success).toBe(true);
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      `https://api.kiriengine.app/api/v1/open/model/getStatus?serialize=${JOB_ID}`,
    );
  });

  it('returns 502 for an unknown KIRI status', async () => {
    const fetchMock = mockFetch(jsonResponse({ code: 0, data: { serialize: JOB_ID, status: 99 } }));
    expect((await call(getRequest(`/v1/splats/${JOB_ID}`), splatEnv(), fetchMock)).status).toBe(502);
  });

  it.each(['ABCDEF0123456789ABCDEF0123456789', 'short', `${JOB_ID}0`])('rejects job id %s', async (jobId) => {
    expect((await call(getRequest(`/v1/splats/${jobId}`), splatEnv())).status).toBe(400);
  });

  it('only allows GET', async () => {
    const request = new Request(`https://worker.test/v1/splats/${JOB_ID}`, { method: 'DELETE' });
    expect((await call(request, splatEnv())).status).toBe(405);
  });
});

describe('GET /v1/splats/:jobId/result', () => {
  it('returns the model zip url', async () => {
    const modelUrl = 'https://kiri-results.example.com/model.zip?token=abc';
    const fetchMock = mockFetch(jsonResponse({ code: 0, data: { modelUrl, serialize: JOB_ID } }));
    const result = await parsed(await call(getRequest(`/v1/splats/${JOB_ID}/result`), splatEnv(), fetchMock));
    expect(result).toEqual({ status: 200, body: { url: modelUrl } });
    expect(JobResultResponseSchema.safeParse(result.body).success).toBe(true);
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      `https://api.kiriengine.app/api/v1/open/model/getModelZip?serialize=${JOB_ID}`,
    );
  });

  it('returns 502 when KIRI has no model url', async () => {
    const fetchMock = mockFetch(jsonResponse({ code: 0, data: {} }));
    expect((await call(getRequest(`/v1/splats/${JOB_ID}/result`), splatEnv(), fetchMock)).status).toBe(502);
  });
});
