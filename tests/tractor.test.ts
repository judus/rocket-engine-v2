import test from 'node:test';
import assert from 'node:assert/strict';
import { miningFixture } from './helpers/miningSetup.js';
import { gunshipSetup } from './helpers/shipSetup.js';
import {
  ShipTractor,
  tractorDefinition,
} from '../games/farwake/mining/ShipTractor.js';
import { miningLaser } from '../games/farwake/mining/MiningDefinition.js';
import { OnboardProduction } from '../games/farwake/application/OnboardProduction.js';
import { miningView } from '../games/farwake/visuals/MiningView.js';

function pickup(options: Parameters<typeof miningFixture>[0] = {}) {
  const f = miningFixture(options);
  const field = f.field();
  const collector = new ShipTractor(f.session.ship, f.session.mining);
  collector.setField(field);
  const seed = (z: number, units = 1) =>
    field.extract('ore-rock', units * miningLaser.joulesPerOre, {
      x: 0,
      y: 0,
      z,
    });
  const step = (count = 1, dt = 0.05) => {
    for (let n = 0; n < count; n++) {
      f.step(1, 'piloted', dt);
      collector.fixedUpdate(dt);
    }
  };
  f.session.ship.cargo.requestEnabled(true);
  step(70);
  return { ...f, field, collector, seed, step };
}

void test('automatic tractor pulls visible fragments and transfers Workshop stock exactly once at capture', () => {
  const f = pickup();
  try {
    f.seed(250, 2);
    const before = f.field.fragments[0]!;
    f.step();
    const reading = f.collector.telemetry;
    assert.equal(reading.status, 'pulling');
    assert.equal(reading.fragments[0]!.ore, 2);
    assert.ok(reading.fragments[0]!.position.z < before.position.z);
    assert.equal(reading.cargoOre, 0, 'no inventory grant while in transit');
    assert.ok(Object.isFrozen(reading.fragments[0]!.position));
    const view = miningView();
    view.update(f.session.mining.telemetry, reading);
    const node = view.root.children.find((n) => n.name === before.id)!;
    assert.ok(node);
    assert.ok(
      view.root.children.some((n) => n.name.startsWith('beam-tractor-')),
    );
    f.step(70);
    const done = f.collector.telemetry;
    assert.equal(done.cargoOre, 2);
    assert.equal(done.collectedUnits, 2);
    assert.equal(done.fragments.length, 0);
    assert.equal(
      f.session.ship.production.inventory(before.inventoryId).quantity('ore'),
      0,
    );
    view.update(f.session.mining.telemetry, done);
    assert.equal(view.root.children.length, 0);
    f.step(50);
    assert.equal(f.collector.telemetry.cargoOre, 2);
    assert.equal(
      f.field.deposit('ore-rock').total - f.field.deposit('ore-rock').remaining,
      2,
    );
  } finally {
    f.session.dispose();
  }
});

void test('tractor range and first-surface occlusion prevent remote or through-station pickup', () => {
  for (const options of [{}, { station: true }]) {
    const f = pickup(options);
    try {
      f.seed(options.station ? 250 : tractorDefinition.rangeM + 20);
      const position = f.field.fragments[0]!.position;
      f.step(100);
      assert.deepEqual(f.field.fragments[0]!.position, position);
      assert.equal(f.collector.telemetry.cargoOre, 0);
      assert.equal(
        f.collector.telemetry.status,
        options.station ? 'obstructed' : 'ready',
      );
    } finally {
      f.session.dispose();
    }
  }
});

void test('cargo power, heat and health stop tractor motion; restoration resumes the same fragment', () => {
  const hot = {
    ...gunshipSetup.profile,
    cargo: {
      ...gunshipSetup.profile.cargo,
      thermal: {
        ...gunshipSetup.profile.cargo.thermal,
        heatCapacityJPerK: 100000,
        wasteHeatFraction: 1,
        tripTemperatureK: 301,
        restartTemperatureK: 300,
      },
    },
  };
  for (const mode of ['off', 'failed', 'heat', 'empty'] as const) {
    const f = pickup(
      mode === 'heat'
        ? { profile: hot }
        : mode === 'empty'
          ? { empty: true }
          : {},
    );
    try {
      if (mode === 'off') f.session.ship.cargo.requestEnabled(false);
      if (mode === 'failed') f.session.ship.cargo.damage(100);
      f.step();
      f.seed(250);
      const before = f.field.fragments[0]!.position;
      f.step(10);
      assert.equal(f.collector.telemetry.status, 'cargo unavailable');
      assert.deepEqual(f.field.fragments[0]!.position, before);
      assert.equal(f.collector.telemetry.cargoOre, 0);
      if (mode === 'off' || mode === 'failed') {
        f.session.ship.cargo.requestEnabled(true);
        if (mode === 'failed') f.session.ship.cargo.repair(100);
        f.step(130);
        assert.equal(f.collector.telemetry.cargoOre, 1);
      }
    } finally {
      f.session.dispose();
    }
  }
});

void test('tractor travel is fixed-rate independent and damaged cargo derates speed', () => {
  const positions = [];
  for (const dt of [0.05, 1 / 60]) {
    const f = pickup();
    try {
      f.seed(250);
      f.step(Math.round(1 / dt), dt);
      positions.push(f.field.fragments[0]!.position.z);
    } finally {
      f.session.dispose();
    }
  }
  assert.ok(Math.abs(positions[0]! - positions[1]!) < 1e-7);
  const damaged = pickup();
  try {
    damaged.session.ship.cargo.damage(50);
    damaged.seed(250);
    damaged.step(20);
    assert.ok(Math.abs(damaged.field.fragments[0]!.position.z - 200) < 0.01);
  } finally {
    damaged.session.dispose();
  }
});

void test('refused cargo admission preserves loose stock and observer errors acknowledge committed pickup once', () => {
  const refused = pickup();
  try {
    const production = refused.session.ship.production;
    production.setInventoryRules(refused.session.ship.cargoLink.pocketId, {
      accepts: ['alloy'],
    });
    refused.seed(12);
    refused.step();
    assert.equal(refused.collector.telemetry.status, 'stock blocked');
    assert.equal(refused.collector.telemetry.fragments[0]!.ore, 1);
    assert.equal(refused.collector.telemetry.cargoOre, 0);
    production.setInventoryRules(refused.session.ship.cargoLink.pocketId, {
      accepts: ['ore'],
    });
    refused.step();
    assert.equal(refused.collector.telemetry.cargoOre, 1);
  } finally {
    refused.session.dispose();
  }
  const observed = pickup();
  try {
    observed.seed(12);
    const stop = observed.session.ship.production.onInventoryEvent((event) => {
      if (
        event.changes.some(
          (c) => c.inventoryId === observed.session.ship.cargoLink.pocketId,
        )
      )
        throw new Error('observer failed');
    });
    assert.throws(() => observed.step(), /Ore collected and committed/);
    assert.equal(observed.collector.telemetry.collectedUnits, 1);
    assert.equal(observed.collector.telemetry.fragments.length, 0);
    stop();
    observed.step(20);
    assert.equal(observed.collector.telemetry.cargoOre, 1);
    assert.equal(observed.collector.telemetry.collectedUnits, 1);
  } finally {
    observed.session.dispose();
  }
});

void test('mining to tractor to cargo to refinery uses the same stock through room transitions and pause', () => {
  const f = miningFixture();
  try {
    const ship = f.session.ship;
    ship.cargo.requestEnabled(true);
    f.step(20);
    ship.mounts.requestFiring(true);
    f.step(80);
    ship.mounts.requestFiring(false);
    assert.equal(f.session.mining.telemetry.extractedUnits, 2);
    const beforePause = f.session.tractor.telemetry;
    f.step(40, 'paused');
    assert.equal(f.session.tractor.telemetry, beforePause);
    f.step(100, 'unpiloted');
    assert.equal(f.session.tractor.telemetry.cargoOre, 2);
    assert.equal(f.session.tractor.telemetry.fragments.length, 0);
    const commands = new OnboardProduction(ship);
    commands.transfer('cargo-link', 'refinery', 'ore', 2);
    commands.assignWorker('refinery', 'engineer-a');
    commands.setEnabled('refinery', true);
    f.step(140, 'unpiloted');
    const inventory = commands.read('refinery').installation.inventory!;
    assert.equal(inventory.quantities.ore, 0);
    assert.equal(inventory.quantities.alloy, 1);
    assert.equal(commands.readStock('cargo-link').inventory.quantities.ore, 0);
    f.step(100, 'berthed');
    assert.equal(f.session.tractor.telemetry.status, 'docked');
    assert.equal(f.session.tractor.telemetry.collectedUnits, 2);
  } finally {
    f.session.dispose();
  }
});

void test('reserved loose ore is retained until released, without bypassing Workshop ownership', () => {
  const f = pickup();
  try {
    f.seed(12, 2);
    const production = f.session.ship.production;
    const fragment = f.field.fragments[0]!;
    const reserved = production.reserveDelivery(
      fragment.inventoryId,
      f.session.ship.cargoLink.pocketId,
      { ore: 2 },
    );
    assert.equal(reserved.ok, true);
    if (!reserved.ok) throw new Error('Expected reserved delivery');
    f.step(10);
    assert.equal(f.collector.telemetry.status, 'stock blocked');
    assert.equal(f.collector.telemetry.cargoOre, 0);
    assert.equal(f.collector.telemetry.fragments[0]!.ore, 2);
    production.cancelDelivery(reserved.deliveryId);
    f.step();
    assert.equal(f.collector.telemetry.cargoOre, 2);
    assert.equal(f.collector.telemetry.fragments.length, 0);
  } finally {
    f.session.dispose();
  }
});
