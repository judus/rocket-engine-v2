import type { TileRasterSource } from '../src/tiles/index.js';
import type { TileBoard } from './TileBoard.js';
const colors = ['#253b50', '#80dbbd', '#f1b973'] as const;
export function tileRasterSource(board: TileBoard): TileRasterSource {
  return {
    minX: board.minX,
    minY: board.minY,
    width: board.width,
    height: board.height,
    tileSize: board.tileSize,
    get revision() {
      return board.revision;
    },
    revisionIn: (x, y, w, h) => board.revisionIn(x, y, w, h),
    paint(ctx, x, y, w, h) {
      const size = board.tileSize;
      ctx.fillStyle = '#101b2b';
      ctx.fillRect(0, 0, w * size, h * size);
      for (let dy = 0; dy < h; dy++)
        for (let dx = 0; dx < w; dx++) {
          const terrain = board.get({ x: x + dx, y: y + dy });
          if (terrain === null) continue;
          ctx.fillStyle = colors[terrain];
          ctx.fillRect(dx * size + 1, dy * size + 1, size - 2, size - 2);
        }
    },
  };
}
