import test from 'node:test';
import assert from 'node:assert/strict';
import { ProductionRuntime } from '../games/farwake/production/ProductionRuntime.js';

void test('post-commit observer failure settles adapters and surfaces failure without replaying stock production', () => {
  const runtime = new ProductionRuntime({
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
        category: 'test',
        recipes: ['refine'],
        constructionCost: {},
      },
    ],
  });
  const sim = runtime.simulation;
  sim.createInventory({
    id: 'site',
    capacityPerMaterial: 10,
    initial: { ore: 1 },
  });
  const built = sim.addFacility('refinery', 'site');
  assert.equal(built.ok, true);
  let committed = 0,
    published = 0;
  const remove = runtime.register('site', {
    productionCommitted: () => {
      committed++;
    },
    publishProduction: () => {
      published++;
    },
  });
  assert.throws(
    () =>
      runtime.register('site', {
        productionCommitted: () => {},
        publishProduction: () => {},
      }),
    /registration/,
  );
  const stop = sim.onEvent((e) => {
    if (e.type === 'batch-completed') throw new Error('observer failed');
  });
  assert.throws(() => runtime.advance(0.1), /committed reporting/);
  assert.equal(committed, 1);
  assert.equal(published, 1);
  assert.equal(sim.inventory('site').summary().quantities.metal, 1);
  assert.equal(sim.inventory('site').summary().quantities.ore, 0);
  stop();
  runtime.advance(0.05);
  assert.equal(sim.inventory('site').summary().quantities.metal, 1);
  assert.equal(committed, 2);
  remove();
  runtime.advance(0.05);
  assert.equal(committed, 2);
});

void test('interrupting power retains active recipe work and inputs until service returns', () => {
  const runtime = new ProductionRuntime({
    resources: [
      { id: 'ore', label: 'Ore', kind: 'material' },
      { id: 'metal', label: 'Metal', kind: 'material' },
    ],
    recipes: [
      {
        id: 'refine',
        label: 'Refine',
        durationSeconds: 1,
        inputs: { ore: 1 },
        outputs: { metal: 1 },
      },
    ],
    facilities: [
      {
        id: 'refinery',
        label: 'Refinery',
        category: 'test',
        recipes: ['refine'],
        constructionCost: {},
        operatingConditions: ['powered'],
      },
    ],
  });
  const sim = runtime.simulation;
  sim.createInventory({
    id: 'site',
    capacityPerMaterial: 10,
    initial: { ore: 2 },
  });
  const built = sim.addFacility('refinery', 'site');
  if (!built.ok) throw Error(built.reason);
  sim.setFacilityCondition(built.facilityId, 'powered', true);
  runtime.advance(0.3);
  const active = sim.facilitySnapshot(built.facilityId).jobs[0]!;
  const stock = sim.inventory('site').summary().quantities;
  assert.ok(active.progress > 0);
  sim.setFacilityCondition(built.facilityId, 'powered', false);
  runtime.advance(1);
  const paused = sim.facilitySnapshot(built.facilityId).jobs[0]!;
  assert.equal(paused.progress, active.progress);
  assert.deepEqual(sim.inventory('site').summary().quantities, stock);
  assert.equal(paused.batchesCompleted, 0);
  sim.setFacilityCondition(built.facilityId, 'powered', true);
  runtime.advance(0.8);
  assert.equal(
    sim.facilitySnapshot(built.facilityId).jobs[0]!.batchesCompleted,
    1,
  );
  assert.equal(sim.inventory('site').summary().quantities.metal, 1);
});
