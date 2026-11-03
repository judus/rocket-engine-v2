import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Node2D } from '../src/Node2D.js';
import { TopDownBody, TopDownWorld } from '../src/top-down/index.js';
import type { Point } from '../src/types.js';
const box = (x: number, y: number, w: number, h: number): Point[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const ellipse = (rx: number, ry: number): Point[] =>
  Array.from({ length: 32 }, (_, i) => ({
    x: rx * Math.cos((i * Math.PI) / 16),
    y: ry * Math.sin((i * Math.PI) / 16),
  }));
function body(
  world: TopDownWorld,
  rings: Point[][] | undefined,
  x = 50,
  y = 50,
) {
  const owner = new Node2D({ x, y }),
    collider = new Node2D({ x: rings ? 0 : -10, y: rings ? 0 : -10 });
  owner.add(collider);
  const behavior = owner.attach(
    new TopDownBody({
      world,
      collider: { node: collider, width: 20, height: 20, rings },
    }),
  );
  return {
    owner,
    collider,
    behavior,
    move: (vx: number, vy: number, dt = 1) => {
      behavior.setVelocity(vx, vy);
      behavior.fixedUpdate(dt);
    },
  };
}
const world = (
  obstacles: ConstructorParameters<typeof TopDownWorld>[0]['obstacles'] = [],
  polygons: ConstructorParameters<typeof TopDownWorld>[0]['polygons'] = [],
) =>
  new TopDownWorld({
    bounds: { x: 0, y: 0, width: 400, height: 400 },
    obstacles,
    polygons,
  });
void test('moving polygon rectangles preserve established rectangle results, contacts, reversal and sliding', () => {
  const w = world(
    [{ x: 100, y: 0, width: 20, height: 160 }],
    [{ rings: [box(0, 200, 200, 20)] }],
  );
  const a = body(w, undefined),
    b = body(w, [box(-10, -10, 20, 20)]);
  for (const [vx, vy, dt] of [
    [500, 20, 1],
    [-10, 0, 1],
    [10, 100, 1],
    [0, -40, 1],
    [0, 0, 0],
    [-1000, -1000, 1],
    [1000, 1000, 1],
  ]) {
    a.move(vx!, vy!, dt!);
    b.move(vx!, vy!, dt!);
    assert.ok(Math.abs(a.owner.x - b.owner.x) < 1e-8);
    assert.ok(Math.abs(a.owner.y - b.owner.y) < 1e-8);
  }
});
void test('ellipses stop at all four faces without tunneling and tolerate repeated fractional contact', () => {
  const w = world([{ x: 150, y: 0, width: 20, height: 400 }]);
  for (const [x, vx, expected] of [
    [50, 10000, 140],
    [250, -10000, 180],
  ]) {
    const b = body(w, [ellipse(10, 5)], x!, 80);
    b.move(vx!, 0);
    assert.ok(Math.abs(b.owner.x - expected!) < 1e-8);
    for (let i = 0; i < 200; i++) b.move(vx!, 0.13, 1 / 60);
    assert.ok(Math.abs(b.owner.x - expected!) < 1e-8);
    b.move(-Math.sign(vx!) * 10, 0);
    assert.ok(Math.abs(b.owner.x - (expected! - Math.sign(vx!) * 10)) < 1e-8);
  }
  const horizontal = world([{ x: 0, y: 150, width: 400, height: 20 }]);
  for (const [y, vy, expected] of [
    [50, 10000, 145],
    [250, -10000, 175],
  ]) {
    const b = body(horizontal, [ellipse(10, 5)], 80, y!);
    b.move(0, vy!);
    assert.ok(Math.abs(b.owner.y - expected!) < 1e-8);
  }
});
void test('actual outlines leave empty bounding corners open, including thin polygon obstacles', () => {
  const w = world([], [{ rings: [box(100, 100, 1, 1)] }]);
  const e = body(w, [ellipse(10, 10)], 92, 92); // Bounding rectangles overlap, circular outlines do not.
  assert.throws(() => body(w, undefined, 92, 92), /overlaps/);
  e.move(100, 0);
  assert.ok(e.owner.x > 94 && e.owner.x < 95);
  e.move(-10, 0);
  assert.ok(e.owner.x < 85);
  const moving = body(world([], [{ rings: [box(100, 0, 0.01, 400)] }]), [
    ellipse(10, 10),
  ]);
  moving.move(100000, 0);
  assert.ok(Math.abs(moving.owner.x - 90) < 1e-8);
});
void test('concave bodies and holes preserve empty regions with both winding orders', () => {
  const l = [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 10 },
    { x: 10, y: 10 },
    { x: 10, y: 40 },
    { x: 0, y: 40 },
  ];
  for (const reverse of [false, true]) {
    const ring = reverse ? [...l].reverse() : l;
    const b = body(world([{ x: 70, y: 70, width: 5, height: 5 }]), [ring]);
    b.move(100, 0);
    assert.equal(b.owner.x, 60);
    const donut = [box(-30, -30, 60, 60), box(-20, -20, 40, 40)];
    const d = body(
      world([{ x: 48, y: 48, width: 4, height: 4 }]),
      reverse ? donut.map((r) => [...r].reverse()) : donut,
    );
    d.move(100, 0);
    assert.equal(d.owner.x, 68);
    const inside = body(
      world([], [{ rings: [box(10, 10, 100, 100), box(30, 30, 60, 60)] }]),
      [ellipse(5, 5)],
    );
    inside.move(100, 0);
    assert.equal(inside.owner.x, 85);
  }
});
void test('transformed colliders follow their owner while snapshot geometry is immutable', () => {
  const parent = new Node2D({
    x: 100,
    y: 100,
    rotation: 0.3,
    scaleX: 2,
    scaleY: 0.5,
  });
  const owner = new Node2D();
  parent.add(owner);
  const collider = new Node2D({
    x: 10,
    y: 5,
    rotation: 0.7,
    scaleX: -1,
    scaleY: 2,
  });
  owner.add(collider);
  const rings = [ellipse(10, 5)];
  const b = owner.attach(
    new TopDownBody({
      world: world(),
      collider: { node: collider, width: 20, height: 10, rings },
    }),
  );
  rings[0]![0]!.x = Infinity;
  const before = owner.localToWorld({ x: 0, y: 0 });
  b.setVelocity(7, 9);
  b.fixedUpdate(1);
  const after = owner.localToWorld({ x: 0, y: 0 });
  assert.ok(Math.abs(after.x - before.x - 7) < 1e-8);
  assert.ok(Math.abs(after.y - before.y - 9) < 1e-8);
  collider.scaleX = 0;
  assert.throws(() => b.fixedUpdate(1), /non-singular/);
  collider.scaleX = 1;
  collider.x = Infinity;
  assert.throws(() => b.fixedUpdate(1), /finite/);
  parent.dispose();
});
void test('invalid polygon bodies fail before attachment or movement side effects', () => {
  assert.throws(() => body(world(), [[]]), /vertices/);
  assert.throws(() => body(world(), [ellipse(20, 20)], 10, 10), /bounds/);
  assert.throws(
    () =>
      body(world([{ x: 40, y: 40, width: 20, height: 20 }]), [ellipse(10, 10)]),
    /overlaps/,
  );
  const b = body(world(), [ellipse(10, 10)]);
  b.collider.detach();
  assert.throws(() => b.behavior.fixedUpdate(1), /descendant/);
});
