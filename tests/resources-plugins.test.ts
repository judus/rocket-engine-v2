import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceCatalogue, ResourceType } from '../src/resources/index.js';
import { PluginSession, RocketPlugin } from '../src/plugins/index.js';
import {
  productionConfiguration,
  productionPlugin,
  Simulation,
} from '../src/plugins/production/index.js';

const item = new ResourceType('game.item', 1, (value) => {
  if (
    !value ||
    typeof value !== 'object' ||
    !('label' in value) ||
    typeof value.label !== 'string'
  )
    throw new Error('Item requires label');
  return { label: value.label };
});
const reward = new ResourceType(
  'game.reward',
  1,
  (value) => {
    if (typeof value !== 'string') throw new Error('Reward requires item ID');
    return value;
  },
  (id) => [item.ref(id)],
);
const apple = {
  id: 'apple',
  type: item.id,
  version: 1,
  data: { label: 'Apple' },
};
const prize = { id: 'prize', type: reward.id, version: 1, data: 'apple' };

void test('catalogue owns immutable validated snapshots, typed lookup and reference queries', () => {
  const input = structuredClone([prize, apple]);
  const catalogue = new ResourceCatalogue([item, reward], input);
  input[1]!.data = 'changed';
  assert.equal(catalogue.require(item, 'apple').data.label, 'Apple');
  assert.deepEqual(
    catalogue.all(item).map((r) => r.id),
    ['apple'],
  );
  assert.deepEqual(catalogue.references('prize'), [item.ref('apple')]);
  assert.deepEqual(catalogue.usedBy('apple'), ['prize']);
  assert.deepEqual(catalogue.references('apple'), []);
  assert.ok(Object.isFrozen(catalogue.require(item, 'apple').data));
  assert.ok(Object.isFrozen(catalogue.all(item)));
  assert.throws(
    () =>
      Object.assign(catalogue.require(item, 'apple').data, { label: 'Bad' }),
    TypeError,
  );
  assert.throws(
    () => catalogue.require(reward, 'apple'),
    /expected resource type/,
  );
  assert.throws(() => catalogue.require(item, 'missing'), /Unknown resource/);
  assert.throws(() => catalogue.references('missing'), /Unknown resource/);
  assert.throws(() => catalogue.usedBy('missing'), /Unknown resource/);
  assert.throws(
    () => catalogue.all(new ResourceType(item.id, 1, (value) => value)),
    /not registered/,
  );
});

void test('invalid documents and unresolved references fail before a catalogue is published', () => {
  assert.throws(
    () => new ResourceCatalogue([item, item], []),
    /Duplicate resource type/,
  );
  assert.throws(() => new ResourceCatalogue([item], {}), /expected an array/);
  assert.throws(
    () => new ResourceCatalogue([item], [null]),
    /Invalid resource document/,
  );
  assert.throws(
    () => new ResourceCatalogue([item], [apple, apple]),
    /Duplicate resource ID/,
  );
  assert.throws(
    () => new ResourceCatalogue([], [apple]),
    /unknown resource type/,
  );
  assert.throws(
    () => new ResourceCatalogue([item], [{ ...apple, version: 0 }]),
    /expected game.item version/,
  );
  assert.throws(
    () => new ResourceCatalogue([item], [{ ...apple, extra: 1 }]),
    /expected id, type/,
  );
  assert.throws(
    () => new ResourceCatalogue([item], [{ ...apple, data: {} }]),
    /Invalid resource apple/,
  );
  assert.throws(
    () => new ResourceCatalogue([item, reward], [prize]),
    /missing resource apple/,
  );
  assert.throws(
    () =>
      new ResourceCatalogue([item, reward], [prize, { ...prize, id: 'apple' }]),
    /must have type/,
  );
  assert.throws(() => new ResourceType('', 1, (value) => value), /identifier/);
  assert.throws(() => new ResourceType('x', 0, (value) => value), /version/);
  assert.throws(() => item.ref(' '), /identifier/);
});

void test('JSON boundaries reject silent data loss and freeze nested arrays; reference cycles are IDs only', () => {
  const raw = new ResourceType('raw', 1, (value) => value);
  for (const value of [
    undefined,
    Infinity,
    NaN,
    new Map(),
    new Date(),
    () => 1,
    1n,
  ]) {
    assert.throws(
      () =>
        new ResourceCatalogue(
          [raw],
          [{ id: 'x', type: raw.id, version: 1, data: value }],
        ),
    );
  }
  const cycle: unknown[] = [];
  cycle.push(cycle);
  assert.throws(() => new ResourceCatalogue([raw], cycle), /cyclic data/);
  const record = Object.assign(Object.create(null) as Record<string, unknown>, {
    values: [null, true, 3],
  });
  const catalogue = new ResourceCatalogue(
    [raw],
    [{ id: 'x', type: raw.id, version: 1, data: record }],
  );
  const result = catalogue.require(raw, 'x').data as { values: unknown[] };
  assert.ok(Object.isFrozen(result.values));
  const self = new ResourceType(
    'self',
    1,
    () => 'self',
    () => [{ id: 'self', type: 'self' }],
  );
  assert.doesNotThrow(
    () =>
      new ResourceCatalogue(
        [self],
        [{ id: 'self', type: 'self', version: 1, data: null }],
      ),
  );
});

void test('plugins start dependencies first and own reverse, once-only teardown', () => {
  const events: string[] = [];
  const base = new RocketPlugin({
    id: 'base',
    resourceTypes: [item],
    start: ({ own, resources }) => {
      events.push('base');
      own(() => {
        events.push('stop base');
      });
      return resources.require(item, 'apple').data;
    },
  });
  const child = new RocketPlugin({
    id: 'child',
    requires: [base],
    start: (context) => {
      events.push(context.require(base).label);
      context.own(() => {
        events.push('stop child');
      });
      return 42;
    },
  });
  const session = new PluginSession([child, base], [apple]);
  assert.equal(session.require(child), 42);
  assert.deepEqual(events, ['base', 'Apple']);
  assert.throws(
    () => session.require(new RocketPlugin({ id: 'child', start: () => 0 })),
    /not started/,
  );
  session.dispose();
  session.dispose();
  assert.deepEqual(events, ['base', 'Apple', 'stop child', 'stop base']);
  assert.throws(() => session.require(base), /disposed/);
});

void test('plugin preflight rejects dependency and content failures without startup side effects', () => {
  let starts = 0;
  const base = new RocketPlugin({
    id: 'base',
    resourceTypes: [item],
    start: () => {
      starts++;
    },
  });
  const child = new RocketPlugin({
    id: 'child',
    requires: [base],
    start: () => {},
  });
  assert.throws(() => new PluginSession([child]), /Missing plugin dependency/);
  assert.throws(() => new PluginSession([base, base]), /Duplicate plugin/);
  assert.throws(
    () => new PluginSession([base], [{ ...apple, version: 2 }]),
    /version/,
  );
  assert.equal(starts, 0);
  assert.throws(
    () => new RocketPlugin({ id: '', start: () => {} }),
    /Plugin ID/,
  );
  assert.throws(
    () => new RocketPlugin({ id: 'async', start: async () => 1 }),
    /synchronous/,
  );
  const cyclic: RocketPlugin<unknown> = {
    id: 'cycle',
    requires: [],
    resourceTypes: [],
    uses: [],
    start: () => {},
  };
  Object.assign(cyclic, { requires: [cyclic] });
  assert.throws(() => new PluginSession([cyclic]), /Cyclic plugin/);
});

void test('startup failure rolls back the failing plugin and dependencies; cleanup errors retain cause', () => {
  const events: string[] = [];
  const base = new RocketPlugin({
    id: 'base',
    start: ({ own }) => {
      own(() => {
        events.push('base');
      });
      return 1;
    },
  });
  const failed = new RocketPlugin({
    id: 'failed',
    requires: [base],
    start: ({ own }) => {
      own(() => {
        events.push('failed');
      });
      throw new Error('setup failed');
    },
  });
  assert.throws(() => new PluginSession([base, failed]), /setup failed/);
  assert.deepEqual(events, ['failed', 'base']);
  const badCleanup = new RocketPlugin({
    id: 'bad',
    start: ({ own }) => {
      own(() => {
        throw new Error('cleanup failed');
      });
      throw new Error('original failure');
    },
  });
  assert.throws(
    () => new PluginSession([badCleanup]),
    (error: unknown) =>
      error instanceof AggregateError &&
      error.errors[0] instanceof Error &&
      error.errors[0].message === 'original failure',
  );
  const undeclared = new RocketPlugin({
    id: 'undeclared',
    start: (context) => context.require(base),
  });
  assert.throws(
    () => new PluginSession([base, undeclared]),
    /undeclared dependency/,
  );
  const promise = new RocketPlugin({
    id: 'promise',
    start: () => Promise.resolve(1),
  });
  assert.throws(() => new PluginSession([promise]), /synchronous/);
});

const configuration = {
  resources: [
    { id: 'ore', label: 'Ore', kind: 'material' },
    { id: 'metal', label: 'Metal', kind: 'material' },
  ],
  recipes: [
    {
      id: 'refine',
      label: 'Refine',
      durationSeconds: 0.05,
      inputs: { ore: 1 },
      outputs: { metal: 1 },
    },
  ],
  facilities: [
    {
      id: 'refinery',
      label: 'Refinery',
      category: 'industry',
      recipes: ['refine'],
      constructionCost: {},
    },
  ],
};
const productionDocument = {
  id: 'economy',
  type: productionConfiguration.id,
  version: 1,
  data: configuration,
};
void test('production plugin uses Workshop simulation, isolated state and unchanged saves', () => {
  const plugin = productionPlugin('economy');
  const first = new PluginSession([plugin], [productionDocument]);
  const second = new PluginSession([plugin], [productionDocument]);
  const sim = first.require(plugin);
  sim.createInventory({
    id: 'site',
    capacityPerMaterial: 10,
    initial: { ore: 1 },
  });
  assert.equal(sim.addFacility('refinery', 'site').ok, true);
  sim.advance(0.1);
  assert.equal(sim.inventory('site').summary().quantities.metal, 1);
  assert.throws(() => second.require(plugin).inventory('site'));
  const restored = Simulation.restore(sim.save());
  assert.deepEqual(restored.save(), sim.save());
  assert.deepEqual(
    first.resources.require(productionConfiguration, 'economy').data,
    configuration,
  );
  first.dispose();
  second.dispose();
});
void test('production fails invalid domain definitions before starting any plugin', () => {
  let started = false;
  const marker = new RocketPlugin({
    id: 'marker',
    start: () => {
      started = true;
    },
  });
  const plugin = productionPlugin('economy');
  assert.throws(
    () =>
      new PluginSession(
        [marker, plugin],
        [{ ...productionDocument, data: { ...configuration, resources: [] } }],
      ),
    /Invalid resource economy/,
  );
  assert.equal(started, false);
  assert.throws(
    () => new PluginSession([plugin], [{ ...productionDocument, data: null }]),
    /Invalid resource economy/,
  );
  assert.throws(
    () => new PluginSession([plugin], []),
    /Unknown resource: economy/,
  );
});
