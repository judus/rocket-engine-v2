import type { Vec3 } from './PerspectiveCamera.js';
import type { PerspectiveCamera } from './PerspectiveCamera.js';

export type VisibilityCell3D =
  | {
      readonly exterior?: false;
      readonly id: string;
      readonly min: Vec3;
      readonly max: Vec3;
    }
  | { readonly id: string; readonly exterior: true };
export interface VisibilityPortal3D {
  readonly id: string;
  readonly cells: readonly [string, string];
  /** Convex, planar polygon in world coordinates. Either winding is accepted. */
  readonly vertices: readonly Vec3[];
}
export interface PortalVisibilityResult3D {
  readonly cells: ReadonlySet<string>;
  readonly traversed: number;
  readonly conservative: boolean;
  /** Test world-space bounds against any visible aperture path into this cell. */
  intersects(cellId: string, min: Vec3, max: Vec3): boolean;
}
type Plane = readonly [number, number, number, number];
const epsilon = 1e-6;
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.x - b.x,
  y: a.y - b.y,
  z: a.z - b.z,
});
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const distance = (p: Vec3, plane: Plane) =>
  p.x * plane[0] + p.y * plane[1] + p.z * plane[2] + plane[3];
function plane(a: Vec3, b: Vec3, c: Vec3): Plane | null {
  const n = cross(sub(b, a), sub(c, a)),
    length = Math.hypot(n.x, n.y, n.z);
  return length < epsilon
    ? null
    : [n.x / length, n.y / length, n.z / length, -dot(n, a) / length];
}
function clip(vertices: readonly Vec3[], planes: readonly Plane[]): Vec3[] {
  let points = [...vertices];
  for (const p of planes) {
    if (!points.length) break;
    const output: Vec3[] = [];
    let previous = points[points.length - 1]!,
      dp = distance(previous, p);
    for (const point of points) {
      const d = distance(point, p);
      if (dp < -epsilon !== d < -epsilon) {
        const t = (dp + epsilon) / (dp - d);
        output.push({
          x: previous.x + (point.x - previous.x) * t,
          y: previous.y + (point.y - previous.y) * t,
          z: previous.z + (point.z - previous.z) * t,
        });
      }
      if (d >= -epsilon) output.push(point);
      previous = point;
      dp = d;
    }
    points = output;
  }
  return points;
}
function finite(point: Vec3): boolean {
  return [point.x, point.y, point.z].every(Number.isFinite);
}

/** Authored convex cells and openings. Camera visibility only: never hide shadow casters.
 * Multiple paths into a cell are traversed independently; cycles are cut per path.
 * Outside coverage or excessive path complexity conservatively returns every cell.
 */
export class PortalVisibility3D {
  readonly cells: readonly VisibilityCell3D[];
  readonly portals: readonly VisibilityPortal3D[];
  readonly #links = new Map<string, VisibilityPortal3D[]>();
  constructor(
    cells: readonly VisibilityCell3D[],
    portals: readonly VisibilityPortal3D[],
  ) {
    if (!cells.length) throw new Error('Visibility requires cells');
    this.cells = cells.map((cell) => {
      if (
        !cell.id ||
        this.#links.has(cell.id) ||
        (cell.exterior !== true &&
          (!finite(cell.min) ||
            !finite(cell.max) ||
            !(['x', 'y', 'z'] as const).every(
              (axis) => cell.min[axis] < cell.max[axis],
            )))
      )
        throw new Error('Invalid or duplicate visibility cell');
      this.#links.set(cell.id, []);
      if (cell.exterior === true)
        return Object.freeze({ id: cell.id, exterior: true as const });
      return Object.freeze({
        id: cell.id,
        min: Object.freeze({ ...cell.min }),
        max: Object.freeze({ ...cell.max }),
      });
    });
    const ids = new Set<string>();
    this.portals = portals.map((portal) => {
      if (
        !portal.id ||
        ids.has(portal.id) ||
        portal.cells.length !== 2 ||
        portal.cells[0] === portal.cells[1] ||
        !portal.cells.every((id) => this.#links.has(id)) ||
        portal.vertices.length < 3 ||
        !portal.vertices.every(finite)
      )
        throw new Error('Invalid or duplicate visibility portal');
      const normal = plane(
        portal.vertices[0]!,
        portal.vertices[1]!,
        portal.vertices[2]!,
      );
      if (
        !normal ||
        portal.vertices.some((p) => Math.abs(distance(p, normal)) > epsilon)
      )
        throw new Error('Portal must be planar and nondegenerate');
      const n = { x: normal[0], y: normal[1], z: normal[2] };
      for (let i = 0; i < portal.vertices.length; i++) {
        const a = portal.vertices[i]!,
          b = portal.vertices[(i + 1) % portal.vertices.length]!;
        if (
          portal.vertices.some(
            (v) => dot(cross(sub(b, a), sub(v, a)), n) < -epsilon,
          )
        )
          throw new Error('Portal must be convex and consistently wound');
      }
      ids.add(portal.id);
      const copy: VisibilityPortal3D = Object.freeze({
        id: portal.id,
        cells: Object.freeze([...portal.cells]) as readonly [string, string],
        vertices: Object.freeze(
          portal.vertices.map((v) => Object.freeze({ ...v })),
        ),
      });
      for (const id of copy.cells) this.#links.get(id)!.push(copy);
      return copy;
    });
    Object.freeze(this.cells);
    Object.freeze(this.portals);
  }
  visible(
    camera: PerspectiveCamera,
    width: number,
    height: number,
    isOpen: (portal: VisibilityPortal3D) => boolean = () => true,
  ): PortalVisibilityResult3D {
    const m = camera.clipMatrix(width, height);
    const eye: Vec3 = { x: camera.x, y: camera.y, z: camera.z };
    // Omit the near plane: a doorway between the eye and near plane still reveals its room.
    const planes: Plane[] = [
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [2, -1],
    ].map(([row, sign]) => {
      const r = row!,
        s = sign!;
      const p: Plane = [
        m[3]! + s * m[r]!,
        m[7]! + s * m[4 + r]!,
        m[11]! + s * m[8 + r]!,
        m[15]! + s * m[12 + r]!,
      ];
      const length = Math.hypot(p[0], p[1], p[2]);
      return p.map((v) => v / length) as unknown as Plane;
    });
    const starts = this.cells.filter(
      (cell) =>
        cell.exterior !== true &&
        (['x', 'y', 'z'] as const).every(
          (axis) =>
            eye[axis] >= cell.min[axis] - epsilon &&
            eye[axis] <= cell.max[axis] + epsilon,
        ),
    );
    const all = (traversed: number) => ({
      cells: new Set(this.cells.map((c) => c.id)),
      traversed,
      conservative: true,
      intersects: (cellId: string) => this.#links.has(cellId),
    });
    if (!starts.length) return all(0);
    const visible = new Set<string>();
    const volumes = new Map<string, Plane[][]>();
    const stack = starts.map((cell) => ({
      id: cell.id,
      planes,
      aperture: undefined as readonly Vec3[] | undefined,
      path: new Set([cell.id]),
    }));
    let traversed = 0;
    while (stack.length) {
      if (++traversed > 4096) return all(traversed);
      const current = stack.pop()!;
      const paths = volumes.get(current.id) ?? [];
      // A second route wholly inside an already explored angular volume cannot
      // reveal more geometry. Keep distinct routes, but do not re-expand envelopes.
      if (
        current.aperture &&
        paths.some((volume) =>
          current.aperture!.every((point) =>
            volume.every((p) => distance(point, p) >= -epsilon),
          ),
        )
      )
        continue;
      visible.add(current.id);
      paths.push(current.planes);
      volumes.set(current.id, paths);
      for (const portal of this.#links.get(current.id)!) {
        const next =
          portal.cells[0] === current.id ? portal.cells[1] : portal.cells[0];
        if (current.path.has(next) || !isOpen(portal)) continue;
        const polygon = clip(portal.vertices, current.planes);
        if (polygon.length < 3) continue;
        const center = polygon.reduce(
          (sum, p) => ({
            x: sum.x + p.x / polygon.length,
            y: sum.y + p.y / polygon.length,
            z: sum.z + p.z / polygon.length,
          }),
          { x: 0, y: 0, z: 0 },
        );
        const narrowed = [...current.planes];
        const openingPlane = plane(
          portal.vertices[0]!,
          portal.vertices[1]!,
          portal.vertices[2]!,
        )!;
        for (
          let i = 0;
          Math.abs(distance(eye, openingPlane)) > epsilon && i < polygon.length;
          i++
        ) {
          const edge = plane(
            eye,
            polygon[i]!,
            polygon[(i + 1) % polygon.length]!,
          );
          if (edge)
            narrowed.push(
              distance(center, edge) < 0
                ? (edge.map((v) => -v) as unknown as Plane)
                : edge,
            );
        }
        stack.push({
          id: next,
          planes: narrowed,
          aperture:
            Math.abs(distance(eye, openingPlane)) > epsilon
              ? polygon
              : undefined,
          path: new Set([...current.path, next]),
        });
      }
    }
    return {
      cells: visible,
      traversed,
      conservative: false,
      intersects(cellId: string, min: Vec3, max: Vec3): boolean {
        return (
          volumes
            .get(cellId)
            ?.some((planes) =>
              planes.every(
                ([x, y, z, d]) =>
                  x * (x >= 0 ? max.x : min.x) +
                    y * (y >= 0 ? max.y : min.y) +
                    z * (z >= 0 ? max.z : min.z) +
                    d >=
                  -epsilon,
              ),
            ) ?? false
        );
      },
    };
  }
}
