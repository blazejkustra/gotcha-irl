import { unzipSync } from 'fflate';

const SPLAT_EXTENSIONS = ['.ply', '.spz', '.splat'];

export function largestSplatEntry(zipBytes: Uint8Array): { name: string; bytes: Uint8Array } | null {
  const entries = unzipSync(zipBytes, {
    filter: (file) => SPLAT_EXTENSIONS.some((extension) => file.name.toLowerCase().endsWith(extension)),
  });
  let best: { name: string; bytes: Uint8Array } | null = null;
  for (const [name, bytes] of Object.entries(entries)) {
    if (!best || bytes.byteLength > best.bytes.byteLength) best = { name, bytes };
  }
  return best;
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot).toLowerCase() : '';
}
