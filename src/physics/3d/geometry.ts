import type { Vec3 } from '../../3d/PerspectiveCamera.js';
export const add = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.x + b.x,
  y: a.y + b.y,
  z: a.z + b.z,
});
export const sub = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.x - b.x,
  y: a.y - b.y,
  z: a.z - b.z,
});
export const scale = (a: Vec3, n: number): Vec3 => ({
  x: a.x * n,
  y: a.y * n,
  z: a.z * n,
});
export const dot = (a: Vec3, b: Vec3): number =>
  a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const length = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export function vector(value: Readonly<Vec3>): Vec3 {
  if (![value.x, value.y, value.z].every(Number.isFinite))
    throw new Error('Collision vector must be finite');
  return Object.freeze({ x: value.x, y: value.y, z: value.z });
}
export interface Triangle {
  readonly a: Vec3;
  readonly b: Vec3;
  readonly c: Vec3;
  readonly normal: Vec3;
  readonly colliderId: string;
}
export interface Bounds {
  readonly min: Vec3;
  readonly max: Vec3;
}
export const intersects = (a: Bounds, b: Bounds): boolean =>
  a.min.x <= b.max.x &&
  a.max.x >= b.min.x &&
  a.min.y <= b.max.y &&
  a.max.y >= b.min.y &&
  a.min.z <= b.max.z &&
  a.max.z >= b.min.z;
export function bounds(points: readonly Vec3[]): Bounds {
  return {
    min: {
      x: Math.min(...points.map((p) => p.x)),
      y: Math.min(...points.map((p) => p.y)),
      z: Math.min(...points.map((p) => p.z)),
    },
    max: {
      x: Math.max(...points.map((p) => p.x)),
      y: Math.max(...points.map((p) => p.y)),
      z: Math.max(...points.map((p) => p.z)),
    },
  };
}
function pointTriangle(p: Vec3, { a, b, c }: Triangle): Vec3 {
  const ab = sub(b, a),
    ac = sub(c, a),
    ap = sub(p, a),
    d1 = dot(ab, ap),
    d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b),
    d3 = dot(ab, bp),
    d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, scale(ab, d1 / (d1 - d3)));
  const cp = sub(p, c),
    d5 = dot(ab, cp),
    d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, scale(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0)
    return add(b, scale(sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6)));
  const inverse = 1 / (va + vb + vc);
  return add(a, add(scale(ab, vb * inverse), scale(ac, vc * inverse)));
}
function segments(p: Vec3, q: Vec3, a: Vec3, b: Vec3): readonly [Vec3, Vec3] {
  const d = sub(q, p),
    e = sub(b, a),
    r = sub(p, a);
  const dd = dot(d, d),
    ee = dot(e, e),
    de = dot(d, e),
    dr = dot(d, r),
    er = dot(e, r);
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  let s =
    dd < 1e-20 ? 0 : clamp((de * er - dr * ee) / (dd * ee - de * de || 1));
  let t = ee < 1e-20 ? 0 : (de * s + er) / ee;
  if (t < 0) {
    t = 0;
    s = dd < 1e-20 ? 0 : clamp(-dr / dd);
  } else if (t > 1) {
    t = 1;
    s = dd < 1e-20 ? 0 : clamp((de - dr) / dd);
  }
  return [add(p, scale(d, s)), add(a, scale(e, t))];
}
/** Exact segment/triangle closest pair, including face crossings and parallel edges. */
export function closest(
  p: Vec3,
  q: Vec3,
  triangle: Triangle,
): readonly [Vec3, Vec3] {
  const d = sub(q, p),
    denominator = dot(triangle.normal, d);
  if (Math.abs(denominator) > 1e-12) {
    const t = dot(triangle.normal, sub(triangle.a, p)) / denominator;
    if (t >= 0 && t <= 1) {
      const hit = add(p, scale(d, t)),
        projected = pointTriangle(hit, triangle);
      if (length(sub(hit, projected)) < 1e-9) return [hit, hit];
    }
  }
  const pairs: (readonly [Vec3, Vec3])[] = [
    [p, pointTriangle(p, triangle)],
    [q, pointTriangle(q, triangle)],
    segments(p, q, triangle.a, triangle.b),
    segments(p, q, triangle.b, triangle.c),
    segments(p, q, triangle.c, triangle.a),
  ];
  return pairs.reduce((nearest, candidate) =>
    length(sub(candidate[0], candidate[1])) <
    length(sub(nearest[0], nearest[1]))
      ? candidate
      : nearest,
  );
}
