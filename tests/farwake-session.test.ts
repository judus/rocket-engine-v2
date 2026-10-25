import test from 'node:test';
import assert from 'node:assert/strict';
import { Node3D, Mesh3D, MeshGeometry } from '../src/3d/index.js';
import {
  FarwakeSession,
  sessionMode,
} from '../games/farwake/application/FarwakeSession.js';
import type { SessionMode } from '../games/farwake/application/FarwakeSession.js';
import { FlightWorld } from '../games/farwake/world/FlightWorld.js';
import { gunshipSetup as starterSetup } from './helpers/shipSetup.js';

function fixture(remote = false) {
  const original = starterSetup.profile;
  const profile = remote
    ? {
        ...original,
        production: {
          ...original.production,
          recipes: [
            ...original.production.recipes,
            {
              id: 'site-refine',
              label: 'Site refine',
              durationSeconds: 1,
              inputs: { ore: 2 },
              outputs: { alloy: 1 },
            },
          ],
          facilities: [
            ...original.production.facilities,
            {
              id: 'site-refinery',
              label: 'Site refinery',
              category: 'refining',
              recipes: ['site-refine'],
              constructionCost: {},
              operatingConditions: ['powered'],
            },
          ],
        },
      }
    : original;
  const session = new FarwakeSession(
    profile,
    starterSetup.initialState,
    profile.production,
  );
  const field = new Node3D('field');
  const mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: -1, y: -1, z: 100 },
        { x: 1, y: -1, z: 100 },
        { x: 0, y: 1, z: 100 },
      ],
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  const bodies = ['deposit-a', 'deposit-b'].map((id, index) => {
    const node = new Node3D(id);
    node.mesh = mesh;
    node.transform = {
      ...node.transform,
      position: { x: index * 10, y: 0, z: 0 },
    };
    field.add(node);
    return { id, label: id, node };
  });
  const world = new FlightWorld(
    field,
    null,
    bodies,
    [],
    bodies.map((b) => b.id),
    (contacts) => session.ship.navigation.setContacts(contacts),
  );
  let releases = 0;
  session.installWorld(world, () => {
    releases++;
  });
  session.setAimProjection((p) =>
    p.z > 0 ? { x: p.x / p.z, y: p.y / p.z } : null,
  );
  let tick = 0;
  return {
    session,
    get releases() {
      return releases;
    },
    world,
    bodies,
    step(mode: SessionMode = 'piloted', count = 1, dt = 0.05) {
      for (let i = 0; i < count; i++) {
        tick++;
        session.step(dt, { dt, tick, time: tick * dt }, mode);
      }
    },
  };
}

void test('session controls economic time independently of flight, room and station views; pause has no catch-up', () => {
  const f = fixture();
  for (const mode of ['piloted', 'unpiloted', 'cinematic', 'berthed'] as const)
    f.step(mode, 20);
  assert.equal(f.session.economy.simulation.summary().tick, 80);
  const ship = f.session.ship,
    body = ship.body.telemetry;
  f.step('paused', 20);
  assert.equal(f.session.economy.simulation.summary().tick, 80);
  assert.deepEqual(ship.body.telemetry, body);
  f.step('unpiloted', 1);
  assert.equal(f.session.economy.simulation.summary().tick, 81);
  assert.equal(sessionMode('aboard:refinery'), 'unpiloted');
  assert.equal(sessionMode('settings'), 'paused');
  assert.equal(sessionMode('station'), 'berthed');
  assert.equal(sessionMode('docking'), 'cinematic');
  assert.throws(
    () => f.session.step(0.05, { dt: 0.05, tick: 1, time: 0.05 }, 'piloted'),
    /new fixed tick/,
  );
  f.session.dispose();
  assert.throws(() => f.step(), /disposed/);
});

void test('one Workshop interval advances two remote facilities and onboard work, with real gates and conserved stock', () => {
  const f = fixture(true),
    s = f.session.economy.simulation,
    ship = f.session.ship;
  const sites = ['site-a', 'site-b'].map((id) => {
    s.createInventory({ id, capacityPerMaterial: 100, initial: { ore: 4 } });
    const result = s.addFacility('site-refinery', id);
    if (!result.ok) throw Error(result.reason);
    s.setFacilityCondition(result.facilityId, 'powered', true);
    return { id, facilityId: result.facilityId };
  });
  const worker = starterSetup.profile.internals.workers[0]!;
  ship.internals.assignWorker('internal-1', worker.id);
  ship.internals.supply('internal-1', 'alloy', 2);
  ship.internals.requestEnabled('internal-1', true);
  f.step('unpiloted', 90);
  assert.equal(s.summary().tick, 90);
  for (const site of sites) {
    assert.equal(s.inventory(site.id).summary().quantities.alloy, 2);
    assert.equal(s.inventory(site.id).summary().quantities.ore, 0);
  }
  const fabricator = ship.telemetry.internals.installations.find(
    (i) => i.slotId === 'internal-1',
  )!;
  assert.equal(fabricator.inventory!.quantities.part, 1);
  assert.equal(fabricator.facility!.jobs[0]!.batchesCompleted, 1);
  assert.equal(ship.production, s);
  s.setFacilityCondition(sites[0]!.facilityId, 'powered', false);
  s.deposit(sites[0]!.id, { ore: 2 });
  const before = s.facilitySnapshot(sites[0]!.facilityId).jobs[0]!
    .batchesCompleted;
  f.step('berthed', 40);
  assert.equal(
    s.facilitySnapshot(sites[0]!.facilityId).jobs[0]!.batchesCompleted,
    before,
  );
  assert.equal(s.inventory(sites[0]!.id).summary().quantities.ore, 2);
  s.setFacilityCondition(sites[0]!.facilityId, 'powered', true);
  f.step('berthed', 25);
  assert.equal(s.inventory(sites[0]!.id).summary().quantities.alloy, 3);
  const a = s.inventory(sites[0]!.id).summary().quantities.alloy!;
  const b = s.inventory(sites[1]!.id).summary().quantities.alloy!;
  assert.equal(s.transfer(sites[0]!.id, sites[1]!.id, { alloy: 999 }), false);
  assert.equal(s.inventory(sites[0]!.id).summary().quantities.alloy, a);
  assert.equal(s.inventory(sites[1]!.id).summary().quantities.alloy, b);
  assert.equal(s.transfer(sites[0]!.id, sites[1]!.id, { alloy: 1 }), true);
  assert.equal(
    s.inventory(sites[0]!.id).summary().quantities.alloy! +
      s.inventory(sites[1]!.id).summary().quantities.alloy!,
    a + b,
  );
  f.session.dispose();
});

void test('presentation rebinding and mesh reordering retain one combat world, identity, damage and selected destination', () => {
  const f = fixture(),
    session = f.session;
  f.world.combat.damage('deposit-a', 1e20);
  session.ship.navigation.selectDestination('deposit-b');
  const firstView = new Node3D('first view');
  firstView.add(f.world.field);
  const nextView = new Node3D('replacement view');
  nextView.add(f.world.field);
  const node = f.bodies[0]!.node;
  f.world.field.remove(node);
  f.world.field.add(node);
  session.setAimProjection((p) =>
    p.z > 0 ? { x: p.x / p.z, y: p.y / p.z } : null,
  );
  f.step('piloted');
  assert.equal(session.world, f.world);
  assert.equal(f.world.combat.isAlive('deposit-a'), false);
  assert.equal(f.world.combat.isAlive('deposit-b'), true);
  assert.equal(session.ship.navigation.telemetry.destination?.id, 'deposit-b');
  assert.throws(
    () => session.installWorld(f.world, () => {}),
    /already installed/,
  );
  session.dispose();
  session.dispose();
  assert.equal(f.releases, 1);
});

void test('generated world IDs satisfy navigation contracts and survive mesh reordering and population growth', async () => {
  const { originalAsteroidField } =
    await import('../games/farwake/visuals/OriginalAsteroidField.js');
  const { createFlightWorld } =
    await import('../games/farwake/application/createFlightWorld.js');
  const { ShipNavigation } =
    await import('../games/farwake/ship/ShipNavigation.js');
  const { ShipBody } = await import('../games/farwake/ship/ShipBody.js');
  const mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 0, y: 1, z: 1 },
      ],
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  const field = originalAsteroidField(42, 2, [[mesh]], false);
  const navigation = new ShipNavigation(
    new ShipBody(starterSetup.profile.body),
  );
  const first = createFlightWorld(field, 42, null, [], (contacts) =>
    navigation.setContacts(contacts),
  );
  const ids = first.asteroids.map((a) => a.id);
  const root = new Node3D();
  for (const child of [...field.children].reverse()) root.add(child);
  const second = createFlightWorld(root, 42, null, [], (contacts) =>
    navigation.setContacts(contacts),
  );
  assert.deepEqual(second.asteroids.map((a) => a.id).sort(), [...ids].sort());
  const larger = createFlightWorld(
    originalAsteroidField(42, 3, [[mesh]], false),
    42,
    null,
    [],
    () => {},
  );
  for (const id of ids) assert.ok(larger.asteroids.some((a) => a.id === id));
});
