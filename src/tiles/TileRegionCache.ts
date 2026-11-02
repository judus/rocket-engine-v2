import { canvasViewport } from '../CanvasViewport.js';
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

interface Region {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  revision: number;
  checkedAt: number;
}

/** Bounded terrain artwork cache with automatic viewport culling and regional invalidation. */
export class TileRegionCache {
  #regions = new Map<string, Region>();
  #disposed = false;
  #builds = 0;
  #hits = 0;
  #evictions = 0;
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
    this.maxRegions = Math.min(maxRegions, Math.floor(maxBytes / regionBytes));
  }
  get stats() {
    const size = this.regionTiles * this.board.tileSize;
    return {
      regions: this.#regions.size,
      maxRegions: this.maxRegions,
      builds: this.#builds,
      hits: this.#hits,
      evictions: this.#evictions,
      pixelBytes: this.#regions.size * size * size * 4,
    };
  }
  draw(ctx: CanvasRenderingContext2D): undefined {
    if (this.#disposed) throw new Error('Tile cache is disposed');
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
          this.#get(x, y).canvas,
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
  #get(x: number, y: number): Region {
    const key = `${x},${y}`;
    let region = this.#regions.get(key);
    if (!region) {
      // Evict before allocation so even transient pixel storage obeys the budget.
      if (this.#regions.size === this.maxRegions) {
        const oldest = this.#regions.entries().next().value;
        if (oldest) {
          this.#regions.delete(oldest[0]);
          this.#release(oldest[1]);
          this.#evictions++;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = this.regionTiles * this.board.tileSize;
      const context = canvas.getContext('2d');
      if (!context) {
        canvas.width = canvas.height = 0;
        throw new Error('Canvas 2D unavailable for tile cache');
      }
      region = { canvas, ctx: context, revision: -1, checkedAt: -1 };
      this.#regions.set(key, region);
    }
    // Map insertion order is the small cache's least-recently-used list.
    this.#regions.delete(key);
    this.#regions.set(key, region);
    if (region.checkedAt !== this.board.revision) {
      const revision = this.board.revisionIn(
        x * this.regionTiles,
        y * this.regionTiles,
        this.regionTiles,
        this.regionTiles,
      );
      if (!Number.isSafeInteger(revision) || revision < 0)
        throw new RangeError('Invalid region revision');
      if (region.revision !== revision) {
        // Reset bitmap/state before repainting, including after a failed paint.
        region.canvas.width = region.canvas.width;
        this.board.paint(
          region.ctx,
          x * this.regionTiles,
          y * this.regionTiles,
          this.regionTiles,
          this.regionTiles,
        );
        region.revision = revision;
        this.#builds++;
      } else this.#hits++;
      region.checkedAt = this.board.revision;
    } else this.#hits++;
    return region;
  }
  #release(region: Region) {
    region.canvas.width = region.canvas.height = 0;
  }
  dispose(): undefined {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const region of this.#regions.values()) this.#release(region);
    this.#regions.clear();
  }
}
