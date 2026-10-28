import {
  glbWorldLights,
  matrixPoint,
  normalMatrix,
} from '../../../src/3d/index.js';
import type {
  GlbInstance,
  Light3D,
  Node3D,
  Vec3,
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
  const cache = new WeakMap<Node3D, readonly Light3D[]>();
  function lightsForNode(node: Node3D): readonly Light3D[] {
    const cached = cache.get(node);
    if (cached) return cached;
    if (!node.mesh) throw new Error('Ship lighting needs a mesh primitive');
    const world = node.worldMatrix(),
      transform = normalMatrix(world);
    const min = { x: Infinity, y: Infinity, z: Infinity },
      max = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const p of node.mesh.geometry.vertices) {
      const v = matrixPoint(world, p);
      for (const key of ['x', 'y', 'z'] as const) {
        min[key] = Math.min(min[key], v[key]);
        max[key] = Math.max(max[key], v[key]);
      }
    }
    const normals = node.mesh.geometry.normals.map((n) => ({
      x: transform[0]! * n.x + transform[3]! * n.y + transform[6]! * n.z,
      y: transform[1]! * n.x + transform[4]! * n.y + transform[7]! * n.z,
      z: transform[2]! * n.x + transform[5]! * n.y + transform[8]! * n.z,
    }));
    const ranked = lamps
      .map((lamp, index) => {
        const delta: Vec3 = {
          x:
            lamp.position.x - Math.max(min.x, Math.min(max.x, lamp.position.x)),
          y:
            lamp.position.y - Math.max(min.y, Math.min(max.y, lamp.position.y)),
          z:
            lamp.position.z - Math.max(min.z, Math.min(max.z, lamp.position.z)),
        };
        const distance = Math.hypot(delta.x, delta.y, delta.z);
        const inRange = lamp.range === undefined || distance < lamp.range;
        // Don't spend the floor's light budget on lamps behind its sole normal.
        // Closed/multifacing meshes keep any potentially front-facing source.
        const facing =
          distance < 1e-8 ||
          normals.some(
            (n) => n.x * delta.x + n.y * delta.y + n.z * delta.z > 0,
          );
        // Conservative sphere/cone intersection: a broad primitive can cross
        // the cone even when its centre is outside. Never cull on centre alone.
        let cone = 1;
        if (lamp.kind === 'spot') {
          const v = {
            x: (min.x + max.x) / 2 - lamp.position.x,
            y: (min.y + max.y) / 2 - lamp.position.y,
            z: (min.z + max.z) / 2 - lamp.position.z,
          };
          const length = Math.hypot(v.x, v.y, v.z);
          const radius =
            Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2;
          if (length > radius) {
            const cosine =
              (v.x * lamp.direction.x +
                v.y * lamp.direction.y +
                v.z * lamp.direction.z) /
              length;
            const angle = Math.max(
              0,
              Math.acos(Math.max(-1, Math.min(1, cosine))) -
                Math.asin(radius / length),
            );
            cone = angle >= lamp.outerConeAngle ? 0 : 1;
          }
        }
        const fade =
          lamp.range === undefined
            ? 1
            : Math.max(0, 1 - (distance / lamp.range) ** 4) ** 2;
        return {
          lamp,
          index,
          score:
            inRange && facing && cone > 0
              ? (lamp.intensity * fade) / Math.max(distance * distance, 0.01)
              : 0,
        };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index);
    const selected = Object.freeze([
      fill,
      ...ranked.slice(0, maxGpuLights - 1).map((entry) => entry.lamp),
    ]);
    cache.set(node, selected);
    return selected;
  }
  return {
    textured: true,
    lights,
    lightsForNode,
    lamps: Object.freeze(lamps),
    pointShadows,
  };
}
