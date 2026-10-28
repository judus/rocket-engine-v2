import { Mesh3D, MeshGeometry } from './Mesh3D.js';
import type { GeometryFace, Material3D } from './Mesh3D.js';
import { matrixPoint } from './Matrix4.js';
import type { Matrix4 } from './Matrix4.js';
import { linearDeterminant, normalMatrix } from './NormalMatrix.js';
import type { Vec3 } from './PerspectiveCamera.js';
import type { TextureBinding3D } from './TextureImage.js';

export interface StaticMeshPart {
  readonly mesh: Mesh3D;
  /** Affine placement in the batch's coordinate space. Baked once. */
  readonly matrix: Matrix4;
}
/** Snapshot opaque surface geometry (faces, not wire edges) into compatible draw groups. Caller owns placement,
 * visibility, lights and shadow policy for the resulting meshes. Animated nodes
 * and sorted/coverage transparency or detail mapping stay outside this snapshot. */
export function staticMeshBatches(
  parts: readonly StaticMeshPart[],
): readonly Mesh3D[] {
  const images = new Map<object, number>();
  const binding = (b?: TextureBinding3D) => {
    if (!b) return null;
    if (!images.has(b.image)) images.set(b.image, images.size);
    return [images.get(b.image), b.wrapS, b.wrapT, b.filter];
  };
  const key = (m: Material3D, g: MeshGeometry) =>
    JSON.stringify([
      !!g.normals.length,
      !!g.tangents.length,
      !!g.texCoords.length,
      m.unlit ?? false,
      m.saturation ?? 1,
      m.normalScale ?? 1,
      m.occlusionStrength ?? 1,
      m.environmentIntensityScale ?? 1,
      binding(m.baseColorTexture),
      binding(m.normalTexture),
      binding(m.metallicRoughnessTexture),
      binding(m.occlusionTexture),
      binding(m.emissiveTexture),
    ]);
  const groups = new Map<
    string,
    {
      vertices: Vec3[];
      normals: Vec3[];
      tangents: [number, number, number, number][];
      texCoords: (readonly [number, number])[];
      faces: GeometryFace[];
      materials: Material3D[];
      slots: Map<Material3D, number>;
    }
  >();
  for (const { mesh, matrix } of parts) {
    const normals = normalMatrix(matrix),
      sign = Math.sign(linearDeterminant(matrix));
    const g = mesh.geometry;
    for (const material of mesh.materials)
      if (
        (material.opacity ?? 1) !== 1 ||
        material.detailSurface ||
        material.textureAlpha ||
        material.screenDoor
      )
        throw Error(
          'Static batching requires opaque materials without coverage or detail mapping',
        );
    const keys = mesh.materials.map((m) => key(m, g));
    for (const face of g.faces) {
      const material = mesh.materials[face.material]!;
      const id = keys[face.material]!;
      let group = groups.get(id);
      if (!group) {
        group = {
          vertices: [],
          normals: [],
          tangents: [],
          texCoords: [],
          faces: [],
          materials: [],
          slots: new Map(),
        };
        groups.set(id, group);
      }
      const offset = group.vertices.length;
      if (!group.slots.has(material)) {
        group.slots.set(material, group.materials.length);
        group.materials.push(material);
      }
      const slot = group.slots.get(material)!;
      const indices = sign < 0 ? [...face.indices].reverse() : face.indices;
      for (const index of indices) {
        group.vertices.push(matrixPoint(matrix, g.vertices[index]!));
        const n = g.normals[index];
        if (n)
          group.normals.push({
            x: normals[0]! * n.x + normals[3]! * n.y + normals[6]! * n.z,
            y: normals[1]! * n.x + normals[4]! * n.y + normals[7]! * n.z,
            z: normals[2]! * n.x + normals[5]! * n.y + normals[8]! * n.z,
          });
        const t = g.tangents[index];
        if (t) {
          const x = matrix[0] * t[0] + matrix[4] * t[1] + matrix[8] * t[2],
            y = matrix[1] * t[0] + matrix[5] * t[1] + matrix[9] * t[2],
            z = matrix[2] * t[0] + matrix[6] * t[1] + matrix[10] * t[2],
            length = Math.hypot(x, y, z);
          group.tangents.push([
            x / length,
            y / length,
            z / length,
            t[3] * sign,
          ]);
        }
        if (g.texCoords[index]) group.texCoords.push(g.texCoords[index]!);
      }
      group.faces.push({
        id: String(group.faces.length),
        material: slot,
        indices: indices.map((_, i) => offset + i),
      });
    }
  }
  return [...groups.values()].map(
    (g) =>
      new Mesh3D(
        new MeshGeometry(g.vertices, g.faces, [], {
          normals: g.normals,
          tangents: g.tangents,
          texCoords: g.texCoords,
        }),
        g.materials,
      ),
  );
}
