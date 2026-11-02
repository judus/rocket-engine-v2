import { chunkSize } from '../../src/tiles/index.js';
import type { Cell } from '../../src/tiles/index.js';
import type { Terrain } from '../TileBoard.js';
export const tileSize = 32;
export function terrainAt(cell: Cell): Terrain {
  if (
    ![cell.x, cell.y].every(
      (n) => Number.isInteger(n) && Math.abs(n) <= 1_000_000,
    )
  )
    throw new RangeError('Invalid terrain coordinates');
  const noise =
    (Math.imul(cell.x, 73856093) ^ Math.imul(cell.y, 19349663)) >>> 0;
  return noise % 11 < 6 ? 0 : noise % 11 < 9 ? 1 : 2;
}

/** Deterministic base generator shared by synchronous and delayed sources. */
export function generateChunk(chunk: Cell): Uint8Array {
  if (!Number.isInteger(chunk.x) || !Number.isInteger(chunk.y))
    throw new RangeError('Chunk coordinates must be integers');
  const tiles = new Uint8Array(chunkSize * chunkSize);
  for (let y = 0; y < chunkSize; y++)
    for (let x = 0; x < chunkSize; x++)
      tiles[y * chunkSize + x] = terrainAt({
        x: chunk.x * chunkSize + x,
        y: chunk.y * chunkSize + y,
      });
  return tiles;
}
