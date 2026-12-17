import { Directory, File, Paths } from 'expo-file-system';

export type Folder = 'splats' | 'scans' | 'frames' | 'thumbs';

export function folder(name: Folder): Directory {
  const dir = new Directory(Paths.document, name);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function storedFile(relativePath: string): File {
  return new File(Paths.document, relativePath);
}

export function storedDirectory(relativePath: string): Directory {
  return new Directory(Paths.document, relativePath);
}

export function relativePathOf(entry: File | Directory): string {
  const root = Paths.document.uri.endsWith('/') ? Paths.document.uri : `${Paths.document.uri}/`;
  const uri = entry.uri.endsWith('/') ? entry.uri.slice(0, -1) : entry.uri;
  return uri.startsWith(root) ? uri.slice(root.length) : uri;
}

export function deleteQuietly(relativePath: string | null | undefined) {
  if (!relativePath) return;
  const file = storedFile(relativePath);
  if (file.exists) file.delete();
}

export function deleteFolderQuietly(relativePath: string | null | undefined) {
  if (!relativePath) return;
  const dir = storedDirectory(relativePath);
  if (dir.exists) dir.delete();
}
