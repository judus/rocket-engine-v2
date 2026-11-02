import { canvasViewport } from '../CanvasViewport.js';
import { RegionCache } from './RegionCache.js';
export interface TileRasterSource {
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
  readonly tileSize: number;
  readonly revision: number;
  revisionIn(x: number, y: number, width: number, height: number): number;
  /** Paint the complete region in canvas-local pixels; no simulation mutations. */
  paint(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void;
}

/** Bounded terrain artwork cache with automatic viewport culling and regional invalidation. */
export class TileRegionCache {
  #cache: RegionCache<HTMLCanvasElement>;
  readonly regionTiles: number;
  readonly maxRegions: number;
  constructor(
    readonly board: TileRasterSource,
    { regionTiles = 8, maxRegions = 24, maxBytes = 6 * 1024 * 1024 } = {},
  ) {
    if (
      !Number.isSafeInteger(regionTiles) ||
      regionTiles <= 0 ||
      regionTiles > 32 ||
      !Number.isSafeInteger(maxRegions) ||
      maxRegions <= 0 ||
      maxRegions > 256
    )
      throw new RangeError('Invalid cache region size or capacity');
    if (
      ![
        board.minX,
        board.minY,
        board.width,
        board.height,
        board.tileSize,
      ].every(Number.isSafeInteger) ||
      board.width <= 0 ||
      board.height <= 0 ||
      board.tileSize <= 0 ||
      board.tileSize * regionTiles > 4096
    )
      throw new RangeError('Invalid raster source bounds or tile size');
    this.regionTiles = regionTiles;
    const regionBytes = (regionTiles * board.tileSize) ** 2 * 4;
    if (!Number.isSafeInteger(maxBytes) || maxBytes < regionBytes)
      throw new RangeError('Cache budget must fit at least one region');
    this.#cache = new RegionCache({
      capacity: maxRegions,
      maxBytes,
      bytesPerRegion: regionBytes,
      revision: () => board.revision,
      ready: () => true,
      signature: ({ x, y }) => {
        const revision = board.revisionIn(
          x * regionTiles,
          y * regionTiles,
          regionTiles,
          regionTiles,
        );
        if (!Number.isSafeInteger(revision) || revision < 0)
          throw new RangeError('Invalid region revision');
        return String(revision);
      },
      build: ({ x, y }, resources) => {
        const canvas = resources.canvas(
          regionTiles * board.tileSize,
          regionTiles * board.tileSize,
        );
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D unavailable for tile cache');
        board.paint(
          ctx,
          x * regionTiles,
          y * regionTiles,
          regionTiles,
          regionTiles,
        );
        return canvas;
      },
    });
    this.maxRegions = this.#cache.capacity;
  }

  get stats() {
    const stats = this.#cache.stats;
    return {
      regions: stats.regions,
      maxRegions: this.maxRegions,
      builds: stats.builds,
      hits: stats.hits,
      evictions: stats.evictions,
      pixelBytes: stats.pixelBytes,
    };
  }
  draw(ctx: CanvasRenderingContext2D): undefined {
    if (this.#cache.disposed) throw new Error('Tile cache is disposed');
    if (!Number.isSafeInteger(this.board.revision) || this.board.revision < 0)
      throw new RangeError('Invalid source revision');
    const viewport = canvasViewport(ctx);
    if (!viewport) return;
    const pixels = this.regionTiles * this.board.tileSize;
    const minX = Math.max(viewport.minX, this.board.minX * this.board.tileSize);
    const minY = Math.max(viewport.minY, this.board.minY * this.board.tileSize);
    const maxX = Math.min(
      viewport.maxX,
      (this.board.minX + this.board.width) * this.board.tileSize,
    );
    const maxY = Math.min(
      viewport.maxY,
      (this.board.minY + this.board.height) * this.board.tileSize,
    );
    if (maxX <= minX || maxY <= minY) return;
    for (let y = Math.floor(minY / pixels); y < Math.ceil(maxY / pixels); y++)
      for (
        let x = Math.floor(minX / pixels);
        x < Math.ceil(maxX / pixels);
        x++
      ) {
        const left = Math.max(
          x * pixels,
          this.board.minX * this.board.tileSize,
        );
        const top = Math.max(y * pixels, this.board.minY * this.board.tileSize);
        const right = Math.min(
          (x + 1) * pixels,
          (this.board.minX + this.board.width) * this.board.tileSize,
        );
        const bottom = Math.min(
          (y + 1) * pixels,
          (this.board.minY + this.board.height) * this.board.tileSize,
        );
        ctx.drawImage(
          this.#cache.acquire({ x, y })!,
          left - x * pixels,
          top - y * pixels,
          right - left,
          bottom - top,
          left,
          top,
          right - left,
          bottom - top,
        );
      }
  }
  dispose(): undefined {
    this.#cache.dispose();
  }
}
