import test from 'node:test';
import assert from 'node:assert/strict';
import { Node3D, Mesh3D, MeshGeometry, matrixPoint } from '../src/3d/index.js';
import { FarwakeSession } from '../games/farwake/application/FarwakeSession.js';
import type { SessionMode } from '../games/farwake/application/FarwakeSession.js';
import type { ShipProfile } from '../games/farwake/ship/ShipProfiles.js';
import { FlightWorld } from '../games/farwake/world/FlightWorld.js';
import { MiningField } from '../games/farwake/mining/MiningField.js';
import { miningLaser } from '../games/farwake/mining/MiningDefinition.js';
import {
  miningView,
  miningBeamStyle,
} from '../games/farwake/visuals/MiningView.js';
import { gunshipSetup } from './helpers/shipSetup.js';

function surface(z: number, x = 0) {
  const node = new Node3D('ore surface');
  node.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: -100, y: -100, z: 0 },
        { x: 100, y: -100, z: 0 },
        { x: 100, y: 100, z: 0 },
        { x: -100, y: 100, z: 0 },
      ],
      [{ id: 'surface', indices: [0, 1, 2, 3], material: 0 }],
    ),
    [{ color: '#666666' }],
  );
  node.transform = { ...node.transform, position: { x, y: 0, z } };
  return node;
}
function fixture({
  z = 300,
  x = 0,
  station = false,
  profile = gunshipSetup.profile,
  empty = false,
  velocity = { x: 0, y: 0, z: 0 },
}: {
  z?: number;
  x?: number;
  station?: boolean;
  profile?: Readonly<ShipProfile>;
  empty?: boolean;
  velocity?: { x: number; y: number; z: number };
} = {}) {
  const session = new FarwakeSession(
    profile,
    {
      ...gunshipSetup.initialState,
      velocityMps: velocity,
      energyJ: empty ? 0 : gunshipSetup.initialState.energyJ,
    },
    profile.production,
  );
  const field = new Node3D('field'),
    rock = surface(z, x);
  field.add(rock);
  const world = new FlightWorld(
    field,
    station ? surface(100) : null,
    [{ id: 'ore-rock', label: 'Ore rock', node: rock }],
    [],
    ['ore-rock'],
    () => {},
  );
  session.installWorld(world, () => {});
  session.setAimProjection((p) =>
    p.z > 0 ? { x: p.x / p.z, y: p.y / p.z } : null,
  );
  session.ship.mounts.requestEnabled('mount-3', true);
  session.ship.mounts.selectGroup('group-2');
  if (empty) session.ship.power.requestEnabled(false);
  let tick = 0,
    time = 0;
  return {
    session,
    world,
    step(count = 1, mode: SessionMode = 'piloted', dt = 0.05) {
      for (let i = 0; i < count; i++) {
        tick++;
        time += dt;
        session.step(dt, { tick, time, dt }, mode);
      }
    },
    field() {
      return new MiningField(world, session.economy.simulation);
    },
  };
}

void test('one plasma hardpoint becomes an isolated, continuously funded mining laser without idle charging', () => {
  const f = fixture();
  try {
    const loadout = f.session.ship.mounts.profile.loadout;
    assert.equal(
      loadout.filter((i) => i.equipmentId === 'plasma-cannon').length,
      1,
    );
    assert.equal(
      loadout.filter((i) => i.equipmentId === miningLaser.equipmentId).length,
      1,
    );
    assert.deepEqual(
      f.session.ship.mounts.profile.groups.find((g) => g.id === 'group-2')!
        .mountIds,
      ['mount-3'],
    );
    assert.equal(
      f.session.ship.mounts.profile.groups[0]!.mountIds.includes('mount-3'),
      false,
    );
    f.step(20);
    const tool = () =>
      f.session.ship.telemetry.mounts.installations.find(
        (i) => i.equipmentId === miningLaser.equipmentId,
      )!;
    assert.equal(tool().operation.totalOutputJ, 0);
    assert.equal(f.session.gunfire.chargeFraction('mining-port'), null);
    f.session.ship.mounts.requestFiring(true);
    const endpoints = [];
    for (let i = 0; i < 40; i++) {
      f.step();
      assert.equal(
        f.session.mining.telemetry.beams.length,
        1,
        'beam has no gaps between volleys',
      );
      endpoints.push(f.session.mining.telemetry.beams[0]!.to);
    }
    assert.ok(endpoints.every((p) => Math.abs(p.z - 300) < 1e-8));
    assert.equal(f.session.gunfire.telemetry.shotsFired, 0);
    const reading = f.session.mining.telemetry;
    assert.equal(reading.extractedUnits, 1);
    assert.equal(
      reading.fragments.reduce((sum, fragment) => sum + fragment.ore, 0),
      1,
    );
    assert.equal(
      f.session.economy.simulation
        .inventory(f.session.ship.cargoLink.pocketId)
        .quantity('ore'),
      0,
    );
    assert.equal(f.world.combat.isAlive('ore-rock'), true);
    assert.ok(
      reading.extractedUnits * miningLaser.joulesPerOre <=
        tool().operation.totalOutputJ + 1e-5,
    );
    const before = f.session.economy.simulation.save();
    f.step(40, 'paused');
    assert.deepEqual(f.session.economy.simulation.save(), before);
    f.step(1, 'unpiloted');
    assert.equal(f.session.mining.telemetry.beams.length, 0);
    f.session.ship.mounts.requestFiring(false);
    f.step(60);
    assert.equal(f.session.mining.telemetry.extractedUnits, 1);
    assert.ok(Object.isFrozen(reading.fragments[0]!.position));
  } finally {
    f.session.dispose();
  }
});

void test('mining is range bounded and the nearest station surface blocks both beam and extraction', () => {
  for (const options of [{ z: miningLaser.rangeM + 1000 }, { station: true }]) {
    const f = fixture(options);
    try {
      f.step(20);
      f.session.ship.mounts.requestFiring(true);
      f.step(60);
      const reading = f.session.mining.telemetry;
      assert.equal(reading.extractedUnits, 0);
      assert.equal(reading.fragments.length, 0);
      const beam = reading.beams[0]!;
      if (options.station) assert.ok(Math.abs(beam.to.z - 100) < 1e-8);
      else
        assert.ok(
          Math.abs(
            Math.hypot(
              beam.to.x - beam.from.x,
              beam.to.y - beam.from.y,
              beam.to.z - beam.from.z,
            ) - miningLaser.rangeM,
          ) < 1e-8,
        );
    } finally {
      f.session.dispose();
    }
  }
});

void test('continuous extraction uses actual delivered output at different fixed rates and never banks idle output', () => {
  const results = [];
  for (const dt of [0.05, 1 / 60]) {
    const f = fixture();
    try {
      f.step(60);
      f.session.ship.mounts.requestFiring(true);
      f.step(Math.round(2 / dt), 'piloted', dt);
      results.push(f.session.mining.telemetry.extractedUnits);
      f.session.ship.mounts.requestFiring(false);
      f.step(60);
      assert.equal(f.session.mining.telemetry.extractedUnits, results.at(-1));
    } finally {
      f.session.dispose();
    }
  }
  assert.deepEqual(results, [1, 1]);
});

void test('power loss, failed modules and thermal trips stop mining; partial health derates its steady beam', () => {
  const empty = fixture({ empty: true });
  try {
    empty.session.ship.mounts.requestFiring(true);
    empty.step(100);
    assert.equal(empty.session.mining.telemetry.beams.length, 0);
    assert.equal(empty.session.mining.telemetry.extractedUnits, 0);
  } finally {
    empty.session.dispose();
  }
  const f = fixture();
  try {
    f.step(20);
    f.session.ship.mounts.requestFiring(true);
    f.step();
    f.session.ship.mounts.damage('mount-3', 100);
    f.step(20);
    assert.equal(f.session.mining.telemetry.beams.length, 0);
    f.session.ship.mounts.repair('mount-3', 50);
    f.step(10);
    const beam = f.session.mining.telemetry.beams[0]!;
    assert.ok(beam.intensity > 0.49 && beam.intensity < 0.51);
    f.session.ship.mounts.requestEnabled('mount-3', false);
    f.step();
    assert.equal(f.session.mining.telemetry.beams.length, 0);
  } finally {
    f.session.dispose();
  }
  const base = gunshipSetup.profile;
  const hot = fixture({
    profile: {
      ...base,
      cooling: { ...base.cooling, sinkTemperatureK: 290 },
      mounts: {
        ...base.mounts,
        equipment: base.mounts.equipment.map((e) =>
          e.id === miningLaser.equipmentId
            ? {
                ...e,
                thermal: {
                  ...e.thermal,
                  heatCapacityJPerK: 1_000_000,
                  tripTemperatureK: 291.5,
                  restartTemperatureK: 290.5,
                },
              }
            : e,
        ),
      },
    },
  });
  try {
    hot.step(15);
    hot.session.ship.mounts.requestFiring(true);
    hot.step(10);
    assert.equal(
      hot.session.ship.telemetry.mounts.installations.find(
        (i) => i.equipmentId === miningLaser.equipmentId,
      )!.operation.thermal.tripped,
      true,
    );
    assert.equal(hot.session.mining.telemetry.beams.length, 0);
    assert.equal(hot.session.mining.telemetry.extractedUnits, 0);
  } finally {
    hot.session.dispose();
  }
});

void test('finite deposits conserve extracted ore in Workshop fragments and never destroy the asteroid', () => {
  const f = fixture();
  try {
    const field = f.field(),
      initial = field.deposit('ore-rock');
    field.extract('ore-rock', miningLaser.joulesPerOre * (initial.total + 4), {
      x: 0,
      y: 0,
      z: 297,
    });
    assert.equal(field.deposit('ore-rock').remaining, 0);
    assert.equal(
      field.extract('ore-rock', miningLaser.joulesPerOre, {
        x: 0,
        y: 0,
        z: 297,
      }),
      0,
    );
    assert.equal(
      field.fragments.reduce((sum, fragment) => sum + fragment.ore, 0),
      initial.total,
    );
    assert.equal(field.extractedUnits, initial.total);
    assert.equal(f.world.combat.isAlive('ore-rock'), true);
    const fragment = field.fragments[0]!;
    assert.deepEqual(
      f.session.economy.simulation.inventoryAttachment(fragment.inventoryId),
      { inventoryId: fragment.id, objectId: fragment.id, slot: 'ore' },
    );
    assert.throws(
      () => field.extract('ore-rock', NaN, fragment.position),
      /Invalid/,
    );
    assert.throws(() => field.deposit('unknown'), /Unknown/);
  } finally {
    f.session.dispose();
  }
});

void test('a committed ore observer failure settles geology once, and foreign fragment inventories are never adopted', () => {
  const f = fixture();
  try {
    const field = f.field(),
      total = field.deposit('ore-rock').total;
    const stop = f.session.economy.simulation.onInventoryEvent((event) => {
      if (event.changes.some((c) => c.inventoryId.startsWith('ore-fragment-')))
        throw new Error('observer failed');
    });
    assert.throws(
      () =>
        field.extract('ore-rock', miningLaser.joulesPerOre, {
          x: 0,
          y: 0,
          z: 297,
        }),
      /Ore extracted and committed/,
    );
    assert.equal(field.deposit('ore-rock').remaining, total - 1);
    assert.equal(field.fragments[0]!.ore, 1);
    stop();
    field.extract('ore-rock', miningLaser.joulesPerOre, { x: 0, y: 0, z: 297 });
    assert.equal(field.extractedUnits, 2);
    assert.equal(field.fragments.length, 2);
  } finally {
    f.session.dispose();
  }
  const collision = fixture();
  try {
    const field = collision.field(),
      before = field.deposit('ore-rock');
    collision.session.economy.simulation.createInventory({
      id: 'ore-fragment-1',
      capacityPerMaterial: 10,
      initial: { ore: 7 },
    });
    assert.throws(
      () =>
        field.extract('ore-rock', miningLaser.joulesPerOre, {
          x: 0,
          y: 0,
          z: 297,
        }),
      /already exists/,
    );
    assert.deepEqual(field.deposit('ore-rock'), before);
    assert.equal(
      collision.session.economy.simulation
        .inventory('ore-fragment-1')
        .quantity('ore'),
      7,
    );
  } finally {
    collision.session.dispose();
  }
});

void test('beam meshes retain a continuous blue volume from muzzle to contact and disappear on release', () => {
  const f = fixture();
  try {
    f.step(20);
    f.session.ship.mounts.requestFiring(true);
    f.step(5);
    const view = miningView(),
      reading = f.session.mining.telemetry;
    view.update(reading);
    const core = view.root.children.find((n) => n.name.endsWith('-core'))!,
      mesh = core.mesh;
    const beam = reading.beams[0]!;
    assert.deepEqual(
      matrixPoint(core.matrix!, { x: 0, y: 0, z: 0 }),
      beam.from,
    );
    assert.deepEqual(matrixPoint(core.matrix!, { x: 0, y: 0, z: 1 }), beam.to);
    assert.equal(core.castsShadow, false);
    assert.equal(mesh!.materials[0]!.color, miningBeamStyle.core);
    view.update(reading);
    assert.equal(
      view.root.children.find((n) => n.name === core.name),
      core,
    );
    assert.equal(core.mesh, mesh);
    f.session.ship.mounts.requestFiring(false);
    f.step();
    view.update(f.session.mining.telemetry);
    assert.equal(view.root.children.length, 0);
  } finally {
    f.session.dispose();
  }
});

void test('deposit amounts follow stable asteroid IDs rather than mesh order or population size', () => {
  const f = fixture();
  try {
    const make = (ids: string[]) => {
      const field = new Node3D('field');
      const bodies = ids.map((id, index) => {
        const node = surface(200 + index * 200);
        field.add(node);
        return { id, label: id, node };
      });
      return new MiningField(
        new FlightWorld(field, null, bodies, [], ids, () => {}),
        f.session.economy.simulation,
      );
    };
    const first = make(['a', 'b']),
      reordered = make(['b', 'c', 'a']);
    for (const id of ['a', 'b'])
      assert.deepEqual(first.deposit(id), reordered.deposit(id));
  } finally {
    f.session.dispose();
  }
});

void test('an asteroid in front occludes a locked asteroid and only the first surface receives mining work', () => {
  const f = fixture();
  try {
    const field = new Node3D('two rocks');
    const bodies = ['near', 'far'].map((id, index) => {
      const node = surface(150 + index * 150);
      field.add(node);
      return { id, label: id, node };
    });
    const world = new FlightWorld(
      field,
      null,
      bodies,
      [],
      ['near', 'far'],
      () => {},
    );
    const mining = new MiningField(world, f.session.economy.simulation);
    const hit = mining.trace({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 500 })!;
    assert.equal(hit.targetId, 'near');
    const far = mining.deposit('far');
    mining.extract(hit.targetId, miningLaser.joulesPerOre, hit.point);
    assert.deepEqual(mining.deposit('far'), far);
    assert.equal(mining.fragments[0]!.asteroidId, 'near');
    assert.equal(
      mining.deposit('near').remaining,
      mining.deposit('near').total - 1,
    );
  } finally {
    f.session.dispose();
  }
});

void test('the mining ray uses instantaneous surface aim instead of inheriting projectile lead from a moving ship', () => {
  const f = fixture({ velocity: { x: 10, y: 0, z: 0 } });
  try {
    assert.ok(Object.isFrozen(f.session.mining.telemetry.beams));
    f.step(20);
    f.session.ship.mounts.requestFiring(true);
    f.step();
    const beam = f.session.mining.telemetry.beams[0]!;
    assert.ok(Math.abs(beam.to.x) < 1e-8);
    assert.ok(Math.abs(beam.to.z - 300) < 1e-8);
    assert.ok(
      Math.abs(f.session.gunfire.telemetry.targeting!.aimWorld.x) > 0.1,
    );
    assert.ok(beam.from.x > 4);
  } finally {
    f.session.dispose();
  }
});
