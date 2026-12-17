import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DATA_DIR } from './config.mjs';

const JOB_ID = /^[A-Za-z0-9-]{1,64}$/;
const UPLOAD_PATH = /^(transforms\.json|points\.ply|raw-points\.ply|images\/[\w-]{1,64}\.(jpg|png)|masks\/[\w-]{1,64}\.png)$/;

export const isJobId = (id) => JOB_ID.test(id);
export const isUploadPath = (path) => UPLOAD_PATH.test(path);

export const jobDir = (id) => join(DATA_DIR, 'jobs', id);
export const uploadDir = (id) => join(jobDir(id), 'upload');
export const trainDir = (id) => join(jobDir(id), 'train');
export const checkpointDir = (id) => join(jobDir(id), 'checkpoints');
export const resultPath = (id) => join(jobDir(id), 'result.spz');
const statePath = (id) => join(jobDir(id), 'state.json');

export function readState(id) {
  if (!existsSync(statePath(id))) return null;
  return JSON.parse(readFileSync(statePath(id), 'utf8'));
}

export function writeState(id, patch) {
  const next = { ...(readState(id) ?? { id, state: 'receiving', step: 0 }), ...patch, updatedAt: Date.now() };
  writeAtomically(statePath(id), JSON.stringify(next, null, 2));
  return next;
}

export function writeAtomically(path, bytes) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.part`;
  writeFileSync(temporary, bytes);
  renameSync(temporary, path);
}

export function listUploads(id) {
  const base = uploadDir(id);
  if (!existsSync(base)) return [];
  return readdirSync(base, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.part'))
    .map((entry) => join(entry.parentPath, entry.name).slice(base.length + 1))
    .filter(isUploadPath)
    .sort();
}

export function listJobIds() {
  const base = join(DATA_DIR, 'jobs');
  if (!existsSync(base)) return [];
  return readdirSync(base).filter(isJobId);
}

export function deleteJobFiles(id) {
  rmSync(jobDir(id), { recursive: true, force: true });
}

export function latestCheckpoint(id) {
  const dir = checkpointDir(id);
  if (!existsSync(dir)) return null;
  const steps = readdirSync(dir)
    .map((name) => /^export_(\d+)\.ply$/.exec(name))
    .filter(Boolean)
    .map((match) => Number(match[1]));
  if (steps.length === 0) return null;
  const step = Math.max(...steps);
  return { step, path: join(dir, `export_${step}.ply`) };
}
