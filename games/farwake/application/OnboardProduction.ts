import type { Ship } from '../ship/Ship.js';
import type { InternalReading } from '../ship/ShipInternals.js';

export type ProductionRoom = 'fabricator' | 'refinery';
const definitions = {
  fabricator: 'fabricator-starter',
  refinery: 'refinery-starter',
} as const;

/** Starting provisions for the current playable ship, applied once at launch.
 * Mining/collection will supply these same inventories in a later slice. */
export const onboardProvisions = [
  {
    room: 'fabricator',
    stock: { alloy: 8 },
    worker: null,
    enabled: false,
  },
  { room: 'refinery', stock: { ore: 12 }, worker: 'engineer-a', enabled: true },
] as const;

export class OnboardProduction {
  constructor(private readonly ship: Ship) {}
  private installation(room: ProductionRoom): Readonly<InternalReading> {
    const installation = this.ship.telemetry.internals.installations.find(
      (i) => i.definitionId === definitions[room],
    );
    if (!installation?.facility || !installation.inventory)
      throw new Error(`Missing onboard ${room}`);
    return installation;
  }
  read(room: ProductionRoom) {
    const installation = this.installation(room);
    const facility = installation.facility!;
    const definition = this.ship.production.registry.facility(
      facility.definitionId,
    );
    const inventory = this.ship.production.inventory(
      installation.inventory!.id,
    );
    const other = this.installation(
      room === 'fabricator' ? 'refinery' : 'fabricator',
    );
    return {
      installation,
      automatic: definition.category === 'refining',
      workers: this.ship.internals.profile.workers,
      resources: this.ship.production.registry.resources,
      recipes: definition.recipes.map((id) => {
        const recipe = this.ship.production.registry.recipe(id);
        const job = facility.jobs.find((j) => j.recipeId === id)!;
        return {
          recipe,
          job,
          available: Object.fromEntries(
            Object.keys(recipe.inputs).map((resource) => [
              resource,
              inventory.available(resource),
            ]),
          ),
        };
      }),
      other,
      receipt: this.ship.telemetry.internals.commands.at(-1)?.message ?? '',
    };
  }
  selectRecipe(room: ProductionRoom, recipeId: string | null): void {
    const i = this.installation(room);
    this.ship.internals.selectRecipe(i.slotId, recipeId, i.installationId);
  }
  setEnabled(room: ProductionRoom, enabled: boolean): void {
    const i = this.installation(room);
    this.ship.internals.requestEnabled(i.slotId, enabled, i.installationId);
  }
  assignWorker(room: ProductionRoom, workerId: string | null): void {
    this.ship.internals.assignWorker(this.installation(room).slotId, workerId);
  }
  transfer(
    from: ProductionRoom,
    to: ProductionRoom,
    resource: string,
    quantity: number,
  ): void {
    if (from === to)
      throw new Error('Transfer needs two different installations');
    this.ship.internals.transfer(
      this.installation(from).slotId,
      this.installation(to).slotId,
      resource,
      quantity,
    );
  }
}

/** Bootstrap commands are committed by the next session step, never by a room. */
export function provisionOnboardProduction(ship: Ship): void {
  const production = new OnboardProduction(ship);
  // Preflight the complete authored loadout before queuing any stock commands.
  for (const provision of onboardProvisions) {
    const { installation } = production.read(provision.room);
    if (
      Object.values(installation.inventory!.quantities).some((n) => n !== 0) ||
      (provision.worker !== null &&
        !ship.internals.profile.workers.some((w) => w.id === provision.worker))
    )
      throw new Error(
        'Starting onboard provisions require empty inventories and authored operators',
      );
  }
  for (const provision of onboardProvisions) {
    const { installation } = production.read(provision.room);
    for (const [resource, quantity] of Object.entries(provision.stock))
      ship.internals.supply(installation.slotId, resource, quantity);
    production.assignWorker(provision.room, provision.worker);
    production.setEnabled(provision.room, provision.enabled);
  }
}
