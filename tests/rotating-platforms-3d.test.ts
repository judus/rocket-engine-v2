import test from 'node:test';
import assert from 'node:assert/strict';
import { Node3D, Mesh3D } from '../src/3d/index.js';
import {
  CollisionWorld3D,
  KinematicCharacter3D,
} from '../src/physics/3d/index.js';
import type { CharacterInput3D } from '../src/physics/3d/index.js';
import { carryPoint, rotateYaw } from '../src/physics/3d/rotationGeometry.js';
import { cubeGeometry, cubeMaterials } from '../examples/3d/CubeGeometry.js';
import { MovingCourse } from '../examples/walking/MovingCourse.js';
import { walkingCourse } from '../examples/walking/WalkingCourse.js';
const dt = 1 / 60;
const idle: CharacterInput3D = {
  forward: 0,
  right: 0,
  yaw: 0,
  sprint: false,
  jump: false,
};
function box(x: number, y: number, z: number, w: number, h: number, d: number) {
  const node = new Node3D();
  node.mesh = new Mesh3D(cubeGeometry, cubeMaterials);
  node.transform = {
    ...node.transform,
    position: { x, y, z },
    scale: { x: w / 2, y: h / 2, z: d / 2 },
  };
  return node;
}
function fixture(size = { x: 4, y: 0.2, z: 2 }, radius = 0.8) {
  const world = new CollisionWorld3D();
  world.addMesh('floor', box(0, -0.1, 0, 30, 0.2, 30));
  const platform = world.addPlatform('rotor', size, { x: 0, y: 0.15, z: 0 });
  const actor = new KinematicCharacter3D(world, { x: radius, y: 0.25, z: 0 });
  const step = (input: Partial<CharacterInput3D> = {}) => {
    world.step(dt);
    actor.step(dt, { ...idle, ...input });
  };
  step();
  return { world, platform, actor, step };
}
void test('a grounded rider orbits and inherits yaw, with arc-correct platform/camera interpolation', () => {
  const f = fixture();
  f.platform.rotateTo(Math.PI / 2);
  f.step();
  const reading = f.actor.telemetry;
  assert.equal(reading.groundColliderId, 'rotor');
  assert.ok(
    Math.abs(reading.feet.x) < 1e-7 && Math.abs(reading.feet.z + 0.8) < 1e-7,
  );
  assert.ok(Math.abs(reading.yaw - Math.PI / 2) < 1e-7);
  assert.equal(reading.carriedYaw, Math.PI / 2);
  const half = f.actor.sample(0.5),
    pose = f.platform.sample(0.5);
  assert.ok(Math.abs(half.x - Math.SQRT1_2 * 0.8) < 1e-7);
  assert.ok(Math.abs(half.z + Math.SQRT1_2 * 0.8) < 1e-7);
  assert.ok(Math.abs(f.actor.sampleHeading(0.3, 0.5) - pose.yaw - 0.3) < 1e-7);
  assert.throws(() => f.actor.sampleHeading(NaN, 0.5), /finite/);
});
void test('walking and looking independently compose with passive carrier yaw over many turns', () => {
  const f = fixture();
  for (let i = 1; i <= 60; i++) {
    const yaw = i * 0.02;
    f.platform.rotateTo(yaw);
    f.step({ forward: 0.2, right: 0.1, yaw: 0.4 });
    assert.equal(f.actor.telemetry.groundColliderId, 'rotor');
    assert.ok(Math.abs(f.actor.telemetry.yaw - yaw - 0.4) < 1e-7);
  }
  const local = rotateYaw(f.actor.telemetry.feet, -f.platform.telemetry.yaw);
  assert.ok(
    Math.abs(
      local.x - (0.8 + (Math.sin(0.4) * 0.2 + Math.cos(0.4) * 0.1) * 3),
    ) < 1e-6,
  );
  assert.ok(
    Math.abs(local.z - (Math.cos(0.4) * 0.2 - Math.sin(0.4) * 0.1) * 3) < 1e-6,
  );
});
void test('full revolutions remain real motion and simultaneous translation/rotation carries the rigid offset', () => {
  const f = fixture();
  f.platform.rotateTo(2 * Math.PI);
  f.step();
  assert.ok(Math.abs(f.actor.telemetry.feet.x - 0.8) < 1e-7);
  assert.ok(Math.abs(f.actor.sample(0.5).x + 0.8) < 1e-7);
  assert.equal(f.actor.telemetry.carrierYaw, 2 * Math.PI);
  const from = f.platform.telemetry,
    before = f.actor.telemetry.feet;
  f.platform.moveTo({ x: 1, y: 1.15, z: 0.4 }, 2 * Math.PI + 0.5);
  f.step();
  const expected = carryPoint(before, from, f.platform.telemetry);
  for (const axis of ['x', 'y', 'z'] as const)
    assert.ok(Math.abs(expected[axis] - f.actor.telemetry.feet[axis]) < 1e-6);
  assert.equal(f.actor.telemetry.groundColliderId, 'rotor');
});
void test('the rider arc hits a thin head-height obstacle even when both endpoint poses are clear; reverse is free', () => {
  const f = fixture({ x: 6, y: 0.2, z: 6 }, 2);
  f.world.addMesh(
    'head post',
    box(Math.SQRT2, 1.4, -Math.SQRT2, 0.04, 1.8, 0.04),
  );
  f.platform.rotateTo(Math.PI / 2);
  f.step();
  assert.equal(f.platform.telemetry.blockedBy, 'head post');
  assert.ok(
    f.platform.telemetry.yaw > 0.3 && f.platform.telemetry.yaw < Math.PI / 4,
  );
  assert.ok(!f.world.overlaps(f.actor.telemetry.feet, f.actor.profile));
  f.platform.rotateTo(0);
  f.step();
  assert.equal(f.platform.telemetry.blockedBy, null);
  assert.ok(
    Math.abs(f.actor.telemetry.feet.x - 2) < 1e-6 &&
      Math.abs(f.actor.telemetry.feet.z) < 1e-6,
  );
});
void test('the rotating box itself sweeps its arc, including a complete turn ending at its initial orientation', () => {
  const f = fixture({ x: 4, y: 0.2, z: 1 }, 0);
  const obstacle = f.world.addMesh(
    'thin post',
    box(1.3, 0.5, -1.3, 0.02, 1, 0.02),
  );
  f.platform.rotateTo(Math.PI * 2);
  f.step();
  assert.equal(f.platform.telemetry.blockedBy, 'thin post');
  assert.ok(
    f.platform.telemetry.yaw > 0 && f.platform.telemetry.yaw < Math.PI / 2,
  );
  obstacle.dispose();
  f.platform.rotateTo(Math.PI * 2);
  f.step();
  assert.equal(f.platform.telemetry.blockedBy, null);
  assert.equal(f.platform.telemetry.yaw, Math.PI * 2);
});
void test('jumping and walking off stop orbital/yaw carry while preserving the last world-facing heading', () => {
  const f = fixture();
  f.platform.rotateTo(0.1);
  f.step({ jump: true, yaw: 0.3 });
  const feet = f.actor.telemetry.feet;
  for (let i = 2; i <= 12; i++) {
    f.platform.rotateTo(i * 0.1);
    f.step({ yaw: 0.3 });
  }
  assert.equal(f.actor.telemetry.carrierYaw, 0.1);
  assert.equal(f.actor.telemetry.carriedYaw, 0);
  assert.equal(f.actor.telemetry.feet.x, feet.x);
  assert.equal(f.actor.telemetry.feet.z, feet.z);
  assert.ok(Math.abs(f.actor.sampleHeading(0.3, 0.5) - 0.4) < 1e-7);
  f.actor.teleport({ x: 8, y: 0, z: 0 });
  f.platform.rotateTo(1.3);
  f.step({ yaw: 0.3 });
  assert.equal(f.actor.telemetry.carrierYaw, 0.1);
  assert.equal(f.actor.telemetry.groundColliderId, 'floor');
});
void test('non-riders block angular motion without being parented or passively turned', () => {
  const world = new CollisionWorld3D();
  world.addMesh('floor', box(0, -0.1, 0, 20, 0.2, 20));
  const platform = world.addPlatform(
    'rotor',
    { x: 4, y: 0.2, z: 1 },
    { x: 0, y: 0.15, z: 0 },
  );
  const actor = new KinematicCharacter3D(world, { x: 1.3, y: 0, z: -1.3 });
  platform.rotateTo(Math.PI / 2);
  world.step(dt);
  actor.step(dt, idle);
  assert.equal(platform.telemetry.blockedBy, 'character');
  assert.equal(actor.telemetry.carrierYaw, 0);
  assert.equal(actor.telemetry.feet.x, 1.3);
  assert.ok(!world.overlaps(actor.telemetry.feet, actor.profile));
  actor.teleport({ x: 8, y: 0, z: 0 });
  platform.rotateTo(Math.PI / 2);
  world.step(dt);
  actor.step(dt, idle);
  assert.equal(platform.telemetry.blockedBy, null);
});
void test('initially oriented platforms use oriented overlap/bounds and translation sweeps; invalid yaw requests are atomic', () => {
  const world = new CollisionWorld3D();
  const platform = world.addPlatform(
    'rotor',
    { x: 4, y: 0.2, z: 1 },
    { x: 0, y: 1, z: 0 },
    Math.PI / 2,
  );
  const outside = new KinematicCharacter3D(world, { x: 1.5, y: 1, z: 0 });
  outside.dispose();
  world.addMesh('wall', box(3, 2, 0, 0.1, 4, 8));
  platform.moveTo({ x: 10, y: 1, z: 0 });
  world.step(dt);
  assert.equal(platform.telemetry.blockedBy, 'wall');
  assert.ok(Math.abs(platform.telemetry.position.x - 2.45) < 1e-6);
  const before = platform.telemetry;
  assert.throws(() => platform.rotateTo(NaN), /finite/);
  assert.throws(
    () => platform.rotateTo(before.yaw + Math.PI * 2 + 1),
    /revolution/,
  );
  assert.deepEqual(platform.telemetry, before);
  platform.dispose();
  assert.throws(() => platform.rotateTo(0), /disposed/);
  assert.throws(
    () =>
      world.addPlatform(
        'invalid',
        { x: 1, y: 1, z: 1 },
        { x: 0, y: 0, z: 0 },
        Infinity,
      ),
    /finite/,
  );
});
void test('rotating riders and camera headings interpolate identically at 30/60/144 Hz presentations', async () => {
  const { FixedClock } = await import('../src/FixedClock.js');
  const outcomes = [];
  for (const rate of [30, 60, 144]) {
    const f = fixture(),
      clock = new FixedClock();
    for (let frame = 0; frame < rate * 2; frame++) {
      const steps = clock.begin(1 / rate);
      for (let i = 0; i < steps; i++) {
        const fixed = clock.next();
        f.platform.rotateTo(fixed.time * 0.6);
        f.step({ yaw: 0.2 });
      }
      const alpha = clock.stats.alpha,
        pose = f.platform.sample(alpha),
        expected = rotateYaw({ x: 0.8, y: 0.252, z: 0 }, pose.yaw);
      assert.ok(Math.abs(f.actor.sample(alpha).x - expected.x) < 1e-6);
      assert.ok(Math.abs(f.actor.sample(alpha).z - expected.z) < 1e-6);
      assert.ok(
        Math.abs(f.actor.sampleHeading(0.2, alpha) - pose.yaw - 0.2) < 1e-7,
      );
    }
    outcomes.push(f.actor.telemetry);
  }
  assert.deepEqual(outcomes[0], outcomes[1]);
  assert.deepEqual(outcomes[1], outcomes[2]);
});

void test('the actual course turntable carries, presents its committed yaw and holds without catch-up', () => {
  const world = new CollisionWorld3D();
  world.addMesh('course', walkingCourse().collision);
  const course = new MovingCourse(world);
  const actor = new KinematicCharacter3D(
    world,
    course.location('turntable').feet,
  );
  world.step(dt);
  actor.step(dt, idle);
  for (let i = 0; i < 720; i++) {
    course.request(dt, true);
    world.step(dt);
    actor.step(dt, idle);
    assert.equal(actor.telemetry.groundColliderId, 'turntable');
    assert.equal(course.turntable.telemetry.blockedBy, null);
  }
  assert.ok(Math.abs(actor.telemetry.carrierYaw - Math.PI * 2) < 1e-10);
  course.present(1);
  const node = course.root.children.find((n) => n.transform.rotation.y !== 0)!;
  assert.equal(node.transform.rotation.y, course.turntable.telemetry.yaw);
  const before = actor.telemetry.feet;
  course.request(dt, false);
  world.step(dt);
  actor.step(dt, idle);
  assert.deepEqual(actor.telemetry.feet, before);
  assert.equal(course.isPlatform('turntable'), true);
  course.request(dt, true);
  world.step(dt);
  actor.step(dt, idle);
  assert.ok(
    Math.abs(course.turntable.telemetry.yaw - Math.PI * 2 - Math.PI / 360) <
      1e-10,
  );
  actor.dispose();
  world.dispose();
});
