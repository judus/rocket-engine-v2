import type { AnimationPlayer } from './AnimationPlayer.js';
import type { Atlas } from './atlas.js';
import {
  drawSprite,
  getSpriteBounds,
  validateSpriteImage,
} from './canvas2d.js';
import type { SpriteSources } from './canvas2d.js';
import { Node2D } from '../Node2D.js';
import type { Assets, ImageLease } from '../Assets.js';
import type { Point } from '../types.js';
import type { Bounds2D, SpatialIndex } from '../SpatialIndex.js';
import { SpriteClock, type SpriteOptions } from './SpriteClock.js';
import {
  spriteWorldBounds,
  containsRect,
  drawSpriteDebug,
} from './spriteGeometry.js';
export type { SpriteOptions } from './SpriteClock.js';
/** Optional Canvas binding. Node owns player; a supplied ready image is borrowed. */
export class Sprite2D {
  readonly node: Node2D;
  readonly player: AnimationPlayer;
  readonly flips = { flipX: false, flipY: false };
  #draws = 0;
  #image: SpriteSources | undefined;
  #clock: SpriteClock;
  constructor(
    atlas: Atlas,
    image: SpriteSources,
    clip: string,
    options: SpriteOptions = {},
  ) {
    validateSpriteImage(atlas, image);
    this.#clock = new SpriteClock(atlas, clip, options);
    this.player = this.#clock.player;
    this.#image = image;
    const debugBounds = options.debugBounds === true;
    this.node = new Node2D({
      draw: (ctx) => {
        const frame = this.player.snapshot;
        if (!frame || !this.#image) return;
        this.#draws++;
        ctx.imageSmoothingEnabled = false;
        drawSprite(ctx, this.#image, frame, this.flips);
        if (debugBounds)
          drawSpriteDebug(ctx, getSpriteBounds(frame, this.flips));
      },
    });
    this.node.attach({
      update: (dt) => {
        this.#clock.update(dt, this);
      },
      dispose: () => {
        this.#clock.dispose();
        this.#image = undefined;
      },
    });
  }
  get updates() {
    return this.#clock.updates;
  }
  get draws() {
    return this.#draws;
  }
  /** Only a manually clocked binding may be advanced explicitly. */
  advance(dt: number): undefined {
    this.#clock.advance(dt, this);
  }
  get localBounds() {
    const frame = this.player.snapshot;
    return this.node.disposed || !frame
      ? null
      : getSpriteBounds(frame, this.flips);
  }
  /** Axis-aligned visual envelope of all four transformed corners, not collision geometry. */
  get worldBounds(): Bounds2D | null {
    return spriteWorldBounds(this.node, this.localBounds);
  }
  contains(point: Point): boolean {
    const b = this.localBounds;
    if (!b) return false;
    try {
      const p = this.node.worldToLocal(point);
      return containsRect(b, p);
    } catch {
      return false;
    }
  }
  dispose(): undefined {
    this.node.dispose();
  }
}
/** Acquire/validate with rollback. This binding owns exactly this acquired lease. */
export async function loadSprite(
  assets: Pick<Assets, 'acquireImage'>,
  url: string | URL,
  atlas: Atlas,
  clip: string,
  options: SpriteOptions & { readonly signal?: AbortSignal } = {},
): Promise<Sprite2D> {
  let lease: ImageLease | undefined, sprite: Sprite2D | undefined;
  try {
    lease = await assets.acquireImage(
      url,
      options.signal ? { signal: options.signal } : {},
    );
    options.signal?.throwIfAborted();
    sprite = new Sprite2D(atlas, lease.image, clip, options);
    options.signal?.throwIfAborted();
    const owned = lease;
    sprite.node.attach({
      dispose: () => {
        sprite!.player.dispose();
        return owned.dispose();
      },
    });
    return sprite;
  } catch (error) {
    sprite?.dispose();
    lease?.dispose();
    throw error;
  }
}
export interface SpriteMembership {
  /** Refresh after movement/playback/flips, before querying. Draw never modifies the index. */
  refresh(): undefined;
  dispose(): undefined;
}
/** Caller owns the index; sprite removal releases membership before image/player cleanup. */
export function bindSpriteIndex<
  T extends { readonly node: Node2D; readonly worldBounds: Bounds2D | null },
>(sprite: T, index: SpatialIndex<T>, id: string): SpriteMembership {
  if (sprite.node.disposed || !sprite.worldBounds)
    throw new Error('Sprite must have live invertible bounds before indexing');
  index.insert(id, sprite.worldBounds, sprite);
  let present = true,
    disposed = false;
  const membership: SpriteMembership = {
    refresh() {
      if (disposed) return;
      const b = sprite.worldBounds;
      if (!b) {
        if (present) index.remove(id);
        present = false;
      } else if (present) index.update(id, b);
      else {
        index.insert(id, b, sprite);
        present = true;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (present) index.remove(id);
      present = false;
    },
  };
  sprite.node.attach({ dispose: () => membership.dispose() });
  return membership;
}
