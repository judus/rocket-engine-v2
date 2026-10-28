import { Node3D } from './Node3D.js';
import { staticMeshBatches } from './StaticMeshBatch.js';
import type { Matrix4 } from './Matrix4.js';
import { matrixPoint } from './Matrix4.js';
import type { Vec3 } from './PerspectiveCamera.js';
import type { Light3D } from './Lighting3D.js';
import type { StaticMeshPart } from './StaticMeshBatch.js';

export interface StaticMeshBounds3D {
  readonly min: Vec3;
  readonly max: Vec3;
}
function worldBounds(
  vertices: readonly Vec3[],
  matrix: Matrix4,
): StaticMeshBounds3D {
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const vertex of vertices) {
    const world = matrixPoint(matrix, vertex);
    for (const axis of ['x', 'y', 'z'] as const) {
      min[axis] = Math.min(min[axis], world[axis]);
      max[axis] = Math.max(max[axis], world[axis]);
    }
  }
  return Object.freeze({ min: Object.freeze(min), max: Object.freeze(max) });
}
/** Render-only snapshot of a caller-declared static subtree; source nodes stay intact.
 * Preserve exact per-node lighting and shadow policy; spatial groups keep culling local.
 * Rebuild after geometry, material, transform, visibility or lamp-assignment changes.
 * Dynamic geometry belongs outside this subtree. Referenced texture images stay live.
 */
export function staticSceneBatches(
  source: Node3D,
  options: {
    readonly cellSize: number;
    /** Prevent merging across caller-owned visibility/ownership boundaries. */
    readonly partitionForNode?: (node: Node3D) => string;
    readonly lightsForNode: (node: Node3D) => readonly Light3D[];
  },
) {
  if (!Number.isFinite(options.cellSize) || options.cellSize <= 0)
    throw new Error('Static scene cell size must be finite and positive');
  const root = new Node3D('Static scene batches');
  const assignments = new WeakMap<Node3D, readonly Light3D[]>();
  const partitions = new WeakMap<Node3D, string>();
  const lightIds = new Map<Light3D, number>();
  const groups = new Map<
    string,
    {
      partition: string;
      parts: StaticMeshPart[];
      lights: readonly Light3D[];
      casts: boolean;
      receives: boolean;
    }
  >();
  let sourceMeshes = 0;
  source.traverse((node, matrix) => {
    if (!node.mesh || !node.mesh.geometry.faces.length) return;
    sourceMeshes++;
    const lights = options.lightsForNode(node);
    const partition = options.partitionForNode?.(node) ?? '';
    const transparent =
      node.worldOpacity() !== 1 ||
      node.renderOrder !== 0 ||
      node.mesh.materials.some(
        (m) =>
          (m.opacity ?? 1) !== 1 ||
          m.textureAlpha ||
          m.screenDoor ||
          m.detailSurface ||
          m.unlit,
      );
    if (transparent) {
      const copy = new Node3D(node.name);
      copy.matrix = matrix;
      copy.mesh = node.mesh;
      copy.opacity = node.worldOpacity();
      copy.renderOrder = node.renderOrder;
      copy.castsShadow = node.castsShadow;
      copy.receivesShadow = node.receivesShadow;
      root.add(copy);
      assignments.set(copy, lights);
      partitions.set(copy, partition);
      return;
    }
    const ids = lights
      .map((light) => {
        if (!lightIds.has(light)) lightIds.set(light, lightIds.size);
        return lightIds.get(light)!;
      })
      .sort((a, b) => a - b);
    const { min, max } = worldBounds(node.mesh.geometry.vertices, matrix);
    const key = JSON.stringify([
      partition,
      Math.floor((min.x + max.x) / (2 * options.cellSize)),
      Math.floor((min.y + max.y) / (2 * options.cellSize)),
      Math.floor((min.z + max.z) / (2 * options.cellSize)),
      node.castsShadow,
      node.receivesShadow,
      ids,
    ]);
    let group = groups.get(key);
    if (!group) {
      group = {
        partition,
        parts: [],
        lights,
        casts: node.castsShadow,
        receives: node.receivesShadow,
      };
      groups.set(key, group);
    }
    group.parts.push({ mesh: node.mesh, matrix });
  });
  for (const group of groups.values()) {
    for (const mesh of staticMeshBatches(group.parts)) {
      const node = new Node3D('Static batch');
      node.mesh = mesh;
      node.castsShadow = group.casts;
      node.receivesShadow = group.receives;
      assignments.set(node, group.lights);
      partitions.set(node, group.partition);
      root.add(node);
    }
  }
  const bounds = new WeakMap<Node3D, StaticMeshBounds3D>();
  root.traverse((node, matrix) => {
    if (!node.mesh) return;
    bounds.set(node, worldBounds(node.mesh.geometry.vertices, matrix));
  });
  return {
    root,
    sourceMeshes,
    renderMeshes: root.children.length,
    boundsForNode(node: Node3D): StaticMeshBounds3D {
      const value = bounds.get(node);
      if (!value) throw new Error('Unowned static render node');
      return value;
    },
    partitionForNode(node: Node3D): string {
      const value = partitions.get(node);
      if (value === undefined) throw new Error('Unowned static render node');
      return value;
    },
    lightsForNode(node: Node3D): readonly Light3D[] {
      const lights = assignments.get(node);
      if (!lights) throw new Error('Unowned static render node');
      return lights;
    },
  };
}
