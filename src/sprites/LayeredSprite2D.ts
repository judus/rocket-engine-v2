import { Node2D } from '../Node2D.js';
import type { Assets, ImageLease } from '../Assets.js';
import type { Point } from '../types.js';
import type { Rect } from './atlas.js';
import type { AnimationPlayer } from './AnimationPlayer.js';
import { sampleLayers, type LayerSet, type LayerSnapshot } from './layers.js';
import {
  drawSprite,
  getSpriteBounds,
  validateSpriteImage,
  type SpriteSources,
  type SpriteImage,
} from './canvas2d.js';
import { SpriteClock, type SpriteOptions } from './SpriteClock.js';
import {
  spriteWorldBounds,
  containsRect,
  drawSpriteDebug,
} from './spriteGeometry.js';

export type LayerImages = Readonly<Record<string, SpriteSources>>;
function validateLayerKeys(
  set: LayerSet,
  values: Readonly<Record<string, unknown>>,
) {
  sampleLayers(set, null); // Validate the compiled metadata boundary even before playback.
  if (
    !values ||
    typeof values !== 'object' ||
    Array.isArray(values) ||
    Object.keys(values).length !== set.layers.length ||
    set.layers.some((layer) => !Object.hasOwn(values, layer.id))
  )
    throw new Error('Supply exactly one source for each declared layer');
}
function readyImages(set: LayerSet, images: LayerImages): LayerImages {
  validateLayerKeys(set, images);
  const copy: Record<string, SpriteSources> = Object.create(null) as Record<
    string,
    SpriteSources
  >;
  for (const layer of set.layers) {
    const image = images[layer.id]!;
    validateSpriteImage(layer.atlas, image);
    copy[layer.id] = image;
  }
  return Object.freeze(copy);
}

/** One node and one clock. Layer images are borrowed; the caller owns their lifetime. */
export class LayeredSprite2D {
  readonly node: Node2D;
  readonly player: AnimationPlayer;
  readonly flips = { flipX: false, flipY: false };
  #clock: SpriteClock;
  #set: LayerSet | null;
  #images: LayerImages | null;
  #hidden = new Set<string>();
  #draws = 0;
  constructor(
    set: LayerSet,
    images: LayerImages,
    clip: string,
    options: SpriteOptions = {},
  ) {
    this.#images = readyImages(set, images);
    this.#set = set;
    this.#clock = new SpriteClock(set.timeline, clip, options);
    this.player = this.#clock.player;
    const debugBounds = options.debugBounds === true;
    this.node = new Node2D({
      draw: (ctx) => {
        const snapshot = this.snapshot;
        if (!snapshot) return;
        this.#draws++;
        ctx.imageSmoothingEnabled = false;
        for (const layer of snapshot.layers) {
          drawSprite(ctx, this.#images![layer.id]!, layer.frame, this.flips);
          if (debugBounds)
            drawSpriteDebug(ctx, getSpriteBounds(layer.frame, this.flips));
        }
      },
    });
    this.node.attach({
      update: (dt) => this.#clock.update(dt, this),
      dispose: () => {
        this.#clock.dispose();
        this.#set = null;
        this.#images = null;
        this.#hidden.clear();
      },
    });
  }
  get updates() {
    return this.#clock.updates;
  }
  get draws() {
    return this.#draws;
  }
  get snapshot(): LayerSnapshot | null {
    if (!this.#set) return null;
    const snapshot = sampleLayers(this.#set, this.player.snapshot);
    return snapshot
      ? Object.freeze({
          ...snapshot,
          layers: Object.freeze(
            snapshot.layers.filter((layer) => !this.#hidden.has(layer.id)),
          ),
        })
      : null;
  }
  /** Atomic appearance change; does not restart, advance or resume the master. */
  setAppearance(set: LayerSet, images: LayerImages): void {
    this.#assertLive();
    if (set.timeline !== this.#set!.timeline)
      throw new Error('Appearance must use the same timeline atlas');
    const next = readyImages(set, images);
    this.#set = set;
    this.#images = next;
    for (const id of this.#hidden)
      if (!set.layers.some((layer) => layer.id === id)) this.#hidden.delete(id);
  }
  /** Same-layout equipment/recolor replacement. Image lifetime remains caller-owned. */
  setLayerImage(id: string, image: SpriteSources): void {
    this.#assertLayer(id);
    this.setAppearance(this.#set!, { ...this.#images, [id]: image });
  }
  setLayerVisible(id: string, visible: boolean): void {
    this.#assertLayer(id);
    if (typeof visible !== 'boolean')
      throw new TypeError('Layer visibility must be boolean');
    if (visible) this.#hidden.delete(id);
    else this.#hidden.add(id);
  }
  #assertLive() {
    if (this.node.disposed) throw new Error('Layered sprite is disposed');
  }
  #assertLayer(id: string) {
    this.#assertLive();
    if (!this.#set!.layers.some((layer) => layer.id === id))
      throw new Error(`Unknown layer: ${id}`);
  }
  advance(dt: number): undefined {
    this.#clock.advance(dt, this);
  }
  get localBounds(): Rect | null {
    const boxes =
      this.snapshot?.layers.map((l) => getSpriteBounds(l.frame, this.flips)) ??
      [];
    if (!boxes.length) return null;
    const x = Math.min(...boxes.map((b) => b.x)),
      y = Math.min(...boxes.map((b) => b.y));
    return Object.freeze({
      x,
      y,
      width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
      height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
    });
  }
  get worldBounds() {
    return spriteWorldBounds(this.node, this.localBounds);
  }
  /** Topmost visible layer's rectangular visual bounds, not alpha or collision picking. */
  layerAt(point: Point): string | null {
    const snapshot = this.snapshot;
    if (!snapshot) return null;
    for (let node: Node2D | null = this.node; node; node = node.parent)
      if (!node.visible) return null;
    let local: Point;
    try {
      local = this.node.worldToLocal(point);
    } catch {
      return null;
    }
    for (let i = snapshot.layers.length - 1; i >= 0; i--) {
      const layer = snapshot.layers[i]!;
      if (containsRect(getSpriteBounds(layer.frame, this.flips), local))
        return layer.id;
    }
    return null;
  }
  contains(point: Point) {
    return this.layerAt(point) !== null;
  }
  dispose(): undefined {
    this.node.dispose();
  }
}

export interface LayeredAppearanceLease {
  readonly set: LayerSet;
  readonly images: LayerImages;
  dispose(): undefined;
}
/** Prepare an appearance before swapping it in. Caller releases it after its last sprite user. */
export async function loadLayeredAppearance(
  assets: Pick<Assets, 'acquireImage'>,
  set: LayerSet,
  urls: Readonly<
    Record<string, string | URL | Readonly<Record<string, string | URL>>>
  >,
  options: { readonly signal?: AbortSignal } = {},
): Promise<LayeredAppearanceLease> {
  validateLayerKeys(set, urls);
  // Normalize URLs before acquiring anything; a scalar is the single-sheet convenience form.
  const sources = Object.fromEntries(
    set.layers.map((layer) => {
      const value = urls[layer.id]!;
      const sheets = Object.keys(layer.atlas.sheets);
      const mapping =
        typeof value === 'string' || value instanceof URL
          ? { [sheets[0]!]: value }
          : value;
      if (
        !mapping ||
        Object.keys(mapping).length !== sheets.length ||
        sheets.some((id) => !Object.hasOwn(mapping, id))
      )
        throw new Error('Supply one image URL for every sheet');
      for (const url of Object.values(mapping))
        if (!(url instanceof URL) && (typeof url !== 'string' || !url.trim()))
          throw new Error('Layer image URL must be nonempty');
      return [layer.id, Object.freeze({ ...mapping })];
    }),
  );
  const leases: ImageLease[] = [];
  const images: Record<string, SpriteSources> = Object.create(null) as Record<
    string,
    SpriteSources
  >;
  let disposed = false;
  function dispose(): undefined {
    if (disposed) return;
    disposed = true;
    const errors: unknown[] = [];
    for (const lease of leases.splice(0).reverse()) {
      try {
        lease.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length)
      throw new AggregateError(errors, 'Layer image cleanup failed');
  }
  try {
    for (const layer of set.layers) {
      options.signal?.throwIfAborted();
      const layerImages: Record<string, SpriteImage> = Object.create(
        null,
      ) as Record<string, SpriteImage>;
      for (const [sheet, url] of Object.entries(sources[layer.id]!)) {
        options.signal?.throwIfAborted();
        const lease = await assets.acquireImage(url, options);
        leases.push(lease);
        options.signal?.throwIfAborted();
        layerImages[sheet] = lease.image;
      }
      validateSpriteImage(layer.atlas, layerImages);
      images[layer.id] = Object.freeze(layerImages);
    }
    return Object.freeze({ set, images: Object.freeze(images), dispose });
  } catch (error) {
    try {
      dispose();
    } catch (cleanup) {
      throw new AggregateError(
        [error, cleanup],
        'Layer preparation and cleanup failed',
      );
    }
    throw error;
  }
}
