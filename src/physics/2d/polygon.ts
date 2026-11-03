import type { Point } from '../../types.js';
export interface Polygon {
  readonly rings: readonly (readonly Point[])[];
}
const EPS = 1e-8;
function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function onSegment(a: Point, b: Point, p: Point) {
  return (
    Math.abs(cross(a, b, p)) < EPS &&
    p.x >= Math.min(a.x, b.x) - EPS &&
    p.x <= Math.max(a.x, b.x) + EPS &&
    p.y >= Math.min(a.y, b.y) - EPS &&
    p.y <= Math.max(a.y, b.y) + EPS
  );
}
function intersects(a: Point, b: Point, c: Point, d: Point) {
  return (
    (cross(a, b, c) * cross(a, b, d) < -EPS &&
      cross(c, d, a) * cross(c, d, b) < -EPS) ||
    onSegment(a, b, c) ||
    onSegment(a, b, d) ||
    onSegment(c, d, a) ||
    onSegment(c, d, b)
  );
}
export function ringContains(ring: readonly Point[], point: Point): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!,
      b = ring[j]!;
    if (onSegment(a, b, point)) return true;
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}
export function validatePolygon(rings: readonly (readonly Point[])[]): void {
  if (!rings.length) throw new Error('A collision shape needs an outer ring');
  for (const ring of rings) {
    if (ring.length < 3 || ring.length > 512)
      throw new Error('A collision ring needs 3–512 vertices');
    if (ring.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
      throw new Error('Collision vertices must be finite');
    let area = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!,
        b = ring[(i + 1) % ring.length]!;
      if (Math.hypot(a.x - b.x, a.y - b.y) < EPS)
        throw new Error('Collision vertices must be distinct');
      area += a.x * b.y - b.x * a.y;
      const prev = ring[(i + ring.length - 1) % ring.length]!;
      if (
        Math.abs(cross(prev, a, b)) < EPS &&
        (a.x - prev.x) * (b.x - a.x) + (a.y - prev.y) * (b.y - a.y) < 0
      )
        throw new Error('Collision edges cannot fold back');
      for (let j = i + 1; j < ring.length; j++)
        if (
          j !== i + 1 &&
          !(i === 0 && j === ring.length - 1) &&
          intersects(a, b, ring[j]!, ring[(j + 1) % ring.length]!)
        )
          throw new Error('Collision edges cannot cross or touch themselves');
    }
    if (Math.abs(area) < EPS) throw new Error('Collision polygon has no area');
  }
  for (let i = 1; i < rings.length; i++) {
    if (!ringContains(rings[0]!, rings[i]![0]!))
      throw new Error('Collision holes must be inside the outline');
    for (let j = 0; j < i; j++) {
      if (
        j > 0 &&
        (ringContains(rings[j]!, rings[i]![0]!) ||
          ringContains(rings[i]!, rings[j]![0]!))
      )
        throw new Error('Collision holes cannot overlap or nest');
      for (let a = 0; a < rings[i]!.length; a++)
        for (let b = 0; b < rings[j]!.length; b++)
          if (
            intersects(
              rings[i]![a]!,
              rings[i]![(a + 1) % rings[i]!.length]!,
              rings[j]![b]!,
              rings[j]![(b + 1) % rings[j]!.length]!,
            )
          )
            throw new Error('Collision rings cannot intersect');
    }
  }
}

/** Snapshot authored geometry. Ring zero is the outline; remaining rings are holes. */
export function polygon(value: Polygon): Polygon {
  validatePolygon(value.rings);
  return Object.freeze({
    rings: Object.freeze(
      value.rings.map((r) =>
        Object.freeze(r.map((p) => Object.freeze({ x: p.x, y: p.y }))),
      ),
    ),
  });
}
export function polygonContains(polygon: Polygon, point: Point): boolean {
  return (
    ringContains(polygon.rings[0]!, point) &&
    !polygon.rings.slice(1).some((r) => ringContains(r, point))
  );
}
function edges(polygon: Polygon): [Point, Point][] {
  return polygon.rings.flatMap((r) =>
    r.map((a, i): [Point, Point] => [a, r[(i + 1) % r.length]!]),
  );
}
/** Segment Minkowski sum with the moving AABB, intersected using separating axes.
 * Boundary edges preserve concavities and holes without filling a bounding box.
 * Tangential contact has no interior overlap and permits sliding.
 */
function interval(
  a: Point,
  b: Point,
  from: Point,
  delta: Point,
  hw: number,
  hh: number,
): [number, number] | null {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const axes = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -(b.y - a.y) / length, y: (b.x - a.x) / length },
  ];
  let enter = -Infinity,
    leave = Infinity;
  for (const n of axes) {
    const pa = a.x * n.x + a.y * n.y,
      pb = b.x * n.x + b.y * n.y;
    const radius = hw * Math.abs(n.x) + hh * Math.abs(n.y);
    const min = Math.min(pa, pb) - radius,
      max = Math.max(pa, pb) + radius;
    const position = from.x * n.x + from.y * n.y,
      velocity = delta.x * n.x + delta.y * n.y;
    if (velocity === 0) {
      if (position <= min + EPS || position >= max - EPS) return null;
    } else {
      const t1 = (min - position) / velocity,
        t2 = (max - position) / velocity;
      enter = Math.max(enter, Math.min(t1, t2));
      leave = Math.min(leave, Math.max(t1, t2));
      if (enter >= leave) return null;
    }
  }
  return [enter, leave];
}
export function overlapsPolygon(
  polygon: Polygon,
  center: Point,
  width: number,
  height: number,
): boolean {
  return (
    polygonContains(polygon, center) ||
    edges(polygon).some(
      ([a, b]) =>
        interval(a, b, center, { x: 0, y: 0 }, width / 2, height / 2) !== null,
    )
  );
}
/** Earliest contact for a valid, non-overlapping initial AABB. */
export function sweepPolygon(
  polygon: Polygon,
  from: Point,
  delta: Point,
  width: number,
  height: number,
): number {
  let time = 1;
  for (const [a, b] of edges(polygon)) {
    const hit = interval(a, b, from, delta, width / 2, height / 2);
    if (hit && hit[1] > 0 && hit[0] <= time && hit[0] >= -EPS)
      time = Math.max(0, hit[0]);
  }
  return time;
}
export function crossesPolygon(
  polygon: Polygon,
  from: Point,
  to: Point,
): boolean {
  return (
    polygonContains(polygon, from) ||
    polygonContains(polygon, to) ||
    edges(polygon).some(([a, b]) => intersects(a, b, from, to))
  );
}
