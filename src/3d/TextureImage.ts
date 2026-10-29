import { VideoTextureImage } from './VideoTextureImage.js';
/** Shared storage limits; validation precedes any revision or pixel mutation. */
function validatePixels(
  width: number,
  height: number,
  pixels: Uint8Array,
  maxPixels = 16777216,
  alpha: 'opaque' | 'straight' = 'opaque',
): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > maxPixels ||
    pixels.length !== width * height * 4
  )
    throw new Error('Invalid texture dimensions or RGBA8 byte count');
  if (alpha === 'straight') return;
  for (let i = 3; i < pixels.length; i += 4)
    if (pixels[i] !== 255)
      throw new Error('Only opaque textures are supported');
}

/** Immutable RGBA8 image with explicit transfer function. Row zero is the top row; UV (0,0) is top-left. */
export class TextureImage {
  readonly #pixels: Uint8Array;
  readonly colorSpace: 'srgb' | 'linear';
  readonly alpha: 'opaque' | 'straight';
  constructor(
    readonly width: number,
    readonly height: number,
    pixels: Uint8Array,
    options: {
      readonly colorSpace?: 'srgb' | 'linear';
      readonly alpha?: 'opaque' | 'straight';
      readonly maxPixels?: number;
    } = {},
  ) {
    this.alpha = options.alpha ?? 'opaque';
    if (!['opaque', 'straight'].includes(this.alpha))
      throw Error('Invalid texture alpha');
    this.colorSpace = options.colorSpace ?? 'srgb';
    if (!['srgb', 'linear'].includes(this.colorSpace))
      throw new Error('Invalid texture color space');
    const maxPixels = options.maxPixels ?? 16777216;
    if (
      !Number.isSafeInteger(maxPixels) ||
      maxPixels < 1 ||
      maxPixels > 67108864
    )
      throw new Error('Invalid texture pixel budget');
    validatePixels(width, height, pixels, maxPixels, this.alpha);
    this.#pixels = new Uint8Array(pixels);
    Object.freeze(this);
  }
  copyPixels(): Uint8Array {
    return new Uint8Array(this.#pixels);
  }
}
/** Fixed-size RGBA8 source with explicit alpha. Caller publishes complete pixel revisions;
 * renderers independently upload the latest revision on the next visible use.
 * No DOM, GPU resources, renderer registration or clock ownership.
 */
export class DynamicTextureImage {
  #pixels: Uint8Array;
  #revision = 0;
  readonly colorSpace: 'srgb' | 'linear';
  readonly alpha: 'opaque' | 'straight';
  constructor(
    readonly width: number,
    readonly height: number,
    pixels: Uint8Array,
    options: {
      readonly colorSpace?: 'srgb' | 'linear';
      readonly alpha?: 'opaque' | 'straight';
    } = {},
  ) {
    this.alpha = options.alpha ?? 'opaque';
    if (!['opaque', 'straight'].includes(this.alpha))
      throw new Error('Invalid texture alpha');
    this.colorSpace = options.colorSpace ?? 'srgb';
    if (!['srgb', 'linear'].includes(this.colorSpace))
      throw new Error('Invalid texture color space');
    validatePixels(width, height, pixels, undefined, this.alpha);
    this.#pixels = new Uint8Array(pixels);
    Object.freeze(this);
  }
  get revision(): number {
    return this.#revision;
  }
  /** Atomically publish a snapshot. Intermediate unseen revisions may coalesce. */
  update(pixels: Uint8Array): void {
    validatePixels(this.width, this.height, pixels, undefined, this.alpha);
    if (this.#revision === Number.MAX_SAFE_INTEGER)
      throw new Error('Texture revision exhausted');
    const next = new Uint8Array(pixels);
    this.#pixels = next;
    this.#revision++;
  }
  copyPixels(): Uint8Array {
    return new Uint8Array(this.#pixels);
  }
}
export type TextureSource3D =
  TextureImage | DynamicTextureImage | VideoTextureImage;

export type TextureWrap = 'repeat' | 'clamp' | 'mirror';
export type TextureFilter = 'nearest' | 'linear' | 'trilinear';
export interface TextureBinding3D {
  readonly image: TextureSource3D;
  readonly wrapS?: TextureWrap;
  readonly wrapT?: TextureWrap;
  readonly filter?: TextureFilter;
}
export function textureBinding(
  binding: TextureBinding3D,
): Readonly<Required<TextureBinding3D>> {
  const {
    image,
    wrapS = 'repeat',
    wrapT = 'repeat',
    filter = 'trilinear',
  } = binding;
  if (
    (!(image instanceof TextureImage) &&
      !(image instanceof DynamicTextureImage) &&
      !(image instanceof VideoTextureImage)) ||
    !['repeat', 'clamp', 'mirror'].includes(wrapS) ||
    !['repeat', 'clamp', 'mirror'].includes(wrapT) ||
    !['nearest', 'linear', 'trilinear'].includes(filter)
  )
    throw new Error('Invalid texture binding');
  if (image instanceof VideoTextureImage && filter === 'trilinear')
    throw new Error('Video textures require nearest or linear filtering');
  return Object.freeze({ image, wrapS, wrapT, filter });
}
