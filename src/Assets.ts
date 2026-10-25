import { AssetPool } from './AssetPool.js';
export interface AudioLease {
  readonly buffer: AudioBuffer;
  dispose(): undefined;
}
export type AudioDecoder = Pick<BaseAudioContext, 'decodeAudioData'>;
/** A scene can own a lease; reusable objects receive only its image. */
export interface ImageLease {
  readonly image: ImageBitmap;
  dispose(): undefined;
}
export class Assets {
  #disposed = false;
  #audio = new Map<AudioDecoder, AssetPool<AudioBuffer>>();
  async acquireAudio(
    url: string | URL,
    decoder: AudioDecoder,
    options: { signal?: AbortSignal } = {},
  ): Promise<AudioLease> {
    if (this.#disposed) throw new Error('Assets is disposed');
    let pool = this.#audio.get(decoder);
    if (!pool) {
      pool = new AssetPool(async (key, signal) => {
        try {
          const response = await fetch(key, { signal });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return await decoder.decodeAudioData(await response.arrayBuffer());
        } catch (cause) {
          throw new Error(`Could not load audio ${key}`, { cause });
        }
      });
      this.#audio.set(decoder, pool);
    }
    const lease = await pool.acquire(
      new URL(url, document.baseURI).href,
      options,
    );
    return {
      get buffer() {
        return lease.value;
      },
      dispose: () => lease.dispose(),
    };
  }
  readonly #pool = new AssetPool(loadImage, (image) => image.close());
  async acquireImage(
    url: string | URL,
    options: { signal?: AbortSignal } = {},
  ): Promise<ImageLease> {
    const lease = await this.#pool.acquire(
      new URL(url, document.baseURI).href,
      options,
    );
    return {
      get image() {
        return lease.value;
      },
      dispose: () => lease.dispose(),
    };
  }
  dispose(): undefined {
    this.#disposed = true;
    this.#pool.dispose();
    for (const pool of this.#audio.values()) pool.dispose();
    this.#audio.clear();
  }
}

async function loadImage(
  url: string,
  signal: AbortSignal,
): Promise<ImageBitmap> {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await createImageBitmap(await response.blob());
  } catch (cause) {
    throw new Error(`Could not load image ${url}`, { cause });
  }
}
