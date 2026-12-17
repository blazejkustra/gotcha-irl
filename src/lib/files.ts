import { Directory, File, Paths } from 'expo-file-system';

export type Folder = 'splats' | 'videos' | 'frames' | 'thumbs' | 'downloads';

export function folder(name: Folder): Directory {
  const dir = new Directory(Paths.document, name);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function storedFile(relativePath: string): File {
  return new File(Paths.document, relativePath);
}

export function relativePathOf(file: File): string {
  const root = Paths.document.uri.endsWith('/') ? Paths.document.uri : `${Paths.document.uri}/`;
  return file.uri.startsWith(root) ? file.uri.slice(root.length) : file.uri;
}

export function deleteQuietly(relativePath: string | null | undefined) {
  if (!relativePath) return;
  const file = storedFile(relativePath);
  if (file.exists) file.delete();
}
