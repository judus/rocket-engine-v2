import type { Node2D } from '../../Node2D.js';
import type { Point } from '../../types.js';
import { polygon, type Polygon } from './polygon.js';

export type Convex = readonly Point[];
const EPS = 1e-8;
/** Validated immutable polygon, decomposed once into convex vertical slabs.
 * Even-odd edge pairing preserves concavities and holes without a convex hull.
 */
export class Shape2D {
  readonly pieces: readonly Convex[];
  constructor(value: Polygon) {
    const rings = polygon(value).rings;
    const ys = [...new Set(rings.flatMap((r) => r.map((p) => p.y)))].sort(
      (a, b) => a - b,
    );
    const edges = rings.flatMap((r) =>
      r.map((a, i) => [a, r[(i + 1) % r.length]!] as const),
    );
    const pieces: Convex[] = [];
    for (let i = 0; i < ys.length - 1; i++) {
      const low = ys[i]!,
        high = ys[i + 1]!,
        mid = (low + high) / 2;
      const active = edges.filter(
        ([a, b]) =>
          a.y !== b.y &&
          Math.min(a.y, b.y) <= low &&
          Math.max(a.y, b.y) >= high,
      );
      const xAt = ([a, b]: readonly [Point, Point], y: number) =>
        y === a.y
          ? a.x
          : y === b.y
            ? b.x
            : a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
      active.sort((a, b) => xAt(a, mid) - xAt(b, mid));
      for (let j = 0; j < active.length; j += 2) {
        const left = active[j]!,
          right = active[j + 1]!;
        const points = [
          { x: xAt(left, low), y: low },
          { x: xAt(right, low), y: low },
          { x: xAt(right, high), y: high },
          { x: xAt(left, high), y: high },
        ];
        const unique = points.filter((p, k) => {
          const previous = points[(k + 3) % 4]!;
          return p.x !== previous.x || p.y !== previous.y;
        });
        pieces.push(Object.freeze(unique.map((p) => Object.freeze(p))));
      }
    }
    this.pieces = Object.freeze(pieces);
  }
  /** Node transforms are affine, so convex decomposition remains valid under rotation, scale and mirroring. */
  worldPieces(node: Node2D): readonly Convex[] {
    const origin = node.localToWorld({ x: 0, y: 0 }),
      x = node.localToWorld({ x: 1, y: 0 }),
      y = node.localToWorld({ x: 0, y: 1 });
    const determinant =
      (x.x - origin.x) * (y.y - origin.y) - (x.y - origin.y) * (y.x - origin.x);
    if (!Number.isFinite(determinant) || Math.abs(determinant) < EPS)
      throw new RangeError(
        'Polygon collider transform must be finite and non-singular',
      );
    const pieces = this.pieces.map((r) => r.map((p) => node.localToWorld(p)));
    if (
      pieces.flat().some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
    )
      throw new RangeError('Polygon collider coordinates must be finite');
    // Affine transforms can round adjacent vertices to the same world point.
    // Remove collapsed edges/slabs; a fully collapsed collider is a broken transform.
    const cleaned = pieces
      .map((r) =>
        r.filter((p, i) => {
          const previous = r[(i + r.length - 1) % r.length]!;
          return p.x !== previous.x || p.y !== previous.y;
        }),
      )
      .filter((r) => {
        if (r.length < 3) return false;
        const origin = r[0]!;
        return (
          r.reduce((area, p, i) => {
            const next = r[(i + 1) % r.length]!;
            return (
              area +
              (p.x - origin.x) * (next.y - origin.y) -
              (p.y - origin.y) * (next.x - origin.x)
            );
          }, 0) !== 0
        );
      });
    if (!cleaned.length)
      throw new RangeError(
        'Polygon collider collapsed at world coordinate precision',
      );
    return cleaned;
  }
}
export function shapeBounds(pieces: readonly Convex[]) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const ring of pieces)
    for (const p of ring) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  return { minX, maxX, minY, maxY };
}
/** Open-interior swept SAT. Touching and tangential motion are legal, entering is not. */
function interval(
  a: Convex,
  b: Convex,
  offset: Point,
  delta: Point,
): [number, number] | null {
  const aaBox = shapeBounds([a]),
    bbBox = shapeBounds([b]);
  if (
    aaBox.maxX + offset.x + Math.max(0, delta.x) <= bbBox.minX + EPS ||
    aaBox.minX + offset.x + Math.min(0, delta.x) >= bbBox.maxX - EPS ||
    aaBox.maxY + offset.y + Math.max(0, delta.y) <= bbBox.minY + EPS ||
    aaBox.minY + offset.y + Math.min(0, delta.y) >= bbBox.maxY - EPS
  )
    return null;
  let enter = -Infinity,
    leave = Infinity;
  for (const ring of [a, b])
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]!,
        q = ring[(i + 1) % ring.length]!,
        length = Math.hypot(q.x - p.x, q.y - p.y);
      const nx = -(q.y - p.y) / length,
        ny = (q.x - p.x) / length;
      const aa = a.map((v) => v.x * nx + v.y * ny),
        bb = b.map((v) => v.x * nx + v.y * ny);
      const shift = offset.x * nx + offset.y * ny;
      const amin = Math.min(...aa) + shift,
        amax = Math.max(...aa) + shift,
        bmin = Math.min(...bb),
        bmax = Math.max(...bb);
      const speed = delta.x * nx + delta.y * ny;
      if (Math.abs(speed) < Number.EPSILON) {
        if (amax <= bmin + EPS || amin >= bmax - EPS) return null;
      } else {
        const t1 = (bmin - amax) / speed,
          t2 = (bmax - amin) / speed;
        enter = Math.max(enter, Math.min(t1, t2));
        leave = Math.min(leave, Math.max(t1, t2));
        if (enter >= leave) return null;
      }
    }
  return [enter, leave];
}
export function shapesOverlap(
  a: readonly Convex[],
  b: readonly Convex[],
): boolean {
  return a.some((piece) =>
    b.some(
      (other) =>
        interval(piece, other, { x: 0, y: 0 }, { x: 0, y: 0 }) !== null,
    ),
  );
}
export function sweepShape(
  a: readonly Convex[],
  b: readonly Convex[],
  offset: Point,
  delta: Point,
): number {
  let time = 1;
  for (const piece of a)
    for (const other of b) {
      const hit = interval(piece, other, offset, delta);
      if (hit && hit[1] > 0 && hit[0] >= -EPS && hit[0] < time)
        time = Math.max(0, hit[0]);
    }
  return time;
}
