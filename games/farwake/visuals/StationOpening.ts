import type { Vec3 } from '../../../src/3d/index.js';
import { dockingAperture } from './DockingBay.js';

/** Subtract one convex aperture from front-surface triangles. New boundary points
 * interpolate the original triangle; there is no runtime CSG or stencil trick. */
export function stationOpening(
  points: readonly Vec3[],
  directions: readonly Vec3[],
  faces: readonly (readonly number[])[],
) {
  const p = [...points],
    d = [...directions],
    output: number[][] = [];
  const cut = (
    polygon: number[],
    a: readonly [number, number],
    b: readonly [number, number],
    inside: boolean,
  ) => {
    const result: number[] = [];
    const distance = (index: number) => {
      const v = p[index]!;
      return (b[0] - a[0]) * (v.y - a[1]) - (b[1] - a[1]) * (v.x - a[0]);
    };
    for (let i = 0; i < polygon.length; i++) {
      const current = polygon[i]!,
        previous = polygon[(i + polygon.length - 1) % polygon.length]!;
      const dc = distance(current),
        dp = distance(previous),
        yes = (v: number) => (inside ? v <= 0 : v >= 0);
      if (yes(dc) !== yes(dp)) {
        const t = dp / (dp - dc),
          u = p[previous]!,
          v = p[current]!,
          du = d[previous]!,
          dv = d[current]!;
        const index =
          p.push({
            x: u.x + (v.x - u.x) * t,
            y: u.y + (v.y - u.y) * t,
            z: u.z + (v.z - u.z) * t,
          }) - 1;
        d.push({
          x: du.x + (dv.x - du.x) * t,
          y: du.y + (dv.y - du.y) * t,
          z: du.z + (dv.z - du.z) * t,
        });
        result.push(index);
      }
      if (yes(dc)) result.push(current);
    }
    return result;
  };
  const triangulate = (polygon: number[]) => {
    for (let i = 1; i < polygon.length - 1; i++) {
      const ids = [polygon[0]!, polygon[i]!, polygon[i + 1]!],
        a = p[ids[0]!]!,
        b = p[ids[1]!]!,
        c = p[ids[2]!]!;
      const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z },
        v = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
      if (
        Math.hypot(
          u.y * v.z - u.z * v.y,
          u.z * v.x - u.x * v.z,
          u.x * v.y - u.y * v.x,
        ) > 1e-6
      )
        output.push(ids);
    }
  };
  for (const face of faces) {
    const vs = face.map((i) => p[i]!);
    if (
      vs.some((v) => v.z >= 0) ||
      Math.min(...vs.map((v) => v.x)) > 194 ||
      Math.max(...vs.map((v) => v.x)) < -194 ||
      Math.min(...vs.map((v) => v.y)) > 48 ||
      Math.max(...vs.map((v) => v.y)) < -48
    ) {
      output.push([...face]);
      continue;
    }
    let remainder = [...face];
    for (
      let edge = 0;
      edge < dockingAperture.length && remainder.length >= 3;
      edge++
    ) {
      const a = dockingAperture[edge]!,
        b = dockingAperture[(edge + 1) % dockingAperture.length]!;
      triangulate(cut(remainder, a, b, false));
      remainder = cut(remainder, a, b, true);
    }
  }
  const remap = new Map<number, number>(),
    compact: Vec3[] = [],
    compactDirections: Vec3[] = [];
  const mapped = output.map((face) =>
    face.map((i) => {
      let next = remap.get(i);
      if (next !== undefined) return next;
      next = compact.push(p[i]!) - 1;
      compactDirections.push(d[i]!);
      remap.set(i, next);
      return next;
    }),
  );
  return { points: compact, directions: compactDirections, faces: mapped };
}
