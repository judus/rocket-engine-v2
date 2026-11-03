import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Node2D } from '../src/Node2D.js';
import { Scene2D } from '../src/Scene2D.js';
import type { ActionContext } from '../src/ActionContext.js';
import { Area2D, Collider2D, OverlapWorld2D } from '../src/physics/2d/index.js';
import { NodeScript2D, AreaScript2D } from '../src/scripts/index.js';
const shape = {
  rings: [
    [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
  ],
};
void test('general areas detect controller-independent transformed overlaps with filtering and disposal exits', () => {
  const world = new OverlapWorld2D(),
    owner = new Node2D();
  const area = world.register(
    new Area2D({ id: 'area', node: owner, shape, mask: 2 }),
  );
  const node = new Node2D({ x: 30 });
  const body = world.register(
    new Collider2D({ id: 'body', node, shape, layer: 2 }),
  );
  world.register(
    new Collider2D({ id: 'ignored', node: new Node2D(), shape, layer: 1 }),
  );
  world.register(new Collider2D({ id: 'self', node: owner, shape, layer: 2 }));
  const events: string[] = [];
  const sub = area.on('entered', (c) => {
    events.push('enter:' + c.id);
  });
  area.on('exited', (c) => {
    events.push('exit:' + c.id);
  });
  world.update();
  node.x = 10;
  world.update();
  assert.deepEqual(events, []);
  node.x = 5;
  node.visible = false;
  world.update();
  world.update();
  assert.deepEqual(events, ['enter:body']);
  body.enabled = false;
  world.update();
  assert.equal(events.at(-1), 'exit:body');
  body.enabled = true;
  node.rotation = 0.1;
  world.update();
  body.dispose();
  world.update();
  assert.equal(events.at(-1), 'exit:body');
  sub.dispose();
  area.dispose();
  world.update();
  world.dispose();
  world.dispose();
  assert.throws(() => world.update(), /disposed/);
  assert.throws(() => area.on('entered', () => {}), /disposed/);
  assert.throws(
    () =>
      world.register(new Collider2D({ id: 'x', node: new Node2D(), shape })),
    /disposed/,
  );
});
void test('area contracts reject invalid input, isolate callbacks and retain deterministic transitions', () => {
  const world = new OverlapWorld2D();
  assert.throws(
    () => new Collider2D({ id: '', node: new Node2D(), shape }),
    /Invalid/,
  );
  assert.throws(
    () => new Collider2D({ id: 'x', node: new Node2D(), shape, layer: -1 }),
    /32-bit/,
  );
  const area = world.register(
    new Area2D({ id: 'a', node: new Node2D(), shape }),
  );
  assert.throws(
    () =>
      world.register(new Collider2D({ id: 'a', node: new Node2D(), shape })),
    /Duplicate/,
  );
  const b = world.register(
    new Collider2D({ id: 'b', node: new Node2D(), shape }),
  );
  const calls: string[] = [];
  area.on('entered', () => {
    calls.push('first');
    assert.throws(() => world.update(), /updating/);
    area.dispose();
  });
  area.on('entered', () => {
    calls.push('second');
  });
  world.update();
  assert.deepEqual(calls, ['first']);
  b.node.dispose();
  world.update();
  world.dispose();
});
void test('class scripts start after attachment, dispatch area hooks and clean resources once in reverse order', () => {
  const node = new Node2D(),
    scene = new Scene2D(),
    overlaps = new OverlapWorld2D();
  const area = overlaps.register(new Area2D({ id: 'area', node, shape }));
  overlaps.register(new Collider2D({ id: 'other', node: new Node2D(), shape }));
  const calls: string[] = [];
  class Script extends AreaScript2D {
    override start(): undefined {
      this.own(() => {
        calls.push('cleanup');
      });
      calls.push('start');
    }
    override entered(other: Collider2D): undefined {
      calls.push(other.id);
    }
    override stop(): undefined {
      calls.push('stop');
    }
  }
  const ctx = {
    node,
    scene,
    overlaps,
    area,
    input: {} as ActionContext,
    nodes: new Map<string, Node2D>(),
  };
  const script = node.attach(new Script(ctx));
  overlaps.update();
  node.dispose();
  script.dispose();
  overlaps.dispose();
  assert.deepEqual(calls, ['start', 'other', 'stop', 'cleanup']);
  assert.throws(() => new Script({ ...ctx, area: undefined }), /requires/);
  const plain = new NodeScript2D({ ...ctx, node: new Node2D() });
  plain.start();
  plain.update(0, { dt: 0, time: 0 });
  plain.fixedUpdate(0, { dt: 0, time: 0, tick: 0 });
  plain.stop();
  plain.dispose();
  class Broken extends NodeScript2D {
    override start(): undefined {
      this.own(() => {
        throw Error('cleanup');
      });
      throw Error('start');
    }
  }
  const n = new Node2D();
  assert.throws(() => n.attach(new Broken({ ...ctx, node: n })), /startup/);
  n.dispose();
});

void test('script lifecycle rejects wrong ownership and cleans failed stop plus subscriptions', () => {
  const node = new Node2D(),
    world = new OverlapWorld2D();
  let cleaned = 0;
  const input = {
    subscribe: () => ({
      dispose: () => {
        cleaned++;
      },
    }),
  } as unknown as ActionContext;
  const ctx = {
    node,
    scene: new Scene2D(),
    nodes: new Map<string, Node2D>(),
    input,
    overlaps: world,
  };
  class Script extends NodeScript2D {
    acquire() {
      this.own(() => {});
    }
    override start(): undefined {
      this.onAction('use', () => {});
    }
    override stop(): undefined {
      throw Error('stop failed');
    }
  }
  const script = new Script(ctx);
  assert.throws(() => script.acquire(), /Acquire/);
  assert.throws(() => script.onAttach(new Node2D()), /once/);
  script.onAttach(node);
  assert.throws(() => script.onAttach(node), /once/);
  assert.throws(() => script.dispose(), /cleanup failed/);
  script.dispose();
  assert.equal(cleaned, 1);
  const area = world.register(new Area2D({ id: 'a', node, shape }));
  const plain = new AreaScript2D({ ...ctx, area });
  plain.onAttach(node);
  plain.entered(area);
  plain.exited(area);
  world.register(new Collider2D({ id: 'b', node: new Node2D(), shape }));
  world.update();
  area.enabled = false;
  world.update();
  plain.dispose();
  world.dispose();
});
