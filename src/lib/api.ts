import Constants from 'expo-constants';
import { getNetworkStateAsync } from 'expo-network';
import {
  ErrorResponseSchema,
  RateResponseSchema,
  type RateRequest,
  type RateResponse,
} from '@shared/rating';
import type { z } from 'zod';
import { getInstallId } from './settings';

export type ApiErrorKind =
  | 'offline'
  | 'timeout'
  | 'rate_limited'
  | 'too_large'
  | 'rejected'
  | 'server'
  | 'invalid_response';

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get retryable(): boolean {
    return this.kind !== 'rejected' && this.kind !== 'too_large';
  }
}

const RATE_TIMEOUT_MS = 60_000;

export function apiBaseUrl(): string {
  const configured = Constants.expoConfig?.extra?.ratingApiUrl;
  return typeof configured === 'string' && configured.length > 0 ? configured.replace(/\/$/, '') : '';
}

export async function isOnline(): Promise<boolean> {
  try {
    const state = await getNetworkStateAsync();
    return state.isConnected !== false && state.isInternetReachable !== false;
  } catch {
    return true;
  }
}

async function requireOnline() {
  if (!(await isOnline())) throw new ApiError('offline', 'You are offline. We will retry when you are back online.');
}

function errorForStatus(status: number, body: unknown, retryAfter: string | null): ApiError {
  const parsed = ErrorResponseSchema.safeParse(body);
  const message = parsed.success ? parsed.data.error.message : `The server answered with status ${status}.`;
  if (status === 429) return new ApiError('rate_limited', message, Number(retryAfter) || 60);
  if (status === 413) return new ApiError('too_large', message);
  if (status >= 400 && status < 500) return new ApiError('rejected', message);
  return new ApiError('server', message);
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function requestJson<S extends z.ZodType>(path: string, schema: S, init: RequestInit, timeoutMs: number) {
  await requireOnline();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const installId = await getInstallId();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { 'X-Install-Id': installId, ...(init.headers ?? {}) },
    });
  } catch (error) {
    if (controller.signal.aborted) throw new ApiError('timeout', 'The server took too long to answer.');
    throw new ApiError('offline', error instanceof Error ? error.message : 'The server could not be reached.');
  } finally {
    clearTimeout(timer);
  }
  const body = await readJson(response);
  if (!response.ok) throw errorForStatus(response.status, body, response.headers.get('Retry-After'));
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError('invalid_response', 'The server sent an answer the app could not read.');
  return parsed.data as z.infer<S>;
}

export function rateFrames(request: RateRequest): Promise<RateResponse> {
  return requestJson(
    '/v1/rate',
    RateResponseSchema,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) },
    RATE_TIMEOUT_MS,
  );
}
