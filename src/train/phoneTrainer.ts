import type { Job } from '@/lib/jobs';

export async function trainOnPhone(_job: Job, _report: (fraction: number) => void): Promise<void> {
  throw new Error('Training on this iPhone is not available in this build. Switch to your Mac in Settings.');
}
