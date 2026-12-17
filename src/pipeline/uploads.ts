interface BundleTransforms {
  readonly frames: readonly { readonly file_path: string }[];
}

const stemOf = (path: string) => path.replace(/^.*\//, '').replace(/\.[^.]+$/, '');

/** Files the Mac needs to train a scan, with `transforms.json` last so it marks a complete upload. */
export function bundleUploads(transformsJson: string, exists: (path: string) => boolean): string[] {
  const { frames } = JSON.parse(transformsJson) as BundleTransforms;
  const photos = frames.map((frame) => frame.file_path);
  const masks = photos.map((path) => `masks/${stemOf(path)}.png`).filter(exists);
  const points = ['points.ply'].filter(exists);
  return [...photos, ...masks, ...points, 'transforms.json'];
}
