import { Node2D, type NodeOptions } from '../Node2D.js';
import {
  TopDownControl,
  TopDownMotion,
  type TopDownControlOptions,
  type TopDownMotionOptions,
} from './TopDownControl.js';

export type TopDownInputOptions = Omit<
  TopDownControlOptions,
  keyof TopDownMotionOptions
>;
/** A named scene node exposing movement intent independently of its input source.
 * Configure once after resolving the actor's body/animation. Scripts call move/stop;
 * a player ownership registry acquires bindInput() and disposes that binding on release.
 * While controlled, scripts must not compete for movement intent. Visibility is visual only.
 */
export class TopDownController extends Node2D {
  #motion: TopDownMotion | undefined;
  #controlled = false;
  #cleanup: (() => void) | undefined;
  constructor(options: NodeOptions = {}) {
    super(options);
  }
  configure(options: TopDownMotionOptions, cleanup?: () => void): void {
    if (this.disposed || this.#motion)
      throw new Error('Controller is disposed or already configured');
    this.#motion = new TopDownMotion(options);
    this.#cleanup = cleanup ?? (() => this.#motion?.stop());
  }
  get isControlled(): boolean {
    return this.#controlled;
  }
  move(
    x: number,
    y: number,
    run = false,
    look?: Readonly<{ x: number; y: number }>,
  ): void {
    if (this.#controlled)
      throw new Error(
        'Player owns this controller; release control before issuing scripted movement',
      );
    this.#live().move(x, y, run, look);
  }
  stop(): void {
    this.move(0, 0);
  }
  bindInput(options: TopDownInputOptions) {
    const motion = this.#live();
    if (this.#controlled) throw new Error('Controller already has a player');
    const input = new TopDownControl({ ...motion.options, ...options }, motion);
    this.#controlled = true;
    let active = true;
    return {
      fixedUpdate: () => {
        if (!active || this.disposed)
          throw new Error('Control binding is disposed');
        input.fixedUpdate();
      },
      dispose: () => {
        if (!active) return;
        active = false;
        this.#controlled = false;
        if (!this.disposed) input.release();
      },
    };
  }
  override dispose(): undefined {
    if (this.disposed) return;
    const errors: unknown[] = [];
    try {
      this.#cleanup?.();
    } catch (error) {
      errors.push(error);
    }
    this.#cleanup = undefined;
    this.#motion = undefined;
    this.#controlled = false;
    try {
      super.dispose();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length)
      throw new AggregateError(errors, 'Controller cleanup failed');
  }
  #live(): TopDownMotion {
    if (this.disposed || !this.#motion)
      throw new Error('Controller is not configured or is disposed');
    return this.#motion;
  }
}
