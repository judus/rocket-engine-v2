import test from 'node:test';
import assert from 'node:assert/strict';
import { Node3D, Mesh3D, MeshGeometry } from '../src/3d/index.js';
import {
  CollisionWorld3D,
  KinematicCharacter3D,
  defaultCharacterProfile3D,
} from '../src/physics/3d/index.js';
import { cubeGeometry, cubeMaterials } from '../examples/3d/CubeGeometry.js';
import type { CharacterInput3D } from '../src/physics/3d/index.js';
const idle: CharacterInput3D = {
  forward: 0,
  right: 0,
  yaw: 0,
  sprint: false,
  jump: false,
};
function box(x: number, y: number, z: number, w: number, h: number, d: number) {
  const node = new Node3D('box');
  node.mesh = new Mesh3D(cubeGeometry, cubeMaterials);
  node.transform = {
    ...node.transform,
    position: { x, y, z },
    scale: { x: w / 2, y: h / 2, z: d / 2 },
  };
  return node;
}
function fixture(floor = true) {
  const world = new CollisionWorld3D();
  if (floor) world.addMesh('floor', box(0, -0.1, 0, 40, 0.2, 40));
  const actor = new KinematicCharacter3D(world, { x: 0, y: 0, z: 0 });
  const step = (n = 1, input: Partial<CharacterInput3D> = {}, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) {
      world.step(dt);
      actor.step(dt, { ...idle, ...input });
    }
  };
  return { world, actor, step };
}
void test('capsule rests on real floor, uses facing-relative normalized movement and immutable interpolation', () => {
  const f = fixture();
  f.step(120);
  assert.equal(f.actor.telemetry.grounded, true);
  assert.ok(Math.abs(f.actor.telemetry.feet.y) < 0.003);
  f.step(60, { forward: 1, right: 1 });
  assert.ok(
    Math.abs(
      Math.hypot(f.actor.telemetry.feet.x, f.actor.telemetry.feet.z) - 3,
    ) < 1e-6,
  );
  const before = f.actor.telemetry.feet;
  f.step(60, { forward: 1, yaw: Math.PI / 2 });
  assert.ok(Math.abs(f.actor.telemetry.feet.x - before.x - 3) < 1e-6);
  assert.ok(Math.abs(f.actor.telemetry.feet.z - before.z) < 1e-6);
  assert.ok(Object.isFrozen(f.actor.telemetry.feet));
  assert.ok(f.actor.sample(0).x < f.actor.sample(1).x);
  assert.throws(() => f.actor.sample(2), /alpha/);
});
void test('swept volume blocks thin walls at sprint speed, slides along them and cannot squeeze through a tight gap', () => {
  const f = fixture();
  f.world.addMesh('thin-wall', box(0, 2, 2, 20, 4, 0.01));
  f.step(100, { forward: 1, right: 0.5, sprint: true });
  assert.ok(f.actor.telemetry.feet.z <= 2 - 0.005 - 0.3 + 1e-5);
  assert.ok(f.actor.telemetry.feet.x > 3);
  const sweep = f.world.sweep(
    { x: 0, y: 0.5, z: -10 },
    defaultCharacterProfile3D,
    { x: 0, y: 0, z: 1000 },
  );
  assert.equal(sweep?.colliderId, 'thin-wall');
  assert.ok(sweep!.fraction < 0.012);
  const gap = fixture();
  gap.world.addMesh('left', box(-1.25, 1, 2, 2, 2, 1));
  gap.world.addMesh('right', box(1.25, 1, 2, 2, 2, 1));
  gap.step(100, { forward: 1 });
  assert.ok(gap.actor.telemetry.feet.z < 1.5);
});
void test('walks up and down real stair treads, rejects tall risers and overhead step obstructions', () => {
  const f = fixture();
  for (let i = 0; i < 8; i++)
    f.world.addMesh(
      `step-${i}`,
      box(0, (i + 1) * 0.125, 1.25 + i * 0.5, 3, (i + 1) * 0.25, 0.5),
    );
  f.step(90, { forward: 1 });
  assert.ok(f.actor.telemetry.feet.y > 1.95, JSON.stringify(f.actor.telemetry));
  f.step(90, { forward: -1 });
  assert.ok(Math.abs(f.actor.telemetry.feet.y) < 0.003);
  const tall = fixture();
  tall.world.addMesh('tall-step', box(0, 0.25, 2, 3, 0.5, 2));
  tall.step(100, { forward: 1 });
  assert.ok(tall.actor.telemetry.feet.z < 1);
  const low = fixture();
  low.world.addMesh('curb', box(0, 0.125, 2, 3, 0.25, 2));
  low.world.addMesh('ceiling', box(0, 1.95, 0, 10, 0.1, 10));
  low.step(100, { forward: 1 });
  assert.ok(low.actor.telemetry.feet.z < 1);
});
void test('ramps are walkable below the slope limit and steep faces cannot turn horizontal movement into climbing', () => {
  const ramp = (rise: number) => {
    const node = new Node3D('ramp');
    node.mesh = new Mesh3D(
      new MeshGeometry(
        [
          { x: -3, y: 0, z: 1 },
          { x: 3, y: 0, z: 1 },
          { x: 3, y: rise, z: 5 },
          { x: -3, y: rise, z: 5 },
        ],
        [{ id: 'ramp', indices: [0, 3, 2, 1], material: 0 }],
      ),
      [{ color: '#fff' }],
    );
    return node;
  };
  const gentle = fixture();
  gentle.world.addMesh('ramp', ramp(2));
  gentle.step(90, { forward: 1 });
  assert.ok(
    gentle.actor.telemetry.feet.y > 1.3,
    JSON.stringify(gentle.actor.telemetry),
  );
  const steep = fixture();
  steep.world.addMesh('steep', ramp(8));
  steep.step(120, { forward: 1 });
  assert.ok(steep.actor.telemetry.feet.y < 0.02);
});
void test('jump hits ceilings, lands once, and unsupported characters fall instead of finding an imaginary floor', () => {
  const f = fixture();
  f.world.addMesh('ceiling', box(0, 2.3, 0, 8, 0.2, 8));
  f.step();
  f.step(1, { jump: true });
  let highest = 0;
  for (let i = 0; i < 120; i++) {
    f.step();
    highest = Math.max(highest, f.actor.telemetry.feet.y);
  }
  assert.ok(highest > 0.1 && highest <= 0.4 + 1e-5);
  assert.equal(f.actor.telemetry.grounded, true);
  const empty = fixture(false);
  empty.step(120);
  assert.ok(empty.actor.telemetry.feet.y < -15);
  assert.equal(empty.actor.telemetry.grounded, false);
});
void test('stacked decks support independent ground levels and crossing a real edge causes a fall', () => {
  const f = fixture();
  f.world.addMesh('upper', box(0, 2.9, 0, 4, 0.2, 4));
  f.step(30);
  assert.ok(f.actor.telemetry.feet.y < 0.003);
  f.actor.teleport({ x: 0, y: 3, z: 0 });
  f.step(30);
  assert.equal(f.actor.telemetry.groundColliderId, 'upper');
  f.step(90, { right: 1 });
  assert.ok(f.actor.telemetry.feet.x > 4);
  assert.ok(f.actor.telemetry.feet.y < 1);
  f.step(60);
  assert.equal(f.actor.telemetry.groundColliderId, 'floor');
});
void test('invisible transformed meshes collide; removals and disposal are explicit and broad phase narrows a large scene', () => {
  const f = fixture();
  const wall = box(0, 2, 2, 10, 4, 0.1);
  wall.visible = false;
  const handle = f.world.addMesh('hidden-wall', wall);
  f.step(80, { forward: 1 });
  assert.ok(f.actor.telemetry.feet.z < 1.7);
  handle.dispose();
  handle.dispose();
  f.step(20, { forward: 1 });
  assert.ok(f.actor.telemetry.feet.z > 2);
  const distant = new Node3D('large mesh');
  for (let i = 0; i < 300; i++) distant.add(box(i * 3 + 100, 2, 100, 1, 4, 1));
  f.world.addMesh('distant', distant);
  f.world.sweep({ x: 0, y: 0, z: 0 }, defaultCharacterProfile3D, {
    x: 0,
    y: -0.1,
    z: 0,
  });
  assert.ok(f.world.stats.testedTriangles < 10);
  assert.ok(f.world.stats.triangles > 3000);
  assert.throws(() => f.world.addMesh('floor', wall), /unique/);
  assert.throws(() => f.actor.teleport({ x: 0, y: -0.1, z: 0 }), /overlaps/);
  f.world.dispose();
  f.world.dispose();
  handle.dispose();
  assert.equal(f.world.stats.colliders, 0);
  assert.throws(() => f.step(), /disposed/);
  f.actor.dispose();
  f.actor.dispose();
  assert.throws(() => f.actor.telemetry, /disposed/);
});
void test('invalid geometry, capsule and command inputs fail before changing character state', () => {
  const f = fixture();
  const before = f.actor.telemetry;
  assert.throws(() => f.actor.step(1, idle), /Invalid/);
  assert.deepEqual(f.actor.telemetry, before);
  assert.throws(
    () => f.actor.step(1 / 60, { ...idle, forward: NaN }),
    /Invalid/,
  );
  assert.throws(() => f.actor.teleport({ x: NaN, y: 0, z: 0 }), /finite/);
  assert.throws(
    () =>
      new KinematicCharacter3D(
        f.world,
        { x: 0, y: 0, z: 0 },
        { ...defaultCharacterProfile3D, height: 0.1 },
      ),
    /Capsule/,
  );
  assert.throws(
    () =>
      new KinematicCharacter3D(
        f.world,
        { x: 0, y: 0, z: 0 },
        { ...defaultCharacterProfile3D, skin: -1 },
      ),
    /profile/,
  );
  assert.throws(
    () =>
      f.world.sweep(
        { x: 0, y: 0, z: 0 },
        defaultCharacterProfile3D,
        { x: 0, y: 0, z: 0 },
        -1,
      ),
    /skin/,
  );
  assert.throws(() => f.world.addMesh('empty', new Node3D()), /triangles/);
  const degenerate = new Node3D();
  degenerate.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
      ],
      [{ id: 'bad', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#fff' }],
  );
  assert.throws(() => f.world.addMesh('bad', degenerate), /Degenerate/);
});

void test('the actual demo course supports its stair route, upper deck, underpass and doorway', async () => {
  const { walkingCourse, walkingSpawns } =
    await import('../examples/walking/WalkingCourse.js');
  const course = walkingCourse();
  const world = new CollisionWorld3D();
  world.addMesh('demo', course.collision);
  for (const location of Object.values(walkingSpawns)) {
    const character = new KinematicCharacter3D(world, location.feet);
    for (let i = 0; i < 10; i++) {
      world.step(1 / 60);
      character.step(1 / 60, idle);
    }
    assert.equal(character.telemetry.grounded, true, location.label);
    assert.ok(
      Math.abs(character.telemetry.feet.y - location.feet.y) < 0.003,
      location.label,
    );
    character.dispose();
  }
  const actor = new KinematicCharacter3D(world, walkingSpawns.stairs!.feet);
  for (let i = 0; i < 190; i++) {
    world.step(1 / 60);
    actor.step(1 / 60, { ...idle, forward: 1 });
  }
  assert.ok(Math.abs(actor.telemetry.feet.y - 3) < 0.003);
  assert.ok(actor.telemetry.feet.z > 7);
  actor.teleport(walkingSpawns.door!.feet);
  for (let i = 0; i < 100; i++) {
    world.step(1 / 60);
    actor.step(1 / 60, { ...idle, forward: 1 });
  }
  assert.ok(actor.telemetry.feet.z > 12);
  actor.teleport({ x: 7, y: 0, z: 12 });
  for (let i = 0; i < 100; i++) {
    world.step(1 / 60);
    actor.step(1 / 60, { ...idle, forward: 1 });
  }
  assert.ok(actor.telemetry.feet.z < 13.5);
  actor.dispose();
  world.dispose();
});

void test('one fixed movement authority produces the same result with 30, 60 and 144 Hz presentations', async () => {
  const { FixedClock } = await import('../src/FixedClock.js');
  const outcomes = [];
  for (const rate of [30, 60, 144]) {
    const f = fixture(),
      clock = new FixedClock();
    for (let frame = 0; frame < rate * 2; frame++) {
      const count = clock.begin(1 / rate);
      for (let i = 0; i < count; i++) {
        const fixed = clock.next();
        f.world.step(fixed.dt);
        f.actor.step(fixed.dt, { ...idle, forward: 1 });
      }
      f.actor.sample(clock.stats.alpha);
    }
    outcomes.push(f.actor.telemetry);
  }
  assert.deepEqual(outcomes[0], outcomes[1]);
  assert.deepEqual(outcomes[1], outcomes[2]);
});

void test('collision snapshots include hidden parent transforms and change only on explicit removal/rebuild', () => {
  const world = new CollisionWorld3D(),
    parent = new Node3D('interior');
  parent.transform = {
    position: { x: 5, y: 0, z: 0 },
    rotation: { x: 0, y: Math.PI / 2, z: 0 },
    scale: { x: 2, y: 1, z: 1 },
  };
  parent.visible = false;
  parent.add(box(0, 1.5, 2, 4, 3, 0.1));
  const handle = world.addMesh('room', parent);
  const feet = { x: 0, y: 0.5, z: 0 },
    delta = { x: 10, y: 0, z: 0 };
  const hit = world.sweep(feet, defaultCharacterProfile3D, delta)!;
  assert.equal(hit.colliderId, 'room');
  assert.ok(hit.fraction > 0.66 && hit.fraction < 0.67);
  parent.transform = { ...parent.transform, position: { x: 100, y: 0, z: 0 } };
  assert.deepEqual(world.sweep(feet, defaultCharacterProfile3D, delta), hit);
  handle.dispose();
  world.addMesh('room', parent);
  assert.equal(world.sweep(feet, defaultCharacterProfile3D, delta), null);
  world.dispose();
});
