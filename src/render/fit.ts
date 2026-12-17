import { quatn, vec3n } from 'wgpu-matrix';

export type UpAxis = '+Y' | '-Y' | '+Z' | '-Z' | '+X' | '-X';
type V3 = [number, number, number];
type V4 = [number, number, number, number];

const UPS: Record<UpAxis, V3> = {
  '+Y': [0, 1, 0],
  '-Y': [0, -1, 0],
  '+Z': [0, 0, 1],
  '-Z': [0, 0, -1],
  '+X': [1, 0, 0],
  '-X': [-1, 0, 0],
};

export interface Bounds {
  readonly min: ArrayLike<number>;
  readonly max: ArrayLike<number>;
}

export interface Fit {
  readonly size: number;
  readonly rotation: V4;
  readonly position: V3;
  readonly height: number;
}

const DISPLAY_SIZE = 1;

export function fitToStage({ min, max }: Bounds, axis: UpAxis): Fit {
  const up = UPS[axis];
  const middle = [0, 1, 2].map((i) => ((min[i] ?? 0) + (max[i] ?? 0)) / 2) as V3;
  const half = [0, 1, 2].map((i) => Math.max(((max[i] ?? 0) - (min[i] ?? 0)) / 2, 1e-4)) as V3;
  const largest = Math.max(...half);
  const size = DISPLAY_SIZE / (2 * largest);
  const rotation = (axis === '-Y' ? [1, 0, 0, 0] : Array.from(quatn.rotationTo(up, [0, 1, 0]))) as V4;
  const rotatedMiddle = vec3n.transformQuat(middle, rotation);
  const position = vec3n.scale(rotatedMiddle, -size) as unknown as V3;
  const tall = Math.abs(vec3n.dot(half, up));
  return { size, rotation, position: [position[0], position[1], position[2]], height: 2 * tall * size };
}
