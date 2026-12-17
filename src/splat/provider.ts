import type { File } from 'expo-file-system';
import type { SplatJobState } from '@shared/splatJobs';

export type ProviderId = 'kiri' | 'mock';

export interface SplatProvider {
  readonly id: ProviderId;
  readonly name: string;
  submit(video: File, onProgress: (fraction: number) => void): Promise<string>;
  status(remoteId: string): Promise<SplatJobState>;
  download(remoteId: string, destinationName: string): Promise<File>;
  pollIntervalMs(): Promise<number>;
}
