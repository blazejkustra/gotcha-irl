import type { Engine, Rates, Snapshot, View } from './engine';
import { densify } from './scene';

export interface TrainOptions {
  readonly engine: Engine;
  readonly views: readonly View[];
  readonly extent: number;
  readonly totalSteps: number;
  readonly maxSplats: number;
  readonly startStep?: number;
  readonly densifyFrom?: number;
  readonly densifyUntil?: number;
  readonly densifyEvery?: number;
  readonly syncEvery?: number;
  readonly seed?: number;
  /** Called after every sync with the finished step count. Return false to stop early. */
  readonly onSync?: (step: number) => boolean | Promise<boolean>;
}

const RATES = { opacity: 0.025, scale: 0.005, rotation: 0.001, color: 0.0025 };
const MEAN_RATE_START = 0.00016;
const MEAN_RATE_END = 0.0000016;

export function seededRandom(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function ratesAt(step: number, totalSteps: number, extent: number): Rates {
  const progress = Math.min(1, step / Math.max(1, totalSteps));
  const mean = Math.exp((1 - progress) * Math.log(MEAN_RATE_START) + progress * Math.log(MEAN_RATE_END)) * extent;
  return { mean, ...RATES };
}

function shuffled(count: number, random: () => number): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** Runs steps from `startStep` to `totalSteps`, densifying on schedule. Returns the step it stopped at. */
export async function train(options: TrainOptions): Promise<number> {
  const { engine, views, extent, totalSteps, maxSplats } = options;
  const densifyFrom = options.densifyFrom ?? Math.round(totalSteps * 0.1);
  const densifyUntil = options.densifyUntil ?? Math.round(totalSteps * 0.6);
  const densifyEvery = options.densifyEvery ?? 100;
  const syncEvery = options.syncEvery ?? 25;
  const random = seededRandom((options.seed ?? 1) + (options.startStep ?? 0));
  let order: number[] = [];
  let step = options.startStep ?? 0;
  engine.resetAdamStep(step);

  while (step < totalSteps) {
    if (order.length === 0) order = shuffled(views.length, random);
    const view = views[order.pop()!]!;
    engine.step(view, ratesAt(step, totalSteps, extent), [random(), random(), random()]);
    step += 1;

    if (step >= densifyFrom && step <= densifyUntil && step % densifyEvery === 0) {
      const snapshot: Snapshot = await engine.snapshot();
      engine.load(densify(snapshot, { extent, maxSplats, random }));
    }
    if (step % syncEvery === 0 || step === totalSteps) {
      await engine.finish();
      if (options.onSync && !(await options.onSync(step))) break;
    }
  }
  return step;
}
