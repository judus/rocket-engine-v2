import { canvasViewport } from './CanvasViewport.js';
import { Node2D, type NodeOptions } from './Node2D.js';

export interface ImageRegionRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface ImageRegionOptions extends Omit<NodeOptions, 'draw'> {
  readonly image: ImageBitmap;
  readonly source: ImageRegionRect;
  readonly destination: ImageRegionRect;
  /** Disable only when external effects draw beyond the destination rectangle. */
  readonly cull?: boolean;
  readonly sampling?: 'nearest' | 'linear';
}

function validateRect(rect: ImageRegionRect, name: string) {
  if (
    ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
    rect.width <= 0 ||
    rect.height <= 0
  )
    throw new RangeError(
      `${name} must have finite coordinates and positive dimensions`,
    );
}

/** Static bitmap region. Borrows the image; its owner must keep it alive until disposal. */
export class ImageRegion2D extends Node2D {
  constructor({
    image,
    source,
    destination,
    sampling = 'nearest',
    cull = true,
    ...node
  }: ImageRegionOptions) {
    validateRect(source, 'Source rectangle');
    validateRect(destination, 'Destination rectangle');
    if (
      !Number.isFinite(image.width) ||
      !Number.isFinite(image.height) ||
      image.width <= 0 ||
      image.height <= 0 ||
      source.x < 0 ||
      source.y < 0 ||
      source.x + source.width > image.width ||
      source.y + source.height > image.height
    )
      throw new RangeError('Source rectangle must fit a live bitmap');
    if (sampling !== 'nearest' && sampling !== 'linear')
      throw new TypeError('sampling must be nearest or linear');
    if (typeof cull !== 'boolean') throw new TypeError('cull must be boolean');
    const s = { ...source },
      d = { ...destination };
    super({
      ...node,
      draw(ctx) {
        if (cull) {
          const view = canvasViewport(ctx);
          if (
            !view ||
            d.x + d.width <= view.minX ||
            d.y + d.height <= view.minY ||
            d.x >= view.maxX ||
            d.y >= view.maxY
          )
            return;
        }
        ctx.imageSmoothingEnabled = sampling === 'linear';
        ctx.drawImage(
          image,
          s.x,
          s.y,
          s.width,
          s.height,
          d.x,
          d.y,
          d.width,
          d.height,
        );
      },
    });
  }
}
