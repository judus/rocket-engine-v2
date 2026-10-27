import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  Mesh3D,
  MeshGeometry,
  Node3D,
  parseGlb,
  TextureImage,
} from '../src/3d/index.js';
import {
  applyMaterial,
  metricGeometry,
  readCatalog,
  reactorGroup,
} from '../examples/material-lab/Materials.js';

void test('material lab catalog separates prepared runtime maps from bookmarked thumbnails', async () => {
  const url = new URL('../../examples/material-lab/assets/', import.meta.url);
  // Compiled tests resolve source assets explicitly, as the other asset integration tests do.
  const catalog = readCatalog(
    JSON.parse(await readFile(new URL('catalog.json', url), 'utf8')) as unknown,
  );
  assert.equal(catalog.length, 81);
  assert.equal(catalog.filter((m) => m.ready).length, 5);
  for (const material of catalog) {
    assert.ok(material.thumbnail);
    assert.ok((await readFile(new URL(material.thumbnail!, url))).length > 100);
    if (material.ready)
      for (const channel of ['basecolor', 'roughness', 'metallic', 'normal']) {
        const bytes = await readFile(
          new URL(`${material.id}/${channel}.png`, url),
        );
        assert.equal(bytes.readUInt32BE(16), 512);
        assert.equal(bytes.readUInt32BE(20), 512);
      }
  }
  assert.throws(() => readCatalog([...catalog, catalog[0]]), /duplicate/);
  assert.throws(
    () => readCatalog([{ ...catalog[0], thumbnail: '../secret' }]),
    /Invalid/,
  );
  assert.throws(() => readCatalog(null), /Invalid/);
});
void test('metric material projection preserves shape, scales metre UVs and rotates tangent space', () => {
  const geometry = new MeshGeometry(
    [
      { x: 0, y: 0, z: 0 },
      { x: 2, y: 0, z: 0 },
      { x: 0, y: 2, z: 0 },
    ],
    [{ id: 'panel', indices: [0, 2, 1], material: 1 }],
    [],
    { normals: Array.from({ length: 3 }, () => ({ x: 0, y: 0, z: -1 })) },
  );
  const mapped = metricGeometry(geometry, 2, 0);
  assert.deepEqual(mapped.vertices, geometry.vertices);
  assert.deepEqual(mapped.texCoords, [
    [0, 0],
    [1, 0],
    [0, -1],
  ]);
  const turned = metricGeometry(geometry, 1, Math.PI / 2);
  assert.ok(Math.abs(turned.texCoords[1]![0]) < 1e-10);
  assert.equal(turned.texCoords[1]![1], 2);
  assert.ok(Math.abs(turned.tangents[0]![0]) < 1e-10);
  assert.equal(turned.tangents[0]![1], 1);
  assert.throws(() => metricGeometry(geometry, 0, 0), /Invalid/);
  assert.throws(() => metricGeometry(geometry, 1, NaN), /Invalid/);
  assert.throws(
    () =>
      metricGeometry(new MeshGeometry(geometry.vertices, geometry.faces), 1, 0),
    /normals/,
  );
  const node = new Node3D();
  node.mesh = new Mesh3D(geometry, [
    { color: '#ffffff' },
    { color: '#ffffff' },
  ]);
  applyMaterial(node, { color: '#ff0000' }, 1, 0);
  assert.equal(node.mesh.materials.length, 1);
  assert.equal(node.mesh.geometry.faces[0]!.material, 0);
  assert.equal(geometry.faces[0]!.material, 1);
});
void test('reactor preview retains actual V49 components and distinct editable groups', async () => {
  const bytes = await readFile(
    new URL('../../examples/material-lab/assets/reactor.glb', import.meta.url),
  );
  const instance = parseGlb(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    {
      resolveImage: (_, colorSpace) =>
        new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
          colorSpace,
        }),
    },
  ).instantiate();
  const parts = instance.nodes.filter((n) => n.mesh);
  assert.equal(parts.length, 11);
  assert.ok(parts.some((n) => reactorGroup(n.name) === 'core'));
  assert.ok(parts.some((n) => reactorGroup(n.name) === 'controls'));
  assert.ok(parts.some((n) => reactorGroup(n.name) === 'shell'));
  assert.ok(
    parts.every((n) => !n.name.includes('casing') && !n.name.includes('glass')),
  );
  for (const part of parts)
    assert.doesNotThrow(() => metricGeometry(part.mesh!.geometry, 1, 0));
});
