import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { LIMITS } from '@shared/rating';
import { folder, relativePathOf, storedDirectory } from './files';

const FRAME_POSITIONS = [0.12, 0.37, 0.62, 0.87];
const SENSOR_TO_PORTRAIT_DEGREES = 90;
const JPEG_QUALITY = 0.72;
const IMAGE_NAME = /\.(heic|jpe?g|png)$/i;

export function pickKeyImages(names: readonly string[]): string[] {
  const sorted = [...names].sort();
  if (sorted.length === 0) return [];
  const picked = FRAME_POSITIONS.map((position) => sorted[Math.min(sorted.length - 1, Math.floor(position * sorted.length))]!);
  return [...new Set(picked)];
}

export function listImageNames(imagesDir: string): string[] {
  const dir = storedDirectory(imagesDir);
  if (!dir.exists) return [];
  return dir
    .list()
    .filter((entry): entry is File => entry instanceof File && IMAGE_NAME.test(entry.name))
    .map((entry) => entry.name);
}

/** Scan photos are stored in the camera sensor's landscape orientation; key frames are upright. */
async function saveKeyFrame(source: File, name: string): Promise<string> {
  const original = await ImageManipulator.manipulate(source.uri).renderAsync();
  const scale = Math.min(1, LIMITS.frameMaxEdgePx / Math.max(original.width, original.height));
  const context = ImageManipulator.manipulate(original);
  context.rotate(SENSOR_TO_PORTRAIT_DEGREES);
  context.resize({ width: Math.round(original.height * scale), height: Math.round(original.width * scale) });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  const output = new File(folder('frames'), `${name}.jpg`);
  if (output.exists) output.delete();
  new File(saved.uri).moveSync(output);
  return relativePathOf(output);
}

export async function extractKeyFrames(imagesDir: string, baseName: string): Promise<string[]> {
  const dir = storedDirectory(imagesDir);
  const paths: string[] = [];
  for (const [index, name] of pickKeyImages(listImageNames(imagesDir)).entries()) {
    paths.push(await saveKeyFrame(new File(dir, name), `${baseName}-${index}`));
  }
  if (paths.length < 3) throw new Error('Not enough photos were saved to pick key frames.');
  return paths;
}
