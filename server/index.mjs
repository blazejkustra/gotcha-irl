import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { hostname, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { BRUSH_BINARY, INSTALL_SCRIPT, MAX_UPLOAD_BYTES, PORT, SERVER_VERSION, SERVICE_TYPE } from './config.mjs';
import {
  deleteJobFiles,
  isJobId,
  isUploadPath,
  listJobIds,
  listUploads,
  readState,
  resultPath,
  uploadDir,
  writeAtomically,
  writeState,
} from './store.mjs';
import { enqueue, isBusy } from './trainer.mjs';

const UNFINISHED = new Set(['queued', 'preparing', 'training', 'converting']);

function sendJson(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_UPLOAD_BYTES) {
        reject(new Error('File too large.'));
        request.destroy();
      } else {
        chunks.push(chunk);
      }
    });
    request.on('end', () => resolve(Buffer.concat(chunks)));
    request.on('error', reject);
  });
}

function jobStatus(id) {
  const state = readState(id) ?? { id, state: 'receiving', step: 0 };
  return { ...state, files: listUploads(id) };
}

function missingPhotos(id) {
  const transforms = JSON.parse(readFileSync(join(uploadDir(id), 'transforms.json'), 'utf8'));
  const received = new Set(listUploads(id));
  return transforms.frames.map((frame) => frame.file_path).filter((path) => !received.has(path));
}

function startTraining(id, response) {
  if (!existsSync(join(uploadDir(id), 'transforms.json'))) {
    return sendJson(response, 400, { error: 'transforms.json has not been uploaded.' });
  }
  const missing = missingPhotos(id);
  if (missing.length > 0) return sendJson(response, 400, { error: 'Some photos are missing.', missing });
  const state = readState(id)?.state;
  if (state !== 'done' && !isBusy(id)) enqueue(id);
  return sendJson(response, 202, jobStatus(id));
}

function sendResult(id, response) {
  const path = resultPath(id);
  if (!existsSync(path)) return sendJson(response, 404, { error: 'The model is not ready yet.' });
  response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': statSync(path).size });
  createReadStream(path).pipe(response);
}

async function saveUpload(id, path, request, response) {
  if (!isUploadPath(path)) return sendJson(response, 400, { error: `Unexpected file ${path}.` });
  const bytes = await readBody(request);
  writeAtomically(join(uploadDir(id), path), bytes);
  if (!readState(id)) writeState(id, { state: 'receiving' });
  return sendJson(response, 200, { saved: path, bytes: bytes.length });
}

async function route(request, response) {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const method = request.method ?? 'GET';

  if (method === 'GET' && url.pathname === '/health') {
    return sendJson(response, 200, { app: 'gotcha-irl', version: SERVER_VERSION, trainer: 'brush 0.3.0', name: hostname() });
  }
  if (parts[0] !== 'jobs' || !parts[1] || !isJobId(parts[1])) return sendJson(response, 404, { error: 'Not found.' });

  const id = parts[1];
  const action = parts[2];
  if (method === 'GET' && !action) return sendJson(response, 200, jobStatus(id));
  if (method === 'DELETE' && !action) {
    if (isBusy(id)) return sendJson(response, 409, { error: 'The model is still training.' });
    deleteJobFiles(id);
    return sendJson(response, 200, { deleted: id });
  }
  if (method === 'PUT' && action === 'files') return saveUpload(id, parts.slice(3).join('/'), request, response);
  if (method === 'POST' && action === 'train') return startTraining(id, response);
  if (method === 'GET' && action === 'result') return sendResult(id, response);
  return sendJson(response, 404, { error: 'Not found.' });
}

function handle(request, response) {
  route(request, response).catch((error) => {
    console.error(error);
    if (!response.headersSent) sendJson(response, 500, { error: error.message });
  });
}

function ensureBrush() {
  if (existsSync(BRUSH_BINARY)) return;
  const install = spawnSync('bash', [INSTALL_SCRIPT], { stdio: 'inherit' });
  if (install.status !== 0) process.exit(1);
}

function advertise() {
  const advert = spawn('dns-sd', ['-R', `Gotcha IRL on ${hostname().replace(/\.local$/, '')}`, SERVICE_TYPE, 'local', String(PORT)], {
    stdio: 'ignore',
  });
  process.on('exit', () => advert.kill());
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
}

function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((address) => address && address.family === 'IPv4' && !address.internal)
    .map((address) => `http://${address.address}:${PORT}`);
}

function resumeUnfinishedJobs() {
  for (const id of listJobIds()) {
    if (UNFINISHED.has(readState(id)?.state)) enqueue(id);
  }
}

ensureBrush();
createServer(handle).listen(PORT, '0.0.0.0', () => {
  advertise();
  console.log(`Gotcha IRL reconstruction server is running on port ${PORT}.`);
  for (const address of lanAddresses()) console.log(`  ${address}`);
  console.log('The app finds it automatically on the same Wi-Fi. Keep this window open while you scan.');
  resumeUnfinishedJobs();
});
