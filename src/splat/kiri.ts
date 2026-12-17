import { File } from 'expo-file-system';
import { createSplatJob, getSplatJobState, getSplatResultUrl } from '@/lib/api';
import { folder } from '@/lib/files';
import type { SplatProvider } from './provider';
import { extensionOf, largestSplatEntry } from './unzip';

const POLL_INTERVAL_MS = 15_000;

async function downloadResult(remoteId: string, destinationName: string): Promise<File> {
  const url = await getSplatResultUrl(remoteId);
  const zip = new File(folder('downloads'), `${remoteId}.zip`);
  if (zip.exists) zip.delete();
  await File.downloadFileAsync(url, zip);
  try {
    const entry = largestSplatEntry(await zip.bytes());
    if (!entry) throw new Error('The 3D file from the splat service was empty.');
    const output = new File(folder('splats'), `${destinationName}${extensionOf(entry.name)}`);
    if (output.exists) output.delete();
    output.create();
    output.write(entry.bytes);
    return output;
  } finally {
    if (zip.exists) zip.delete();
  }
}

export const kiriProvider: SplatProvider = {
  id: 'kiri',
  name: 'KIRI Engine',
  submit: (video, onProgress) => createSplatJob(video, onProgress),
  status: (remoteId) => getSplatJobState(remoteId),
  download: downloadResult,
  pollIntervalMs: async () => POLL_INTERVAL_MS,
};
