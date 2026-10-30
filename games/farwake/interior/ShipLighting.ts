import {
  glbWorldLights,
  LocalLightSelection3D,
} from '../../../src/3d/index.js';
import type {
  GlbInstance,
  Light3D,
  PointShadows3D,
} from '../../../src/3d/index.js';
import { maxGpuLights } from '../../../src/webgl/LightUniforms.js';
// Presentation calibration for Rocket's unitless preview before its display transform.
// Keep the exported physical intensities intact; this is not a unit conversion.
export const shipLampScale = 0.004;
/** Static ship: resolve authored lights AFTER the placement/reflection and cache
 * per-primitive light sets. Visibility never decides which lamps exist. */
export function shipLighting(
  instance: GlbInstance,
  kind: 'point' | 'spot' = 'point',
) {
  const authored = glbWorldLights(instance.lights);
  if (!authored.length || authored.some((l) => l.kind !== kind))
    throw new Error(`Ship lookdev expects authored ${kind} lights`);
  const lamps = authored.map((l) => {
    if (l.kind !== 'point' && l.kind !== 'spot')
      throw new Error('Ship lookdev expects positional lights');
    return Object.freeze({ ...l, intensity: l.intensity * shipLampScale });
  });
  const pointShadows: PointShadows3D = Object.freeze({
    lights: Object.freeze(lamps),
    revision: 0,
    resolution: 256,
    near: 0.03,
    bias: 0.002,
    slopeBias: 0.004,
    filter: 'pcf',
  });
  const fill: Light3D = Object.freeze({
    kind: 'ambient',
    color: [1, 1, 1] as const,
    intensity: 0.045,
  });
  const lights: readonly Light3D[] = Object.freeze([fill]);
  const selection = new LocalLightSelection3D(maxGpuLights, [fill, ...lamps]);
  const lightsForNode = selection.lightsForNode;
  return {
    textured: true,
    lights,
    lightsForNode,
    lamps: Object.freeze(lamps),
    pointShadows,
  };
}
