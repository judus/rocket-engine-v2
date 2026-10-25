import test from 'node:test';
import assert from 'node:assert/strict';
import { DockingFlow } from '../games/farwake/application/DockingFlow.js';
import { StationDocking } from '../games/farwake/stations/StationDocking.js';
import { StandaloneShip as Ship } from '../examples/ship/StandaloneShip.js';
import { starterSetup } from './helpers/shipSetup.js';

void test('docking coordinator transfers control once, retains ship state and has no hidden update loop', () => {
  const ship = new Ship(starterSetup.profile, starterSetup.initialState);
  const docking = new StationDocking();
  const routes: string[] = [],
    assigned: boolean[] = [];
  let closed = 0,
    fade = 0;
  const flow = new DockingFlow(ship, docking, {
    navigate: (route) => routes.push(route),
    closeDisplays: () => {
      closed++;
    },
    landingState: (_, active) => assigned.push(active),
    fade: (value) => {
      fade = value;
    },
    message: () => {},
  });
  assert.equal(flow.request('settings'), false);
  assert.equal(routes.length, 0);
  ship.control.turn(1);
  const power = ship.telemetry.power,
    production = ship.production;
  assert.equal(flow.request('flight'), true);
  assert.equal(ship.control.intent.yaw, 0);
  assert.equal(closed, 1);
  assert.equal(flow.request('flight'), false);
  for (let i = 0; i < 20; i++) flow.step(1);
  assert.equal(docking.phase, 'docked');
  assert.equal(fade, 1);
  assert.deepEqual(routes, ['docking', 'station']);
  flow.step(1);
  assert.equal(routes.length, 2);
  flow.depart();
  for (let i = 0; i < 16; i++) flow.step(1);
  assert.equal(docking.phase, 'flight');
  assert.equal(assigned.at(-1), false);
  assert.equal(fade, 0);
  assert.deepEqual(routes, ['docking', 'station', 'docking', 'flight']);
  assert.equal(ship.production, production);
  assert.equal(ship.telemetry.power, power);
  assert.equal(ship.telemetry.tick, 0);
  ship.dispose();
});
