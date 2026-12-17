import type { Job } from '@/lib/jobs';

export const STEP_ORDER = ['framing', 'uploading', 'processing', 'downloading', 'rating'] as const;

export const STEP_LABELS: Record<(typeof STEP_ORDER)[number], string> = {
  framing: 'Pick key frames',
  uploading: 'Upload video',
  processing: 'Build 3D splat',
  downloading: 'Download splat',
  rating: 'Rate with AI',
};

export function jobHeadline(job: Pick<Job, 'state' | 'progress' | 'nextAttemptAt'>): string {
  if (job.nextAttemptAt > Date.now()) return 'Waiting to retry';
  switch (job.state) {
    case 'framing':
      return 'Picking key frames';
    case 'uploading':
      return `Uploading video ${Math.round(job.progress * 100)}%`;
    case 'processing':
      return 'Building 3D splat';
    case 'downloading':
      return 'Downloading splat';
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
  const index = STEP_ORDER.indexOf(state as (typeof STEP_ORDER)[number]);
  return index;
}
