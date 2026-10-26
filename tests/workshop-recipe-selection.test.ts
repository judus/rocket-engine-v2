import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from 'production-workshop';

function fixture() {
  const simulation = new Simulation({
    resources: [
      { id: 'ore', label: 'Ore', kind: 'material' },
      { id: 'metal', label: 'Metal', kind: 'material' },
    ],
    recipes: ['first', 'second'].map((id) => ({
      id,
      label: id,
      durationSeconds: 1,
      inputs: { ore: 2 },
      outputs: { metal: 1 },
    })),
    facilities: [
      {
        id: 'machine',
        label: 'Machine',
        category: 'test',
        recipes: ['first', 'second'],
        constructionCost: {},
      },
    ],
  });
  simulation.createInventory({
    id: 'stock',
    capacityPerMaterial: 10,
    initial: { ore: 8 },
  });
  const result = simulation.addFacility('machine', 'stock');
  if (!result.ok) throw new Error(result.reason);
  return { simulation, id: result.facilityId };
}
void test('recipe selection pauses retained batches, resumes without double consumption and survives restore', () => {
  const { simulation: s, id } = fixture();
  s.selectRecipe(id, 'first');
  s.advance(0.4);
  const progress = s.facilitySnapshot(id).jobs[0]!.progress;
  assert.ok(progress > 0);
  assert.equal(s.inventory('stock').quantity('ore'), 6);
  s.selectRecipe(id, 'second');
  s.advance(0.4);
  assert.equal(s.facilitySnapshot(id).jobs[0]!.progress, progress);
  assert.equal(s.inventory('stock').quantity('ore'), 4);
  const restored = Simulation.restore(s.save());
  restored.selectRecipe(id, null);
  const paused = restored.save();
  restored.advance(2);
  assert.deepEqual(
    restored.inventory('stock').summary().quantities,
    s.inventory('stock').summary().quantities,
  );
  assert.equal(restored.facilitySnapshot(id).jobs[0]!.progress, progress);
  restored.selectRecipe(id, 'first');
  restored.advance(0.7);
  assert.equal(restored.inventory('stock').quantity('metal'), 1);
  assert.equal(restored.facilitySnapshot(id).jobs[1]!.batchesCompleted, 0);
  assert.equal(paused.version, 8);
  const before = restored.save();
  assert.throws(() => restored.selectRecipe(id, 'unknown'), /not available/);
  assert.deepEqual(restored.save(), before);
  assert.throws(
    () => Simulation.restore({ ...before, version: 7 }),
    /unsupported/,
  );
  const corrupt = structuredClone(before);
  delete (corrupt.facilities[0]!.jobs[0] as Partial<{ enabled: boolean }>)
    .enabled;
  assert.throws(() => Simulation.restore(corrupt), /job state/);
});
void test('deselection releases unconsumed reservations and suppresses material demands', () => {
  const { simulation: s, id } = fixture();
  s.withdraw('stock', { ore: 7 });
  s.selectRecipe(id, 'first');
  s.advance(0.1);
  assert.equal(s.inventory('stock').available('ore'), 0);
  s.selectRecipe(id, 'second');
  assert.equal(s.inventory('stock').available('ore'), 1);
  assert.ok(s.materialDemands().every((d) => d.jobId !== `${id}.job-0`));
  s.selectRecipe(id, null);
  assert.equal(s.materialDemands().length, 0);
  assert.equal(s.validateState().ok, true);
});

void test('a deselected batch cannot unload its pending output until reselected', () => {
  const { simulation: s, id } = fixture();
  s.selectRecipe(id, 'first');
  s.advance(0.4);
  s.deposit('stock', { metal: 10 });
  s.advance(1);
  assert.equal(s.facilitySnapshot(id).jobs[0]!.state, 'output-blocked');
  s.selectRecipe(id, null);
  s.withdraw('stock', { metal: 10 });
  s.advance(1);
  assert.equal(s.inventory('stock').quantity('metal'), 0);
  assert.equal(s.facilitySnapshot(id).jobs[0]!.progress, 1);
  s.selectRecipe(id, 'first');
  s.advance(0.05);
  assert.equal(s.inventory('stock').quantity('metal'), 1);
  assert.equal(s.facilitySnapshot(id).jobs[0]!.batchesCompleted, 1);
});
