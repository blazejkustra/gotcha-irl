import { describe, expect, it } from 'vitest';
import { LIMITS } from '../../shared/rating';
import { INSTALL_ID, call, fakeLimiter, framesBody, makeEnv, rateRequest } from './helpers';

async function errorOf(response: Response) {
  return { status: response.status, body: (await response.json()) as { error: { code: string } } };
}

describe('request validation', () => {
  it('requires an X-Install-Id header', async () => {
    const result = await errorOf(await call(rateRequest(framesBody(), { 'x-install-id': '' }), makeEnv()));
    expect(result.status).toBe(401);
    expect(result.body.error.code).toBe('unauthorized');
  });

  it('rejects a uuid of another version', async () => {
    const notV4 = '6f1c2a9e-3b4d-1e5f-8a6b-7c8d9e0f1a2b';
    const result = await errorOf(await call(rateRequest(framesBody(), { 'x-install-id': notV4 }), makeEnv()));
    expect(result.status).toBe(401);
  });

  it('rejects non-JSON content types', async () => {
    const result = await errorOf(await call(rateRequest(framesBody(), { 'content-type': 'text/plain' }), makeEnv()));
    expect(result.status).toBe(415);
  });

  it('only allows POST on /v1/rate', async () => {
    const response = await call(new Request('https://worker.test/v1/rate', { headers: { 'x-install-id': INSTALL_ID } }), makeEnv());
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
  });

  it('returns 404 for unknown paths', async () => {
    const response = await call(new Request('https://worker.test/nope'), makeEnv());
    expect(response.status).toBe(404);
  });

  it('answers the health check', async () => {
    const response = await call(new Request('https://worker.test/v1/health'), makeEnv());
    expect(await response.json()).toEqual({ ok: true });
  });

  it('rejects a declared Content-Length over the limit before reading the body', async () => {
    const request = rateRequest(framesBody(), { 'content-length': String(LIMITS.maxBodyBytes + 1) });
    const result = await errorOf(await call(request, makeEnv()));
    expect(result.status).toBe(413);
    expect(result.body.error.code).toBe('payload_too_large');
  });

  it('rejects an actual body over the limit when no Content-Length is declared', async () => {
    const oversized = JSON.stringify(framesBody(4, 'A'.repeat(LIMITS.maxBodyBytes / 3)));
    const result = await errorOf(await call(rateRequest(oversized), makeEnv()));
    expect(result.status).toBe(413);
  });

  it('rejects a single frame over the base64 limit', async () => {
    const body = framesBody(3);
    body.frames[1]!.data = 'A'.repeat(LIMITS.maxFrameBase64Chars + 4);
    const result = await errorOf(await call(rateRequest(body), makeEnv()));
    expect(result.status).toBe(413);
  });

  it.each([2, 5])('rejects %i frames', async (count) => {
    const result = await errorOf(await call(rateRequest(framesBody(count)), makeEnv()));
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('bad_request');
  });

  it('rejects invalid JSON and invalid base64', async () => {
    expect((await call(rateRequest('{nope'), makeEnv())).status).toBe(400);
    expect((await call(rateRequest(framesBody(3, 'not base64!')), makeEnv())).status).toBe(400);
  });

  it('rejects unsupported media types and extra fields', async () => {
    const wrongType = { frames: framesBody().frames.map((frame) => ({ ...frame, mediaType: 'image/gif' })) };
    expect((await call(rateRequest(wrongType), makeEnv())).status).toBe(400);
    expect((await call(rateRequest({ ...framesBody(), extra: true }), makeEnv())).status).toBe(400);
  });

  it('rate limits per client IP with Retry-After', async () => {
    const env = makeEnv({ RATE_IP_LIMITER: fakeLimiter(false) });
    const response = await call(rateRequest(framesBody()), env);
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
  });

  it('rate limits per install id and keys the limiters correctly', async () => {
    const ipLimiter = fakeLimiter();
    const installLimiter = fakeLimiter(false);
    const response = await call(rateRequest(framesBody()), makeEnv({ RATE_IP_LIMITER: ipLimiter, RATE_INSTALL_LIMITER: installLimiter }));
    expect(response.status).toBe(429);
    expect(ipLimiter.limit).toHaveBeenCalledWith({ key: '203.0.113.7' });
    expect(installLimiter.limit).toHaveBeenCalledWith({ key: INSTALL_ID });
  });
});
