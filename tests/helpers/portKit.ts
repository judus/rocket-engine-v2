import { readFile } from 'node:fs/promises';
import { parseGlb, TextureImage } from '../../src/3d/index.js';
import { readPortLayout } from '../../games/farwake/visuals/PortKit.js';
const base = new URL(
  '../../../games/farwake/assets/port-kit-v2/',
  import.meta.url,
);
const layout = readPortLayout(
  JSON.parse(await readFile(new URL('site-layout.json', base), 'utf8')),
);
const models = new Map();
for (const asset of new Set(layout.modules.map((m) => m.asset))) {
  const b = await readFile(new URL(asset.slice('assembled-v2/'.length), base));
  models.set(
    asset,
    parseGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {
      resolveImage: (_i, colorSpace) =>
        new TextureImage(1, 1, new Uint8Array([180, 180, 180, 255]), {
          colorSpace,
        }),
    }),
  );
}
export const portKit = { layout, models };
