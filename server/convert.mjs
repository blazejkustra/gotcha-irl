import { readFileSync } from 'node:fs';
import { centerAndNormalize, readPly, splatsFromPly, writeSpz } from '../scripts/splats/splat-io.mjs';

const MIN_ALPHA = 4 / 255;
const ORBIT_MARGIN = 1.15;

function insideOrbit(orbit) {
  if (!orbit) return () => true;
  const limit = orbit.radius * ORBIT_MARGIN;
  return ({ position }) => Math.hypot(...position.map((v, k) => v - orbit.center[k])) <= limit;
}

/** Turns a Brush export (ARKit world space, +Y up) into a centred, unit-sized SPZ for the app. */
export function plyToSpz(plyPath, orbit) {
  const splats = splatsFromPly(readPly(readFileSync(plyPath)))
    .filter((splat) => splat.alpha >= MIN_ALPHA)
    .filter(insideOrbit(orbit));
  if (splats.length === 0) throw new Error('Training produced an empty model.');
  return { bytes: writeSpz(centerAndNormalize(splats), { shDegree: 1 }), count: splats.length };
}
