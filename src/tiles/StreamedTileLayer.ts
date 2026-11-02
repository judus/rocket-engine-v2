import type { NodeOptions } from '../Node2D.js';
import { CachedTileLayer } from './CachedTileLayer.js';
import {
  chunkSize,
  type Cell,
  type ChunkStream,
  type TileState,
} from './ChunkStream.js';
export interface StreamedTileArtwork {
  readonly tileSize: number;
  /** Draw one tile at (0,0). Receives explicit pending/missing/failed states. */
  paint(ctx: CanvasRenderingContext2D, state: TileState, cell: Cell): void;
}
/** Cached presentation of a host-owned stream. Demand/loading advances only in the host update. */
export class StreamedTileLayer extends CachedTileLayer {
  constructor(
    stream: ChunkStream,
    artwork: StreamedTileArtwork,
    options: Omit<NodeOptions, 'draw'> = {},
    cacheOptions: Omit<
      NonNullable<ConstructorParameters<typeof CachedTileLayer>[2]>,
      'regionTiles'
    > = {},
  ) {
    super(
      {
        minX: -1_000_000,
        minY: -1_000_000,
        width: 2_000_000,
        height: 2_000_000,
        tileSize: artwork.tileSize,
        get revision() {
          return stream.revision;
        },
        revisionIn(x, y, w, h) {
          let revision = 0;
          for (
            let cy = Math.floor(y / chunkSize);
            cy < Math.ceil((y + h) / chunkSize);
            cy++
          )
            for (
              let cx = Math.floor(x / chunkSize);
              cx < Math.ceil((x + w) / chunkSize);
              cx++
            )
              revision = Math.max(
                revision,
                stream.revisionAt({ x: cx * chunkSize, y: cy * chunkSize }),
              );
          return revision;
        },
        paint(ctx, x, y, w, h) {
          for (let dy = 0; dy < h; dy++)
            for (let dx = 0; dx < w; dx++) {
              const cell = { x: x + dx, y: y + dy };
              ctx.save();
              try {
                ctx.translate(dx * artwork.tileSize, dy * artwork.tileSize);
                artwork.paint(ctx, stream.read(cell), cell);
              } finally {
                ctx.restore();
              }
            }
        },
      },
      options,
      { ...cacheOptions, regionTiles: chunkSize },
    );
  }
}
