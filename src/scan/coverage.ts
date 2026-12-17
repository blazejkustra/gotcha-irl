export const RING_SEGMENTS = 36;
export const FAST_TURN_DEG_PER_S = 40;
export const SHAKE_DEG_PER_S = 120;

export interface Vector3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface RotationRate {
  readonly alpha: number;
  readonly beta: number;
  readonly gamma: number;
}

export interface Coverage {
  readonly heading: number;
  readonly covered: readonly boolean[];
  readonly yawRate: number;
  readonly shake: number;
}

export type ScanTip = 'too_fast' | 'shaky' | 'too_dark' | 'keep_going' | 'complete';

export function emptyCoverage(): Coverage {
  return { heading: 0, covered: Array.from({ length: RING_SEGMENTS }, (_, index) => index === 0), yawRate: 0, shake: 0 };
}

export function yawRateAroundGravity(rate: RotationRate, gravity: Vector3): number {
  const length = Math.hypot(gravity.x, gravity.y, gravity.z);
  if (length < 1e-3) return 0;
  const device = iosDeviceAxes(rate);
  return (device.x * gravity.x + device.y * gravity.y + device.z * gravity.z) / length;
}

function iosDeviceAxes(rate: RotationRate): Vector3 {
  return { x: rate.gamma, y: rate.beta, z: rate.alpha };
}

export function segmentFor(heading: number): number {
  const wrapped = ((heading % 360) + 360) % 360;
  return Math.floor(wrapped / (360 / RING_SEGMENTS)) % RING_SEGMENTS;
}

export function advanceCoverage(previous: Coverage, rate: RotationRate, gravity: Vector3, dtSeconds: number): Coverage {
  const yawRate = yawRateAroundGravity(rate, gravity);
  const total = Math.hypot(rate.alpha, rate.beta, rate.gamma);
  const shake = Math.sqrt(Math.max(0, total * total - yawRate * yawRate));
  const heading = previous.heading + yawRate * dtSeconds;
  const segment = segmentFor(heading);
  const covered = previous.covered[segment] ? previous.covered : previous.covered.map((value, index) => value || index === segment);
  return { heading, covered, yawRate, shake };
}

export function coveredFraction(coverage: Pick<Coverage, 'covered'>): number {
  return coverage.covered.filter(Boolean).length / coverage.covered.length;
}

export function tipFor(coverage: Coverage, dark: boolean): ScanTip {
  if (coveredFraction(coverage) >= 0.95) return 'complete';
  if (Math.abs(coverage.yawRate) > FAST_TURN_DEG_PER_S) return 'too_fast';
  if (coverage.shake > SHAKE_DEG_PER_S) return 'shaky';
  if (dark) return 'too_dark';
  return 'keep_going';
}

export const TIP_TEXT: Record<ScanTip, string> = {
  too_fast: 'Slow down: walk the circle gently',
  shaky: 'Hold the phone steadier',
  too_dark: 'More light, please: it is too dark to scan',
  keep_going: 'Keep the object centered and keep walking',
  complete: 'Full circle! Stop whenever you like',
};

export function isDarkExposure(brightnessValue: number | undefined): boolean {
  return brightnessValue !== undefined && brightnessValue < -1;
}
