import { asteroidBodies } from './helpers/asteroidBodies.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node3D, Mesh3D, MeshGeometry } from '../src/3d/index.js';
import { FlightWorld } from '../games/farwake/world/FlightWorld.js';
import type { NavigationContact } from '../games/farwake/ship/ShipNavigation.js';

void test('world destruction updates contacts independently of cockpit creation, rendering or visibility', () => {
  const field = new Node3D('field');
  for (const x of [0, 20]) {
    const node = new Node3D();
    node.mesh = new Mesh3D(
      new MeshGeometry(
        [
          { x, y: 0, z: 10 },
          { x: x + 5, y: 0, z: 10 },
          { x, y: 5, z: 10 },
        ],
        [{ id: 'face', indices: [0, 1, 2], material: 0 }],
      ),
      [{ color: '#ffffff' }],
    );
    field.add(node);
  }
  const station = {
    id: 'station',
    label: 'Station',
    positionM: { x: 0, y: 0, z: 100 },
    arrivalRadiusM: 10,
  };
  const notifications: (readonly NavigationContact[])[] = [];
  const world = new FlightWorld(
    field,
    null,
    asteroidBodies(field),
    [station],
    ['rock-1', 'rock-2'],
    (contacts) => notifications.push(contacts),
  );
  assert.deepEqual(
    world.contacts.map((c) => c.id),
    ['station', 'rock-1', 'rock-2'],
  );
  const before = world.contacts;
  world.combat.damage('rock-1', 1e20);
  assert.equal(world.combat.isAlive('rock-1'), false);
  assert.deepEqual(
    world.contacts.map((c) => c.id),
    ['station', 'rock-2'],
  );
  assert.equal(notifications.length, 2);
  assert.equal(before.length, 3);
  assert.equal(field.children[0]!.visible, true);
  field.children[1]!.visible = false;
  assert.equal(world.combat.isAlive('rock-2'), true);
});
