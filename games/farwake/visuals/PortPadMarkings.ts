import {
  Mesh3D,
  MeshGeometry,
  Node3D,
  TextureImage,
} from '../../../src/3d/index.js';
import type { GlbInstance } from '../../../src/3d/index.js';

// Small stencil glyphs: deterministic code-native paint, not eight copies of a
// 1K/2K deck image. One 256x128 opaque patch per unique identifier (~128 KiB).
const glyphs: Readonly<Record<string, readonly string[]>> = {
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
};
const textures = new WeakMap<TextureImage, Map<string, TextureImage>>();
const area = { u0: 0.28, u1: 0.72, v0: 0.715, v1: 0.85 };
function markingTexture(source: TextureImage, label: string): TextureImage {
  let cache = textures.get(source);
  if (!cache) {
    cache = new Map();
    textures.set(source, cache);
  }
  const cached = cache.get(label);
  if (cached) return cached;
  if (!/^[SM]-0[1-6]$/.test(label))
    throw Error(`Invalid pad identifier ${label}`);
  const w = 256,
    h = 128,
    rgba = new Uint8Array(w * h * 4),
    original = source.copyPixels();
  const sample = (u: number, v: number) => {
    const i =
      (Math.floor(v * source.height) * source.width +
        Math.floor(u * source.width)) *
      4;
    return [original[i]!, original[i + 1]!, original[i + 2]!];
  };
  const colors = [sample(0.09, 0.09), sample(0.21, 0.09)];
  const grid = label.startsWith('M') ? 16 : 8;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = area.u0 + ((x + 0.5) / w) * (area.u1 - area.u0),
        v = area.v0 + ((y + 0.5) / h) * (area.v1 - area.v0);
      const gx = u * grid,
        gy = v * grid;
      const joint = gx % 1 < (grid * 2) / 1024 || gy % 1 < (grid * 2) / 1024;
      const color = joint
        ? [43, 51, 56]
        : colors[(Math.floor(gx) + Math.floor(gy)) % 2]!;
      const i = (y * w + x) * 4;
      rgba.set([...color, 255], i);
    }
  const sx = 7,
    sy = 12,
    left = Math.floor((w - (label.length * 6 - 1) * sx) / 2),
    top = 22;
  for (const [c, char] of [...label].entries())
    for (const [row, bits] of glyphs[char]!.entries())
      for (let col = 0; col < 5; col++)
        if (bits[col] === '1')
          for (let y = 0; y < sy; y++)
            for (let x = 0; x < sx; x++) {
              const px = left + (c * 6 + col) * sx + x,
                py = top + row * sy + y;
              // Sparse worn paint, held still as the camera moves.
              if ((px * 37 + py * 19) % 83 === 0) continue;
              rgba.set([180, 183, 169, 255], (py * w + px) * 4);
            }
  const image = new TextureImage(w, h, rgba);
  cache.set(label, image);
  return image;
}
/** Separate paint patch attached to the moving deck. Source assets stay intact.
 * The 5cm separation is safe with the scene's logarithmic depth; close LOD only. */
export function numberPortPad(instance: GlbInstance, label: string): Node3D {
  const matches = instance.nodes.filter((n) =>
    n.mesh?.materials.some((m) => m.name === 'Lift deck paint and seams'),
  );
  if (matches.length !== 1)
    throw Error('Pad requires exactly one painted deck');
  const deck = matches[0]!,
    mesh = deck.mesh!,
    g = mesh.geometry,
    material = mesh.materials[0]!;
  const source = material.baseColorTexture?.image;
  if (!(source instanceof TextureImage))
    throw Error('Pad markings require a static deck image');
  const at = (u: number, v: number) => {
    const i = g.texCoords.findIndex((t) => t[0] === u && t[1] === v);
    if (i < 0) throw Error('Deck markings require rectangular UV0');
    return g.vertices[i]!;
  };
  const origin = at(0, 0),
    right = at(1, 0),
    down = at(0, 1),
    normal = g.normals[0]!;
  if (!normal) throw Error('Deck markings require an authored normal');
  const point = (u: number, v: number) => ({
    x:
      origin.x +
      (right.x - origin.x) * u +
      (down.x - origin.x) * v +
      normal.x * 0.05,
    y:
      origin.y +
      (right.y - origin.y) * u +
      (down.y - origin.y) * v +
      normal.y * 0.05,
    z:
      origin.z +
      (right.z - origin.z) * u +
      (down.z - origin.z) * v +
      normal.z * 0.05,
  });
  const node = new Node3D(`Pad marking ${label}`);
  node.extras = Object.freeze({ padLabel: label });
  node.castsShadow = false;
  node.mesh = new Mesh3D(
    new MeshGeometry(
      [
        point(area.u0, area.v0),
        point(area.u0, area.v1),
        point(area.u1, area.v1),
        point(area.u1, area.v0),
      ],
      [{ id: 'number', indices: [0, 1, 2, 3], material: 0 }],
      [],
      {
        normals: [normal, normal, normal, normal],
        texCoords: [
          [0, 0],
          [0, 1],
          [1, 1],
          [1, 0],
        ],
      },
    ),
    [
      {
        ...material,
        baseColorTexture: {
          image: markingTexture(source, label),
          wrapS: 'clamp',
          wrapT: 'clamp',
        },
      },
    ],
  );
  deck.add(node);
  return node;
}
