import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';

const [bundleDir, serverUrl = 'http://localhost:8790', jobId = `cli-${Date.now()}`] = process.argv.slice(2);
if (!bundleDir) {
  console.error('Usage: node server/send-bundle.mjs <bundle dir> [server url] [job id]');
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(path, init) {
  const response = await fetch(`${serverUrl}/jobs/${jobId}${path}`, init);
  if (!response.ok) throw new Error(`${init?.method ?? 'GET'} ${path}: ${response.status} ${await response.text()}`);
  return response;
}

function bundleFiles() {
  const transforms = JSON.parse(readFileSync(join(bundleDir, 'transforms.json'), 'utf8'));
  const masks = transforms.frames
    .map((frame) => `masks/${basename(frame.file_path, extname(frame.file_path))}.png`)
    .filter((path) => existsSync(join(bundleDir, path)));
  const points = ['points.ply'].filter((path) => existsSync(join(bundleDir, path)));
  return [...transforms.frames.map((frame) => frame.file_path), ...masks, ...points, 'transforms.json'];
}

async function upload() {
  const received = new Set((await (await request('')).json()).files);
  const pending = bundleFiles().filter((path) => !received.has(path));
  console.log(`uploading ${pending.length} files (${received.size} already on the server)`);
  for (const path of pending) {
    await request(`/files/${path}`, { method: 'PUT', body: readFileSync(join(bundleDir, path)) });
  }
}

async function readStatus() {
  const status = await (await request('')).json();
  if (status.state === 'failed') throw new Error(status.error);
  return status;
}

async function waitForModel() {
  let status = await readStatus();
  let last = '';
  while (status.state !== 'done') {
    const line = `${status.state} ${status.step ?? 0}/${status.totalSteps ?? '?'}`;
    if (line !== last) console.log(line);
    last = line;
    await sleep(1000);
    status = await readStatus();
  }
  return status;
}

const started = Date.now();
await upload();
await request('/train', { method: 'POST' });
const status = await waitForModel();
const result = Buffer.from(await (await request('/result')).arrayBuffer());
const output = join(bundleDir, `${jobId}.spz`);
writeFileSync(output, result);
console.log(`${status.splats} splats, ${result.length} bytes in ${Math.round((Date.now() - started) / 1000)} s -> ${output}`);
