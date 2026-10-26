import test from 'node:test';
import assert from 'node:assert/strict';
import { Node3D, Mesh3D } from '../src/3d/index.js';
import {
  CollisionWorld3D,
  KinematicCharacter3D,
} from '../src/physics/3d/index.js';
import type { CharacterInput3D } from '../src/physics/3d/index.js';
import { cubeGeometry, cubeMaterials } from '../examples/3d/CubeGeometry.js';
const idle: CharacterInput3D = {
  forward: 0,
  right: 0,
  yaw: 0,
  sprint: false,
  jump: false,
};
const dt = 1 / 60;
function box(x: number, y: number, z: number, w: number, h: number, d: number) {
  const node = new Node3D('solid');
  node.mesh = new Mesh3D(cubeGeometry, cubeMaterials);
  node.transform = {
    ...node.transform,
    position: { x, y, z },
    scale: { x: w / 2, y: h / 2, z: d / 2 },
  };
  return node;
}
function fixture(top = 1.1, rider = true) {
  const world = new CollisionWorld3D();
  world.addMesh('floor', box(0, -0.1, 0, 50, 0.2, 50));
  const platform = world.addPlatform(
    'platform',
    { x: 3, y: 0.2, z: 3 },
    { x: 0, y: top - 0.1, z: 0 },
  );
  const character = new KinematicCharacter3D(world, {
    x: 0,
    y: rider ? top : 0,
    z: rider ? 0 : -4,
  });
  const step = (input: Partial<CharacterInput3D> = {}) => {
    world.step(dt);
    character.step(dt, { ...idle, ...input });
  };
  step();
  return { world, platform, character, step };
}
void test('horizontal platforms carry a standing capsule at constant relative position without rebuilding static collision', () => {
  const f = fixture(),
    builds = f.world.stats.staticBuilds;
  for (let i = 1; i <= 240; i++) {
    f.platform.moveTo({ x: i * 0.02, y: 1, z: 0 });
    f.step();
    assert.ok(
      Math.abs(f.character.telemetry.feet.x - f.platform.telemetry.position.x) <
        1e-7,
    );
    assert.ok(Math.abs(f.character.telemetry.feet.y - 1.102) < 1e-7);
    assert.equal(f.character.telemetry.groundColliderId, 'platform');
    assert.ok(
      !f.world.overlaps(f.character.telemetry.feet, f.character.profile),
    );
  }
  assert.equal(f.world.stats.staticBuilds, builds);
  assert.ok(Object.isFrozen(f.platform.telemetry.position));
  assert.ok(Object.isFrozen(f.character.telemetry.carried));
  assert.ok(
    Math.abs(f.platform.sample(0.5).position.x - f.character.sample(0.5).x) <
      1e-7,
  );
});
void test('elevators carry riders up and down faster than ground snap without losing support', () => {
  const f = fixture(0.25);
  for (const target of [3.15, 0.15, 2.15, 0.15]) {
    f.platform.moveTo({ x: 0, y: target, z: 0 });
    f.step();
    assert.equal(f.platform.telemetry.blockedBy, null);
    assert.ok(Math.abs(f.character.telemetry.feet.y - target - 0.102) < 1e-7);
    assert.equal(f.character.telemetry.grounded, true);
  }
});
void test('jumping detaches carry and walking off an edge lands on the floor instead of retaining a parent', () => {
  const f = fixture();
  f.platform.moveTo({ x: 0.1, y: 1, z: 0 });
  f.step({ jump: true });
  const x = f.character.telemetry.feet.x;
  for (let i = 2; i <= 12; i++) {
    f.platform.moveTo({ x: i * 0.1, y: 1, z: 0 });
    f.step();
  }
  assert.equal(f.character.telemetry.feet.x, x);
  assert.equal(f.character.telemetry.grounded, false);
  const walking = fixture();
  for (let i = 1; i <= 120; i++) {
    walking.platform.moveTo({ x: i * 0.02, y: 1, z: 0 });
    walking.step({ forward: 1 });
  }
  assert.equal(walking.character.telemetry.groundColliderId, 'floor');
  assert.ok(
    walking.character.telemetry.feet.x <
      walking.platform.telemetry.position.x - 1,
  );
  assert.ok(walking.character.telemetry.feet.y < 0.003);
});
void test('a character can board a low platform by walking and then ride without a camera-parent trick', () => {
  const f = fixture(0.25, false);
  for (let i = 0; i < 75; i++) f.step({ forward: 1 });
  assert.equal(f.character.telemetry.groundColliderId, 'platform');
  assert.ok(Math.abs(f.character.telemetry.feet.y - 0.252) < 1e-6);
  f.platform.moveTo({ x: 2, y: 0.15, z: 0 });
  f.step();
  assert.ok(Math.abs(f.character.telemetry.feet.x - 2) < 1e-6);
});
void test('rider head clearance stops a lift before the ceiling, and reversing remains possible', () => {
  const f = fixture();
  f.world.addMesh('ceiling', box(0, 3.1, 0, 10, 0.2, 10));
  f.platform.moveTo({ x: 0, y: 3, z: 0 });
  f.step();
  assert.equal(f.platform.telemetry.blockedBy, 'ceiling');
  assert.ok(
    f.character.telemetry.feet.y + f.character.profile.height <= 2.998001,
  );
  assert.equal(f.character.telemetry.groundColliderId, 'platform');
  const stopped = f.platform.telemetry.position;
  f.step();
  assert.deepEqual(f.platform.telemetry.position, stopped);
  f.platform.moveTo({ x: 0, y: 0.5, z: 0 });
  f.step();
  assert.equal(f.platform.telemetry.blockedBy, null);
  assert.ok(Math.abs(f.character.telemetry.feet.y - 0.602) < 1e-6);
});
void test('carrying is swept against head-height walls even when the platform can pass underneath', () => {
  const f = fixture();
  f.world.addMesh('beam', box(1.5, 2.4, 0, 0.1, 1, 8));
  f.platform.moveTo({ x: 4, y: 1, z: 0 });
  f.step();
  assert.equal(f.platform.telemetry.blockedBy, 'beam');
  assert.ok(f.character.telemetry.feet.x < 1.15);
  assert.ok(!f.world.overlaps(f.character.telemetry.feet, f.character.profile));
});
void test('a moving box sweeps thin walls and other platforms instead of tunnelling at high requested speed', () => {
  const world = new CollisionWorld3D();
  world.addMesh('thin', box(4, 1, 0, 0.01, 4, 4));
  const platform = world.addPlatform(
    'a',
    { x: 2, y: 0.2, z: 2 },
    { x: 0, y: 1, z: 0 },
  );
  platform.moveTo({ x: 100, y: 1, z: 0 });
  world.step(dt);
  assert.equal(platform.telemetry.blockedBy, 'thin');
  assert.ok(Math.abs(platform.telemetry.position.x - 2.995) < 1e-6);
  const other = world.addPlatform(
    'b',
    { x: 2, y: 0.2, z: 2 },
    { x: -5, y: 1, z: 0 },
  );
  other.moveTo({ x: 20, y: 1, z: 0 });
  world.step(dt);
  assert.equal(other.telemetry.blockedBy, 'a');
  assert.ok(
    other.telemetry.position.x <= platform.telemetry.position.x - 2 + 1e-6,
  );
});
void test('side contact pushes a non-rider, but stops the platform rather than trapping the character against a wall', () => {
  const world = new CollisionWorld3D();
  world.addMesh('floor', box(0, -0.1, 0, 30, 0.2, 30));
  world.addMesh('wall', box(3, 2, 0, 0.1, 4, 8));
  const platform = world.addPlatform(
    'pusher',
    { x: 2, y: 0.2, z: 2 },
    { x: -3, y: 1, z: 0 },
  );
  const character = new KinematicCharacter3D(world, { x: 0, y: 0, z: 0 });
  platform.moveTo({ x: 3, y: 1, z: 0 });
  world.step(dt);
  character.step(dt, idle);
  assert.equal(platform.telemetry.blockedBy, 'wall');
  assert.ok(
    character.telemetry.feet.x > 2.6 && character.telemetry.feet.x < 2.65,
  );
  assert.ok(!world.overlaps(character.telemetry.feet, character.profile));
});
void test('a descending platform stops above a person standing underneath rather than crushing them through the floor', () => {
  const world = new CollisionWorld3D();
  world.addMesh('floor', box(0, -0.1, 0, 20, 0.2, 20));
  const lift = world.addPlatform(
    'lift',
    { x: 3, y: 0.2, z: 3 },
    { x: 0, y: 4, z: 0 },
  );
  const character = new KinematicCharacter3D(world, { x: 0, y: 0, z: 0 });
  lift.moveTo({ x: 0, y: 0.2, z: 0 });
  world.step(dt);
  character.step(dt, idle);
  assert.equal(lift.telemetry.blockedBy, 'floor');
  assert.ok(
    lift.telemetry.position.y - 0.1 >=
      character.telemetry.feet.y + character.profile.height + 0.0019,
  );
  assert.ok(!world.overlaps(character.telemetry.feet, character.profile));
});
void test('support removal detaches safely and retired platform handles cannot affect a replacement with the same ID', () => {
  const f = fixture();
  f.platform.dispose();
  f.platform.dispose();
  const next = f.world.addPlatform(
    'platform',
    { x: 3, y: 0.2, z: 3 },
    { x: 10, y: 1, z: 0 },
  );
  assert.throws(() => f.platform.moveTo({ x: 0, y: 2, z: 0 }), /disposed/);
  f.platform.dispose();
  assert.equal(next.disposed, false);
  for (let i = 0; i < 60; i++) f.step();
  assert.equal(f.character.telemetry.groundColliderId, 'floor');
  f.world.dispose();
  assert.equal(next.disposed, true);
  assert.throws(() => next.telemetry, /disposed/);
  next.dispose();
  f.character.dispose();
});
void test('world/character fixed phases, invalid targets, initial overlaps and disposal fail explicitly', () => {
  const f = fixture(),
    before = f.character.telemetry;
  assert.throws(() => f.character.step(dt, idle), /new matching/);
  assert.throws(() => f.platform.moveTo({ x: NaN, y: 1, z: 0 }), /finite/);
  assert.throws(() => f.platform.sample(2), /alpha/);
  assert.throws(
    () =>
      f.world.addPlatform(
        'platform',
        { x: 1, y: 1, z: 1 },
        { x: 10, y: 1, z: 0 },
      ),
    /unique/,
  );
  assert.throws(
    () =>
      f.world.addPlatform(
        'invalid',
        { x: 0, y: 1, z: 1 },
        { x: 10, y: 1, z: 0 },
      ),
    /positive/,
  );
  assert.throws(
    () =>
      f.world.addPlatform(
        'overlap',
        { x: 1, y: 0.2, z: 1 },
        { x: 8, y: 0, z: 0 },
      ),
    /overlaps/,
  );
  assert.throws(
    () =>
      f.world.addPlatform('person', { x: 2, y: 1, z: 2 }, { x: 0, y: 2, z: 0 }),
    /character/,
  );
  assert.deepEqual(f.character.telemetry, before);
  f.world.step(dt);
  const frame = f.world.frame;
  assert.throws(() => f.world.step(dt), /finish/);
  assert.deepEqual(f.world.frame, frame);
  assert.throws(() => f.character.step(dt / 2, idle), /matching/);
  f.character.step(dt, idle);
  assert.throws(() => f.world.step(1), /Invalid/);
  f.world.dispose();
  assert.throws(() => f.world.step(dt), /disposed/);
  f.character.dispose();
});

void test('all passengers share the constrained lift displacement when one rider reaches a ceiling', () => {
  const f = fixture();
  const second = new KinematicCharacter3D(f.world, { x: 0.7, y: 1.1, z: 0 });
  f.world.addMesh('ceiling', box(0.7, 3.1, 0, 0.3, 0.2, 1));
  f.platform.moveTo({ x: 0, y: 3, z: 0 });
  f.world.step(dt);
  f.character.step(dt, idle);
  second.step(dt, idle);
  assert.equal(f.platform.telemetry.blockedBy, 'ceiling');
  assert.ok(
    Math.abs(second.telemetry.feet.y - f.character.telemetry.feet.y) < 1e-7,
  );
  assert.deepEqual(second.telemetry.carried, f.character.telemetry.carried);
  assert.equal(second.telemetry.groundColliderId, 'platform');
  second.dispose();
  f.character.dispose();
  f.world.dispose();
});

void test('the demo elevator completes repeated cycles, pauses in place and unloads onto the fixed balcony', async () => {
  const { walkingCourse } =
    await import('../examples/walking/WalkingCourse.js');
  const { MovingCourse } = await import('../examples/walking/MovingCourse.js');
  const world = new CollisionWorld3D();
  world.addMesh('course', walkingCourse().collision);
  const moving = new MovingCourse(world),
    character = new KinematicCharacter3D(world, moving.location('lift').feet);
  let high = 0,
    low = Infinity;
  for (let i = 0; i < 1200; i++) {
    moving.request(dt, true);
    world.step(dt);
    character.step(dt, idle);
    moving.present(0.5);
    high = Math.max(high, character.telemetry.feet.y);
    low = Math.min(low, character.telemetry.feet.y);
    assert.equal(character.telemetry.groundColliderId, 'lift');
    assert.ok(
      Math.abs(
        character.telemetry.feet.y - moving.lift.telemetry.position.y - 0.102,
      ) < 1e-6,
    );
  }
  assert.ok(high >= 3 && low <= 0.253);
  const stopped = moving.lift.telemetry.position;
  for (let i = 0; i < 60; i++) {
    moving.request(dt, false);
    world.step(dt);
    character.step(dt, idle);
  }
  assert.deepEqual(moving.lift.telemetry.position, stopped);
  // Wait at the top to cross the 10 cm landing gap onto the fixed balcony.
  for (let i = 0; i < 800 && moving.lift.telemetry.position.y < 2.899; i++) {
    moving.request(dt, true);
    world.step(dt);
    character.step(dt, idle);
  }
  assert.ok(moving.lift.telemetry.position.y > 2.899);
  for (let i = 0; i < 80; i++) {
    moving.request(dt, false);
    world.step(dt);
    character.step(dt, { ...idle, right: -1 });
  }
  assert.equal(character.telemetry.groundColliderId, 'course');
  assert.ok(Math.abs(character.telemetry.feet.y - 3.002) < 1e-6);
  const feet = character.telemetry.feet;
  for (let i = 0; i < 180; i++) {
    moving.request(dt, true);
    world.step(dt);
    character.step(dt, idle);
  }
  assert.deepEqual(character.telemetry.feet, feet);
  assert.equal(moving.lift.telemetry.blockedBy, null);
  character.dispose();
  world.dispose();
});

void test('moving-platform simulation and matching interpolation are independent of 30/60/144 Hz rendering', async () => {
  const { FixedClock } = await import('../src/FixedClock.js');
  const outcomes = [];
  for (const rate of [30, 60, 144]) {
    const f = fixture(),
      clock = new FixedClock();
    for (let frame = 0; frame < rate * 3; frame++) {
      const count = clock.begin(1 / rate);
      for (let i = 0; i < count; i++) {
        const fixed = clock.next();
        f.platform.moveTo({
          x: Math.sin(fixed.time) * 3,
          y: 1 + (1 - Math.cos(fixed.time)) * 0.5,
          z: 0,
        });
        f.step();
      }
      const actor = f.character.sample(clock.stats.alpha),
        platform = f.platform.sample(clock.stats.alpha).position;
      assert.ok(Math.abs(actor.x - platform.x) < 1e-6);
      assert.ok(Math.abs(actor.y - platform.y - 0.102) < 1e-6);
    }
    outcomes.push({
      actor: f.character.telemetry,
      platform: f.platform.telemetry,
    });
    f.character.dispose();
    f.world.dispose();
  }
  assert.deepEqual(outcomes[0], outcomes[1]);
  assert.deepEqual(outcomes[1], outcomes[2]);
});

void test('a character can escape every lower edge of a descending lift stopped against the floor', () => {
  for (const [right, forward] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const world = new CollisionWorld3D();
    world.addMesh('floor', box(0, -0.1, 0, 20, 0.2, 20));
    const lift = world.addPlatform(
      'lift',
      { x: 3, y: 0.2, z: 3 },
      { x: 0, y: 4, z: 0 },
    );
    const actor = new KinematicCharacter3D(world, { x: 0, y: 0, z: 0 });
    for (let i = 0; i < 180; i++) {
      lift.moveTo({ x: 0, y: 0.15, z: 0 });
      world.step(dt);
      actor.step(dt, { ...idle, right: right!, forward: forward! });
      assert.ok(!world.overlaps(actor.telemetry.feet, actor.profile));
      assert.equal(actor.telemetry.groundColliderId, 'floor');
    }
    const feet = actor.telemetry.feet;
    assert.ok(
      feet.x * right! + feet.z * forward! > 8.9,
      'must walk freely past the lower edge',
    );
    assert.ok(
      Math.abs(lift.telemetry.position.y - 0.15) < 1e-8,
      'lift resumes descending after escape',
    );
    actor.dispose();
    world.dispose();
  }
});
