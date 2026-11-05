import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Input,
  PlayerInputs,
  PlayerControls,
  Rocket,
  Scene2D,
} from '../src/index.js';
import { Key, withHost } from './helpers/inputHost.js';

void test('two players share a keyboard with independent action names, ownership and releases', () =>
  withHost(async (host) => {
    const app = new Rocket(),
      scene = app.scene(new Scene2D());
    const inputs = new PlayerInputs(app.use(Input), scene);
    const preset = (negative: string, positive: string) => ({
      capture: 'focus' as const,
      actions: {
        move: { kind: 'axis' as const, mapping: { negative, positive } },
      },
    });
    inputs.add('one', preset('KeyA', 'KeyD'));
    inputs.add('two', preset('ArrowLeft', 'ArrowRight'));
    assert.throws(() => inputs.add('one', preset('KeyA', 'KeyD')), /duplicate/);
    assert.throws(() => inputs.add(' ', preset('KeyA', 'KeyD')), /Invalid/);
    assert.throws(() => inputs.get('missing'), /Unknown/);
    assert.throws(() => inputs.add('bad', preset('', 'KeyD')), /binding/i);
    assert.throws(() => inputs.get('bad'), /Unknown/);
    const a = { value: 0 },
      b = { value: 0 },
      c = { value: 0 };
    const players = new PlayerControls<typeof a>((target, id) => ({
      fixedUpdate() {
        target.value = inputs.get(id).value('move');
      },
      dispose() {
        target.value = 0;
      },
    }));
    players.control('one', a);
    players.control('two', b);
    const view = app.view({ target: host.target, scene });
    assert.throws(
      () => inputs.bind({ ...view, disposed: true } as typeof view),
      /live/,
    );
    inputs.bind(view);
    assert.throws(
      () => inputs.add('late', preset('KeyJ', 'KeyL')),
      /after binding/,
    );
    assert.throws(() => inputs.bind(view), /already bound/);
    await app.start();
    view.canvas.focus();
    view.canvas.dispatchEvent(new Key('keydown', 'KeyD'));
    host.frame(0);
    players.fixedUpdate();
    assert.deepEqual([a.value, b.value], [1, 0]);
    view.canvas.dispatchEvent(new Key('keydown', 'ArrowLeft'));
    host.frame(16);
    players.fixedUpdate();
    assert.deepEqual([a.value, b.value], [1, -1]);
    players.control('one', c);
    players.fixedUpdate();
    assert.deepEqual([a.value, b.value, c.value], [0, -1, 1]);
    assert.throws(() => players.control('one', b), /already controlled/);
    view.canvas.dispatchEvent(new Key('keyup', 'KeyD'));
    host.frame(32);
    players.fixedUpdate();
    assert.deepEqual([b.value, c.value], [-1, 0]);
    host.document.defaultView.dispatchEvent(new Event('blur'));
    host.frame(48);
    players.fixedUpdate();
    assert.equal(b.value, 0);
    players.dispose();
    inputs.dispose();
    inputs.dispose();
    assert.throws(() => inputs.get('one'), /disposed/);
    assert.throws(
      () => inputs.add('three', preset('KeyA', 'KeyD')),
      /disposed/,
    );
    assert.throws(() => inputs.bind(view), /disposed/);
    await app.dispose();
  }));
