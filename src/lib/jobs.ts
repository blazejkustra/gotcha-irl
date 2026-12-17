import { getDb } from './db';

export type JobState =
  | 'isolating'
  | 'framing'
  | 'uploading'
  | 'training'
  | 'awaiting_consent'
  | 'rating'
  | 'done'
  | 'rejected_person'
  | 'failed';

export type JobSource = 'capture' | 'sample';

export type Trainer = 'mac' | 'phone';

export const ACTIVE_STATES: readonly JobState[] = ['isolating', 'framing', 'uploading', 'training', 'rating'];

export interface Job {
  readonly id: string;
  readonly state: JobState;
  readonly source: JobSource;
  readonly scanDir: string;
  readonly imageCount: number;
  readonly isolated: boolean;
  readonly framePaths: readonly string[];
  readonly trainer: Trainer;
  readonly serverUrl: string | null;
  readonly splatPath: string | null;
  readonly itemId: string | null;
  readonly error: string | null;
  readonly attempts: number;
  readonly nextAttemptAt: number;
  readonly progress: number;
  readonly stage: string | null;
  readonly restarts: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

interface JobRow {
  id: string;
  state: string;
  source: string;
  scan_dir: string;
  image_count: number;
  isolated: number;
  frames_json: string | null;
  trainer: string;
  server_url: string | null;
  splat_uri: string | null;
  item_id: string | null;
  error: string | null;
  attempts: number;
  next_attempt_at: number;
  progress: number;
  stage: string | null;
  restarts: number;
  created_at: number;
  updated_at: number;
}

function parseFrames(json: string | null): string[] {
  try {
    return json ? (JSON.parse(json) as string[]) : [];
  } catch {
    return [];
  }
}

function toJob(row: JobRow): Job {
  return {
    id: row.id,
    state: row.state as JobState,
    source: row.source === 'sample' ? 'sample' : 'capture',
    scanDir: row.scan_dir,
    imageCount: row.image_count,
    isolated: row.isolated === 1,
    framePaths: parseFrames(row.frames_json),
    trainer: row.trainer === 'phone' ? 'phone' : 'mac',
    serverUrl: row.server_url,
    splatPath: row.splat_uri,
    itemId: row.item_id,
    error: row.error,
    attempts: row.attempts,
    nextAttemptAt: row.next_attempt_at,
    progress: row.progress,
    stage: row.stage,
    restarts: row.restarts,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type Listener = (job: Job) => void;
const listeners = new Set<Listener>();

export function subscribeJobs(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export interface NewJob {
  readonly id: string;
  readonly source: JobSource;
  readonly scanDir: string;
  readonly imageCount: number;
  readonly trainer: Trainer;
}

export async function insertJob(job: NewJob): Promise<Job> {
  const db = await getDb();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO jobs (id, state, source, scan_dir, image_count, trainer, created_at, updated_at)
     VALUES (?, 'isolating', ?, ?, ?, ?, ?, ?)`,
    job.id,
    job.source,
    job.scanDir,
    job.imageCount,
    job.trainer,
    now,
    now,
  );
  const saved = await getJob(job.id);
  if (!saved) throw new Error('The scan could not be saved.');
  for (const listener of listeners) listener(saved);
  return saved;
}

export async function getJob(id: string): Promise<Job | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<JobRow>('SELECT * FROM jobs WHERE id = ?', id);
  return row ? toJob(row) : null;
}

export async function listOpenJobs(): Promise<Job[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<JobRow>(
    "SELECT * FROM jobs WHERE state NOT IN ('done', 'rejected_person') ORDER BY created_at DESC",
  );
  return rows.map(toJob);
}

export interface JobPatch {
  state?: JobState;
  isolated?: boolean;
  framePaths?: readonly string[];
  trainer?: Trainer;
  serverUrl?: string | null;
  splatPath?: string | null;
  itemId?: string | null;
  error?: string | null;
  attempts?: number;
  nextAttemptAt?: number;
  progress?: number;
  stage?: string | null;
  restarts?: number;
}

const COLUMNS: Record<keyof JobPatch, string> = {
  state: 'state',
  isolated: 'isolated',
  framePaths: 'frames_json',
  trainer: 'trainer',
  serverUrl: 'server_url',
  splatPath: 'splat_uri',
  itemId: 'item_id',
  error: 'error',
  attempts: 'attempts',
  nextAttemptAt: 'next_attempt_at',
  progress: 'progress',
  stage: 'stage',
  restarts: 'restarts',
};

function columnValue(key: keyof JobPatch, value: JobPatch[keyof JobPatch]) {
  if (key === 'framePaths') return JSON.stringify(value ?? []);
  if (typeof value === 'boolean') return value ? 1 : 0;
  return (value ?? null) as string | number | null;
}

export async function updateJob(id: string, patch: JobPatch): Promise<Job> {
  const keys = Object.keys(patch) as (keyof JobPatch)[];
  const db = await getDb();
  const assignments = [...keys.map((key) => `${COLUMNS[key]} = ?`), 'updated_at = ?'].join(', ');
  const values = [...keys.map((key) => columnValue(key, patch[key])), Date.now(), id];
  await db.runAsync(`UPDATE jobs SET ${assignments} WHERE id = ?`, ...values);
  const job = await getJob(id);
  if (!job) throw new Error('The scan disappeared while it was being processed.');
  for (const listener of listeners) listener(job);
  return job;
}

export async function deleteJob(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM jobs WHERE id = ?', id);
}
