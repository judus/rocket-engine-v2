import { Mesh3D, MeshGeometry, Node3D } from '../../src/3d/index.js';
import type { Material3D } from '../../src/3d/index.js';
export interface LabMaterial {
  readonly id: string;
  readonly name: string;
  readonly license: string;
  readonly ready: boolean;
  readonly thumbnail?: string;
}
export function readCatalog(value: unknown): readonly LabMaterial[] {
  if (!Array.isArray(value) || !value.length || value.length > 500)
    throw Error('Invalid material catalog');
  const ids = new Set<string>();
  for (const entry of value as LabMaterial[]) {
    if (
      !entry ||
      !/^[a-f0-9-]{36}$/.test(entry.id) ||
      ids.has(entry.id) ||
      typeof entry.name !== 'string' ||
      !entry.name ||
      typeof entry.license !== 'string' ||
      typeof entry.ready !== 'boolean' ||
      (entry.thumbnail !== undefined && entry.thumbnail !== `${entry.id}.jpg`)
    )
      throw Error('Invalid or duplicate material entry');
    ids.add(entry.id);
  }
  return value as LabMaterial[];
}
/** Metric planar projection for imported solids without usable texture UVs.
 * Dominant face axis keeps planar panels square; imported split normals retain hard seams. */
export function metricGeometry(
  geometry: MeshGeometry,
  tileMetres: number,
  angle: number,
): MeshGeometry {
  if (
    !Number.isFinite(tileMetres) ||
    tileMetres < 0.1 ||
    tileMetres > 10 ||
    !Number.isFinite(angle)
  )
    throw Error('Invalid material mapping');
  const texCoords: [number, number][] = [],
    tangents: [number, number, number, number][] = [];
  geometry.vertices.forEach((p, i) => {
    const n = geometry.normals[i];
    if (!n) throw Error('Material preview requires vertex normals');
    let u: number,
      v: number,
      t: [number, number, number],
      b: [number, number, number];
    if (Math.abs(n.y) >= Math.max(Math.abs(n.x), Math.abs(n.z))) {
      u = p.x;
      v = -p.z;
      t = [1, 0, 0];
      b = [0, 0, -1];
    } else if (Math.abs(n.x) > Math.abs(n.z)) {
      u = p.z;
      v = -p.y;
      t = [0, 0, 1];
      b = [0, -1, 0];
    } else {
      u = p.x;
      v = -p.y;
      t = [1, 0, 0];
      b = [0, -1, 0];
    }
    const c = Math.cos(angle),
      s = Math.sin(angle);
    texCoords.push([
      (u * c - v * s) / tileMetres,
      (u * s + v * c) / tileMetres,
    ]);
    const tx = t[0] * c - b[0] * s,
      ty = t[1] * c - b[1] * s,
      tz = t[2] * c - b[2] * s;
    const dot = tx * n.x + ty * n.y + tz * n.z;
    const x = tx - dot * n.x,
      y = ty - dot * n.y,
      z = tz - dot * n.z;
    const len = Math.hypot(x, y, z);
    if (len < 1e-6) throw Error('Degenerate material preview tangent');
    const bx = t[0] * s + b[0] * c,
      by = t[1] * s + b[1] * c,
      bz = t[2] * s + b[2] * c;
    const hand =
      (n.y * z - n.z * y) * bx +
        (n.z * x - n.x * z) * by +
        (n.x * y - n.y * x) * bz <
      0
        ? -1
        : 1;
    tangents.push([x / len, y / len, z / len, hand]);
  });
  return new MeshGeometry(
    geometry.vertices,
    geometry.faces.map((face) => ({ ...face, material: 0 })),
    geometry.edges,
    { normals: geometry.normals, texCoords, tangents },
  );
}
export function reactorGroup(name: string): 'core' | 'controls' | 'shell' {
  if (name === 'Reactor_core') return 'core';
  if (name.startsWith('Reactor_control_')) return 'controls';
  return 'shell';
}
export function applyMaterial(
  node: Node3D,
  material: Material3D,
  tile: number,
  angle: number,
): void {
  if (!node.mesh) throw Error('Missing preview mesh');
  node.mesh = new Mesh3D(metricGeometry(node.mesh.geometry, tile, angle), [
    material,
  ]);
}
