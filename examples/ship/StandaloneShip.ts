import { Ship } from '../../games/farwake/ship/Ship.js';
import type {
  ShipProfile,
  ShipInitialState,
} from '../../games/farwake/ship/ShipProfiles.js';
import type { NavigationContact } from '../../games/farwake/ship/ShipNavigation.js';
import { ProductionRuntime } from '../../games/farwake/production/ProductionRuntime.js';

/** Isolated testbed host. The game uses FarwakeSession; core Ship borrows an
 * economic authority and never constructs or advances it. This fixture runs a
 * single ship and one economic interval per testbed step. */
export class StandaloneShip extends Ship {
  readonly productionRuntime: ProductionRuntime;
  constructor(
    profile: Readonly<ShipProfile>,
    initial: Readonly<ShipInitialState>,
    contacts: readonly NavigationContact[] = [],
  ) {
    const production = new ProductionRuntime(profile.production);
    super(profile, initial, production.simulation, contacts);
    this.productionRuntime = production;
    const unregister = production.register('testbed-ship', {
      productionCommitted: () => this.internals.productionCommitted(),
      publishProduction: () => this.publishProduction(),
    });
    this.attach({
      requires: [this.computer],
      fixedUpdate(dt) {
        production.advance(dt);
        return undefined;
      },
      dispose() {
        unregister();
        return undefined;
      },
    });
  }
}
