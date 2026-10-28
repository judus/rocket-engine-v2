import { tractorDefinition } from '../cargo/TractorDefinition.js';
import { miningLaser } from '../mining/MiningDefinition.js';
import { weaponDefinitions, pulseLaser } from './WeaponDefinitions.js';
import type { WeaponKind } from './WeaponDefinitions.js';
import { ShipTargeting } from './ShipTargeting.js';
import type { TargetingReading } from './ShipTargeting.js';
import type { AimProjection } from './AimProjection.js';
import type { Behavior } from '../../../src/index.js';
import type { Vec3 } from '../../../src/3d/index.js';
import type { Ship } from '../ship/Ship.js';
import type { GunWorld } from './CombatWorld.js';

/** Prototype hardpoints in ship-local metres, independent of cockpit mesh fitting.
 * Three paired installations share their per-volley output energy across muzzles. */
export const gunHardpoints: Readonly<
  Record<string, readonly Readonly<Vec3>[]>
> = {
  // V86 cockpit bounds: front 2.67 m, roof 4.67 m. Keep tips clear
  // of the shell plus cosmetic sway and the full tracer radius.
  'mount-1': [{ x: -3.5, y: 1.5, z: 4.7 }],
  'mount-2': [{ x: 3.5, y: 1.5, z: 4.7 }],
  'mount-3': [{ x: -5.5, y: 0.7, z: 4.1 }],
  'mount-4': [{ x: 5.5, y: 0.7, z: 4.1 }],
  // Compact vertical outer doubles: upper/lower barrels, no wide X-wing split.
  'mount-5': [
    { x: -8.5, y: 1.75, z: 3.5 },
    { x: -8.5, y: -0.75, z: 3.5 },
  ],
  'mount-6': [
    { x: 8.5, y: 1.75, z: 3.5 },
    { x: 8.5, y: -0.75, z: 3.5 },
  ],
  'mount-7': [
    { x: -1.2, y: 5.93, z: 3.5 },
    { x: 1.2, y: 5.93, z: 3.5 },
  ],
};
export interface GunBolt {
  readonly id: number;
  readonly installationId: string;
  readonly weapon: WeaponKind;
  readonly position: Readonly<Vec3>;
  readonly velocity: Readonly<Vec3>;
  readonly energyJ: number;
  readonly life: number;
  readonly travelledM: number;
}
export interface GunEffect {
  readonly id: number;
  readonly position: Readonly<Vec3>;
  readonly life: number;
  readonly duration: number;
}
export interface GunShotEffect extends GunEffect {
  readonly weapon: WeaponKind;
}
export interface GunDestruction extends GunEffect {
  readonly radiusM: number;
}
export interface GunfireReading {
  readonly targeting: TargetingReading | null;
  readonly destructions: readonly GunDestruction[];
  readonly asteroidsDestroyed: number;
  readonly bolts: readonly GunBolt[];
  readonly flashes: readonly GunShotEffect[];
  readonly impacts: readonly GunShotEffect[];
  readonly shotsFired: number;
  readonly hits: number;
  readonly hitEnergyJ: number;
}
const empty: GunfireReading = Object.freeze({
  targeting: null,
  destructions: [],
  asteroidsDestroyed: 0,
  bolts: [],
  flashes: [],
  impacts: [],
  shotsFired: 0,
  hits: 0,
  hitEnergyJ: 0,
});
const add = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 => ({
  x: a.x + b.x,
  y: a.y + b.y,
  z: a.z + b.z,
});
const freezePoint = (v: Readonly<Vec3>) => Object.freeze({ ...v });

/** Optional game combat behavior, ordered after the ship's committed movement.
 * Consumes funded mount output; never draws power or adds a second heat bill.
 * The world supplies collision queries. Rendering reads immutable snapshots. */
export class ShipGunfire implements Behavior {
  readonly requires: readonly Behavior[];
  #world: GunWorld | null = null;
  #targeting: ShipTargeting | null = null;
  #banks = new Map<string, number>();
  #reading: GunfireReading = empty;
  #nextId = 1;
  #tick = 0;
  #disposed = false;
  constructor(private readonly ship: Ship) {
    this.requires = [ship.simulation];
    this.validateLoadout();
    for (const i of ship.mounts.telemetry.installations)
      if (weaponDefinitions[i.equipmentId])
        ship.mounts.requestCharging(i.slotId, true);
  }
  private validateLoadout() {
    for (const installation of this.ship.mounts.telemetry.installations) {
      const equipment = this.ship.mounts.profile.equipment.find(
        (e) => e.id === installation.equipmentId,
      )!;
      if (
        equipment.kind === 'weapon' &&
        (!gunHardpoints[installation.slotId] ||
          (!weaponDefinitions[equipment.id] &&
            equipment.id !== miningLaser.equipmentId &&
            equipment.id !== tractorDefinition.equipmentId))
      )
        throw new Error(
          `No gun firing definition for ${installation.slotId}/${equipment.id}`,
        );
    }
  }
  setWorld(world: GunWorld, projection: AimProjection): void {
    if (this.#world)
      throw new Error('Gun collision world is already installed');
    this.#world = world;
    this.#targeting = new ShipTargeting(this.ship, world, projection);
  }
  selectTarget(selection: 'ahead' | 'next' | 'previous'): void {
    if (!this.#targeting)
      throw new Error('Gun targeting world is not installed');
    this.#targeting[selection]();
  }
  fixedUpdate(dt: number): undefined {
    if (!Number.isFinite(dt) || dt <= 0 || dt > 1)
      throw new RangeError('Invalid gun fixed step');
    const tick = this.ship.telemetry.tick;
    if (tick <= this.#tick)
      throw new Error('Gunfire requires a new committed ship step');
    this.validateLoadout();
    if (!this.#world) throw new Error('Gun collision world is not installed');
    this.#tick = tick;
    const old = this.#reading;
    let shotsFired = old.shotsFired,
      hits = old.hits,
      hitEnergyJ = old.hitEnergyJ;
    const age = <T extends GunEffect>(effects: readonly T[]) =>
      effects
        .filter((e) => e.life > dt)
        .map((e) => Object.freeze({ ...e, life: e.life - dt }));
    const destructions = age(old.destructions);
    let asteroidsDestroyed = old.asteroidsDestroyed;
    const flashes = age(old.flashes),
      impacts = age(old.impacts),
      bolts: GunBolt[] = [];
    for (const bolt of old.bolts) {
      const travel = Math.min(dt, bolt.life);
      const to = {
        x: bolt.position.x + bolt.velocity.x * travel,
        y: bolt.position.y + bolt.velocity.y * travel,
        z: bolt.position.z + bolt.velocity.z * travel,
      };
      const hit = this.#world.trace(bolt.position, to);
      if (hit) {
        const destroyed = this.#world.damage(hit.targetId, bolt.energyJ);
        if (destroyed) {
          asteroidsDestroyed++;
          destructions.push(
            Object.freeze({
              id: this.#nextId++,
              position: destroyed.position,
              radiusM: destroyed.radiusM,
              duration: 2,
              life: 2,
            }),
          );
        }
        hits++;
        hitEnergyJ += bolt.energyJ;
        impacts.push(
          Object.freeze({
            id: this.#nextId++,
            weapon: bolt.weapon,
            position: freezePoint(hit.point),
            duration: 0.3,
            life: 0.3,
          }),
        );
      } else if (bolt.life > dt)
        bolts.push(
          Object.freeze({
            ...bolt,
            position: freezePoint(to),
            travelledM:
              bolt.travelledM +
              Math.hypot(bolt.velocity.x, bolt.velocity.y, bolt.velocity.z) *
                travel,
            life: bolt.life - dt,
          }),
        );
    }
    const targeting = this.#targeting!.update(
      dt,
      pulseLaser.speedMps,
      pulseLaser.lifeSeconds,
      pulseLaser.convergenceM,
    );
    const mounts = this.ship.telemetry.mounts;
    const installed = new Set<string>();
    for (const installation of mounts.installations) {
      const definition = weaponDefinitions[installation.equipmentId];
      if (!definition) continue;
      installed.add(installation.installationId);
      const operation = installation.operation;

      const selected = mounts.selectedWeapons.some(
        (i) => i.installationId === installation.installationId,
      );
      const firing = mounts.firingRequested && selected;
      const powered = ['idle', 'operating', 'limited'].includes(
        operation.state,
      );
      let bank = powered
        ? (this.#banks.get(installation.installationId) ?? 0) +
          operation.outputJ
        : 0;
      if (!firing) bank = Math.min(definition.volleyEnergyJ, bank);
      const muzzles = gunHardpoints[installation.slotId]!;
      while (firing && bank + 1e-6 >= definition.volleyEnergyJ) {
        bank = Math.max(0, bank - definition.volleyEnergyJ);
        const body = this.ship.telemetry.body;
        const aim = targeting.aimWorld;
        for (const muzzle of muzzles) {
          const position = add(
            body.positionM,
            this.ship.body.localToWorld(muzzle),
          );
          const delta = {
            x: aim.x - position.x,
            y: aim.y - position.y,
            z: aim.z - position.z,
          };
          const length = Math.hypot(delta.x, delta.y, delta.z);
          const velocity = {
            x: body.velocityMps.x + (delta.x / length) * definition.speedMps,
            y: body.velocityMps.y + (delta.y / length) * definition.speedMps,
            z: body.velocityMps.z + (delta.z / length) * definition.speedMps,
          };
          const id = this.#nextId++;
          bolts.push(
            Object.freeze({
              id,
              installationId: installation.installationId,
              weapon: definition.kind,
              position: freezePoint(position),
              velocity: freezePoint(velocity),
              energyJ: definition.volleyEnergyJ / muzzles.length,
              life: definition.lifeSeconds,
              travelledM: 0,
            }),
          );
          flashes.push(
            Object.freeze({
              id,
              position: freezePoint(position),
              weapon: definition.kind,
              duration: definition.kind === 'heavy' ? 0.14 : 0.045,
              life: definition.kind === 'heavy' ? 0.14 : 0.045,
            }),
          );
          shotsFired++;
        }
      }
      this.#banks.set(installation.installationId, bank);
      this.ship.mounts.requestCharging(
        installation.slotId,
        bank < definition.volleyEnergyJ,
      );
    }
    for (const id of this.#banks.keys())
      if (!installed.has(id)) this.#banks.delete(id);
    this.#reading = Object.freeze({
      targeting,
      destructions: Object.freeze(destructions),
      asteroidsDestroyed,
      bolts: Object.freeze(bolts),
      flashes: Object.freeze(flashes),
      impacts: Object.freeze(impacts),
      shotsFired,
      hits,
      hitEnergyJ,
    });
  }
  chargeFraction(installationId: string): number | null {
    const i = this.ship.mounts.telemetry.installations.find(
      (i) => i.installationId === installationId,
    );
    if (
      i &&
      (i.equipmentId === miningLaser.equipmentId ||
        i.equipmentId === tractorDefinition.equipmentId)
    )
      return null;
    if (!i || !weaponDefinitions[i.equipmentId])
      throw new Error('Unknown gun installation');
    return Math.min(
      1,
      (this.#banks.get(installationId) ?? 0) /
        weaponDefinitions[i.equipmentId]!.volleyEnergyJ,
    );
  }
  get telemetry(): GunfireReading {
    return this.#reading;
  }
  dispose(): undefined {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const i of this.ship.mounts.telemetry.installations)
      if (weaponDefinitions[i.equipmentId])
        this.ship.mounts.requestCharging(i.slotId, false);
    this.#banks.clear();
    this.#reading = empty;
    this.#world = null;
    this.#targeting = null;
  }
}
