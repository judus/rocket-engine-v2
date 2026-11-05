import type { ActionContext, InputPreset } from './ActionContext.js';
import type { Input, InputTarget, ViewInput } from './Input.js';
import type { Scene } from './types.js';

/** Independent local-player action contexts. Action names can be identical across players;
 * bindings belong to the player, not the controlled entity. A shared keyboard is supported
 * by binding every context to the same viewport. Only the first context shows activation UI.
 * Game-global actions should remain in a separate context. Dispose with the game session.
 */
export class PlayerInputs {
  #contexts = new Map<string, ActionContext>();
  #disposed = false;
  #bound = false;
  constructor(
    readonly input: Input,
    readonly scene: Scene,
  ) {}
  add(player: string, preset: InputPreset): ActionContext {
    if (this.#disposed) throw new Error('Player inputs are disposed');
    if (
      !player.trim() ||
      player !== player.trim() ||
      this.#contexts.has(player)
    )
      throw new Error('Invalid or duplicate player ID');
    if (this.#bound) throw new Error('Cannot add players after binding');
    const context = this.input.actions(this.scene);
    try {
      context.use(preset);
    } catch (error) {
      context.dispose();
      throw error;
    }
    this.#contexts.set(player, context);
    return context;
  }
  get(player: string): ActionContext {
    if (this.#disposed) throw new Error('Player inputs are disposed');
    const context = this.#contexts.get(player);
    if (!context) throw new Error(`Unknown player: ${player}`);
    return context;
  }
  bind<T extends InputTarget>(view: T, feedback = true) {
    if (this.#disposed) throw new Error('Player inputs are disposed');
    if (
      this.#bound ||
      [...this.#contexts.values()].some((c) => c.scope.views.length)
    )
      throw new Error('Player inputs are already bound');
    if (view.disposed || view.scene !== this.scene)
      throw new Error('Player input view must be live and belong to the scene');
    const bindings = new Map<string, ViewInput<T>>();
    for (const [id, context] of this.#contexts) {
      bindings.set(id, context.bind(view, { feedback }));
      feedback = false;
    }
    this.#bound = true;
    return bindings;
  }
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    const contexts = [...this.#contexts.values()];
    this.#contexts.clear();
    const errors: unknown[] = [];
    for (const context of contexts) {
      try {
        context.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length)
      throw new AggregateError(errors, 'Player input cleanup failed');
  }
}
