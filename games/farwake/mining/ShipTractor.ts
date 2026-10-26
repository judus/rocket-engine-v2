import type { Behavior } from '../../../src/index.js';
import type { Vec3 } from '../../../src/3d/index.js';
import type { Ship } from '../ship/Ship.js';
import type { MiningField, OreFragment } from './MiningField.js';
import type { ShipMining } from './ShipMining.js';

export const tractorDefinition = Object.freeze({
  rangeM: 750,
  captureRadiusM: 15,
  speedMps: 100,
});
export interface TractorReading {
  readonly status:
    | 'ready'
    | 'pulling'
    | 'cargo unavailable'
    | 'docked'
    | 'obstructed'
    | 'stock blocked';
  readonly pulling: readonly string[];
  readonly intake: Readonly<Vec3>;
  readonly fragments: readonly OreFragment[];
  readonly collectedUnits: number;
  readonly cargoOre: number;
}
/** Automatic pickup is a service of the powered Cargo Link. Workshop transfers
 * the stock atomically; the field owns positions and the session owns time. */
export class ShipTractor implements Behavior {
  readonly requires: readonly Behavior[];
  #field: MiningField | null = null;
  #active = true;
  #tick = 0;
  #disposed = false;
  #collected = 0;
  #reading: TractorReading = Object.freeze({
    status: 'ready',
    pulling: Object.freeze([]),
    intake: Object.freeze({ x: 0, y: 0, z: 0 }),
    fragments: Object.freeze([]),
    collectedUnits: 0,
    cargoOre: 0,
  });
  constructor(
    private readonly ship: Ship,
    mining: ShipMining,
  ) {
    this.requires = [ship.simulation, mining];
  }
  setField(field: MiningField): void {
    if (this.#field || this.#disposed)
      throw new Error('Tractor field already installed or disposed');
    this.#field = field;
  }
  requestActive(value: boolean): void {
    if (this.#disposed || typeof value !== 'boolean')
      throw new Error('Invalid tractor request');
    this.#active = value;
  }
  fixedUpdate(dt: number): undefined {
    if (this.#disposed || !this.#field)
      throw new Error('Tractor is not active in a session');
    if (!Number.isFinite(dt) || dt <= 0 || dt > 1)
      throw new Error('Invalid tractor step');
    const ship = this.ship.telemetry;
    if (ship.tick <= this.#tick)
      throw new Error('Tractor requires a new committed ship step');
    this.#tick = ship.tick;
    const field = this.#field,
      production = this.ship.production;
    const offset = this.ship.body.localToWorld({ x: 0, y: 0, z: 4 });
    const intake = Object.freeze({
      x: ship.body.positionM.x + offset.x,
      y: ship.body.positionM.y + offset.y,
      z: ship.body.positionM.z + offset.z,
    });
    const service =
      this.#active &&
      ship.cargo.link.accessible &&
      ['online', 'damaged'].includes(ship.cargo.state);
    let status: TractorReading['status'] = !this.#active
      ? 'docked'
      : !service
        ? 'cargo unavailable'
        : 'ready';
    const pulling: string[] = [],
      errors: unknown[] = [];
    if (service)
      for (const fragment of field.fragments) {
        const delta = {
          x: intake.x - fragment.position.x,
          y: intake.y - fragment.position.y,
          z: intake.z - fragment.position.z,
        };
        const distance = Math.hypot(delta.x, delta.y, delta.z);
        if (distance > tractorDefinition.rangeM) continue;
        if (field.trace(intake, fragment.position)) {
          if (!pulling.length) status = 'obstructed';
          continue;
        }
        const available = production
          .inventory(fragment.inventoryId)
          .available('ore');
        if (!available) {
          status = 'stock blocked';
          continue;
        }
        const travel = Math.min(
          Math.max(0, distance - tractorDefinition.captureRadiusM),
          tractorDefinition.speedMps * ship.cargo.health.outputFraction * dt,
        );
        if (travel > 0)
          field.moveFragment(fragment.id, {
            x: fragment.position.x + (delta.x / distance) * travel,
            y: fragment.position.y + (delta.y / distance) * travel,
            z: fragment.position.z + (delta.z / distance) * travel,
          });
        if (distance - travel > tractorDefinition.captureRadiusM + 1e-8) {
          pulling.push(fragment.id);
          status = 'pulling';
          continue;
        }
        const destination = this.ship.cargoLink.pocketId;
        const before = production.inventory(destination).quantity('ore');
        let committed: boolean;
        try {
          committed = production.transfer(fragment.inventoryId, destination, {
            ore: available,
          });
        } catch (error) {
          // Both postconditions are required before acknowledging an observer
          // failure. Never retry a transfer which already moved the stock.
          if (
            production.inventory(fragment.inventoryId).quantity('ore') !==
              fragment.ore - available ||
            production.inventory(destination).quantity('ore') !==
              before + available
          )
            throw error;
          committed = true;
          errors.push(error);
        }
        if (committed) this.#collected += available;
        else status = 'stock blocked';
        if (errors.length) break;
      }
    this.#reading = Object.freeze({
      status,
      pulling: Object.freeze(pulling),
      intake,
      fragments: field.fragments,
      collectedUnits: this.#collected,
      cargoOre: production
        .inventory(this.ship.cargoLink.pocketId)
        .quantity('ore'),
    });
    if (errors.length)
      throw new AggregateError(
        errors,
        'Ore collected and committed; inventory observer reporting failed',
      );
    return undefined;
  }
  get telemetry(): TractorReading {
    return this.#reading;
  }
  dispose(): undefined {
    this.#disposed = true;
    this.#field = null;
    return undefined;
  }
}
