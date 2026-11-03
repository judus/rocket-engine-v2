import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Node2D } from '../src/Node2D.js';
import { TopDownInteractions } from '../src/top-down/index.js';

void test('interaction chooses nearest eligible target with stable tie order and live transforms', () => {
  const world = new TopDownInteractions(),
    actor = new Node2D(),
    parent = new Node2D({ x: 10 });
  const a = parent.add(new Node2D()),
    b = new Node2D({ x: -10 });
  const calls: string[] = [];
  const register = (id: string, node: Node2D) =>
    world.register({
      id,
      node,
      radius: 20,
      label: 'Inspect',
      activate: (actual) => {
        assert.equal(actual, actor);
        calls.push(id);
      },
    });
  const rb = register('b', b),
    ra = register('a', a);
  assert.equal(world.activate(actor)?.id, 'a');
  parent.x = 12;
  assert.equal(world.nearest(actor)?.id, 'b');
  b.visible = false;
  assert.equal(world.nearest(actor)?.id, 'a');
  parent.visible = false;
  assert.equal(world.activate(actor), null);
  parent.visible = true;
  a.dispose();
  assert.equal(world.nearest(actor), null);
  register('self', actor.add(new Node2D()));
  assert.equal(world.nearest(actor), null);
  actor.visible = false;
  assert.equal(world.nearest(actor), null);
  actor.visible = true;
  b.visible = true;
  actor.x = 100;
  assert.equal(world.nearest(actor), null);
  actor.x = -30;
  assert.equal(world.nearest(actor)?.id, 'b');
  rb.dispose();
  rb.dispose();
  ra.dispose();
  assert.equal(world.nearest(actor), null);
  assert.deepEqual(calls, ['a']);
  world.dispose();
  world.dispose();
  assert.throws(() => world.nearest(actor), /disposed/);
});
void test('interaction validates registration and propagates failures without another target firing', () => {
  const world = new TopDownInteractions(),
    node = new Node2D(),
    actor = new Node2D();
  const target = {
    id: 'a',
    node,
    radius: 10,
    label: 'Read',
    activate: () => undefined,
  };
  for (const patch of [
    { id: '' },
    { label: ' ' },
    { radius: 0 },
    { radius: Infinity },
  ])
    assert.throws(() => world.register({ ...target, ...patch }), /Invalid/);
  const dead = new Node2D();
  dead.dispose();
  assert.throws(() => world.register({ ...target, node: dead }), /Invalid/);
  assert.throws(
    () => world.register({ ...target, activate: (async () => {}) as never }),
    /synchronous/,
  );
  world.register({
    ...target,
    activate: () => {
      throw new Error('broken');
    },
  });
  assert.throws(() => world.register(target), /Duplicate/);
  assert.throws(() => world.activate(actor), /broken/);
  node.x = Infinity;
  assert.throws(() => world.nearest(actor), /finite/);
  world.dispose();
  assert.throws(() => world.register(target), /disposed/);
});
