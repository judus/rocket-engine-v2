import type { Vec3 } from '../../../src/3d/index.js';
import type {
  CollisionWorld3D,
  KinematicCharacter3D,
} from '../../../src/physics/3d/index.js';

export interface SeatPose {
  readonly eye: Readonly<Vec3>;
  readonly yaw: number;
  readonly pitch: number;
}
export interface SeatAnchors {
  readonly id: string;
  readonly label: string;
  readonly approach: { readonly feet: Readonly<Vec3>; readonly yaw: number };
  readonly exit: { readonly feet: Readonly<Vec3>; readonly yaw: number };
  readonly seated: SeatPose;
  /** Ordered eye positions from approach to seated, including both endpoints. */
  readonly eyePath: readonly Readonly<Vec3>[];
  readonly activationRadius: number;
  readonly interactionFocus: Readonly<Vec3>;
}
export type SeatMode = 'walking' | 'sitting' | 'seated' | 'standing';
const distance = (a: Readonly<Vec3>, b: Readonly<Vec3>) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const eyeAt = (feet: Readonly<Vec3>): Readonly<Vec3> => ({
  ...feet,
  y: feet.y + 1.62,
});
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const angle = (a: number, b: number, t: number) =>
  a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const cameraCapsule = { radius: 0.1, height: 0.2 };
const cameraFeet = (eye: Readonly<Vec3>) => ({ ...eye, y: eye.y - 0.1 });

/** Ship-owned seat interaction, driven by the host's existing update interval.
 * The walking capsule stays parked while seated; no second simulation. */
export class SeatTransition {
  mode: SeatMode = 'walking';
  reason = '';
  #time = 0;
  #from: SeatPose | undefined;
  #to: SeatPose | undefined;
  #path: readonly Readonly<Vec3>[] = [];
  pose: SeatPose;
  constructor(
    readonly anchors: SeatAnchors,
    readonly world: CollisionWorld3D,
    readonly actor: KinematicCharacter3D,
    readonly cameraGeometry: CollisionWorld3D,
  ) {
    if (
      !anchors.id ||
      !anchors.label ||
      !Number.isFinite(anchors.activationRadius) ||
      anchors.activationRadius <= 0 ||
      anchors.activationRadius > 1.5 ||
      anchors.eyePath.length < 2 ||
      anchors.eyePath.length > 16 ||
      ![
        anchors.approach.yaw,
        anchors.exit.yaw,
        anchors.seated.yaw,
        anchors.seated.pitch,
        ...[
          anchors.approach.feet,
          anchors.exit.feet,
          anchors.seated.eye,
          anchors.interactionFocus,
          ...anchors.eyePath,
        ].flatMap((p) => [p.x, p.y, p.z]),
      ].every(Number.isFinite)
    )
      throw Error('Invalid seat anchors');
    if (
      distance(anchors.eyePath[0]!, eyeAt(anchors.approach.feet)) > 0.001 ||
      distance(anchors.eyePath.at(-1)!, anchors.seated.eye) > 0.001
    )
      throw Error('Seat path endpoints must match approach and seated eye');
    this.pose = anchors.seated;
    if (!this.exitClear())
      throw Error('Seat exit must have standing clearance and floor support');
    if (!this.pathClear(anchors.eyePath))
      throw Error('Authored seat camera path intersects collision geometry');
  }
  get walking(): boolean {
    return this.mode === 'walking';
  }
  /** Restore the authored seated pose when leaving the game's flight view. */
  leaveHelm(): void {
    if (this.transitioning)
      throw new Error('Cannot leave helm during a seat transition');
    this.actor.teleport(this.anchors.approach.feet);
    this.mode = 'seated';
    this.pose = this.anchors.seated;
    if (!this.request(this.pose)) throw new Error(this.reason);
  }
  get transitioning(): boolean {
    return this.mode === 'sitting' || this.mode === 'standing';
  }
  get available(): boolean {
    return (
      this.walking &&
      this.actor.telemetry.grounded &&
      distance(
        eyeAt(this.actor.telemetry.feet),
        this.anchors.interactionFocus,
      ) <= this.anchors.activationRadius
    );
  }
  private exitClear(): boolean {
    const feet = this.anchors.exit.feet,
      profile = this.actor.profile;
    if (this.world.overlaps(feet, profile)) return false;
    const support = this.world.sweep(
      feet,
      profile,
      { x: 0, y: -0.05, z: 0 },
      profile.skin,
    );
    return !!support && support.normal.y >= Math.cos(profile.maxSlopeRadians);
  }
  private pathClear(path: readonly Readonly<Vec3>[]): boolean {
    return path.every(
      (eye, i) =>
        !this.cameraGeometry.overlaps(cameraFeet(eye), cameraCapsule) &&
        (i === 0 ||
          !this.cameraGeometry.sweep(
            cameraFeet(path[i - 1]!),
            cameraCapsule,
            {
              x: eye.x - path[i - 1]!.x,
              y: eye.y - path[i - 1]!.y,
              z: eye.z - path[i - 1]!.z,
            },
            0.002,
          )),
    );
  }
  request(current: SeatPose): boolean {
    if (this.transitioning) return false;
    if (this.walking && !this.available) {
      this.reason = 'Move closer to the pilot seat';
      return false;
    }
    if (!this.walking && !this.exitClear()) {
      this.reason = 'Cannot stand: exit is blocked';
      return false;
    }
    const leaving = !this.walking;
    const path = leaving
      ? [
          current.eye,
          ...this.anchors.eyePath.slice(0, -1).reverse(),
          eyeAt(this.anchors.exit.feet),
        ]
      : [current.eye, ...this.anchors.eyePath];
    if (!this.pathClear(path)) {
      this.reason = 'Seat camera path is blocked';
      return false;
    }
    this.#from = current;
    this.#to = leaving
      ? {
          eye: eyeAt(this.anchors.exit.feet),
          yaw: this.anchors.exit.yaw,
          pitch: 0,
        }
      : this.anchors.seated;
    this.#path = path;
    this.#time = 0;
    this.pose = current;
    this.mode = leaving ? 'standing' : 'sitting';
    this.reason = '';
    return true;
  }
  advance(dt: number): void {
    if (!Number.isFinite(dt) || dt < 0)
      throw Error('Seat interval must be finite and nonnegative');
    if (!this.transitioning) return;
    this.#time = Math.min(1, this.#time + dt / 1.2);
    if (this.#time > 1 - 1e-9) this.#time = 1;
    const t = this.#time * this.#time * (3 - 2 * this.#time);
    const lengths = this.#path
      .slice(1)
      .map((p, i) => distance(p, this.#path[i]!));
    let along = t * lengths.reduce((a, b) => a + b, 0),
      eye = this.#path.at(-1)!;
    for (let i = 0; i < lengths.length; i++) {
      const length = lengths[i]!;
      if (along <= length && length > 1e-9) {
        const a = this.#path[i]!,
          b = this.#path[i + 1]!,
          u = along / length;
        eye = { x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), z: mix(a.z, b.z, u) };
        break;
      }
      along -= length;
    }
    this.pose = {
      eye,
      yaw: angle(this.#from!.yaw, this.#to!.yaw, t),
      pitch: mix(this.#from!.pitch, this.#to!.pitch, t),
    };
    if (this.#time === 1) {
      if (this.mode === 'standing') {
        if (!this.exitClear()) {
          // Keep ownership at the seat and return along the same checked path.
          const current = this.pose;
          this.#from = current;
          this.#to = this.anchors.seated;
          this.#path = [...this.#path].reverse();
          this.#time = 0;
          this.mode = 'sitting';
          this.reason = 'Cannot stand: exit became blocked';
          return;
        }
        this.actor.teleport(this.anchors.exit.feet);
        this.mode = 'walking';
      } else this.mode = 'seated';
    }
  }
  reset(): void {
    this.mode = 'walking';
    this.reason = '';
    this.#time = 0;
  }
}
