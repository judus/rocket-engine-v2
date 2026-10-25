import type { Simulation } from 'production-workshop';

/** Inventory/facility commands and readings without clock authority.
 * Ships, sites and UI cannot advance economic time through this contract. */
export type ProductionPort = Omit<Simulation, 'advance' | 'advanceTicks'>;
