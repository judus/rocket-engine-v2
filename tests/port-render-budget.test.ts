import test from 'node:test';
import assert from 'node:assert/strict';
import { PortRenderBudget } from '../games/farwake/visuals/PortRenderBudget.js';
import { modularPort } from '../games/farwake/visuals/PortKit.js';
import { portKit } from './helpers/portKit.js';

void test('a hundred catalog ports allocate at most one view, release before switching and leave gameplay state alone', () => {
  const budget = new PortRenderBudget();
  let live = 0,
    created = 0,
    disposed = 0;
  const distances: number[] = [];
  const gameplay = Array.from({ length: 100 }, (_, i) => ({
    id: String(i),
    storedOre: i * 3,
  }));
  for (let i = 0; i < 100; i++)
    budget.register({
      id: String(i),
      positionM: { x: i * 200000, y: 0, z: 0 },
      create: () => {
        live++;
        created++;
        assert.equal(live, 1);
        return {
          updateView(d) {
            distances.push(d);
          },
          dispose() {
            live--;
            disposed++;
          },
        };
      },
    });
  assert.equal(created, 0);
  budget.update({ x: 0, y: 0, z: 0 });
  assert.equal(budget.activeId, '0');
  budget.update({ x: 100, y: 0, z: 0 });
  assert.equal(created, 1);
  budget.update({ x: 200000, y: 0, z: 0 });
  assert.equal(budget.activeId, '1');
  assert.equal(disposed, 1);
  budget.update({ x: 300000, y: 0, z: 0 });
  assert.equal(budget.activeId, null);
  assert.equal(live, 0);
  assert.deepEqual(distances, [0, 100, 0]);
  assert.equal(gameplay[1]!.storedOre, 3);
  budget.dispose();
  budget.dispose();
  assert.equal(disposed, 2);
  assert.throws(() => budget.update({ x: 0, y: 0, z: 0 }), /disposed/);
  assert.throws(
    () =>
      budget.register({
        id: 'new',
        positionM: { x: 0, y: 0, z: 0 },
        create: () => {
          throw Error('never');
        },
      }),
    /disposed/,
  );
});
void test('selection and range hysteresis prevent boundary thrashing; invalid metadata and creation failures are explicit', () => {
  const budget = new PortRenderBudget();
  const created: string[] = [];
  const register = (id: string, x: number) =>
    budget.register({
      id,
      positionM: { x, y: 0, z: 0 },
      create: () => {
        created.push(id);
        return { updateView() {}, dispose() {} };
      },
    });
  register('a', 0);
  register('b', 1000);
  budget.update({ x: 450, y: 0, z: 0 });
  budget.update({ x: 550, y: 0, z: 0 });
  assert.equal(budget.activeId, 'a');
  budget.update({ x: 610, y: 0, z: 0 });
  assert.equal(budget.activeId, 'b');
  budget.update({ x: 500, y: 0, z: 0 });
  assert.equal(budget.activeId, 'b');
  budget.update({ x: 66000, y: 0, z: 0 });
  assert.equal(budget.activeId, 'b');
  budget.update({ x: 68000, y: 0, z: 0 });
  assert.equal(budget.activeId, null);
  assert.deepEqual(created, ['a', 'b']);
  assert.throws(() => register('a', 0), /unique/);
  assert.throws(() => register('bad', NaN), /finite/);
  assert.throws(() => budget.update({ x: Infinity, y: 0, z: 0 }), /finite/);
  register('will-fail', 200000);
  budget.dispose();
  const failure = new PortRenderBudget();
  failure.register({
    id: 'failed',
    positionM: { x: 0, y: 0, z: 0 },
    create() {
      throw Error('asset failure');
    },
  });
  assert.throws(() => failure.update({ x: 0, y: 0, z: 0 }), /asset failure/);
  assert.equal(failure.activeId, null);
  failure.dispose();
});
void test('port distance levels use one representation, avoid thin layers at distance and preserve lift state', () => {
  const port = modularPort(portKit, 100);
  port.setProgress(0.5);
  const assertLevel = (distance: number, expected: string) => {
    port.setViewDistance(distance);
    assert.equal(port.level, expected);
    assert.equal(port.root.children.filter((n) => n.visible).length, 1);
  };
  assertLevel(20000, 'distant');
  assertLevel(11000, 'distant');
  assertLevel(9900, 'overview');
  assertLevel(11000, 'overview');
  assertLevel(12000, 'distant');
  assertLevel(2900, 'close');
  assertLevel(3500, 'close');
  assertLevel(4000, 'overview');
  assertLevel(3200, 'overview');
  assertLevel(2900, 'close');
  assert.equal(port.platform.matrix![13], -50);
  assert.throws(() => port.setViewDistance(NaN), /Port view distance/);
  for (const distance of [6000, 20000]) {
    port.setViewDistance(distance);
    let calls = 0,
      triangles = 0;
    port.root.traverse((n) => {
      if (n.mesh) {
        calls++;
        triangles += n.mesh.geometry.faces.reduce(
          (v, f) => v + f.indices.length - 2,
          0,
        );
        assert.equal(n.castsShadow, false);
        assert.ok(
          n.mesh.materials.every((m) => !m.textureAlpha && !m.baseColorTexture),
        );
      }
    });
    assert.equal(calls, 1);
    assert.ok(triangles < 600, String(triangles));
  }
});

void test('the real station surface port and tunnel entrance share one budget after world placement', async () => {
  const { asteroidStation } =
    await import('../games/farwake/visuals/AsteroidStation.js');
  const { stationEntrance } = await import('./helpers/stationEntrance.js');
  const { registerStationPortViews } =
    await import('../games/farwake/visuals/StationPortViews.js');
  const { matrixPoint } = await import('../src/3d/index.js');
  const station = asteroidStation(stationEntrance(), portKit);
  station.root.transform = {
    ...station.root.transform,
    position: { x: 100000, y: 0, z: 0 },
  };
  station.reference.visible = false;
  const matrix = station.root.worldMatrix();
  const surface = matrixPoint(matrix, station.lift.port),
    entrance = matrixPoint(matrix, station.bay.port);
  const budget = new PortRenderBudget();
  registerStationPortViews(budget, station, 'haven');
  assert.equal(station.lift.root.visible, false);
  assert.equal(station.bay.root.visible, false);
  budget.update({ ...surface, y: surface.y + 500 });
  assert.equal(budget.activeId, 'haven');
  assert.equal(station.lift.root.visible, true);
  assert.equal(station.bay.root.visible, false);
  budget.update({ ...entrance, z: entrance.z - 300 });
  assert.equal(budget.activeId, 'haven/entrance');
  assert.equal(station.lift.root.visible, false);
  assert.equal(station.bay.root.visible, true);
  assert.equal(
    station.reference.visible,
    false,
    'view selection must not restore a hidden reference ship',
  );
  budget.dispose();
  assert.equal(station.lift.root.visible, false);
  assert.equal(station.bay.root.visible, false);
});
