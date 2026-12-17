import { HttpError, payloadTooLarge } from './http';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIMITER_PERIOD_SECONDS = 60;

export interface LimitCheck {
  limiter: RateLimit;
  key: string;
}

export function requireInstallId(request: Request): string {
  const installId = request.headers.get('x-install-id')?.trim() ?? '';
  if (!UUID_V4.test(installId)) {
    throw new HttpError(401, 'unauthorized', 'Missing or invalid X-Install-Id header.');
  }
  return installId.toLowerCase();
}

export function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? 'unknown';
}

export function requireContentType(request: Request, allowed: readonly string[]): string {
  const mediaType = (request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (!allowed.includes(mediaType)) {
    throw new HttpError(415, 'unsupported_media_type', `Content-Type must be one of: ${allowed.join(', ')}.`);
  }
  return mediaType;
}

export function declaredLength(request: Request): number | null {
  const header = request.headers.get('content-length');
  if (header === null) return null;
  const length = Number(header);
  return Number.isSafeInteger(length) && length >= 0 ? length : null;
}

export function rejectDeclaredOverflow(request: Request, maxBytes: number): void {
  const length = declaredLength(request);
  if (length !== null && length > maxBytes) {
    throw payloadTooLarge(`Request body exceeds ${maxBytes} bytes.`);
  }
}

export function rateLimited(retryAfterSeconds: number): HttpError {
  return new HttpError(429, 'rate_limited', 'Too many requests. Try again later.', {
    'retry-after': String(Math.max(1, Math.ceil(retryAfterSeconds))),
  });
}

export async function enforceRateLimits(checks: LimitCheck[]): Promise<void> {
  for (const { limiter, key } of checks) {
    const { success } = await limiter.limit({ key });
    if (!success) throw rateLimited(LIMITER_PERIOD_SECONDS);
  }
}
