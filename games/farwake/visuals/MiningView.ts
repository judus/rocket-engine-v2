import { Mesh3D, MeshGeometry, Node3D } from '../../../src/3d/index.js';
import type { Matrix4, Vec3 } from '../../../src/3d/index.js';
import { tractorDefinition } from '../cargo/TractorDefinition.js';
import type { TractorReading } from '../cargo/ShipTractor.js';
import type { MiningReading } from '../mining/ShipMining.js';

export const miningBeamStyle = Object.freeze({
  core: '#c1eeff',
  glow: '#238cff',
  coreRadiusM: 0.025,
  glowRadiusM: 0.09,
  outerRadiusM: 0.18,
});
/** Retained cylinders run exactly from muzzle to contact/range. No bolt spacing,
 * flicker timer, view-owned extraction or screen-space beam simulation. */
export function miningView() {
  const root = new Node3D('mining effects');
  const beamGeometry = new MeshGeometry(
    [0, 1].flatMap((z) =>
      Array.from({ length: 8 }, (_, i) => ({
        x: Math.cos((i * Math.PI) / 4),
        y: Math.sin((i * Math.PI) / 4),
        z,
      })),
    ),
    Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      indices: [i, (i + 1) % 8, ((i + 1) % 8) + 8, i + 8],
      material: 0,
    })),
  );
  const nuggetGeometry = new MeshGeometry(
    [
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: -1 },
      { x: -1, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: -1, z: 0 },
    ],
    [
      [0, 4, 2],
      [0, 3, 4],
      [0, 5, 3],
      [0, 2, 5],
      [1, 2, 4],
      [1, 4, 3],
      [1, 3, 5],
      [1, 5, 2],
    ].map((indices, index) => ({ id: String(index), indices, material: 0 })),
  );
  const core = new Mesh3D(beamGeometry, [
    { color: miningBeamStyle.core, unlit: true },
  ]);
  const glow = new Mesh3D(beamGeometry, [
    { color: miningBeamStyle.glow, unlit: true, opacity: 0.28 },
  ]);
  const outer = new Mesh3D(beamGeometry, [
    { color: '#056cff', unlit: true, opacity: 0.065 },
  ]);
  const contact = new Mesh3D(nuggetGeometry, [
    { color: '#c6f4ff', unlit: true },
  ]);
  const contactGlow = new Mesh3D(nuggetGeometry, [
    { color: '#159bff', unlit: true, opacity: 0.16 },
  ]);
  const fragmentMesh = new Mesh3D(nuggetGeometry, [{ color: '#a59572' }]);
  const markerMesh = new Mesh3D(nuggetGeometry, [
    { color: '#68bdff', unlit: true, opacity: 0.18 },
  ]);
  const segments = 32;
  const coneVertices: Vec3[] = [
    { x: 0, y: 0, z: 0 },
    ...Array.from({ length: segments }, (_, i) => ({
      x: Math.cos((i * 2 * Math.PI) / segments),
      y: Math.sin((i * 2 * Math.PI) / segments),
      z: 1,
    })),
  ];
  const coneMesh = new Mesh3D(
    new MeshGeometry(
      coneVertices,
      Array.from({ length: segments }, (_, i) => ({
        id: String(i),
        indices: [0, i + 1, ((i + 1) % segments) + 1],
        material: 0,
      })),
    ),
    [{ color: '#70e4d1', unlit: true, opacity: 0.035 }],
  );
  const rimVertices = [0.997, 1.003].flatMap((radius) =>
    Array.from({ length: segments }, (_, i) => ({
      x: Math.cos((i * 2 * Math.PI) / segments) * radius,
      y: Math.sin((i * 2 * Math.PI) / segments) * radius,
      z: 1,
    })),
  );
  const rimMesh = new Mesh3D(
    new MeshGeometry(
      rimVertices,
      Array.from({ length: segments }, (_, i) => ({
        id: String(i),
        indices: [
          i,
          (i + 1) % segments,
          ((i + 1) % segments) + segments,
          i + segments,
        ],
        material: 0,
      })),
    ),
    [{ color: '#7df6df', unlit: true, opacity: 0.16 }],
  );
  const nodes = new Map<string, Node3D>();
  return {
    root,
    update(reading: MiningReading, collection: TractorReading | null) {
      const live = new Set<string>();
      const get = (id: string, mesh: Mesh3D) => {
        live.add(id);
        let node = nodes.get(id);
        if (!node) {
          node = new Node3D(id);
          node.mesh = mesh;
          node.castsShadow = node.receivesShadow = false;
          nodes.set(id, node);
          root.add(node);
        }
        return node;
      };
      const fragments = collection ? collection.objects : reading.fragments;
      const beams = reading.beams;
      for (const cone of collection?.cones ?? []) {
        const f = cone.forward,
          rl = Math.hypot(f.z, f.x);
        const r =
          rl > 1e-8
            ? { x: f.z / rl, y: 0, z: -f.x / rl }
            : { x: 1, y: 0, z: 0 };
        const u = {
          x: f.y * r.z - f.z * r.y,
          y: f.z * r.x - f.x * r.z,
          z: f.x * r.y - f.y * r.x,
        };
        const radius =
          tractorDefinition.rangeM * Math.tan(tractorDefinition.halfAngleRad);
        for (const [kind, mesh] of [
          ['volume', coneMesh],
          ['rim', rimMesh],
        ] as const) {
          const node = get(`tractor-cone-${cone.installationId}-${kind}`, mesh);
          node.matrix = [
            r.x * radius,
            r.y * radius,
            r.z * radius,
            0,
            u.x * radius,
            u.y * radius,
            u.z * radius,
            0,
            f.x * tractorDefinition.rangeM,
            f.y * tractorDefinition.rangeM,
            f.z * tractorDefinition.rangeM,
            0,
            cone.origin.x,
            cone.origin.y,
            cone.origin.z,
            1,
          ] as Matrix4;
          node.opacity = cone.intensity;
        }
      }
      for (const [index, beam] of beams.entries()) {
        const delta = {
          x: beam.to.x - beam.from.x,
          y: beam.to.y - beam.from.y,
          z: beam.to.z - beam.from.z,
        };
        const length = Math.hypot(delta.x, delta.y, delta.z);
        if (length < 1e-6) continue;
        const f = {
          x: delta.x / length,
          y: delta.y / length,
          z: delta.z / length,
        };
        const rl = Math.hypot(f.z, f.x);
        const r: Vec3 =
          rl > 1e-8
            ? { x: f.z / rl, y: 0, z: -f.x / rl }
            : { x: 1, y: 0, z: 0 };
        const u = {
          x: f.y * r.z - f.z * r.y,
          y: f.z * r.x - f.x * r.z,
          z: f.x * r.y - f.y * r.x,
        };
        const id = `${beam.installationId}-${index}`;
        for (const [kind, mesh, radius] of [
          ['core', core, miningBeamStyle.coreRadiusM],
          ['glow', glow, miningBeamStyle.glowRadiusM],
          ['outer', outer, miningBeamStyle.outerRadiusM],
        ] as const) {
          const node = get(`beam-${id}-${kind}`, mesh);
          node.matrix = [
            r.x * radius,
            r.y * radius,
            r.z * radius,
            0,
            u.x * radius,
            u.y * radius,
            u.z * radius,
            0,
            delta.x,
            delta.y,
            delta.z,
            0,
            beam.from.x,
            beam.from.y,
            beam.from.z,
            1,
          ] as Matrix4;
          node.opacity = beam.intensity;
        }
        if (beam.contact) {
          for (const [kind, mesh, radius] of [
            ['contact', contact, 0.65],
            ['contact-glow', contactGlow, 2.2],
          ] as const) {
            const node = get(`${id}-${kind}`, mesh);
            node.transform = {
              position: beam.to,
              rotation: { x: 0, y: 0, z: 0 },
              scale: { x: radius, y: radius, z: radius },
            };
            node.opacity = beam.intensity;
          }
        }
      }
      for (const fragment of fragments) {
        const node = get(fragment.id, fragmentMesh);
        node.transform = {
          position: fragment.position,
          rotation: { x: 0.3, y: 0.5, z: 0.7 },
          scale: { x: 0.65, y: 0.45, z: 0.6 },
        };
        const marker = get(`${fragment.id}-marker`, markerMesh);
        marker.transform = {
          position: fragment.position,
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1.25, y: 1.25, z: 1.25 },
        };
      }
      for (const [id, node] of nodes)
        if (!live.has(id)) {
          root.remove(node);
          nodes.delete(id);
        }
    },
  };
}
