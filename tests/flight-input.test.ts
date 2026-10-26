import test from 'node:test';
import assert from 'node:assert/strict';
import { FlightInput } from '../games/farwake/input/FlightInput.js';
import { defaultControls } from '../games/farwake/input/ControlSettings.js';
import { ShipControl } from '../games/farwake/ship/ShipControl.js';

void test('mouse release retains keyboard intent; capture loss clears mouse deflection and disabled input stops firing', () => {
  const control = new ShipControl();
  let firing = false,
    cueActive = false;
  const input = new FlightInput(
    control,
    {
      requestFiring: (value) => {
        firing = value;
      },
    },
    (_, __, active) => {
      cueActive = active;
    },
  );
  const actions = {
    enabled: true,
    value: (key: string) => (key === 'forward' || key === 'fire' ? 1 : 0),
  };
  const preferences = defaultControls();
  input.moveX(100);
  input.step(actions, preferences, false, true, 800, 600);
  assert.ok(control.intent.yaw > 0);
  assert.equal(cueActive, true);
  input.step(actions, preferences, true, true, 800, 600);
  assert.equal(control.intent.yaw, 0);
  assert.equal(control.intent.thrust.z, 1);
  assert.equal(firing, true);
  input.moveX(100);
  input.step(actions, preferences, false, false, 800, 600);
  input.step(actions, preferences, false, true, 800, 600);
  assert.equal(control.intent.yaw, 0);
  actions.enabled = false;
  input.step(actions, preferences, false, true, 800, 600);
  assert.equal(control.intent.thrust.z, 0);
  assert.equal(firing, false);
  assert.equal(cueActive, false);
});

void test('keyboard translation overrides HOTAS throttle while rotations combine and clamp', () => {
  const control = new ShipControl();
  const input = new FlightInput(control, { requestFiring: () => {} }, () => {});
  const values: Record<string, number> = {
    forward: -1,
    'hotas-forward': 0.8,
    yaw: 0.7,
    'hotas-yaw': 0.6,
  };
  const actions = { enabled: true, value: (key: string) => values[key] ?? 0 };
  input.step(actions, defaultControls(), true, false, 800, 600);
  assert.equal(control.intent.thrust.z, -1);
  assert.equal(control.intent.yaw, 1);
  values.forward = 0;
  input.step(actions, defaultControls(), true, false, 800, 600);
  assert.equal(control.intent.thrust.z, 0.8);
});

void test('mouse needs longer travel for maximum steering at the default sensitivity', () => {
  const control = new ShipControl();
  const input = new FlightInput(control, { requestFiring() {} }, () => {});
  const actions = { enabled: true, value: () => 0 };
  input.moveX(150);
  input.step(actions, defaultControls(), false, true, 800, 600);
  assert.ok(control.intent.yaw > 0 && control.intent.yaw < 0.5);
  input.moveX(120);
  input.step(actions, defaultControls(), false, true, 800, 600);
  assert.ok(control.intent.yaw > 0.999);
});
