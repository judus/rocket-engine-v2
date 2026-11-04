/** A live control binding. Releasing it must neutralize retained movement and input. */
export interface ControlBinding {
  fixedUpdate(): void;
  dispose(): void;
}

/** Explicit local-player ownership, independent of device, dimensionality and movement model.
 * Each player owns at most one target; each target belongs to at most one player.
 * acquire must validate before side effects and clean up if acquisition fails.
 * No input is dispatched to a prepared binding until ownership is committed.
 */
export class PlayerControls<T extends object> {
  #players = new Map<string, { target: T; binding: ControlBinding }>();
  #disposed = false;
  constructor(
    readonly acquire: (target: T, player: string) => ControlBinding,
  ) {}

  target(player: string): T | undefined {
    return this.#players.get(player)?.target;
  }
  playerOf(target: T): string | undefined {
    for (const [player, entry] of this.#players)
      if (entry.target === target) return player;
    return undefined;
  }
  isControlled(target: T): boolean {
    return this.playerOf(target) !== undefined;
  }
  control(player: string, target: T | null): void {
    if (this.#disposed) throw new Error('Player controls are disposed');
    if (!player.trim() || player !== player.trim())
      throw new Error('Player ID must be non-empty and unpadded');
    const previous = this.#players.get(player);
    if (previous?.target === target) return;
    if (target && this.isControlled(target))
      throw new Error('Target is already controlled by another player');
    const binding = target ? this.acquire(target, player) : undefined;
    this.#players.delete(player);
    try {
      previous?.binding.dispose();
    } catch (error) {
      try {
        binding?.dispose();
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Control release failed',
        );
      }
      throw error;
    }
    if (target && binding) this.#players.set(player, { target, binding });
  }
  fixedUpdate(): void {
    if (this.#disposed) throw new Error('Player controls are disposed');
    for (const { binding } of this.#players.values()) binding.fixedUpdate();
  }
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    const entries = [...this.#players.values()];
    this.#players.clear();
    const errors: unknown[] = [];
    for (const { binding } of entries)
      try {
        binding.dispose();
      } catch (error) {
        errors.push(error);
      }
    if (errors.length)
      throw new AggregateError(errors, 'Control release failed');
  }
}
