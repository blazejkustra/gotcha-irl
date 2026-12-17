import { describe, expect, it } from 'vitest';
import { FALLBACK_RATING, RateResponseSchema } from '../../shared/rating';
import {
  SAMPLE_RATING,
  anthropicMessage,
  mockFetch,
  call,
  framesBody,
  jsonResponse,
  makeEnv,
  rateRequest,
  sentBody,
} from './helpers';

const validText = JSON.stringify({ subject: 'object', rating: SAMPLE_RATING });
const overloaded = () => jsonResponse({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 529, { 'retry-after-ms': '1' });
const serverError = () => jsonResponse({ type: 'error', error: { type: 'api_error', message: 'boom' } }, 500, { 'retry-after-ms': '1' });

async function rate(fetchMock: ReturnType<typeof mockFetch>) {
  const response = await call(rateRequest(framesBody(4)), makeEnv(), fetchMock);
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe('POST /v1/rate', () => {
  it('returns a rated response and sends the expected request to Claude', async () => {
    const fetchMock = mockFetch(jsonResponse(anthropicMessage(validText)));
    const result = await rate(fetchMock);

    expect(result).toEqual({ status: 200, body: { status: 'rated', rating: SAMPLE_RATING } });
    expect(RateResponseSchema.safeParse(result.body).success).toBe(true);

    const [url, init] = fetchMock.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    expect(String(url)).toBe('https://api.anthropic.com/v1/messages');
    expect(headers.get('authorization')).toBe('Bearer test-key');
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    const body = sentBody(fetchMock, 0);
    expect(body).toMatchObject({
      model: 'claude-sonnet-5-5',
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema' } },
      system: [{ type: 'text', cache_control: { type: 'ephemeral' } }],
    });
    expect(body).not.toHaveProperty('temperature');
    const content = (body.messages as Array<{ content: Array<{ type: string }> }>)[0]!.content;
    expect(content.filter((block) => block.type === 'image')).toHaveLength(4);
  });

  it('returns person without a rating', async () => {
    const result = await rate(mockFetch(jsonResponse(anthropicMessage('{"subject":"person"}'))));
    expect(result.body).toEqual({ status: 'person' });
  });

  it('falls back when the subject is unclear', async () => {
    const result = await rate(mockFetch(jsonResponse(anthropicMessage('{"subject":"unclear"}'))));
    expect(result.body).toEqual({ status: 'fallback', rating: FALLBACK_RATING });
  });

  it('retries once with a correction after invalid output', async () => {
    const tooLong = JSON.stringify({ subject: 'object', rating: { ...SAMPLE_RATING, flavorText: 'x'.repeat(141) } });
    const fetchMock = mockFetch(jsonResponse(anthropicMessage(tooLong)), jsonResponse(anthropicMessage(validText)));
    const result = await rate(fetchMock);

    expect(result.body).toEqual({ status: 'rated', rating: SAMPLE_RATING });
    const retryMessages = sentBody(fetchMock, 1).messages as Array<{ role: string }>;
    expect(retryMessages.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
  });

  it('falls back after two invalid outputs', async () => {
    const fetchMock = mockFetch(jsonResponse(anthropicMessage('nope')), jsonResponse(anthropicMessage('still nope')));
    const result = await rate(fetchMock);
    expect(result.body).toEqual({ status: 'fallback', rating: FALLBACK_RATING });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('falls back without retrying on a refusal', async () => {
    const fetchMock = mockFetch(jsonResponse(anthropicMessage('', 'refusal')));
    const result = await rate(fetchMock);
    expect(result.body).toEqual({ status: 'fallback', rating: FALLBACK_RATING });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries once on an overloaded upstream', async () => {
    const fetchMock = mockFetch(overloaded(), jsonResponse(anthropicMessage(validText)));
    const result = await rate(fetchMock);
    expect(result.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns 502 when the upstream keeps failing', async () => {
    const fetchMock = mockFetch(serverError(), serverError());
    const result = await rate(fetchMock);
    expect(result).toEqual({ status: 502, body: { error: { code: 'upstream_error', message: expect.any(String) } } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns 500 when the API key is missing', async () => {
    const response = await call(rateRequest(framesBody()), makeEnv({ ANTHROPIC_API_KEY: '' }));
    expect(response.status).toBe(500);
  });
});
