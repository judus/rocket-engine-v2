import type { MeshGeometry } from './Mesh3D.js';
/** Generate a UV tangent frame for indexed triangles when a glTF omits TANGENT.
 * UV seams/mirrors must already be split by the authoring exporter. */
export function meshTangents(
  g: MeshGeometry,
): readonly (readonly [number, number, number, number])[] {
  if (
    g.normals.length !== g.vertices.length ||
    g.texCoords.length !== g.vertices.length
  )
    throw Error('Tangents require normals and UV0');
  const sums = g.vertices.map(() => [0, 0, 0]),
    bits = g.vertices.map(() => [0, 0, 0]);
  for (const face of g.faces) {
    const [ia, ib, ic] = face.indices;
    if (face.indices.length !== 3)
      throw Error('Tangent generation requires triangles');
    const a = g.vertices[ia!]!,
      b = g.vertices[ib!]!,
      c = g.vertices[ic!]!,
      u = g.texCoords[ia!]!,
      v = g.texCoords[ib!]!,
      w = g.texCoords[ic!]!;
    const du = v[0] - u[0],
      dv = v[1] - u[1],
      eu = w[0] - u[0],
      ev = w[1] - u[1],
      det = du * ev - eu * dv;
    if (Math.abs(det) < 1e-12) continue;
    const t = [
      ((b.x - a.x) * ev - (c.x - a.x) * dv) / det,
      ((b.y - a.y) * ev - (c.y - a.y) * dv) / det,
      ((b.z - a.z) * ev - (c.z - a.z) * dv) / det,
    ];
    const bit = [
      ((c.x - a.x) * du - (b.x - a.x) * eu) / det,
      ((c.y - a.y) * du - (b.y - a.y) * eu) / det,
      ((c.z - a.z) * du - (b.z - a.z) * eu) / det,
    ];
    for (const i of face.indices)
      for (let k = 0; k < 3; k++) {
        sums[i]![k]! += t[k]!;
        bits[i]![k]! += bit[k]!;
      }
  }
  return g.normals.map((n, i) => {
    const length = Math.hypot(n.x, n.y, n.z);
    if (!length) throw Error('Tangent generation requires nonzero normals');
    const normal = [n.x / length, n.y / length, n.z / length],
      sum = sums[i]!,
      dot = normal.reduce((v, n, k) => v + n * sum[k]!, 0);
    let t = sum.map((v, k) => v - normal[k]! * dot),
      size = Math.hypot(...t);
    if (size < 1e-12) {
      const axis = Math.abs(normal[0]!) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const d = normal.reduce((v, n, k) => v + n * axis[k]!, 0);
      t = axis.map((v, k) => v - normal[k]! * d);
      size = Math.hypot(...t);
    }
    t = t.map((v) => v / size);
    const cross = [
      normal[1]! * t[2]! - normal[2]! * t[1]!,
      normal[2]! * t[0]! - normal[0]! * t[2]!,
      normal[0]! * t[1]! - normal[1]! * t[0]!,
    ];
    return [
      t[0]!,
      t[1]!,
      t[2]!,
      cross.reduce((v, n, k) => v + n * bits[i]![k]!, 0) < 0 ? -1 : 1,
    ] as const;
  });
}
