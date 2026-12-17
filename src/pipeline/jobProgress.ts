import type { Job } from '@/lib/jobs';
import { STEP_ORDER, stepIndex } from './jobText';

const STEP_WEIGHTS: Record<(typeof STEP_ORDER)[number], number> = {
  isolating: 0.12,
  framing: 0.02,
  uploading: 0.12,
  training: 0.68,
  rating: 0.06,
};

const MEASURED_STEPS = new Set<Job['state']>(['isolating', 'uploading', 'training']);

export function overallProgress(job: Pick<Job, 'state' | 'progress'>): number {
  const index = stepIndex(job.state);
  if (index >= STEP_ORDER.length) return 1;
  if (index < 0) return 0;
  let total = 0;
  for (const step of STEP_ORDER.slice(0, index)) total += STEP_WEIGHTS[step];
  const current = STEP_ORDER[index]!;
  total += STEP_WEIGHTS[current] * (MEASURED_STEPS.has(job.state) ? job.progress : 0.5);
  return Math.min(0.99, total);
}
