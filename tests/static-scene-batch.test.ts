import test from 'node:test';
import assert from 'node:assert/strict';
import { Node3D, Mesh3D, MeshGeometry } from '../src/3d/index.js';
import type { Light3D } from '../src/3d/index.js';
import { staticSceneBatches } from '../src/3d/index.js';

const geometry = new MeshGeometry(
  [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
  ],
  [{ id: 'face', indices: [0, 1, 2], material: 0 }],
);
function part(name: string, x: number, opacity = 1) {
  const node = new Node3D(name);
  node.transform = { ...node.transform, position: { x, y: 0, z: 0 } };
  node.mesh = new Mesh3D(geometry, [{ color: '#ffffff', opacity }]);
  return node;
}
void test('static interior batches reduce draws without changing source geometry, transforms or selected lights', () => {
  const source = new Node3D();
  const a = part('a', 0),
    b = part('b', 2);
  source.add(a).add(b);
  const light: Light3D = { kind: 'ambient', color: [1, 1, 1], intensity: 0.1 };
  const result = staticSceneBatches(source, {
    cellSize: 4,
    lightsForNode: () => [light],
  });
  assert.equal(result.sourceMeshes, 2);
  assert.equal(result.renderMeshes, 1);
  const merged = result.root.children[0]!;
  assert.equal(merged.mesh!.geometry.faces.length, 2);
  assert.deepEqual(merged.mesh!.geometry.vertices, [
    ...geometry.vertices,
    ...geometry.vertices.map((v) => ({ ...v, x: v.x + 2 })),
  ]);
  assert.deepEqual(result.lightsForNode(merged), [light]);
  assert.equal(a.mesh!.geometry, geometry);
  assert.equal(b.parent, source);
  assert.equal(b.transform.position.x, 2);
  assert.throws(() => result.lightsForNode(source), /Unowned/);
});
void test('interior batches keep spatial, lighting, shadow and transparent boundaries separate', () => {
  const source = new Node3D();
  const nodes = [
    part('a', 0),
    part('far', 12),
    part('unshadowed', 0),
    part('other light', 0),
    part('glass', 0, 0.5),
  ];
  nodes[2]!.castsShadow = false;
  nodes[4]!.renderOrder = 2;
  for (const node of nodes) source.add(node);
  const light: Light3D = { kind: 'ambient', color: [1, 1, 1], intensity: 0.1 };
  const other = { ...light };
  const result = staticSceneBatches(source, {
    cellSize: 4,
    lightsForNode: (node) => [node === nodes[3] ? other : light],
  });
  assert.equal(result.renderMeshes, 5);
  const glass = result.root.children.find((node) => node.name === 'glass')!;
  assert.equal(glass.mesh, nodes[4]!.mesh);
  assert.equal(glass.renderOrder, 2);
  assert.equal(
    result.root.children.filter((node) => !node.castsShadow).length,
    1,
  );
  assert.equal(
    result.root.children.filter(
      (node) => result.lightsForNode(node)[0] === other,
    ).length,
    1,
  );
});

void test('static snapshots reject invalid spatial budgets and retain inherited visibility and live surfaces', () => {
  const source = new Node3D();
  for (const cellSize of [0, -1, Infinity, NaN])
    assert.throws(
      () => staticSceneBatches(source, { cellSize, lightsForNode: () => [] }),
      /cell size/,
    );
  const hidden = part('hidden', 0);
  hidden.visible = false;
  source.add(hidden);
  const parent = new Node3D();
  parent.opacity = 0.3;
  const child = part('faded', 1);
  parent.add(child);
  source.add(parent);
  const result = staticSceneBatches(source, {
    cellSize: 4,
    lightsForNode: () => [],
  });
  assert.equal(result.sourceMeshes, 1);
  assert.equal(result.root.children[0]!.opacity, 0.3);
  assert.equal(result.root.children[0]!.mesh, child.mesh);
});

void test('light ranking order does not prevent batching the same selected light set', () => {
  const source = new Node3D();
  const a = part('a', 0),
    b = part('b', 1);
  source.add(a).add(b);
  const first: Light3D = { kind: 'ambient', color: [1, 1, 1], intensity: 0.1 };
  const second: Light3D = { kind: 'ambient', color: [1, 0, 0], intensity: 0.2 };
  const result = staticSceneBatches(source, {
    cellSize: 4,
    lightsForNode: (node) => (node === a ? [first, second] : [second, first]),
  });
  assert.equal(result.renderMeshes, 1);
  assert.deepEqual(result.lightsForNode(result.root.children[0]!), [
    first,
    second,
  ]);
});

void test('static batch partitions keep visibility ownership distinct', () => {
  const root = new Node3D();
  root.add(part('a', 0)).add(part('b', 0));
  const batch = staticSceneBatches(root, {
    cellSize: 4,
    lightsForNode: () => [],
    partitionForNode: (n) => n.name,
  });
  assert.equal(batch.renderMeshes, 2);
  assert.deepEqual(
    batch.root.children.map((n) => batch.partitionForNode(n)),
    ['a', 'b'],
  );
  assert.throws(() => batch.partitionForNode(root), /Unowned/);
});

void test('prepared batch bounds include baked transforms and retained transparent primitives', () => {
  const root = new Node3D(),
    a = part('a', 2),
    b = part('glass', -4, 0.5);
  root.add(a).add(b);
  const batch = staticSceneBatches(root, {
    cellSize: 4,
    lightsForNode: () => [],
  });
  const glass = batch.root.children.find((n) => n.name === 'glass')!;
  assert.deepEqual(batch.boundsForNode(glass), {
    min: { x: -4, y: 0, z: 0 },
    max: { x: -3, y: 1, z: 0 },
  });
  const opaque = batch.root.children.find((n) => n !== glass)!;
  assert.deepEqual(batch.boundsForNode(opaque), {
    min: { x: 2, y: 0, z: 0 },
    max: { x: 3, y: 1, z: 0 },
  });
  assert.throws(() => batch.boundsForNode(root), /Unowned/);
});
