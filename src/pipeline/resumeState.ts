import type { Job, JobState } from '@/lib/jobs';

export function stateToResume(job: Pick<Job, 'framePaths' | 'remoteId' | 'splatPath'>, consentGranted: boolean): JobState {
  if (job.framePaths.length < 3) return 'framing';
  if (!job.remoteId) return 'uploading';
  if (!job.splatPath) return 'processing';
  return consentGranted ? 'rating' : 'awaiting_consent';
}
