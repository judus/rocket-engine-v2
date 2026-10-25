import { matrixPoint } from '../../../src/3d/index.js';
import type { Node3D } from '../../../src/3d/index.js';
import type { NavigationContact } from '../ship/ShipNavigation.js';
import { asteroidCombatWorld } from './AsteroidHits.js';
import { clearStationField } from './StationClearance.js';

/** Retained world composition. Cockpit views borrow its geometry and read combat state.
 * Collision geometry is baked once; repainting never creates or resets gameplay. */
export class FlightWorld {
  readonly combat: ReturnType<typeof asteroidCombatWorld>;
  #contacts: readonly NavigationContact[];
  constructor(
    readonly field: Node3D,
    readonly station: Node3D | null,
    stationContacts: readonly NavigationContact[],
    contactsChanged: (contacts: readonly NavigationContact[]) => void,
  ) {
    if (station) clearStationField(field, station);
    this.#contacts = Object.freeze([
      ...stationContacts,
      ...field.children.slice(0, 12).map((node, index) => ({
        id: `rock-${index + 1}`,
        label: `Asteroid ${String(index + 1).padStart(2, '0')}`,
        positionM: matrixPoint(node.worldMatrix(), { x: 0, y: 0, z: 0 }),
        arrivalRadiusM: 100,
      })),
    ]);
    const permanent = new Set(stationContacts.map((c) => c.id));
    this.combat = asteroidCombatWorld(field, () => {
      this.#contacts = Object.freeze(
        this.#contacts.filter(
          (contact) =>
            permanent.has(contact.id) || this.combat.isAlive(contact.id),
        ),
      );
      contactsChanged(this.#contacts);
    });
    contactsChanged(this.#contacts);
  }
  get contacts(): readonly NavigationContact[] {
    return this.#contacts;
  }
}
