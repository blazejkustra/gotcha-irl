export interface ScanPaths {
  readonly dir: string;
  readonly images: string;
  readonly transforms: string;
  readonly checkpoint: string;
  readonly splat: string;
}

export function scanPaths(id: string): ScanPaths {
  const dir = `scans/${id}`;
  return {
    dir,
    images: `${dir}/images`,
    transforms: `${dir}/transforms.json`,
    checkpoint: `${dir}/checkpoint`,
    splat: `splats/${id}.spz`,
  };
}
