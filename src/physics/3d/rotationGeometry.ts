import type { Vec3 } from '../../3d/PerspectiveCamera.js';
import { add, sub, scale, cross, dot, length, bounds } from './geometry.js';
import type { Bounds, Triangle } from './geometry.js';
export const rotateYaw = (point: Vec3, yaw: number): Vec3 => ({
  x: point.x * Math.cos(yaw) + point.z * Math.sin(yaw),
  y: point.y,
  z: -point.x * Math.sin(yaw) + point.z * Math.cos(yaw),
});
export interface PlatformPose3D {
  readonly position: Readonly<Vec3>;
  readonly yaw: number;
}
export function carryPoint(
  point: Vec3,
  from: PlatformPose3D,
  to: PlatformPose3D,
): Vec3 {
  return add(
    to.position,
    rotateYaw(sub(point, from.position), to.yaw - from.yaw),
  );
}
export function interpolatePose(
  from: PlatformPose3D,
  to: PlatformPose3D,
  alpha: number,
): PlatformPose3D {
  return {
    position: add(from.position, scale(sub(to.position, from.position), alpha)),
    yaw: from.yaw + (to.yaw - from.yaw) * alpha,
  };
}
export function validateYaw(yaw: number): void {
  if (!Number.isFinite(yaw)) throw new Error('Platform yaw must be finite');
}
interface XZ {
  readonly x: number;
  readonly z: number;
}
export interface RotationEnvelope extends Bounds {
  readonly hull: readonly Vec3[];
  readonly lowY: number;
  readonly highY: number;
  readonly padding: number;
}
/** Hull of both endpoint footprints, expanded by the circular interpolation-error bound.
 * This contains every intervening box, not just the sampled endpoint poses. */
export function rotationEnvelope(
  from: PlatformPose3D,
  to: PlatformPose3D,
  half: Vec3,
): RotationEnvelope {
  const points = [from, to]
    .flatMap((pose) =>
      [-1, 1].flatMap((x) =>
        [-1, 1].map((z) =>
          add(
            pose.position,
            rotateYaw({ x: x * half.x, y: 0, z: z * half.z }, pose.yaw),
          ),
        ),
      ),
    )
    .sort((a, b) => a.x - b.x || a.z - b.z);
  const turn = (a: XZ, b: XZ, c: XZ) =>
    (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  const lower: Vec3[] = [],
    upper: Vec3[] = [];
  for (const point of points) {
    while (
      lower.length >= 2 &&
      turn(lower[lower.length - 2]!, lower.at(-1)!, point) <= 0
    )
      lower.pop();
    lower.push(point);
  }
  for (const point of [...points].reverse()) {
    while (
      upper.length >= 2 &&
      turn(upper[upper.length - 2]!, upper.at(-1)!, point) <= 0
    )
      upper.pop();
    upper.push(point);
  }
  const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  const padding = (Math.hypot(half.x, half.z) * (to.yaw - from.yaw) ** 2) / 8;
  const box = bounds(hull);
  const lowY = Math.min(from.position.y, to.position.y) - half.y,
    highY = Math.max(from.position.y, to.position.y) + half.y;
  return {
    hull,
    padding,
    lowY,
    highY,
    min: { x: box.min.x - padding, y: lowY, z: box.min.z - padding },
    max: { x: box.max.x + padding, y: highY, z: box.max.z + padding },
  };
}
export function envelopeOverlapsTriangle(
  envelope: RotationEnvelope,
  triangle: Triangle,
): boolean {
  const up = { x: 0, y: 1, z: 0 };
  const edges = envelope.hull.map((point, i) => {
    const edge = sub(envelope.hull[(i + 1) % envelope.hull.length]!, point);
    return { x: edge.x, y: 0, z: edge.z };
  });
  const axes = [
    up,
    triangle.normal,
    ...edges.map((edge) => cross(edge, up)),
    ...[
      sub(triangle.b, triangle.a),
      sub(triangle.c, triangle.b),
      sub(triangle.a, triangle.c),
    ].flatMap((edge) => [
      cross(edge, up),
      ...edges.map((prism) => cross(edge, prism)),
    ]),
  ];
  for (const candidate of axes) {
    const magnitude = length(candidate);
    if (magnitude < 1e-10) continue;
    const axis = scale(candidate, 1 / magnitude);
    const footprint = envelope.hull.map((p) => p.x * axis.x + p.z * axis.z);
    const padding = envelope.padding * Math.hypot(axis.x, axis.z);
    const min =
      Math.min(...footprint) +
      Math.min(envelope.lowY * axis.y, envelope.highY * axis.y) -
      padding;
    const max =
      Math.max(...footprint) +
      Math.max(envelope.lowY * axis.y, envelope.highY * axis.y) +
      padding;
    const points = [triangle.a, triangle.b, triangle.c].map((p) =>
      dot(p, axis),
    );
    if (max <= Math.min(...points) + 1e-8 || min >= Math.max(...points) - 1e-8)
      return false;
  }
  return true;
}
export function envelopeOverlapsCapsule(
  envelope: RotationEnvelope,
  feet: Vec3,
  radius: number,
  height: number,
  skin: number,
): boolean {
  let inside = true,
    distance = Infinity;
  for (let i = 0; i < envelope.hull.length; i++) {
    const a = envelope.hull[i]!,
      b = envelope.hull[(i + 1) % envelope.hull.length]!;
    const dx = b.x - a.x,
      dz = b.z - a.z;
    if (dx * (feet.z - a.z) - dz * (feet.x - a.x) < 0) inside = false;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((feet.x - a.x) * dx + (feet.z - a.z) * dz) / (dx * dx + dz * dz),
      ),
    );
    distance = Math.min(
      distance,
      Math.hypot(feet.x - a.x - dx * t, feet.z - a.z - dz * t),
    );
  }
  const horizontal = inside ? 0 : Math.max(0, distance - envelope.padding);
  const vertical = Math.max(
    0,
    envelope.lowY - (feet.y + height - radius),
    feet.y + radius - envelope.highY,
  );
  return Math.hypot(horizontal, vertical) < radius + skin - 1e-8;
}
