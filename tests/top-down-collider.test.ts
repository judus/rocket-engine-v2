import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Node2D } from '../src/Node2D.js';
import { TopDownBody, TopDownWorld } from '../src/top-down/index.js';

function setup() {
  const parent = new Node2D({ x: 20, y: 30, scaleX: 2, scaleY: 2 });
  const owner = parent.add(new Node2D({ x: 20, y: 20 }));
  const node = owner.add(new Node2D({ x: -5, y: 10 }));
  const collider = { node, width: 10, height: 5 };
  const world = new TopDownWorld({
    bounds: { x: 0, y: 0, width: 500, height: 500 },
    obstacles: [{ x: 100, y: 80, width: 20, height: 80 }],
  });
  return { parent, owner, node, collider, world };
}
void test('offset collider sweeps in world space and moves the owner under a scaled parent', () => {
  const { parent, owner, collider, world } = setup();
  const body = owner.attach(new TopDownBody({ collider, world }));
  body.setVelocity(1000, 0);
  body.fixedUpdate(1);
  assert.equal(owner.localToWorld({ x: 0, y: 0 }).x, 90);
  assert.equal(collider.node.localToWorld({ x: 10, y: 0 }).x, 100);
  assert.equal(owner.y, 20);
  parent.dispose();
});
void test('collider ownership, geometry and lifecycle fail explicitly', () => {
  const { parent, owner, node, collider, world } = setup();
  const other = new Node2D();
  assert.throws(
    () => other.attach(new TopDownBody({ collider, world })),
    /descendant/,
  );
  const body = owner.attach(new TopDownBody({ collider, world }));
  assert.throws(() => body.fixedUpdate(NaN), /timestep/);
  node.rotation = 0.2;
  assert.throws(() => body.fixedUpdate(0.1), /axis-aligned/);
  node.rotation = 0;
  node.dispose();
  assert.throws(() => body.fixedUpdate(0.1), /disposed/);
  parent.dispose();
  other.dispose();
});
void test('mirrored collider retains its footprint', () => {
  const { parent, owner, node, collider, world } = setup();
  node.scaleX = -1;
  node.x = 5;
  const body = owner.attach(new TopDownBody({ collider, world }));
  body.setVelocity(1000, 0);
  body.fixedUpdate(1);
  assert.equal(owner.localToWorld({ x: 0, y: 0 }).x, 90);
  parent.dispose();
});
