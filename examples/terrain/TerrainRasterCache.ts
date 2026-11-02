import {
  chunkSize,
  RegionCache,
  type RegionBuildResources,
} from '../../src/tiles/index.js';
import type { ChunkStream, TileBounds, Cell } from '../../src/tiles/index.js';
import type { TerrainGenerator } from './TerrainGenerator.js';
export const terrainPixels = 5;
const colors = [
  '#315f91',
  '#d9c18a',
  '#83b85f',
  '#326d51',
  '#92969b',
  '#e9f0f4',
] as const;
/** Demo palette/elevation painters; Rocket owns cache retention, revisions and surfaces. */
export class TerrainRasterCache {
  #biome: RegionCache<HTMLCanvasElement>;
  #height: RegionCache<HTMLCanvasElement>;
  constructor(
    private stream: ChunkStream,
    generator: TerrainGenerator,
  ) {
    const options = {
      capacity: stream.capacity,
      bytesPerRegion: (chunkSize * terrainPixels) ** 2 * 4,
      maxBytes: stream.capacity * (chunkSize * terrainPixels) ** 2 * 4,
      revision: () => stream.revision + stream.edits.stats.revision,
      ready: ({ x, y }: Cell) =>
        stream.read({ x: x * chunkSize, y: y * chunkSize }).state === 'ready',
    };
    this.#biome = new RegionCache({
      ...options,
      signature: (cell) => this.#values(cell).join(','),
      build: (cell, resources) =>
        this.#paint(
          resources,
          this.#values(cell).map((value) => {
            const color = colors[value];
            if (!color) throw new Error('Unknown biome palette index');
            return color;
          }),
        ),
    });
    this.#height = new RegionCache({
      ...options,
      signature: () => generator.identity,
      build: ({ x, y }, resources) =>
        this.#paint(
          resources,
          Array.from(generator.chunk(x, y, chunkSize).heights, (height) => {
            const shade = Math.round(height * 255);
            return `rgb(${shade},${shade},${shade})`;
          }),
        ),
    });
  }
  #values({ x, y }: Cell): number[] {
    const values: number[] = [];
    for (let cy = 0; cy < chunkSize; cy++)
      for (let cx = 0; cx < chunkSize; cx++) {
        const tile = this.stream.read({
          x: x * chunkSize + cx,
          y: y * chunkSize + cy,
        });
        if (tile.state !== 'ready')
          throw new Error('Artwork requires a ready chunk');
        values.push(tile.value);
      }
    return values;
  }
  #paint(
    resources: RegionBuildResources,
    colors: readonly string[],
  ): HTMLCanvasElement {
    const canvas = resources.canvas(
      chunkSize * terrainPixels,
      chunkSize * terrainPixels,
    );
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    for (const [i, color] of colors.entries()) {
      ctx.fillStyle = color;
      ctx.fillRect(
        (i % chunkSize) * terrainPixels,
        Math.floor(i / chunkSize) * terrainPixels,
        terrainPixels,
        terrainPixels,
      );
    }
    return canvas;
  }
  get stats() {
    const keys = new Set<string>();
    for (const cache of [this.#biome, this.#height])
      if (!cache.disposed)
        for (const [cell] of cache.entries()) keys.add(`${cell.x},${cell.y}`);
    return {
      regions: keys.size,
      builds: this.#biome.stats.builds,
      pixelBytes: this.#biome.stats.pixelBytes + this.#height.stats.pixelBytes,
    };
  }
  prune(): undefined {
    this.#biome.prune();
    this.#height.prune();
  }
  draw(
    ctx: CanvasRenderingContext2D,
    bounds: TileBounds,
    mode: 'biome' | 'height',
  ): undefined {
    const cache = mode === 'biome' ? this.#biome : this.#height;
    if (cache.disposed) throw new Error('Terrain artwork is disposed');
    const size = chunkSize * terrainPixels;
    ctx.imageSmoothingEnabled = false;
    for (
      let y = Math.floor(bounds.minY / chunkSize);
      y < Math.ceil(bounds.maxY / chunkSize);
      y++
    )
      for (
        let x = Math.floor(bounds.minX / chunkSize);
        x < Math.ceil(bounds.maxX / chunkSize);
        x++
      ) {
        const canvas = cache.acquire({ x, y });
        if (canvas) ctx.drawImage(canvas, x * size, y * size);
        else {
          const tile = this.stream.read({ x: x * chunkSize, y: y * chunkSize });
          ctx.fillStyle = tile.state === 'failed' ? '#6c2f45' : '#192534';
          ctx.fillRect(x * size, y * size, size, size);
        }
      }
  }
  dispose(): undefined {
    try {
      this.#biome.dispose();
    } finally {
      this.#height.dispose();
    }
  }
}
