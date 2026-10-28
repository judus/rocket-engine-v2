import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, PortalVisibility3D } from '../src/3d/index.js';
import type { VisibilityCell3D, VisibilityPortal3D } from '../src/3d/index.js';
const cell = (id: string, z: number): VisibilityCell3D => ({
  id,
  min: { x: -5, y: -2, z },
  max: { x: 5, y: 2, z: z + 4 },
});
const portal = (
  id: string,
  a: string,
  b: string,
  z: number,
  x = 0,
): VisibilityPortal3D => ({
  id,
  cells: [a, b],
  vertices: [
    { x: x - 0.5, y: -1, z },
    { x: x + 0.5, y: -1, z },
    { x: x + 0.5, y: 1, z },
    { x: x - 0.5, y: 1, z },
  ],
});
const camera = () => {
  const c = new PerspectiveCamera();
  c.z = 1;
  return c;
};
void test('portal traversal clips successive openings and excludes rooms behind walls', () => {
  const world = new PortalVisibility3D(
    [cell('a', 0), cell('b', 4), cell('c', 8), cell('hidden', 8)],
    [
      portal('ab', 'a', 'b', 4),
      portal('bc', 'b', 'c', 8),
      portal('bh', 'b', 'hidden', 8, 3),
    ],
  );
  assert.deepEqual([...world.visible(camera(), 800, 600).cells].sort(), [
    'a',
    'b',
    'c',
  ]);
  assert.deepEqual(
    [...world.visible(camera(), 800, 600, (p) => p.id !== 'ab').cells],
    ['a'],
  );
  const c = camera();
  c.yaw = Math.PI;
  assert.deepEqual([...world.visible(c, 800, 600).cells], ['a']);
  c.z = -5;
  assert.equal(world.visible(c, 800, 600).conservative, true);
});
void test('near-plane and exact doorway crossing retain both connected spaces', () => {
  const world = new PortalVisibility3D(
    [cell('a', 0), cell('b', 4)],
    [portal('ab', 'a', 'b', 4)],
  );
  for (const z of [3.99, 4, 4.01]) {
    const c = camera();
    c.z = z;
    c.yaw = z > 4 ? Math.PI : 0;
    assert.deepEqual([...world.visible(c, 800, 600).cells].sort(), ['a', 'b']);
  }
});
void test('independent paths to a room remain visible, cycles terminate, winding is irrelevant', () => {
  const cells = [cell('a', 0), cell('b', 4), cell('c', 8)];
  const left = portal('left', 'a', 'b', 4, -1),
    right = portal('right', 'a', 'b', 4, 1);
  const world = new PortalVisibility3D(cells, [
    { ...left, vertices: [...left.vertices].reverse() },
    right,
    portal('bc', 'b', 'c', 8, 2),
  ]);
  assert.deepEqual([...world.visible(camera(), 800, 600).cells].sort(), [
    'a',
    'b',
    'c',
  ]);
  const c = camera();
  c.z = 9;
  c.x = 2;
  c.yaw = Math.PI;
  assert.ok(world.visible(c, 800, 600).cells.has('b'));
});
void test('portal graph snapshots input and validates malformed authoring at construction', () => {
  const cells = [cell('a', 0), cell('b', 4)],
    p = portal('ab', 'a', 'b', 4);
  const world = new PortalVisibility3D(cells, [p]);
  cells.pop();
  assert.equal(world.cells.length, 2);
  assert.throws(() => new PortalVisibility3D([], []), /requires cells/);
  assert.throws(
    () => new PortalVisibility3D([cell('a', 0), cell('a', 4)], []),
    /cell/,
  );
  assert.throws(() => new PortalVisibility3D([cell('a', NaN)], []), /cell/);
  assert.throws(() => new PortalVisibility3D([cell('a', 0)], [p]), /portal/);
  assert.throws(() => new PortalVisibility3D(world.cells, [p, p]), /portal/);
  assert.throws(
    () =>
      new PortalVisibility3D(world.cells, [
        { ...p, vertices: [p.vertices[0]!, p.vertices[0]!, p.vertices[0]!] },
      ]),
    /nondegenerate/,
  );
  assert.throws(
    () =>
      new PortalVisibility3D(world.cells, [
        { ...p, vertices: [...p.vertices.slice(0, 3), { x: 0, y: 0, z: 5 }] },
      ]),
    /planar/,
  );
  assert.throws(
    () =>
      new PortalVisibility3D(world.cells, [
        {
          ...p,
          vertices: [
            p.vertices[0]!,
            p.vertices[2]!,
            p.vertices[1]!,
            p.vertices[3]!,
          ],
        },
      ]),
    /convex/,
  );
});
void test('excessive alternative paths degrade conservatively with a bounded traversal', () => {
  const cells = Array.from({ length: 4100 }, (_, i) => cell(String(i), 0));
  const result = new PortalVisibility3D(cells, []).visible(camera(), 800, 600);
  assert.equal(result.conservative, true);
  assert.equal(result.cells.size, 4100);
  assert.equal(result.traversed, 4097);
});

void test('horizontal stair openings and window sightlines use the same portal contract', () => {
  const lower = {
    id: 'lower',
    min: { x: -2, y: 0, z: -2 },
    max: { x: 2, y: 3, z: 2 },
  };
  const upper = {
    id: 'upper',
    min: { x: -2, y: 3, z: -2 },
    max: { x: 2, y: 6, z: 2 },
  };
  const world = new PortalVisibility3D(
    [lower, upper],
    [
      {
        id: 'stairs',
        cells: ['lower', 'upper'],
        vertices: [
          { x: -1, y: 3, z: -1 },
          { x: 1, y: 3, z: -1 },
          { x: 1, y: 3, z: 1 },
          { x: -1, y: 3, z: 1 },
        ],
      },
    ],
  );
  const c = camera();
  c.y = 1;
  c.z = 0;
  c.pitch = Math.PI / 2;
  assert.deepEqual([...world.visible(c, 800, 600).cells].sort(), [
    'lower',
    'upper',
  ]);
  c.pitch = -Math.PI / 2;
  assert.deepEqual([...world.visible(c, 800, 600).cells], ['lower']);
});

void test('exterior is an unseeded portal endpoint, never an all-enclosing interior cell', () => {
  const world = new PortalVisibility3D(
    [cell('a', 0), { id: 'outside', exterior: true }, cell('b', 8)],
    [
      portal('window', 'a', 'outside', 4),
      portal('other-window', 'outside', 'b', 8),
    ],
  );
  assert.deepEqual([...world.visible(camera(), 800, 600).cells].sort(), [
    'a',
    'b',
    'outside',
  ]);
  const c = camera();
  c.yaw = Math.PI;
  assert.deepEqual([...world.visible(c, 800, 600).cells], ['a']);
  c.x = 50;
  assert.equal(world.visible(c, 800, 600).conservative, true);
});

void test('bounds in a visible room are culled outside its aperture cone, with all paths retained', () => {
  const graph = new PortalVisibility3D(
    [cell('a', 0), cell('b', 4)],
    [portal('left', 'a', 'b', 4, -1), portal('right', 'a', 'b', 4, 1)],
  );
  const v = graph.visible(camera(), 800, 600);
  assert.ok(v.cells.has('b'));
  assert.equal(
    v.intersects('b', { x: 1, y: -0.5, z: 5 }, { x: 1.2, y: 0.5, z: 5.5 }),
    true,
  );
  assert.equal(
    v.intersects('b', { x: -1.2, y: -0.5, z: 5 }, { x: -1, y: 0.5, z: 5.5 }),
    true,
  );
  assert.equal(
    v.intersects('b', { x: 3, y: -0.5, z: 5 }, { x: 4, y: 0.5, z: 5.5 }),
    false,
  );
  assert.equal(
    v.intersects('missing', { x: 0, y: 0, z: 5 }, { x: 1, y: 1, z: 6 }),
    false,
  );
  const c = camera();
  c.x = 100;
  assert.equal(
    graph
      .visible(c, 800, 600)
      .intersects('b', { x: 3, y: 0, z: 5 }, { x: 4, y: 1, z: 6 }),
    true,
  );
});

void test('duplicate portal envelopes do not repeatedly expand identical visible volumes', () => {
  const world = new PortalVisibility3D(
    [cell('a', 0), cell('b', 4), cell('c', 8)],
    [
      ...Array.from({ length: 50 }, (_, i) => portal(String(i), 'a', 'b', 4)),
      portal('bc', 'b', 'c', 8),
    ],
  );
  const result = world.visible(camera(), 800, 600);
  assert.deepEqual([...result.cells].sort(), ['a', 'b', 'c']);
  assert.equal(result.traversed, 52);
  assert.equal(result.conservative, false);
  assert.ok(
    result.intersects('b', { x: 0, y: 0, z: 5 }, { x: 0.1, y: 0.1, z: 6 }),
  );
});
