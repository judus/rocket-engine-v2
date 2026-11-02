import { AnimationPlayer, type Completion } from './AnimationPlayer.js';
import type { Atlas } from './atlas.js';
import { assertSynchronous, invokeSynchronous } from '../synchronous.js';
export interface SpriteOptions {
  /** scene = node update; manual = caller update boundary. Never both. */
  readonly clock?: 'scene' | 'manual';
  readonly onComplete?: (completion: Completion) => undefined;
  readonly debugBounds?: boolean;
}
/** Shared playback owner for single and layered scene bindings. */
export class SpriteClock {
  readonly player: AnimationPlayer;
  updates = 0;
  #mode: 'scene' | 'manual';
  #complete: SpriteOptions['onComplete'];
  #advancing = false;
  constructor(atlas: Atlas, clip: string, options: SpriteOptions) {
    if (
      options.clock !== undefined &&
      options.clock !== 'scene' &&
      options.clock !== 'manual'
    )
      throw new Error('Invalid sprite update owner');
    if (
      options.debugBounds !== undefined &&
      typeof options.debugBounds !== 'boolean'
    )
      throw new TypeError('debugBounds must be boolean');
    assertSynchronous(options.onComplete, 'sprite.onComplete');
    this.#mode = options.clock ?? 'scene';
    this.#complete = options.onComplete;
    this.player = new AnimationPlayer(atlas);
    try {
      this.player.play(clip);
    } catch (error) {
      this.player.dispose();
      throw error;
    }
  }
  update(dt: number, owner: object): undefined {
    if (this.#mode === 'scene') this.#tick(dt, owner);
  }
  advance(dt: number, owner: object): undefined {
    if (this.#mode !== 'manual')
      throw new Error('Scene owns sprite advancement');
    if (this.player.status !== 'disposed') this.#tick(dt, owner);
  }
  #tick(dt: number, owner: object): undefined {
    if (this.#advancing) throw new Error('Cannot advance sprite recursively');
    this.#advancing = true;
    try {
      const completion = this.player.advance(dt);
      this.updates++;
      if (completion)
        invokeSynchronous(
          this.#complete,
          owner,
          [completion],
          'sprite.onComplete',
        );
    } finally {
      this.#advancing = false;
    }
  }
  dispose(): undefined {
    this.player.dispose();
    this.#complete = undefined;
  }
}
