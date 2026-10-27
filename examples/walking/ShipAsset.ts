import { Node3D, multiplyMatrices } from '../../src/3d/index.js';
import type { GlbInstance, Vec3 } from '../../src/3d/index.js';
import {
  CollisionWorld3D,
  KinematicCharacter3D,
} from '../../src/physics/3d/index.js';
import type { WalkingLocation } from './WalkingDemo.js';
export const shipAssetHash =
  'aaab87052dd6afe0cb11f5adabb644a30cfa25abe1bdeb894dd035df0cdfdd1a';
// glTF is right-handed. Rocket's +Z-forward camera is left-handed.
// Reflect depth once at this asset boundary; points/headings and geometry agree.
export function shipToRocket(point: Readonly<Vec3>): Readonly<Vec3> {
  return Object.freeze({ x: point.x, y: point.y, z: -point.z });
}
const shipBasis = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1] as const;
export interface InspectionPoint {
  readonly id: string;
  readonly label: string;
  readonly feet: Readonly<Vec3>;
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Walking asset: expected metadata object');
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 100)
    throw new Error('Walking asset: expected nonempty metadata text');
  return value;
}
function feet(value: unknown): Readonly<Vec3> {
  if (
    !Array.isArray(value) ||
    value.length !== 3 ||
    !value.every((n) => typeof n === 'number' && Number.isFinite(n))
  )
    throw new Error(
      'Walking asset: feet must contain three finite metre coordinates',
    );
  return shipToRocket({
    x: value[0] as number,
    y: value[1] as number,
    z: value[2] as number,
  });
}
function points(value: unknown): InspectionPoint[] {
  if (!Array.isArray(value) || !value.length || value.length > 100)
    throw new Error('Walking asset: expected 1..100 named points');
  const ids = new Set<string>();
  return value.map((raw) => {
    const point = object(raw),
      id = text(point.id);
    if (ids.has(id)) throw new Error(`Walking asset: duplicate point ${id}`);
    ids.add(id);
    return Object.freeze({
      id,
      label: text(
        point.label ??
          id.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase()),
      ),
      feet: feet(point.feet),
    });
  });
}
/** Demo-owned asset boundary. Inspect all policies before creating a private world.
 * Primitive snapshots keep exact composed transforms and never infer solidity from artwork. */
export function installWalkingShip(instance: GlbInstance) {
  const metadataRoots = instance.nodes.filter(
    (node) => node.extras.walkingTest !== undefined,
  );
  if (metadataRoots.length !== 1)
    throw new Error('Walking asset: expected one metadata root node');
  const root = metadataRoots[0]!;
  if (root.parent !== instance.root)
    throw new Error('Walking asset: metadata belongs on an authored root node');
  const metadata = object(root.extras.walkingTest);
  if (metadata.schema !== 'farwake.static-walk/1')
    throw new Error('Walking asset: unsupported schema');
  const spawnPoints = points(metadata.spawns),
    route = points(metadata.route);
  const spawns: WalkingLocation[] = spawnPoints.map((point, index) => {
    const yaw: unknown = object((metadata.spawns as unknown[])[index]).yaw;
    if (typeof yaw !== 'number' || !Number.isFinite(yaw))
      throw new Error('Walking asset: spawn yaw must be finite radians');
    return Object.freeze({ ...point, yaw: Math.PI - yaw });
  });
  const authored = new Set(instance.nodes),
    visited = new Set<Node3D>();
  const snapshots: Node3D[] = [];
  let staticNodes = 0,
    visualNodes = 0;
  function visit(node: Node3D, inherited: 'static' | 'none' | undefined): void {
    visited.add(node);
    const ownsMesh =
      !!node.mesh ||
      node.children.some((child) => !authored.has(child) && !!child.mesh);
    let policy = inherited;
    if (authored.has(node)) {
      policy = undefined;
      if (ownsMesh) {
        const declared = node.extras.collision;
        if (declared !== 'static' && declared !== 'none')
          throw new Error(
            `Walking asset: missing/unknown collision policy on ${node.name}`,
          );
        policy = declared;
        if (policy === 'static') staticNodes++;
        else visualNodes++;
      }
    }
    if (node.mesh) {
      if (!policy)
        throw new Error(`Walking asset: unclassified primitive ${node.name}`);
      if (policy === 'static') {
        const snapshot = new Node3D(node.name);
        snapshot.matrix = multiplyMatrices(shipBasis, node.worldMatrix());
        snapshot.mesh = node.mesh;
        snapshots.push(snapshot);
      }
    }
    for (const child of node.children) visit(child, policy);
  }
  visit(root, undefined);
  if (instance.nodes.some((node) => !visited.has(node)))
    throw new Error('Walking asset: authored nodes outside metadata root');
  if (!snapshots.length) throw new Error('Walking asset: no static geometry');
  const world = new CollisionWorld3D();
  try {
    snapshots.forEach((node, index) =>
      world.addMesh(`${index}:${node.name}`, node),
    );
    // Only authored starts are teleport destinations. Route points are inspection targets.
    for (const spawn of spawns) {
      const actor = new KinematicCharacter3D(world, spawn.feet);
      try {
        world.step(1 / 60);
        actor.step(1 / 60, {
          forward: 0,
          right: 0,
          yaw: spawn.yaw,
          sprint: false,
          jump: false,
        });
        if (!actor.telemetry.grounded)
          throw new Error(`Walking asset: unsupported start ${spawn.id}`);
      } finally {
        actor.dispose();
      }
    }
    const presentation = new Node3D('glTF to Rocket coordinates');
    presentation.matrix = shipBasis;
    presentation.add(instance.root);
    return {
      root: presentation,
      world,
      spawns: Object.freeze(spawns),
      route: Object.freeze(route),
      staticNodes,
      visualNodes,
      primitives: snapshots.length,
    };
  } catch (error) {
    world.dispose();
    throw error;
  }
}
