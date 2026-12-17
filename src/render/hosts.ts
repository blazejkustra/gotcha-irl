import type { Stage } from '@typegpu/kit/native/react';
import { createScene, type SplatScene } from './splatScene';

export const splatViewer: typeof createScene = (root, surface, options) => {
  'worklet';
  return createScene(root, surface, options);
};

export function orbitBy({ scene }: Stage<SplatScene>, dx: number, dy: number) {
  'worklet';
  scene.orbit(dx, dy);
}

export function zoomBy({ scene }: Stage<SplatScene>, scale: number) {
  'worklet';
  scene.zoom(scale);
}

export function panBy({ scene }: Stage<SplatScene>, dx: number, dy: number, height: number) {
  'worklet';
  scene.pan(dx, dy, height);
}

export function resetView({ scene }: Stage<SplatScene>) {
  'worklet';
  scene.reset();
}

export function setCrt({ scene }: Stage<SplatScene>, enabled: boolean) {
  'worklet';
  scene.setCrt(enabled);
}

export function setSpin({ scene }: Stage<SplatScene>, enabled: boolean) {
  'worklet';
  scene.setSpin(enabled);
}
