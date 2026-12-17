import type { Job } from '@/lib/jobs';

export const STEP_ORDER = ['isolating', 'framing', 'uploading', 'training', 'rating'] as const;

export const STEP_LABELS: Record<(typeof STEP_ORDER)[number], string> = {
  isolating: 'Find the object',
  framing: 'Pick key frames',
  uploading: 'Send to your Mac',
  training: 'Build 3D splats',
  rating: 'Rate with AI',
};

const STAGE_TEXT: Record<string, string> = {
  searching: 'Looking for your Mac',
  queued: 'Waiting for your Mac',
  preparing: 'Preparing photos',
  training: 'Training splats',
  converting: 'Packing the model',
  downloading: 'Bringing it home',
};

export function stageText(stage: string | null): string | null {
  return stage ? (STAGE_TEXT[stage] ?? null) : null;
}

export function jobHeadline(job: Pick<Job, 'state' | 'progress' | 'nextAttemptAt'>): string {
  if (job.nextAttemptAt > Date.now()) return 'Waiting to retry';
  switch (job.state) {
    case 'isolating':
      return 'Finding the object';
    case 'framing':
      return 'Picking key frames';
    case 'uploading':
      return `Sending photos ${Math.round(job.progress * 100)}%`;
    case 'training':
      return `Building 3D splats ${Math.round(job.progress * 100)}%`;
    case 'awaiting_consent':
      return 'Ready to rate: needs your OK';
    case 'rating':
      return 'Rating with AI';
    case 'rejected_person':
      return 'Objects only: this scan was not saved';
    case 'failed':
      return 'Scan failed: tap to retry';
    case 'done':
      return 'Ready to reveal';
  }
}

export function stepIndex(state: Job['state']): number {
  if (state === 'awaiting_consent') return STEP_ORDER.indexOf('rating');
  if (state === 'done') return STEP_ORDER.length;
  return STEP_ORDER.indexOf(state as (typeof STEP_ORDER)[number]);
}
