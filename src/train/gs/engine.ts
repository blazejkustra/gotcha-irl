import {
  adamKernel,
  backwardKernel,
  fillKernel,
  FLOATS_PER_SPLAT,
  lossKernel,
  projectBackwardKernel,
  projectKernel,
  renderKernel,
  scanKernel,
  sortCapacity,
  sortKernel,
  ssimGradientKernel,
  ssimPartialsKernel,
  ssimSpreadKernel,
  ssimStatsKernel,
  TILE,
} from './kernels';

export interface EngineOptions {
  readonly maxSplats: number;
  readonly width: number;
  readonly height: number;
  /** Every training photo as RGBA8, `width × height` pixels each, back to back. */
  readonly images: Uint8Array;
  readonly listCapacity?: number;
}

export interface View {
  /** World to camera (x right, y down, z forward), column-major 4×4. */
  readonly worldToCamera: Float32Array;
  readonly fx: number;
  readonly fy: number;
  readonly cx: number;
  readonly cy: number;
  readonly image: number;
}

export interface Rates {
  readonly mean: number;
  readonly opacity: number;
  readonly scale: number;
  readonly rotation: number;
  readonly color: number;
}

export interface Snapshot {
  readonly params: Float32Array;
  readonly moments: Float32Array;
  readonly stats: Float32Array;
  readonly count: number;
}

const CAM_BYTES = 128;
const ADAM_BYTES = 96;
const BETA1 = 0.9;
const BETA2 = 0.999;
const EPSILON = 1e-15;
const SSIM_WEIGHT = 0.2;

type Usage = 'storage' | 'uniform';

export function createEngine(device: GPUDevice, options: EngineOptions) {
  const { maxSplats, width, height } = options;
  const tilesX = Math.ceil(width / TILE);
  const tilesY = Math.ceil(height / TILE);
  const tiles = tilesX * tilesY;
  const pixels = width * height;
  const listCapacity = options.listCapacity ?? 8_000_000;
  let count = 0;
  let adamStep = 0;

  const buffer = (bytes: number, usage: Usage = 'storage') =>
    device.createBuffer({
      size: Math.max(16, Math.ceil(bytes / 16) * 16),
      usage:
        (usage === 'uniform' ? GPUBufferUsage.UNIFORM : GPUBufferUsage.STORAGE) |
        GPUBufferUsage.COPY_DST |
        GPUBufferUsage.COPY_SRC,
    });

  const cam = buffer(CAM_BYTES, 'uniform');
  const adam = buffer(ADAM_BYTES, 'uniform');
  const params = buffer(maxSplats * FLOATS_PER_SPLAT * 4);
  const grads = buffer(maxSplats * FLOATS_PER_SPLAT * 4);
  const moments = buffer(maxSplats * FLOATS_PER_SPLAT * 8);
  const stats = buffer(maxSplats * 8);
  const proj = buffer(maxSplats * 64);
  const grad2d = buffer(maxSplats * 48);
  const tileCounts = buffer(tiles * 4);
  const tileOffsets = buffer(tiles * 4);
  const tileCursors = buffer(tiles * 4);
  const tileList = buffer(listCapacity * 4);
  const tileKeys = buffer(listCapacity * 4);
  const rendered = buffer(pixels * 16);
  const lastEntry = buffer(pixels * 4);
  const pixelGrad = buffer(pixels * 16);
  const ssimRows = buffer(pixels * 64);
  const ssimPartials = buffer(pixels * 48);
  const images = buffer(options.images.byteLength);
  device.queue.writeBuffer(images, 0, options.images);

  const pipeline = (code: string, resources: GPUBuffer[]) => {
    const module = device.createShaderModule({ code });
    const compute = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
    const group = device.createBindGroup({
      layout: compute.getBindGroupLayout(0),
      entries: resources.map((resource, binding) => ({ binding, resource: { buffer: resource } })),
    });
    return { compute, group };
  };

  const project = pipeline(projectKernel, [cam, params, proj, tileCounts]);
  const scan = pipeline(scanKernel, [cam, tileCounts, tileOffsets, tileCursors]);
  const fill = pipeline(fillKernel, [cam, proj, tileCursors, tileList, tileKeys]);
  const sort = pipeline(sortKernel(sortCapacity(device.limits.maxComputeWorkgroupStorageSize)), [
    cam,
    tileCounts,
    tileOffsets,
    tileList,
    tileKeys,
  ]);
  const render = pipeline(renderKernel, [cam, proj, tileCounts, tileOffsets, tileList, rendered, lastEntry]);
  const loss = pipeline(lossKernel, [cam, rendered, images, pixelGrad]);
  const ssimStats = pipeline(ssimStatsKernel, [cam, rendered, images, ssimRows]);
  const ssimPartialsStage = pipeline(ssimPartialsKernel, [cam, images, ssimRows, ssimPartials]);
  const ssimSpread = pipeline(ssimSpreadKernel, [cam, ssimPartials, ssimRows]);
  const ssimGradient = pipeline(ssimGradientKernel, [cam, rendered, images, ssimRows, pixelGrad]);
  const backward = pipeline(backwardKernel(device.features.has('subgroups')), [
    cam,
    proj,
    tileCounts,
    tileOffsets,
    tileList,
    rendered,
    lastEntry,
    pixelGrad,
    grad2d,
  ]);
  const projectBackward = pipeline(projectBackwardKernel, [cam, params, proj, grad2d, grads, stats]);
  const optimize = pipeline(adamKernel, [adam, params, grads, moments]);

  const writeCamera = (view: View, background: readonly number[]) => {
    const data = new ArrayBuffer(CAM_BYTES);
    const floats = new Float32Array(data);
    const uints = new Uint32Array(data);
    floats.set(view.worldToCamera, 0);
    floats.set([view.fx, view.fy, view.cx, view.cy], 16);
    uints.set([width, height, tilesX, tilesY], 20);
    floats.set([background[0] ?? 0, background[1] ?? 0, background[2] ?? 0, 1], 24);
    uints.set([count, view.image * pixels, listCapacity], 28);
    floats[31] = SSIM_WEIGHT;
    device.queue.writeBuffer(cam, 0, data);
  };

  const writeAdam = (rates: Rates) => {
    adamStep += 1;
    const data = new ArrayBuffer(ADAM_BYTES);
    const floats = new Float32Array(data);
    const { mean, opacity, scale, rotation, color } = rates;
    floats.set([mean, mean, mean, opacity, scale, scale, scale, 0, rotation, rotation, rotation, rotation, color, color, color, 0]);
    floats.set([BETA1, BETA2, EPSILON], 16);
    new Uint32Array(data)[19] = count;
    floats.set([1 - BETA1 ** adamStep, 1 - BETA2 ** adamStep], 20);
    device.queue.writeBuffer(adam, 0, data);
  };

  const dispatch = (pass: GPUComputePassEncoder, stage: { compute: GPUComputePipeline; group: GPUBindGroup }, x: number, y = 1) => {
    pass.setPipeline(stage.compute);
    pass.setBindGroup(0, stage.group);
    pass.dispatchWorkgroups(x, y);
  };

  const encodeForward = (encoder: GPUCommandEncoder) => {
    encoder.clearBuffer(tileCounts);
    const pass = encoder.beginComputePass();
    dispatch(pass, project, Math.ceil(count / 256));
    dispatch(pass, scan, 1);
    dispatch(pass, fill, Math.ceil(count / 256));
    dispatch(pass, sort, tiles);
    dispatch(pass, render, tilesX, tilesY);
    pass.end();
  };

  const readBuffer = async (source: GPUBuffer, bytes: number) => {
    const staging = device.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(source, 0, staging, 0, bytes);
    device.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const copy = staging.getMappedRange().slice(0);
    staging.unmap();
    staging.destroy();
    return copy;
  };

  return {
    width,
    height,
    get count() {
      return count;
    },

    load(snapshot: Snapshot) {
      count = Math.min(snapshot.count, maxSplats);
      device.queue.writeBuffer(params, 0, snapshot.params, 0, count * FLOATS_PER_SPLAT);
      device.queue.writeBuffer(moments, 0, snapshot.moments, 0, count * FLOATS_PER_SPLAT * 2);
      device.queue.writeBuffer(stats, 0, snapshot.stats, 0, count * 2);
    },

    resetAdamStep(step: number) {
      adamStep = step;
    },

    step(view: View, rates: Rates, background: readonly number[]) {
      writeCamera(view, background);
      writeAdam(rates);
      const encoder = device.createCommandEncoder();
      encodeForward(encoder);
      encoder.clearBuffer(grad2d, 0, Math.ceil((count * 48) / 16) * 16);
      const pass = encoder.beginComputePass();
      dispatch(pass, loss, Math.ceil(pixels / 256));
      dispatch(pass, ssimStats, Math.ceil(width / 16), Math.ceil(height / 16));
      dispatch(pass, ssimPartialsStage, Math.ceil(width / 16), Math.ceil(height / 16));
      dispatch(pass, ssimSpread, Math.ceil(width / 16), Math.ceil(height / 16));
      dispatch(pass, ssimGradient, Math.ceil(width / 16), Math.ceil(height / 16));
      dispatch(pass, backward, tilesX, tilesY);
      dispatch(pass, projectBackward, Math.ceil(count / 256));
      dispatch(pass, optimize, Math.ceil((count * FLOATS_PER_SPLAT) / 256));
      pass.end();
      device.queue.submit([encoder.finish()]);
    },

    async render(view: View, background: readonly number[]) {
      writeCamera(view, background);
      const encoder = device.createCommandEncoder();
      encodeForward(encoder);
      device.queue.submit([encoder.finish()]);
      return new Float32Array(await readBuffer(rendered, pixels * 16));
    },

    async readGrads() {
      return new Float32Array(await readBuffer(grads, count * FLOATS_PER_SPLAT * 4));
    },

    async snapshot(): Promise<Snapshot> {
      const [p, m, s] = await Promise.all([
        readBuffer(params, count * FLOATS_PER_SPLAT * 4),
        readBuffer(moments, count * FLOATS_PER_SPLAT * 8),
        readBuffer(stats, count * 8),
      ]);
      return { params: new Float32Array(p), moments: new Float32Array(m), stats: new Float32Array(s), count };
    },

    async finish() {
      await device.queue.onSubmittedWorkDone();
    },

    destroy() {
      for (const b of [cam, adam, params, grads, moments, stats, proj, grad2d, tileCounts, tileOffsets, tileCursors, tileList, tileKeys, rendered, lastEntry, pixelGrad, ssimRows, ssimPartials, images]) {
        b.destroy();
      }
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
