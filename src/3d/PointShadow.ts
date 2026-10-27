import { PerspectiveCamera } from './PerspectiveCamera.js';
import type { Matrix4 } from './Matrix4.js';
import type { PointLight3D, SpotLight3D } from './Lighting3D.js';
import { prepareLights } from './Lighting3D.js';
/** Positional point/spot shadow capture. Spot cone attenuation remains in lighting.
 * Explicit static-capture contract. Replace the set or increment revision after
 * changing any caster transform/geometry or lamp. No camera-dependent fitting. */
export interface PointShadows3D {
  readonly lights: readonly (PointLight3D | SpotLight3D)[];
  readonly revision: number;
  readonly resolution?: number;
  readonly near?: number;
  /** Receiver bias in world metres. */
  readonly bias?: number;
  readonly slopeBias?: number;
  readonly filter?: 'hard' | 'pcf';
}
export function validatePointShadows(source: PointShadows3D): void {
  const {
    resolution = 256,
    near = 0.03,
    bias = 0.002,
    slopeBias = 0.004,
    filter = 'pcf',
  } = source;
  if (
    !Number.isSafeInteger(source.revision) ||
    source.revision < 0 ||
    source.lights.length < 1 ||
    source.lights.length > 32 ||
    new Set(source.lights).size !== source.lights.length
  )
    throw new Error(
      'Point shadows need 1..32 unique lamps and a nonnegative revision',
    );
  prepareLights(source.lights);
  if (
    source.lights.some(
      (light) =>
        (light.kind !== 'point' && light.kind !== 'spot') ||
        light.range === undefined ||
        light.range <= near,
    )
  )
    throw new Error('Point shadow lamps need finite ranges beyond near');
  if (
    !Number.isInteger(resolution) ||
    resolution < 64 ||
    resolution > 2048 ||
    resolution & (resolution - 1)
  )
    throw new Error('Point shadow resolution must be power of two in 64..2048');
  if (
    !Number.isFinite(near) ||
    near < 0.001 ||
    ![bias, slopeBias].every((n) => Number.isFinite(n) && n >= 0 && n <= 0.1) ||
    !['hard', 'pcf'].includes(filter)
  )
    throw new Error('Invalid point shadow near, bias or filter');
}
/** Six +Z-forward views, ordered +X,-X,+Y,-Y,+Z,-Z. Shader UVs use this basis. */
export function pointShadowMatrices(
  light: PointLight3D | SpotLight3D,
  near: number,
): readonly Matrix4[] {
  const camera = new PerspectiveCamera();
  camera.x = light.position.x;
  camera.y = light.position.y;
  camera.z = light.position.z;
  camera.near = near;
  camera.far = light.range!;
  camera.verticalFov = Math.PI / 2;
  return [
    [Math.PI / 2, 0],
    [-Math.PI / 2, 0],
    [0, Math.PI / 2],
    [0, -Math.PI / 2],
    [0, 0],
    [Math.PI, 0],
  ].map(([yaw, pitch]) => {
    camera.yaw = yaw!;
    camera.pitch = pitch!;
    return camera.clipMatrix(1, 1);
  });
}
