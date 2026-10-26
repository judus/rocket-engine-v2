import { LooseCargo } from '../cargo/LooseCargo.js';
import { ShipMining } from '../mining/ShipMining.js';
import { ShipTractor } from '../cargo/ShipTractor.js';
import { MiningField } from '../mining/MiningField.js';
import type { Configuration } from 'production-workshop';
import type { FixedFrame } from '../../../src/index.js';
import type { ShipProfile, ShipInitialState } from '../ship/ShipProfiles.js';
import { numberIn } from '../ship/ShipProfiles.js';
import { Ship } from '../ship/Ship.js';
import { ShipGunfire } from '../combat/ShipGunfire.js';
import type { AimProjection } from '../combat/AimProjection.js';
import type { FlightWorld } from '../world/FlightWorld.js';
import { ProductionRuntime } from '../production/ProductionRuntime.js';

export type SessionMode =
  'piloted' | 'unpiloted' | 'cinematic' | 'berthed' | 'paused';
export function sessionMode(route: string | null): SessionMode {
  if (route === 'flight') return 'piloted';
  if (route === 'docking') return 'cinematic';
  if (route === 'station') return 'berthed';
  if (route?.startsWith('aboard:')) return 'unpiloted';
  return 'paused';
}
/** Lifetime and fixed-clock owner. Views borrow ship/world/economy; scenes choose
 * an explicit mode. No wall-clock timers, offline catch-up or UI dependencies. */
export class FarwakeSession {
  readonly economy: ProductionRuntime;
  readonly ship: Ship;
  readonly gunfire: ShipGunfire;
  readonly mining: ShipMining;
  readonly looseCargo: LooseCargo;
  readonly tractor: ShipTractor;
  #world: FlightWorld | null = null;
  #projection: AimProjection | null = null;
  #disposed = false;
  #lastTick = 0;
  #releaseWorld: (() => void) | null = null;
  #unregister: () => void;
  constructor(
    profile: Readonly<ShipProfile>,
    initial: Readonly<ShipInitialState>,
    production: Readonly<Configuration>,
  ) {
    this.economy = new ProductionRuntime(production);
    this.looseCargo = new LooseCargo(this.economy.simulation);
    this.ship = new Ship(profile, initial, this.economy.simulation);
    try {
      // The pocket is session stock. CargoLink retains only its identity/access state.
      this.economy.simulation.createInventory({
        id: this.ship.cargoLink.pocketId,
        attachment: { objectId: this.ship.cargoLink.pocketId, slot: 'stock' },
        capacityPerMaterial: Number.MAX_SAFE_INTEGER,
        rules: {
          accepts: production.resources
            .filter((r) => r.kind === 'material')
            .map((r) => r.id),
        },
      });
      this.gunfire = this.ship.attach(new ShipGunfire(this.ship));
      this.mining = this.ship.attach(new ShipMining(this.ship, this.gunfire));
      this.tractor = this.ship.attach(new ShipTractor(this.ship));
      this.#unregister = this.economy.register('player-ship', {
        productionCommitted: () => this.ship.internals.productionCommitted(),
        publishProduction: () => this.ship.publishProduction(),
      });
    } catch (error) {
      this.ship.dispose();
      throw error;
    }
  }
  installWorld(world: FlightWorld, release: () => void): void {
    if (this.#disposed || this.#world)
      throw new Error('Session world already installed or disposed');
    if (!world.contacts.length)
      throw new Error('Session world needs a navigation contact');
    const miningField = new MiningField(
      world,
      this.economy.simulation,
      this.looseCargo,
    );
    this.mining.setField(miningField);
    this.tractor.setWorld(this.looseCargo, miningField.trace);
    this.#world = world;
    this.#releaseWorld = release;
    this.gunfire.setWorld(world.combat, (point) => {
      if (!this.#projection)
        throw new Error('Session aiming projection is not configured');
      return this.#projection(point);
    });
    this.ship.navigation.setContacts(world.contacts);
    this.ship.navigation.selectDestination(world.contacts[0]!.id);
  }
  setAimProjection(projection: AimProjection): void {
    if (this.#disposed || typeof projection !== 'function')
      throw new Error('Invalid session aiming projection');
    this.#projection = projection;
  }
  get world(): FlightWorld {
    if (!this.#world) throw new Error('Session world is not installed');
    return this.#world;
  }
  step(dt: number, frame: FixedFrame, mode: SessionMode): void {
    if (this.#disposed) throw new Error('Session disposed');
    numberIn('Session delta', dt, 1e-6, 1);
    if (
      !Number.isSafeInteger(frame.tick) ||
      frame.tick <= this.#lastTick ||
      frame.dt !== dt
    )
      throw new Error('Session step must have a new fixed tick');
    if (
      !['piloted', 'unpiloted', 'cinematic', 'berthed', 'paused'].includes(mode)
    )
      throw new Error('Invalid session mode');
    if (mode === 'paused') {
      this.#lastTick = frame.tick;
      return;
    }
    if (!this.#world || !this.#projection)
      throw new Error(
        'Session requires world and aiming calibration before stepping',
      );
    this.#lastTick = frame.tick;
    if (mode !== 'piloted') {
      this.ship.control.clear();
      this.ship.mounts.requestFiring(false);
    }
    const hold =
      mode === 'cinematic' || mode === 'berthed'
        ? this.ship.body.telemetry
        : null;
    this.tractor.requestActive(mode === 'piloted' || mode === 'unpiloted');
    this.ship.fixedUpdate(dt, frame);
    if (hold) this.ship.simulation.relocate(hold);
    this.economy.advance(dt);
  }
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#unregister();
    const errors: unknown[] = [];
    try {
      this.ship.dispose();
    } catch (error) {
      errors.push(error);
    }
    try {
      this.#releaseWorld?.();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length)
      throw new AggregateError(errors, 'Session disposal failed');
  }
}
