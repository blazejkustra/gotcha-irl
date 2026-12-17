import { z } from 'zod';
import { JOB_ID_PATTERN, type SplatJobState } from '../../shared/splatJobs';
import { upstreamError } from './http';
import { streamingMultipart } from './multipart';

const KIRI_BASE_URL = 'https://api.kiriengine.app/api/v1/open';

const KIRI_STATES = new Map<number, SplatJobState>([
  [-1, 'uploading'],
  [0, 'processing'],
  [1, 'failed'],
  [2, 'done'],
  [3, 'queued'],
  [4, 'expired'],
]);

const CreateJobSchema = z.object({ code: z.literal(0), data: z.object({ serialize: z.string().regex(JOB_ID_PATTERN) }) });
const StatusSchema = z.object({ code: z.literal(0), data: z.object({ status: z.number().int() }) });
const ModelZipSchema = z.object({ code: z.literal(0), data: z.object({ modelUrl: z.url() }) });

export interface VideoUpload {
  stream: ReadableStream<Uint8Array>;
  contentType: string;
  length: number;
}

export interface KiriClient {
  createVideoJob(video: VideoUpload): Promise<string>;
  jobState(jobId: string): Promise<SplatJobState>;
  modelUrl(jobId: string): Promise<string>;
}

export function createKiriClient(apiKey: string, fetchFn: typeof fetch): KiriClient {
  const authorization = `Bearer ${apiKey}`;

  async function call<T>(path: string, init: RequestInit, schema: z.ZodType<T>): Promise<T> {
    const response = await fetchFn(`${KIRI_BASE_URL}${path}`, {
      ...init,
      headers: { ...init.headers, authorization },
    });
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!response.ok || !parsed.success) {
      console.error('kiri request failed', { path: path.split('?')[0], status: response.status });
      throw upstreamError('The splat service is unavailable. Try again shortly.');
    }
    return parsed.data;
  }

  return {
    async createVideoJob(video) {
      const multipart = streamingMultipart(
        { isMesh: '0', isMask: '1' },
        { field: 'videoFile', fileName: videoFileName(video.contentType), ...video },
      );
      const result = await call(
        '/3dgs/video',
        {
          method: 'POST',
          headers: { 'content-type': multipart.contentType, 'content-length': String(multipart.length) },
          body: multipart.body,
        },
        CreateJobSchema,
      );
      return result.data.serialize;
    },

    async jobState(jobId) {
      const result = await call(`/model/getStatus?serialize=${jobId}`, { method: 'GET' }, StatusSchema);
      const state = KIRI_STATES.get(result.data.status);
      if (!state) {
        console.error('kiri returned unknown status', { status: result.data.status });
        throw upstreamError('The splat service returned an unknown job state.');
      }
      return state;
    },

    async modelUrl(jobId) {
      const result = await call(`/model/getModelZip?serialize=${jobId}`, { method: 'GET' }, ModelZipSchema);
      return result.data.modelUrl;
    },
  };
}

function videoFileName(contentType: string): string {
  return contentType === 'video/quicktime' ? 'capture.mov' : 'capture.mp4';
}
