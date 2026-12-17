import type { Job } from '@/lib/jobs';
import { STEP_ORDER, stepIndex } from './jobText';

const STEP_WEIGHTS: Record<(typeof STEP_ORDER)[number], number> = {
  framing: 0.05,
  uploading: 0.2,
  processing: 0.55,
  downloading: 0.08,
  rating: 0.12,
};

const EXPECTED_BUILD_MS = 4 * 60 * 1000;

export function overallProgress(job: Pick<Job, 'state' | 'progress' | 'updatedAt'>, now: number): number {
  const index = stepIndex(job.state);
  if (index >= STEP_ORDER.length) return 1;
  if (index < 0) return 0;
  let total = 0;
  for (const step of STEP_ORDER.slice(0, index)) total += STEP_WEIGHTS[step];
  const current = STEP_ORDER[index]!;
  total += STEP_WEIGHTS[current] * withinStep(job, now);
  return Math.min(0.99, total);
}

function withinStep(job: Pick<Job, 'state' | 'progress' | 'updatedAt'>, now: number): number {
  if (job.state === 'uploading') return job.progress;
  if (job.state === 'processing') {
    const elapsed = Math.max(0, now - job.updatedAt);
    return 1 - Math.exp(-elapsed / EXPECTED_BUILD_MS);
  }
  return 0.5;
}
