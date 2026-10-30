import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parseGlb, TextureImage, matrixPoint } from '../src/3d/index.js';
import { cockpitProjectionData } from '../games/farwake/presentation/CockpitProjectionData.js';
import { cockpitAlerts } from '../games/farwake/presentation/CockpitAlerts.js';
import { bindAuthoredCockpitDisplays } from '../games/farwake/presentation/AuthoredCockpitDisplays.js';

void test('Cockpit render cell retains authored pilot placement and binds five live displays without relocating geometry', async () => {
  const base = new URL('../../games/farwake/assets/ship-v95/', import.meta.url);
  const bytes = await readFile(new URL('cockpit.glb', base));
  const receipt = JSON.parse(
    await readFile(new URL('receipt.json', base), 'utf8'),
  ) as { cockpitSha256: string; sourceSha256: string };
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    receipt.cockpitSha256,
  );
  assert.equal(cockpitProjectionData.sourceSha256, receipt.sourceSha256);
  const projection = JSON.parse(
    await readFile(new URL('projection-contract.json', base), 'utf8'),
  ) as { panes: unknown };
  assert.deepEqual(cockpitProjectionData.panes, projection.panes);
  const image = new TextureImage(1, 1, new Uint8Array([255, 255, 255, 255]));
  const model = parseGlb(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    {
      resolveImage: (_index, colorSpace) =>
        new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
          colorSpace,
        }),
    },
  ).instantiate();
  assert.equal(model.nodes.filter((node) => node.mesh).length, 377);
  assert.ok(!model.nodes.some((node) => node.name.includes('Galley')));
  const eye = matrixPoint(
    model.nodes.find((node) => node.name === 'PilotEye')!.worldMatrix(),
    { x: 0, y: 0, z: 0 },
  );
  assert.ok(Math.abs(eye.y - 3.01) < 1e-6);
  assert.ok(Math.abs(eye.z + 1.35) < 1e-6);
  const yellow = model.nodes.find((node) => node.name === 'Overhead_lens')!;
  const red = model.nodes.find((node) => node.name === 'Overhead_lens.001')!;
  const yellowSource = yellow.mesh!;
  const redSource = red.mesh!;
  const setAlerts = cockpitAlerts(model.root);
  setAlerts(true, false);
  assert.ok(yellow.mesh!.materials[0]!.emissiveFactor!.some((v) => v > 0));
  assert.ok(red.mesh!.materials[0]!.emissiveFactor!.every((v) => v === 0));
  setAlerts(false, true);
  assert.ok(red.mesh!.materials[0]!.emissiveFactor!.some((v) => v > 0));
  assert.ok(yellow.mesh!.materials[0]!.emissiveFactor!.every((v) => v === 0));
  assert.equal(yellow.mesh!.geometry, yellowSource.geometry);
  assert.equal(red.mesh!.geometry, redSource.geometry);
  assert.notEqual(yellow.mesh!.materials[0], yellowSource.materials[0]);
  const originals = new Map(
    model.nodes.map((node) => [
      node,
      { matrix: node.worldMatrix(), mesh: node.mesh },
    ]),
  );
  assert.throws(() => bindAuthoredCockpitDisplays(model.root, []), /five/);
  const displays = bindAuthoredCockpitDisplays(
    model.root,
    Array.from({ length: 5 }, () => ({ image })),
  );
  for (const node of displays) {
    assert.deepEqual(node.worldMatrix(), originals.get(node)!.matrix);
    assert.equal(node.mesh!.geometry, originals.get(node)!.mesh!.geometry);
    assert.equal(node.mesh!.materials[0]!.baseColorTexture!.image, image);
  }
  const missing = displays[4]!;
  missing.parent!.remove(missing);
  const before = displays[0]!.mesh;
  assert.throws(
    () =>
      bindAuthoredCockpitDisplays(
        model.root,
        Array.from({ length: 5 }, () => ({ image })),
      ),
    /DisplayOverhead03/,
  );
  assert.equal(displays[0]!.mesh, before);
});
