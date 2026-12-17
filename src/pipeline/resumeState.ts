import type { Job, JobState } from '@/lib/jobs';

export const MIN_KEY_FRAMES = 3;

type Progress = Pick<Job, 'isolated' | 'framePaths' | 'trainer' | 'splatPath'>;

/** Where a scan picks up after a restart: each step's output is on disk, so finished steps are skipped. */
export function stateToResume(job: Progress, consentGranted: boolean): JobState {
  if (!job.isolated) return 'isolating';
  if (job.framePaths.length < MIN_KEY_FRAMES) return 'framing';
  if (!job.splatPath) return job.trainer === 'mac' ? 'uploading' : 'training';
  return consentGranted ? 'rating' : 'awaiting_consent';
}

export function shouldReportProgress(previous: { fraction: number; stage: string | null }, next: { fraction: number; stage: string | null }): boolean {
  return next.stage !== previous.stage || Math.abs(next.fraction - previous.fraction) >= 0.01 || next.fraction >= 1;
}
