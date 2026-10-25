import type { ProductionPort } from './ProductionPort.js';
import { Simulation } from 'production-workshop';
import type { Configuration } from 'production-workshop';

export interface ProductionParticipant {
  productionCommitted(): void;
  publishProduction(): void;
}
/** One economic authority and clock per session. Adapters supply operating gates
 * before advance; notifications never create stock or own another timer. */
export class ProductionRuntime {
  readonly simulation: ProductionPort;
  readonly #clock: Simulation;
  #participants = new Map<string, ProductionParticipant>();
  #advancing = false;
  constructor(configuration: Readonly<Configuration>) {
    this.#clock = new Simulation(configuration);
    this.simulation = this.#clock;
  }
  register(id: string, participant: ProductionParticipant): () => void {
    if (!id || this.#participants.has(id) || this.#advancing)
      throw new Error('Invalid production participant registration');
    this.#participants.set(id, participant);
    return () => {
      if (this.#advancing)
        throw new Error('Cannot unregister during production advance');
      this.#participants.delete(id);
    };
  }
  advance(dt: number): void {
    if (this.#advancing) throw new Error('Production advance is not reentrant');
    const tick = this.simulation.summary().tick;
    this.#advancing = true;
    const errors: unknown[] = [];
    try {
      this.#clock.advance(dt);
    } catch (error) {
      errors.push(error);
    }
    // Observer errors may be reported after a committed tick. Settle that tick
    // exactly once and surface the error; never retry the economic operation.
    const committed = this.simulation.summary().tick > tick;
    try {
      for (const participant of this.#participants.values()) {
        try {
          if (committed) participant.productionCommitted();
        } catch (error) {
          errors.push(error);
        }
        try {
          participant.publishProduction();
        } catch (error) {
          errors.push(error);
        }
      }
    } finally {
      this.#advancing = false;
    }
    if (errors.length)
      throw new AggregateError(
        errors,
        'Production advance or committed reporting failed',
      );
  }
}
