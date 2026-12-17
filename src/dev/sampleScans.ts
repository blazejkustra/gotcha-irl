import { Directory, File, Paths } from 'expo-file-system';
import { storedDirectory } from '@/lib/files';
import { newId } from '@/lib/ids';
import { startScan } from '@/pipeline/processor';
import { scanPaths } from '@/pipeline/scanPaths';

export interface SampleScan {
  readonly name: string;
  readonly frames: number;
}

/**
 * Development only: recorded capture bundles pushed into the app's Documents/dev-scans folder
 * (see scripts/push-sample-scans.sh), so the simulator, which has no ARKit camera, can run a real scan.
 */
const samplesRoot = () => new Directory(Paths.document, 'dev-scans');

function frameCount(dir: Directory): number {
  const transforms = new File(dir, 'transforms.json');
  if (!transforms.exists) return 0;
  return (JSON.parse(transforms.textSync()) as { frames: unknown[] }).frames.length;
}

export function listSampleScans(): SampleScan[] {
  const root = samplesRoot();
  if (!root.exists) return [];
  return root
    .list()
    .filter((entry): entry is Directory => entry instanceof Directory)
    .map((dir) => ({ name: dir.name, frames: frameCount(dir) }))
    .filter((sample) => sample.frames > 0);
}

export async function startSampleScan(name: string): Promise<string> {
  const id = newId();
  const target = storedDirectory(scanPaths(id).dir);
  target.parentDirectory.create({ intermediates: true, idempotent: true });
  new Directory(samplesRoot(), name).copySync(target);
  return startScan(id, frameCount(target), 'sample');
}
