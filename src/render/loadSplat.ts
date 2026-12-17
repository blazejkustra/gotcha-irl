import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { gunzipSync } from 'fflate';

const GZIP_MAGIC = [0x1f, 0x8b];

function isGzipped(bytes: Uint8Array) {
  return bytes[0] === GZIP_MAGIC[0] && bytes[1] === GZIP_MAGIC[1];
}

export async function readSplatBytes(uri: string): Promise<Uint8Array> {
  const bytes = await new File(uri).bytes();
  return isGzipped(bytes) ? gunzipSync(bytes) : bytes;
}

export async function localUriForModule(moduleId: number): Promise<string> {
  const asset = Asset.fromModule(moduleId);
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error('Bundled splat is missing from the app.');
  return asset.localUri;
}
