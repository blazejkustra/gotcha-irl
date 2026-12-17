export const RING_SEGMENTS = 36;
export const COMPLETE_SHARE = 0.9;
export const FAST_TURN_DEG_PER_S = 45;
export const FAST_MOVE_M_PER_S = 0.5;

export interface PoseSample {
  readonly tracking: 'normal' | 'limited' | 'notAvailable';
  readonly trackingReason?: string;
  readonly azimuth?: number;
  readonly turnSpeed: number;
  readonly moveSpeed: number;
  readonly dark: boolean;
  readonly hot?: boolean;
}

export interface Coverage {
  readonly covered: readonly boolean[];
  readonly segment: number;
}

export type ScanTip = 'starting' | 'lost' | 'too_fast' | 'too_hot' | 'low_detail' | 'too_dark' | 'keep_going' | 'complete';

export function emptyCoverage(): Coverage {
  return { covered: Array.from({ length: RING_SEGMENTS }, () => false), segment: -1 };
}

export function segmentFor(azimuth: number): number {
  const wrapped = ((azimuth % 360) + 360) % 360;
  return Math.floor(wrapped / (360 / RING_SEGMENTS)) % RING_SEGMENTS;
}

/** Marks the slice of the circle the camera stands in, measured around the object from real ARKit poses. */
export function advanceCoverage(previous: Coverage, sample: PoseSample): Coverage {
  if (sample.tracking !== 'normal' || sample.azimuth === undefined) return { ...previous, segment: -1 };
  const segment = segmentFor(sample.azimuth);
  const covered = previous.covered[segment] ? previous.covered : previous.covered.map((value, index) => value || index === segment);
  return { covered, segment };
}

export function coveredFraction(coverage: Pick<Coverage, 'covered'>): number {
  return coverage.covered.filter(Boolean).length / coverage.covered.length;
}

export function tipFor(coverage: Coverage, sample: PoseSample | null): ScanTip {
  if (coveredFraction(coverage) >= COMPLETE_SHARE) return 'complete';
  if (!sample || sample.trackingReason === 'initializing' || sample.tracking === 'notAvailable') return 'starting';
  if (sample.trackingReason === 'relocalizing') return 'lost';
  if (sample.trackingReason === 'excessiveMotion') return 'too_fast';
  if (sample.turnSpeed > FAST_TURN_DEG_PER_S || sample.moveSpeed > FAST_MOVE_M_PER_S) return 'too_fast';
  if (sample.hot) return 'too_hot';
  if (sample.trackingReason === 'insufficientFeatures') return 'low_detail';
  if (sample.dark) return 'too_dark';
  return 'keep_going';
}

export const TIP_TEXT: Record<ScanTip, string> = {
  starting: 'Move the phone a little so it can get its bearings',
  lost: 'Point back at the object from where you paused',
  too_fast: 'Slow down: walk the circle gently',
  too_hot: 'Your iPhone is hot. Let it cool down, then keep going',
  low_detail: 'Aim at the object on a textured surface',
  too_dark: 'More light, please: it is too dark to scan',
  keep_going: 'Keep the object centered and keep walking',
  complete: 'Full circle! Tap Done whenever you like',
};
