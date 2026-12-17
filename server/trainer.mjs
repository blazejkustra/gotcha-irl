import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRUSH_BINARY, DATA_DIR, TRAINING } from './config.mjs';
import { composeTrainingImages } from './compose.mjs';
import { plyToSpz } from './convert.mjs';
import {
  checkpointDir,
  latestCheckpoint,
  readState,
  resultPath,
  trainDir,
  uploadDir,
  writeAtomically,
  writeState,
} from './store.mjs';

const queue = [];
let running = null;

export function enqueue(id) {
  if (running === id || queue.includes(id)) return;
  queue.push(id);
  writeState(id, { state: 'queued', error: null });
  void drain();
}

export const isBusy = (id) => running === id || queue.includes(id);

async function drain() {
  if (running || queue.length === 0) return;
  running = queue.shift();
  try {
    await train(running);
  } catch (error) {
    console.error(`[${running}] failed:`, error.message);
    writeState(running, { state: 'failed', error: error.message });
  } finally {
    running = null;
    void drain();
  }
}

function readTransforms(id) {
  return JSON.parse(readFileSync(join(uploadDir(id), 'transforms.json'), 'utf8'));
}

async function prepare(id, transforms) {
  const dir = trainDir(id);
  rmSync(dir, { recursive: true, force: true });
  const images = await composeTrainingImages(transforms.frames, uploadDir(id), dir);
  const checkpoint = latestCheckpoint(id);
  const init = checkpoint?.path ?? join(uploadDir(id), 'points.ply');
  const prepared = {
    ...transforms,
    frames: transforms.frames.map((frame, index) => ({ ...frame, file_path: images[index] })),
  };
  if (existsSync(init)) {
    copyFileSync(init, join(dir, 'init.ply'));
    prepared.ply_file_path = 'init.ply';
  } else {
    delete prepared.ply_file_path;
  }
  writeFileSync(join(dir, 'transforms.json'), JSON.stringify(prepared));
  return checkpoint?.step ?? 0;
}

function brushArguments(id, startStep) {
  return [
    trainDir(id),
    '--total-steps', String(TRAINING.totalSteps),
    '--max-resolution', String(TRAINING.maxResolution),
    '--sh-degree', String(TRAINING.shDegree),
    '--max-splats', String(TRAINING.maxSplats),
    '--growth-grad-threshold', String(TRAINING.growthGradThreshold),
    '--export-every', String(TRAINING.checkpointEvery),
    '--export-path', checkpointDir(id),
    '--eval-every', String(TRAINING.totalSteps * 10),
    '--start-iter', String(startStep),
  ];
}

function runBrush(id, startStep) {
  return new Promise((resolve, reject) => {
    const child = spawn(BRUSH_BINARY, brushArguments(id, startStep), { cwd: DATA_DIR, stdio: ['ignore', 'ignore', 'pipe'] });
    let lastLines = '';
    child.stderr.on('data', (chunk) => {
      lastLines = `${lastLines}${chunk}`.slice(-2000);
    });
    const watcher = setInterval(() => reportCheckpoint(id), 1000);
    child.on('error', reject);
    child.on('close', (code) => {
      clearInterval(watcher);
      if (code === 0) resolve();
      else reject(new Error(`Brush exited with code ${code}: ${lastLines.trim().split('\n').pop() ?? ''}`));
    });
  });
}

function reportCheckpoint(id) {
  const checkpoint = latestCheckpoint(id);
  const state = readState(id);
  if (checkpoint && state && checkpoint.step !== state.step) writeState(id, { step: checkpoint.step });
}

async function train(id) {
  const transforms = readTransforms(id);
  const startedAt = Date.now();
  writeState(id, { state: 'preparing', totalSteps: TRAINING.totalSteps });
  const startStep = await prepare(id, transforms);
  if (startStep < TRAINING.totalSteps) {
    writeState(id, { state: 'training', step: startStep });
    console.log(`[${id}] training from step ${startStep} on ${transforms.frames.length} photos`);
    await runBrush(id, startStep);
  }
  writeState(id, { state: 'converting', step: TRAINING.totalSteps });
  const final = latestCheckpoint(id);
  if (!final) throw new Error('Training finished without a model.');
  const { bytes, count } = plyToSpz(final.path, transforms.gotcha?.orbit);
  writeAtomically(resultPath(id), bytes);
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  console.log(`[${id}] done: ${count} splats, ${bytes.length} bytes, ${seconds} s`);
  writeState(id, { state: 'done', splats: count, bytes: bytes.length, seconds });
}
