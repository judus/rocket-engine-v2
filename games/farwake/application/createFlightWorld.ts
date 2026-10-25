import type { Node3D } from '../../../src/3d/index.js';
import type { NavigationContact } from '../ship/ShipNavigation.js';
import { FlightWorld } from '../world/FlightWorld.js';
import { clearStationField } from '../world/StationClearance.js';

/** IDs are assigned to generation records before clearance removes excluded bodies.
 * The generator's authored names survive render order changes. One binding serves
 * collision, navigation and presentation; later visual replacements retain its ID. */
export function createFlightWorld(
  field: Node3D,
  seed: number,
  station: Node3D | null,
  contacts: readonly NavigationContact[],
  changed: (contacts: readonly NavigationContact[]) => void,
) {
  const generated = field.children.map((node, index) => ({
    id: `asteroid-${seed}-${node.name}`,
    label: `Asteroid ${String(index + 1).padStart(2, '0')}`,
    node,
  }));
  if (station) clearStationField(field, station);
  const asteroids = generated.filter((body) => body.node.parent === field);
  return new FlightWorld(
    field,
    station,
    asteroids,
    contacts,
    asteroids.slice(0, 12).map((body) => body.id),
    changed,
  );
}
