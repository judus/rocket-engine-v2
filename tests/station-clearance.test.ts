import { portKit } from './helpers/portKit.js';
import { asteroidBodies } from './helpers/asteroidBodies.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh3D, MeshGeometry, Node3D } from '../src/3d/index.js';
import { clearStationField } from '../games/farwake/world/StationClearance.js';
import { asteroidCombatWorld } from '../games/farwake/world/AsteroidHits.js';
import { asteroidStation } from '../games/farwake/visuals/AsteroidStation.js';
import { originalAsteroidField } from '../games/farwake/visuals/OriginalAsteroidField.js';
import { stationEntrance } from './helpers/stationEntrance.js';
import { stationLocation } from '../games/farwake/stations/StationDocking.js';
const mesh = new Mesh3D(
  new MeshGeometry(
    [
      { x: -1, y: -1, z: -1 },
      { x: 1, y: -1, z: -1 },
      { x: 0, y: 1, z: -1 },
      { x: 0, y: 0, z: 1 },
    ],
    [
      { id: 'a', indices: [0, 1, 2], material: 0 },
      { id: 'b', indices: [0, 3, 1], material: 0 },
      { id: 'c', indices: [1, 3, 2], material: 0 },
      { id: 'd', indices: [2, 3, 0], material: 0 },
    ],
  ),
  [{ color: '#777777' }],
);
function rock(
  parent: Node3D,
  name: string,
  x: number,
  y: number,
  z: number,
  size = 10,
) {
  const n = new Node3D(name);
  n.mesh = mesh;
  n.transform = {
    position: { x, y, z },
    rotation: { x: 0, y: Math.PI / 4, z: 0 },
    scale: { x: size, y: size, z: size },
  };
  parent.add(n);
  return n;
}
void test('station placement excludes interior and edge-overlapping rocks and the departure corridor before combat registration', () => {
  const field = new Node3D(),
    station = new Node3D();
  rock(station, 'station body', 0, 0, 6000, 1000);
  const swallowed = rock(field, 'inside', 0, 0, 6000);
  const edge = rock(
    field,
    'centre outside but geometry overlaps',
    1100,
    0,
    6000,
    200,
  );
  const departure = rock(field, 'departure obstruction', 0, 0, 1700);
  const outside = rock(field, 'outside', -5000, 0, -5000);
  assert.equal(clearStationField(field, station), 3);
  assert.deepEqual(field.children, [outside]);
  for (const removed of [swallowed, edge, departure])
    assert.equal(removed.parent, null);
  assert.equal(clearStationField(field, station), 0);
  assert.deepEqual(
    asteroidCombatWorld(asteroidBodies(field), () => {})
      .targets()
      .map((t) => t.id),
    ['rock-1'],
  );
});
void test('seeded field retains outside rocks unchanged and leaves the actual hangar empty', () => {
  const station = asteroidStation(stationEntrance(), portKit);
  station.root.transform = {
    ...station.root.transform,
    position: {
      x: -station.lift.port.x,
      y: stationLocation.positionM.y - station.lift.port.y,
      z: stationLocation.positionM.z - station.lift.port.z,
    },
  };
  const field = originalAsteroidField(2126, 72, [[mesh]], true);
  const before = new Map(field.children.map((n) => [n, n.transform]));
  assert.ok(clearStationField(field, station.root) > 0);
  assert.ok(field.children.length > 0);
  for (const n of field.children) assert.equal(n.transform, before.get(n));
  // The centre of this extra rock is inside the modelled chamber, not just the port.
  const intruder = rock(
    field,
    'hangar intruder',
    station.root.transform.position.x,
    station.root.transform.position.y,
    station.bay.chamberStart + station.root.transform.position.z + 1000,
  );
  clearStationField(field, station.root);
  assert.equal(intruder.parent, null);
});
void test('invalid station geometry fails before changing the field', () => {
  const field = new Node3D();
  const n = rock(field, 'outside', 0, 0, 0);
  assert.throws(
    () => clearStationField(field, new Node3D()),
    /finite mesh bounds/,
  );
  assert.deepEqual(field.children, [n]);
});
