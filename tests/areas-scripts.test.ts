import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Node2D, type Behavior } from '../src/Node2D.js';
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
      assert.equal(this.area.overlaps.has(other), true);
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
  script.onAttached(node);
  assert.throws(() => script.onAttach(node), /once/);
  assert.throws(() => script.dispose(), /cleanup failed/);
  script.dispose();
  assert.equal(cleaned, 1);
  const area = world.register(new Area2D({ id: 'a', node, shape }));
  const plain = new AreaScript2D({ ...ctx, area });
  node.attach(plain);
  plain.entered(area);
  plain.exited(area);
  world.register(new Collider2D({ id: 'b', node: new Node2D(), shape }));
  world.update();
  area.enabled = false;
  world.update();
  plain.dispose();
  world.dispose();
});

void test('area overlap views are read-only, live and published before all callbacks', () => {
  const world = new OverlapWorld2D();
  const a = world.register(
    new Area2D({ id: 'a', node: new Node2D(), shape, layer: 1, mask: 2 }),
  );
  const b = world.register(
    new Area2D({ id: 'b', node: new Node2D(), shape, layer: 2, mask: 1 }),
  );
  const view = a.overlaps;
  assert.equal(view.size, 0);
  assert.equal('add' in view, false);
  assert.equal('delete' in view, false);
  assert.equal('clear' in view, false);
  assert.equal(Object.isFrozen(view), true);
  a.on('entered', (other) => {
    assert.equal(view.has(other), true);
    assert.equal(b.overlaps.has(a), true);
  });
  a.on('exited', (other) => {
    assert.equal(view.has(other), false);
    assert.equal(b.overlaps.size, 0);
  });
  world.update();
  assert.equal(a.overlaps, view);
  assert.deepEqual([...view], [b]);
  assert.deepEqual([...view.keys()], [b]);
  assert.deepEqual([...view.values()], [b]);
  assert.deepEqual([...view.entries()], [[b, b]]);
  const receiver = {};
  view.forEach(function (this: object, value, key, set) {
    assert.equal(this, receiver);
    assert.equal(value, b);
    assert.equal(key, b);
    assert.equal(set, view);
  }, receiver);
  b.enabled = false;
  assert.equal(view.size, 1); // Last detection snapshot until the next update.
  world.update();
  assert.equal(view.size, 0);
  b.enabled = true;
  world.update();
  b.dispose();
  world.update();
  assert.equal(view.size, 0);
  world.dispose();
});

void test('overlap state needs no script hooks and clears on area or owner disposal and teardown', () => {
  for (const teardown of ['area', 'owner', 'world'] as const) {
    const world = new OverlapWorld2D();
    const node = new Node2D();
    const area = world.register(new Area2D({ id: 'a', node, shape }));
    const other = world.register(
      new Collider2D({ id: 'b', node: new Node2D(), shape }),
    );
    node.attach(
      new AreaScript2D({
        node,
        scene: new Scene2D(),
        overlaps: world,
        area,
        input: {} as ActionContext,
        nodes: new Map(),
      }),
    );
    let exits = 0;
    area.on('exited', () => {
      exits++;
    });
    world.update();
    assert.equal(area.overlaps.has(other), true);
    if (teardown === 'area') area.dispose();
    else if (teardown === 'owner') node.dispose();
    else world.dispose();
    assert.equal(area.overlaps.size, 0);
    assert.equal(exits, 0);
    world.dispose();
  }
});

void test('script startup runs after attachment and cleans created child resources on Stop or failure', () => {
  for (const fail of [false, true]) {
    const node = new Node2D();
    let starts = 0,
      stops = 0,
      updates = 0;
    let child: Node2D | undefined;
    class Script extends NodeScript2D {
      override start(): undefined {
        starts++;
        child = this.node.add(new Node2D());
        this.own(() => {
          child!.dispose();
        });
        if (fail) throw new Error('startup failure');
      }
      override stop(): undefined {
        stops++;
      }
      override update(): undefined {
        updates++;
      }
    }
    const script = new Script({
      node,
      scene: new Scene2D(),
      input: {} as ActionContext,
      nodes: new Map(),
      overlaps: new OverlapWorld2D(),
    });
    if (fail) {
      assert.throws(() => node.attach(script), /startup failure/);
      assert.equal(child?.disposed, true);
      assert.equal(node.children.length, 0);
    } else {
      node.attach(script);
      assert.equal(node.children.length, 1);
      node.update(0, { dt: 0, time: 0 });
      assert.equal(updates, 1);
      node.remove(script);
      assert.equal(child?.disposed, true);
    }
    node.update(0, { dt: 0, time: 0 });
    assert.equal(updates, fail ? 0 : 1);
    assert.equal(starts, 1);
    assert.equal(stops, 1);
    assert.throws(() => script.onAttached(node), /once/);
    node.dispose();
    assert.equal(stops, 1);
  }
});

void test('post-attachment startup sees installed dependencies and preserves cleanup errors', () => {
  const node = new Node2D();
  const calls: string[] = [];
  const childBehavior = {
    requires: [] as Behavior[],
    dispose(): undefined {
      calls.push('child cleanup');
    },
  };
  const behavior = {
    onAttach(): undefined {
      calls.push('attach');
    },
    onAttached(): undefined {
      calls.push('ready');
      childBehavior.requires.push(behavior);
      node.attach(childBehavior);
    },
    dispose(): undefined {
      calls.push('cleanup');
    },
  };
  node.attach(behavior);
  assert.deepEqual(calls, ['attach', 'ready']);
  node.remove(childBehavior);
  node.remove(behavior);
  assert.deepEqual(calls, ['attach', 'ready', 'child cleanup', 'cleanup']);
  assert.throws(
    () =>
      node.attach({
        onAttached(): undefined {
          throw new Error('startup');
        },
        dispose(): undefined {
          throw new Error('cleanup');
        },
      }),
    /startup and cleanup failed/,
  );
});
