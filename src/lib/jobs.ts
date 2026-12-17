import type { ProviderId } from '@/splat/provider';
import { getDb } from './db';

export type JobState =
  | 'framing'
  | 'uploading'
  | 'processing'
  | 'downloading'
  | 'awaiting_consent'
  | 'rating'
  | 'done'
  | 'rejected_person'
  | 'failed';

export const ACTIVE_STATES: readonly JobState[] = ['framing', 'uploading', 'processing', 'downloading', 'rating'];

export interface Job {
  readonly id: string;
  readonly state: JobState;
  readonly provider: ProviderId;
  readonly source: 'camera' | 'import';
  readonly videoPath: string;
  readonly remoteId: string | null;
  readonly framePaths: readonly string[];
  readonly splatPath: string | null;
  readonly itemId: string | null;
  readonly error: string | null;
  readonly attempts: number;
  readonly nextAttemptAt: number;
  readonly progress: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

interface JobRow {
  id: string;
  state: string;
  provider: string;
  source: string;
  video_uri: string;
  remote_id: string | null;
  frames_json: string | null;
  splat_uri: string | null;
  item_id: string | null;
  error: string | null;
  attempts: number;
  next_attempt_at: number;
  progress: number;
  created_at: number;
  updated_at: number;
}

function toJob(row: JobRow): Job {
  let frames: string[] = [];
  try {
    frames = row.frames_json ? (JSON.parse(row.frames_json) as string[]) : [];
  } catch {
    frames = [];
  }
  return {
    id: row.id,
    state: row.state as JobState,
    provider: row.provider as ProviderId,
    source: row.source === 'camera' ? 'camera' : 'import',
    videoPath: row.video_uri,
    remoteId: row.remote_id,
    framePaths: frames,
    splatPath: row.splat_uri,
    itemId: row.item_id,
    error: row.error,
    attempts: row.attempts,
    nextAttemptAt: row.next_attempt_at,
    progress: row.progress,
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

export async function insertJob(job: Pick<Job, 'id' | 'provider' | 'source' | 'videoPath'>): Promise<Job> {
  const db = await getDb();
  const now = Date.now();
  await db.runAsync(
    'INSERT INTO jobs (id, state, provider, source, video_uri, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    job.id,
    'framing',
    job.provider,
    job.source,
    job.videoPath,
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
  remoteId?: string | null;
  framePaths?: readonly string[];
  splatPath?: string | null;
  itemId?: string | null;
  error?: string | null;
  attempts?: number;
  nextAttemptAt?: number;
  progress?: number;
}

const COLUMNS: Record<keyof JobPatch, string> = {
  state: 'state',
  remoteId: 'remote_id',
  framePaths: 'frames_json',
  splatPath: 'splat_uri',
  itemId: 'item_id',
  error: 'error',
  attempts: 'attempts',
  nextAttemptAt: 'next_attempt_at',
  progress: 'progress',
};

function columnValue(key: keyof JobPatch, value: JobPatch[keyof JobPatch]) {
  if (key === 'framePaths') return JSON.stringify(value ?? []);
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
