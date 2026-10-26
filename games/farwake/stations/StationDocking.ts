import { portSite, assignedPadLabel } from './PortDefinition.js';
import type { BodyReading, BodyPose } from '../ship/ShipBody.js';
import type { ShipQuaternion } from '../ship/ShipAttitude.js';
import { numberIn } from '../ship/ShipProfiles.js';

/** Trial pad location and clearance envelope, owned by Farwake. */
export const stationLocation = Object.freeze({
  id: 'station-01',
  label: `Haven · Pad ${assignedPadLabel}`,
  padLabel: assignedPadLabel,
  positionM: Object.freeze({ x: 0, y: -800, z: 3500 }),
  arrivalRadiusM: 4000,
  approachHalfWidthM: 1200,
});
const smooth = (t: number) => {
  const v = Math.max(0, Math.min(1, t));
  return v * v * (3 - 2 * v);
};
const level = { x: 0, y: 0, z: 0, w: 1 };
const lookingDown = { x: Math.sin(0.25), y: 0, z: 0, w: Math.cos(0.25) };
const away = { x: 0, y: 1, z: 0, w: 0 };
function blend(a: BodyPose, b: BodyPose, t: number): BodyPose {
  const s = smooth(t),
    p = a.positionM,
    end = b.positionM;
  const qa = a.orientation,
    qb = b.orientation;
  const sign =
    qa.x * qb.x + qa.y * qb.y + qa.z * qb.z + qa.w * qb.w < 0 ? -1 : 1;
  const q = {
    x: qa.x * (1 - s) + qb.x * s * sign,
    y: qa.y * (1 - s) + qb.y * s * sign,
    z: qa.z * (1 - s) + qb.z * s * sign,
    w: qa.w * (1 - s) + qb.w * s * sign,
  };
  const norm = Math.hypot(q.x, q.y, q.z, q.w);
  return {
    positionM: {
      x: p.x + (end.x - p.x) * s,
      y: p.y + (end.y - p.y) * s,
      z: p.z + (end.z - p.z) * s,
    },
    orientation: { x: q.x / norm, y: q.y / norm, z: q.z / norm, w: q.w / norm },
  };
}
function padPose(
  height: number,
  forward: number,
  orientation: ShipQuaternion = level,
): BodyPose {
  const p = stationLocation.positionM;
  return {
    positionM: { x: p.x, y: p.y + height, z: p.z + forward },
    orientation,
  };
}
/** Scripted pad arrival/departure. Retains ship state; never applies flight forces. */
export class StationDocking {
  #phase: 'flight' | 'approach' | 'docked' | 'departure' = 'flight';
  #elapsed = 0;
  #start: BodyPose | null = null;
  get phase() {
    return this.#phase;
  }
  get liftProgress(): number {
    if (this.#phase === 'docked') return 1;
    if (this.#phase === 'approach')
      return Math.max(0, Math.min(1, (this.#elapsed - 10) / 8));
    if (this.#phase === 'departure')
      return 1 - Math.max(0, Math.min(1, (this.#elapsed - 1.2) / 8));
    return 0;
  }
  get message(): string {
    if (this.#phase === 'approach')
      return this.#elapsed < 6
        ? `Pad ${assignedPadLabel} assigned · automatic approach`
        : this.#elapsed < 10
          ? `Settling on Pad ${assignedPadLabel}`
          : 'Secured · lowering ship lift';
    if (this.#phase === 'departure')
      return this.#elapsed < 9.2
        ? 'Departure cleared · raising ship lift'
        : 'Clearing pad · manual control shortly';
    return this.#phase === 'docked' ? 'Welcome to Haven' : '';
  }
  get fade(): number {
    if (this.#phase === 'docked') return 1;
    return this.#phase === 'approach'
      ? Math.max(0, Math.min(1, (this.#elapsed - 18) / 1.2))
      : this.#phase === 'departure'
        ? Math.max(0, 1 - this.#elapsed / 1.2)
        : 0;
  }
  clearance(body: Readonly<BodyReading>, firing: boolean): string | null {
    if (this.#phase !== 'flight') return 'Docking already in progress';
    const p = body.positionM,
      dock = stationLocation.positionM;
    if (
      Math.hypot(p.x - dock.x, p.y - dock.y, p.z - dock.z) >
      stationLocation.arrivalRadiusM
    )
      return `Approach within 4 km of Pad ${assignedPadLabel}`;
    if (
      p.y < dock.y + 40 ||
      p.z > dock.z - 100 ||
      Math.abs(p.x - dock.x) > stationLocation.approachHalfWidthM
    )
      return `Approach Pad ${assignedPadLabel} from above and in front`;
    if (
      Math.hypot(body.velocityMps.x, body.velocityMps.y, body.velocityMps.z) >
      50
    )
      return 'Reduce speed below 50 m/s';
    if (firing) return 'Release weapons before requesting docking';
    return null;
  }
  request(body: Readonly<BodyReading>, firing: boolean): boolean {
    if (this.clearance(body, firing)) return false;
    this.#start = {
      positionM: { ...body.positionM },
      orientation: { ...body.orientation },
    };
    this.#phase = 'approach';
    this.#elapsed = 0;
    return true;
  }
  depart(): void {
    if (this.#phase !== 'docked')
      throw new Error('Departure requires a docked ship');
    this.#phase = 'departure';
    this.#elapsed = 0;
  }
  update(dt: number): BodyPose {
    numberIn('Docking delta', dt, 0, 1);
    if (this.#phase !== 'approach' && this.#phase !== 'departure')
      throw new Error('Docking cinematic is not active');
    this.#elapsed += dt;
    const t = this.#elapsed;
    if (this.#phase === 'departure') {
      if (t < 9.2)
        return padPose(12 - portSite.travelM * smooth(this.liftProgress), 0);
      const pose = blend(
        padPose(12, 0),
        padPose(350, -900, away),
        (t - 9.2) / 6,
      );
      if (t >= 15.2) this.#phase = 'flight';
      return pose;
    }
    if (t < 6)
      return blend(this.#start!, padPose(250, -450, lookingDown), t / 6);
    if (t < 10)
      return blend(
        padPose(250, -450, lookingDown),
        padPose(12, 0),
        (t - 6) / 4,
      );
    const pose = padPose(12 - portSite.travelM * smooth(this.liftProgress), 0);
    if (t >= 19.2) this.#phase = 'docked';
    return pose;
  }
}
