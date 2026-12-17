import { z } from 'zod';

export const SPLAT_JOB_STATES = ['uploading', 'processing', 'queued', 'failed', 'done', 'expired'] as const;
export type SplatJobState = (typeof SPLAT_JOB_STATES)[number];

export const JOB_ID_PATTERN = /^[a-f0-9]{32}$/;

export const SPLAT_LIMITS = {
  maxVideoBytes: 150_000_000,
  videoContentTypes: ['video/mp4', 'video/quicktime'],
  jobsPerInstallPerHour: 3,
} as const;

export const CreateJobResponseSchema = z.object({
  jobId: z.string().regex(JOB_ID_PATTERN),
});

export const JobStatusResponseSchema = z.object({
  state: z.enum(SPLAT_JOB_STATES),
});

export const JobResultResponseSchema = z.object({
  url: z.url(),
});

export type CreateJobResponse = z.infer<typeof CreateJobResponseSchema>;
export type JobStatusResponse = z.infer<typeof JobStatusResponseSchema>;
export type JobResultResponse = z.infer<typeof JobResultResponseSchema>;
