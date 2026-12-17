import { File, UploadType } from 'expo-file-system';
import { Capture } from '@modules/capture';

export type RemoteState = 'receiving' | 'queued' | 'preparing' | 'training' | 'converting' | 'done' | 'failed';

export interface RemoteJob {
  readonly state: RemoteState;
  readonly step: number;
  readonly totalSteps?: number;
  readonly error?: string | null;
  readonly files: readonly string[];
}

const DISCOVERY_MS = 2500;
const REQUEST_TIMEOUT_MS = 15_000;

export class MacUnreachableError extends Error {
  constructor(detail?: string) {
    super(
      `Can't reach your Mac. Start the Gotcha IRL server on it and keep both on the same Wi-Fi.${detail ? ` (${detail})` : ''}`,
    );
    this.name = 'MacUnreachableError';
  }
}

export const LOCAL_NETWORK_DENIED_MESSAGE =
  'Gotcha IRL needs Local Network access to find your Mac. Tap Allow if iOS asks, or turn on Local Network for Gotcha IRL in Settings.';

export class LocalNetworkDeniedError extends Error {
  constructor() {
    super(LOCAL_NETWORK_DENIED_MESSAGE);
    this.name = 'LocalNetworkDeniedError';
  }
}

export class MacTrainingError extends Error {
  constructor(message: string) {
    super(`Your Mac couldn't build this scan. ${message}`);
    this.name = 'MacTrainingError';
  }
}

async function request(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    throw new MacUnreachableError(error instanceof Error ? error.message : undefined);
  } finally {
    clearTimeout(timer);
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await request(url, init);
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !body) throw new MacTrainingError(body?.error ?? `Status ${response.status}.`);
  return body;
}

export async function isGotchaServer(url: string): Promise<boolean> {
  try {
    const health = await requestJson<{ app?: string }>(`${url}/health`);
    return health.app === 'gotcha-irl';
  } catch {
    return false;
  }
}

/**
 * Finds a reconstruction server, trying the address saved in Settings first and then Bonjour.
 * Throws LocalNetworkDeniedError when iOS blocks the search.
 */
export async function findServer(saved: string | null): Promise<string | null> {
  if (saved && (await isGotchaServer(saved))) return saved;
  const search = await Capture.findServers(DISCOVERY_MS).catch(() => ({ servers: [], localNetworkDenied: false }));
  if (search.localNetworkDenied) throw new LocalNetworkDeniedError();
  for (const server of search.servers) {
    if (await isGotchaServer(server.url)) return server.url;
  }
  return null;
}

export const remoteJob = (server: string, jobId: string) => requestJson<RemoteJob>(`${server}/jobs/${jobId}`);

export async function uploadFile(server: string, jobId: string, path: string, file: File): Promise<void> {
  let result;
  try {
    result = await file.upload(`${server}/jobs/${jobId}/files/${path}`, { httpMethod: 'PUT', uploadType: UploadType.BINARY_CONTENT });
  } catch (error) {
    throw new MacUnreachableError(error instanceof Error ? error.message : undefined);
  }
  if (result.status !== 200) throw new MacTrainingError(`Upload of ${path} failed with status ${result.status}.`);
}

export const startTraining = (server: string, jobId: string) =>
  requestJson<RemoteJob>(`${server}/jobs/${jobId}/train`, { method: 'POST' });

export async function downloadResult(server: string, jobId: string, destination: File): Promise<void> {
  if (destination.exists) destination.delete();
  try {
    await File.downloadFileAsync(`${server}/jobs/${jobId}/result`, destination);
  } catch (error) {
    throw new MacUnreachableError(error instanceof Error ? error.message : undefined);
  }
}

export async function forgetRemoteJob(server: string, jobId: string): Promise<void> {
  await request(`${server}/jobs/${jobId}`, { method: 'DELETE' }).catch(() => undefined);
}
