import { AppState } from 'react-native';
import { File } from 'expo-file-system';
import { Capture } from '@modules/capture';
import { folder, storedDirectory, storedFile } from '@/lib/files';
import type { Job } from '@/lib/jobs';
import { scanPaths } from '@/pipeline/scanPaths';
import { createEngine, type Engine, type Snapshot } from './gs/engine';
import { FLOATS_PER_SPLAT } from './gs/kernels';
import { initialSplats, sceneExtent, viewFromArkit, type ArkitFrame } from './gs/scene';
import { snapshotToSpz, type Orbit } from './gs/spz';
import { train } from './gs/train';

const WIDTH = 384;
const TOTAL_STEPS = 3000;
const MAX_SPLATS = 150_000;
const CHECKPOINT_EVERY = 500;
const CHECKPOINT_MAGIC = 0x67736370;

interface BundleFrame {
  readonly transform_matrix: number[][];
  readonly fl_x: number;
  readonly fl_y: number;
  readonly cx: number;
  readonly cy: number;
  readonly w: number;
}

interface Bundle {
  readonly frames: BundleFrame[];
  readonly gotcha?: { readonly orbit?: Orbit };
}

function readPoints(bytes: Uint8Array) {
  const marker = new TextEncoder().encode('end_header\n');
  let headerEnd = -1;
  for (let i = 0; i <= bytes.length - marker.length && headerEnd < 0; i++) {
    if (marker.every((value, k) => bytes[i + k] === value)) headerEnd = i + marker.length;
  }
  const header = new TextDecoder().decode(bytes.subarray(0, headerEnd));
  const count = Number(/element vertex (\d+)/.exec(header)?.[1] ?? 0);
  const floats = (header.match(/property float/g) ?? []).length;
  const stride = floats * 4 + (header.match(/property uchar/g) ?? []).length;
  const view = new DataView(bytes.buffer, bytes.byteOffset + headerEnd);
  const points = new Float32Array(count * 3);
  const colors = new Uint8Array(count * 3).fill(128);
  for (let i = 0; i < count; i++) {
    for (let axis = 0; axis < 3; axis++) points[i * 3 + axis] = view.getFloat32(i * stride + axis * 4, true);
    if (stride >= floats * 4 + 3) {
      for (let c = 0; c < 3; c++) colors[i * 3 + c] = view.getUint8(i * stride + floats * 4 + c);
    }
  }
  return { points, colors, count };
}

function checkpointFile(job: Job): File {
  return storedFile(`${scanPaths(job.id).checkpoint}/phone.bin`);
}

async function readCheckpoint(job: Job): Promise<{ snapshot: Snapshot; step: number } | null> {
  const file = checkpointFile(job);
  if (!file.exists) return null;
  const bytes = await file.bytes();
  const header = new Uint32Array(bytes.buffer, bytes.byteOffset, 3);
  if (header[0] !== CHECKPOINT_MAGIC) return null;
  const step = header[1]!;
  const count = header[2]!;
  const floats = new Float32Array(bytes.slice(12).buffer);
  const params = floats.subarray(0, count * FLOATS_PER_SPLAT);
  const moments = floats.subarray(count * FLOATS_PER_SPLAT, count * FLOATS_PER_SPLAT * 3);
  return { snapshot: { params, moments, stats: new Float32Array(count * 2), count }, step };
}

async function saveCheckpoint(job: Job, engine: Engine, step: number) {
  const snapshot = await engine.snapshot();
  const { count } = snapshot;
  const bytes = new Uint8Array(12 + count * FLOATS_PER_SPLAT * 12);
  new Uint32Array(bytes.buffer, 0, 3).set([CHECKPOINT_MAGIC, step, count]);
  new Float32Array(bytes.buffer, 12, count * FLOATS_PER_SPLAT).set(snapshot.params.subarray(0, count * FLOATS_PER_SPLAT));
  new Float32Array(bytes.buffer, 12 + count * FLOATS_PER_SPLAT * 4, count * FLOATS_PER_SPLAT * 2).set(
    snapshot.moments.subarray(0, count * FLOATS_PER_SPLAT * 2),
  );
  storedDirectory(scanPaths(job.id).checkpoint).create({ idempotent: true, intermediates: true });
  checkpointFile(job).write(bytes);
}

async function requestDevice(): Promise<GPUDevice> {
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('This iPhone has no GPU available for training. Switch to your Mac in Settings.');
  const features: GPUFeatureName[] = adapter.features.has('subgroups') ? ['subgroups'] : [];
  return adapter.requestDevice({
    requiredFeatures: features,
    requiredLimits: {
      maxComputeWorkgroupStorageSize: adapter.limits.maxComputeWorkgroupStorageSize,
      maxStorageBuffersPerShaderStage: adapter.limits.maxStorageBuffersPerShaderStage,
      maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
      maxBufferSize: adapter.limits.maxBufferSize,
    },
  });
}

async function writeModel(job: Job, engine: Engine, orbit: Orbit | null) {
  const { bytes } = snapshotToSpz(await engine.snapshot(), orbit);
  folder('splats');
  const file = storedFile(scanPaths(job.id).splat);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
}

/**
 * Trains the scan into a splat model on this iPhone's GPU. Resolves true when the model is saved, or false when the
 * app left the foreground: progress is checkpointed and the next run continues from it.
 */
export async function trainOnPhone(job: Job, report: (fraction: number) => void): Promise<boolean> {
  const bundle = JSON.parse(await storedFile(scanPaths(job.id).transforms).text()) as Bundle;
  const packed = await Capture.packTrainingImages(storedDirectory(job.scanDir).uri, WIDTH);
  const images = await new File(packed.uri).bytes();
  const frames: ArkitFrame[] = bundle.frames.map((frame) => ({
    transform: frame.transform_matrix,
    fx: frame.fl_x,
    fy: frame.fl_y,
    cx: frame.cx,
    cy: frame.cy,
  }));
  const views = frames.map((frame, index) => viewFromArkit(frame, packed.width / bundle.frames[index]!.w, index));
  const checkpoint = await readCheckpoint(job);
  const start = checkpoint?.step ?? 0;

  const device = await requestDevice();
  let gpuError: string | null = null;
  device.addEventListener('uncapturederror', (event) => {
    gpuError ??= (event as GPUUncapturedErrorEvent).error.message;
  });
  const engine = createEngine(device, { maxSplats: MAX_SPLATS, width: packed.width, height: packed.height, images });
  try {
    if (checkpoint) engine.load(checkpoint.snapshot);
    else {
      const cloud = readPoints(await storedFile(`${job.scanDir}/points.ply`).bytes());
      engine.load(initialSplats(cloud.points, cloud.colors, cloud.count));
    }
    report(start / TOTAL_STEPS);
    const stoppedAt = await train({
      engine,
      views,
      extent: sceneExtent(frames),
      totalSteps: TOTAL_STEPS,
      maxSplats: MAX_SPLATS,
      startStep: start,
      onSync: async (step) => {
        if (gpuError) throw new Error(`This iPhone's GPU can't run the trainer: ${gpuError}`);
        report(step / TOTAL_STEPS);
        if (step % CHECKPOINT_EVERY === 0 && step < TOTAL_STEPS) await saveCheckpoint(job, engine, step);
        return AppState.currentState === 'active';
      },
    });
    if (stoppedAt < TOTAL_STEPS) {
      await saveCheckpoint(job, engine, stoppedAt);
      return false;
    }
    await writeModel(job, engine, bundle.gotcha?.orbit ?? null);
    return true;
  } finally {
    engine.destroy();
    device.destroy();
  }
}
