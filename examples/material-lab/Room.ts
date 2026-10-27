import { Mesh3D, Node3D } from '../../src/3d/index.js';
import type {
  GlbInstance,
  Material3D,
  PointShadows3D,
} from '../../src/3d/index.js';
import { CollisionWorld3D } from '../../src/physics/3d/index.js';
import { metricGeometry } from './Materials.js';

export const roomGroups = {
  walls: 'Wall panels',
  floor: 'Floor',
  ceiling: 'Ceiling',
  trim: 'Metal trim & window frame',
  door: 'Door leaf',
  furniture: 'Table, seating frames & bed frame',
  upholstery: 'Sofa, chair & bedding',
  machine: 'Fabricator & fridge',
  'reactor-shell': 'Reactor bands & supports',
  'reactor-core': 'Reactor core',
  'reactor-cover': 'Reactor textured covering',
} as const;
export type RoomGroup = keyof typeof roomGroups;
export function isRoomGroup(value: string): value is RoomGroup {
  return Object.hasOwn(roomGroups, value);
}
export const roomViews = {
  entrance: {
    label: 'Entrance',
    feet: { x: 0, y: 0, z: -3.45 },
    yaw: 0.12,
    pitch: -0.05,
  },
  lounge: {
    label: 'Common room',
    feet: { x: 0.7, y: 0, z: 0.4 },
    yaw: -0.95,
    pitch: -0.12,
  },
  bed: {
    label: 'Bed & fabrics',
    feet: { x: 0.6, y: 0, z: -2.7 },
    yaw: 1.1,
    pitch: -0.24,
  },
  machine: {
    label: 'Fabricator',
    feet: { x: 1, y: 0, z: 1.1 },
    yaw: 0.7,
    pitch: -0.05,
  },
  reactor: {
    label: 'Reactor',
    feet: { x: -0.5, y: 0, z: -2.65 },
    yaw: -1.55,
    pitch: -0.09,
  },
} as const;
export function roomLighting(mood: boolean): PointShadows3D {
  return {
    lights: [
      [-2, -2],
      [2, -2],
      [-2, 2],
      [2, 2],
    ].map(([x, z]) => ({
      kind: 'spot' as const,
      position: { x: x!, y: 3.02, z: z! },
      direction: { x: 0, y: -1, z: 0 },
      color: mood ? ([1, 0.85, 0.64] as const) : ([1, 0.96, 0.89] as const),
      intensity: mood ? 15 : 27,
      minimumDistance: 0.15,
      range: 8,
      innerConeAngle: (Math.PI * 70) / 180,
      outerConeAngle: (Math.PI * 85) / 180,
    })),
    revision: mood ? 1 : 0,
    resolution: 512,
    near: 0.03,
    bias: 0.002,
    slopeBias: 0.004,
    filter: 'pcf',
  };
}
/** Asset boundary: explicit room groups and collision metadata, one RH -> LH reflection.
 * Collision snapshots never change when material bindings are replaced. */
export function installMaterialRoom(instance: GlbInstance) {
  const root = instance.root;
  root.matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
  const world = new CollisionWorld3D();
  const bindings: {
    node: Node3D;
    mesh: Mesh3D;
    group: RoomGroup | 'fixed' | 'glass';
  }[] = [];
  const counts = new Map<RoomGroup, number>();
  function visit(
    node: Node3D,
    inheritedGroup?: unknown,
    inheritedCollision?: unknown,
  ) {
    const group = node.extras.labGroup ?? inheritedGroup;
    const collision = node.extras.labCollision ?? inheritedCollision;
    if (node.mesh) {
      if (
        typeof group !== 'string' ||
        (!isRoomGroup(group) && group !== 'fixed' && group !== 'glass') ||
        typeof collision !== 'boolean'
      )
        throw Error(`Unclassified material room primitive ${node.name}`);
      if (!node.mesh.geometry.normals.length)
        throw Error(`Room primitive needs normals: ${node.name}`);
      node.castsShadow =
        group !== 'glass' && group !== 'fixed' && group !== 'reactor-cover';
      if (group === 'reactor-cover') {
        node.opacity = 0.45;
        node.renderOrder = 1;
      }
      if (group === 'ceiling')
        node.mesh = new Mesh3D(
          node.mesh.geometry,
          node.mesh.materials.map((m) => ({
            ...m,
            environmentIntensityScale: 0.25 / 0.08,
          })),
        );
      bindings.push({ node, mesh: node.mesh, group });
      if (isRoomGroup(group)) counts.set(group, (counts.get(group) ?? 0) + 1);
      if (collision) {
        const snapshot = new Node3D(node.name);
        snapshot.matrix = node.worldMatrix();
        snapshot.mesh = node.mesh;
        world.addMesh(`${bindings.length}:${node.name}`, snapshot);
      }
    }
    for (const child of node.children) visit(child, group, collision);
  }
  try {
    visit(root);
    for (const group of Object.keys(roomGroups))
      if (!counts.has(group as RoomGroup))
        throw Error(`Missing room group ${group}`);
  } catch (error) {
    world.dispose();
    throw error;
  }
  function apply(
    group: RoomGroup,
    material: Material3D | null,
    tile: number,
    rotation: number,
    normal: number,
  ): void {
    if (
      !isRoomGroup(group) ||
      !Number.isFinite(normal) ||
      normal < 0 ||
      normal > 2
    )
      throw Error('Invalid room material selection');
    const changes = bindings
      .filter((b) => b.group === group)
      .map((binding) => ({
        binding,
        mesh: material
          ? new Mesh3D(metricGeometry(binding.mesh.geometry, tile, rotation), [
              {
                ...material,
                normalScale: normal,
                ...(group === 'ceiling'
                  ? { environmentIntensityScale: 0.25 / 0.08 }
                  : {}),
              },
            ])
          : binding.mesh,
      }));
    for (const { binding, mesh } of changes) binding.node.mesh = mesh;
  }
  return {
    root,
    world,
    counts,
    apply,
    setCoverOpacity(value: number): void {
      if (!Number.isFinite(value) || value < 0 || value > 1)
        throw Error('Cover opacity must be between 0 and 1');
      for (const binding of bindings)
        if (binding.group === 'reactor-cover') binding.node.opacity = value;
    },
    groupFor(node: Node3D): RoomGroup | null {
      const binding = bindings.find((b) => b.node === node);
      return binding && isRoomGroup(binding.group) ? binding.group : null;
    },
  };
}
