export function* fields(bytes, start = 0, end = bytes.length) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = start;
  const varint = () => {
    let result = 0n;
    let shift = 0n;
    for (;;) {
      const byte = bytes[offset++];
      result |= BigInt(byte & 0x7f) << shift;
      if (byte < 0x80) return result;
      shift += 7n;
    }
  };
  while (offset < end) {
    const key = Number(varint());
    const number = key >> 3;
    const type = key & 7;
    if (type === 0) yield { number, type, value: varint() };
    else if (type === 1) {
      yield { number, type, value: view.getFloat64(offset, true) };
      offset += 8;
    } else if (type === 2) {
      const length = Number(varint());
      yield { number, type, start: offset, end: offset + length };
      offset += length;
    } else if (type === 5) {
      yield { number, type, value: view.getFloat32(offset, true) };
      offset += 4;
    } else throw new Error(`unsupported wire type ${type}`);
  }
}

export function packedFloats(bytes, field) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const values = [];
  for (let offset = field.start; offset < field.end; offset += 4) values.push(view.getFloat32(offset, true));
  return values;
}
