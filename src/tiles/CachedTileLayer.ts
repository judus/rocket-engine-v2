import { Node2D, type NodeOptions } from '../Node2D.js';
import { TileRegionCache, type TileRasterSource } from './TileRegionCache.js';
/** Scene node with default bounded caching/culling; the host owns authoritative tile data. */
export class CachedTileLayer extends Node2D {
  readonly cache: TileRegionCache;
  constructor(
    source: TileRasterSource,
    options: Omit<NodeOptions, 'draw'> = {},
    cacheOptions: ConstructorParameters<typeof TileRegionCache>[1] = {},
  ) {
    const cache = new TileRegionCache(source, cacheOptions);
    super({
      ...options,
      draw(ctx) {
        cache.draw(ctx);
      },
    });
    this.cache = cache;
    this.attach({ dispose: () => cache.dispose() });
  }
}
