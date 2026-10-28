import { Mesh3D } from '../../../src/3d/index.js';
import type { Node3D, TextureBinding3D } from '../../../src/3d/index.js';

export const authoredDisplayNames = [
  'DisplayMainLeft',
  'DisplayMainRight',
  'DisplayOverhead01',
  'DisplayOverhead02',
  'DisplayOverhead03',
] as const;

/** Bind the game's five instruments to authored faces, preserving placement and UV orientation. */
export function bindAuthoredCockpitDisplays(
  root: Node3D,
  bindings: readonly TextureBinding3D[],
): readonly Node3D[] {
  if (bindings.length !== authoredDisplayNames.length)
    throw new Error('Cockpit requires five instrument textures');
  const candidates: Node3D[] = [];
  root.traverse((node) => candidates.push(node));
  const displays = authoredDisplayNames.map((name) => {
    const matches = candidates.filter((node) => node.name === name);
    if (matches.length !== 1 || !matches[0]!.mesh)
      throw new Error(`Cockpit requires one authored display: ${name}`);
    const node = matches[0]!;
    const geometry = node.mesh!.geometry;
    if (
      geometry.vertices.length !== 4 ||
      geometry.texCoords.length !== 4 ||
      geometry.vertices.some((point) => Math.abs(point.z) > 1e-6) ||
      new Set(geometry.texCoords.map(([u, v]) => `${u},${v}`)).size !== 4 ||
      geometry.texCoords.some(
        ([u, v]) => ![0, 1].includes(u) || ![0, 1].includes(v),
      )
    )
      throw new Error(`Invalid authored display plane or UVs: ${name}`);
    return node;
  });
  // Construct all materials before changing any nodes.
  const meshes = displays.map(
    (node, index) =>
      new Mesh3D(node.mesh!.geometry, [
        {
          color: '#ffffff',
          baseColorFactor: [1, 1, 1, 1],
          baseColorTexture: bindings[index]!,
          unlit: true,
        },
      ]),
  );
  displays.forEach((node, index) => {
    node.mesh = meshes[index]!;
    node.castsShadow = node.receivesShadow = false;
  });
  return Object.freeze(displays);
}
