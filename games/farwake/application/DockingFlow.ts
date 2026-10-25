import { StationDocking } from '../stations/StationDocking.js';
import type { Ship } from '../ship/Ship.js';

export interface DockingPresentation {
  navigate(route: 'flight' | 'docking' | 'station'): void;
  closeDisplays(): void;
  landingState(progress: number, assigned: boolean): void;
  fade(value: number): void;
  message(value: string): void;
}
/** Application coordinator: domain clearance/pose, ship control handoff, UI effects.
 * No private clock, DOM or rendering ownership. The active scene calls step once. */
export class DockingFlow {
  constructor(
    private readonly ship: Pick<
      Ship,
      'telemetry' | 'simulation' | 'control' | 'mounts'
    >,
    readonly docking: StationDocking,
    private readonly presentation: DockingPresentation,
  ) {}
  request(route: string | null): boolean {
    if (
      route !== 'flight' ||
      !this.docking.request(
        this.ship.telemetry.body,
        this.ship.mounts.telemetry.firingRequested,
      )
    )
      return false;
    this.ship.control.clear();
    this.ship.mounts.requestFiring(false);
    this.presentation.landingState(0, true);
    this.presentation.closeDisplays();
    this.presentation.message(this.docking.message);
    this.presentation.fade(0);
    this.presentation.navigate('docking');
    return true;
  }
  depart(): void {
    this.docking.depart();
    this.presentation.message(this.docking.message);
    this.presentation.fade(1);
    this.presentation.navigate('docking');
  }
  step(dt: number): void {
    if (!['approach', 'departure'].includes(this.docking.phase)) return;
    this.ship.simulation.relocate(this.docking.update(dt));
    this.presentation.landingState(
      this.docking.liftProgress,
      this.docking.phase !== 'flight',
    );
    this.presentation.message(this.docking.message);
    this.presentation.fade(this.docking.fade);
    if (this.docking.phase === 'docked') this.presentation.navigate('station');
    else if (this.docking.phase === 'flight')
      this.presentation.navigate('flight');
  }
}
