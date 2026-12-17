import { LIMITS, RateRequestSchema, type RateRequest } from '../../shared/rating';
import { rateFrames } from './claude';
import type { Deps, Env } from './env';
import { clientIp, enforceRateLimits, rejectDeclaredOverflow, requireContentType, requireInstallId } from './guards';
import { HttpError, badRequest, json, payloadTooLarge, readLimitedText } from './http';

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export async function handleRate(request: Request, env: Env, deps: Deps): Promise<Response> {
  const installId = requireInstallId(request);
  requireContentType(request, ['application/json']);
  await enforceRateLimits([
    { limiter: env.RATE_IP_LIMITER, key: clientIp(request) },
    { limiter: env.RATE_INSTALL_LIMITER, key: installId },
  ]);
  rejectDeclaredOverflow(request, LIMITS.maxBodyBytes);
  const rateRequest = parseRateRequest(await readLimitedText(request.body, LIMITS.maxBodyBytes));
  if (!env.ANTHROPIC_API_KEY) {
    throw new HttpError(500, 'internal_error', 'The rating service has no API key configured.');
  }
  const result = await rateFrames(rateRequest.frames, { apiKey: env.ANTHROPIC_API_KEY, fetch: deps.fetch });
  return json(result);
}

export function parseRateRequest(text: string): RateRequest {
  const parsed = RateRequestSchema.safeParse(parseJson(text));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join('.') || 'body';
    throw badRequest(`Invalid request at ${path}: ${issue?.message ?? 'unexpected shape'}.`);
  }
  parsed.data.frames.forEach(checkFrameData);
  return parsed.data;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw badRequest('Request body must be valid JSON.');
  }
}

function checkFrameData(frame: RateRequest['frames'][number], index: number): void {
  if (frame.data.length > LIMITS.maxFrameBase64Chars) {
    throw payloadTooLarge(`Frame ${index} exceeds ${LIMITS.maxFrameBase64Chars} base64 characters.`);
  }
  if (!BASE64.test(frame.data)) {
    throw badRequest(`Frame ${index} must be valid base64.`);
  }
}
