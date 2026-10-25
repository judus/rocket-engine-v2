import type { Node3D } from '../../src/3d/index.js';
import type { AsteroidBody } from '../../games/farwake/world/AsteroidHits.js';
/** Explicit identities for small collision test fixtures, not a game identity policy. */
export function asteroidBodies(field: Node3D): readonly AsteroidBody[] {
  return field.children.map((node, index) => ({
    id: `rock-${index + 1}`,
    label: `Rock ${index + 1}`,
    node,
  }));
}
