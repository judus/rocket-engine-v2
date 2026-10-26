import type { LooseCargo } from '../cargo/LooseCargo.js';
import type { Vec3 } from '../../../src/3d/index.js';
import type { FlightWorld } from '../world/FlightWorld.js';
import type { ProductionPort } from '../production/ProductionPort.js';
import { asteroidCombatWorld } from '../world/AsteroidHits.js';
import type { GunTrace } from '../combat/CombatWorld.js';
import { miningLaser } from './MiningDefinition.js';

interface Deposit {
  readonly total: number;
  remaining: number;
  workJ: number;
}
export interface OreFragment {
  readonly id: string;
  readonly asteroidId: string;
  readonly inventoryId: string;
  readonly position: Readonly<Vec3>;
  readonly ore: number;
}
/** Session-owned geological potential and fragment positions. Workshop alone owns
 * extracted stock. No timer, automatic collection, view lifetime or copied cargo. */
export class MiningField {
  readonly trace: GunTrace;
  #deposits = new Map<string, Deposit>();
  #fragments: Pick<OreFragment, 'id' | 'asteroidId' | 'inventoryId'>[] = [];
  #nextFragment = 1;
  constructor(
    readonly world: FlightWorld,
    private readonly production: ProductionPort,
    readonly cargo: LooseCargo,
  ) {
    const ore = production.registry.resource('ore');
    if (ore.kind !== 'material' || ore.storage === 'individual')
      throw new Error('Mining requires bulk material ore');
    for (const body of world.asteroids) {
      let hash = 2166136261;
      for (const char of body.id)
        hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
      const total =
        miningLaser.minimumDeposit + (hash % miningLaser.depositVariation);
      this.#deposits.set(body.id, { total, remaining: total, workJ: 0 });
    }
    const stationBodies: Parameters<typeof asteroidCombatWorld>[0][number][] =
      [];
    world.station?.traverse((node) => {
      if (node.mesh && node.mesh.materials.some((m) => (m.opacity ?? 1) >= 1))
        stationBodies.push({
          id: `station-occluder-${stationBodies.length}`,
          label: 'Station structure',
          node,
        });
    });
    const stationTrace = asteroidCombatWorld(stationBodies, () => {}).trace;
    this.trace = (from, to) => {
      const asteroid = world.combat.trace(from, to),
        station = stationTrace(from, to);
      return station && (!asteroid || station.fraction < asteroid.fraction)
        ? station
        : asteroid;
    };
  }
  deposit(id: string) {
    const deposit = this.#deposits.get(id);
    if (!deposit) throw new Error(`Unknown mining asteroid ${id}`);
    return Object.freeze({
      total: deposit.total,
      remaining: deposit.remaining,
      progress: deposit.workJ / miningLaser.joulesPerOre,
    });
  }
  isDeposit(id: string): boolean {
    return this.#deposits.has(id);
  }
  extract(id: string, energyJ: number, position: Readonly<Vec3>): number {
    const deposit = this.#deposits.get(id);
    if (!deposit) throw new Error(`Unknown mining asteroid ${id}`);
    if (
      !Number.isFinite(energyJ) ||
      energyJ <= 0 ||
      ![position.x, position.y, position.z].every(Number.isFinite)
    )
      throw new Error('Invalid mining work or fragment position');
    if (!this.world.combat.isAlive(id) || deposit.remaining === 0) return 0;
    const work = deposit.workJ + energyJ;
    const units = Math.min(
      deposit.remaining,
      Math.floor(
        (work + miningLaser.joulesPerOre * Number.EPSILON * 32) /
          miningLaser.joulesPerOre,
      ),
    );
    if (!units) {
      deposit.workJ = work;
      return 0;
    }
    const fragmentId = `ore-fragment-${this.#nextFragment}`;
    // Absence before creation is essential: never adopt foreign/post-error stock.
    if (this.production.inventoryIds().includes(fragmentId))
      throw new Error(`Mining inventory already exists: ${fragmentId}`);
    let reportingError: unknown;
    try {
      this.production.createInventory({
        id: fragmentId,
        capacityPerMaterial: Number.MAX_SAFE_INTEGER,
        attachment: { objectId: fragmentId, slot: 'ore' },
        initial: { ore: units },
      });
    } catch (error) {
      if (!this.production.inventoryIds().includes(fragmentId)) throw error;
      const attachment = this.production.inventoryAttachment(fragmentId),
        stock = this.production.inventory(fragmentId).summary();
      if (
        attachment?.objectId !== fragmentId ||
        attachment.slot !== 'ore' ||
        stock.quantities.ore !== units ||
        Object.entries(stock.quantities).some(
          ([resource, quantity]) => resource !== 'ore' && quantity !== 0,
        )
      )
        throw error;
      reportingError = error;
    }
    deposit.remaining -= units;
    deposit.workJ =
      deposit.remaining > 0
        ? Math.max(0, work - units * miningLaser.joulesPerOre)
        : 0;
    this.#nextFragment++;
    const positionInSpace = {
      x: position.x + Math.cos(this.#nextFragment * 2.399963229728653) * 1.5,
      y: position.y + Math.sin(this.#nextFragment * 2.399963229728653) * 1.5,
      z: position.z,
    };
    this.cargo.register(fragmentId, 'Ore fragment', positionInSpace);
    this.#fragments.push(
      Object.freeze({
        id: fragmentId,
        asteroidId: id,
        inventoryId: fragmentId,
      }),
    );
    if (reportingError)
      throw new AggregateError(
        [reportingError],
        'Ore extracted and committed; inventory observer reporting failed',
      );
    return units;
  }
  get fragments(): readonly OreFragment[] {
    const live = new Map(
      this.cargo.objects.map((object) => [object.id, object]),
    );
    const fragments: OreFragment[] = [];
    for (const fragment of this.#fragments) {
      const object = live.get(fragment.id);
      if (object && object.quantities.ore! > 0)
        fragments.push(
          Object.freeze({
            ...fragment,
            position: object.position,
            ore: object.quantities.ore!,
          }),
        );
    }
    return Object.freeze(fragments);
  }

  get extractedUnits(): number {
    return [...this.#deposits.values()].reduce(
      (sum, d) => sum + d.total - d.remaining,
      0,
    );
  }
}
