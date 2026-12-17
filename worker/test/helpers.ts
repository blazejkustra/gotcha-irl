import { vi } from 'vitest';
import type { Rating } from '../../shared/rating';
import type { Deps, Env } from '../src/env';
import { handleRequest } from '../src/router';

export const INSTALL_ID = '6f1c2a9e-3b4d-4e5f-8a6b-7c8d9e0f1a2b';
export const JOB_ID = '0123456789abcdef0123456789abcdef';
export const TINY_JPEG_BASE64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';

export const SAMPLE_RATING: Rating = {
  name: 'Kiev 4 Rangefinder',
  category: 'Camera',
  rarity: 'Rare',
  rarityScore: 82,
  reasoning: 'A well-kept Soviet rangefinder with its original lens.',
  flavorText: 'Cold War chrome, still sharp.',
  stats: { age: 70, craft: 78, condition: 82, uniqueness: 64 },
};

export function fakeLimiter(allowed = true) {
  return { limit: vi.fn(async () => ({ success: allowed })) };
}

export function fakeQuota(allowed = true, retryAfterSeconds = 0) {
  const consume = vi.fn(async () => ({ allowed, retryAfterSeconds }));
  return {
    consume,
    namespace: { idFromName: vi.fn((name: string) => name), get: vi.fn(() => ({ consume })) },
  };
}

export interface EnvOverrides {
  ANTHROPIC_API_KEY?: string;
  KIRI_API_KEY?: string;
  RATE_INSTALL_LIMITER?: ReturnType<typeof fakeLimiter>;
  RATE_IP_LIMITER?: ReturnType<typeof fakeLimiter>;
  SPLAT_INSTALL_LIMITER?: ReturnType<typeof fakeLimiter>;
  SPLAT_IP_LIMITER?: ReturnType<typeof fakeLimiter>;
  SPLAT_QUOTA?: ReturnType<typeof fakeQuota>['namespace'];
}

export function makeEnv(overrides: EnvOverrides = {}): Env {
  return {
    ANTHROPIC_API_KEY: 'test-key',
    RATE_INSTALL_LIMITER: fakeLimiter(),
    RATE_IP_LIMITER: fakeLimiter(),
    SPLAT_INSTALL_LIMITER: fakeLimiter(),
    SPLAT_IP_LIMITER: fakeLimiter(),
    SPLAT_QUOTA: fakeQuota().namespace,
    ...overrides,
  } as unknown as Env;
}

export function call(request: Request, env: Env, fetchMock: Deps['fetch'] = unexpectedFetch): Promise<Response> {
  return handleRequest(request, env, { fetch: fetchMock });
}

const unexpectedFetch: Deps['fetch'] = async () => {
  throw new Error('unexpected upstream call');
};

export function rateRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('https://worker.test/v1/rate', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-install-id': INSTALL_ID, 'cf-connecting-ip': '203.0.113.7', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

export function framesBody(count = 3, data = TINY_JPEG_BASE64) {
  return { frames: Array.from({ length: count }, () => ({ mediaType: 'image/jpeg', data })) };
}

export function anthropicMessage(text: string, stopReason = 'end_turn') {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [{ type: 'text', text }],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  };
}

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

export function mockFetch(...responses: Response[]) {
  const queue = [...responses];
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
    const next = queue.shift();
    if (!next) throw new Error('no more mocked responses');
    return next;
  });
}

export function sentBody(fetchMock: ReturnType<typeof mockFetch>, callIndex: number): Record<string, unknown> {
  const init = fetchMock.mock.calls[callIndex]?.[1];
  return JSON.parse(String(init?.body));
}
