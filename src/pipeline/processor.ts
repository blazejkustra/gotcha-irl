import { AppState } from 'react-native';
import { Capture } from '@modules/capture';
import { RateResponseSchema, type Rating } from '@shared/rating';
import { ApiError, isOnline, rateFrames } from '@/lib/api';
import { deleteFolderQuietly, deleteQuietly, folder, storedDirectory, storedFile } from '@/lib/files';
import { newId } from '@/lib/ids';
import { applyRating, getItem, insertItem } from '@/lib/items';
import { deleteJob, getJob, insertJob, listOpenJobs, updateJob, type Job, type JobSource, type JobState } from '@/lib/jobs';
import { extractKeyFrames } from '@/lib/keyframes';
import {
  downloadResult,
  findServer,
  forgetRemoteJob,
  LocalNetworkDeniedError,
  MacTrainingError,
  MacUnreachableError,
  remoteJob,
  startTraining,
  uploadFile,
  type RemoteJob,
} from '@/lib/macServer';
import { loadSettings, updateSettings } from '@/lib/settings';
import { trainOnPhone } from '@/train/phoneTrainer';
import { backoffDelay } from './backoff';
import { shouldReportProgress, stateToResume } from './resumeState';
import { scanPaths } from './scanPaths';
import { bundleUploads } from './uploads';

const running = new Set<string>();
const TICK_MS = 1_000;
const POLL_MS = 1_500;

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

/** Registers a finished capture bundle (`scans/<id>` with photos, poses and feature points) as a job. */
export async function startScan(id: string, imageCount: number, source: JobSource): Promise<string> {
  const settings = await loadSettings();
  await insertJob({ id, source, scanDir: scanPaths(id).dir, imageCount, trainer: settings.trainer });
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

async function nextState(job: Job): Promise<JobState> {
  const settings = await loadSettings();
  return stateToResume(job, settings.aiConsent === 'granted');
}

function progressReporter(jobId: string, stage: string | null) {
  let last = { fraction: 0, stage };
  return (fraction: number) => {
    const next = { fraction, stage };
    if (!shouldReportProgress(last, next)) return;
    last = next;
    void updateJob(jobId, { progress: fraction, stage });
  };
}

async function stepIsolating(job: Job) {
  await updateJob(job.id, { progress: 0, stage: null });
  const report = progressReporter(job.id, null);
  const subscription = Capture.addListener('onIsolationProgress', (event) => report(event.fraction));
  try {
    await Capture.isolate(storedDirectory(job.scanDir).uri);
  } finally {
    subscription.remove();
  }
  await updateJob(job.id, { isolated: true, progress: 0, state: await nextState({ ...job, isolated: true }) });
}

async function stepFraming(job: Job) {
  const framePaths = await extractKeyFrames(scanPaths(job.id).images, job.id);
  await updateJob(job.id, { framePaths, state: await nextState({ ...job, framePaths }) });
}

async function connectToMac(job: Job): Promise<string> {
  await updateJob(job.id, { stage: 'searching' });
  const settings = await loadSettings();
  const server = await findServer(job.serverUrl ?? settings.serverUrl);
  if (!server) throw new MacUnreachableError();
  if (server !== settings.serverUrl) await updateSettings({ serverUrl: server });
  if (server !== job.serverUrl) await updateJob(job.id, { serverUrl: server });
  return server;
}

async function stepUploading(job: Job) {
  const server = await connectToMac(job);
  const received = new Set((await remoteJob(server, job.id)).files);
  const uploads = bundleUploads(await storedFile(scanPaths(job.id).transforms).text(), (path) => storedFile(`${job.scanDir}/${path}`).exists);
  const pending = uploads.filter((path) => !received.has(path));
  await updateJob(job.id, { stage: null, progress: (uploads.length - pending.length) / uploads.length });
  const report = progressReporter(job.id, null);
  for (const [index, path] of pending.entries()) {
    await uploadFile(server, job.id, path, storedFile(`${job.scanDir}/${path}`));
    report((uploads.length - pending.length + index + 1) / uploads.length);
  }
  await startTraining(server, job.id);
  await updateJob(job.id, { state: 'training', progress: 0, stage: 'queued' });
}

const remoteProgress = (remote: RemoteJob) => (remote.totalSteps ? remote.step / remote.totalSteps : 0);

function wasForgotten(remote: RemoteJob) {
  return !remote.files.includes('transforms.json') || remote.state === 'receiving';
}

async function bringHomeModel(job: Job, server: string) {
  const splatPath = scanPaths(job.id).splat;
  await updateJob(job.id, { stage: 'downloading', progress: 1 });
  folder('splats');
  await downloadResult(server, job.id, storedFile(splatPath));
  await forgetRemoteJob(server, job.id);
  await updateJob(job.id, { splatPath, stage: null, state: await nextState({ ...job, splatPath }) });
  deleteFolderQuietly(job.scanDir);
}

async function trainOnMac(job: Job) {
  const server = await connectToMac(job);
  let remote = await remoteJob(server, job.id);
  while (remote.state !== 'done') {
    if (remote.state === 'failed') throw new MacTrainingError(remote.error ?? 'Training failed.');
    if (wasForgotten(remote)) {
      await updateJob(job.id, { state: 'uploading', stage: null });
      return;
    }
    await updateJob(job.id, { progress: remoteProgress(remote), stage: remote.state });
    await sleep(POLL_MS);
    if (AppState.currentState === 'background') return;
    remote = await remoteJob(server, job.id);
  }
  await bringHomeModel(job, server);
}

async function trainOnThisPhone(job: Job) {
  const splatPath = scanPaths(job.id).splat;
  await updateJob(job.id, { stage: 'training' });
  if (!(await trainOnPhone(job, progressReporter(job.id, 'training')))) return;
  await updateJob(job.id, { splatPath, progress: 1, stage: null, state: await nextState({ ...job, splatPath }) });
  deleteFolderQuietly(job.scanDir);
}

async function stepTraining(job: Job) {
  if (job.trainer === 'phone') await trainOnThisPhone(job);
  else await trainOnMac(job);
}

function discardJobFiles(job: Job) {
  deleteFolderQuietly(job.scanDir);
  deleteQuietly(job.splatPath);
  for (const frame of job.framePaths) deleteQuietly(frame);
  if (job.serverUrl) void forgetRemoteJob(job.serverUrl, job.id);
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
  isolating: stepIsolating,
  framing: stepFraming,
  uploading: stepUploading,
  training: stepTraining,
  rating: stepRating,
};

function isRetryable(job: Job, error: unknown): boolean {
  if (error instanceof ApiError) return error.retryable;
  return error instanceof MacUnreachableError || error instanceof LocalNetworkDeniedError || job.state === 'rating';
}

async function handleFailure(job: Job, error: unknown) {
  if (!isRetryable(job, error)) {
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
