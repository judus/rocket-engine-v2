import test from 'node:test';
import assert from 'node:assert/strict';
import { Node2D } from '../src/Node2D.js';
import {
  TopDownBody,
  TopDownController,
  TopDownWorld,
} from '../src/top-down/index.js';

void test('controller retains scripted movement after releasing exclusive input and cleans up once', () => {
  const controller = new TopDownController();
  const moves: number[][] = [];
  let cleaned = 0;
  assert.throws(() => controller.stop(), /not configured/);
  controller.configure(
    {
      movement: {
        move(x, y) {
          moves.push([x, y]);
        },
      },
      canRun: false,
      animate() {},
    },
    () => {
      cleaned++;
    },
  );
  assert.throws(
    () => controller.configure({ movement: { move() {} }, animate() {} }),
    /already configured/,
  );
  controller.move(1, 0);
  assert.throws(() => controller.move(2, 0), /axes/);
  assert.throws(() => controller.move(1, 0, true), /running/);
  assert.deepEqual(moves, [[1, 0]]);
  const binding = controller.bindInput({
    input: { value: () => 0 },
    axes: { horizontal: 'x', vertical: 'y' },
    position: () => ({ x: 0, y: 0 }),
  });
  assert.equal(controller.isControlled, true);
  assert.throws(() => controller.move(1, 0), /Player owns/);
  assert.throws(
    () =>
      controller.bindInput({
        input: { value: () => 0 },
        axes: { horizontal: 'x', vertical: 'y' },
        position: () => ({ x: 0, y: 0 }),
      }),
    /already has/,
  );
  binding.fixedUpdate();
  binding.dispose();
  binding.dispose();
  assert.equal(controller.isControlled, false);
  controller.move(0, 1);
  controller.stop();
  assert.deepEqual(moves.at(-1), [0, 0]);
  assert.throws(() => binding.fixedUpdate(), /disposed/);
  controller.dispose();
  controller.dispose();
  assert.equal(cleaned, 1);
  assert.throws(() => controller.move(0, 1), /disposed/);
});

void test('controller still disposes its node after cleanup fails; stale binding cannot update it', () => {
  const controller = new TopDownController();
  controller.configure({ movement: { move() {} }, animate() {} }, () => {
    throw new Error('cleanup');
  });
  const binding = controller.bindInput({
    input: { value: () => 0 },
    axes: { horizontal: 'x', vertical: 'y' },
    position: () => ({ x: 0, y: 0 }),
  });
  assert.throws(() => controller.dispose(), AggregateError);
  assert.equal(controller.disposed, true);
  assert.throws(() => binding.fixedUpdate(), /disposed/);
  binding.dispose();
});

void test('live obstacles follow moved nodes and disappear when disposed', () => {
  const obstacle = new Node2D({ x: 50, y: 20 });
  const world = new TopDownWorld({
    bounds: { x: 0, y: 0, width: 200, height: 200 },
    obstacles: [],
    colliders: [{ node: obstacle, width: 10, height: 20 }],
  });
  const body = { x: 20, y: 30 };
  world.solve(body, 10, 10, 100, 0, 1);
  assert.ok(Math.abs(body.x - 45) < 0.001);
  assert.equal(world.canReach({ x: 20, y: 30 }, { x: 100, y: 30 }), false);
  obstacle.y = 100;
  assert.equal(world.canReach({ x: 20, y: 30 }, { x: 100, y: 30 }), true);
  world.solve(body, 10, 10, 30, 0, 1);
  assert.ok(Math.abs(body.x - 75) < 0.001);
  assert.throws(() => world.validateSpawn({ x: 55, y: 110 }, 5, 5), /overlaps/);
  obstacle.dispose();
  world.validateSpawn({ x: 55, y: 110 }, 5, 5);
});

void test('default controller cleanup stops movement and reports child cleanup failure', () => {
  const controller = new TopDownController();
  const moves: number[][] = [];
  controller.configure({
    movement: {
      move: (x, y) => {
        moves.push([x, y]);
      },
    },
    animate() {},
  });
  controller.move(1, 0);
  controller.attach({
    dispose() {
      throw new Error('child cleanup');
    },
  });
  assert.throws(() => controller.dispose(), AggregateError);
  assert.deepEqual(moves, [
    [1, 0],
    [0, 0],
  ]);
  assert.equal(controller.disposed, true);
});

void test('rectangle bodies sweep against live colliders through the attached movement path', () => {
  const obstacle = new Node2D({ x: 50, y: 20 });
  const world = new TopDownWorld({
    bounds: { x: 0, y: 0, width: 200, height: 200 },
    obstacles: [],
    colliders: [{ node: obstacle, width: 10, height: 20 }],
  });
  const actor = new Node2D({ x: 20, y: 25 });
  const collider = { node: actor.add(new Node2D()), width: 10, height: 10 };
  const body = actor.attach(new TopDownBody({ collider, world }));
  body.setVelocity(100, 0);
  body.fixedUpdate(1);
  assert.ok(Math.abs(actor.x - 40) < 0.001);
  obstacle.dispose();
  assert.equal(world.canReach({ x: 20, y: 30 }, { x: 100, y: 30 }), true);
  body.fixedUpdate(0.5);
  assert.ok(Math.abs(actor.x - 90) < 0.001);
  actor.dispose();
});

void test('motion reverses backwards locomotion but not strafing or idle', () => {
  const c = new TopDownController();
  const samples: unknown[] = [];
  c.configure({
    movement: { move() {} },
    directions: 8,
    animate: (...sample) => {
      samples.push(sample);
    },
  });
  c.move(-1, 0, false, { x: 1, y: 0 });
  c.move(0, 1, true, { x: 1, y: 0 });
  c.move(1, 0, false, { x: 1, y: 0 });
  c.stop();
  assert.deepEqual(samples, [
    ['walk', 'right', -1],
    ['run', 'right', 1],
    ['walk', 'right', 1],
    ['idle', 'right', 1],
  ]);
  c.dispose();
});
