import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parseGlb, PerspectiveCamera, matrixPoint } from '../src/3d/index.js';
import { KinematicCharacter3D } from '../src/physics/3d/index.js';
import {
  installWalkingShip,
  shipToRocket,
} from '../examples/walking/ShipAsset.js';
import {
  shipVersions,
  resolveShipVersion,
} from '../examples/walking/ShipVersions.js';
const shipAssetHash = shipVersions.v32.sha256;
const bytes = await readFile(
  new URL(
    '../../examples/walking/assets/ship-v32/ship-walking.glb',
    import.meta.url,
  ),
);
const model = parseGlb(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
);
const idle = { forward: 0, right: 0, yaw: 0, sprint: false, jump: false };
const dt = 1 / 60;
void test('the pinned v32 ship has explicit policies, valid starts and collision independent of render visibility', () => {
  assert.equal(createHash('sha256').update(bytes).digest('hex'), shipAssetHash);
  const instance = model.instantiate();
  instance.root.visible = false;
  const ship = installWalkingShip(instance);
  assert.equal(ship.staticNodes, 355);
  assert.equal(ship.visualNodes, 202);
  assert.equal(ship.primitives, 357);
  assert.equal(ship.route.length, 14);
  for (const start of ship.spawns) {
    const actor = new KinematicCharacter3D(ship.world, start.feet);
    for (let i = 0; i < 60; i++) {
      ship.world.step(dt);
      actor.step(dt, idle);
    }
    assert.equal(actor.telemetry.grounded, true);
    assert.ok(Math.abs(actor.telemetry.feet.y - start.feet.y) < 0.01);
    actor.dispose();
  }
  const profile = { radius: 0.3, height: 1.8 };
  assert.equal(
    ship.world.sweep(shipToRocket({ x: 0, y: 0.002, z: 5.85 }), profile, {
      x: 1.25,
      y: 0,
      z: 0,
    }),
    null,
  );
  assert.ok(
    ship.world.sweep(shipToRocket({ x: 0, y: 0.002, z: 6.5 }), profile, {
      x: 1.2,
      y: 0,
      z: 0,
    }),
  );
  assert.match(
    ship.world.sweep(shipToRocket({ x: 1.25, y: 0.002, z: 5.85 }), profile, {
      x: 1.8,
      y: 0,
      z: 0,
    })!.colliderId,
    /Lower_cabin_04_Bunk_post/,
  );
  assert.match(
    ship.world.sweep(shipToRocket({ x: 0, y: 0.002, z: 6.5 }), profile, {
      x: 0,
      y: 0.6,
      z: 0,
    })!.colliderId,
    /Upper_corridor/,
  );
  assert.equal(
    ship.world.overlaps(shipToRocket({ x: 0, y: 0, z: 8 }), profile),
    false,
  );
  for (const point of ship.route)
    assert.equal(ship.world.overlaps(point.feet, profile), false, point.id);
  const pilot = ship.route.find((p) => p.id === 'pilot-well')!;
  assert.match(
    ship.world.sweep(pilot.feet, profile, { x: 0, y: 2, z: 0 })!.colliderId,
    /Canopy/,
  );
  ship.world.dispose();
});
function walkInspectionRoute(
  ship: ReturnType<typeof installWalkingShip>,
): void {
  const route = new Map(ship.route.map((p) => [p.id, p.feet]));
  const point = (id: string) => route.get(id)!;
  const bottom = point('stair-bottom'),
    turn = point('stair-turn'),
    top = point('stair-top');
  const path: {
    id: string;
    feet: Readonly<{ x: number; y: number; z: number }>;
  }[] = [
    { id: 'door approach', feet: { x: 0, y: 0, z: point('cabin-04-door').z } },
    { id: 'cabin', feet: point('cabin-04-inside') },
    { id: 'cabin return', feet: { x: 0, y: 0, z: point('cabin-04-door').z } },
    { id: 'aft', feet: { x: 0, y: 0, z: bottom.z } },
    { id: 'bottom', feet: bottom },
    { id: 'first flight', feet: { x: turn.x, y: turn.y, z: bottom.z } },
    { id: 'turn', feet: turn },
    { id: 'upper flight start', feet: { x: turn.x, y: turn.y, z: top.z } },
    { id: 'top', feet: top },
    { id: 'upper corridor exit', feet: { x: 0, y: top.y, z: top.z } },
    {
      id: 'situation approach',
      feet: { x: 0, y: top.y, z: point('situation-door').z },
    },
    { id: 'situation', feet: point('situation-inside') },
    {
      id: 'situation return',
      feet: { x: 0, y: top.y, z: point('situation-door').z },
    },
    {
      id: 'production approach',
      feet: { x: 0, y: top.y, z: point('production-door').z },
    },
    { id: 'production', feet: point('production-inside') },
    {
      id: 'production return',
      feet: { x: 0, y: top.y, z: point('production-door').z },
    },
    { id: 'upper corridor', feet: point('upper-corridor') },
    { id: 'pilot approach', feet: point('pilot-step-top') },
    { id: 'pilot well', feet: point('pilot-well') },
    { id: 'pilot ascent', feet: point('pilot-step-top') },
    { id: 'back to stairs', feet: { x: 0, y: top.y, z: top.z } },
    { id: 'reverse top', feet: top },
    { id: 'reverse upper flight', feet: { x: turn.x, y: turn.y, z: top.z } },
    { id: 'reverse turn', feet: turn },
    {
      id: 'reverse first flight start',
      feet: { x: turn.x, y: turn.y, z: bottom.z },
    },
    { id: 'reverse bottom', feet: bottom },
    { id: 'lower exit', feet: { x: 0, y: 0, z: bottom.z } },
    { id: 'lower corridor', feet: ship.spawns[0]!.feet },
  ];
  const actor = new KinematicCharacter3D(ship.world, ship.spawns[0]!.feet);
  for (const stop of path) {
    let reached = false;
    for (let ticks = 0; ticks < 480; ticks++) {
      const feet = actor.telemetry.feet,
        dx = stop.feet.x - feet.x,
        dz = stop.feet.z - feet.z,
        distance = Math.hypot(dx, dz);
      if (distance < 0.025) {
        reached = true;
        break;
      }
      ship.world.step(dt);
      actor.step(dt, {
        ...idle,
        yaw: Math.atan2(dx, dz),
        forward: Math.min(1, distance / (actor.profile.speed * dt)),
      });
    }
    for (let i = 0; i < 20; i++) {
      ship.world.step(dt);
      actor.step(dt, idle);
    }
    assert.ok(
      reached,
      `${stop.id}: blocked at ${JSON.stringify(actor.telemetry.feet)}`,
    );
    assert.equal(actor.telemetry.grounded, true, stop.id);
    assert.ok(
      Math.abs(actor.telemetry.feet.y - stop.feet.y) < 0.16,
      `${stop.id}: wrong height`,
    );
    assert.equal(
      ship.world.overlaps(actor.telemetry.feet, actor.profile),
      false,
      stop.id,
    );
  }
  actor.dispose();
  ship.world.dispose();
}
void test('the actual v32 ship route walks cabin, U stairs, upper rooms and pilot steps in both directions', () => {
  walkInspectionRoute(installWalkingShip(model.instantiate()));
});

void test('ship metadata rejects missing policies, unsupported schemas, bad poses and incomplete ownership', () => {
  for (const mutation of [
    (i: ReturnType<typeof model.instantiate>) => {
      i.nodes.find((n) => n.mesh)!.extras = {};
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.mesh)!;
      n.extras = { ...n.extras, collision: 'guess' };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.extras.walkingTest)!;
      n.extras = { walkingTest: { schema: 'unknown' } };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.extras.walkingTest)!;
      const m = n.extras.walkingTest as Record<string, unknown>;
      n.extras = {
        walkingTest: {
          ...m,
          spawns: [{ id: 'bad', feet: [0, NaN, 0], yaw: 0 }],
        },
      };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.extras.walkingTest)!;
      const m = n.extras.walkingTest as Record<string, unknown>;
      n.extras = {
        walkingTest: {
          ...m,
          spawns: [{ id: 'bad', feet: [0, 0, 6.5], yaw: Infinity }],
        },
      };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.extras.walkingTest)!;
      const m = n.extras.walkingTest as Record<string, unknown>;
      n.extras = {
        walkingTest: {
          ...m,
          spawns: [{ id: 'air', feet: [0, 50, 6.5], yaw: 0 }],
        },
      };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.extras.walkingTest)!;
      const m = n.extras.walkingTest as Record<string, unknown>;
      n.extras = {
        walkingTest: {
          ...m,
          route: [
            { id: 'same', feet: [0, 0, 0] },
            { id: 'same', feet: [0, 0, 0] },
          ],
        },
      };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      i.nodes.find((n) => n.mesh)!.parent!.remove(i.nodes.find((n) => n.mesh)!);
    },
  ]) {
    const instance = model.instantiate();
    mutation(instance);
    assert.throws(() => installWalkingShip(instance), /Walking asset/);
  }
});

void test('right-handed ship geometry, camera heading, collision and walking share one coordinate conversion', () => {
  const instance = model.instantiate();
  const floor = instance.nodes.find((n) => n.name === 'Lower_deck_floor')!;
  const local = floor.mesh!.geometry.vertices.find(
    (v) => Math.abs(matrixPoint(floor.worldMatrix(), v).z) > 1,
  )!;
  const authoredPoint = matrixPoint(floor.worldMatrix(), local);
  const ship = installWalkingShip(instance);
  const lower = ship.spawns[0]!;
  assert.equal(lower.feet.z, -6.5);
  assert.equal(lower.yaw, Math.PI);
  const camera = new PerspectiveCamera();
  camera.x = lower.feet.x;
  camera.y = lower.feet.y + 1.62;
  camera.z = lower.feet.z;
  camera.yaw = lower.yaw;
  // In a right-handed authoring view facing +Z, +X appears to the LEFT.
  const segment = camera.segment(
    shipToRocket({ x: 1, y: 1.62, z: 8 }),
    shipToRocket({ x: 1, y: 1.62, z: 9 }),
    800,
    600,
  )!;
  assert.ok(segment[0].x < 400);
  const rendered = matrixPoint(floor.worldMatrix(), local);
  // The return hierarchy owns the same reflection that collision snapshots use.
  assert.equal(rendered.x, authoredPoint.x);
  assert.equal(rendered.y, authoredPoint.y);
  assert.equal(rendered.z, -authoredPoint.z);
  const actor = new KinematicCharacter3D(ship.world, lower.feet);
  const before = actor.telemetry.feet;
  ship.world.step(dt);
  actor.step(dt, { ...idle, yaw: lower.yaw, right: 1 });
  assert.ok(
    actor.telemetry.feet.x < before.x,
    'D moves screen-right when facing converted aft',
  );
  assert.equal(actor.telemetry.grounded, true);
  actor.dispose();
  ship.world.dispose();
});

void test('the enlarged v34 delivery retains the capsule and deck heights and completes the full walking itinerary', async () => {
  const data = await readFile(
    new URL(
      '../../examples/walking/assets/ship-v34/ship-walking.glb',
      import.meta.url,
    ),
  );
  assert.equal(
    createHash('sha256').update(data).digest('hex'),
    shipVersions.v34.sha256,
  );
  const enlargedModel = parseGlb(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  );
  const ship = installWalkingShip(enlargedModel.instantiate());
  assert.equal(ship.staticNodes, 356);
  assert.equal(ship.visualNodes, 202);
  assert.equal(ship.route.length, 14);
  assert.ok(Math.abs(ship.spawns[0]!.feet.z + 7.95) < 1e-10);
  assert.equal(ship.spawns[1]!.feet.y, 2.35);
  const pilot = ship.route.find((p) => p.id === 'pilot-well')!;
  assert.deepEqual(pilot.feet, { x: 0, y: 1.812, z: -0.73 });
  for (const p of ship.route)
    assert.equal(
      ship.world.overlaps(p.feet, { radius: 0.3, height: 1.8 }),
      false,
      p.id,
    );
  const corridor = ship.spawns[0]!.feet;
  assert.ok(
    ship.world.sweep(
      { ...corridor, y: 0.002 },
      { radius: 0.3, height: 1.8 },
      { x: 2, y: 0, z: 0 },
    ),
    'corridor wall still blocks',
  );
  assert.ok(
    ship.world.sweep(
      { ...corridor, y: 0.002 },
      { radius: 0.3, height: 1.8 },
      { x: 0, y: 0.6, z: 0 },
    ),
    'upper slab still blocks',
  );
  walkInspectionRoute(ship);
});
void test('the demo defaults to the enlarged layout, preserves original comparison and rejects unknown versions', () => {
  assert.equal(resolveShipVersion(null), shipVersions.v34);
  assert.equal(resolveShipVersion('v32'), shipVersions.v32);
  assert.equal(resolveShipVersion('v34'), shipVersions.v34);
  assert.throws(() => resolveShipVersion('v33'), /Unknown ship layout/);
});
