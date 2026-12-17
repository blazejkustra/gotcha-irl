import type { Snapshot, View } from './engine';
import { FLOATS_PER_SPLAT } from './kernels';

const SH_C0 = 0.28209479177387814;
const INITIAL_OPACITY = 0.1;
const GRADIENT_THRESHOLD = 0.0002;
const DENSE_FRACTION = 0.01;
const MIN_OPACITY = 0.005;
const MAX_SIZE_FRACTION = 0.1;
const SPLIT_SHRINK = 1.6;

export interface ArkitFrame {
  /** Camera to world, rows, ARKit/OpenGL axes (x right, y up, looking down -z). */
  readonly transform: readonly (readonly number[])[];
  readonly fx: number;
  readonly fy: number;
  readonly cx: number;
  readonly cy: number;
}

export function viewFromArkit(frame: ArkitFrame, scale: number, image: number): View {
  const m = frame.transform;
  const right = [m[0]![0]!, m[1]![0]!, m[2]![0]!];
  const down = [-m[0]![1]!, -m[1]![1]!, -m[2]![1]!];
  const forward = [-m[0]![2]!, -m[1]![2]!, -m[2]![2]!];
  const position = [m[0]![3]!, m[1]![3]!, m[2]![3]!];
  const rows = [right, down, forward];
  const translation = rows.map((row) => -(row[0]! * position[0]! + row[1]! * position[1]! + row[2]! * position[2]!));
  const worldToCamera = new Float32Array(16);
  for (let column = 0; column < 3; column++) {
    for (let row = 0; row < 3; row++) worldToCamera[column * 4 + row] = rows[row]![column]!;
  }
  worldToCamera.set([translation[0]!, translation[1]!, translation[2]!, 1], 12);
  return {
    worldToCamera,
    fx: frame.fx * scale,
    fy: frame.fy * scale,
    cx: frame.cx * scale,
    cy: frame.cy * scale,
    image,
  };
}

/** Radius of the camera positions around their centre, as the 3DGS papers use for learning rates. */
export function sceneExtent(frames: readonly ArkitFrame[]): number {
  const centres = frames.map((frame) => [frame.transform[0]![3]!, frame.transform[1]![3]!, frame.transform[2]![3]!]);
  const mean = [0, 1, 2].map((axis) => centres.reduce((sum, c) => sum + c[axis]!, 0) / centres.length);
  const radius = Math.max(...centres.map((c) => Math.hypot(c[0]! - mean[0]!, c[1]! - mean[1]!, c[2]! - mean[2]!)));
  return radius * 1.1;
}

function nearestDistances(points: Float32Array, count: number): Float32Array {
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis]!, points[i * 3 + axis]!);
      max[axis] = Math.max(max[axis]!, points[i * 3 + axis]!);
    }
  }
  const cell = Math.max(1e-4, Math.max(max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!) / Math.cbrt(count));
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const cellOf = (i: number) => [0, 1, 2].map((axis) => Math.floor((points[i * 3 + axis]! - min[axis]!) / cell));
  const grid = new Map<string, number[]>();
  for (let i = 0; i < count; i++) {
    const [x, y, z] = cellOf(i);
    const k = key(x!, y!, z!);
    const bucket = grid.get(k);
    if (bucket) bucket.push(i);
    else grid.set(k, [i]);
  }
  const result = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [cx, cy, cz] = cellOf(i);
    const best = [Infinity, Infinity, Infinity];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (const j of grid.get(key(cx! + dx, cy! + dy, cz! + dz)) ?? []) {
            if (j === i) continue;
            const d2 =
              (points[i * 3]! - points[j * 3]!) ** 2 +
              (points[i * 3 + 1]! - points[j * 3 + 1]!) ** 2 +
              (points[i * 3 + 2]! - points[j * 3 + 2]!) ** 2;
            if (d2 < best[2]!) {
              best[2] = d2;
              best.sort((a, b) => a - b);
            }
          }
        }
      }
    }
    const finite = best.filter(Number.isFinite);
    result[i] = finite.length > 0 ? Math.sqrt(finite.reduce((sum, d) => sum + d, 0) / finite.length) : cell;
  }
  return result;
}

/** Splats seeded from a coloured point cloud: one small, faint, round splat per point. */
export function initialSplats(points: Float32Array, colors: Uint8Array, count: number): Snapshot {
  const distances = nearestDistances(points, count);
  const params = new Float32Array(count * FLOATS_PER_SPLAT);
  const logit = Math.log(INITIAL_OPACITY / (1 - INITIAL_OPACITY));
  for (let i = 0; i < count; i++) {
    const logScale = Math.log(Math.max(distances[i]!, 1e-4));
    const o = i * FLOATS_PER_SPLAT;
    params.set([points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!, logit], o);
    params.set([logScale, logScale, logScale, 0], o + 4);
    params.set([1, 0, 0, 0], o + 8);
    for (let c = 0; c < 3; c++) params[o + 12 + c] = (colors[i * 3 + c]! / 255 - 0.5) / SH_C0;
  }
  return { params, moments: new Float32Array(count * FLOATS_PER_SPLAT * 2), stats: new Float32Array(count * 2), count };
}

function gaussian(random: () => number) {
  return Math.sqrt(-2 * Math.log(Math.max(random(), 1e-12))) * Math.cos(2 * Math.PI * random());
}

function rotate(q: Float32Array, v: readonly number[]): number[] {
  const length = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!) || 1;
  const [w, x, y, z] = [q[0]! / length, q[1]! / length, q[2]! / length, q[3]! / length];
  return [
    (1 - 2 * (y * y + z * z)) * v[0]! + 2 * (x * y - w * z) * v[1]! + 2 * (x * z + w * y) * v[2]!,
    2 * (x * y + w * z) * v[0]! + (1 - 2 * (x * x + z * z)) * v[1]! + 2 * (y * z - w * x) * v[2]!,
    2 * (x * z - w * y) * v[0]! + 2 * (y * z + w * x) * v[1]! + (1 - 2 * (x * x + y * y)) * v[2]!,
  ];
}

export interface DensifyOptions {
  readonly extent: number;
  readonly maxSplats: number;
  readonly random: () => number;
}

/** 3DGS adaptive density control: clone small splats with large view-space gradients, split big ones, prune faint or huge ones. */
export function densify(snapshot: Snapshot, options: DensifyOptions): Snapshot {
  const { params, moments, stats, count } = snapshot;
  const F = FLOATS_PER_SPLAT;
  const kept: number[] = [];
  const clones: number[] = [];
  const splits: number[] = [];
  for (let i = 0; i < count; i++) {
    const opacity = 1 / (1 + Math.exp(-params[i * F + 3]!));
    const largest = Math.exp(Math.max(params[i * F + 4]!, params[i * F + 5]!, params[i * F + 6]!));
    if (opacity < MIN_OPACITY || largest > MAX_SIZE_FRACTION * options.extent) continue;
    const seen = stats[i * 2 + 1]!;
    const gradient = seen > 0 ? stats[i * 2]! / seen : 0;
    if (gradient < GRADIENT_THRESHOLD) kept.push(i);
    else if (largest <= DENSE_FRACTION * options.extent) {
      kept.push(i);
      clones.push(i);
    } else splits.push(i);
  }
  const room = Math.max(0, options.maxSplats - kept.length);
  const cloneBudget = Math.min(clones.length, room);
  const splitBudget = Math.min(splits.length, Math.floor((room - cloneBudget) / 2));
  const total = kept.length + cloneBudget + splitBudget * 2 + (splits.length - splitBudget);
  const next = new Float32Array(total * F);
  const nextMoments = new Float32Array(total * F * 2);
  let n = 0;
  const copy = (i: number, withMoments: boolean) => {
    next.set(params.subarray(i * F, i * F + F), n * F);
    if (withMoments) nextMoments.set(moments.subarray(i * F * 2, (i + 1) * F * 2), n * F * 2);
    n += 1;
  };
  for (const i of kept) copy(i, true);
  for (const i of clones.slice(0, cloneBudget)) copy(i, false);
  for (const i of splits.slice(splitBudget)) copy(i, true);
  for (const i of splits.slice(0, splitBudget)) {
    const scale = [0, 1, 2].map((axis) => Math.exp(params[i * F + 4 + axis]!));
    const quat = params.subarray(i * F + 8, i * F + 12);
    for (let child = 0; child < 2; child++) {
      const offset = rotate(quat, scale.map((s) => s * gaussian(options.random)));
      copy(i, false);
      const o = (n - 1) * F;
      for (let axis = 0; axis < 3; axis++) {
        next[o + axis] = params[i * F + axis]! + offset[axis]!;
        next[o + 4 + axis] = Math.log(scale[axis]! / SPLIT_SHRINK);
      }
    }
  }
  return { params: next, moments: nextMoments, stats: new Float32Array(total * 2), count: total };
}
