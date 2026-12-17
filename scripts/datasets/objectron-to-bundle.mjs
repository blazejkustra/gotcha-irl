// Dev only: turns an Objectron sample (iPhone video + ARKit poses, C-UDA 1.0) into the capture
// bundle the app writes on the phone, so the training paths can be tested on real handheld data.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readGeometry } from './read-objectron.mjs';

const [sampleDir, outDir, every = '2'] = process.argv.slice(2);
const step = Number(every);
const TRACKING_NORMAL = 3;

function rows(transform) {
  return [0, 1, 2, 3].map((row) => transform.slice(row * 4, row * 4 + 4));
}

function writePointsPly(path, points) {
  const header = `ply\nformat binary_little_endian 1.0\nelement vertex ${points.length}\nproperty float x\nproperty float y\nproperty float z\nend_header\n`;
  const body = new Float32Array(points.flat());
  writeFileSync(path, Buffer.concat([Buffer.from(header), Buffer.from(body.buffer)]));
}

const frames = readGeometry(readFileSync(join(sampleDir, 'geometry.pbdata')));
const picked = frames
  .map((frame, index) => ({ ...frame, index }))
  .filter((frame, index) => index % step === 0 && frame.camera?.tracking === TRACKING_NORMAL);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(outDir, 'images'), { recursive: true });
const allFrames = join(outDir, 'all-frames');
mkdirSync(allFrames);
execFileSync('ffmpeg', [
  '-hide_banner', '-loglevel', 'error', '-noautorotate', '-i', join(sampleDir, 'video.MOV'),
  '-q:v', '2', '-start_number', '0', join(allFrames, '%04d.jpg'),
]);
picked.forEach((frame, order) => {
  renameSync(join(allFrames, `${String(frame.index).padStart(4, '0')}.jpg`), join(outDir, 'images', `frame-${String(order + 1).padStart(3, '0')}.jpg`));
});
rmSync(allFrames, { recursive: true });

const points = new Map();
for (const frame of frames) {
  for (const point of frame.points) points.set(point.map((v) => v.toFixed(4)).join(','), point);
}
writePointsPly(join(outDir, 'raw-points.ply'), [...points.values()]);

const transforms = {
  camera_model: 'PINHOLE',
  frames: picked.map((frame, order) => {
    const k = frame.camera.intrinsics;
    return {
      file_path: `images/frame-${String(order + 1).padStart(3, '0')}.jpg`,
      transform_matrix: rows(frame.camera.transform),
      fl_x: k[0],
      fl_y: k[4],
      cx: k[2],
      cy: k[5],
      w: frame.camera.width,
      h: frame.camera.height,
    };
  }),
  gotcha: { version: 1, source: 'objectron', sample: sampleDir.split('/').slice(-3).join('/') },
};
writeFileSync(join(outDir, 'transforms.json'), `${JSON.stringify(transforms, null, 1)}\n`);
console.log(`${picked.length} frames, ${points.size} raw feature points -> ${outDir}`);
