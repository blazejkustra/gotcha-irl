import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  readPly,
  splatsFromPly,
  axisAngleQuat,
  multiplyQuat,
  quatToMatrix,
  applyMatrix,
  rotateSh1,
  boundsOf,
  writeSpz,
  readSpz,
  renderPreviewPng,
} from './splat-io.mjs';

const [configPath, sourceDir, outDir, previewDir] = process.argv.slice(2);
const objects = JSON.parse(readFileSync(configPath, 'utf8'));
mkdirSync(outDir, { recursive: true });
mkdirSync(previewDir, { recursive: true });

const MIN_ALPHA = 4 / 255;
const TARGET_SIZE = 1;
const FOV_Y_DEGREES = 45;
const SPZ_SH_DEGREE = 1;
const CC0_URL = 'https://creativecommons.org/publicdomain/zero/1.0/';

const zUpToYUp = axisAngleQuat([1, 0, 0], -90);
const round = (v, digits = 4) => Number(v.toFixed(digits));

function reorient(splat, rotation) {
  const matrix = quatToMatrix(rotation);
  return {
    ...splat,
    position: applyMatrix(matrix, splat.position),
    rotation: multiplyQuat(rotation, splat.rotation),
    sh1: splat.sh1 && rotateSh1(splat.sh1, matrix),
  };
}

function centerAndNormalize(splats) {
  const { min, max } = boundsOf(splats.map((s) => s.position));
  const center = min.map((v, k) => (v + max[k]) / 2);
  const factor = TARGET_SIZE / Math.max(...max.map((v, k) => v - min[k]));
  const logFactor = Math.log(factor);
  return splats.map((s) => ({
    ...s,
    position: s.position.map((v, k) => (v - center[k]) * factor),
    logScale: s.logScale.map((v) => v + logFactor),
  }));
}

function suggestedDistance({ min, max }) {
  const radius = Math.hypot(...max.map((v, k) => (v - min[k]) / 2));
  return (radius / Math.sin((FOV_Y_DEGREES * Math.PI) / 360)) * 1.05;
}

function processObject(object) {
  const source = splatsFromPly(readPly(readFileSync(join(sourceDir, object.input))));
  const kept = source.filter((s) => s.alpha >= MIN_ALPHA).map((s) => reorient(s, zUpToYUp));
  const splats = centerAndNormalize(kept);
  const file = `${object.slug}.spz`;
  const bytes = writeSpz(splats, { shDegree: SPZ_SH_DEGREE });
  writeFileSync(join(outDir, file), bytes);

  const decoded = readSpz(readFileSync(join(outDir, file)));
  const bounds = boundsOf(decoded.splats.map((s) => s.position));
  writeFileSync(join(previewDir, `${object.slug}.png`), renderPreviewPng(decoded.splats));
  console.log(object.slug, `${source.length} -> ${decoded.count}`, `${bytes.length} bytes`);

  return {
    slug: object.slug,
    file,
    title: object.title,
    sourceUrl: `https://dx.gl/splat/${object.input}`,
    datasetUrl: 'https://huggingface.co/datasets/dxgl/multiview-datasets',
    originalModelUrl: `https://polyhaven.com/a/${object.polyhavenId}`,
    author: `DX.GL (Gaussian splat), from the Poly Haven model by ${object.modelAuthor}`,
    license: 'CC0-1.0',
    licenseUrl: CC0_URL,
    modified: [
      `removed ${source.length - decoded.count} near-transparent splats`,
      'rotated from Z-up to Y-up',
      'centered at the origin',
      `scaled so the largest side is ${TARGET_SIZE}`,
      `SH reduced from degree 3 to degree ${SPZ_SH_DEGREE}`,
      'converted from PLY to SPZ v2 (gzip)',
    ].join(', '),
    splatCount: decoded.count,
    bytes: bytes.length,
    upAxis: '+Y',
    suggestedDistance: round(suggestedDistance(bounds), 3),
    boundsMin: bounds.min.map((v) => round(v)),
    boundsMax: bounds.max.map((v) => round(v)),
  };
}

const manifest = objects.map(processObject);
writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
