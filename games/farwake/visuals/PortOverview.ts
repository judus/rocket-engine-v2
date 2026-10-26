import { Mesh3D, MeshGeometry, Node3D } from '../../../src/3d/index.js';
import type { GeometryFace, Vec3 } from '../../../src/3d/index.js';
import type { PortLayout } from './PortKit.js';
/** Single-draw distance proxy. Solid colour faces replace layered paint,
 * translucent domes, masts and clutter. No overlapping coplanar surfaces. */
export function portOverview(
  layout: PortLayout,
  placement: (tile: PortLayout['modules'][number]) => {
    x: number;
    z: number;
    yaw: number;
  },
  surfaceY: number,
  buildings: boolean,
) {
  const vertices: Vec3[] = [],
    faces: GeometryFace[] = [];
  const quad = (points: Vec3[], material: number) => {
    const start = vertices.length;
    vertices.push(...points);
    faces.push({
      id: String(faces.length),
      indices: [start, start + 1, start + 2, start + 3],
      material,
    });
  };
  for (const tile of layout.modules) {
    const p = placement(tile),
      w = tile.footprint[0]! / 2,
      d = tile.footprint[1]! / 2;
    const point = (x: number, y: number, z: number) => ({
      x: p.x + Math.cos(p.yaw) * x + Math.sin(p.yaw) * z,
      y: surfaceY + y,
      z: p.z - Math.sin(p.yaw) * x + Math.cos(p.yaw) * z,
    });
    const top = 2;
    const box = (
      x: number,
      z: number,
      hw: number,
      hd: number,
      height: number,
      material: number,
      bottom: number,
    ) => {
      quad(
        [
          point(x - hw, height, z - hd),
          point(x - hw, height, z + hd),
          point(x + hw, height, z + hd),
          point(x + hw, height, z - hd),
        ],
        material,
      );
      for (const [ax, az, bx, bz] of [
        [-hw, -hd, -hw, hd],
        [-hw, hd, hw, hd],
        [hw, hd, hw, -hd],
        [hw, -hd, -hw, -hd],
      ])
        quad(
          [
            point(x + ax!, bottom, z + az!),
            point(x + bx!, bottom, z + bz!),
            point(x + bx!, height, z + bz!),
            point(x + ax!, height, z + az!),
          ],
          material,
        );
    };
    // The top is partitioned into non-overlapping cells rather than decals.
    const pad = tile.root === 'PadS' || tile.root === 'PadM';
    if (pad) {
      const hx = (tile.root === 'PadM' ? 208 : 104) / 2,
        hz = (tile.root === 'PadM' ? 256 : 128) / 2;
      for (const [x0, x1, z0, z1, mat] of [
        [-w, -hx, -d, d, 0],
        [hx, w, -d, d, 0],
        [-hx, hx, -d, -hz, 0],
        [-hx, hx, hz, d, 0],
        [-hx, hx, -hz, hz, 1],
      ])
        quad(
          [
            point(x0!, top, z0!),
            point(x0!, top, z1!),
            point(x1!, top, z1!),
            point(x1!, top, z0!),
          ],
          mat!,
        );
      for (const [ax, az, bx, bz] of [
        [-w, -d, -w, d],
        [-w, d, w, d],
        [w, d, w, -d],
        [w, -d, -w, -d],
      ])
        quad(
          [
            point(ax!, -112, az!),
            point(bx!, -112, bz!),
            point(bx!, top, bz!),
            point(ax!, top, az!),
          ],
          0,
        );
    } else {
      box(0, 0, w, d, top, 0, -112);
      if (buildings)
        box(
          0,
          0,
          w * 0.55,
          d * 0.55,
          tile.root.startsWith('Dome') ? 28 : 35,
          2,
          top,
        );
    }
  }
  const root = new Node3D(
    buildings ? 'Port overview' : 'Port distant silhouette',
  );
  root.mesh = new Mesh3D(new MeshGeometry(vertices, faces), [
    { color: '#5e6264', roughnessFactor: 0.95, metallicFactor: 0 },
    {
      color: '#303c43',
      roughnessFactor: 0.95,
      metallicFactor: 0,
      emissiveFactor: [0.006, 0.012, 0.016],
    },
    { color: '#62666a', roughnessFactor: 0.95, metallicFactor: 0 },
  ]);
  root.castsShadow = false;
  root.receivesShadow = false;
  root.visible = false;
  return root;
}
