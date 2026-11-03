import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TopDownWorld,
  validatePolygon,
  type Polygon,
} from '../src/top-down/index.js';
const ring = (...xy: number[]) =>
  Array.from({ length: xy.length / 2 }, (_, i) => ({
    x: xy[2 * i]!,
    y: xy[2 * i + 1]!,
  }));
const box = (x: number, y: number, w: number, h: number) =>
  ring(x, y, x + w, y, x + w, y + h, x, y + h);
const world = (polygons: Polygon[]) =>
  new TopDownWorld({
    bounds: { x: -100, y: -100, width: 600, height: 600 },
    obstacles: [],
    polygons,
  });
void test('polygon sweep preserves sloped empty corners and blocks all directions without tunneling', () => {
  const w = world([{ rings: [ring(100, 100, 140, 100, 160, 140, 80, 140)] }]);
  w.validateSpawn({ x: 85, y: 105 }, 4, 4);
  assert.throws(() => w.validateSpawn({ x: 120, y: 110 }, 4, 4), /overlaps/);
  for (const [x, y, vx, vy, ex, ey] of [
    [50, 110, 1000, 0, 92, 110],
    [200, 110, -1000, 0, 148, 110],
    [120, 50, 0, 1000, 120, 98],
    [120, 200, 0, -1000, 120, 142],
  ]) {
    const p = { x: x!, y: y! };
    w.solve(p, 4, 4, vx!, vy!, 1);
    assert.ok(Math.abs(p.x - ex!) < 1e-8, `${p.x} != ${ex}`);
    assert.ok(Math.abs(p.y - ey!) < 1e-8);
    for (let i = 0; i < 100; i++) {
      w.validateSpawn(p, 4, 4);
      w.solve(p, 4, 4, vx!, vy!, 1 / 60);
    }
  }
});
void test('concave outlines and holes remain open with either winding and immutable inputs', () => {
  const l = ring(0, 0, 60, 0, 60, 20, 20, 20, 20, 60, 0, 60);
  const outer = box(100, 0, 100, 100),
    hole = box(120, 20, 60, 60);
  for (const reverse of [false, true]) {
    const shapes = [
      { rings: [reverse ? [...l].reverse() : l] },
      { rings: [outer, reverse ? [...hole].reverse() : hole] },
    ];
    const w = world(shapes);
    w.validateSpawn({ x: 40, y: 40 }, 10, 10);
    w.validateSpawn({ x: 150, y: 50 }, 10, 10);
    assert.throws(() => w.validateSpawn({ x: 110, y: 50 }, 10, 10), /overlaps/);
    const p = { x: 150, y: 50 };
    w.solve(p, 10, 10, 1000, 0, 1);
    assert.equal(p.x, 175);
    assert.equal(w.canReach({ x: 130, y: 50 }, { x: 170, y: 50 }), true);
    assert.equal(w.canReach({ x: 150, y: 50 }, { x: 250, y: 50 }), false);
    assert.equal(w.canReach({ x: 110, y: 50 }, { x: 110, y: 55 }), false);
    assert.equal(w.canReach({ x: -10, y: 40 }, { x: 40, y: 40 }), false);
    assert.equal(w.canReach({ x: 40, y: 40 }, { x: 50, y: 50 }), true);
    assert.ok(Object.isFrozen(w.polygons[0]!.rings[0]![0]));
  }
  const w = world([{ rings: [l] }]);
  l[0]!.x = -50;
  assert.equal(w.polygons[0]!.rings[0]![0]!.x, 0);
});
void test('tangent sliding, reversal and nearest contact are deterministic with mixed obstacles', () => {
  const near = { rings: [box(50, 0, 20, 100)] },
    far = { rings: [box(100, 0, 20, 100)] };
  for (const polygons of [
    [near, far],
    [far, near],
  ]) {
    const w = world(polygons),
      p = { x: 20, y: 30 };
    w.solve(p, 10, 10, 1000, 10, 1);
    assert.deepEqual(p, { x: 45, y: 40 });
    w.solve(p, 10, 10, -10, 0, 1);
    assert.equal(p.x, 35);
    w.solve(p, 10, 10, 0, 0, 1);
    assert.equal(p.x, 35);
  }
  const w = new TopDownWorld({
    bounds: { x: 0, y: 0, width: 300, height: 300 },
    obstacles: [{ x: 80, y: 0, width: 20, height: 100 }],
    polygons: [near],
  });
  const p = { x: 20, y: 30 };
  w.solve(p, 10, 10, 1000, 0, 1);
  assert.equal(p.x, 45);
});
void test('invalid outlines and holes fail at construction rather than during movement', () => {
  for (const rings of [
    [],
    [ring(0, 0, 1, 1)],
    [ring(0, 0, 10, 10, 0, 10, 10, 0)],
    [ring(0, 0, 1, Infinity, 2, 1)],
    [ring(0, 0, 0, 0, 1, 1)],
    [ring(0, 0, 10, 0, 5, 0, 5, 10)],
    [box(0, 0, 10, 10), box(20, 20, 2, 2)],
    [box(0, 0, 40, 40), box(5, 5, 20, 20), box(10, 10, 2, 2)],
    [box(0, 0, 40, 40), box(5, 5, 20, 20), box(4, 14, 22, 2)],
    [box(0, 0, 40, 40), box(5, 5, 50, 50)],
  ])
    assert.throws(() => world([{ rings }]));
  assert.doesNotThrow(() =>
    validatePolygon([ring(0, 0, 5, 0, 10, 0, 10, 10, 0, 10)]),
  );
});
