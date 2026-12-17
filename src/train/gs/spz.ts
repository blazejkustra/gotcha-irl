import { gzipSync } from 'fflate';
import type { Snapshot } from './engine';
import { FLOATS_PER_SPLAT } from './kernels';

const SPZ_MAGIC = 0x5053474e;
const SPZ_COLOR_SCALE = 0.15;
const FRACTIONAL_BITS = 12;
const MIN_ALPHA = 4 / 255;
const ORBIT_MARGIN = 1.15;

export interface Orbit {
  readonly center: readonly number[];
  readonly radius: number;
}

const byte = (value: number) => Math.max(0, Math.min(255, Math.round(value)));
const sigmoid = (value: number) => 1 / (1 + Math.exp(-value));

function keptSplats(snapshot: Snapshot, orbit: Orbit | null): number[] {
  const { params, count } = snapshot;
  const limit = orbit ? orbit.radius * ORBIT_MARGIN : Infinity;
  const kept: number[] = [];
  for (let i = 0; i < count; i++) {
    const o = i * FLOATS_PER_SPLAT;
    if (sigmoid(params[o + 3]!) < MIN_ALPHA) continue;
    const distance = orbit
      ? Math.hypot(params[o]! - orbit.center[0]!, params[o + 1]! - orbit.center[1]!, params[o + 2]! - orbit.center[2]!)
      : 0;
    if (distance <= limit) kept.push(i);
  }
  return kept;
}

/** Writes trained splats as SPZ v2 (SH degree 0), centred and scaled to a unit box like the Mac server's output. */
export function snapshotToSpz(snapshot: Snapshot, orbit: Orbit | null): { bytes: Uint8Array; count: number } {
  const { params } = snapshot;
  const kept = keptSplats(snapshot, orbit);
  if (kept.length === 0) throw new Error('Training produced an empty model.');
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const i of kept) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis]!, params[i * FLOATS_PER_SPLAT + axis]!);
      max[axis] = Math.max(max[axis]!, params[i * FLOATS_PER_SPLAT + axis]!);
    }
  }
  const center = min.map((value, axis) => (value + max[axis]!) / 2);
  const factor = 1 / Math.max(...max.map((value, axis) => value - min[axis]!));
  const logFactor = Math.log(factor);

  const n = kept.length;
  const raw = new Uint8Array(16 + n * (9 + 1 + 3 + 3 + 3));
  const view = new DataView(raw.buffer);
  view.setUint32(0, SPZ_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, n, true);
  raw[12] = 0;
  raw[13] = FRACTIONAL_BITS;
  const alphaAt = 16 + n * 9;
  const colorAt = alphaAt + n;
  const scaleAt = colorAt + n * 3;
  const rotationAt = scaleAt + n * 3;
  kept.forEach((i, out) => {
    const o = i * FLOATS_PER_SPLAT;
    for (let axis = 0; axis < 3; axis++) {
      const fixed = Math.round((params[o + axis]! - center[axis]!) * factor * (1 << FRACTIONAL_BITS));
      raw[16 + out * 9 + axis * 3] = fixed & 0xff;
      raw[16 + out * 9 + axis * 3 + 1] = (fixed >> 8) & 0xff;
      raw[16 + out * 9 + axis * 3 + 2] = (fixed >> 16) & 0xff;
      raw[colorAt + out * 3 + axis] = byte((params[o + 12 + axis]! * SPZ_COLOR_SCALE + 0.5) * 255);
      raw[scaleAt + out * 3 + axis] = byte((params[o + 4 + axis]! + logFactor + 10) * 16);
    }
    raw[alphaAt + out] = byte(sigmoid(params[o + 3]!) * 255);
    const length = Math.hypot(params[o + 8]!, params[o + 9]!, params[o + 10]!, params[o + 11]!) || 1;
    const sign = params[o + 8]! < 0 ? -1 : 1;
    for (let axis = 0; axis < 3; axis++) {
      raw[rotationAt + out * 3 + axis] = byte(((sign * params[o + 9 + axis]!) / length) * 127.5 + 127.5);
    }
  });
  return { bytes: gzipSync(raw, { level: 9 }), count: n };
}
