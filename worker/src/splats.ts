import {
  JOB_ID_PATTERN,
  SPLAT_LIMITS,
  type CreateJobResponse,
  type JobResultResponse,
  type JobStatusResponse,
} from '../../shared/splatJobs';
import type { Deps, Env } from './env';
import { clientIp, declaredLength, enforceRateLimits, rateLimited, requireContentType, requireInstallId } from './guards';
import { HttpError, badRequest, json, payloadTooLarge } from './http';
import { createKiriClient, type KiriClient } from './kiri';

const HOUR_MS = 60 * 60 * 1000;

export async function handleCreateSplat(request: Request, env: Env, deps: Deps): Promise<Response> {
  const installId = requireInstallId(request);
  const kiri = requireKiri(env, deps);
  const contentType = requireContentType(request, SPLAT_LIMITS.videoContentTypes);
  const length = requireVideoLength(request);
  if (!request.body) throw badRequest('Request body must contain the video.');
  await enforceSplatLimits(request, env, installId);
  await consumeHourlyQuota(env, installId);

  const jobId = await kiri.createVideoJob({ stream: request.body, contentType, length });
  return json({ jobId } satisfies CreateJobResponse, 201);
}

export async function handleSplatStatus(request: Request, env: Env, deps: Deps, jobId: string): Promise<Response> {
  const kiri = await authorizeLookup(request, env, deps, jobId);
  const state = await kiri.jobState(jobId);
  return json({ state } satisfies JobStatusResponse);
}

export async function handleSplatResult(request: Request, env: Env, deps: Deps, jobId: string): Promise<Response> {
  const kiri = await authorizeLookup(request, env, deps, jobId);
  const url = await kiri.modelUrl(jobId);
  return json({ url } satisfies JobResultResponse);
}

async function authorizeLookup(request: Request, env: Env, deps: Deps, jobId: string): Promise<KiriClient> {
  const installId = requireInstallId(request);
  const kiri = requireKiri(env, deps);
  if (!JOB_ID_PATTERN.test(jobId)) throw badRequest('Invalid job id.');
  await enforceSplatLimits(request, env, installId);
  return kiri;
}

function requireKiri(env: Env, deps: Deps): KiriClient {
  if (!env.KIRI_API_KEY) {
    throw new HttpError(503, 'splat_service_unconfigured', 'The splat service has no API key configured on this server.');
  }
  return createKiriClient(env.KIRI_API_KEY, deps.fetch);
}

function requireVideoLength(request: Request): number {
  const length = declaredLength(request);
  if (length === null) throw new HttpError(411, 'length_required', 'Content-Length header is required.');
  if (length === 0) throw badRequest('Request body must contain the video.');
  if (length > SPLAT_LIMITS.maxVideoBytes) {
    throw payloadTooLarge(`Video exceeds ${SPLAT_LIMITS.maxVideoBytes} bytes.`);
  }
  return length;
}

function enforceSplatLimits(request: Request, env: Env, installId: string): Promise<void> {
  return enforceRateLimits([
    { limiter: env.SPLAT_IP_LIMITER, key: clientIp(request) },
    { limiter: env.SPLAT_INSTALL_LIMITER, key: installId },
  ]);
}

async function consumeHourlyQuota(env: Env, installId: string): Promise<void> {
  const quota = env.SPLAT_QUOTA.get(env.SPLAT_QUOTA.idFromName(installId));
  const outcome = await quota.consume(SPLAT_LIMITS.jobsPerInstallPerHour, HOUR_MS);
  if (!outcome.allowed) throw rateLimited(outcome.retryAfterSeconds);
}
