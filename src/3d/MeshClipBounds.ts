import type { MeshGeometry } from './Mesh3D.js';
import type { Matrix4 } from './Matrix4.js';
const cache = new WeakMap<MeshGeometry, readonly number[]>();
/** Conservative six-plane rejection of immutable local AABBs. The matrix maps
 * local coordinates to homogeneous clip space; intersecting bounds stay visible. */
export function meshIntersectsClip(
  geometry: MeshGeometry,
  matrix: Matrix4,
): boolean {
  let bounds = cache.get(geometry);
  if (!bounds) {
    if (!geometry.vertices.length) return false;
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (const p of geometry.vertices)
      for (const [axis, value] of [p.x, p.y, p.z].entries()) {
        min[axis] = Math.min(min[axis]!, value);
        max[axis] = Math.max(max[axis]!, value);
      }
    bounds = min
      .map((v, i) => (v + max[i]!) / 2)
      .concat(min.map((v, i) => (max[i]! - v) / 2));
    cache.set(geometry, bounds);
  }
  for (let axis = 0; axis < 3; axis++)
    for (const sign of [-1, 1]) {
      const a = matrix[3]! + sign * matrix[axis]!,
        b = matrix[7]! + sign * matrix[axis + 4]!,
        c = matrix[11]! + sign * matrix[axis + 8]!,
        d = matrix[15]! + sign * matrix[axis + 12]!;
      const radius =
        Math.abs(a) * bounds[3]! +
        Math.abs(b) * bounds[4]! +
        Math.abs(c) * bounds[5]!;
      const center = a * bounds[0]! + b * bounds[1]! + c * bounds[2]! + d;
      if (center + radius < -1e-7 * (1 + Math.abs(center) + radius))
        return false;
    }
  return true;
}
