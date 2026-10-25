import test from 'node:test';
import assert from 'node:assert/strict';
import {
  StationDocking,
  stationLocation,
} from '../games/farwake/StationDocking.js';
import { ShipBody } from '../games/farwake/ShipBody.js';
import { Ship } from '../games/farwake/Ship.js';
import { starterSetup } from './helpers/shipSetup.js';
const body = () => new ShipBody(starterSetup.profile.body);
const identity = { x: 0, y: 0, z: 0, w: 1 };
void test('clearance refuses distance, unsafe side, speed and weapons without transferring control', () => {
  const docking = new StationDocking(),
    b = body();
  b.relocate({ x: 0, y: 0, z: -1000 }, identity);
  assert.match(docking.clearance(b.telemetry, false)!, /4 km/);
  b.relocate({ x: 1300, y: 0, z: 2000 }, identity);
  assert.match(docking.clearance(b.telemetry, false)!, /front/);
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
void test('approach stops outside the entrance; departure faces away with no residual motion', () => {
  const docking = new StationDocking(),
    b = body();
  assert.equal(docking.request(b.telemetry, false), true);
  assert.equal(docking.request(b.telemetry, false), false);
  for (let i = 0; i < 6; i++) {
    const pose = docking.update(1);
    assert.ok(pose.positionM.z <= stationLocation.positionM.z - 350);
    b.relocate(pose.positionM, pose.orientation);
  }
  assert.equal(docking.phase, 'docked');
  docking.depart();
  assert.equal(docking.fade, 1);
  const pose = docking.update(0.6);
  b.relocate(pose.positionM, pose.orientation);
  assert.ok(b.localToWorld({ x: 0, y: 0, z: 1 }).z < -0.99);
  assert.deepEqual(b.telemetry.velocityMps, { x: 0, y: 0, z: 0 });
  docking.update(0.6);
  assert.equal(docking.phase, 'flight');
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
  ship.movement.relocate({
    positionM: { x: 0, y: 0, z: 1700 },
    orientation: identity,
  });
  assert.equal(ship.telemetry.tick, before.tick);
  assert.equal(ship.telemetry.power, before.power);
  assert.equal(ship.telemetry.hull, before.hull);
  assert.equal(ship.telemetry.mounts, before.mounts);
  assert.equal(ship.cargoLink, cargo);
  assert.equal(ship.production, production);
  assert.equal(ship.telemetry.navigation.contacts[0]!.distanceM, 1800);
  const position = ship.body.telemetry.positionM;
  assert.throws(
    () => ship.body.relocate({ x: 1, y: 2, z: 3 }, { ...identity, w: 0 }),
    /unit/,
  );
  assert.deepEqual(ship.body.telemetry.positionM, position);
  ship.dispose();
});
