import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayerControls } from '../src/PlayerControls.js';
import { TopDownControl, movementFacing } from '../src/top-down/index.js';

void test('local player slots exclusively own targets; failed acquisition preserves ownership', () => {
  const a = {},
    b = {},
    invalid = {};
  const calls: string[] = [];
  const players = new PlayerControls<object>((target, player) => {
    if (target === invalid) throw new Error('invalid');
    return {
      fixedUpdate() {
        calls.push(player);
      },
      dispose() {
        calls.push('release:' + player);
      },
    };
  });
  assert.throws(() => players.control(' ', a), /Player ID/);
  players.control('one', a);
  players.control('two', b);
  assert.equal(players.playerOf(a), 'one');
  assert.equal(players.isControlled(a), true);
  assert.throws(() => players.control('two', a), /already controlled/);
  assert.throws(() => players.control('one', invalid), /invalid/);
  assert.equal(players.target('one'), a);
  players.control('one', a);
  players.fixedUpdate();
  assert.deepEqual(calls, ['one', 'two']);
  players.control('two', null);
  players.control('one', b);
  assert.equal(players.isControlled(a), false);
  assert.equal(players.target('one'), b);
  players.control('one', null);
  players.control('one', a);
  players.dispose();
  players.dispose();
  assert.equal(players.target('one'), undefined);
  assert.throws(() => players.control('one', a), /disposed/);
  assert.throws(() => players.fixedUpdate(), /disposed/);
});

void test('cleanup visits every slot even when a release fails', () => {
  let released = 0;
  const players = new PlayerControls<object>(() => ({
    fixedUpdate() {},
    dispose() {
      released++;
      throw new Error('release');
    },
  }));
  players.control('one', {});
  assert.throws(() => players.control('one', {}), /release/);
  players.control('two', {});
  assert.throws(() => players.dispose(), AggregateError);
  assert.equal(released, 3);
  assert.equal(players.target('one'), undefined);
});

void test('pointer facing is independent of movement; release idles, missing pointer retains facing', () => {
  let pointer: { x: number; y: number } | null = { x: 0, y: -10 };
  const axes: Record<string, number> = { x: 1, y: 0, run: 1 };
  const moves: number[][] = [],
    animations: string[] = [];
  const control = new TopDownControl({
    input: { value: (name) => axes[name]! },
    movement: {
      move(x, y, run) {
        moves.push([x, y, Number(run)]);
      },
    },
    axes: { horizontal: 'x', vertical: 'y' },
    run: 'run',
    facing: 'pointer',
    directions: 8,
    position: () => ({ x: 0, y: 0 }),
    pointer: () => pointer,
    animate: (state, facing) => {
      animations.push(state + ':' + facing);
    },
  });
  control.fixedUpdate();
  assert.deepEqual(moves[0], [1, 0, 1]);
  assert.equal(animations[0], 'run:up');
  axes.x = 0;
  pointer = null;
  control.fixedUpdate();
  assert.equal(animations.at(-1), 'idle:up');
  pointer = { x: 0, y: 0 };
  control.fixedUpdate();
  control.release();
  assert.deepEqual(moves.at(-1), [0, 0, 0]);
  assert.equal(animations.at(-1), 'idle:up');
  pointer = { x: NaN, y: 1 };
  assert.throws(() => control.fixedUpdate(), /finite/);
});

void test('movement facing supports directional actions and four/eight-way sectors', () => {
  let state = '';
  const options = {
    input: { value: (name: string) => (name === 'left' ? 1 : 0) },
    movement: { move() {} },
    axes: { up: 'up', down: 'down', left: 'left', right: 'right' },
    position: () => ({ x: 0, y: 0 }),
    animate: (s: string, f: string) => {
      state = s + f;
    },
  };
  new TopDownControl(options).fixedUpdate();
  assert.equal(state, 'walkleft');
  assert.throws(
    () => new TopDownControl({ ...options, facing: 'pointer' }),
    /pointer source/,
  );
  assert.equal(movementFacing(1, 0, 4), 'right');
  assert.equal(movementFacing(0, 1, 4), 'down');
  assert.equal(movementFacing(0, -1, 4), 'up');
  assert.equal(movementFacing(1, -1, 8), 'up_right');
});
