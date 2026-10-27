import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import {
  MeshGeometry,
  parseGlb,
  TextureImage,
  matrixPoint,
} from '../src/3d/index.js';
import {
  metricGeometry,
  readCatalog,
} from '../examples/material-lab/Materials.js';
import {
  installMaterialRoom,
  roomViews,
  roomGroups,
  roomLighting,
} from '../examples/material-lab/Room.js';
import {
  closest,
  cross,
  sub,
  length,
  scale,
} from '../src/physics/3d/geometry.js';
import type { Triangle } from '../src/physics/3d/geometry.js';
import { KinematicCharacter3D } from '../src/physics/3d/index.js';

void test('every bookmarked material has a complete, traceable runtime bake', async () => {
  const url = new URL('../../examples/material-lab/assets/', import.meta.url);
  // Compiled tests resolve source assets explicitly, as the other asset integration tests do.
  const catalog = readCatalog(
    JSON.parse(await readFile(new URL('catalog.json', url), 'utf8')) as unknown,
  );
  assert.equal(catalog.length, 81);
  assert.deepEqual(
    JSON.parse(
      await readFile(new URL('preparation-report.json', url), 'utf8'),
    ) as unknown,
    { total: 81, ready: 81, failures: [] },
  );
  assert.equal(catalog.filter((m) => m.ready).length, catalog.length);
  for (const material of catalog) {
    assert.ok(material.thumbnail);
    assert.ok((await readFile(new URL(material.thumbnail!, url))).length > 100);
    const receipt = JSON.parse(
      await readFile(new URL(`${material.id}/source.json`, url), 'utf8'),
    ) as {
      id: string;
      license: string;
      sourceSha256: string;
      mapsSha256: Record<string, string>;
    };
    assert.equal(receipt.id, material.id);
    assert.equal(receipt.license, material.license);
    assert.match(receipt.sourceSha256, /^[a-f0-9]{64}$/);
    for (const channel of ['basecolor', 'roughness', 'metallic', 'normal']) {
      const bytes = await readFile(
        new URL(`${material.id}/${channel}.png`, url),
      );
      assert.equal(bytes.readUInt32BE(16), 512);
      assert.equal(bytes.readUInt32BE(20), 512);
      assert.equal(
        createHash('sha256').update(bytes).digest('hex'),
        receipt.mapsSha256[channel],
      );
      assert.equal(bytes[24], 8);
      assert.ok(bytes[25] === 2 || bytes[25] === 6);
      const data: Buffer[] = [];
      for (let offset = 8; offset < bytes.length;) {
        const length = bytes.readUInt32BE(offset),
          type = bytes.toString('ascii', offset + 4, offset + 8);
        if (type === 'IDAT')
          data.push(bytes.subarray(offset + 8, offset + 8 + length));
        offset += length + 12;
      }
      assert.equal(
        inflateSync(Buffer.concat(data)).length,
        512 * (1 + 512 * (bytes[25] === 2 ? 3 : 4)),
      );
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
});
async function loadRoom() {
  const bytes = await readFile(
    new URL(
      '../../examples/material-lab/assets/test-room.glb',
      import.meta.url,
    ),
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
  return installMaterialRoom(instance);
}
void test('furnished material room contains all editable finishes and safe standing inspection points', async () => {
  const room = await loadRoom();
  try {
    assert.deepEqual(
      [...room.counts.keys()].sort(),
      Object.keys(roomGroups).sort(),
    );
    assert.equal(room.world.stats.colliders, 85);
    for (const pose of Object.values(roomViews)) {
      const actor = new KinematicCharacter3D(room.world, pose.feet);
      try {
        room.world.step(1 / 60);
        actor.step(1 / 60, {
          forward: 0,
          right: 0,
          yaw: pose.yaw,
          sprint: false,
          jump: false,
        });
        assert.ok(actor.telemetry.grounded, pose.label);
        assert.ok(Math.abs(actor.telemetry.feet.y) < 0.003);
      } finally {
        actor.dispose();
      }
    }
  } finally {
    room.world.dispose();
  }
});
void test('room finishes persist independently and changing materials never rebuilds collision or resets the walker', async () => {
  const room = await loadRoom();
  const actor = new KinematicCharacter3D(room.world, roomViews.entrance.feet);
  const step = () => {
    room.world.step(1 / 60);
    actor.step(1 / 60, {
      forward: 0,
      right: 0,
      yaw: 0,
      sprint: false,
      jump: false,
    });
  };
  try {
    step();
    const before = actor.telemetry.feet,
      builds = room.world.stats.staticBuilds;
    room.apply(
      'walls',
      { name: 'wall test', color: '#808080' },
      0.5,
      Math.PI / 2,
      1,
    );
    room.apply('floor', { name: 'floor test', color: '#202020' }, 1, 0, 0.5);
    let wallCount = 0,
      floorCount = 0;
    room.root.traverse((node) => {
      const group = room.groupFor(node);
      if (group === 'walls') {
        wallCount++;
        assert.equal(node.mesh!.materials[0]!.name, 'wall test');
      }
      if (group === 'floor') {
        floorCount++;
        assert.equal(node.mesh!.materials[0]!.name, 'floor test');
      }
    });
    assert.equal(wallCount, 19);
    assert.equal(floorCount, 1);
    room.apply('floor', null, 1, 0, 1);
    step();
    assert.deepEqual(actor.telemetry.feet, before);
    assert.equal(room.world.stats.staticBuilds, builds);
    room.root.traverse((node) => {
      if (room.groupFor(node) === 'walls')
        assert.equal(node.mesh!.materials[0]!.name, 'wall test');
    });
    assert.throws(
      () => room.apply('walls', { color: '#fff' }, 0, 0, 1),
      /Invalid/,
    );
    room.root.traverse((node) => {
      if (room.groupFor(node) === 'walls')
        assert.equal(node.mesh!.materials[0]!.name, 'wall test');
    });
    // Return toward the closed entrance: the standing capsule must remain inside the room.
    for (let i = 0; i < 180; i++) {
      room.world.step(1 / 60);
      actor.step(1 / 60, {
        forward: -1,
        right: 0,
        yaw: 0,
        sprint: false,
        jump: false,
      });
    }
    assert.ok(actor.telemetry.feet.z > -4.25);
    assert.ok(actor.telemetry.grounded);
  } finally {
    actor.dispose();
    room.world.dispose();
  }
});

void test('room mood changes the four visible fixtures rather than adding invisible directional lights', () => {
  const work = roomLighting(false),
    mood = roomLighting(true);
  assert.equal(work.lights.length, 4);
  assert.equal(mood.lights.length, 4);
  for (const [i, light] of work.lights.entries()) {
    assert.equal(light.kind, 'spot');
    assert.deepEqual(light.position, mood.lights[i]!.position);
    assert.equal(light.position.y, 3.02);
    assert.ok(light.intensity > mood.lights[i]!.intensity);
  }
});

void test('reactor covering stays outside its emissive core and opacity never changes the core or collision', async () => {
  const room = await loadRoom();
  try {
    const nodes: import('../src/3d/index.js').Node3D[] = [];
    room.root.traverse((node) => {
      if (node.mesh) nodes.push(node);
    });
    const core = nodes.find((n) => room.groupFor(n) === 'reactor-core')!,
      cover = nodes.find((n) => room.groupFor(n) === 'reactor-cover')!;
    const originalCore = core.mesh!,
      before = room.world.stats;
    assert.equal(cover.castsShadow, false);
    assert.equal(cover.opacity, 0.45);
    assert.ok(
      originalCore.materials.some((m) => m.emissiveFactor?.some((v) => v > 0)),
    );
    assert.equal(cover.mesh!.materials[0]!.opacity ?? 1, 1);
    const points = originalCore.geometry.vertices.map((p) =>
      matrixPoint(core.worldMatrix(), p),
    );
    const triangles: Triangle[] = originalCore.geometry.faces.map((face) => {
      const [a, b, c] = face.indices.map((i) => points[i]!) as [
        (typeof points)[number],
        (typeof points)[number],
        (typeof points)[number],
      ];
      const n = cross(sub(b, a), sub(c, a));
      return { a, b, c, normal: scale(n, 1 / length(n)), colliderId: 'core' };
    });
    const exterior = cover.mesh!.geometry.vertices.map((p) =>
      matrixPoint(cover.worldMatrix(), p),
    );
    for (const face of cover.mesh!.geometry.faces) {
      const centre = face.indices.reduce(
        (sum, i) => ({
          x: sum.x + exterior[i]!.x / face.indices.length,
          y: sum.y + exterior[i]!.y / face.indices.length,
          z: sum.z + exterior[i]!.z / face.indices.length,
        }),
        { x: 0, y: 0, z: 0 },
      );
      const gap = Math.min(
        ...triangles.map((triangle) =>
          length(sub(centre, closest(centre, centre, triangle)[1])),
        ),
      );
      assert.ok(
        gap > 0.001,
        `Cover face ${face.id} overlaps the core (${gap}m gap)`,
      );
    }
    for (const value of [0, 0.45, 1]) {
      room.setCoverOpacity(value);
      assert.equal(cover.opacity, value);
      assert.equal(core.opacity, 1);
      assert.equal(core.mesh, originalCore);
      assert.deepEqual(room.world.stats, before);
    }
    room.apply('reactor-cover', { color: '#777777' }, 0.5, Math.PI / 2, 1);
    assert.equal(cover.opacity, 1);
    assert.equal(core.mesh, originalCore);
    for (const bad of [-1, 1.1, NaN, Infinity])
      assert.throws(() => room.setCoverOpacity(bad), /opacity/);
    assert.equal(cover.opacity, 1);
  } finally {
    room.world.dispose();
  }
});
