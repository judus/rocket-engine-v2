import type { BodyReading, BodyPose } from './ShipBody.js';
import { numberIn } from './ShipProfiles.js';

/** Trial location and clearance envelope, owned by Farwake rather than the renderer. */
export const stationLocation = Object.freeze({
  id: 'station-01',
  label: 'Haven · Dock 01',
  positionM: Object.freeze({ x: 0, y: 0, z: 3500 }),
  arrivalRadiusM: 4000,
  approachHalfWidthM: 1200,
});
export class StationDocking {
  #phase: 'flight' | 'approach' | 'docked' | 'departure' = 'flight';
  #elapsed = 0;
  #start: BodyPose | null = null;
  get phase() {
    return this.#phase;
  }
  get fade(): number {
    return this.#phase === 'approach'
      ? Math.max(0, Math.min(1, (this.#elapsed - 4.5) / 1.5))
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
      return 'Approach within 4 km of the entrance';
    if (
      p.z > dock.z - 300 ||
      Math.hypot(p.x - dock.x, p.y - dock.y) >
        stationLocation.approachHalfWidthM
    )
      return 'Approach the front of the entrance corridor';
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
    if (this.#phase === 'departure') {
      if (this.#elapsed >= 1.2) this.#phase = 'flight';
      return {
        positionM: {
          ...stationLocation.positionM,
          z: stationLocation.positionM.z - 1800,
        },
        orientation: { x: 0, y: 1, z: 0, w: 0 },
      };
    }
    const t = Math.min(1, this.#elapsed / 4.5),
      s = t * t * (3 - 2 * t),
      start = this.#start!;
    const end = {
      ...stationLocation.positionM,
      z: stationLocation.positionM.z - 350,
    };
    // Shortest normalized quaternion blend: a visual transfer of control, not a force simulation.
    const sign = start.orientation.w < 0 ? -1 : 1;
    const q = {
      x: start.orientation.x * (1 - s),
      y: start.orientation.y * (1 - s),
      z: start.orientation.z * (1 - s),
      w: start.orientation.w * (1 - s) + sign * s,
    };
    const norm = Math.hypot(q.x, q.y, q.z, q.w);
    if (this.#elapsed >= 6) this.#phase = 'docked';
    return {
      positionM: {
        x: start.positionM.x + (end.x - start.positionM.x) * s,
        y: start.positionM.y + (end.y - start.positionM.y) * s,
        z: start.positionM.z + (end.z - start.positionM.z) * s,
      },
      orientation: {
        x: q.x / norm,
        y: q.y / norm,
        z: q.z / norm,
        w: q.w / norm,
      },
    };
  }
}
