import { matrixPoint } from '../../../src/3d/index.js';
import type { Node3D } from '../../../src/3d/index.js';
import type { NavigationContact } from '../ship/ShipNavigation.js';
import { asteroidCombatWorld } from './AsteroidHits.js';
import type { AsteroidBody } from './AsteroidHits.js';

/** Retained world composition. Cockpit views borrow its geometry and read combat state.
 * Collision geometry is baked once; repainting never creates or resets gameplay. */
export class FlightWorld {
  readonly combat: ReturnType<typeof asteroidCombatWorld>;
  #contacts: readonly NavigationContact[];
  constructor(
    readonly field: Node3D,
    readonly station: Node3D | null,
    readonly asteroids: readonly AsteroidBody[],
    stationContacts: readonly NavigationContact[],
    navigationIds: readonly string[],
    contactsChanged: (contacts: readonly NavigationContact[]) => void,
  ) {
    const byId = new Map(asteroids.map((a) => [a.id, a]));
    if (byId.size !== asteroids.length)
      throw new Error('Duplicate asteroid identity');
    if (
      asteroids.length !== field.children.length ||
      asteroids.some((a) => a.node.parent !== field)
    )
      throw new Error('Asteroid records must cover the field');
    this.#contacts = Object.freeze([
      ...stationContacts,
      ...navigationIds.map((id) => {
        const body = byId.get(id);
        if (!body) throw new Error(`Unknown navigation asteroid ${id}`);
        return {
          id,
          label: body.label,
          positionM: matrixPoint(body.node.worldMatrix(), { x: 0, y: 0, z: 0 }),
          arrivalRadiusM: 100,
        };
      }),
    ]);
    const permanent = new Set(stationContacts.map((c) => c.id));
    this.combat = asteroidCombatWorld(asteroids, () => {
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
  label(id: string): string {
    const body = this.asteroids.find((a) => a.id === id);
    if (!body) throw new Error(`Unknown asteroid ${id}`);
    return body.label;
  }
  get contacts(): readonly NavigationContact[] {
    return this.#contacts;
  }
}
