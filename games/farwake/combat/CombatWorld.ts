import type { Vec3 } from '../../../src/3d/index.js';
export interface GunHit {
  readonly targetId: string;
  readonly fraction: number;
  readonly point: Readonly<Vec3>;
}
export type GunTrace = (
  from: Readonly<Vec3>,
  to: Readonly<Vec3>,
) => GunHit | null;
export interface AsteroidDestruction {
  readonly targetId: string;
  readonly position: Readonly<Vec3>;
  readonly radiusM: number;
}
export interface GunTarget {
  readonly id: string;
  readonly position: Readonly<Vec3>;
}
export interface GunWorld {
  targets(): readonly GunTarget[];
  readonly trace: GunTrace;
  damage(targetId: string, energyJ: number): AsteroidDestruction | null;
}
