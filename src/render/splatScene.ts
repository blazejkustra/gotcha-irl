import {
  bloom,
  cameras,
  environment,
  finish,
  owner,
  passes,
  pipelines,
  targets,
  type Frame,
  type Surface,
} from '@typegpu/kit';
import * as splats from '@typegpu/kit/splats';
import { d, std, type TgpuRoot } from 'typegpu';
import { fitToStage, type UpAxis } from './fit';

export interface SplatSceneOptions {
  readonly bytes: Uint8Array;
  readonly upAxis: UpAxis;
  readonly crt: boolean;
  readonly spin: boolean;
  readonly maxCount?: number;
}

const CrtUniform = d.struct({
  strength: d.f32,
  lines: d.f32,
  columns: d.f32,
  time: d.f32,
});

const SPIN_SPEED = 0.35;
const FOV = 0.8;
const FRAMED_RADIUS = 0.8;
const MIN_DISTANCE = 0.5;
const MAX_DISTANCE = 9;

function framingDistance(surface: Surface) {
  const aspect = surface.width / Math.max(surface.height, 1);
  return FRAMED_RADIUS / (Math.tan(FOV / 2) * Math.min(1, aspect));
}
const IDLE_BEFORE_SPIN = 2.5;

const backdrop = (dir: d.v3f) => {
  'use gpu';
  const y = std.clamp(dir.y, -1, 1);
  const top = d.vec3f(0.018, 0.014, 0.034);
  const bottom = d.vec3f(0.006, 0.005, 0.012);
  return std.mix(bottom, top, std.smoothstep(-0.6, 0.8, y));
};

const bayer = (pixel: d.v2u) => {
  'use gpu';
  const x = pixel.x & 3;
  const y = pixel.y & 3;
  const low = ((x & 1) ^ (y & 1)) * 2 + (y & 1);
  const high = (((x >>> 1) & 1) ^ ((y >>> 1) & 1)) * 2 + ((y >>> 1) & 1);
  return (d.f32(low * 4 + high) + 0.5) / 16;
};

export async function createScene(root: TgpuRoot, surface: Surface, options: SplatSceneOptions) {
  const own = owner();
  const screen = own(
    targets.create(root, surface, {
      hdr: { format: 'rgba16float', sampled: true },
      depth: { format: 'depth24plus' },
    }),
  );

  const view = cameras.orbit(root, {
    size: surface,
    target: [0, 0, 0],
    distance: framingDistance(surface),
    yaw: 0.6,
    pitch: 0.25,
    fov: FOV,
    near: 0.02,
    far: 50,
    pitchRange: [-1.2, 1.35],
    distanceRange: [MIN_DISTANCE, MAX_DISTANCE],
  });

  const scenePass = own(
    passes.create(root, {
      label: 'splat viewer',
      camera: view,
      color: screen.hdr,
      depth: screen.depth,
      clearColor: [0.008, 0.006, 0.016, 1],
    }),
  );

  const data = await splats.read(options.bytes, { maxCount: options.maxCount ?? 400_000, degree: 1 });
  const fit = fitToStage(data.bounds, options.upAxis);
  const cloud = own(
    splats.create(root, data, {
      label: 'collectible',
      settings: {
        size: fit.size,
        rotation: d.vec4f(...fit.rotation),
        position: d.vec3f(...fit.position),
      },
    }),
  );

  const crt = root.createUniform(CrtUniform, {
    strength: options.crt ? 1 : 0,
    lines: surface.height / 3,
    columns: surface.width / 3,
    time: 0,
  });

  const glow = own(
    bloom.create(root, {
      source: screen.hdr,
      levels: 4,
      settings: { threshold: 0.55, knee: 0.6 },
    }),
  );

  const crtGrade = (color: d.v3f, uv: d.v2f) => {
    'use gpu';
    const u = crt.$;
    if (u.strength <= 0) {
      return d.vec3f(color);
    }
    const row = std.fract(uv.y * u.lines);
    const scan = 1 - 0.32 * u.strength * std.smoothstep(0.45, 0.95, row);
    const column = std.fract(uv.x * u.columns);
    const mask = d.vec3f(
      1 - 0.07 * u.strength * std.step(0.34, column),
      1 - 0.07 * u.strength * std.step(column, 0.33) * std.step(0.67, column),
      1 - 0.07 * u.strength * std.step(column, 0.66),
    );
    const edge = std.length(std.sub(uv, d.vec2f(0.5)));
    const curve = 1 - 0.18 * u.strength * std.smoothstep(0.3, 0.75, edge);
    const threshold = bayer(d.vec2u(std.floor(std.mul(uv, d.vec2f(u.columns * 3, u.lines * 3)))));
    const levels = d.f32(48);
    const shaded = std.mul(std.mul(color, mask), scan * curve);
    const stepped = std.div(std.floor(std.add(std.mul(shaded, levels), d.vec3f(threshold))), levels);
    return std.mix(shaded, stepped, u.strength * 0.6);
  };

  const final = finish.create(root, {
    format: surface.format,
    source: screen.hdr,
    glow,
    tone: null,
    grade: crtGrade,
    settings: { vignette: 0.28, glowIntensity: 0.22, dither: 1 },
  });

  const drawn = [own(scenePass.add(environment.background(backdrop))), own(scenePass.add(cloud.drawing))];
  await pipelines.compile([cloud, scenePass, glow, final]);

  let spinning = options.spin;
  let idle = IDLE_BEFORE_SPIN;
  let elapsed = 0;
  let lastSize = `${surface.width}x${surface.height}`;

  const touch = () => {
    idle = 0;
  };

  const syncCrtSize = () => {
    const size = `${surface.width}x${surface.height}`;
    if (size === lastSize) return;
    lastSize = size;
    crt.patch({ lines: surface.height / 3, columns: surface.width / 3 });
  };

  return {
    view,
    touch,
    orbit(dx: number, dy: number) {
      touch();
      cameras.turn(view.goal, dx, dy, { sensitivity: 0.009 });
    },
    zoom(scale: number) {
      touch();
      const next = view.goal.distance / Math.max(scale, 0.01);
      view.goal.distance = Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, next));
    },
    pan(dx: number, dy: number, height: number) {
      touch();
      cameras.pan(view.goal, dx, dy, { height });
    },
    reset() {
      touch();
      view.goal.target = [0, 0, 0];
      view.goal.yaw = 0.6;
      view.goal.pitch = 0.25;
      view.goal.distance = framingDistance(surface);
    },
    setCrt(enabled: boolean) {
      crt.patch({ strength: enabled ? 1 : 0 });
    },
    setSpin(enabled: boolean) {
      spinning = enabled;
    },
    frame(frame: Frame) {
      const dt = Math.min(frame.dt, 0.05);
      elapsed += dt;
      idle += dt;
      if (spinning && idle > IDLE_BEFORE_SPIN) {
        view.goal.yaw += dt * SPIN_SPEED;
      }
      syncCrtSize();
      crt.patch({ time: elapsed });
      view.update(dt);
      screen.fit();

      const compute = frame.encoder.beginComputePass({ label: 'sort splats' });
      cloud.sort(compute);
      compute.end();

      scenePass.record(frame, drawn);
      glow.record(frame);
      final.record(frame, surface.view(frame));
    },
    destroy() {
      own.destroy();
    },
  };
}

export type SplatScene = Awaited<ReturnType<typeof createScene>>;
