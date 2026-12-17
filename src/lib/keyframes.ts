import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { createVideoPlayer, type VideoPlayer, type VideoThumbnail } from 'expo-video';
import { LIMITS } from '@shared/rating';
import { folder, relativePathOf } from './files';

const FRAME_POSITIONS = [0.12, 0.37, 0.62, 0.87];
const READY_TIMEOUT_MS = 15_000;
const JPEG_QUALITY = 0.72;

function waitUntilReady(player: VideoPlayer): Promise<void> {
  if (player.status === 'readyToPlay') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      subscription.remove();
      reject(new Error('The video could not be opened.'));
    }, READY_TIMEOUT_MS);
    const subscription = player.addListener('statusChange', ({ status, error }) => {
      if (status === 'readyToPlay') {
        clearTimeout(timer);
        subscription.remove();
        resolve();
      } else if (status === 'error') {
        clearTimeout(timer);
        subscription.remove();
        reject(new Error(error?.message ?? 'The video could not be opened.'));
      }
    });
  });
}

async function saveFrame(thumbnail: VideoThumbnail, name: string): Promise<string> {
  const longEdge = Math.max(thumbnail.width, thumbnail.height);
  const scale = Math.min(1, LIMITS.frameMaxEdgePx / longEdge);
  const context = ImageManipulator.manipulate(thumbnail);
  context.resize({ width: Math.round(thumbnail.width * scale), height: Math.round(thumbnail.height * scale) });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  const output = new File(folder('frames'), `${name}.jpg`);
  if (output.exists) output.delete();
  new File(saved.uri).moveSync(output);
  return relativePathOf(output);
}

export async function extractKeyFrames(videoUri: string, baseName: string): Promise<string[]> {
  const player = createVideoPlayer(videoUri);
  try {
    await waitUntilReady(player);
    const duration = player.duration > 0 ? player.duration : 1;
    const times = FRAME_POSITIONS.map((position) => position * duration);
    const thumbnails = await player.generateThumbnailsAsync(times);
    const paths: string[] = [];
    for (const [index, thumbnail] of thumbnails.entries()) {
      paths.push(await saveFrame(thumbnail, `${baseName}-${index}`));
    }
    if (paths.length < 3) throw new Error('Not enough frames could be read from the video.');
    return paths;
  } finally {
    player.release();
  }
}
