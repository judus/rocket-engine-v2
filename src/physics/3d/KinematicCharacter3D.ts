import { carryPoint, interpolatePose } from './rotationGeometry.js';
import type { PlatformPose3D } from './rotationGeometry.js';
import type { Vec3 } from '../../3d/PerspectiveCamera.js';
import { add, sub, scale, dot, length, vector } from './geometry.js';
import { CollisionWorld3D, validateCapsule } from './CollisionWorld3D.js';
import type { Capsule3D } from './CollisionWorld3D.js';
export interface CharacterProfile3D extends Capsule3D {
  readonly speed: number;
  readonly sprintSpeed: number;
  readonly gravity: number;
  readonly jumpSpeed: number;
  readonly stepHeight: number;
  readonly groundSnap: number;
  readonly maxSlopeRadians: number;
  readonly skin: number;
}
export const defaultCharacterProfile3D: Readonly<CharacterProfile3D> =
  Object.freeze({
    radius: 0.3,
    height: 1.8,
    speed: 3,
    sprintSpeed: 6,
    gravity: 9.81,
    jumpSpeed: 4.5,
    stepHeight: 0.28,
    groundSnap: 0.32,
    maxSlopeRadians: Math.PI / 4,
    skin: 0.002,
  });
export interface CharacterInput3D {
  readonly forward: number;
  readonly right: number;
  /** Independent host look; accumulated carrier yaw is added by the character. */
  readonly yaw: number;
  readonly sprint: boolean;
  readonly jump: boolean;
}
export interface CharacterReading3D {
  readonly feet: Readonly<Vec3>;
  readonly verticalSpeed: number;
  readonly grounded: boolean;
  readonly groundColliderId: string | null;
  readonly stepped: boolean;
  readonly carried: Readonly<Vec3>;
  readonly carriedYaw: number;
  readonly carrierYaw: number;
  readonly yaw: number;
}
/** Upright local-space capsule. This is the sole movement authority; views sample
 * committed/interpolated feet. A host calls step once per Rocket fixed interval. */
export class KinematicCharacter3D {
  readonly profile: Readonly<CharacterProfile3D>;
  #feet: Vec3;
  #previous: Vec3;
  #vertical = 0;
  #grounded = false;
  #ground: string | null = null;
  #stepped = false;
  #disposed = false;
  #committedTick: number;
  #carrierYaw = 0;
  #previousCarrierYaw = 0;
  #carriedYaw = 0;
  #lookYaw = 0;
  #carrySegments: {
    readonly delta: Vec3;
    readonly motion: {
      readonly from: PlatformPose3D;
      readonly to: PlatformPose3D;
    } | null;
  }[] = [];
  #release: () => undefined;
  #carried: Readonly<Vec3> = Object.freeze({ x: 0, y: 0, z: 0 });
  constructor(
    private readonly world: CollisionWorld3D,
    feet: Readonly<Vec3>,
    profile: Readonly<CharacterProfile3D> = defaultCharacterProfile3D,
  ) {
    validateCapsule(profile);
    if (
      ![
        profile.speed,
        profile.sprintSpeed,
        profile.gravity,
        profile.jumpSpeed,
        profile.stepHeight,
        profile.groundSnap,
        profile.maxSlopeRadians,
        profile.skin,
      ].every(Number.isFinite) ||
      profile.speed <= 0 ||
      profile.sprintSpeed < profile.speed ||
      profile.gravity <= 0 ||
      profile.jumpSpeed < 0 ||
      profile.stepHeight < 0 ||
      profile.groundSnap < 0 ||
      profile.maxSlopeRadians <= 0 ||
      profile.maxSlopeRadians >= Math.PI / 2 ||
      profile.skin <= 0 ||
      profile.skin >= profile.radius
    )
      throw new Error('Invalid character profile');
    this.profile = Object.freeze({ ...profile });
    this.#feet = this.#previous = vector(feet);
    this.teleport(feet);
    this.#committedTick = world.frame.tick;
    const owner = this;
    this.#release = world.registerCharacter({
      get feet() {
        return owner.#feet;
      },
      get capsule() {
        return owner.profile;
      },
      get skin() {
        return owner.profile.skin;
      },
      get committedTick() {
        return owner.#committedTick;
      },
      supportCollider() {
        if (owner.#vertical > 0) return null;
        const hit = world.sweep(
          owner.#feet,
          owner.profile,
          { x: 0, y: -0.02, z: 0 },
          owner.profile.skin,
        );
        return hit &&
          (owner.walkable(hit.normal) || (owner.#stepped && hit.normal.y > 0))
          ? hit.colliderId
          : null;
      },
      beginStep() {
        owner.#previous = owner.#feet;
        owner.#previousCarrierYaw = owner.#carrierYaw;
        owner.#carriedYaw = 0;
        owner.#carrySegments = [];
        owner.#carried = vector({ x: 0, y: 0, z: 0 });
      },
      carry(delta, yaw, motion) {
        owner.#carrierYaw += yaw;
        owner.#carriedYaw += yaw;
        owner.#carrySegments.push({ delta, motion });
        owner.#feet = vector(add(owner.#feet, delta));
        owner.#carried = vector(add(owner.#carried, delta));
      },
    });
  }
  private live(): void {
    if (this.#disposed) throw new Error('Character disposed');
  }
  teleport(feet: Readonly<Vec3>): void {
    this.live();
    let position = vector(feet);
    if (this.world.overlaps(position, this.profile))
      throw new Error('Character spawn overlaps collision geometry');
    const support = this.world.sweep(
      position,
      this.profile,
      { x: 0, y: -0.02, z: 0 },
      this.profile.skin,
    );
    if (
      support &&
      this.walkable(support.normal) &&
      support.separation < this.profile.skin
    ) {
      position = vector(
        add(position, {
          x: 0,
          y: (this.profile.skin - support.separation) / support.normal.y,
          z: 0,
        }),
      );
      if (this.world.overlaps(position, this.profile))
        throw new Error('Character spawn lacks floor/ceiling clearance');
    }
    this.#feet = this.#previous = position;
    this.#vertical = 0;
    this.#grounded = false;
    this.#ground = null;
    this.#stepped = false;
    this.#previousCarrierYaw = this.#carrierYaw;
    this.#carriedYaw = 0;
    this.#carrySegments = [];
    this.#carried = vector({ x: 0, y: 0, z: 0 });
  }
  private walkable(normal: Vec3): boolean {
    return normal.y >= Math.cos(this.profile.maxSlopeRadians);
  }
  private slide(start: Vec3, desired: Vec3, horizontal: boolean): Vec3 {
    let position = start,
      remaining = desired;
    for (let i = 0; i < 6 && length(remaining) > 1e-8; i++) {
      const hit = this.world.sweep(
        position,
        this.profile,
        remaining,
        this.profile.skin,
      );
      if (!hit) return add(position, remaining);
      position = add(position, scale(remaining, hit.fraction));
      remaining = scale(remaining, 1 - hit.fraction);
      let normal = hit.normal;
      // A steep face must not turn horizontal intent into upward climbing.
      if (horizontal && normal.y > 0 && !this.walkable(normal)) {
        const width = Math.hypot(normal.x, normal.z);
        normal = { x: normal.x / width, y: 0, z: normal.z / width };
      }
      const into = dot(remaining, normal);
      if (into < 0) remaining = sub(remaining, scale(normal, into));
    }
    // Solver budget exhaustion retains the last safe position, never the tail.
    return position;
  }
  step(dt: number, input: Readonly<CharacterInput3D>): void {
    this.live();
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 30 ||
      ![input.forward, input.right, input.yaw].every(Number.isFinite) ||
      Math.abs(input.forward) > 1 ||
      Math.abs(input.right) > 1 ||
      typeof input.sprint !== 'boolean' ||
      typeof input.jump !== 'boolean'
    )
      throw new Error('Invalid fixed character step or intent');
    const frame = this.world.frame;
    if (frame.tick <= this.#committedTick || frame.dt !== dt)
      throw new Error('Character requires a new matching world fixed step');
    const start = this.#feet;
    const wasGrounded = this.#grounded;
    const supportDepth = Math.max(
      this.profile.groundSnap,
      this.profile.skin * 2,
    );
    const ground = this.world.sweep(
      start,
      this.profile,
      { x: 0, y: -supportDepth, z: 0 },
      this.profile.skin,
    );
    const supported =
      !!ground &&
      (this.walkable(ground.normal) ||
        (this.#stepped && ground.normal.y > 0)) &&
      (wasGrounded || ground.fraction * supportDepth < 0.02);
    const jumping = input.jump && supported;
    const speed = input.sprint ? this.profile.sprintSpeed : this.profile.speed;
    const factor =
      (speed * dt) / Math.max(1, Math.hypot(input.forward, input.right));
    const yaw = input.yaw + this.#carrierYaw;
    const desired = {
      x: (Math.sin(yaw) * input.forward + Math.cos(yaw) * input.right) * factor,
      y: 0,
      z: (Math.cos(yaw) * input.forward - Math.sin(yaw) * input.right) * factor,
    };
    let position = this.slide(start, desired, true),
      stepped = false;
    let stepGround: string | null = null;
    const horizontalProgress = (p: Vec3) =>
      desired.x * (p.x - start.x) + desired.z * (p.z - start.z);
    if (
      supported &&
      !jumping &&
      this.profile.stepHeight > 0 &&
      horizontalProgress(position) < dot(desired, desired) - 1e-8
    ) {
      const up = { x: 0, y: this.profile.stepHeight, z: 0 };
      if (!this.world.sweep(start, this.profile, up, this.profile.skin)) {
        const raised = this.slide(add(start, up), desired, true);
        const down = {
          x: 0,
          y: -(this.profile.stepHeight + this.profile.groundSnap),
          z: 0,
        };
        const landing = this.world.sweep(
          raised,
          this.profile,
          down,
          this.profile.skin,
        );
        // Probe the tread ahead of the rounded foot. The full capsule's first
        // down contact can be its rounded edge, not the horizontal tread.
        const direction =
          length(desired) > 0
            ? scale(desired, 1 / length(desired))
            : { x: 0, y: 0, z: 0 };
        const treadProbe = add(
          raised,
          scale(direction, this.profile.radius + this.profile.skin),
        );
        const tread = this.world.sweep(
          treadProbe,
          { radius: 0.001, height: 0.002 },
          down,
          0.0001,
        );
        const treadY = tread
          ? treadProbe.y + down.y * tread.fraction
          : -Infinity;
        if (
          landing &&
          landing.normal.y > 0 &&
          tread &&
          this.walkable(tread.normal) &&
          treadY > start.y + 0.001 &&
          treadY <= start.y + this.profile.stepHeight + 0.003
        ) {
          const candidate = add(raised, scale(down, landing.fraction));
          if (
            candidate.y <= start.y + this.profile.stepHeight + 1e-6 &&
            horizontalProgress(candidate) > horizontalProgress(position) + 1e-8
          ) {
            position = candidate;
            stepped = true;
            stepGround = landing.colliderId;
          }
        }
      }
    }
    let vertical = jumping ? this.profile.jumpSpeed : this.#vertical;
    vertical -= this.profile.gravity * dt;
    const fall = { x: 0, y: vertical * dt, z: 0 };
    const snap =
      supported && !jumping && vertical <= 0
        ? Math.max(-fall.y, this.profile.groundSnap)
        : -fall.y;
    const probe = vertical <= 0 ? { x: 0, y: -snap, z: 0 } : fall;
    const hit = this.world.sweep(
      position,
      this.profile,
      probe,
      this.profile.skin,
    );
    let grounded = false,
      groundId: string | null = null;
    if (stepGround) {
      vertical = 0;
      grounded = true;
      groundId = stepGround;
    } else if (hit && vertical <= 0 && this.walkable(hit.normal)) {
      position = add(position, scale(probe, hit.fraction));
      vertical = 0;
      grounded = true;
      groundId = hit.colliderId;
    } else {
      const moved = this.slide(position, fall, false);
      if (vertical > 0 && moved.y < position.y + fall.y - 1e-7) vertical = 0;
      position = moved;
    }
    this.#lookYaw = input.yaw;
    this.#committedTick = frame.tick;
    this.#feet = vector(position);
    this.#vertical = vertical;
    this.#grounded = grounded;
    this.#ground = groundId;
    this.#stepped = stepped;
  }
  private interpolation(alpha: number): void {
    this.live();
    if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1)
      throw new Error('Character interpolation alpha must be 0..1');
  }
  sample(alpha: number): Readonly<Vec3> {
    this.interpolation(alpha);
    let point = this.#previous;
    for (const segment of this.#carrySegments)
      point = segment.motion
        ? carryPoint(
            point,
            segment.motion.from,
            interpolatePose(segment.motion.from, segment.motion.to, alpha),
          )
        : add(point, scale(segment.delta, alpha));
    const ownMovement = sub(this.#feet, add(this.#previous, this.#carried));
    return vector(add(point, scale(ownMovement, alpha)));
  }
  /** Host-owned free look plus interpolated passive platform rotation. */
  sampleHeading(lookYaw: number, alpha: number): number {
    this.interpolation(alpha);
    if (!Number.isFinite(lookYaw)) throw new Error('Look yaw must be finite');
    return (
      lookYaw +
      this.#previousCarrierYaw +
      (this.#carrierYaw - this.#previousCarrierYaw) * alpha
    );
  }
  get telemetry(): CharacterReading3D {
    this.live();
    return Object.freeze({
      feet: this.#feet,
      verticalSpeed: this.#vertical,
      grounded: this.#grounded,
      groundColliderId: this.#ground,
      stepped: this.#stepped,
      carried: this.#carried,
      carriedYaw: this.#carriedYaw,
      carrierYaw: this.#carrierYaw,
      yaw: this.#lookYaw + this.#carrierYaw,
    });
  }
  dispose(): undefined {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#release();
  }
}
