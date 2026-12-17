import { File } from 'expo-file-system';
import type { SplatJobState } from '@shared/splatJobs';
import { getDb } from '@/lib/db';
import { DEMO_CATALOG } from '@/lib/demoCatalog';
import { folder } from '@/lib/files';
import { newId } from '@/lib/ids';
import { loadSettings } from '@/lib/settings';
import { localUriForModule } from '@/render/loadSplat';
import type { SplatProvider } from './provider';

const SLOW_DURATION_MS = 3 * 60_000;
const FAST_DURATION_MS = 25_000;
const UPLOAD_STEPS = 12;
const UPLOAD_STEP_MS = 300;
const QUEUED_SHARE = 0.15;

interface MockJob {
  id: string;
  created_at: number;
  duration_ms: number;
  sample: string;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function simulateUpload(onProgress: (fraction: number) => void) {
  for (let step = 1; step <= UPLOAD_STEPS; step++) {
    await wait(UPLOAD_STEP_MS);
    onProgress(step / UPLOAD_STEPS);
  }
}

async function pickSample(): Promise<string> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM mock_jobs');
  const index = (row?.count ?? 0) % DEMO_CATALOG.length;
  return DEMO_CATALOG[index]!.slug;
}

async function findJob(remoteId: string): Promise<MockJob> {
  const db = await getDb();
  const job = await db.getFirstAsync<MockJob>('SELECT * FROM mock_jobs WHERE id = ?', remoteId);
  if (!job) throw new Error('The mock splat job no longer exists.');
  return job;
}

function stateAt(job: MockJob, now: number): SplatJobState {
  const elapsed = now - job.created_at;
  if (elapsed < job.duration_ms * QUEUED_SHARE) return 'queued';
  if (elapsed < job.duration_ms) return 'processing';
  return 'done';
}

async function submit(_video: File, onProgress: (fraction: number) => void): Promise<string> {
  await simulateUpload(onProgress);
  const settings = await loadSettings();
  const id = newId().replace(/-/g, '');
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO mock_jobs (id, created_at, duration_ms, sample) VALUES (?, ?, ?, ?)',
    id,
    Date.now(),
    settings.mockFast ? FAST_DURATION_MS : SLOW_DURATION_MS,
    await pickSample(),
  );
  return id;
}

async function download(remoteId: string, destinationName: string): Promise<File> {
  const job = await findJob(remoteId);
  const sample = DEMO_CATALOG.find((entry) => entry.slug === job.sample) ?? DEMO_CATALOG[0]!;
  const source = new File(await localUriForModule(sample.splat));
  const output = new File(folder('splats'), `${destinationName}.spz`);
  if (output.exists) output.delete();
  source.copySync(output);
  return output;
}

export const mockProvider: SplatProvider = {
  id: 'mock',
  name: 'Mock splat service (development only)',
  submit,
  status: async (remoteId) => stateAt(await findJob(remoteId), Date.now()),
  download,
  pollIntervalMs: async () => ((await loadSettings()).mockFast ? 2_000 : 5_000),
};
