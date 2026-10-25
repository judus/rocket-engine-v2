import test from 'node:test';
import assert from 'node:assert/strict';
import {
  StationDocking,
  stationLocation,
} from '../games/farwake/stations/StationDocking.js';
import { ShipBody } from '../games/farwake/ship/ShipBody.js';
import { StandaloneShip as Ship } from '../examples/ship/StandaloneShip.js';
import { starterSetup } from './helpers/shipSetup.js';
const body = () => new ShipBody(starterSetup.profile.body);
const identity = { x: 0, y: 0, z: 0, w: 1 };
void test('clearance refuses distance, unsafe side, speed and weapons without transferring control', () => {
  const docking = new StationDocking(),
    b = body();
  b.relocate({ x: 0, y: 0, z: -1000 }, identity);
  assert.match(docking.clearance(b.telemetry, false)!, /4 km/);
  b.relocate({ x: 1300, y: 0, z: 2000 }, identity);
  assert.match(docking.clearance(b.telemetry, false)!, /above/);
  b.relocate({ ...stationLocation.positionM, z: 3400 }, identity);
  assert.equal(docking.request(b.telemetry, false), false);
  b.relocate({ x: 0, y: 0, z: 0 }, identity);
  b.advance({ x: 0, y: 0, z: b.massKg * 60 }, { x: 0, y: 0, z: 0 }, 1);
  assert.match(docking.clearance(b.telemetry, false)!, /50 m/);
  b.relocate({ x: 0, y: 0, z: 0 }, identity);
  assert.match(docking.clearance(b.telemetry, true)!, /weapons/);
  assert.equal(docking.phase, 'flight');
  assert.throws(() => docking.depart(), /docked/);
  assert.throws(() => docking.update(0.1), /not active/);
});
void test('pad approach settles before lowering; departure raises before clearing and preserves zero motion', () => {
  const docking = new StationDocking(),
    b = body();
  assert.equal(docking.request(b.telemetry, false), true);
  assert.equal(docking.request(b.telemetry, false), false);
  for (let i = 0; i < 10; i++) {
    const pose = docking.update(1);
    assert.ok(pose.positionM.y >= stationLocation.positionM.y + 12);
    assert.ok(docking.liftProgress < 1e-12);
    b.relocate(pose.positionM, pose.orientation);
  }
  assert.deepEqual(b.telemetry.positionM, { x: 0, y: -788, z: 3500 });
  assert.deepEqual(b.telemetry.orientation, identity);
  for (let i = 0; i < 8; i++) {
    const pose = docking.update(1);
    b.relocate(pose.positionM, pose.orientation);
    assert.equal(pose.positionM.z, stationLocation.positionM.z);
    assert.ok(pose.positionM.y <= stationLocation.positionM.y + 12);
  }
  assert.equal(docking.liftProgress, 1);
  assert.equal(docking.fade, 0);
  docking.update(1);
  docking.update(0.2);
  assert.equal(docking.phase, 'docked');
  const bottom = b.telemetry.positionM;
  docking.depart();
  assert.equal(docking.fade, 1);
  assert.deepEqual(docking.update(1).positionM, bottom);
  docking.update(0.2);
  for (let i = 0; i < 8; i++) {
    const pose = docking.update(1);
    b.relocate(pose.positionM, pose.orientation);
  }
  assert.ok(docking.liftProgress < 1e-12);
  assert.deepEqual(b.telemetry.positionM, { x: 0, y: -788, z: 3500 });
  for (let i = 0; i < 6; i++) {
    const pose = docking.update(1);
    b.relocate(pose.positionM, pose.orientation);
    assert.ok(pose.positionM.y >= stationLocation.positionM.y + 12);
  }
  assert.equal(docking.phase, 'flight');
  assert.ok(b.localToWorld({ x: 0, y: 0, z: 1 }).z < -0.99);
  assert.deepEqual(b.telemetry.velocityMps, { x: 0, y: 0, z: 0 });
  assert.equal(docking.fade, 0);
  assert.throws(() => docking.update(NaN), /delta/);
});
void test('scene relocation preserves ship resources and refreshes navigation without advancing simulation', () => {
  const ship = new Ship(starterSetup.profile, starterSetup.initialState, [
    stationLocation,
  ]);
  const before = ship.telemetry;
  const cargo = ship.cargoLink,
    production = ship.production;
  ship.simulation.relocate({
    positionM: { x: 0, y: 0, z: 1700 },
    orientation: identity,
  });
  assert.equal(ship.telemetry.tick, before.tick);
  assert.equal(ship.telemetry.power, before.power);
  assert.equal(ship.telemetry.hull, before.hull);
  assert.equal(ship.telemetry.mounts, before.mounts);
  assert.equal(ship.cargoLink, cargo);
  assert.equal(ship.production, production);
  assert.equal(
    ship.telemetry.navigation.contacts[0]!.distanceM,
    Math.hypot(1800, 800),
  );
  const position = ship.body.telemetry.positionM;
  assert.throws(
    () => ship.body.relocate({ x: 1, y: 2, z: 3 }, { ...identity, w: 0 }),
    /unit/,
  );
  assert.deepEqual(ship.body.telemetry.positionM, position);
  ship.dispose();
});

void test('invalid cinematic deltas leave the landing clock unchanged and arrival keeps the screen faded', () => {
  const docking = new StationDocking();
  assert.equal(docking.request(body().telemetry, false), true);
  for (let i = 0; i < 14; i++) docking.update(1);
  const progress = docking.liftProgress;
  for (const invalid of [NaN, Infinity, -0.1, 1.1])
    assert.throws(() => docking.update(invalid), /delta/);
  assert.equal(docking.liftProgress, progress);
  for (let i = 0; i < 6; i++) docking.update(1);
  assert.equal(docking.phase, 'docked');
  assert.equal(docking.fade, 1);
  assert.equal(docking.liftProgress, 1);
  assert.throws(() => docking.update(0.1), /not active/);
});
