import {
  carryPoint,
  interpolatePose,
  rotationEnvelope,
  envelopeOverlapsTriangle,
  envelopeOverlapsCapsule,
  validateYaw,
} from './rotationGeometry.js';
import type { PlatformPose3D } from './rotationGeometry.js';
import { KinematicPlatform3D } from './KinematicPlatform3D.js';
import {
  platformTriangles,
  platformBounds,
  sweepPlatform,
  platformOverlaps,
  platformOverlapsCapsule,
} from './platformGeometry.js';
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
/** @internal Registration used by the character controller; no public pose writer. */
export interface CharacterParticipant3D {
  readonly feet: Readonly<Vec3>;
  readonly capsule: Capsule3D;
  readonly skin: number;
  readonly committedTick: number;
  supportCollider(): string | null;
  beginStep(): void;
  carry(
    delta: Readonly<Vec3>,
    yaw: number,
    motion: {
      readonly from: PlatformPose3D;
      readonly to: PlatformPose3D;
    } | null,
  ): void;
}
interface PlatformState {
  readonly id: string;
  readonly size: Readonly<Vec3>;
  readonly half: Readonly<Vec3>;
  position: Readonly<Vec3>;
  previous: Readonly<Vec3>;
  target: Readonly<Vec3>;
  triangles: readonly Triangle[];
  blockedBy: string | null;
  yaw: number;
  previousYaw: number;
  targetYaw: number;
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
/** Static snapshots and upright kinematic boxes, independent of rendering/visibility.
 * A local BVH narrows swept capsule candidates; no clock or graphics backend. */
export class CollisionWorld3D {
  #colliders = new Map<string, readonly Triangle[]>();
  #root: Branch | null = null;
  #triangleBounds = new WeakMap<Triangle, Bounds>();
  #dirty = false;
  #disposed = false;
  #tested = 0;
  #platforms = new Map<string, PlatformState>();
  #characters = new Set<CharacterParticipant3D>();
  #tick = 0;
  #dt = 0;
  #staticBuilds = 0;
  private live(): void {
    if (this.#disposed) throw new Error('Collision world disposed');
  }
  addMesh(id: string, root: Node3D): { dispose(): undefined } {
    this.live();
    if (!id.trim() || this.#colliders.has(id) || this.#platforms.has(id))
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
  // Static snapshots and each new platform pose own immutable triangles.
  // Weak keys release cached bounds with the collider/old platform pose.
  private triangleBounds(triangle: Triangle): Bounds {
    let result = this.#triangleBounds.get(triangle);
    if (!result) {
      result = bounds([triangle.a, triangle.b, triangle.c]);
      this.#triangleBounds.set(triangle, result);
    }
    return result;
  }
  private *candidates(
    query: Bounds,
    excludeColliderId?: string,
  ): Generator<Triangle> {
    this.live();
    this.#tested = 0;
    if (this.#dirty) {
      this.#root = tree([...this.#colliders.values()].flat());
      this.#dirty = false;
      this.#staticBuilds++;
    }
    const triangleBounds = (triangle: Triangle) =>
      this.triangleBounds(triangle);
    function* visit(branch: Branch): Generator<Triangle> {
      if (!intersects(query, branch)) return;
      for (const triangle of branch.triangles)
        if (
          triangle.colliderId !== excludeColliderId &&
          intersects(query, triangleBounds(triangle))
        )
          yield triangle;
      for (const child of branch.children) yield* visit(child);
    }
    if (this.#root) yield* visit(this.#root);
    for (const platform of this.#platforms.values())
      if (
        platform.id !== excludeColliderId &&
        intersects(
          query,
          platformBounds(platform.position, platform.half, platform.yaw),
        )
      )
        yield* platform.triangles;
  }
  overlaps(feet: Readonly<Vec3>, capsule: Capsule3D): boolean {
    vector(feet);
    validateCapsule(capsule);
    this.live();
    for (const platform of this.#platforms.values())
      if (
        platformOverlapsCapsule(
          platform.position,
          platform.half,
          feet,
          capsule,
          platform.yaw,
        )
      )
        return true;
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
    excludeColliderId?: string,
  ): SweepHit3D | null {
    vector(feet);
    vector(delta);
    validateCapsule(capsule);
    if (!Number.isFinite(skin) || skin < 0 || skin >= capsule.radius)
      throw new Error('Invalid capsule skin');
    return this.castCapsule(
      feet,
      capsule,
      delta,
      skin,
      this.candidates(
        capsuleBounds(feet, capsule, delta, skin),
        excludeColliderId,
      ),
    );
  }
  private castCapsule(
    feet: Vec3,
    capsule: Capsule3D,
    delta: Vec3,
    skin: number,
    triangles: Iterable<Triangle>,
  ): SweepHit3D | null {
    let nearest: SweepHit3D | null = null;
    const swept = capsuleBounds(feet, capsule, delta, skin);
    for (const triangle of triangles) {
      // No candidate can beat an immediate blocking contact. Lazy BVH
      // traversal stops here too, including for dense imported collision meshes.
      if (nearest?.fraction === 0) break;
      this.#tested++;
      const box = this.triangleBounds(triangle);
      // Tangency over the entire swept volume cannot block travel. In particular,
      // lower box edges must not create near-contact normals that wedge a capsule
      // between a ceiling and floor. Entering either surface still overlaps here.
      if (
        ['x', 'y', 'z'].some((axis) => {
          const key = axis as keyof Vec3;
          return (
            swept.max[key] <= box.min[key] + 1e-10 ||
            swept.min[key] >= box.max[key] - 1e-10
          );
        })
      )
        continue;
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
  get frame(): Readonly<{ tick: number; dt: number }> {
    this.live();
    return Object.freeze({ tick: this.#tick, dt: this.#dt });
  }
  /** @internal A controller registers for contact-based carry and fixed-phase validation. */
  registerCharacter(character: CharacterParticipant3D): () => undefined {
    this.live();
    if (this.#characters.has(character))
      throw new Error('Character already registered');
    this.#characters.add(character);
    return () => {
      this.#characters.delete(character);
    };
  }
  addPlatform(
    id: string,
    size: Readonly<Vec3>,
    position: Readonly<Vec3>,
    yaw = 0,
  ): KinematicPlatform3D {
    this.live();
    vector(size);
    vector(position);
    validateYaw(yaw);
    if (!id.trim() || this.#colliders.has(id) || this.#platforms.has(id))
      throw new Error('Collider identity must be nonempty and unique');
    if ([size.x, size.y, size.z].some((n) => n <= 0))
      throw new Error('Platform size must be positive');
    const half = vector(scale(size, 0.5));
    vector(add(position, half));
    vector(sub(position, half));
    if (
      [...this.candidates(platformBounds(position, half, yaw))].some((t) =>
        platformOverlaps(position, half, t, yaw),
      )
    )
      throw new Error('Platform spawn overlaps collision geometry');
    const state: PlatformState = {
      id,
      size: vector(size),
      half,
      position: vector(position),
      previous: vector(position),
      target: vector(position),
      triangles: platformTriangles(id, position, half, yaw),
      blockedBy: null,
      yaw,
      previousYaw: yaw,
      targetYaw: yaw,
    };
    for (const character of this.#characters)
      if (
        platformOverlapsCapsule(
          position,
          half,
          character.feet,
          character.capsule,
          yaw,
        )
      )
        throw new Error('Platform spawn overlaps a character');
    this.#platforms.set(id, state);
    return new KinematicPlatform3D(
      () =>
        Object.freeze({
          id,
          yaw: state.yaw,
          previousYaw: state.previousYaw,
          requestedYaw: state.targetYaw,
          yawDelta: state.yaw - state.previousYaw,
          size: state.size,
          position: state.position,
          previousPosition: state.previous,
          requestedPosition: state.target,
          delta: vector(sub(state.position, state.previous)),
          blockedBy: state.blockedBy,
        }),
      (target, targetYaw) => {
        validateYaw(targetYaw);
        if (Math.abs(targetYaw - state.yaw) > Math.PI * 2)
          throw new Error(
            'Platform yaw request exceeds one revolution per fixed step',
          );
        this.live();
        vector(sub(target, state.position));
        vector(add(target, half));
        vector(sub(target, half));
        state.target = target;
        state.targetYaw = targetYaw;
      },
      () => {
        this.#platforms.delete(id);
      },
      () => this.#disposed,
    );
  }
  /** Host phase: queue targets, step world once, then step every character once. */
  step(dt: number): void {
    this.live();
    if (!Number.isFinite(dt) || dt <= 0 || dt > 1 / 30)
      throw new Error('Invalid fixed collision-world step');
    for (const character of this.#characters)
      if (character.committedTick !== this.#tick)
        throw new Error('Characters must finish the previous world step');
    for (const platform of this.#platforms.values())
      vector(sub(platform.target, platform.position));
    this.#tick++;
    this.#dt = dt;
    for (const character of this.#characters) character.beginStep();
    for (const platform of this.#platforms.values()) {
      platform.previous = platform.position;
      platform.previousYaw = platform.yaw;
      platform.blockedBy = null;
      if (platform.targetYaw === platform.yaw) this.translatePlatform(platform);
      else this.rotatePlatform(platform);
    }
  }
  private translatePlatform(platform: PlatformState): void {
    const delta = sub(platform.target, platform.position);
    if (length(delta) < 1e-12) return;
    let fraction = 1;
    const end = add(platform.position, delta);
    const a = platformBounds(platform.position, platform.half, platform.yaw),
      b = platformBounds(end, platform.half, platform.yaw);
    const swept = bounds([a.min, a.max, b.min, b.max]);
    for (const triangle of this.candidates(swept, platform.id)) {
      const hit = sweepPlatform(
        platform.position,
        platform.half,
        delta,
        triangle,
        platform.yaw,
      );
      if (hit !== null && hit < fraction) {
        fraction = hit;
        platform.blockedBy = triangle.colliderId;
      }
    }
    const passengers: {
      character: CharacterParticipant3D;
      contact: number;
    }[] = [];
    for (const character of this.#characters) {
      const rider = character.supportCollider() === platform.id;
      const hit = rider
        ? null
        : this.castCapsule(
            character.feet,
            character.capsule,
            scale(delta, -1),
            character.skin,
            platform.triangles,
          );
      if (!rider && !hit) continue;
      const contact = rider ? 0 : hit!.fraction;
      passengers.push({ character, contact });
      const push = scale(delta, 1 - contact);
      const blocked = this.sweep(
        character.feet,
        character.capsule,
        push,
        character.skin,
        platform.id,
      );
      const allowed = blocked ? contact + (1 - contact) * blocked.fraction : 1;
      if (allowed < fraction) {
        fraction = allowed;
        platform.blockedBy = blocked!.colliderId;
      }
    }
    const committed = vector(scale(delta, Math.max(0, fraction)));
    platform.position = vector(add(platform.position, committed));
    platform.triangles = platformTriangles(
      platform.id,
      platform.position,
      platform.half,
      platform.yaw,
    );
    for (const { character, contact } of passengers)
      if (fraction > contact)
        character.carry(vector(scale(delta, fraction - contact)), 0, null);
  }
  private rotatePlatform(platform: PlatformState): void {
    const from = { position: platform.position, yaw: platform.yaw },
      target = { position: platform.target, yaw: platform.targetYaw };
    const riders = new Set(
      [...this.#characters].filter(
        (character) => character.supportCollider() === platform.id,
      ),
    );
    const pose = (t: number) => interpolatePose(from, target, t);
    const collision = (a: number, b: number): string | null => {
      const start = pose(a),
        end = pose(b);
      const envelope = rotationEnvelope(start, end, platform.half);
      for (const triangle of this.candidates(envelope, platform.id))
        if (envelopeOverlapsTriangle(envelope, triangle))
          return triangle.colliderId;
      for (const character of this.#characters) {
        if (!riders.has(character)) {
          if (
            envelopeOverlapsCapsule(
              envelope,
              character.feet,
              character.capsule.radius,
              character.capsule.height,
              character.skin,
            )
          )
            return 'character';
          continue;
        }
        const first = carryPoint(character.feet, from, start),
          last = carryPoint(character.feet, from, end);
        const radius = Math.hypot(
          character.feet.x - from.position.x,
          character.feet.z - from.position.z,
        );
        const padding = (radius * (end.yaw - start.yaw) ** 2) / 8;
        const hit = this.sweep(
          { x: first.x, y: first.y - padding, z: first.z },
          {
            radius: character.capsule.radius + padding,
            height: character.capsule.height + 2 * padding,
          },
          sub(last, first),
          character.skin,
          platform.id,
        );
        if (hit) return hit.colliderId;
      }
      return null;
    };
    // Accepted intervals are enclosed by the swept footprint/curvature bound.
    // Refine possible contacts; retain the last safe pose at the query limit.
    const search = (
      a: number,
      b: number,
      depth: number,
    ): { fraction: number; blockedBy: string | null } => {
      const obstacle = collision(a, b);
      if (!obstacle) return { fraction: b, blockedBy: null };
      if (depth === 20) return { fraction: a, blockedBy: obstacle };
      const middle = (a + b) / 2,
        left = search(a, middle, depth + 1);
      return left.fraction < middle ? left : search(middle, b, depth + 1);
    };
    const segments = Math.ceil(
      Math.abs(target.yaw - from.yaw) / (Math.PI / 36),
    );
    let fraction = 0;
    for (let i = 0; i < segments; i++) {
      const result = search(i / segments, (i + 1) / segments, 0);
      fraction = result.fraction;
      if (result.blockedBy) {
        platform.blockedBy = result.blockedBy;
        break;
      }
    }
    const committed = pose(fraction);
    platform.position = vector(committed.position);
    platform.yaw = committed.yaw;
    platform.triangles = platformTriangles(
      platform.id,
      platform.position,
      platform.half,
      platform.yaw,
    );
    for (const character of riders) {
      const delta = vector(
        sub(carryPoint(character.feet, from, committed), character.feet),
      );
      character.carry(delta, committed.yaw - from.yaw, { from, to: committed });
    }
  }
  get stats() {
    return Object.freeze({
      colliders: this.#colliders.size + this.#platforms.size,
      platforms: this.#platforms.size,
      staticBuilds: this.#staticBuilds,
      tick: this.#tick,
      triangles: [...this.#colliders.values()].reduce(
        (n, t) => n + t.length,
        this.#platforms.size * 12,
      ),
      testedTriangles: this.#tested,
      disposed: this.#disposed,
    });
  }
  dispose(): undefined {
    this.#disposed = true;
    this.#colliders.clear();
    this.#platforms.clear();
    this.#characters.clear();
    this.#root = null;
    this.#dirty = false;
  }
}
