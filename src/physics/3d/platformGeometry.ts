import { rotateYaw } from './rotationGeometry.js';
import type { Vec3 } from '../../3d/PerspectiveCamera.js';
import { add, sub, scale, cross, dot, length } from './geometry.js';
import type { Triangle, Bounds } from './geometry.js';
/** Upright oriented boxes; only yaw changes their horizontal orientation. */
export function platformTriangles(
  id: string,
  center: Vec3,
  half: Vec3,
  yaw = 0,
): readonly Triangle[] {
  const vertices = [-1, 1].flatMap((x) =>
    [-1, 1].flatMap((y) =>
      [-1, 1].map((z) =>
        add(
          center,
          rotateYaw({ x: half.x * x, y: half.y * y, z: half.z * z }, yaw),
        ),
      ),
    ),
  );
  return [
    [0, 1, 3, 2],
    [4, 6, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 5, 7, 3],
  ].flatMap((face) =>
    [
      [face[0]!, face[1]!, face[2]!],
      [face[0]!, face[2]!, face[3]!],
    ].map(([ia, ib, ic]) => {
      const a = vertices[ia!]!,
        b = vertices[ib!]!,
        c = vertices[ic!]!;
      const normal = cross(sub(b, a), sub(c, a));
      return {
        a,
        b,
        c,
        normal: scale(normal, 1 / length(normal)),
        colliderId: id,
      };
    }),
  );
}
export const platformBounds = (position: Vec3, half: Vec3, yaw = 0): Bounds => {
  const extent = {
    x: Math.abs(Math.cos(yaw)) * half.x + Math.abs(Math.sin(yaw)) * half.z,
    y: half.y,
    z: Math.abs(Math.sin(yaw)) * half.x + Math.abs(Math.cos(yaw)) * half.z,
  };
  return { min: sub(position, extent), max: add(position, extent) };
};
function localTriangle(
  triangle: Triangle,
  center: Vec3,
  yaw: number,
): Triangle {
  return {
    a: rotateYaw(sub(triangle.a, center), -yaw),
    b: rotateYaw(sub(triangle.b, center), -yaw),
    c: rotateYaw(sub(triangle.c, center), -yaw),
    normal: rotateYaw(triangle.normal, -yaw),
    colliderId: triangle.colliderId,
  };
}
function axes(t: Triangle): Vec3[] {
  const base = [
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
  ];
  return [
    ...base,
    t.normal,
    ...[sub(t.b, t.a), sub(t.c, t.b), sub(t.a, t.c)].flatMap((edge) =>
      base.map((axis) => cross(edge, axis)),
    ),
  ]
    .filter((axis) => length(axis) > 1e-10)
    .map((axis) => scale(axis, 1 / length(axis)));
}
/** Continuous separating-axis test for a translating AABB against a triangle.
 * A shared boundary while separating or moving tangentially is not a collision. */
export function sweepPlatform(
  center: Vec3,
  half: Vec3,
  delta: Vec3,
  triangle: Triangle,
  yaw = 0,
): number | null {
  triangle = localTriangle(triangle, center, yaw);
  delta = rotateYaw(delta, -yaw);
  center = { x: 0, y: 0, z: 0 };
  let enter = 0,
    exit = 1;
  for (const axis of axes(triangle)) {
    const values = [triangle.a, triangle.b, triangle.c].map((point) =>
      dot(point, axis),
    );
    const lo = Math.min(...values),
      hi = Math.max(...values);
    const c = dot(center, axis),
      radius =
        Math.abs(axis.x) * half.x +
        Math.abs(axis.y) * half.y +
        Math.abs(axis.z) * half.z;
    const velocity = dot(delta, axis);
    if (
      (c + radius <= lo + 1e-9 && velocity <= 0) ||
      (c - radius >= hi - 1e-9 && velocity >= 0)
    )
      return null;
    if (Math.abs(velocity) < 1e-12) {
      if (c + radius < lo || c - radius > hi) return null;
      continue;
    }
    const a = (lo - c - radius) / velocity,
      b = (hi - c + radius) / velocity;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return null;
  }
  return enter <= 1 && exit >= 0 ? enter : null;
}
export function platformOverlaps(
  center: Vec3,
  half: Vec3,
  triangle: Triangle,
  yaw = 0,
): boolean {
  triangle = localTriangle(triangle, center, yaw);
  center = { x: 0, y: 0, z: 0 };
  return axes(triangle).every((axis) => {
    const values = [triangle.a, triangle.b, triangle.c].map((point) =>
      dot(point, axis),
    );
    const c = dot(center, axis),
      radius =
        Math.abs(axis.x) * half.x +
        Math.abs(axis.y) * half.y +
        Math.abs(axis.z) * half.z;
    return (
      c + radius > Math.min(...values) + 1e-8 &&
      c - radius < Math.max(...values) - 1e-8
    );
  });
}

export function platformOverlapsCapsule(
  center: Vec3,
  half: Vec3,
  feet: Vec3,
  capsule: { readonly radius: number; readonly height: number },
  yaw = 0,
): boolean {
  feet = rotateYaw(sub(feet, center), -yaw);
  center = { x: 0, y: 0, z: 0 };
  const dx = Math.max(0, Math.abs(feet.x - center.x) - half.x);
  const dz = Math.max(0, Math.abs(feet.z - center.z) - half.z);
  const dy = Math.max(
    0,
    center.y - half.y - (feet.y + capsule.height - capsule.radius),
    feet.y + capsule.radius - center.y - half.y,
  );
  return Math.hypot(dx, dy, dz) < capsule.radius - 1e-6;
}
