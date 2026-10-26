import type { Behavior } from '../../../src/index.js';
import type { Vec3 } from '../../../src/3d/index.js';
import type { Ship } from '../ship/Ship.js';
import type { GunTrace } from '../combat/CombatWorld.js';
import { gunHardpoints } from '../combat/ShipGunfire.js';
import type { LooseCargo, LooseCargoObject } from './LooseCargo.js';
import { tractorDefinition } from './TractorDefinition.js';

export interface TractorCone {
  readonly installationId: string;
  readonly origin: Readonly<Vec3>;
  readonly forward: Readonly<Vec3>;
  readonly intensity: number;
}
export interface TractorReading {
  readonly selected: boolean;
  readonly status:
    | 'not selected'
    | 'ready'
    | 'active'
    | 'pulling'
    | 'cargo unavailable'
    | 'docked'
    | 'obstructed'
    | 'stock blocked'
    | 'off'
    | 'failed'
    | 'overheated'
    | 'restarting'
    | 'unpowered';
  readonly pulling: readonly string[];
  readonly cones: readonly TractorCone[];
  readonly objects: readonly LooseCargoObject[];
  readonly collectedUnits: number;
  readonly cargoUnits: number;
}
/** An installed, trigger-driven tool. Delivered mount output funds motion;
 * Cargo Link gates unloading only. LooseCargo owns world inventory references. */
export class ShipTractor implements Behavior {
  readonly requires: readonly Behavior[];
  #world: { cargo: LooseCargo; trace: GunTrace } | null = null;
  #active = true;
  #tick = 0;
  #disposed = false;
  #collected = 0;
  #reading: TractorReading = Object.freeze({
    selected: false,
    status: 'not selected',
    pulling: Object.freeze([]),
    cones: Object.freeze([]),
    objects: Object.freeze([]),
    collectedUnits: 0,
    cargoUnits: 0,
  });
  constructor(private readonly ship: Ship) {
    this.requires = [ship.simulation];
  }
  setWorld(cargo: LooseCargo, trace: GunTrace): void {
    if (this.#world || this.#disposed)
      throw new Error('Tractor world already installed or disposed');
    this.#world = { cargo, trace };
  }
  requestActive(value: boolean): void {
    if (this.#disposed || typeof value !== 'boolean')
      throw new Error('Invalid tractor request');
    this.#active = value;
  }
  fixedUpdate(dt: number): undefined {
    if (this.#disposed || !this.#world)
      throw new Error('Tractor is not active in a session');
    if (!Number.isFinite(dt) || dt <= 0 || dt > 1)
      throw new Error('Invalid tractor step');
    const ship = this.ship.telemetry;
    if (ship.tick <= this.#tick)
      throw new Error('Tractor requires a new committed ship step');
    this.#tick = ship.tick;
    const { cargo, trace } = this.#world;
    const pulling = new Set<string>(),
      cones: TractorCone[] = [],
      moved = new Set<string>();
    let selected = false,
      status: TractorReading['status'] = this.#active
        ? 'not selected'
        : 'docked';
    let reportingError: unknown = null;
    for (const installation of ship.mounts.selectedWeapons) {
      if (installation.equipmentId !== tractorDefinition.equipmentId) continue;
      selected = true;
      const operation = ship.mounts.installations.find(
        (i) => i.installationId === installation.installationId,
      )!.operation;
      status = ['idle', 'operating', 'limited'].includes(operation.state)
        ? 'ready'
        : (operation.state as TractorReading['status']);
      if (!this.#active) {
        status = 'docked';
        break;
      }
      if (
        !ship.mounts.firingRequested ||
        !['operating', 'limited'].includes(operation.state) ||
        operation.outputJ <= 0
      )
        continue;
      const points = gunHardpoints[installation.slotId];
      if (!points?.length) throw new Error('Tractor hardpoint is not authored');
      const local = points.reduce(
        (sum, p) => ({
          x: sum.x + p.x / points.length,
          y: sum.y + p.y / points.length,
          z: sum.z + p.z / points.length,
        }),
        { x: 0, y: 0, z: 0 },
      );
      const offset = this.ship.body.localToWorld(local);
      const origin = Object.freeze({
        x: ship.body.positionM.x + offset.x,
        y: ship.body.positionM.y + offset.y,
        z: ship.body.positionM.z + offset.z,
      });
      const forward = Object.freeze(
        this.ship.body.localToWorld({ x: 0, y: 0, z: 1 }),
      );
      const definition = this.ship.mounts.profile.equipment.find(
        (e) => e.id === installation.equipmentId,
      )!;
      const intensity = Math.min(
        1,
        operation.outputJ /
          dt /
          (definition.operatingW * definition.outputEfficiency),
      );
      cones.push(
        Object.freeze({
          installationId: installation.installationId,
          origin,
          forward,
          intensity,
        }),
      );
      status = 'active';
      for (const object of cargo.objects) {
        if (moved.has(object.id)) continue;
        const delta = {
          x: object.position.x - origin.x,
          y: object.position.y - origin.y,
          z: object.position.z - origin.z,
        };
        const distance = Math.hypot(delta.x, delta.y, delta.z);
        const along =
          delta.x * forward.x + delta.y * forward.y + delta.z * forward.z;
        // Candidates must be in front, within axial reach and inside the side surface.
        if (
          along <= 0 ||
          along > tractorDefinition.rangeM ||
          distance * distance - along * along >
            (along * Math.tan(tractorDefinition.halfAngleRad)) ** 2
        )
          continue;
        if (trace(origin, object.position)) {
          if (!pulling.size) status = 'obstructed';
          continue;
        }
        const travel = Math.min(
          Math.max(0, distance - tractorDefinition.captureRadiusM),
          tractorDefinition.speedMps * intensity * dt,
        );
        if (travel > 0)
          cargo.move(object.id, {
            x: object.position.x - (delta.x / distance) * travel,
            y: object.position.y - (delta.y / distance) * travel,
            z: object.position.z - (delta.z / distance) * travel,
          });
        moved.add(object.id);
        if (distance - travel > tractorDefinition.captureRadiusM + 1e-8) {
          pulling.add(object.id);
          status = 'pulling';
          continue;
        }
        if (!ship.cargo.link.accessible) {
          status = 'cargo unavailable';
          continue;
        }
        const result = cargo.collect(object.id, this.ship.cargoLink.pocketId);
        this.#collected += result.units;
        if (!result.units) status = 'stock blocked';
        if (result.reportingError) {
          reportingError = result.reportingError;
          break;
        }
      }
      if (reportingError) break;
    }
    this.#reading = Object.freeze({
      selected,
      status,
      pulling: Object.freeze([...pulling]),
      cones: Object.freeze(cones),
      objects: cargo.objects,
      collectedUnits: this.#collected,
      cargoUnits: Object.values(
        this.ship.production.inventory(this.ship.cargoLink.pocketId).summary()
          .quantities,
      ).reduce((sum, quantity) => sum + quantity, 0),
    });
    if (reportingError)
      throw new AggregateError(
        [reportingError],
        'Cargo collected and committed; inventory observer reporting failed',
      );
    return undefined;
  }
  get telemetry(): TractorReading {
    return this.#reading;
  }
  dispose(): undefined {
    this.#disposed = true;
    this.#world = null;
    return undefined;
  }
}
