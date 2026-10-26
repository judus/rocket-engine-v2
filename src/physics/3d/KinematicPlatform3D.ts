import { interpolatePose, validateYaw } from './rotationGeometry.js';
import type { PlatformPose3D } from './rotationGeometry.js';
import type { Vec3 } from '../../3d/PerspectiveCamera.js';
import { vector } from './geometry.js';
export interface PlatformReading3D extends PlatformPose3D {
  readonly yaw: number;
  readonly previousYaw: number;
  readonly requestedYaw: number;
  readonly yawDelta: number;
  readonly id: string;
  readonly position: Readonly<Vec3>;
  readonly previousPosition: Readonly<Vec3>;
  readonly requestedPosition: Readonly<Vec3>;
  readonly size: Readonly<Vec3>;
  readonly delta: Readonly<Vec3>;
  readonly blockedBy: string | null;
}
/** World-owned handle. A request is committed in CollisionWorld3D.step(), never
 * by render transforms. The world constrains motion and carries its passengers. */
export class KinematicPlatform3D {
  #disposed = false;
  constructor(
    private readonly read: () => PlatformReading3D,
    private readonly request: (position: Readonly<Vec3>, yaw: number) => void,
    private readonly release: () => void,
    private readonly worldDisposed: () => boolean,
  ) {}
  get disposed(): boolean {
    return this.#disposed || this.worldDisposed();
  }
  private live(): void {
    if (this.disposed) throw new Error('Platform disposed');
  }
  moveTo(position: Readonly<Vec3>, yaw?: number): void {
    this.live();
    const targetYaw = yaw ?? this.read().requestedYaw;
    validateYaw(targetYaw);
    this.request(vector(position), targetYaw);
  }
  rotateTo(yaw: number): void {
    this.live();
    validateYaw(yaw);
    this.request(this.read().requestedPosition, yaw);
  }
  get telemetry(): PlatformReading3D {
    this.live();
    return this.read();
  }
  sample(alpha: number): PlatformPose3D {
    this.live();
    if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1)
      throw new Error('Platform interpolation alpha must be 0..1');
    const reading = this.read();
    const pose = interpolatePose(
      { position: reading.previousPosition, yaw: reading.previousYaw },
      reading,
      alpha,
    );
    return Object.freeze({ position: vector(pose.position), yaw: pose.yaw });
  }
  dispose(): undefined {
    if (!this.#disposed) {
      this.#disposed = true;
      this.release();
    }
  }
}
