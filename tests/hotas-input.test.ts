import { ShipControl } from '../games/farwake/ship/ShipControl.js';
import {
  saveFlightControls,
  migrateTargetingBindings,
} from '../games/farwake/input/FlightControlSettings.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Rocket, Scene2D, Input } from '../src/index.js';
import { withHost, Key } from './helpers/inputHost.js';
import {
  HotasInput,
  hotasAxis,
  boundController,
} from '../games/farwake/input/HotasInput.js';
import type { ControllerState } from '../games/farwake/input/HotasInput.js';
import {
  defaultHotas,
  hotasKey,
  hotasButtons,
  hotasDirectionButtons,
  validateHotas,
  saveHotas,
  readHotas,
} from '../games/farwake/input/HotasSettings.js';
import type { AxisBinding } from '../games/farwake/input/HotasSettings.js';
import {
  defaultControls,
  controlPreset,
  settingsKey,
  readControls,
} from '../games/farwake/input/ControlSettings.js';
import { FlightInput } from '../games/farwake/input/FlightInput.js';
import { StandaloneShip } from '../examples/ship/StandaloneShip.js';
import { gunshipSetup } from './helpers/shipSetup.js';
const axis: AxisBinding = {
  id: 'X55 stick',
  pad: 0,
  index: 0,
  centre: 0,
  invert: false,
  throttle: false,
  min: -1,
  max: 1,
};
const controller = (
  id = 'X55 stick',
  index = 0,
  axes = [0],
  pressed = false,
): ControllerState => ({
  id,
  index,
  connected: true,
  axes,
  buttons: [{ pressed }],
});
void test('HOTAS axis calibration rejects hat/invalid samples, applies centre/deadzone/inversion and throttle endpoints', () => {
  for (const invalid of [NaN, Infinity, 3.28, undefined as unknown as number])
    assert.equal(hotasAxis(invalid, axis, 0.06), 0);
  assert.equal(hotasAxis(0.04, axis, 0.06), 0);
  assert.equal(hotasAxis(1, axis, 0.06), 1);
  assert.equal(hotasAxis(-1, { ...axis, centre: 0.2 }, 0.06), -1);
  assert.equal(hotasAxis(0.2, { ...axis, centre: 0.2 }, 0.06), 0);
  assert.equal(hotasAxis(1, { ...axis, invert: true }, 0.06), -1);
  assert.equal(
    hotasAxis(-0.8, { ...axis, throttle: true, min: -0.8, max: 0.9 }, 0.06),
    0,
  );
  assert.equal(
    hotasAxis(0.9, { ...axis, throttle: true, min: -0.8, max: 0.9 }, 0.06),
    1,
  );
  assert.equal(
    hotasAxis(1, { ...axis, throttle: true, invert: true }, 0.06),
    0,
  );
});
void test('HOTAS storage is independent and preserves existing keyboard/mouse preferences', () => {
  const values = new Map([
    [settingsKey, JSON.stringify({ ...defaultControls(), sensitivity: 2 })],
  ]);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  const settings = defaultHotas();
  settings.axes.pitch = axis;
  settings.enabled = true;
  saveHotas(storage, settings);
  assert.deepEqual(readHotas(storage), settings);
  assert.equal(readControls(storage).sensitivity, 2);
  assert.throws(() => validateHotas({ ...settings, deadzone: 1 }), /settings/);
  assert.throws(
    () =>
      validateHotas({
        ...settings,
        axes: { ...settings.axes, yaw: { ...axis, centre: NaN } },
      }),
    /calibration/,
  );
  assert.throws(
    () =>
      validateHotas({
        ...settings,
        buttons: { ...settings.buttons, fire: { id: 'x', pad: 0, index: -1 } },
      }),
    /binding/,
  );
});
void test('device reconnect follows a unique identity, refuses another device at a reused slot and handles ambiguity', () => {
  assert.equal(boundController([controller('other')], axis), null);
  assert.equal(boundController([controller('X55 stick', 3)], axis)?.index, 3);
  assert.equal(
    boundController(
      [controller('X55 stick', 2), controller('X55 stick', 3)],
      axis,
    ),
    null,
  );
  assert.equal(
    boundController(
      [controller('X55 stick', 0), controller('X55 stick', 3)],
      axis,
    )?.index,
    0,
  );
});
void test('real ActionSource integration retains keys, neutralizes disconnect and rearms throttle/trigger after focus loss', () =>
  withHost(async (host) => {
    const app = new Rocket(),
      scene = app.scene(new Scene2D());
    const hotas = app.use(HotasInput),
      input = app.use(Input);
    const preferences = defaultControls();
    preferences.steering = 'keyboard';
    preferences.virtual = 'off';
    const actions = input.actions(scene).use(controlPreset(preferences));
    for (const name of [
      'dampers',
      'systems',
      'target-ahead',
      'next-target',
      'previous-target',
      'release',
      'group1',
      'group2',
      'group3',
      'group4',
      'group5',
      'group6',
    ])
      actions.register(name, 'press');
    const view = app.view({ target: host.target, scene });
    actions.bind(view);
    hotas.settings = defaultHotas();
    hotas.settings.enabled = true;
    hotas.settings.axes.yaw = axis;
    hotas.settings.axes.forward = {
      ...axis,
      id: 'X55 throttle',
      pad: 1,
      throttle: true,
    };
    hotas.settings.buttons.fire = { id: 'X55 stick', pad: 0, index: 0 };
    hotas.bind(actions);
    let pads: readonly (ControllerState | null)[] = [
      controller('X55 stick', 0, [0.5]),
      controller('X55 throttle', 1, [1]),
    ];
    hotas.read = () => pads;
    let focused = true;
    hotas.active = () => focused;
    await app.start();
    host.frame(0);
    host.frame(16);
    assert.ok(actions.value('hotas-yaw') > 0);
    assert.equal(actions.value('hotas-forward'), 0);
    assert.equal(hotas.throttleWaiting, true);
    view.canvas.focus();
    view.canvas.dispatchEvent(new Key('keydown', 'KeyW'));
    host.frame(32);
    assert.equal(actions.value('forward'), 1);
    pads = [];
    host.frame(48);
    assert.equal(actions.value('hotas-yaw'), 0);
    assert.equal(actions.value('forward'), 1);
    pads = [
      controller('X55 stick', 0, [0], true),
      controller('X55 throttle', 1, [1]),
    ];
    host.frame(64);
    assert.equal(actions.value('fire'), 0);
    assert.equal(actions.value('hotas-forward'), 0);
    pads = [controller('X55 stick'), controller('X55 throttle', 1, [-1])];
    host.frame(80);
    pads = [
      controller('X55 stick', 0, [0], true),
      controller('X55 throttle', 1, [1]),
    ];
    host.frame(96);
    assert.equal(actions.value('fire'), 1);
    assert.equal(actions.value('hotas-forward'), 1);
    focused = false;
    host.frame(112);
    assert.equal(actions.value('fire'), 0);
    focused = true;
    host.frame(128);
    assert.equal(actions.value('fire'), 0);
    assert.equal(actions.value('hotas-forward'), 0);
    hotas.dispose();
    host.frame(144);
    assert.equal(actions.value('forward'), 1);
    await app.dispose();
  }));

void test('HOTAS drives actual ship rotation and thrust through the fixed flight pipeline without mouse capture', () =>
  withHost(async (host) => {
    const app = new Rocket({ fixed: { step: 1 / 60, maxSteps: 8 } });
    const ship = new StandaloneShip(
      gunshipSetup.profile,
      gunshipSetup.initialState,
    );
    ship.dampers.requestEnabled(true);
    const preferences = defaultControls();
    const flight = new FlightInput(ship.control, ship.mounts, () => {});
    const scene = app.scene(
      new Scene2D({
        fixedUpdate(dt, frame) {
          flight.step(actions, preferences, false, false, 800, 600);
          ship.fixedUpdate(dt, frame);
          return undefined;
        },
      }),
    );
    const hotas = app.use(HotasInput),
      input = app.use(Input);
    const actions = input.actions(scene).use(controlPreset(preferences));
    for (const name of [
      'dampers',
      'systems',
      'target-ahead',
      'next-target',
      'previous-target',
      'release',
      'group1',
      'group2',
      'group3',
      'group4',
      'group5',
      'group6',
    ])
      actions.register(name, 'press');
    actions.bind(app.view({ target: host.target, scene }));
    hotas.settings = defaultHotas();
    hotas.settings.enabled = true;
    hotas.settings.axes.yaw = axis;
    hotas.settings.axes.forward = {
      ...axis,
      id: 'X55 throttle',
      pad: 1,
      throttle: true,
    };
    hotas.bind(actions);
    let raw = -1;
    hotas.read = () => [
      controller('X55 stick', 0, [0.5]),
      controller('X55 throttle', 1, [raw]),
    ];
    hotas.active = () => true;
    await app.start();
    host.frame(0);
    host.frame(20);
    raw = 1;
    for (let time = 40; time <= 1000; time += 20) host.frame(time);
    assert.ok(ship.control.intent.yaw > 0);
    assert.equal(ship.control.intent.thrust.z, 1);
    assert.ok(
      Math.hypot(...Object.values(ship.body.telemetry.velocityMps)) > 0,
    );
    assert.ok(
      Math.hypot(...Object.values(ship.body.telemetry.angularVelocityRadps)) >
        0,
    );
    await app.dispose();
    ship.dispose();
  }));

void test('one Apply saves HOTAS enablement and keyboard settings; invalid drafts write neither', () => {
  const entries = new Map<string, string>();
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  };
  const hotas = defaultHotas();
  hotas.enabled = true;
  hotas.axes.yaw = axis;
  const controls = defaultControls();
  controls.steering = 'keyboard';
  saveFlightControls(storage, controls, hotas);
  assert.equal(readHotas(storage).enabled, true);
  assert.deepEqual(readHotas(storage).axes.yaw, axis);
  assert.equal(readControls(storage).steering, 'keyboard');
  const before = [...entries];
  assert.throws(() =>
    saveFlightControls(storage, controls, { ...hotas, deadzone: NaN }),
  );
  assert.deepEqual([...entries], before);
  assert.throws(() =>
    saveFlightControls(storage, { ...controls, sensitivity: NaN }, hotas),
  );
  assert.deepEqual([...entries], before);
});

void test('targeting binding migration preserves calibrated devices and existing next-target button, and writes once', () => {
  const hotas = defaultHotas();
  hotas.enabled = true;
  hotas.axes.yaw = axis;
  hotas.buttons['next-target'] = { id: 'X55 stick', pad: 0, index: 4 };
  const old = JSON.parse(JSON.stringify(hotas)) as {
    buttons: Record<string, unknown>;
  };
  delete old.buttons['target-ahead'];
  delete old.buttons['previous-target'];
  let saved = JSON.stringify(old),
    writes = 0;
  const storage = {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value;
      writes++;
    },
  };
  const migrate = () =>
    migrateTargetingBindings(
      storage,
      hotasKey,
      'buttons',
      { 'target-ahead': null, 'previous-target': null },
      validateHotas,
    );
  migrate();
  assert.deepEqual(readHotas(storage), hotas);
  migrate();
  assert.equal(writes, 1);
  const malformed = structuredClone(old);
  delete malformed.buttons.fire;
  saved = JSON.stringify(malformed);
  assert.throws(migrate, /Invalid HOTAS/);
  assert.equal(writes, 1);
});

void test('all three targeting actions dispatch once per HOTAS press and also accept keyboard bindings', () =>
  withHost(async (host) => {
    const app = new Rocket(),
      scene = app.scene(new Scene2D());
    const hotas = app.use(HotasInput),
      input = app.use(Input);
    const preferences = defaultControls();
    preferences.steering = 'keyboard';
    preferences.virtual = 'off';
    const actions = input.actions(scene).use(controlPreset(preferences));
    const names = ['target-ahead', 'next-target', 'previous-target'] as const;
    for (const name of hotasButtons)
      if (
        name !== 'fire' &&
        !Object.values(hotasDirectionButtons).includes(
          name as (typeof hotasDirectionButtons)[keyof typeof hotasDirectionButtons],
        ) &&
        !names.includes(name as (typeof names)[number])
      )
        actions.register(name, 'press');
    const received: string[] = [];
    for (const name of names)
      actions
        .register(name, 'press', () => {
          received.push(name);
          return undefined;
        })
        .map(name, preferences.bindings[name]!);
    const view = app.view({ target: host.target, scene });
    actions.bind(view);
    hotas.settings = defaultHotas();
    hotas.settings.enabled = true;
    names.forEach((name, index) => {
      hotas.settings.buttons[name] = { id: 'X55 stick', pad: 0, index };
    });
    hotas.bind(actions);
    let pressed = -1;
    hotas.read = () => [
      {
        ...controller('X55 stick'),
        buttons: names.map((_, index) => ({ pressed: index === pressed })),
      },
    ];
    hotas.active = () => true;
    await app.start();
    let time = 0;
    host.frame(time);
    for (let index = 0; index < names.length; index++) {
      pressed = index;
      host.frame((time += 16));
      host.frame((time += 16));
      pressed = -1;
      host.frame((time += 16));
    }
    assert.deepEqual(received, names);
    view.canvas.focus();
    for (const code of ['KeyT', 'BracketRight', 'BracketLeft']) {
      view.canvas.dispatchEvent(new Key('keydown', code));
      host.frame((time += 16));
      view.canvas.dispatchEvent(new Key('keyup', code));
      host.frame((time += 16));
    }
    assert.deepEqual(received, [...names, ...names]);
    await app.dispose();
  }));

void test('controller direction buttons hold ship intent, override axes, neutralize opposites and clear on disconnect', () =>
  withHost(async (host) => {
    const app = new Rocket(),
      scene = app.scene(new Scene2D());
    const hotas = app.use(HotasInput),
      input = app.use(Input);
    const preferences = defaultControls();
    preferences.steering = 'keyboard';
    preferences.virtual = 'off';
    const actions = input.actions(scene).use(controlPreset(preferences));
    for (const name of hotasButtons)
      if (
        name !== 'fire' &&
        !Object.values(hotasDirectionButtons).includes(
          name as (typeof hotasDirectionButtons)[keyof typeof hotasDirectionButtons],
        )
      )
        actions.register(name, 'press');
    actions.bind(app.view({ target: host.target, scene }));
    hotas.settings = defaultHotas();
    hotas.settings.enabled = true;
    const names = Object.values(hotasDirectionButtons);
    names.forEach((name, index) => {
      hotas.settings.buttons[name] = { id: 'X55 stick', pad: 0, index };
    });
    hotas.settings.axes.right = axis;
    hotas.bind(actions);
    let pressed = new Set<string>();
    let connected = true;
    hotas.read = () =>
      connected
        ? [
            {
              ...controller('X55 stick', 0, [0.5]),
              buttons: names.map((name) => ({ pressed: pressed.has(name) })),
            },
          ]
        : [];
    hotas.active = () => true;
    const control = new ShipControl();
    const flight = new FlightInput(
      control,
      { requestFiring: () => {} },
      () => {},
    );
    await app.start();
    let time = 0;
    const step = () => {
      host.frame((time += 16));
      flight.step(actions, preferences, true, false, 800, 600);
      return control.intent;
    };
    step();
    assert.ok(step().thrust.x > 0);
    pressed = new Set([
      'strafe-left',
      'strafe-up',
      'thrust-reverse',
      'yaw-left',
      'pitch-up',
      'roll-right',
    ]);
    for (let i = 0; i < 4; i++) {
      const intent = step();
      assert.deepEqual(intent.thrust, {
        x: -1 / Math.sqrt(3),
        y: 1 / Math.sqrt(3),
        z: -1 / Math.sqrt(3),
      });
      assert.equal(intent.yaw, -1);
      assert.equal(intent.pitch, 1);
      assert.equal(intent.roll, 1);
    }
    pressed.add('strafe-right');
    assert.equal(
      step().thrust.x,
      0,
      'opposing buttons neutralize even with an off-centre axis',
    );
    pressed.clear();
    assert.ok(step().thrust.x > 0, 'releasing buttons returns to the axis');
    connected = false;
    assert.deepEqual(step().thrust, { x: 0, y: 0, z: 0 });
    assert.equal(control.intent.yaw, 0);
    await app.dispose();
  }));

void test('direction-button schema upgrade retains existing device axes and action buttons', () => {
  const current = defaultHotas();
  current.enabled = true;
  current.axes.up = { ...axis, index: 3 };
  current.buttons['next-target'] = { id: 'X55 stick', pad: 0, index: 2 };
  const old = JSON.parse(JSON.stringify(current)) as {
    buttons: Record<string, unknown>;
  };
  for (const name of Object.values(hotasDirectionButtons))
    delete old.buttons[name];
  let saved = JSON.stringify(old);
  const storage = {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value;
    },
  };
  migrateTargetingBindings(
    storage,
    hotasKey,
    'buttons',
    Object.fromEntries(
      Object.values(hotasDirectionButtons).map((name) => [name, null]),
    ),
    validateHotas,
  );
  assert.deepEqual(readHotas(storage), current);
});
