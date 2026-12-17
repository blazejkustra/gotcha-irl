import { fields, packedFloats } from './protobuf-lite.mjs';

function readPoints(bytes, field) {
  const points = [];
  const ids = [];
  for (const entry of fields(bytes, field.start, field.end)) {
    if (entry.number === 2 && entry.type === 2) {
      const point = [0, 0, 0];
      for (const axis of fields(bytes, entry.start, entry.end)) point[axis.number - 1] = axis.value;
      points.push(point);
    }
  }
  return { points, ids };
}

function readCamera(bytes, field) {
  const camera = {};
  for (const entry of fields(bytes, field.start, field.end)) {
    if (entry.number === 1) camera.tracking = Number(entry.value);
    if (entry.number === 3) camera.transform = packedFloats(bytes, entry);
    if (entry.number === 5) camera.width = Number(entry.value);
    if (entry.number === 6) camera.height = Number(entry.value);
    if (entry.number === 7) camera.intrinsics = packedFloats(bytes, entry);
  }
  return camera;
}

export function readGeometry(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const frames = [];
  let offset = 0;
  while (offset + 4 <= bytes.length) {
    const length = view.getUint32(offset, true);
    const start = offset + 4;
    const frame = { points: [] };
    for (const entry of fields(bytes, start, start + length)) {
      if (entry.number === 1) frame.timestamp = entry.value;
      if (entry.number === 4) frame.camera = readCamera(bytes, entry);
      if (entry.number === 8) frame.points = readPoints(bytes, entry).points;
    }
    frames.push(frame);
    offset = start + length;
  }
  return frames;
}
