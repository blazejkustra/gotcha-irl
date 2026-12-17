import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));

export const SERVER_VERSION = 1;
export const SERVICE_TYPE = '_gotchairl._tcp';
export const PORT = Number(process.env.GOTCHA_SERVER_PORT ?? 8790);
export const DATA_DIR = process.env.GOTCHA_SERVER_DATA ?? join(root, 'data');
export const BRUSH_BINARY = join(root, '.tools', 'brush-app-aarch64-apple-darwin', 'brush_app');
export const INSTALL_SCRIPT = join(root, 'install-brush.sh');

export const TRAINING = {
  totalSteps: Number(process.env.GOTCHA_TRAIN_STEPS ?? 5000),
  checkpointEvery: 500,
  maxResolution: 960,
  shDegree: 1,
  maxSplats: 300_000,
  growthGradThreshold: 0.00002,
};

export const MAX_UPLOAD_BYTES = 32 * 1024 * 1024;
export const COMPOSE_CONCURRENCY = 6;
