import type { Ship } from '../ship/Ship.js';
import type { InternalReading } from '../ship/ShipInternals.js';

export const productionDefinitions = {
  fabricator: 'fabricator-starter',
  refinery: 'refinery-starter',
  galley: 'galley-starter',
  'science-lab': 'science-lab-starter',
  infirmary: 'infirmary-starter',
} as const;
export type ProductionRoom = keyof typeof productionDefinitions;
export type InventoryRoom = 'fridge' | 'cargo-link';
export type StockRoom = ProductionRoom | InventoryRoom;
const definitions = {
  ...productionDefinitions,
  fridge: 'fridge-starter',
} as const;
export const isProductionRoom = (id: string | null): id is ProductionRoom =>
  id !== null && Object.hasOwn(productionDefinitions, id);
export const isInventoryRoom = (id: string | null): id is InventoryRoom =>
  id === 'fridge' || id === 'cargo-link';
export const stockRoomLabels: Readonly<Record<StockRoom, string>> = {
  fabricator: 'Fabricator',
  refinery: 'Refinery',
  galley: 'Galley',
  'science-lab': 'Science lab',
  infirmary: 'Infirmary',
  fridge: 'Fridge',
  'cargo-link': 'Cargo',
};

/** One launch grant; room visits never create stock or personnel. */
export const onboardProvisions = [
  { room: 'fabricator', stock: { alloy: 8 }, worker: null, enabled: false },
  { room: 'refinery', stock: { ore: 12 }, worker: 'engineer-a', enabled: true },
  {
    room: 'galley',
    stock: { ingredients: 8 },
    worker: 'navigator',
    enabled: false,
  },
  {
    room: 'science-lab',
    stock: { part: 3 },
    worker: 'scientist',
    enabled: false,
  },
  {
    room: 'infirmary',
    stock: { 'medical-supplies': 8 },
    worker: 'physician',
    enabled: false,
  },
] as const;
export const fridgeProvisions = { ingredients: 8, meal: 4 };
export const cargoProvisions = {
  ore: 24,
  alloy: 12,
  ingredients: 16,
  'medical-supplies': 12,
  part: 4,
};

export class OnboardProduction {
  constructor(private readonly ship: Ship) {}
  private installation(
    room: Exclude<StockRoom, 'cargo-link'>,
  ): Readonly<InternalReading> {
    const installation = this.ship.telemetry.internals.installations.find(
      (i) => i.definitionId === definitions[room],
    );
    if (!installation?.inventory) throw new Error(`Missing onboard ${room}`);
    return installation;
  }
  private inventoryId(room: StockRoom): string {
    return room === 'cargo-link'
      ? this.ship.cargoLink.pocketId
      : this.installation(room).inventory!.id;
  }
  readStock(room: StockRoom) {
    const inventory = this.ship.production.inventory(this.inventoryId(room));
    const cargo = this.ship.telemetry.cargo;
    return {
      room,
      label: stockRoomLabels[room],
      inventory: inventory.summary(),
      available: Object.fromEntries(
        this.ship.production.registry.resources.map((r) => [
          r.id,
          inventory.available(r.id),
        ]),
      ),
      resources: this.ship.production.registry.resources,
      accessible:
        room !== 'cargo-link' ||
        (cargo.link.accessible && ['online', 'damaged'].includes(cargo.state)),
      linkState: cargo.link.state,
      capacity: room === 'cargo-link' ? null : inventory.summary().capacity!,
      receipt: this.ship.telemetry.internals.commands.at(-1)?.message ?? '',
    };
  }
  destinations(from: StockRoom, resource: string) {
    return (Object.keys(stockRoomLabels) as StockRoom[])
      .filter((room) => room !== from)
      .map((room) => {
        const stock = this.readStock(room);
        const accepts = stock.inventory.rules?.accepts;
        return {
          room,
          label: stock.label,
          eligible:
            (!accepts || accepts.includes(resource)) && stock.accessible,
          canReceive:
            stock.accessible &&
            this.ship.production
              .inventory(this.inventoryId(room))
              .canDeposit({ [resource]: 1 }),
        };
      })
      .filter((destination) => destination.eligible);
  }
  read(room: ProductionRoom) {
    const installation = this.installation(room);
    if (!installation.facility)
      throw new Error(`Missing production facility for ${room}`);
    const facility = installation.facility;
    const definition = this.ship.production.registry.facility(
      facility.definitionId,
    );
    const inventory = this.ship.production.inventory(
      installation.inventory!.id,
    );
    const preferred = this.ship.internals.profile.definitions.find(
      (d) => d.id === installation.definitionId,
    )!.staffing!.specialty;
    const assignments = this.ship.telemetry.internals.installations.flatMap(
      (i) =>
        (i.facility?.workerSlots ?? []).flatMap((w) =>
          w ? [{ workerId: w.id, slotId: i.slotId, label: i.label }] : [],
        ),
    );
    const routes =
      room === 'fabricator' || room === 'refinery'
        ? ([
            {
              from: 'refinery',
              to: 'fabricator',
              resource: 'alloy',
              label: 'ROUTE ALLOY → FABRICATOR',
            },
          ] as const)
        : room === 'galley'
          ? ([
              {
                from: 'galley',
                to: 'fridge',
                resource: 'meal',
                label: 'STORE MEAL → FRIDGE',
              },
              {
                from: 'fridge',
                to: 'galley',
                resource: 'ingredients',
                label: 'LOAD INGREDIENTS ← FRIDGE',
              },
            ] as const)
          : room === 'science-lab'
            ? ([
                {
                  from: 'cargo-link',
                  to: 'science-lab',
                  resource: 'part',
                  label: 'LOAD PART ← CARGO',
                },
              ] as const)
            : ([
                {
                  from: 'cargo-link',
                  to: 'infirmary',
                  resource: 'medical-supplies',
                  label: 'LOAD SUPPLIES ← CARGO',
                },
                {
                  from: 'infirmary',
                  to: 'cargo-link',
                  resource: 'health-pack',
                  label: 'STORE HEALTH PACK → CARGO',
                },
              ] as const);
    return {
      installation,
      automatic: definition.category === 'refining',
      workers: this.ship.internals.profile.workers,
      assignments,
      preferredWorker: this.ship.internals.profile.workers.find(
        (w) => w.specialty === preferred,
      )!,
      resources: this.ship.production.registry.resources,
      materials: this.ship.production.registry.resources.filter((r) =>
        this.ship.internals.profile.definitions
          .find((d) => d.id === installation.definitionId)!
          .inventoryAccepts!.includes(r.id),
      ),
      recipes: definition.recipes.map((id) => {
        const recipe = this.ship.production.registry.recipe(id);
        return {
          recipe,
          job: facility.jobs.find((j) => j.recipeId === id)!,
          available: Object.fromEntries(
            Object.keys(recipe.inputs).map((resource) => [
              resource,
              inventory.available(resource),
            ]),
          ),
        };
      }),
      routes: routes.map((route) => ({
        ...route,
        enabled:
          this.readStock(route.from).accessible &&
          this.readStock(route.to).accessible &&
          this.ship.production
            .inventory(this.inventoryId(route.from))
            .canWithdraw({ [route.resource]: 1 }) &&
          this.ship.production
            .inventory(this.inventoryId(route.to))
            .canDeposit({ [route.resource]: 1 }),
      })),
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
  reassignWorker(room: ProductionRoom, workerId: string | null): void {
    const target = this.installation(room);
    if (
      workerId !== null &&
      !this.ship.internals.profile.workers.some((w) => w.id === workerId)
    )
      throw new Error('Unknown internal worker');
    const owner = this.ship.telemetry.internals.installations.find((i) =>
      i.facility?.workerSlots.some((w) => w?.id === workerId),
    );
    if (owner && owner.slotId !== target.slotId)
      this.ship.internals.assignWorker(owner.slotId, null);
    this.ship.internals.assignWorker(target.slotId, workerId);
  }
  transfer(
    from: StockRoom,
    to: StockRoom,
    resource: string,
    quantity: number,
  ): void {
    if (from === to)
      throw new Error('Transfer needs two different installations');
    if (from === 'cargo-link' || to === 'cargo-link') {
      const internal = from === 'cargo-link' ? to : from;
      if (internal === 'cargo-link')
        throw new Error('Cargo transfer needs an onboard endpoint');
      this.ship.internals.transferExternal(
        this.installation(internal).slotId,
        this.ship.cargoLink.pocketId,
        from === 'cargo-link' ? 'in' : 'out',
        resource,
        quantity,
        () =>
          this.ship.cargo.telemetry.link.accessible &&
          ['online', 'damaged'].includes(this.ship.cargo.telemetry.state),
      );
    } else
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
  const fridge = production.readStock('fridge');
  const cargo = production.readStock('cargo-link');
  if (
    [fridge, cargo].some((s) =>
      Object.values(s.inventory.quantities).some((n) => n !== 0),
    )
  )
    throw new Error('Starting storage provisions require empty inventories');
  if (
    !ship.production
      .inventory(fridge.inventory.id)
      .canDeposit(fridgeProvisions) ||
    !ship.production.inventory(cargo.inventory.id).canDeposit(cargoProvisions)
  )
    throw new Error('Invalid starting storage provisions');
  for (const provision of onboardProvisions) {
    const { installation } = production.read(provision.room);
    for (const [resource, quantity] of Object.entries(provision.stock))
      ship.internals.supply(installation.slotId, resource, quantity);
    production.assignWorker(provision.room, provision.worker);
    production.setEnabled(provision.room, provision.enabled);
  }
  const fridgeSlot = ship.telemetry.internals.installations.find(
    (i) => i.definitionId === 'fridge-starter',
  )!.slotId;
  for (const [resource, quantity] of Object.entries(fridgeProvisions))
    ship.internals.supply(fridgeSlot, resource, quantity);
  if (!ship.production.deposit(cargo.inventory.id, cargoProvisions))
    throw new Error('Starting cargo provisions refused');
}
