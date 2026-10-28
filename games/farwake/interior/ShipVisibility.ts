import { PortalVisibility3D, matrixPoint } from '../../../src/3d/index.js';
import type {
  Node3D,
  Vec3,
  VisibilityCell3D,
  PortalVisibilityResult3D,
  StaticMeshBounds3D,
} from '../../../src/3d/index.js';
import { shipToRocket } from './ShipAsset.js';
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Ship visibility: expected object');
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim())
    throw new Error('Ship visibility: expected ID');
  return value;
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Ship visibility: expected array');
  return value;
}
function point(value: unknown): Vec3 {
  const values = array(value);
  if (
    values.length !== 3 ||
    !values.every((v) => typeof v === 'number' && Number.isFinite(v))
  )
    throw new Error('Ship visibility: invalid metre coordinates');
  return shipToRocket({
    x: values[0] as number,
    y: values[1] as number,
    z: values[2] as number,
  });
}
/** Version-pinned topology. Prepare on the original glTF root BEFORE installWalkingShip
 * reflects it into Rocket coordinates or creates physics resources. */
export function shipVisibility(
  raw: unknown,
  assetHash: string,
  root: Node3D,
  authored: readonly Node3D[],
) {
  const data = object(raw);
  if (data.schema !== 'farwake.visibility/1' || data.assetSha256 !== assetHash)
    throw new Error('Ship visibility: schema or asset hash mismatch');
  const cells = array(data.cells).map((raw): VisibilityCell3D => {
    const c = object(raw);
    if (c.exterior === true) return { id: text(c.id), exterior: true };
    const a = point(c.min),
      b = point(c.max);
    return {
      id: text(c.id),
      min: { x: a.x, y: a.y, z: b.z },
      max: { x: b.x, y: b.y, z: a.z },
    };
  });
  const portals = array(data.portals).map((raw) => {
    const p = object(raw),
      ids = array(p.cells).map(text);
    if (ids.length !== 2)
      throw new Error('Ship visibility: portal needs two cells');
    return {
      id: text(p.id),
      cells: [ids[0]!, ids[1]!] as const,
      vertices: array(p.vertices).map(point),
    };
  });
  const graph = new PortalVisibility3D(cells, portals);
  const finiteCells = cells.filter((c) => c.exterior !== true);
  const overrides = new Map<string, readonly string[]>(),
    names = new Set(authored.map((n) => n.name)),
    ids = new Set(cells.map((c) => c.id));
  for (const [name, raw] of Object.entries(object(data.nodeCells ?? {}))) {
    const membership = array(raw).map(text);
    if (
      !names.has(name) ||
      membership.some((id) => !ids.has(id)) ||
      new Set(membership).size !== membership.length
    )
      throw new Error(`Ship visibility: invalid node ownership ${name}`);
    overrides.set(name, membership);
  }
  const partitions = new WeakMap<Node3D, string>(),
    memberships = new Map<string, readonly string[]>();
  root.traverse((node, matrix) => {
    if (!node.mesh) return;
    let membership: readonly string[] | undefined;
    for (let owner: Node3D | null = node; owner; owner = owner.parent) {
      membership = overrides.get(owner.name);
      if (membership !== undefined) break;
    }
    if (membership === undefined) {
      const min = { x: Infinity, y: Infinity, z: Infinity },
        max = { x: -Infinity, y: -Infinity, z: -Infinity };
      for (const vertex of node.mesh.geometry.vertices) {
        const v = shipToRocket(matrixPoint(matrix, vertex));
        for (const axis of ['x', 'y', 'z'] as const) {
          min[axis] = Math.min(min[axis], v[axis]);
          max[axis] = Math.max(max[axis], v[axis]);
        }
      }
      // Only automatically classify fully contained geometry. Crossing shell/boundary
      // geometry stays global unless its owner explicitly declares every viewing cell.
      const covered = finiteCells.some((c) =>
        (['x', 'y', 'z'] as const).every(
          (axis) =>
            min[axis] >= c.min[axis] - 1e-6 && max[axis] <= c.max[axis] + 1e-6,
        ),
      );
      membership = covered
        ? finiteCells
            .filter((c) =>
              (['x', 'y', 'z'] as const).every(
                (axis) =>
                  max[axis] >= c.min[axis] - 1e-6 &&
                  min[axis] <= c.max[axis] + 1e-6,
              ),
            )
            .map((c) => c.id)
        : [];
    }
    const key = JSON.stringify([...membership].sort());
    partitions.set(node, key);
    memberships.set(key, membership);
  });
  return {
    graph,
    partitionForNode(node: Node3D): string {
      const key = partitions.get(node);
      if (key === undefined)
        throw new Error('Ship visibility: unclassified render primitive');
      return key;
    },
    visibleBounds(
      partition: string,
      view: PortalVisibilityResult3D,
      bounds: StaticMeshBounds3D,
    ): boolean {
      const membership = memberships.get(partition);
      if (!membership)
        throw new Error('Ship visibility: unknown render partition');
      return (
        membership.length === 0 ||
        membership.some((id) => view.intersects(id, bounds.min, bounds.max))
      );
    },
    visible(partition: string, visibleCells: ReadonlySet<string>): boolean {
      const membership = memberships.get(partition);
      if (!membership)
        throw new Error('Ship visibility: unknown render partition');
      return (
        membership.length === 0 || membership.some((id) => visibleCells.has(id))
      );
    },
  };
}
