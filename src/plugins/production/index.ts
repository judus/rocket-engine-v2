import { Registry, Simulation, type Configuration } from 'production-workshop';
import { ResourceType } from '../../resources/index.js';
import { RocketPlugin } from '../index.js';

/** Workshop owns the domain validation, recipe references and save format.
 * Rocket owns only the authored document envelope and its immutable lifetime.
 */
export const productionConfiguration = new ResourceType<Configuration>(
  'rocket.production.configuration',
  1,
  (data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw new Error('Expected a production configuration object');
    // Registry validates this external candidate before it becomes typed data.
    const candidate = data as Configuration;
    new Registry(candidate);
    return candidate;
  },
);

/** Install explicitly. Simulation has no background clock: the game advances it.
 * A new session always creates independent live state from the shared definition.
 * Save/restore remain Workshop's explicit APIs; no automatic save migration.
 */
export function productionPlugin(
  configurationId: string,
): RocketPlugin<Simulation> {
  return new RocketPlugin({
    id: 'rocket.production',
    resourceTypes: [productionConfiguration],
    uses: [productionConfiguration.ref(configurationId)],
    start: ({ resources }) => {
      // Workshop's Configuration API uses mutable array types; give it an owned
      // JSON copy rather than casting away the catalogue's read-only contract.
      const configuration = structuredClone(
        resources.require(productionConfiguration, configurationId).data,
      ) as Configuration;
      return new Simulation(configuration);
    },
  });
}
export { Simulation };
export type { Configuration };
