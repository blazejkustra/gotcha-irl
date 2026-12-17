import { AppState } from 'react-native';
import { File } from 'expo-file-system';
import { RateResponseSchema, type Rating } from '@shared/rating';
import { ApiError, isOnline, rateFrames } from '@/lib/api';
import { deleteQuietly, folder, relativePathOf, storedFile } from '@/lib/files';
import { newId } from '@/lib/ids';
import { applyRating, getItem, insertItem } from '@/lib/items';
import { deleteJob, getJob, insertJob, listOpenJobs, updateJob, type Job } from '@/lib/jobs';
import { extractKeyFrames } from '@/lib/keyframes';
import { loadSettings } from '@/lib/settings';
import { defaultProviderId, providerFor } from '@/splat';
import { backoffDelay } from './backoff';
import { stateToResume } from './resumeState';

const running = new Set<string>();
const TICK_MS = 1_000;
const PROGRESS_STEP = 0.02;

export class PersonDetectedError extends Error {
  constructor() {
    super('Gotcha IRL rates objects only. People are never rated or saved.');
    this.name = 'PersonDetectedError';
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function waitUntil(timestamp: number, jobId: string) {
  while (Date.now() < timestamp) {
    const job = await getJob(jobId);
    if (!job || job.nextAttemptAt === 0) return;
    await sleep(Math.min(TICK_MS, timestamp - Date.now()));
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export async function startScan(sourceUri: string, source: Job['source']): Promise<string> {
  const id = newId();
  const video = new File(folder('videos'), `${id}.mp4`);
  new File(sourceUri).copySync(video);
  await insertJob({ id, provider: defaultProviderId(), source, videoPath: relativePathOf(video) });
  kick(id);
  return id;
}

async function readFramesForRating(framePaths: readonly string[]) {
  const frames = [];
  for (const path of framePaths.slice(0, 4)) {
    frames.push({ mediaType: 'image/jpeg' as const, data: await storedFile(path).base64() });
  }
  return frames;
}

export async function requestRating(framePaths: readonly string[]): Promise<{ rating: Rating; fallback: boolean }> {
  const response = RateResponseSchema.parse(await rateFrames({ frames: await readFramesForRating(framePaths) }));
  if (response.status === 'person') throw new PersonDetectedError();
  return { rating: response.rating, fallback: response.status === 'fallback' };
}

async function stepFraming(job: Job) {
  const frames = await extractKeyFrames(storedFile(job.videoPath).uri, job.id);
  await updateJob(job.id, { framePaths: frames, state: 'uploading', progress: 0 });
}

async function stepUploading(job: Job) {
  if (job.remoteId) {
    await updateJob(job.id, { state: 'processing' });
    return;
  }
  let reported = 0;
  const remoteId = await providerFor(job.provider).submit(storedFile(job.videoPath), (fraction) => {
    if (fraction - reported < PROGRESS_STEP && fraction < 1) return;
    reported = fraction;
    void updateJob(job.id, { progress: fraction });
  });
  await updateJob(job.id, { remoteId, state: 'processing', progress: 1 });
}

async function stepProcessing(job: Job) {
  const provider = providerFor(job.provider);
  const state = await provider.status(job.remoteId!);
  if (state === 'done') {
    await updateJob(job.id, { state: 'downloading' });
    return;
  }
  if (state === 'failed' || state === 'expired') {
    await updateJob(job.id, {
      state: 'failed',
      error: state === 'failed' ? 'The splat service could not build a 3D model from this video.' : 'The 3D model expired before it was downloaded.',
    });
    return;
  }
  await sleep(await provider.pollIntervalMs());
}

async function stepDownloading(job: Job) {
  const file = await providerFor(job.provider).download(job.remoteId!, job.id);
  deleteQuietly(job.videoPath);
  const settings = await loadSettings();
  await updateJob(job.id, {
    splatPath: relativePathOf(file),
    state: settings.aiConsent === 'granted' ? 'rating' : 'awaiting_consent',
  });
}

function discardJobFiles(job: Job) {
  deleteQuietly(job.videoPath);
  deleteQuietly(job.splatPath);
  for (const frame of job.framePaths) deleteQuietly(frame);
}

async function saveItemFor(job: Job, rating: Rating | null, fallback: boolean) {
  const id = newId();
  await insertItem({
    id,
    name: rating?.name ?? 'Unrated find',
    category: rating?.category ?? 'Unknown',
    rating,
    ratingStatus: rating ? (fallback ? 'fallback' : 'rated') : 'unrated',
    splatPath: job.splatPath!,
    upAxis: '+Y',
    thumbPath: job.framePaths[0] ?? null,
    framePaths: job.framePaths,
  });
  await updateJob(job.id, { state: 'done', itemId: id, error: null });
}

async function stepRating(job: Job) {
  try {
    const { rating, fallback } = await requestRating(job.framePaths);
    await saveItemFor(job, rating, fallback);
  } catch (error) {
    if (!(error instanceof PersonDetectedError)) throw error;
    discardJobFiles(job);
    await updateJob(job.id, { state: 'rejected_person', error: error.message });
  }
}

const STEPS: Partial<Record<Job['state'], (job: Job) => Promise<void>>> = {
  framing: stepFraming,
  uploading: stepUploading,
  processing: stepProcessing,
  downloading: stepDownloading,
  rating: stepRating,
};

async function handleFailure(job: Job, error: unknown) {
  const retryable = error instanceof ApiError ? error.retryable : job.state !== 'framing';
  if (!retryable) {
    await updateJob(job.id, { state: 'failed', error: errorMessage(error) });
    return;
  }
  const attempts = job.attempts + 1;
  const retryAfter = error instanceof ApiError ? error.retryAfterSeconds : undefined;
  const nextAttemptAt = Date.now() + backoffDelay(attempts, retryAfter);
  await updateJob(job.id, { attempts, nextAttemptAt, error: errorMessage(error) });
  await waitUntil(nextAttemptAt, job.id);
}

async function runOnce(jobId: string): Promise<boolean> {
  const job = await getJob(jobId);
  const step = job ? STEPS[job.state] : undefined;
  if (!job || !step) return false;
  if (AppState.currentState === 'background') return false;
  try {
    await step(job);
    if (job.attempts > 0 || job.error) await updateJob(job.id, { attempts: 0, nextAttemptAt: 0, error: null });
  } catch (error) {
    await handleFailure(job, error);
  }
  return true;
}

async function run(jobId: string) {
  running.add(jobId);
  try {
    while (await runOnce(jobId)) {
      await sleep(0);
    }
  } finally {
    running.delete(jobId);
  }
}

export function kick(jobId: string) {
  if (running.has(jobId)) return;
  void run(jobId);
}

export async function resumeOpenJobs() {
  for (const job of await listOpenJobs()) {
    if (job.nextAttemptAt > 0) await updateJob(job.id, { nextAttemptAt: 0 });
    kick(job.id);
  }
}

export async function retryJob(jobId: string) {
  const job = await getJob(jobId);
  if (!job) return;
  const settings = await loadSettings();
  await updateJob(jobId, {
    state: stateToResume(job, settings.aiConsent === 'granted'),
    attempts: 0,
    nextAttemptAt: 0,
    error: null,
  });
  kick(jobId);
}

export async function continueWithRating(jobId: string) {
  await updateJob(jobId, { state: 'rating', error: null });
  kick(jobId);
}

export async function saveWithoutRating(jobId: string) {
  const job = await getJob(jobId);
  if (job?.splatPath) await saveItemFor(job, null, false);
}

export async function discardJob(jobId: string) {
  const job = await getJob(jobId);
  if (!job) return;
  discardJobFiles(job);
  await deleteJob(jobId);
}

export async function rateExistingItem(itemId: string): Promise<'rated' | 'person'> {
  const item = await getItem(itemId);
  if (!item || item.framePaths.length < 3) throw new Error('This collectible has no scan frames to rate.');
  try {
    const { rating, fallback } = await requestRating(item.framePaths);
    await applyRating(itemId, rating, fallback ? 'fallback' : 'rated');
    return 'rated';
  } catch (error) {
    if (error instanceof PersonDetectedError) return 'person';
    throw error;
  }
}

export async function onlineAgain() {
  if (await isOnline()) await resumeOpenJobs();
}
