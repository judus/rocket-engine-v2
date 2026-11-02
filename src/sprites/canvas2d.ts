import type { FrameSnapshot } from './AnimationPlayer.js';
import { assertAtlas } from './atlas.js';
import type { Atlas, Rect } from './atlas.js';
/** Intentionally limited to ready same-realm raster sources. */
export type SpriteImage = HTMLCanvasElement | HTMLImageElement | ImageBitmap;
export interface DrawOptions {
  readonly flipX?: boolean;
  readonly flipY?: boolean;
}
function geometry(frame: FrameSnapshot, options: DrawOptions): void {
  if (
    !frame ||
    typeof frame !== 'object' ||
    !options ||
    typeof options !== 'object'
  )
    throw new TypeError('Frame and drawing options must be objects');
  if (
    (options.flipX !== undefined && typeof options.flipX !== 'boolean') ||
    (options.flipY !== undefined && typeof options.flipY !== 'boolean')
  )
    throw new TypeError('Flips must be boolean');
  const { source, pivot, bounds, atlasWidth, atlasHeight } = frame;
  if (!source || !pivot || !bounds)
    throw new TypeError('Missing frame geometry');
  if (
    ![atlasWidth, atlasHeight, source.width, source.height].every(
      (n) => Number.isSafeInteger(n) && n > 0,
    ) ||
    ![source.x, source.y].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    source.width > atlasWidth - source.x ||
    source.height > atlasHeight - source.y
  )
    throw new RangeError('Invalid frame source geometry');
  const left = -pivot.x,
    top = -pivot.y,
    right = source.width - pivot.x,
    bottom = source.height - pivot.y;
  if (
    ![pivot.x, pivot.y, left, top, right, bottom].every(Number.isFinite) ||
    right <= left ||
    bottom <= top ||
    bounds.x !== left ||
    bounds.y !== top ||
    bounds.width !== source.width ||
    bounds.height !== source.height
  )
    throw new RangeError('Invalid pivot or visual bounds');
}
function dimensions(image: SpriteImage): [number, number] {
  if (
    typeof HTMLImageElement !== 'undefined' &&
    image instanceof HTMLImageElement
  ) {
    if (!image.complete) throw new RangeError('Image is not ready');
    return [image.naturalWidth, image.naturalHeight];
  }
  if (
    (typeof HTMLCanvasElement !== 'undefined' &&
      image instanceof HTMLCanvasElement) ||
    (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap)
  )
    return [image.width, image.height];
  throw new TypeError(
    'Unsupported image source; use canvas, ready raster image or ImageBitmap',
  );
}
function validateDimensions(
  image: SpriteImage,
  atlasWidth: number,
  atlasHeight: number,
): void {
  const [width, height] = dimensions(image);
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width !== atlasWidth ||
    height !== atlasHeight
  )
    throw new RangeError(
      'Image intrinsic dimensions must match the declared atlas',
    );
}
/** Point-in-time readiness check; consumer retains image acquisition/lifetime ownership. */
export function validateSpriteImage(atlas: Atlas, image: SpriteImage): void {
  assertAtlas(atlas);
  validateDimensions(image, atlas.width, atlas.height);
}
/** Mirrors local visual geometry about the pivot/origin; never changes collision data. */
export function getSpriteBounds(
  frame: FrameSnapshot,
  options: DrawOptions = {},
): Rect {
  geometry(frame, options);
  return Object.freeze({
    x: options.flipX ? frame.pivot.x - frame.source.width : -frame.pivot.x,
    y: options.flipY ? frame.pivot.y - frame.source.height : -frame.pivot.y,
    width: frame.source.width,
    height: frame.source.height,
  });
}
/** Composes with caller transforms/styles/clipping. Smoothing remains caller-owned. */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  image: SpriteImage,
  frame: FrameSnapshot,
  options: DrawOptions = {},
): void {
  geometry(frame, options);
  validateDimensions(image, frame.atlasWidth, frame.atlasHeight);
  const { source, pivot } = frame;
  ctx.save();
  try {
    ctx.scale(options.flipX ? -1 : 1, options.flipY ? -1 : 1);
    ctx.drawImage(
      image,
      source.x,
      source.y,
      source.width,
      source.height,
      -pivot.x,
      -pivot.y,
      source.width,
      source.height,
    );
  } finally {
    ctx.restore();
  }
}
