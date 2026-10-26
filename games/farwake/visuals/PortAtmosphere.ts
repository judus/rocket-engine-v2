import {
  Mesh3D,
  MeshGeometry,
  Node3D,
  TextureImage,
} from '../../../src/3d/index.js';
import type { Light3D, Vec3 } from '../../../src/3d/index.js';

/** Port-only art direction. Preserve the sunlight slot and direction so the
 * existing directional shadow projection still matches the key light. */
export function portAtmosphereLights(
  base: readonly Light3D[],
): readonly Light3D[] {
  return base.map((light) =>
    light.kind === 'ambient'
      ? { ...light, color: [0.48, 0.62, 0.86] as const, intensity: 0.055 }
      : light.kind === 'directional'
        ? {
            ...light,
            color: [1, 0.83, 0.62] as const,
            intensity: light.intensity * 0.82,
          }
        : light,
  );
}

/** Broad soft-edged floods. The distance floor prevents a grazing point source
 * from clipping a white patch onto the nearby apron. No extra lights or blur pass. */
export function softPortFloods(lights: readonly Light3D[]): readonly Light3D[] {
  return lights.map((light) =>
    light.kind === 'spot'
      ? {
          ...light,
          intensity: light.intensity * 0.55,
          minimumDistance: 55,
          innerConeAngle: 0,
          outerConeAngle: Math.max(light.outerConeAngle, 0.75),
        }
      : light,
  );
}

/** Four soft horizontal dust wisps, independent of the authored meshes. Shared
 * immutable RGBA mask; eight triangles, no new lights or simulation clock. */
export function portDust(surface: Vec3) {
  const size = 128,
    pixels = new Uint8Array(size * size * 4);
  const noise = (x: number, y: number) => {
    const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const smoothNoise = (x: number, y: number) => {
    const ix = Math.floor(x),
      iy = Math.floor(y);
    const sx = x - ix,
      sy = y - iy;
    const u = sx * sx * (3 - 2 * sx),
      v = sy * sy * (3 - 2 * sy);
    return (
      (noise(ix, iy) * (1 - u) + noise(ix + 1, iy) * u) * (1 - v) +
      (noise(ix, iy + 1) * (1 - u) + noise(ix + 1, iy + 1) * u) * v
    );
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1,
        v = ((y + 0.5) / size) * 2 - 1;
      const edge = Math.max(0, 1 - u * u - v * v);
      const grain =
        smoothNoise(x / 20, y / 25) * 0.7 + smoothNoise(x / 7, y / 11) * 0.3;
      const i = (y * size + x) * 4;
      pixels[i] = 166;
      pixels[i + 1] = 178;
      pixels[i + 2] = 183;
      pixels[i + 3] = Math.round(255 * edge * edge * grain);
    }
  const image = new TextureImage(size, size, pixels, { alpha: 'straight' });
  const geometry = new MeshGeometry(
    [
      { x: -0.5, y: 0, z: -0.5 },
      { x: -0.5, y: 0, z: 0.5 },
      { x: 0.5, y: 0, z: 0.5 },
      { x: 0.5, y: 0, z: -0.5 },
    ],
    [{ id: 'dust', indices: [0, 1, 2, 3], material: 0 }],
    [],
    {
      normals: Array.from({ length: 4 }, () => ({ x: 0, y: 1, z: 0 })),
      texCoords: [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ],
    },
  );
  const mesh = new Mesh3D(geometry, [
    {
      color: '#ffffff',
      baseColorTexture: {
        image,
        wrapS: 'clamp',
        wrapT: 'clamp',
        filter: 'linear',
      },
      textureAlpha: true,
      opacity: 0.2,
      unlit: true,
    },
  ]);
  const root = new Node3D('Port dust haze');
  root.transform = { ...root.transform, position: surface };
  for (const [x, y, z, width, depth, yaw] of [
    [-110, 5, 90, 430, 100, -0.35],
    [120, 11, 280, 370, 125, 0.3],
    [-240, 17, 450, 460, 100, -0.2],
    [30, 8, 610, 340, 120, 0.45],
  ]) {
    const node = new Node3D('Low deck dust');
    node.mesh = mesh;
    node.castsShadow = false;
    node.receivesShadow = false;
    node.transform = {
      position: { x: x!, y: y!, z: z! },
      scale: { x: width!, y: 1, z: depth! },
      rotation: { x: 0, y: yaw!, z: 0 },
    };
    root.add(node);
  }
  return root;
}
