import { gunzipSync } from 'fflate';
import { FLOATS_PER_SPLAT } from '@/train/gs/kernels';
import { densify, initialSplats, sceneExtent, viewFromArkit } from '@/train/gs/scene';
import { snapshotToSpz } from '@/train/gs/spz';
import { ratesAt, seededRandom } from '@/train/gs/train';

const F = FLOATS_PER_SPLAT;

function cameraAt(x: number, y: number, z: number) {
  return {
    transform: [
      [1, 0, 0, x],
      [0, 1, 0, y],
      [0, 0, 1, z],
      [0, 0, 0, 1],
    ],
    fx: 500,
    fy: 500,
    cx: 320,
    cy: 240,
  };
}

function project(view: ReturnType<typeof viewFromArkit>, point: number[]) {
  const m = view.worldToCamera;
  const camera = [0, 1, 2].map((row) => m[row]! * point[0]! + m[4 + row]! * point[1]! + m[8 + row]! * point[2]! + m[12 + row]!);
  return { depth: camera[2]!, x: (view.fx * camera[0]!) / camera[2]! + view.cx, y: (view.fy * camera[1]!) / camera[2]! + view.cy };
}

function splats(rows: { mean: number[]; opacityLogit: number; logScale: number }[]) {
  const params = new Float32Array(rows.length * F);
  rows.forEach((row, i) => {
    params.set(row.mean, i * F);
    params[i * F + 3] = row.opacityLogit;
    params.fill(row.logScale, i * F + 4, i * F + 7);
    params[i * F + 8] = 1;
  });
  return { params, moments: new Float32Array(rows.length * F * 2), stats: new Float32Array(rows.length * 2), count: rows.length };
}

describe('viewFromArkit', () => {
  it('turns an ARKit camera looking down -z into an OpenCV view with y down', () => {
    const view = viewFromArkit(cameraAt(0, 0, 2), 0.5, 3);
    expect(view.fx).toBe(250);
    expect(view.cx).toBe(160);
    expect(view.image).toBe(3);
    const centre = project(view, [0, 0, 0]);
    expect(centre.depth).toBeCloseTo(2);
    expect(centre.x).toBeCloseTo(160);
    expect(centre.y).toBeCloseTo(120);
    expect(project(view, [0, 0.1, 0]).y).toBeLessThan(120);
    expect(project(view, [0.1, 0, 0]).x).toBeGreaterThan(160);
  });
});

describe('sceneExtent', () => {
  it('is 1.1 times the largest camera distance from the cameras centre', () => {
    expect(sceneExtent([cameraAt(1, 0, 0), cameraAt(-1, 0, 0)])).toBeCloseTo(1.1);
  });
});

describe('initialSplats', () => {
  it('starts every point as a faint splat with its colour', () => {
    const points = new Float32Array([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0]);
    const colors = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255]);
    const snapshot = initialSplats(points, colors, 3);
    expect(snapshot.count).toBe(3);
    expect(1 / (1 + Math.exp(-snapshot.params[3]!))).toBeCloseTo(0.1);
    expect(snapshot.params[12]!).toBeGreaterThan(0);
    expect(snapshot.params[13]!).toBeLessThan(0);
  });
});

describe('densify', () => {
  it('prunes faint splats and clones small ones with a large gradient', () => {
    const snapshot = splats([
      { mean: [0, 0, 0], opacityLogit: 2, logScale: Math.log(0.001) },
      { mean: [0.1, 0, 0], opacityLogit: -8, logScale: Math.log(0.001) },
      { mean: [0.2, 0, 0], opacityLogit: 2, logScale: Math.log(0.001) },
    ]);
    snapshot.stats.set([0.01, 1, 0.01, 1, 0, 1]);
    const next = densify(snapshot, { extent: 1, maxSplats: 100, random: seededRandom(1) });
    expect(next.count).toBe(3);
    expect(Array.from(next.params.subarray(0, 3))).toEqual([0, 0, 0]);
    expect(next.params[2 * F]).toBe(0);
  });

  it('never grows past maxSplats', () => {
    const snapshot = splats([
      { mean: [0, 0, 0], opacityLogit: 2, logScale: Math.log(0.001) },
      { mean: [0.2, 0, 0], opacityLogit: 2, logScale: Math.log(0.001) },
    ]);
    snapshot.stats.set([0.01, 1, 0.01, 1]);
    expect(densify(snapshot, { extent: 1, maxSplats: 3, random: seededRandom(1) }).count).toBe(3);
  });
});

describe('ratesAt', () => {
  it('decays the position rate a hundredfold, scaled by the scene', () => {
    expect(ratesAt(0, 3000, 2).mean).toBeCloseTo(0.00032);
    expect(ratesAt(3000, 3000, 2).mean).toBeCloseTo(0.0000032);
    expect(ratesAt(1500, 3000, 2).opacity).toBe(0.025);
  });
});

describe('snapshotToSpz', () => {
  it('writes SPZ v2 with only visible splats inside the orbit, centred in a unit box', () => {
    const snapshot = splats([
      { mean: [1, 1, 1], opacityLogit: 3, logScale: -4 },
      { mean: [1.5, 1, 1], opacityLogit: 3, logScale: -4 },
      { mean: [1.2, 1, 1], opacityLogit: -9, logScale: -4 },
      { mean: [9, 9, 9], opacityLogit: 3, logScale: -4 },
    ]);
    const { bytes, count } = snapshotToSpz(snapshot, { center: [1.25, 1, 1], radius: 1 });
    expect(count).toBe(2);
    const raw = gunzipSync(bytes);
    const header = new DataView(raw.buffer, raw.byteOffset);
    expect(header.getUint32(0, true)).toBe(0x5053474e);
    expect(header.getUint32(4, true)).toBe(2);
    expect(header.getUint32(8, true)).toBe(2);
    expect(raw[12]).toBe(0);
    const firstX = (raw[16]! | (raw[17]! << 8) | (raw[18]! << 16)) << 8 >> 8;
    expect(firstX / 4096).toBeCloseTo(-0.5, 2);
  });

  it('refuses an empty model', () => {
    const snapshot = splats([{ mean: [0, 0, 0], opacityLogit: -9, logScale: -4 }]);
    expect(() => snapshotToSpz(snapshot, null)).toThrow('empty model');
  });
});
