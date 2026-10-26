import type { Node3D } from '../../3d/Node3D.js';
import type { Vec3 } from '../../3d/PerspectiveCamera.js';
import { matrixPoint } from '../../3d/Matrix4.js';
import {
  add,
  sub,
  scale,
  cross,
  dot,
  length,
  vector,
  bounds,
  intersects,
  closest,
} from './geometry.js';
import type { Bounds, Triangle } from './geometry.js';
export interface Capsule3D {
  readonly radius: number;
  readonly height: number;
}
export interface SweepHit3D {
  readonly fraction: number;
  readonly separation: number;
  readonly normal: Readonly<Vec3>;
  readonly colliderId: string;
}
interface Branch extends Bounds {
  readonly triangles: readonly Triangle[];
  readonly children: readonly Branch[];
}
const zero = { x: 0, y: 0, z: 0 };
export function validateCapsule(capsule: Capsule3D): void {
  if (
    ![capsule.radius, capsule.height].every(Number.isFinite) ||
    capsule.radius <= 0 ||
    capsule.height < capsule.radius * 2
  )
    throw new Error('Capsule requires positive radius and height >= diameter');
}
function capsuleBounds(
  feet: Vec3,
  capsule: Capsule3D,
  delta: Vec3,
  margin: number,
): Bounds {
  return {
    min: {
      x: Math.min(feet.x, feet.x + delta.x) - capsule.radius - margin,
      y: Math.min(feet.y, feet.y + delta.y) - margin,
      z: Math.min(feet.z, feet.z + delta.z) - capsule.radius - margin,
    },
    max: {
      x: Math.max(feet.x, feet.x + delta.x) + capsule.radius + margin,
      y: Math.max(feet.y, feet.y + delta.y) + capsule.height + margin,
      z: Math.max(feet.z, feet.z + delta.z) + capsule.radius + margin,
    },
  };
}
function tree(triangles: readonly Triangle[]): Branch | null {
  if (!triangles.length) return null;
  // Fold bounds rather than spreading a potentially huge imported mesh onto the stack.
  const min = { x: Infinity, y: Infinity, z: Infinity },
    max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const t of triangles)
    for (const p of [t.a, t.b, t.c])
      for (const axis of ['x', 'y', 'z'] as const) {
        min[axis] = Math.min(min[axis], p[axis]);
        max[axis] = Math.max(max[axis], p[axis]);
      }
  if (triangles.length <= 8) return { min, max, triangles, children: [] };
  const axis = (['x', 'y', 'z'] as const).reduce((longest, key) =>
    max[key] - min[key] > max[longest] - min[longest] ? key : longest,
  );
  const sorted = [...triangles].sort(
    (a, b) =>
      a.a[axis] + a.b[axis] + a.c[axis] - b.a[axis] - b.b[axis] - b.c[axis],
  );
  const half = Math.floor(sorted.length / 2);
  return {
    min,
    max,
    triangles: [],
    children: [tree(sorted.slice(0, half))!, tree(sorted.slice(half))!],
  };
}
/** Explicit static collision snapshots, independent of rendering/visibility.
 * A local BVH narrows swept capsule candidates; no clock or graphics backend. */
export class StaticCollisionWorld3D {
  #colliders = new Map<string, readonly Triangle[]>();
  #root: Branch | null = null;
  #dirty = false;
  #disposed = false;
  #tested = 0;
  private live(): void {
    if (this.#disposed) throw new Error('Collision world disposed');
  }
  addMesh(id: string, root: Node3D): { dispose(): undefined } {
    this.live();
    if (!id.trim() || this.#colliders.has(id))
      throw new Error('Collider identity must be nonempty and unique');
    const triangles: Triangle[] = [];
    const visit = (node: Node3D) => {
      if (node.mesh) {
        const world = node.worldMatrix(),
          geometry = node.mesh.geometry;
        const points = geometry.vertices.map((p) =>
          vector(matrixPoint(world, p)),
        );
        for (const face of geometry.faces)
          for (let i = 1; i < face.indices.length - 1; i++) {
            const a = points[face.indices[0]!]!,
              b = points[face.indices[i]!]!,
              c = points[face.indices[i + 1]!]!;
            const normal = cross(sub(b, a), sub(c, a)),
              magnitude = length(normal);
            if (!Number.isFinite(magnitude) || magnitude < 1e-12)
              throw new Error(
                `Degenerate collision triangle in ${id}/${node.name}`,
              );
            triangles.push({
              a,
              b,
              c,
              normal: scale(normal, 1 / magnitude),
              colliderId: id,
            });
          }
      }
      for (const child of node.children) visit(child);
    };
    visit(root);
    if (!triangles.length) throw new Error('Collider mesh needs triangles');
    this.#colliders.set(id, triangles);
    this.#dirty = true;
    let disposed = false;
    return {
      dispose: (): undefined => {
        if (!disposed) {
          disposed = true;
          this.#colliders.delete(id);
          this.#dirty = true;
        }
      },
    };
  }
  private candidates(query: Bounds): Triangle[] {
    this.live();
    this.#tested = 0;
    if (this.#dirty) {
      this.#root = tree([...this.#colliders.values()].flat());
      this.#dirty = false;
    }
    const result: Triangle[] = [];
    const visit = (branch: Branch) => {
      if (!intersects(query, branch)) return;
      for (const triangle of branch.triangles)
        if (intersects(query, bounds([triangle.a, triangle.b, triangle.c])))
          result.push(triangle);
      branch.children.forEach(visit);
    };
    if (this.#root) visit(this.#root);
    return result;
  }
  overlaps(feet: Readonly<Vec3>, capsule: Capsule3D): boolean {
    vector(feet);
    validateCapsule(capsule);
    const bottom = add(feet, { x: 0, y: capsule.radius, z: 0 }),
      top = add(feet, { x: 0, y: capsule.height - capsule.radius, z: 0 });
    for (const triangle of this.candidates(
      capsuleBounds(feet, capsule, zero, 0),
    )) {
      this.#tested++;
      const pair = closest(bottom, top, triangle);
      if (length(sub(pair[0], pair[1])) < capsule.radius - 1e-6) return true;
    }
    return false;
  }
  sweep(
    feet: Readonly<Vec3>,
    capsule: Capsule3D,
    delta: Readonly<Vec3>,
    skin = 0.002,
  ): SweepHit3D | null {
    vector(feet);
    vector(delta);
    validateCapsule(capsule);
    if (!Number.isFinite(skin) || skin < 0 || skin >= capsule.radius)
      throw new Error('Invalid capsule skin');
    let nearest: SweepHit3D | null = null;
    for (const triangle of this.candidates(
      capsuleBounds(feet, capsule, delta, skin),
    )) {
      this.#tested++;
      let t = 0;
      for (let iteration = 0; iteration < 64; iteration++) {
        const position = add(feet, scale(delta, t));
        const pair = closest(
          add(position, { x: 0, y: capsule.radius, z: 0 }),
          add(position, { x: 0, y: capsule.height - capsule.radius, z: 0 }),
          triangle,
        );
        const difference = sub(pair[0], pair[1]),
          distance = length(difference);
        const normal =
          distance > 1e-12
            ? scale(difference, 1 / distance)
            : scale(triangle.normal, dot(triangle.normal, delta) > 0 ? -1 : 1);
        const closing = -dot(delta, normal);
        if (closing <= 1e-8 * length(delta)) break;
        const gap = distance - capsule.radius - skin;
        if (gap <= 1e-7 || iteration === 63) {
          if (!nearest || t < nearest.fraction)
            nearest = Object.freeze({
              fraction: t,
              separation: distance - capsule.radius,
              normal: vector(normal),
              colliderId: triangle.colliderId,
            });
          break;
        }
        t += gap / closing;
        if (t > (nearest?.fraction ?? 1)) break;
      }
    }
    return nearest;
  }
  get stats() {
    return Object.freeze({
      colliders: this.#colliders.size,
      triangles: [...this.#colliders.values()].reduce(
        (n, t) => n + t.length,
        0,
      ),
      testedTriangles: this.#tested,
      disposed: this.#disposed,
    });
  }
  dispose(): undefined {
    this.#disposed = true;
    this.#colliders.clear();
    this.#root = null;
    this.#dirty = false;
  }
}
