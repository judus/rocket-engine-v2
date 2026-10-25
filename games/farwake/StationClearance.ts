import { matrixPoint } from '../../src/3d/index.js';
import type { Node3D, Vec3 } from '../../src/3d/index.js';
import { stationLocation } from './StationDocking.js';

interface Bounds {
  min: Vec3;
  max: Vec3;
}
function worldBounds(root: Node3D): Bounds {
  const min = { x: Infinity, y: Infinity, z: Infinity },
    max = { x: -Infinity, y: -Infinity, z: -Infinity };
  root.traverse((node, world) => {
    for (const v of node.mesh?.geometry.vertices ?? []) {
      const p = matrixPoint(world, v);
      for (const axis of ['x', 'y', 'z'] as const) {
        min[axis] = Math.min(min[axis], p[axis]);
        max[axis] = Math.max(max[axis], p[axis]);
      }
    }
  });
  if (![...Object.values(min), ...Object.values(max)].every(Number.isFinite))
    throw new Error('Station clearance requires finite mesh bounds');
  return { min, max };
}
/** One-time world composition, before combat IDs and navigation contacts are built.
 * Reserve a conservative box around the whole station and a clear approach/departure
 * corridor. Remove intersecting field rocks entirely, including their combat targets.
 * This does not implement flight collision or move rocks during rendering. */
export function clearStationField(field: Node3D, station: Node3D): number {
  const body = worldBounds(station),
    port = stationLocation.positionM;
  const corridor = {
    min: {
      x: port.x - stationLocation.approachHalfWidthM,
      y: port.y - stationLocation.approachHalfWidthM,
      z: port.z - stationLocation.arrivalRadiusM,
    },
    max: {
      x: port.x + stationLocation.approachHalfWidthM,
      y: port.y + stationLocation.approachHalfWidthM,
      z: port.z,
    },
  };
  const paddingM = 250;
  const overlaps = (a: Bounds, b: Bounds) =>
    (['x', 'y', 'z'] as const).every(
      (axis) =>
        a.max[axis] >= b.min[axis] - paddingM &&
        a.min[axis] <= b.max[axis] + paddingM,
    );
  let removed = 0;
  for (const rock of field.children) {
    const bounds = worldBounds(rock);
    if (overlaps(bounds, body) || overlaps(bounds, corridor)) {
      field.remove(rock);
      removed++;
    }
  }
  return removed;
}
