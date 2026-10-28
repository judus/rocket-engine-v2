import test from 'node:test';
import assert from 'node:assert/strict';
import { miningFixture } from './helpers/miningSetup.js';
import { gunshipSetup } from './helpers/shipSetup.js';
import { gunHardpoints } from '../games/farwake/combat/ShipGunfire.js';
import { ShipTractor } from '../games/farwake/cargo/ShipTractor.js';
import { tractorDefinition } from '../games/farwake/cargo/TractorDefinition.js';
import { miningLaser } from '../games/farwake/mining/MiningDefinition.js';
import { OnboardProduction } from '../games/farwake/application/OnboardProduction.js';
import { miningView } from '../games/farwake/visuals/MiningView.js';

function pickup(options: Parameters<typeof miningFixture>[0] = {}) {
  const f = miningFixture(options);
  const field = f.field();
  const collector = new ShipTractor(f.session.ship);
  collector.setWorld(field.cargo, field.trace);
  const seed = (z: number, units = 1) =>
    field.extract('ore-rock', units * miningLaser.joulesPerOre, {
      x: 8.5,
      y: 0.5,
      z,
    });
  const step = (count = 1, dt = 0.05) => {
    for (let n = 0; n < count; n++) {
      f.step(1, 'piloted', dt);
      collector.fixedUpdate(dt);
    }
  };
  f.session.ship.cargo.requestEnabled(true);
  f.session.ship.mounts.requestEnabled('mount-6', true);
  f.session.ship.mounts.selectGroup('group-5');
  f.session.ship.mounts.requestFiring(true);
  step(70);
  return { ...f, field, collector, seed, step };
}

void test('mounted tractor pulls visible fragments and transfers Workshop stock exactly once at capture', () => {
  const f = pickup();
  try {
    f.seed(250, 2);
    const before = f.field.fragments[0]!;
    f.step();
    const reading = f.collector.telemetry;
    assert.equal(reading.status, 'pulling');
    assert.equal(reading.objects[0]!.quantities.ore, 2);
    assert.ok(reading.objects[0]!.position.z < before.position.z);
    assert.equal(reading.cargoUnits, 0, 'no inventory grant while in transit');
    assert.ok(Object.isFrozen(reading.objects[0]!.position));
    const view = miningView();
    view.update(f.session.mining.telemetry, reading);
    const node = view.root.children.find((n) => n.name === before.id)!;
    assert.ok(node);
    assert.ok(
      view.root.children.some((n) => n.name.startsWith('tractor-cone-')),
    );
    f.step(70);
    const done = f.collector.telemetry;
    assert.equal(done.cargoUnits, 2);
    assert.equal(done.collectedUnits, 2);
    assert.equal(done.objects.length, 0);
    assert.equal(
      f.session.ship.production.inventory(before.inventoryId).quantity('ore'),
      0,
    );
    view.update(f.session.mining.telemetry, done);
    assert.ok(
      view.root.children.every((n) => n.name.startsWith('tractor-cone-')),
    );
    f.session.ship.mounts.requestFiring(false);
    f.step();
    view.update(f.session.mining.telemetry, f.collector.telemetry);
    assert.equal(view.root.children.length, 0);
    f.step(50);
    assert.equal(f.collector.telemetry.cargoUnits, 2);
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
      assert.equal(f.collector.telemetry.cargoUnits, 0);
      assert.equal(
        f.collector.telemetry.status,
        options.station ? 'obstructed' : 'active',
      );
    } finally {
      f.session.dispose();
    }
  }
});

void test('tractor power, heat and health stop tractor motion; restoration resumes the same fragment', () => {
  const hot = {
    ...gunshipSetup.profile,
    mounts: {
      ...gunshipSetup.profile.mounts,
      equipment: gunshipSetup.profile.mounts.equipment.map((e) =>
        e.id === tractorDefinition.equipmentId
          ? {
              ...e,
              thermal: {
                ...e.thermal,
                heatCapacityJPerK: 100000,
                wasteHeatFraction: 1,
                tripTemperatureK: 301,
                restartTemperatureK: 300,
              },
            }
          : e,
      ),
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
      if (mode === 'off')
        f.session.ship.mounts.requestEnabled('mount-6', false);
      if (mode === 'failed') f.session.ship.mounts.damage('mount-6', 100);
      f.step();
      f.seed(250);
      const before = f.field.fragments[0]!.position;
      f.step(10);
      assert.ok(
        ['off', 'failed', 'overheated', 'restarting', 'unpowered'].includes(
          f.collector.telemetry.status,
        ),
      );
      assert.deepEqual(f.field.fragments[0]!.position, before);
      assert.equal(f.collector.telemetry.cargoUnits, 0);
      if (mode === 'off' || mode === 'failed') {
        f.session.ship.mounts.requestEnabled('mount-6', true);
        if (mode === 'failed') f.session.ship.mounts.repair('mount-6', 100);
        f.step(130);
        assert.equal(f.collector.telemetry.cargoUnits, 1);
      }
    } finally {
      f.session.dispose();
    }
  }
});

void test('tractor travel is fixed-rate independent and damaged tractor derates speed', () => {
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
    damaged.session.ship.mounts.damage('mount-6', 50);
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
    assert.equal(refused.collector.telemetry.objects[0]!.quantities.ore, 1);
    assert.equal(refused.collector.telemetry.cargoUnits, 0);
    production.setInventoryRules(refused.session.ship.cargoLink.pocketId, {
      accepts: ['ore'],
    });
    refused.step();
    assert.equal(refused.collector.telemetry.cargoUnits, 1);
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
    assert.throws(() => observed.step(), /Cargo collected and committed/);
    assert.equal(observed.collector.telemetry.collectedUnits, 1);
    assert.equal(observed.collector.telemetry.objects.length, 0);
    stop();
    observed.step(20);
    assert.equal(observed.collector.telemetry.cargoUnits, 1);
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
    ship.mounts.requestEnabled('mount-6', true);
    f.step(20);
    ship.mounts.requestFiring(true);
    f.step(80);
    ship.mounts.requestFiring(false);
    assert.equal(f.session.mining.telemetry.extractedUnits, 2);
    const beforePause = f.session.tractor.telemetry;
    f.step(40, 'paused');
    assert.equal(f.session.tractor.telemetry, beforePause);
    const positions = f.session.tractor.telemetry.objects.map(
      (o) => o.position,
    );
    f.step(100, 'unpiloted');
    assert.deepEqual(
      f.session.tractor.telemetry.objects.map((o) => o.position),
      positions,
    );
    ship.mounts.selectGroup('group-5');
    ship.mounts.requestFiring(true);
    f.step(100);
    assert.equal(f.session.tractor.telemetry.cargoUnits, 2);
    assert.equal(f.session.tractor.telemetry.objects.length, 0);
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
    assert.equal(f.collector.telemetry.cargoUnits, 0);
    assert.equal(f.collector.telemetry.objects[0]!.quantities.ore, 2);
    production.cancelDelivery(reserved.deliveryId);
    f.step();
    assert.equal(f.collector.telemetry.cargoUnits, 2);
    assert.equal(f.collector.telemetry.objects.length, 0);
  } finally {
    f.session.dispose();
  }
});

void test('tractor cone includes all forward candidates, rejects sides/rear and follows ship orientation', () => {
  const f = pickup();
  try {
    const tangent = Math.tan(tractorDefinition.halfAngleRad);
    const muzzles = gunHardpoints['mount-6']!;
    const origin = {
      x: muzzles[0]!.x,
      y: (muzzles[0]!.y + muzzles[1]!.y) / 2,
      z: muzzles[0]!.z,
    };
    const placements = [
      ['centre', { ...origin, z: origin.z + 100 }],
      [
        'inside-edge',
        { ...origin, x: origin.x + 100 * tangent - 0.01, z: origin.z + 100 },
      ],
      [
        'outside-edge',
        { ...origin, x: origin.x + 100 * tangent + 0.01, z: origin.z + 100 },
      ],
      ['behind', { ...origin, z: origin.z - 100 }],
      ['beside-intake', { ...origin, x: origin.x + 10, z: origin.z + 1 }],
    ] as const;
    for (const [id, position] of placements) {
      f.session.ship.production.createInventory({
        id,
        capacityPerMaterial: 100,
        initial: { alloy: 1 },
      });
      f.field.cargo.register(id, id, position);
    }
    f.step();
    assert.deepEqual([...f.collector.telemetry.pulling].sort(), [
      'centre',
      'inside-edge',
    ]);
    for (const [id, position] of placements.slice(2))
      assert.deepEqual(
        f.field.cargo.objects.find((o) => o.id === id)!.position,
        position,
      );
    const positions = f.field.cargo.objects.map((o) => o.position);
    f.session.ship.body.relocate(
      { x: 0, y: 0, z: 0 },
      { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 },
    );
    f.step();
    assert.equal(f.collector.telemetry.pulling.length, 0);
    assert.deepEqual(
      f.field.cargo.objects.map((o) => o.position),
      positions,
    );
    assert.ok(f.collector.telemetry.cones[0]!.forward.x > 0.999);
  } finally {
    f.session.dispose();
  }
});

void test('release, group selection and mount removal stop the cone; pulse equipment can be reinstalled and fired', () => {
  const f = pickup();
  try {
    f.seed(250);
    const ship = f.session.ship;
    assert.equal(
      ship.mounts.telemetry.installations.find((i) => i.slotId === 'mount-6')!
        .equipmentId,
      tractorDefinition.equipmentId,
    );
    assert.equal(f.session.gunfire.chargeFraction('tractor-starboard'), null);
    ship.mounts.requestFiring(false);
    const before = f.field.fragments[0]!.position;
    f.step(10);
    assert.equal(f.collector.telemetry.cones.length, 0);
    assert.deepEqual(f.field.fragments[0]!.position, before);
    ship.mounts.selectGroup('group-1');
    ship.mounts.requestFiring(true);
    f.step(10);
    assert.equal(f.collector.telemetry.selected, false);
    assert.deepEqual(f.field.fragments[0]!.position, before);
    ship.mounts.requestEnabled('mount-6', false);
    f.step();
    ship.mounts.remove('mount-6');
    ship.mounts.install('mount-6', 'pulse-laser', 'pulse-restored');
    ship.mounts.assign('group-5', 'mount-6', true);
    ship.mounts.selectGroup('group-5');
    ship.mounts.requestEnabled('mount-6', true);
    f.step(60);
    assert.equal(
      ship.mounts.telemetry.installations.filter(
        (i) => i.equipmentId === 'pulse-laser',
      ).length,
      2,
    );
    assert.ok(
      f.session.gunfire.telemetry.bolts.some(
        (b) => b.installationId === 'pulse-restored' && b.weapon === 'pulse',
      ),
    );
    assert.equal(f.collector.telemetry.cones.length, 0);
    assert.equal(f.collector.telemetry.collectedUnits, 0);
  } finally {
    f.session.dispose();
  }
});

void test('tractor power is independent of Cargo Link; an inaccessible pocket delays unloading rather than motion', () => {
  const f = pickup();
  try {
    f.session.ship.cargo.requestEnabled(false);
    f.seed(100);
    const before = f.field.fragments[0]!.position.z;
    f.step();
    assert.ok(f.field.fragments[0]!.position.z < before);
    assert.equal(f.collector.telemetry.status, 'pulling');
    f.step(30);
    assert.equal(f.collector.telemetry.status, 'cargo unavailable');
    assert.equal(f.collector.telemetry.cargoUnits, 0);
    assert.equal(f.collector.telemetry.objects.length, 1);
    f.session.ship.cargo.requestEnabled(true);
    f.step(70);
    assert.equal(f.collector.telemetry.cargoUnits, 1);
    assert.equal(f.collector.telemetry.objects.length, 0);
  } finally {
    f.session.dispose();
  }
});

void test('tractor collects mixed salvage and preserves individual item identities, attributes and reservations', () => {
  const profile = {
    ...gunshipSetup.profile,
    production: {
      ...gunshipSetup.profile.production,
      resources: [
        ...gunshipSetup.profile.production.resources,
        {
          id: 'salvaged-module',
          label: 'Salvaged module',
          kind: 'material' as const,
          storage: 'individual' as const,
        },
      ],
    },
  };
  const f = pickup({ profile });
  try {
    const production = f.session.ship.production,
      pocket = f.session.ship.cargoLink.pocketId;
    production.createInventory({
      id: 'salvage-crate',
      capacityPerMaterial: 100,
      initial: { alloy: 2, part: 1 },
    });
    const itemId = production.spawnItem('salvage-crate', 'salvaged-module', {
      health: 0.72,
      serial: 123,
    })!;
    assert.ok(itemId);
    f.field.cargo.register('salvage-crate', 'Mixed salvage', {
      x: 8.5,
      y: 0.5,
      z: 12,
    });
    const delivery = production.reserveDelivery('salvage-crate', pocket, {}, [
      itemId,
    ]);
    assert.equal(delivery.ok, true);
    if (!delivery.ok) throw new Error('Expected item reservation');
    f.step();
    assert.equal(f.collector.telemetry.collectedUnits, 3);
    assert.equal(production.inventory(pocket).quantity('alloy'), 2);
    assert.equal(production.inventory(pocket).quantity('part'), 1);
    assert.equal(
      production.inventory('salvage-crate').item(itemId)!.attributes.health,
      0.72,
    );
    production.cancelDelivery(delivery.deliveryId);
    const stop = production.onInventoryEvent((event) => {
      if (event.changes.some((change) => change.inventoryId === pocket))
        throw new Error('observer failed');
    });
    assert.throws(() => f.step(), /Cargo collected and committed/);
    stop();
    assert.equal(f.collector.telemetry.collectedUnits, 4);
    assert.deepEqual(production.inventory(pocket).item(itemId), {
      id: itemId,
      resourceId: 'salvaged-module',
      attributes: { health: 0.72, serial: 123 },
    });
    assert.equal(production.inventory('salvage-crate').item(itemId), undefined);
    f.step(20);
    assert.equal(f.collector.telemetry.collectedUnits, 4);
    assert.equal(f.collector.telemetry.objects.length, 0);
  } finally {
    f.session.dispose();
  }
});
