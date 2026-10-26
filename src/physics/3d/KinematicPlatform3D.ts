import type { Vec3 } from '../../3d/PerspectiveCamera.js';
import { add, sub, scale, vector } from './geometry.js';
export interface PlatformReading3D {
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
    private readonly request: (position: Readonly<Vec3>) => void,
    private readonly release: () => void,
    private readonly worldDisposed: () => boolean,
  ) {}
  get disposed(): boolean {
    return this.#disposed || this.worldDisposed();
  }
  private live(): void {
    if (this.disposed) throw new Error('Platform disposed');
  }
  moveTo(position: Readonly<Vec3>): void {
    this.live();
    this.request(vector(position));
  }
  get telemetry(): PlatformReading3D {
    this.live();
    return this.read();
  }
  sample(alpha: number): Readonly<Vec3> {
    this.live();
    if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1)
      throw new Error('Platform interpolation alpha must be 0..1');
    const reading = this.read();
    return vector(
      add(
        reading.previousPosition,
        scale(sub(reading.position, reading.previousPosition), alpha),
      ),
    );
  }
  dispose(): undefined {
    if (!this.#disposed) {
      this.#disposed = true;
      this.release();
    }
  }
}
