import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { promisify } from 'node:util';
import { COMPOSE_CONCURRENCY } from './config.mjs';

const run = promisify(execFile);

async function mergeAlpha(image, mask, output) {
  await run('ffmpeg', [
    '-loglevel', 'error', '-y',
    '-i', image,
    '-i', mask,
    '-filter_complex', '[1:v][0:v]scale2ref[mask][photo];[mask]format=gray[alpha];[photo][alpha]alphamerge',
    '-frames:v', '1', '-update', '1',
    output,
  ]);
}

async function inBatches(items, size, work) {
  for (let start = 0; start < items.length; start += size) {
    await Promise.all(items.slice(start, start + size).map(work));
  }
}

/** Writes RGBA training photos (object opaque, background transparent) and returns their relative paths. */
export async function composeTrainingImages(frames, uploadDir, trainDir) {
  mkdirSync(join(trainDir, 'images'), { recursive: true });
  const outputs = [];
  await inBatches(frames.map((frame, index) => ({ frame, index })), COMPOSE_CONCURRENCY, async ({ frame, index }) => {
    const source = join(uploadDir, frame.file_path);
    const stem = basename(frame.file_path, extname(frame.file_path));
    const mask = join(uploadDir, 'masks', `${stem}.png`);
    if (existsSync(mask)) {
      outputs[index] = `images/${stem}.png`;
      await mergeAlpha(source, mask, join(trainDir, outputs[index]));
    } else {
      outputs[index] = `images/${basename(frame.file_path)}`;
      copyFileSync(source, join(trainDir, outputs[index]));
    }
  });
  return outputs;
}
