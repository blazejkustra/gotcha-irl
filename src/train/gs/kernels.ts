export const TILE = 16;
export const FLOATS_PER_SPLAT = 16;

const shared = /* wgsl */ `
struct Cam {
  view: mat4x4<f32>,
  fx: f32, fy: f32, cx: f32, cy: f32,
  width: u32, height: u32, tilesX: u32, tilesY: u32,
  bg: vec4<f32>,
  count: u32, imageOffset: u32, listCapacity: u32, ssimWeight: f32,
}

const SH_C0: f32 = 0.28209479177387814;
const TILE: u32 = ${TILE}u;

fn rotation(q: vec4<f32>) -> mat3x3<f32> {
  let w = q.x; let x = q.y; let y = q.z; let z = q.w;
  return transpose(mat3x3<f32>(
    vec3<f32>(1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - w * z), 2.0 * (x * z + w * y)),
    vec3<f32>(2.0 * (x * y + w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - w * x)),
    vec3<f32>(2.0 * (x * z - w * y), 2.0 * (y * z + w * x), 1.0 - 2.0 * (x * x + y * y)),
  ));
}

fn viewRotation() -> mat3x3<f32> {
  return mat3x3<f32>(cam.view[0].xyz, cam.view[1].xyz, cam.view[2].xyz);
}

fn tileStart(tile: u32) -> vec2<u32> {
  return vec2<u32>(tile % cam.tilesX, tile / cam.tilesX) * TILE;
}
`;

export const projectKernel = /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> params: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> proj: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> tileCounts: array<atomic<u32>>;
${shared}

fn cull(i: u32) {
  proj[i * 4u] = vec4<f32>(0.0);
}

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= cam.count) { return; }
  let mean = params[i * 4u].xyz;
  let t = (cam.view * vec4<f32>(mean, 1.0)).xyz;
  if (t.z < 0.02) { cull(i); return; }

  let s = exp(params[i * 4u + 1u].xyz);
  let r = rotation(normalize(params[i * 4u + 2u]));
  let m = mat3x3<f32>(r[0] * s.x, r[1] * s.y, r[2] * s.z);
  let sigma = m * transpose(m);

  let limX = 1.3 * max(cam.cx, f32(cam.width) - cam.cx) / cam.fx;
  let limY = 1.3 * max(cam.cy, f32(cam.height) - cam.cy) / cam.fy;
  let tx = clamp(t.x / t.z, -limX, limX) * t.z;
  let ty = clamp(t.y / t.z, -limY, limY) * t.z;
  let z2 = t.z * t.z;
  let j = mat3x3<f32>(
    vec3<f32>(cam.fx / t.z, 0.0, 0.0),
    vec3<f32>(0.0, cam.fy / t.z, 0.0),
    vec3<f32>(-cam.fx * tx / z2, -cam.fy * ty / z2, 0.0),
  );
  let tm = j * viewRotation();
  let cov = tm * sigma * transpose(tm);
  let a = cov[0][0] + 0.3;
  let b = cov[0][1];
  let c = cov[1][1] + 0.3;
  let det = a * c - b * b;
  if (det <= 0.0) { cull(i); return; }

  let mid = 0.5 * (a + c);
  let lambda = mid + sqrt(max(0.1, mid * mid - det));
  let radius = ceil(3.0 * sqrt(lambda));
  let px = cam.fx * t.x / t.z + cam.cx;
  let py = cam.fy * t.y / t.z + cam.cy;

  let grid = vec2<i32>(i32(cam.tilesX), i32(cam.tilesY));
  let lo = clamp(vec2<i32>(floor((vec2<f32>(px, py) - radius) / f32(TILE))), vec2<i32>(0), grid);
  let hi = clamp(vec2<i32>(ceil((vec2<f32>(px, py) + radius) / f32(TILE))), vec2<i32>(0), grid);
  if (hi.x <= lo.x || hi.y <= lo.y) { cull(i); return; }

  let opacity = 1.0 / (1.0 + exp(-params[i * 4u].w));
  let color = max(vec3<f32>(0.0), 0.5 + SH_C0 * params[i * 4u + 3u].xyz);
  proj[i * 4u] = vec4<f32>(px, py, t.z, radius);
  proj[i * 4u + 1u] = vec4<f32>(c / det, -b / det, a / det, opacity);
  proj[i * 4u + 2u] = vec4<f32>(color, 0.0);
  proj[i * 4u + 3u] = bitcast<vec4<f32>>(vec4<u32>(vec2<u32>(lo), vec2<u32>(hi)));
  for (var y = lo.y; y < hi.y; y++) {
    for (var x = lo.x; x < hi.x; x++) {
      atomicAdd(&tileCounts[u32(y) * cam.tilesX + u32(x)], 1u);
    }
  }
}
`;

export const scanKernel = /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read_write> tileCounts: array<u32>;
@group(0) @binding(2) var<storage, read_write> tileOffsets: array<u32>;
@group(0) @binding(3) var<storage, read_write> tileCursors: array<u32>;
${shared}

@compute @workgroup_size(1)
fn main() {
  var running = 0u;
  let tiles = cam.tilesX * cam.tilesY;
  for (var t = 0u; t < tiles; t++) {
    tileOffsets[t] = running;
    tileCursors[t] = running;
    running += tileCounts[t];
  }
}
`;

export const fillKernel = /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> proj: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> tileCursors: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> tileList: array<u32>;
@group(0) @binding(4) var<storage, read_write> tileKeys: array<f32>;
${shared}

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= cam.count || proj[i * 4u].w <= 0.0) { return; }
  let rect = bitcast<vec4<u32>>(proj[i * 4u + 3u]);
  let depth = proj[i * 4u].z;
  for (var y = rect.y; y < rect.w; y++) {
    for (var x = rect.x; x < rect.z; x++) {
      let slot = atomicAdd(&tileCursors[y * cam.tilesX + x], 1u);
      if (slot < cam.listCapacity) {
        tileList[slot] = i;
        tileKeys[slot] = depth;
      }
    }
  }
}
`;

/** The largest power-of-two tile size whose sort arrays fit in the device's workgroup memory. */
export function sortCapacity(workgroupBytes: number): number {
  let capacity = 4096;
  while (capacity > 256 && capacity * 8 + 64 > workgroupBytes) capacity /= 2;
  return capacity;
}

/**
 * Sorts each tile's splats by depth. Tiles that fit in workgroup memory sort there; larger ones sort in place in
 * storage. Every compare-exchange is ascending (the "flip" bitonic network), so slots past the tile's end act as
 * +infinity and never need writing. Only the nearest BLEND_LIMIT splats of a tile are blended: training on every
 * buried splat of a dense tile made the result noticeably worse.
 */
export const sortKernel = (capacity: number) => /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read_write> tileCounts: array<u32>;
@group(0) @binding(2) var<storage, read> tileOffsets: array<u32>;
@group(0) @binding(3) var<storage, read_write> tileList: array<u32>;
@group(0) @binding(4) var<storage, read_write> tileKeys: array<f32>;
${shared}

const CAPACITY: u32 = ${capacity}u;
const BLEND_LIMIT: u32 = 2048u;
var<workgroup> keys: array<f32, CAPACITY>;
var<workgroup> values: array<u32, CAPACITY>;
var<workgroup> tileLength: u32;

fn partner(p: u32, block: u32, stride: u32) -> vec2<u32> {
  if (stride == block / 2u) {
    let base = (p / stride) * block;
    let offset = p % stride;
    return vec2<u32>(base + offset, base + block - 1u - offset);
  }
  let i = 2u * stride * (p / stride) + (p % stride);
  return vec2<u32>(i, i + stride);
}

fn exchangeShared(i: u32, j: u32) {
  if (keys[i] > keys[j]) {
    let key = keys[i]; keys[i] = keys[j]; keys[j] = key;
    let value = values[i]; values[i] = values[j]; values[j] = value;
  }
}

fn exchangeStored(i: u32, j: u32) {
  if (tileKeys[i] > tileKeys[j]) {
    let key = tileKeys[i]; tileKeys[i] = tileKeys[j]; tileKeys[j] = key;
    let value = tileList[i]; tileList[i] = tileList[j]; tileList[j] = value;
  }
}

@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_index) lid: u32) {
  let tile = group.x;
  let start = tileOffsets[tile];
  if (lid == 0u) {
    let room = select(0u, cam.listCapacity - start, start < cam.listCapacity);
    tileLength = min(tileCounts[tile], room);
  }
  let count = workgroupUniformLoad(&tileLength);
  var size = 1u;
  while (size < count) { size = size << 1u; }

  if (count <= CAPACITY) {
    for (var k = lid; k < count; k += 256u) {
      keys[k] = tileKeys[start + k];
      values[k] = tileList[start + k];
    }
    workgroupBarrier();
    for (var block = 2u; block <= size; block = block << 1u) {
      for (var stride = block >> 1u; stride > 0u; stride = stride >> 1u) {
        for (var p = lid; p < size / 2u; p += 256u) {
          let pair = partner(p, block, stride);
          if (pair.y < count) { exchangeShared(pair.x, pair.y); }
        }
        workgroupBarrier();
      }
    }
    for (var k = lid; k < count; k += 256u) {
      tileList[start + k] = values[k];
    }
  } else {
    for (var block = 2u; block <= size; block = block << 1u) {
      for (var stride = block >> 1u; stride > 0u; stride = stride >> 1u) {
        for (var p = lid; p < size / 2u; p += 256u) {
          let pair = partner(p, block, stride);
          if (pair.y < count) { exchangeStored(start + pair.x, start + pair.y); }
        }
        storageBarrier();
        workgroupBarrier();
      }
    }
  }
  if (lid == 0u) { tileCounts[tile] = min(count, BLEND_LIMIT); }
}
`;

const tileBatch = /* wgsl */ `
var<workgroup> batchMean: array<vec2<f32>, 256>;
var<workgroup> batchConic: array<vec4<f32>, 256>;
var<workgroup> batchColor: array<vec3<f32>, 256>;
var<workgroup> batchIndex: array<u32, 256>;
var<workgroup> batchLength: u32;

fn loadBatch(entry: u32, end: u32, lid: u32) {
  if (entry < end) {
    let index = tileList[entry];
    batchIndex[lid] = index;
    batchMean[lid] = proj[index * 4u].xy;
    batchConic[lid] = proj[index * 4u + 1u];
    batchColor[lid] = proj[index * 4u + 2u].xyz;
  }
}

fn splatAlpha(k: u32, pixel: vec2<f32>) -> vec2<f32> {
  let d = batchMean[k] - pixel;
  let con = batchConic[k];
  let power = -0.5 * (con.x * d.x * d.x + con.z * d.y * d.y) - con.y * d.x * d.y;
  if (power > 0.0) { return vec2<f32>(0.0, 0.0); }
  let g = exp(power);
  return vec2<f32>(min(0.99, con.w * g), g);
}
`;

export const renderKernel = /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> proj: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> tileCounts: array<u32>;
@group(0) @binding(3) var<storage, read> tileOffsets: array<u32>;
@group(0) @binding(4) var<storage, read> tileList: array<u32>;
@group(0) @binding(5) var<storage, read_write> rendered: array<vec4<f32>>;
@group(0) @binding(6) var<storage, read_write> lastEntry: array<u32>;
${shared}
${tileBatch}

@compute @workgroup_size(16, 16)
fn main(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_id) local: vec3<u32>, @builtin(local_invocation_index) lid: u32) {
  let tile = group.y * cam.tilesX + group.x;
  let xy = tileStart(tile) + local.xy;
  let inside = xy.x < cam.width && xy.y < cam.height;
  let pixel = vec2<f32>(xy) + 0.5;
  let start = tileOffsets[tile];
  if (lid == 0u) { batchLength = tileCounts[tile]; }
  let count = workgroupUniformLoad(&batchLength);
  let end = start + count;

  var transmittance = 1.0;
  var color = vec3<f32>(0.0);
  var last = 0u;
  var done = !inside;
  for (var base = 0u; base < count; base += 256u) {
    workgroupBarrier();
    loadBatch(start + base + lid, end, lid);
    workgroupBarrier();
    let size = min(256u, count - base);
    for (var k = 0u; k < size; k++) {
      if (done) { break; }
      let ag = splatAlpha(k, pixel);
      if (ag.x < 1.0 / 255.0) { continue; }
      let next = transmittance * (1.0 - ag.x);
      if (next < 0.0001) { done = true; break; }
      color += batchColor[k] * ag.x * transmittance;
      transmittance = next;
      last = base + k + 1u;
    }
  }
  if (inside) {
    let p = xy.y * cam.width + xy.x;
    rendered[p] = vec4<f32>(color + transmittance * cam.bg.xyz, transmittance);
    lastEntry[p] = last;
  }
}
`;

const subgroupSum = /* wgsl */ `
      let sumA = subgroupAdd(gradA);
      let sumB = subgroupAdd(gradB);
      let sumC = subgroupAdd(gradC);
      if (lane == 0u) { addGrads(batchIndex[s] * 12u, sumA, sumB, sumC); }
`;

const threadSum = /* wgsl */ `
      addGrads(batchIndex[s] * 12u, gradA, gradB, gradC);
`;

/** With subgroups, each splat's gradient is summed across the subgroup before one lane adds it atomically. */
export function backwardKernel(subgroups: boolean) {
  return /* wgsl */ `
${subgroups ? 'enable subgroups;' : ''}
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> proj: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> tileCounts: array<u32>;
@group(0) @binding(3) var<storage, read> tileOffsets: array<u32>;
@group(0) @binding(4) var<storage, read> tileList: array<u32>;
@group(0) @binding(5) var<storage, read> rendered: array<vec4<f32>>;
@group(0) @binding(6) var<storage, read> lastEntry: array<u32>;
@group(0) @binding(7) var<storage, read> pixelGrad: array<vec4<f32>>;
@group(0) @binding(8) var<storage, read_write> grad2d: array<atomic<u32>>;
${shared}
${tileBatch}

fn addGrad(slot: u32, value: f32) {
  if (value == 0.0) { return; }
  var old = atomicLoad(&grad2d[slot]);
  loop {
    let result = atomicCompareExchangeWeak(&grad2d[slot], old, bitcast<u32>(bitcast<f32>(old) + value));
    if (result.exchanged) { break; }
    old = result.old_value;
  }
}

fn addGrads(slot: u32, a: vec4<f32>, b: vec4<f32>, c: f32) {
  addGrad(slot, a.x);
  addGrad(slot + 1u, a.y);
  addGrad(slot + 2u, a.z);
  addGrad(slot + 3u, a.w);
  addGrad(slot + 4u, b.x);
  addGrad(slot + 5u, b.y);
  addGrad(slot + 6u, b.z);
  addGrad(slot + 7u, b.w);
  addGrad(slot + 8u, c);
}

@compute @workgroup_size(16, 16)
fn main(
  @builtin(workgroup_id) group: vec3<u32>,
  @builtin(local_invocation_id) local: vec3<u32>,
  @builtin(local_invocation_index) lid: u32,
  ${subgroups ? '@builtin(subgroup_invocation_id) lane: u32,' : ''}
) {
  let tile = group.y * cam.tilesX + group.x;
  let xy = tileStart(tile) + local.xy;
  let inside = xy.x < cam.width && xy.y < cam.height;
  let pixel = vec2<f32>(xy) + 0.5;
  let start = tileOffsets[tile];
  if (lid == 0u) { batchLength = tileCounts[tile]; }
  let count = workgroupUniformLoad(&batchLength);
  let end = start + count;

  var p = 0u;
  var last = 0u;
  var finalT = 1.0;
  var dColor = vec3<f32>(0.0);
  if (inside) {
    p = xy.y * cam.width + xy.x;
    last = lastEntry[p];
    finalT = rendered[p].w;
    dColor = pixelGrad[p].xyz;
  }
  let bgDot = dot(cam.bg.xyz, dColor);

  var transmittance = finalT;
  var behind = vec3<f32>(0.0);
  var lastAlpha = 0.0;
  var lastColor = vec3<f32>(0.0);
  let batches = (count + 255u) / 256u;
  for (var b = batches; b > 0u; b--) {
    let base = (b - 1u) * 256u;
    workgroupBarrier();
    loadBatch(start + base + lid, end, lid);
    workgroupBarrier();
    let size = min(256u, count - base);
    for (var k = size; k > 0u; k--) {
      let s = k - 1u;
      var gradA = vec4<f32>(0.0);
      var gradB = vec4<f32>(0.0);
      var gradC = 0.0;
      let ag = splatAlpha(s, pixel);
      let alpha = ag.x;
      if (base + s < last && alpha >= 1.0 / 255.0) {
        transmittance = transmittance / (1.0 - alpha);
        let weight = alpha * transmittance;
        behind = lastAlpha * lastColor + (1.0 - lastAlpha) * behind;
        lastColor = batchColor[s];
        lastAlpha = alpha;
        var dAlpha = dot(batchColor[s] - behind, dColor) * transmittance;
        dAlpha += (-finalT / (1.0 - alpha)) * bgDot;

        let con = batchConic[s];
        let d = batchMean[s] - pixel;
        let g = ag.y;
        let dG = con.w * dAlpha;
        let gdx = g * d.x;
        let gdy = g * d.y;
        gradA = vec4<f32>(dG * (-gdx * con.x - gdy * con.y), dG * (-gdy * con.z - gdx * con.y), dG * g * (-0.5 * d.x * d.x), dG * g * (-d.x * d.y));
        gradB = vec4<f32>(dG * g * (-0.5 * d.y * d.y), g * dAlpha, weight * dColor.x, weight * dColor.y);
        gradC = weight * dColor.z;
      }
${subgroups ? subgroupSum : threadSum}
    }
  }
}
`;
}

export const projectBackwardKernel = /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> params: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> proj: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> grad2d: array<f32>;
@group(0) @binding(4) var<storage, read_write> grads: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> stats: array<vec2<f32>>;
${shared}

fn outer(a: vec3<f32>, b: vec3<f32>) -> mat3x3<f32> {
  return mat3x3<f32>(a * b.x, a * b.y, a * b.z);
}

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= cam.count) { return; }
  if (proj[i * 4u].w <= 0.0) {
    grads[i * 4u] = vec4<f32>(0.0);
    grads[i * 4u + 1u] = vec4<f32>(0.0);
    grads[i * 4u + 2u] = vec4<f32>(0.0);
    grads[i * 4u + 3u] = vec4<f32>(0.0);
    return;
  }
  let g = i * 12u;
  let dMean2 = vec2<f32>(grad2d[g], grad2d[g + 1u]);
  let dConic = vec3<f32>(grad2d[g + 2u], grad2d[g + 3u], grad2d[g + 4u]);
  let dOpacity = grad2d[g + 5u];
  let dColor = vec3<f32>(grad2d[g + 6u], grad2d[g + 7u], grad2d[g + 8u]);

  let p0 = params[i * 4u];
  let logScale = params[i * 4u + 1u].xyz;
  let rawQuat = params[i * 4u + 2u];
  let dc = params[i * 4u + 3u].xyz;
  let w = viewRotation();
  let t = (cam.view * vec4<f32>(p0.xyz, 1.0)).xyz;
  let s = exp(logScale);
  let qn = normalize(rawQuat);
  let r = rotation(qn);
  let m = mat3x3<f32>(r[0] * s.x, r[1] * s.y, r[2] * s.z);
  let sigma = m * transpose(m);

  let limX = 1.3 * max(cam.cx, f32(cam.width) - cam.cx) / cam.fx;
  let limY = 1.3 * max(cam.cy, f32(cam.height) - cam.cy) / cam.fy;
  let rx = t.x / t.z;
  let ry = t.y / t.z;
  let tx = clamp(rx, -limX, limX) * t.z;
  let ty = clamp(ry, -limY, limY) * t.z;
  let freeX = select(0.0, 1.0, abs(rx) < limX);
  let freeY = select(0.0, 1.0, abs(ry) < limY);
  let z2 = t.z * t.z;
  let z3 = z2 * t.z;
  let j = mat3x3<f32>(
    vec3<f32>(cam.fx / t.z, 0.0, 0.0),
    vec3<f32>(0.0, cam.fy / t.z, 0.0),
    vec3<f32>(-cam.fx * tx / z2, -cam.fy * ty / z2, 0.0),
  );
  let tm = j * w;
  let cov = tm * sigma * transpose(tm);
  let a = cov[0][0] + 0.3;
  let b = cov[0][1];
  let c = cov[1][1] + 0.3;
  let det = a * c - b * b;
  let det2 = det * det;

  let dA = dConic.x; let dB = dConic.y; let dC = dConic.z;
  let da = (dA * (-c * c) + dB * (b * c) + dC * (-b * b)) / det2;
  let dc2 = (dA * (-b * b) + dB * (a * b) + dC * (-a * a)) / det2;
  let db = (dA * (2.0 * b * c) + dB * (-(a * c + b * b)) + dC * (2.0 * a * b)) / det2;
  let g2 = mat3x3<f32>(vec3<f32>(da, 0.5 * db, 0.0), vec3<f32>(0.5 * db, dc2, 0.0), vec3<f32>(0.0));

  let dSigma = transpose(tm) * g2 * tm;
  let dT = 2.0 * g2 * tm * sigma;
  let dJ = dT * transpose(w);

  var dt = vec3<f32>(0.0);
  dt.x += dJ[2][0] * (-cam.fx / z2) * freeX;
  dt.y += dJ[2][1] * (-cam.fy / z2) * freeY;
  dt.z += dJ[0][0] * (-cam.fx / z2) + dJ[2][0] * (2.0 * cam.fx * tx / z3)
        + dJ[1][1] * (-cam.fy / z2) + dJ[2][1] * (2.0 * cam.fy * ty / z3);
  dt.x += dMean2.x * cam.fx / t.z;
  dt.y += dMean2.y * cam.fy / t.z;
  dt.z += dMean2.x * (-cam.fx * t.x / z2) + dMean2.y * (-cam.fy * t.y / z2);
  let dMean = transpose(w) * dt;

  let dM = 2.0 * dSigma * m;
  let dLogScale = vec3<f32>(dot(r[0], dM[0]) * s.x, dot(r[1], dM[1]) * s.y, dot(r[2], dM[2]) * s.z);
  let dR = mat3x3<f32>(dM[0] * s.x, dM[1] * s.y, dM[2] * s.z);
  let qw = qn.x; let qx = qn.y; let qy = qn.z; let qz = qn.w;
  let dRw = transpose(mat3x3<f32>(vec3<f32>(0.0, -2.0 * qz, 2.0 * qy), vec3<f32>(2.0 * qz, 0.0, -2.0 * qx), vec3<f32>(-2.0 * qy, 2.0 * qx, 0.0)));
  let dRx = transpose(mat3x3<f32>(vec3<f32>(0.0, 2.0 * qy, 2.0 * qz), vec3<f32>(2.0 * qy, -4.0 * qx, -2.0 * qw), vec3<f32>(2.0 * qz, 2.0 * qw, -4.0 * qx)));
  let dRy = transpose(mat3x3<f32>(vec3<f32>(-4.0 * qy, 2.0 * qx, 2.0 * qw), vec3<f32>(2.0 * qx, 0.0, 2.0 * qz), vec3<f32>(-2.0 * qw, 2.0 * qz, -4.0 * qy)));
  let dRz = transpose(mat3x3<f32>(vec3<f32>(-4.0 * qz, -2.0 * qw, 2.0 * qx), vec3<f32>(2.0 * qw, -4.0 * qz, 2.0 * qy), vec3<f32>(2.0 * qx, 2.0 * qy, 0.0)));
  let dqn = vec4<f32>(frob(dR, dRw), frob(dR, dRx), frob(dR, dRy), frob(dR, dRz));
  let dQuat = (dqn - qn * dot(qn, dqn)) / length(rawQuat);

  let opacity = 1.0 / (1.0 + exp(-p0.w));
  let dLogit = dOpacity * opacity * (1.0 - opacity);
  let lit = select(vec3<f32>(0.0), vec3<f32>(1.0), 0.5 + SH_C0 * dc > vec3<f32>(0.0));
  let dDc = dColor * SH_C0 * lit;

  grads[i * 4u] = vec4<f32>(dMean, dLogit);
  grads[i * 4u + 1u] = vec4<f32>(dLogScale, 0.0);
  grads[i * 4u + 2u] = dQuat;
  grads[i * 4u + 3u] = vec4<f32>(dDc, 0.0);

  let ndc = dMean2 * vec2<f32>(0.5 * f32(cam.width), 0.5 * f32(cam.height));
  stats[i] += vec2<f32>(length(ndc), 1.0);
}

fn frob(x: mat3x3<f32>, y: mat3x3<f32>) -> f32 {
  return dot(x[0], y[0]) + dot(x[1], y[1]) + dot(x[2], y[2]);
}
`;

export const lossKernel = /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> rendered: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> images: array<u32>;
@group(0) @binding(3) var<storage, read_write> pixelGrad: array<vec4<f32>>;
${shared}

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let pixels = cam.width * cam.height;
  let p = id.x;
  if (p >= pixels) { return; }
  let photo = unpack4x8unorm(images[cam.imageOffset + p]);
  let expected = photo.rgb * photo.a + cam.bg.xyz * (1.0 - photo.a);
  let difference = rendered[p].xyz - expected;
  pixelGrad[p] = vec4<f32>(sign(difference) * (1.0 - cam.ssimWeight) / f32(3u * pixels), 0.0);
}
`;

const ssimShared = /* wgsl */ `
const WINDOW: array<f32, 11> = array<f32, 11>(
  0.00102838, 0.00759876, 0.03600077, 0.10936069, 0.21300553, 0.26601172,
  0.21300553, 0.10936069, 0.03600077, 0.00759876, 0.00102838,
);
const C1: f32 = 0.0001;
const C2: f32 = 0.0009;

fn pixelIndex(id: vec3<u32>) -> i32 {
  if (id.x >= cam.width || id.y >= cam.height) { return -1; }
  return i32(id.y * cam.width + id.x);
}

fn neighbour(id: vec3<u32>, offset: i32, vertical: bool) -> i32 {
  let x = i32(id.x) + select(offset, 0, vertical);
  let y = i32(id.y) + select(0, offset, vertical);
  if (x < 0 || y < 0 || x >= i32(cam.width) || y >= i32(cam.height)) { return -1; }
  return y * i32(cam.width) + x;
}
`;

const expectedColor = /* wgsl */ `
fn expectedColor(p: u32) -> vec3<f32> {
  let photo = unpack4x8unorm(images[cam.imageOffset + p]);
  return photo.rgb * photo.a + cam.bg.xyz * (1.0 - photo.a);
}
`;

/** Horizontal blur of x, y, x², y² and xy per channel (x rendered, y the photo). */
export const ssimStatsKernel = /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> rendered: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> images: array<u32>;
@group(0) @binding(3) var<storage, read_write> rows: array<vec4<f32>>;
${shared}
${ssimShared}
${expectedColor}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let p = pixelIndex(id);
  if (p < 0) { return; }
  var mx = vec3<f32>(0.0); var my = vec3<f32>(0.0); var xx = vec3<f32>(0.0); var yy = vec3<f32>(0.0); var xy = vec3<f32>(0.0);
  for (var k = 0; k < 11; k++) {
    let q = neighbour(id, k - 5, false);
    if (q < 0) { continue; }
    let x = rendered[q].xyz;
    let y = expectedColor(u32(q));
    let w = WINDOW[k];
    mx += w * x; my += w * y; xx += w * x * x; yy += w * y * y; xy += w * x * y;
  }
  let o = u32(p) * 4u;
  rows[o] = vec4<f32>(mx, xy.x);
  rows[o + 1u] = vec4<f32>(my, xy.y);
  rows[o + 2u] = vec4<f32>(xx, xy.z);
  rows[o + 3u] = vec4<f32>(yy, 0.0);
}
`;

/**
 * Vertical blur of the statistics, then the SSIM partials with respect to the blurred x, x² and xy. Each window is
 * weighted by the photo's mask, so SSIM shapes the object and L1 alone keeps the empty background transparent.
 */
export const ssimPartialsKernel = /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> images: array<u32>;
@group(0) @binding(2) var<storage, read> rows: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> partials: array<vec4<f32>>;
${shared}
${ssimShared}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let p = pixelIndex(id);
  if (p < 0) { return; }
  var a = vec4<f32>(0.0); var b = vec4<f32>(0.0); var c = vec4<f32>(0.0); var d = vec4<f32>(0.0);
  for (var k = 0; k < 11; k++) {
    let q = neighbour(id, k - 5, true);
    if (q < 0) { continue; }
    let w = WINDOW[k];
    let o = u32(q) * 4u;
    a += w * rows[o]; b += w * rows[o + 1u]; c += w * rows[o + 2u]; d += w * rows[o + 3u];
  }
  let mx = a.xyz; let my = b.xyz;
  let sxx = c.xyz - mx * mx;
  let syy = d.xyz - my * my;
  let sxy = vec3<f32>(a.w, b.w, c.w) - mx * my;
  let numA = 2.0 * mx * my + C1;
  let numB = 2.0 * sxy + C2;
  let denC = mx * mx + my * my + C1;
  let denD = sxx + syy + C2;
  let dSxx = -numA * numB / (denC * denD * denD);
  let dSxy = 2.0 * numA / (denC * denD);
  let dMx = 2.0 * my * numB / (denC * denD) - numA * numB * 2.0 * mx / (denC * denC * denD) + dSxx * (-2.0 * mx) + dSxy * (-my);
  let mask = unpack4x8unorm(images[cam.imageOffset + u32(p)]).a;
  let o = u32(p) * 4u;
  partials[o] = vec4<f32>(dMx * mask, 0.0);
  partials[o + 1u] = vec4<f32>(dSxx * mask, 0.0);
  partials[o + 2u] = vec4<f32>(dSxy * mask, 0.0);
}
`;

/** Horizontal blur of the partials. */
export const ssimSpreadKernel = /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> partials: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> rows: array<vec4<f32>>;
${shared}
${ssimShared}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let p = pixelIndex(id);
  if (p < 0) { return; }
  var a = vec4<f32>(0.0); var b = vec4<f32>(0.0); var c = vec4<f32>(0.0);
  for (var k = 0; k < 11; k++) {
    let q = neighbour(id, k - 5, false);
    if (q < 0) { continue; }
    let o = u32(q) * 4u;
    let w = WINDOW[k];
    a += w * partials[o]; b += w * partials[o + 1u]; c += w * partials[o + 2u];
  }
  let o = u32(p) * 4u;
  rows[o] = a; rows[o + 1u] = b; rows[o + 2u] = c;
}
`;

/** Vertical blur of the partials and the chain rule back to each rendered pixel, added to the L1 gradient. */
export const ssimGradientKernel = /* wgsl */ `
@group(0) @binding(0) var<uniform> cam: Cam;
@group(0) @binding(1) var<storage, read> rendered: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> images: array<u32>;
@group(0) @binding(3) var<storage, read> rows: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> pixelGrad: array<vec4<f32>>;
${shared}
${ssimShared}
${expectedColor}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let p = pixelIndex(id);
  if (p < 0) { return; }
  var a = vec3<f32>(0.0); var b = vec3<f32>(0.0); var c = vec3<f32>(0.0);
  for (var k = 0; k < 11; k++) {
    let q = neighbour(id, k - 5, true);
    if (q < 0) { continue; }
    let w = WINDOW[k];
    let o = u32(q) * 4u;
    a += w * rows[o].xyz; b += w * rows[o + 1u].xyz; c += w * rows[o + 2u].xyz;
  }
  let x = rendered[p].xyz;
  let y = expectedColor(u32(p));
  let dSsim = a + 2.0 * x * b + y * c;
  let scale = cam.ssimWeight / f32(3u * cam.width * cam.height);
  pixelGrad[p] = vec4<f32>(pixelGrad[p].xyz - scale * dSsim, 0.0);
}
`;

export const adamKernel = /* wgsl */ `
struct Adam {
  rates: array<vec4<f32>, 4>,
  beta1: f32, beta2: f32, epsilon: f32, count: u32,
  correction1: f32, correction2: f32, pad0: f32, pad1: f32,
}
@group(0) @binding(0) var<uniform> adam: Adam;
@group(0) @binding(1) var<storage, read_write> params: array<f32>;
@group(0) @binding(2) var<storage, read> grads: array<f32>;
@group(0) @binding(3) var<storage, read_write> moments: array<vec2<f32>>;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= adam.count * ${FLOATS_PER_SPLAT}u) { return; }
  let slot = i % ${FLOATS_PER_SPLAT}u;
  let rate = adam.rates[slot / 4u][slot % 4u];
  if (rate == 0.0) { return; }
  let g = grads[i];
  let previous = moments[i];
  let m = adam.beta1 * previous.x + (1.0 - adam.beta1) * g;
  let v = adam.beta2 * previous.y + (1.0 - adam.beta2) * g * g;
  moments[i] = vec2<f32>(m, v);
  params[i] -= rate * (m / adam.correction1) / (sqrt(v / adam.correction2) + adam.epsilon);
}
`;
