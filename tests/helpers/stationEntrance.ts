import { readFile } from 'node:fs/promises';
import { parseGlb, TextureImage } from '../../src/3d/index.js';
const source = await readFile(
  new URL(
    '../../../games/farwake/assets/asteroid-station-v1/docking-entrance.glb',
    import.meta.url,
  ),
);
/** Actual imported geometry/hierarchy, tiny CPU-only image fixtures. Browser tests
 * exercise decoding and rendering of the real embedded image. */
export const entranceModel = parseGlb(
  source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength),
  {
    resolveImage: (_index, colorSpace) =>
      new TextureImage(1, 1, new Uint8Array([180, 180, 180, 255]), {
        colorSpace,
      }),
  },
);
export const stationEntrance = () => entranceModel.instantiate().root;
