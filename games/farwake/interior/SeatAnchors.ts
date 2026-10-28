import { Node3D } from '../../../src/3d/index.js';
import type { GlbInstance } from '../../../src/3d/index.js';
import { CollisionWorld3D } from '../../../src/physics/3d/index.js';
import { shipToRocket } from './ShipAsset.js';
import type { SeatAnchors } from './SeatTransition.js';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Seat anchors: expected object');
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 100)
    throw Error('Seat anchors: expected nonempty text');
  return value;
}
function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw Error('Seat anchors: expected finite number');
  return value;
}
function vector(value: unknown): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3)
    throw Error('Seat anchors: expected XYZ array');
  return [number(value[0]), number(value[1]), number(value[2])];
}
function point(value: unknown) {
  const [x, y, z] = vector(value);
  return shipToRocket({ x, y, z });
}
function pose(value: unknown, role: string) {
  const data = record(value),
    forward = vector(data.forward),
    up = vector(data.up);
  text(data.name);
  if (
    data.role !== role ||
    Math.abs(Math.hypot(...forward) - 1) > 1e-6 ||
    up[0] !== 0 ||
    up[1] !== 1 ||
    up[2] !== 0 ||
    Math.abs(forward[1]) > 1e-6
  )
    throw Error(
      'Seat anchors: expected upright unit heading and matching role',
    );
  const direction = shipToRocket({
    x: forward[0],
    y: forward[1],
    z: forward[2],
  });
  return {
    position: point(data.position),
    yaw: Math.atan2(direction.x, direction.z),
  };
}
/** One authored schema; convert coordinates once at the asset boundary. */
export function readSeatAnchors(
  value: unknown,
  walkingSha256: string,
): SeatAnchors {
  const data = record(value),
    basis = record(data.basis),
    source = record(data.source),
    standing = record(data.standing),
    transition = record(data.cameraTransition),
    interaction = record(data.interaction),
    anchors = record(data.anchors);
  if (
    data.schema !== 'farwake.ship-seat-anchors/1' ||
    data.units !== 'metres' ||
    basis.handedness !== 'right' ||
    JSON.stringify(vector(basis.right)) !== '[1,0,0]' ||
    JSON.stringify(vector(basis.up)) !== '[0,1,0]' ||
    JSON.stringify(vector(basis.forward)) !== '[0,0,-1]' ||
    source.walkingSha256 !== walkingSha256
  )
    throw Error('Seat anchors: schema, basis or walking asset hash mismatch');
  if (
    standing.capsuleRadiusM !== 0.3 ||
    standing.capsuleHeightM !== 1.8 ||
    standing.eyeAboveFeetM !== 1.62 ||
    transition.cameraEnvelopeRadiusM !== 0.1
  )
    throw Error('Seat anchors: unsupported standing/camera profile');
  const approach = pose(anchors.approach, 'interaction-feet'),
    exit = pose(anchors.stand, 'safe-stand-feet'),
    seated = pose(anchors.seatedEye, 'seated-eye'),
    focus = record(anchors.interactionFocus);
  if (focus.role !== 'interaction-focus')
    throw Error('Seat anchors: missing interaction focus');
  text(focus.name);
  if (
    !Array.isArray(transition.enterEyeWaypoints) ||
    transition.enterEyeWaypoints.length < 2 ||
    transition.enterEyeWaypoints.length > 16
  )
    throw Error('Seat anchors: expected 2..16 eye positions');
  const activationRadius = number(interaction.maxEyeToFocusDistanceM);
  if (activationRadius <= 0 || activationRadius > 1.5)
    throw Error('Seat anchors: invalid activation radius');
  return Object.freeze({
    id: text(data.seatId),
    label: 'Pilot seat',
    approach: Object.freeze({ feet: approach.position, yaw: approach.yaw }),
    exit: Object.freeze({ feet: exit.position, yaw: exit.yaw }),
    seated: Object.freeze({ eye: seated.position, yaw: seated.yaw, pitch: 0 }),
    interactionFocus: point(focus.position),
    eyePath: Object.freeze(transition.enterEyeWaypoints.map(point)),
    activationRadius,
  });
}
/** Static camera clearance query geometry, not a stepped simulation world.
 * Includes authored visual-only furniture/hull/glazing; excludes review overlays.
 * Call after installWalkingShip has mounted the glTF coordinate conversion. */
export function seatCameraGeometry(instance: GlbInstance): CollisionWorld3D {
  const world = new CollisionWorld3D(),
    authored = new Set(instance.nodes);
  try {
    for (const node of instance.nodes) {
      if (
        node.extras.walkingRole === 'review' ||
        node.extras.lookdevOverlay === true
      )
        continue;
      for (const part of [
        node,
        ...node.children.filter((c) => !authored.has(c)),
      ]) {
        if (!part.mesh) continue;
        const snapshot = new Node3D(part.name);
        snapshot.matrix = part.worldMatrix();
        snapshot.mesh = part.mesh;
        world.addMesh(`${world.stats.colliders}:${node.name}`, snapshot);
      }
    }
    return world;
  } catch (error) {
    world.dispose();
    throw error;
  }
}
