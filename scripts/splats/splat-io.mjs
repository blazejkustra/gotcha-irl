import { gunzipSync, gzipSync, deflateSync, crc32 } from 'node:zlib';

export const SH_C0 = 0.28209479177387814;
const SPZ_MAGIC = 0x5053474e;
const SPZ_COLOR_SCALE = 0.15;
const SH1_BITS = 5;

const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));

function parsePlyHeader(bytes) {
  const marker = Buffer.from('end_header\n');
  const end = Buffer.from(bytes).indexOf(marker);
  if (end < 0) throw new Error('PLY header missing end_header');
  const lines = Buffer.from(bytes.subarray(0, end)).toString('latin1').split('\n');
  if (!lines.some((l) => l.startsWith('format binary_little_endian'))) {
    throw new Error('only binary_little_endian PLY is supported');
  }
  const count = Number(lines.find((l) => l.startsWith('element vertex')).split(' ')[2]);
  const props = lines.filter((l) => l.startsWith('property')).map((l) => l.split(' '));
  if (props.some(([, type]) => type !== 'float')) throw new Error('expected float properties only');
  return { count, names: props.map((p) => p[2]), dataStart: end + marker.length };
}

export function readPly(bytes) {
  const { count, names, dataStart } = parsePlyHeader(bytes);
  const stride = names.length;
  const view = new DataView(bytes.buffer, bytes.byteOffset + dataStart, count * stride * 4);
  const columns = Object.fromEntries(names.map((n) => [n, new Float32Array(count)]));
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < stride; k++) {
      columns[names[k]][i] = view.getFloat32((i * stride + k) * 4, true);
    }
  }
  return { count, columns };
}

export function shCoeffsPerChannel(columns) {
  const rest = Object.keys(columns).filter((n) => n.startsWith('f_rest_')).length;
  return rest / 3;
}

export function splatsFromPly({ count, columns }) {
  const perChannel = shCoeffsPerChannel(columns);
  const c = columns;
  return Array.from({ length: count }, (_, i) => ({
    position: [c.x[i], c.y[i], c.z[i]],
    logScale: [c.scale_0[i], c.scale_1[i], c.scale_2[i]],
    rotation: normalizeQuat([c.rot_0[i], c.rot_1[i], c.rot_2[i], c.rot_3[i]]),
    alpha: sigmoid(c.opacity[i]),
    dc: [c.f_dc_0[i], c.f_dc_1[i], c.f_dc_2[i]],
    sh1: perChannel >= 3 ? readSh1(columns, perChannel, i) : null,
  }));
}

function readSh1(columns, perChannel, i) {
  return [0, 1, 2].map((coef) =>
    [0, 1, 2].map((channel) => columns[`f_rest_${channel * perChannel + coef}`][i]),
  );
}

export function normalizeQuat([w, x, y, z]) {
  const n = Math.hypot(w, x, y, z) || 1;
  return [w / n, x / n, y / n, z / n];
}

export function multiplyQuat([aw, ax, ay, az], [bw, bx, by, bz]) {
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ];
}

export function quatToMatrix([w, x, y, z]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}

export const applyMatrix = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);

export function axisAngleQuat(axis, degrees) {
  const half = (degrees * Math.PI) / 360;
  const s = Math.sin(half);
  return [Math.cos(half), axis[0] * s, axis[1] * s, axis[2] * s];
}

export function rotateSh1(sh1, matrix) {
  const rotated = [[], [], []];
  for (let channel = 0; channel < 3; channel++) {
    const v = [-sh1[2][channel], -sh1[0][channel], sh1[1][channel]];
    const [x, y, z] = applyMatrix(matrix, v);
    rotated[0][channel] = -y;
    rotated[1][channel] = z;
    rotated[2][channel] = -x;
  }
  return rotated;
}

const quantizeSh1 = (value) => {
  const step = 1 << (8 - SH1_BITS);
  const q = Math.round((value * 128 + 128) / step) * step;
  return Math.max(0, Math.min(255, q));
};

function packFixed24(target, offset, value, fractionalBits) {
  const fixed = Math.round(value * (1 << fractionalBits));
  target[offset] = fixed & 0xff;
  target[offset + 1] = (fixed >> 8) & 0xff;
  target[offset + 2] = (fixed >> 16) & 0xff;
}

export function writeSpz(splats, { fractionalBits = 12, shDegree = 1 } = {}) {
  const n = splats.length;
  const shBytes = shDegree === 1 ? 9 : 0;
  const raw = new Uint8Array(16 + n * (9 + 1 + 3 + 3 + 3 + shBytes));
  const view = new DataView(raw.buffer);
  view.setUint32(0, SPZ_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, n, true);
  raw[12] = shDegree;
  raw[13] = fractionalBits;
  raw[14] = 0;
  const alphaOff = 16 + n * 9;
  const colorOff = alphaOff + n;
  const scaleOff = colorOff + n * 3;
  const rotOff = scaleOff + n * 3;
  const shOff = rotOff + n * 3;
  splats.forEach((s, i) => {
    s.position.forEach((v, k) => packFixed24(raw, 16 + i * 9 + k * 3, v, fractionalBits));
    raw[alphaOff + i] = clampByte(s.alpha * 255);
    s.dc.forEach((v, k) => (raw[colorOff + i * 3 + k] = clampByte((v * SPZ_COLOR_SCALE + 0.5) * 255)));
    s.logScale.forEach((v, k) => (raw[scaleOff + i * 3 + k] = clampByte((v + 10) * 16)));
    const [w, x, y, z] = s.rotation[0] < 0 ? s.rotation.map((v) => -v) : s.rotation;
    [x, y, z].forEach((v, k) => (raw[rotOff + i * 3 + k] = clampByte(v * 127.5 + 127.5)));
    if (shBytes) {
      s.sh1.forEach((coef, j) =>
        coef.forEach((v, channel) => (raw[shOff + i * 9 + j * 3 + channel] = quantizeSh1(v))),
      );
    }
  });
  return gzipSync(raw, { level: 9 });
}

export function readSpz(bytes) {
  const raw = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (view.getUint32(0, true) !== SPZ_MAGIC) throw new Error('bad SPZ magic');
  const version = view.getUint32(4, true);
  const n = view.getUint32(8, true);
  const shDegree = raw[12];
  const fractionalBits = raw[13];
  if (version !== 2) throw new Error(`expected SPZ v2, got ${version}`);
  const shPerPoint = [0, 3, 8, 15][shDegree] * 3;
  const alphaOff = 16 + n * 9;
  const colorOff = alphaOff + n;
  const scaleOff = colorOff + n * 3;
  const rotOff = scaleOff + n * 3;
  const expected = rotOff + n * 3 + n * shPerPoint;
  if (raw.byteLength !== expected) throw new Error(`SPZ size ${raw.byteLength} != ${expected}`);
  const read24 = (at) => {
    const v = raw[at] | (raw[at + 1] << 8) | (raw[at + 2] << 16);
    return (v & 0x800000 ? v | ~0xffffff : v) / (1 << fractionalBits);
  };
  const splats = Array.from({ length: n }, (_, i) => ({
    position: [0, 1, 2].map((k) => read24(16 + i * 9 + k * 3)),
    alpha: raw[alphaOff + i] / 255,
    dc: [0, 1, 2].map((k) => (raw[colorOff + i * 3 + k] / 255 - 0.5) / SPZ_COLOR_SCALE),
    logScale: [0, 1, 2].map((k) => raw[scaleOff + i * 3 + k] / 16 - 10),
  }));
  return { version, count: n, shDegree, fractionalBits, splats };
}

export function boundsOf(points) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k]);
      max[k] = Math.max(max[k], p[k]);
    }
  }
  return { min, max };
}

export function centerAndNormalize(splats, targetSize = 1) {
  const { min, max } = boundsOf(splats.map((s) => s.position));
  const center = min.map((v, k) => (v + max[k]) / 2);
  const factor = targetSize / Math.max(...max.map((v, k) => v - min[k]));
  const logFactor = Math.log(factor);
  return splats.map((s) => ({
    ...s,
    position: s.position.map((v, k) => (v - center[k]) * factor),
    logScale: s.logScale.map((v) => v + logFactor),
  }));
}

export function percentile(values, q) {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

function encodePng(width, height, rgb) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) {
    rows[y * (width * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, y * width * 3, width * 3).copy(rows, y * (width * 3 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderView(splats, { size, yawDegrees, center, halfExtent }) {
  const yaw = (yawDegrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const pixelsPerUnit = (size * 0.45) / halfExtent;
  const projected = splats.map((s) => {
    const [x, y, z] = s.position.map((v, k) => v - center[k]);
    return {
      sx: size / 2 + (cos * x + sin * z) * pixelsPerUnit,
      sy: size / 2 - y * pixelsPerUnit,
      depth: -sin * x + cos * z,
      sigma: Math.max(0.6, Math.min(6, Math.exp(Math.max(...s.logScale)) * pixelsPerUnit)),
      color: s.dc.map((v) => Math.max(0, Math.min(1, 0.5 + SH_C0 * v))),
      alpha: s.alpha,
    };
  });
  projected.sort((a, b) => a.depth - b.depth);
  const image = new Float32Array(size * size * 3).fill(0.12);
  for (const p of projected) splatInto(image, size, p);
  return image;
}

function splatInto(image, size, { sx, sy, sigma, color, alpha }) {
  const radius = Math.ceil(sigma * 2);
  for (let y = Math.floor(sy) - radius; y <= Math.floor(sy) + radius; y++) {
    if (y < 0 || y >= size) continue;
    for (let x = Math.floor(sx) - radius; x <= Math.floor(sx) + radius; x++) {
      if (x < 0 || x >= size) continue;
      const d2 = ((x - sx) ** 2 + (y - sy) ** 2) / (sigma * sigma);
      const a = alpha * Math.exp(-0.5 * d2);
      if (a < 0.004) continue;
      const o = (y * size + x) * 3;
      for (let k = 0; k < 3; k++) image[o + k] = image[o + k] * (1 - a) + color[k] * a;
    }
  }
}

export function renderPreviewPng(splats, { size = 320, yaws = [0, 90, 180, 270] } = {}) {
  const { min, max } = boundsOf(splats.map((s) => s.position));
  const center = min.map((v, k) => (v + max[k]) / 2);
  const halfExtent = Math.max(...max.map((v, k) => (v - min[k]) / 2));
  const width = size * yaws.length;
  const rgb = new Uint8Array(width * size * 3);
  yaws.forEach((yawDegrees, index) => {
    const view = renderView(splats, { size, yawDegrees, center, halfExtent });
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        for (let k = 0; k < 3; k++) {
          const linear = view[(y * size + x) * 3 + k];
          rgb[(y * width + index * size + x) * 3 + k] = clampByte(linear * 255);
        }
      }
    }
  });
  return encodePng(width, size, rgb);
}
