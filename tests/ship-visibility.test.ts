import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Node3D,
  Mesh3D,
  MeshGeometry,
  PerspectiveCamera,
} from '../src/3d/index.js';
import { shipVisibility } from '../games/farwake/interior/ShipVisibility.js';
const metadata = () => ({
  schema: 'farwake.visibility/1',
  assetSha256: 'test',
  cells: [{ id: 'room', min: [-2, -2, 0], max: [2, 2, 4] }],
  portals: [],
});
function scene() {
  const root = new Node3D('root'),
    inside = new Node3D('inside'),
    outside = new Node3D('outside');
  const geometry = new MeshGeometry(
    [
      { x: 0, y: 0, z: 1 },
      { x: 1, y: 0, z: 1 },
      { x: 0, y: 1, z: 1 },
    ],
    [{ id: 'f', indices: [0, 1, 2], material: 0 }],
  );
  inside.mesh = outside.mesh = new Mesh3D(geometry, [{ color: '#ffffff' }]);
  outside.transform = { ...outside.transform, position: { x: 5, y: 0, z: 0 } };
  root.add(inside).add(outside);
  return { root, inside, outside };
}
void test('ship visibility converts glTF depth once and keeps unowned exterior conservative', () => {
  const { root, inside, outside } = scene(),
    v = shipVisibility(metadata(), 'test', root, [root, inside, outside]);
  assert.deepEqual((v.graph.cells[0] as { min: unknown }).min, {
    x: -2,
    y: -2,
    z: -4,
  });
  assert.equal(v.visible(v.partitionForNode(inside), new Set()), false);
  assert.equal(v.visible(v.partitionForNode(inside), new Set(['room'])), true);
  assert.equal(v.visible(v.partitionForNode(outside), new Set()), true);
  assert.throws(() => v.partitionForNode(root), /unclassified/);
  assert.throws(() => v.visible('wrong', new Set()), /unknown/);
});
void test('authored node membership overrides containment, including explicit global ownership', () => {
  const { root, inside, outside } = scene();
  const v = shipVisibility(
    { ...metadata(), nodeCells: { root: ['room'], inside: [] } },
    'test',
    root,
    [root, inside, outside],
  );
  assert.equal(v.visible(v.partitionForNode(inside), new Set()), true);
  assert.equal(v.visible(v.partitionForNode(outside), new Set()), false);
});
void test('ship visibility rejects wrong asset identity and broken external metadata', () => {
  const { root, inside, outside } = scene(),
    nodes = [root, inside, outside];
  for (const data of [
    null,
    [],
    { ...metadata(), schema: 'other' },
    { ...metadata(), assetSha256: 'other' },
    { ...metadata(), cells: null },
    { ...metadata(), cells: [{ id: '', min: [0, 0, 0], max: [1, 1, 1] }] },
    { ...metadata(), cells: [{ id: 'bad', min: [0], max: [1, 1, 1] }] },
    { ...metadata(), nodeCells: { missing: ['room'] } },
    { ...metadata(), nodeCells: { inside: ['unknown'] } },
    { ...metadata(), nodeCells: { inside: ['room', 'room'] } },
    { ...metadata(), portals: [{ id: 'bad', cells: ['room'], vertices: [] }] },
  ])
    assert.throws(() => shipVisibility(data, 'test', root, nodes));
});

void test('boundary-crossing geometry stays global and overlapping cell membership is conservative', () => {
  const { root, inside, outside } = scene();
  inside.transform = { ...inside.transform, position: { x: 1.5, y: 0, z: 0 } };
  const v = shipVisibility(metadata(), 'test', root, [root, inside, outside]);
  assert.equal(v.visible(v.partitionForNode(inside), new Set()), true);
  inside.transform = { ...inside.transform, position: { x: 0, y: 0, z: 0 } };
  const data = {
    ...metadata(),
    cells: [
      ...metadata().cells,
      { id: 'overlap', min: [0.5, -2, 0], max: [3, 2, 4] },
    ],
  };
  const overlap = shipVisibility(data, 'test', root, [root, inside, outside]);
  assert.equal(
    overlap.visible(overlap.partitionForNode(inside), new Set(['overlap'])),
    true,
  );
});
void test('ship sidecar converts exterior window portals into Rocket space', () => {
  const { root, inside, outside } = scene();
  const data = {
    ...metadata(),
    cells: [...metadata().cells, { id: 'exterior', exterior: true }],
    portals: [
      {
        id: 'window',
        cells: ['room', 'exterior'],
        vertices: [
          [-1, -1, 4],
          [1, -1, 4],
          [1, 1, 4],
          [-1, 1, 4],
        ],
      },
    ],
  };
  const v = shipVisibility(data, 'test', root, [root, inside, outside]);
  assert.deepEqual(v.graph.portals[0]!.vertices[0], { x: -1, y: -1, z: -4 });
  assert.deepEqual(v.graph.cells[1], { id: 'exterior', exterior: true });
});

void test('ship render ownership uses portal bounds while shared geometry stays visible', () => {
  const { root, inside, outside } = scene(),
    v = shipVisibility(metadata(), 'test', root, [root, inside, outside]);
  const camera = new PerspectiveCamera();
  camera.z = -2;
  const view = v.graph.visible(camera, 800, 600);
  const bounds = { min: { x: 0, y: 0, z: -1 }, max: { x: 1, y: 1, z: -1 } };
  assert.equal(v.visibleBounds(v.partitionForNode(inside), view, bounds), true);
  assert.equal(
    v.visibleBounds(v.partitionForNode(inside), view, {
      min: { x: 100, y: 0, z: -1 },
      max: { x: 101, y: 1, z: -1 },
    }),
    false,
  );
  assert.equal(
    v.visibleBounds(v.partitionForNode(outside), view, bounds),
    true,
  );
  assert.throws(() => v.visibleBounds('unknown', view, bounds), /unknown/);
});
