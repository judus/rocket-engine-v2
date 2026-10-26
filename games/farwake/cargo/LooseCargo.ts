import type { Vec3 } from '../../../src/3d/index.js';
import type { ProductionPort } from '../production/ProductionPort.js';
import { profileId } from '../ship/ShipProfiles.js';

export interface LooseCargoObject {
  readonly id: string;
  readonly inventoryId: string;
  readonly label: string;
  readonly position: Readonly<Vec3>;
  readonly quantities: Readonly<Record<string, number>>;
  readonly itemIds: readonly string[];
}
type Placement = Omit<LooseCargoObject, 'quantities' | 'itemIds'>;
/** World positions refer to existing Workshop inventories. Registration neither
 * creates goods nor copies their stock; arbitrary material/item cargo is valid. */
export class LooseCargo {
  #objects = new Map<string, Placement>();
  constructor(private readonly production: ProductionPort) {}
  register(inventoryId: string, label: string, position: Readonly<Vec3>): void {
    profileId(inventoryId, 'Loose cargo inventory');
    this.production.inventory(inventoryId);
    if (this.#objects.has(inventoryId))
      throw new Error('Loose cargo already registered');
    if (typeof label !== 'string' || !label.trim() || label.length > 120)
      throw new Error('Invalid loose cargo label');
    this.validatePosition(position);
    this.#objects.set(
      inventoryId,
      Object.freeze({
        id: inventoryId,
        inventoryId,
        label,
        position: Object.freeze({ ...position }),
      }),
    );
  }
  private validatePosition(position: Readonly<Vec3>): void {
    if (![position.x, position.y, position.z].every(Number.isFinite))
      throw new Error('Invalid loose cargo position');
  }
  move(id: string, position: Readonly<Vec3>): void {
    this.validatePosition(position);
    const object = this.#objects.get(id);
    if (!object) throw new Error(`Unknown loose cargo ${id}`);
    this.#objects.set(
      id,
      Object.freeze({ ...object, position: Object.freeze({ ...position }) }),
    );
  }
  get objects(): readonly LooseCargoObject[] {
    const objects: LooseCargoObject[] = [];
    for (const placement of this.#objects.values()) {
      const inventory = this.production
        .inventory(placement.inventoryId)
        .snapshot();
      if (
        !inventory.items.length &&
        !Object.values(inventory.quantities).some((n) => n > 0)
      )
        continue;
      objects.push(
        Object.freeze({
          ...placement,
          quantities: Object.freeze({ ...inventory.quantities }),
          itemIds: Object.freeze(inventory.items.map((item) => item.id)),
        }),
      );
    }
    return Object.freeze(objects);
  }
  /** Transfer every available good together, preserving individual identities and
   * attributes. Rejected admission leaves the entire pickup in its source. */
  collect(
    id: string,
    destination: string,
  ): Readonly<{ units: number; reportingError: unknown }> {
    const object = this.#objects.get(id);
    if (!object) throw new Error(`Unknown loose cargo ${id}`);
    if (destination === object.inventoryId)
      throw new Error('Loose cargo cannot collect itself');
    const source = this.production.inventory(object.inventoryId),
      target = this.production.inventory(destination);
    const before = source.snapshot();
    const quantities = Object.fromEntries(
      Object.entries(before.quantities)
        .filter(
          ([resource]) =>
            this.production.registry.resource(resource).storage !==
            'individual',
        )
        .map(([resource]): [string, number] => [
          resource,
          source.available(resource),
        ])
        .filter(([, quantity]) => Number(quantity) > 0),
    );
    const itemIds = before.items
      .filter((item) => !before.reservedItemIds.includes(item.id))
      .map((item) => item.id);
    const units =
      Object.values(quantities).reduce((sum, quantity) => sum + quantity, 0) +
      itemIds.length;
    if (!units) return { units: 0, reportingError: null };
    const targetBefore = Object.fromEntries(
      Object.keys(quantities).map((resource) => [
        resource,
        target.quantity(resource),
      ]),
    );
    let reportingError: unknown = null;
    try {
      const result = this.production.exchange([
        {
          sourceInventoryId: object.inventoryId,
          destinationInventoryId: destination,
          quantities,
          itemIds,
        },
      ]);
      if (!result.ok) return { units: 0, reportingError: null };
    } catch (error) {
      if (
        !Object.entries(quantities).every(
          ([resource, quantity]) =>
            source.quantity(resource) ===
              before.quantities[resource]! - quantity &&
            target.quantity(resource) === targetBefore[resource]! + quantity,
        ) ||
        !itemIds.every((itemId) => !source.item(itemId) && target.item(itemId))
      )
        throw error;
      reportingError = error;
    }
    return Object.freeze({ units, reportingError });
  }
}
