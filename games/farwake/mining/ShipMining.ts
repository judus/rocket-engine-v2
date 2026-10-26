import type { Behavior } from '../../../src/index.js';
import type { Vec3 } from '../../../src/3d/index.js';
import type { Ship } from '../ship/Ship.js';
import { gunHardpoints } from '../combat/ShipGunfire.js';
import type { ShipGunfire } from '../combat/ShipGunfire.js';
import { acquisitionRadius } from '../combat/AimProjection.js';
import { miningLaser } from './MiningDefinition.js';
import type { MiningField, OreFragment } from './MiningField.js';

export interface MiningBeam {
  readonly installationId: string;
  readonly from: Readonly<Vec3>;
  readonly to: Readonly<Vec3>;
  readonly contact: boolean;
  readonly intensity: number;
}
export interface MiningReading {
  readonly selected: boolean;
  readonly status:
    | 'ready'
    | 'power off'
    | 'no power'
    | 'beam active'
    | 'extracting'
    | 'depleted'
    | 'module failed'
    | 'thermal lock'
    | 'restarting'
    | 'blocked'
    | 'out of range';
  readonly beams: readonly MiningBeam[];
  readonly targetId: string | null;
  readonly oreRemaining: number | null;
  readonly distanceM: number;
  readonly extractedUnits: number;
  readonly fragments: readonly OreFragment[];
}
const empty: MiningReading = Object.freeze({
  selected: false,
  status: 'ready',
  beams: Object.freeze([]),
  targetId: null,
  oreRemaining: null,
  distanceM: 0,
  extractedUnits: 0,
  fragments: Object.freeze([]),
});
/** Consumes each committed interval's delivered tool output once. Gunfire supplies
 * the shared target lock; a beam uses an instantaneous ray, never projectile lead. */
export class ShipMining implements Behavior {
  readonly requires: readonly Behavior[];
  #field: MiningField | null = null;
  #tick = 0;
  #reading: MiningReading = empty;
  #disposed = false;
  constructor(
    private readonly ship: Ship,
    private readonly gunfire: ShipGunfire,
  ) {
    this.requires = [ship.simulation, gunfire];
  }
  setField(field: MiningField): void {
    if (this.#field || this.#disposed)
      throw new Error('Mining field already installed or disposed');
    this.#field = field;
  }
  fixedUpdate(dt: number): undefined {
    if (this.#disposed) throw new Error('Mining disposed');
    if (!Number.isFinite(dt) || dt <= 0 || dt > 1)
      throw new Error('Invalid mining fixed step');
    const ship = this.ship.telemetry;
    if (ship.tick <= this.#tick)
      throw new Error('Mining requires a new committed ship step');
    if (!this.#field) throw new Error('Mining field is not installed');
    this.#tick = ship.tick;
    const field = this.#field,
      targeting = this.gunfire.telemetry.targeting;
    const beams: MiningBeam[] = [];
    let selected = false,
      status: MiningReading['status'] = 'ready',
      targetId: string | null = null;
    for (const installation of ship.mounts.installations) {
      if (
        installation.equipmentId !== miningLaser.equipmentId ||
        !ship.mounts.selectedWeapons.some(
          (i) => i.installationId === installation.installationId,
        )
      )
        continue;
      selected = true;
      const operation = installation.operation;
      if (!operation.requested) status = 'power off';
      else if (operation.health.failed) status = 'module failed';
      else if (operation.thermal.tripped) status = 'thermal lock';
      else if (operation.state === 'restarting') status = 'restarting';
      else if (!['idle', 'operating', 'limited'].includes(operation.state))
        status = 'no power';
      if (
        !ship.mounts.firingRequested ||
        !['operating', 'limited'].includes(operation.state) ||
        operation.outputJ <= 0
      )
        continue;
      const muzzles = gunHardpoints[installation.slotId];
      if (!muzzles?.length) throw new Error('Mining hardpoint is not authored');
      const definition = this.ship.mounts.profile.equipment.find(
        (e) => e.id === installation.equipmentId,
      )!;
      for (const muzzle of muzzles) {
        const offset = this.ship.body.localToWorld(muzzle);
        const from = {
          x: ship.body.positionM.x + offset.x,
          y: ship.body.positionM.y + offset.y,
          z: ship.body.positionM.z + offset.z,
        };
        const forward = this.ship.body.localToWorld({
          x: 0,
          y: 1.48,
          z: miningLaser.rangeM,
        });
        let aim = {
          x: ship.body.positionM.x + forward.x,
          y: ship.body.positionM.y + forward.y,
          z: ship.body.positionM.z + forward.z,
        };
        const locked = field.world.combat
          .targets()
          .find((t) => t.id === targeting?.targetId);
        if (
          locked &&
          targeting?.targetPoint &&
          Math.hypot(targeting.targetPoint.x, targeting.targetPoint.y) <=
            acquisitionRadius &&
          Math.hypot(
            locked.position.x - from.x,
            locked.position.y - from.y,
            locked.position.z - from.z,
          ) <= miningLaser.rangeM
        )
          aim = locked.position;
        const dx = aim.x - from.x,
          dy = aim.y - from.y,
          dz = aim.z - from.z,
          length = Math.hypot(dx, dy, dz);
        const to = {
          x: from.x + (dx / length) * miningLaser.rangeM,
          y: from.y + (dy / length) * miningLaser.rangeM,
          z: from.z + (dz / length) * miningLaser.rangeM,
        };
        const hit = field.trace(from, to);
        const contact = !!hit && field.isDeposit(hit.targetId);
        status =
          hit && !contact
            ? 'blocked'
            : targeting && targeting.distanceM > miningLaser.rangeM
              ? 'out of range'
              : 'beam active';
        if (hit && contact) {
          targetId = hit.targetId;
          const deposit = field.deposit(targetId);
          status = deposit.remaining > 0 ? 'extracting' : 'depleted';
          field.extract(targetId, operation.outputJ / muzzles.length, {
            x: hit.point.x - (dx / length) * 3,
            y: hit.point.y - (dy / length) * 3,
            z: hit.point.z - (dz / length) * 3,
          });
          if (field.deposit(targetId).remaining === 0) status = 'depleted';
        }
        beams.push(
          Object.freeze({
            installationId: installation.installationId,
            from: Object.freeze(from),
            to: Object.freeze({ ...(hit?.point ?? to) }),
            contact,
            intensity: Math.min(
              1,
              operation.outputJ /
                dt /
                (definition.operatingW * definition.outputEfficiency),
            ),
          }),
        );
      }
    }
    if (!targetId && targeting?.targetId && field.isDeposit(targeting.targetId))
      targetId = targeting.targetId;
    const target = targetId
      ? field.world.combat.targets().find((t) => t.id === targetId)!
      : null;
    this.#reading = Object.freeze({
      selected,
      status,
      beams: Object.freeze(beams),
      targetId,
      oreRemaining: targetId ? field.deposit(targetId).remaining : null,
      distanceM: target
        ? Math.hypot(
            target.position.x - ship.body.positionM.x,
            target.position.y - ship.body.positionM.y,
            target.position.z - ship.body.positionM.z,
          )
        : 0,
      extractedUnits: field.extractedUnits,
      fragments: field.fragments,
    });
    return undefined;
  }
  get telemetry(): MiningReading {
    return this.#reading;
  }
  dispose(): undefined {
    this.#disposed = true;
    this.#field = null;
    this.#reading = empty;
    return undefined;
  }
}
