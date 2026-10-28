import test from 'node:test';
import assert from 'node:assert/strict';
import { Node3D, Mesh3D } from '../src/3d/index.js';
import {
  CollisionWorld3D,
  KinematicCharacter3D,
} from '../src/physics/3d/index.js';
import { cubeGeometry, cubeMaterials } from '../examples/3d/CubeGeometry.js';
import { SeatTransition } from '../games/farwake/interior/SeatTransition.js';
import type { SeatAnchors } from '../games/farwake/interior/SeatTransition.js';
const anchors: SeatAnchors = {
  id: 'pilot',
  label: 'Pilot seat',
  approach: { feet: { x: 0, y: 0.002, z: 0 }, yaw: 0 },
  exit: { feet: { x: 0, y: 0.002, z: 0 }, yaw: Math.PI },
  seated: { eye: { x: 0, y: 1.2, z: 1 }, yaw: 0, pitch: 0 },
  eyePath: [
    { x: 0, y: 1.622, z: 0 },
    { x: 0, y: 1.7, z: 0.5 },
    { x: 0, y: 1.2, z: 1 },
  ],
  activationRadius: 1,
  interactionFocus: { x: 0, y: 1.3, z: 0.5 },
};
const idle = { forward: 0, right: 0, yaw: 0, sprint: false, jump: false };
function box(x: number, y: number, z: number, w: number, h: number, d: number) {
  const n = new Node3D();
  n.mesh = new Mesh3D(cubeGeometry, cubeMaterials);
  n.transform = {
    ...n.transform,
    position: { x, y, z },
    scale: { x: w / 2, y: h / 2, z: d / 2 },
  };
  return n;
}
function fixture() {
  const world = new CollisionWorld3D();
  world.addMesh('floor', box(0, -0.1, 0, 10, 0.2, 10));
  const actor = new KinematicCharacter3D(world, anchors.approach.feet);
  world.step(1 / 60);
  actor.step(1 / 60, idle);
  return {
    world,
    actor,
    seat: new SeatTransition(anchors, world, actor, world),
  };
}
const start = { eye: anchors.eyePath[0]!, yaw: Math.PI * 1.99, pitch: 0.1 };
void test('seat transitions retain the capsule, ignore repeat requests, follow checked camera paths and return to a supported exit', () => {
  const { world, actor, seat } = fixture();
  assert.equal(seat.available, true);
  const feet = actor.telemetry.feet;
  assert.equal(seat.request(start), true);
  assert.equal(seat.mode, 'sitting');
  assert.deepEqual(seat.pose, start);
  assert.equal(seat.request(start), false);
  seat.advance(0.6);
  assert.equal(seat.walking, false);
  assert.ok(seat.pose.yaw > 6);
  const pausedPose = seat.pose;
  seat.advance(0);
  assert.deepEqual(seat.pose, pausedPose);
  seat.advance(0.6);
  assert.equal(seat.mode, 'seated');
  assert.deepEqual(seat.pose.eye, anchors.seated.eye);
  assert.deepEqual(actor.telemetry.feet, feet);
  assert.equal(seat.request({ ...anchors.seated, yaw: 1, pitch: 0.3 }), true);
  seat.advance(1.2);
  assert.equal(seat.walking, true);
  assert.deepEqual(actor.telemetry.feet, anchors.exit.feet);
  world.step(1 / 60);
  actor.step(1 / 60, idle);
  assert.equal(actor.telemetry.grounded, true);
  seat.reset();
  assert.equal(seat.mode, 'walking');
  assert.throws(() => seat.advance(NaN), /interval/);
  actor.dispose();
  world.dispose();
});
void test('seat rejects distant/airborne entry and a newly blocked camera path or standing exit', () => {
  const { world, actor, seat } = fixture();
  actor.teleport({ x: 3, y: 0.1, z: 0 });
  assert.equal(seat.request(start), false);
  assert.match(seat.reason, /closer/);
  actor.teleport(anchors.approach.feet);
  world.step(1 / 60);
  actor.step(1 / 60, idle);
  const wall = world.addMesh('path-wall', box(0, 1.6, 0.5, 1, 0.5, 0.05));
  assert.equal(seat.request(start), false);
  assert.match(seat.reason, /path/);
  wall.dispose();
  assert.equal(seat.request(start), true);
  seat.advance(1.2);
  const blocker = world.addMesh('exit-blocker', box(0.2, 0.5, 0, 0.1, 1, 0.1));
  assert.equal(seat.request(anchors.seated), false);
  assert.equal(seat.mode, 'seated');
  assert.match(seat.reason, /exit is blocked/);
  blocker.dispose();
  assert.equal(seat.request(anchors.seated), true);
  world.addMesh('exit-blocker', box(0.2, 0.5, 0, 0.1, 1, 0.1));
  seat.advance(1.2);
  assert.equal(seat.mode, 'sitting');
  assert.match(seat.reason, /became blocked/);
  seat.advance(1.2);
  assert.equal(seat.mode, 'seated');
  actor.dispose();
  world.dispose();
});
void test('invalid seat anchors fail before interaction, including missing floor or camera clearance', () => {
  const { world, actor } = fixture();
  assert.throws(
    () =>
      new SeatTransition(
        { ...anchors, activationRadius: NaN },
        world,
        actor,
        world,
      ),
    /anchors/,
  );
  assert.throws(
    () =>
      new SeatTransition(
        { ...anchors, eyePath: [anchors.seated.eye, anchors.seated.eye] },
        world,
        actor,
        world,
      ),
    /endpoints/,
  );
  assert.throws(
    () =>
      new SeatTransition(
        { ...anchors, exit: { feet: { x: 0, y: 3, z: 0 }, yaw: 0 } },
        world,
        actor,
        world,
      ),
    /exit/,
  );
  world.addMesh('path-wall', box(0, 1.6, 0.5, 1, 0.5, 0.05));
  assert.throws(() => new SeatTransition(anchors, world, actor, world), /path/);
  actor.dispose();
  world.dispose();
});

for (const version of ['v43', 'v45', 'v46', 'v47', 'v48', 'v49'] as const)
  void test(`${version} seat anchors clear the actual chair, console and full standing capsule`, async () => {
    const { readFile } = await import('node:fs/promises');
    const { createHash } = await import('node:crypto');
    const { parseGlb, TextureImage } = await import('../src/3d/index.js');
    const { installWalkingShip } =
      await import('../games/farwake/interior/ShipAsset.js');
    const { readSeatAnchors, seatCameraGeometry } =
      await import('../games/farwake/interior/SeatAnchors.js');
    const { shipVersions } =
      await import('../examples/walking/ShipVersions.js');
    const source = await readFile(
      new URL(
        `../../examples/walking/assets/ship-${version}/pilot-seat.json`,
        import.meta.url,
      ),
      'utf8',
    );
    if (version === 'v43')
      assert.equal(
        createHash('sha256').update(source).digest('hex'),
        'c31de114ac783ba668226cdcb442b676f903be4334545cfd4c663338145424e7',
      );
    else {
      const previous = JSON.parse(
        await readFile(
          new URL(
            '../../examples/walking/assets/ship-v43/pilot-seat.json',
            import.meta.url,
          ),
          'utf8',
        ),
      ) as Record<string, unknown>;
      const migrated = JSON.parse(source) as Record<string, unknown>;
      delete previous.source;
      delete migrated.source;
      assert.deepEqual(
        migrated,
        previous,
        'Only source pins change; authored anchor poses and camera path stay exact',
      );
    }
    const data = JSON.parse(source) as Record<string, unknown>;
    const anchors = readSeatAnchors(data, shipVersions[version].sha256);
    assert.deepEqual(anchors.approach.feet, { x: 0, y: 1.812, z: -0.73 });
    assert.deepEqual(anchors.seated.eye, { x: 0, y: 3.01, z: -0.05 });
    assert.equal(
      anchors.seated.yaw,
      0,
      'ship -Z becomes Rocket +Z, with zero camera yaw',
    );
    assert.ok(Object.isFrozen(anchors.eyePath));
    for (const change of [
      { schema: 'future' },
      { basis: {} },
      { units: 'feet' },
      { source: {} },
      { standing: {} },
      { cameraTransition: {} },
      { seatId: '' },
      { anchors: {} },
      { interaction: { maxEyeToFocusDistanceM: NaN } },
    ])
      assert.throws(
        () =>
          readSeatAnchors({ ...data, ...change }, shipVersions[version].sha256),
        /Seat anchors/,
      );
    const b = await readFile(
      new URL(
        `../../examples/walking/assets/ship-${version}/ship-walking.glb`,
        import.meta.url,
      ),
    );
    const instance = parseGlb(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      {
        resolveImage: (_i, colorSpace) =>
          new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
            colorSpace,
          }),
      },
    ).instantiate();
    const ship = installWalkingShip(instance),
      camera = seatCameraGeometry(instance),
      actor = new KinematicCharacter3D(ship.world, anchors.approach.feet);
    assert.equal(
      camera.stats.colliders,
      { v43: 611, v45: 576, v46: 594, v47: 603, v48: 602, v49: 612 }[version],
    );
    assert.equal(camera.stats.tick, 0);
    ship.world.step(1 / 60);
    actor.step(1 / 60, idle);
    assert.equal(actor.telemetry.grounded, true);
    const seat = new SeatTransition(anchors, ship.world, actor, camera);
    assert.equal(seat.available, true);
    assert.equal(
      seat.request({
        eye: anchors.eyePath[0]!,
        yaw: anchors.approach.yaw,
        pitch: 0,
      }),
      true,
    );
    for (let i = 0; i < 72; i++) {
      ship.world.step(1 / 60);
      actor.step(1 / 60, idle);
      seat.advance(1 / 60);
    }
    assert.equal(seat.mode, 'seated');
    assert.deepEqual(seat.pose.eye, anchors.seated.eye);
    assert.equal(seat.request({ ...anchors.seated, yaw: 1, pitch: 0.2 }), true);
    seat.advance(1.2);
    assert.equal(seat.walking, true);
    ship.world.step(1 / 60);
    actor.step(1 / 60, idle);
    assert.equal(actor.telemetry.grounded, true);
    assert.ok(Math.abs(actor.telemetry.feet.y - 1.812) < 0.001);
    assert.equal(camera.stats.tick, 0, 'camera geometry is never simulated');
    // A visual-only blocker belongs to camera checks, without changing walking collision.
    camera.addMesh(
      'camera-only obstruction',
      box(0, 3.48, -0.46, 0.5, 0.2, 0.05),
    );
    assert.equal(
      seat.request({
        eye: anchors.eyePath[0]!,
        yaw: anchors.approach.yaw,
        pitch: 0,
      }),
      false,
    );
    assert.match(seat.reason, /path/);
    actor.dispose();
    ship.world.dispose();
    camera.dispose();
  });

void test('flight handoff stands from the authored seated pose and can repeat on the same actor', () => {
  const { world, actor, seat } = fixture();
  for (let cycle = 0; cycle < 3; cycle++) {
    seat.leaveHelm();
    assert.equal(seat.mode, 'standing');
    assert.deepEqual(seat.pose, anchors.seated);
    assert.throws(() => seat.leaveHelm(), /transition/);
    const paused = seat.pose;
    seat.advance(0);
    assert.deepEqual(seat.pose, paused);
    seat.advance(1.2);
    world.step(1 / 60);
    actor.step(1 / 60, idle);
    assert.equal(seat.walking, true);
    assert.equal(actor.telemetry.grounded, true);
    assert.ok(
      seat.request({
        eye: anchors.eyePath[0]!,
        yaw: anchors.exit.yaw,
        pitch: 0,
      }),
    );
    seat.advance(1.2);
    assert.equal(seat.mode, 'seated');
  }
  actor.dispose();
  world.dispose();
});
