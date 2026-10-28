import { bakeEnvironment } from '../../../src/3d/index.js';
import type { EnvironmentLight3D } from '../../../src/3d/index.js';

type ShipIndirect = EnvironmentLight3D & { readonly intensity: number };
let cached: ShipIndirect | undefined;
/** Low-frequency indoor radiance approximation, not scene capture or traced GI.
 * Bake once; the existing IBL path supplies diffuse and rough metallic response. */
export function shipIndirectLight(): ShipIndirect {
  cached ??= Object.freeze({
    map: bakeEnvironment(
      ({ y }) => {
        const wall = [0.36, 0.33, 0.29] as const;
        const pole = y < 0 ? [0.24, 0.21, 0.17] : [0.18, 0.19, 0.21];
        const weight = Math.abs(y);
        return [
          wall[0] + (pole[0]! - wall[0]) * weight,
          wall[1] + (pole[1]! - wall[1]) * weight,
          wall[2] + (pole[2]! - wall[2]) * weight,
        ];
      },
      { size: 8, diffuseSize: 4, lutSize: 16, samples: 64 },
    ),
    intensity: 0.25,
  });
  return cached;
}
