import { portKit } from './helpers/portKit.js';
import { stationEntrance, entranceModel } from './helpers/stationEntrance.js';
import { PerspectiveCamera, pickMesh3D, Node3D } from '../src/3d/index.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  asteroidStation,
  stationTrial,
} from '../games/farwake/visuals/AsteroidStation.js';

void test('station has kilometre scale, an imported open facade and a larger interior chamber', () => {
  const station = asteroidStation(stationEntrance(), portKit);
  const g = station.rock.mesh!.geometry;
  const xs = g.vertices.map((v) => v.x);
  const width = Math.max(...xs) - Math.min(...xs);
  assert.ok(width > 16000 && width < 32000);
  assert.ok(stationTrial.entranceWidthM / width < 0.025);
  assert.ok(station.triangleCount > 32000 && station.triangleCount < 34000);
  assert.equal(entranceModel.triangles, 800);
  assert.ok(
    station.bay.root.children.some(
      (n) => n.name === 'Cylindrical chamber wall',
    ),
  );
  assert.equal(station.reference.transform.scale.x * 2, 18);
  assert.ok(station.port.z < 0);
});
void test('station geometry is deterministic and normal-mapped without UV wrap discontinuities', () => {
  const a = asteroidStation(stationEntrance(), portKit, 147),
    b = asteroidStation(stationEntrance(), portKit, 147);
  const ga = a.rock.mesh!.geometry,
    gb = b.rock.mesh!.geometry;
  assert.deepEqual(ga.vertices, gb.vertices);
  assert.equal(ga.tangents.length, ga.vertices.length);
  for (const face of ga.faces) {
    const us = face.indices.map((i) => ga.texCoords[i]![0]);
    assert.ok(Math.max(...us) - Math.min(...us) <= 4.000001);
  }
  const material = a.rock.mesh!.materials[0]!;
  assert.equal(material.baseColorTexture!.image.colorSpace, 'srgb');
  assert.equal(material.normalTexture!.image.colorSpace, 'linear');
  for (const i of [0, 100, 1000])
    assert.ok(
      Math.abs(
        Math.hypot(ga.normals[i]!.x, ga.normals[i]!.y, ga.normals[i]!.z) - 1,
      ) < 1e-8,
    );
});
void test('station seed boundary rejects invalid content before construction', () => {
  for (const seed of [-1, 1.5, NaN, Infinity, 4294967296])
    assert.throws(() => asteroidStation(new Node3D(), portKit, seed), /seed/);
});

void test('real portal and rock cut-out reveal the chamber while frame and rock still occlude nearby rays', () => {
  const station = asteroidStation(stationEntrance(), portKit);
  const camera = new PerspectiveCamera();
  camera.near = 1;
  camera.far = 30000;
  camera.z = station.port.z - 500;
  const hit = (x: number, y: number) => {
    camera.x = x;
    camera.y = y;
    return pickMesh3D(station.root, camera, 800, 600, 400, 300);
  };
  assert.equal(hit(0, 0)?.node.name, 'Chamber far wall');
  assert.equal(hit(100, 25)?.node.name, 'Chamber far wall');
  assert.equal(hit(210, 0)?.node.name, 'PortHousing');
  assert.equal(hit(400, 0)?.node, station.rock);
});

void test('second station has an open vertical shaft and a reversible ship lift', () => {
  const station = asteroidStation(stationEntrance(), portKit);
  const lift = station.lift;
  assert.ok(
    Math.hypot(
      lift.port.x - station.port.x,
      lift.port.y - station.port.y,
      lift.port.z - station.port.z,
    ) > 3000,
  );
  const camera = new PerspectiveCamera();
  camera.near = 1;
  camera.far = 30000;
  camera.x = lift.port.x;
  camera.y = lift.port.y + 500;
  camera.z = lift.port.z;
  camera.pitch = -Math.PI / 2;
  const hit = () => pickMesh3D(station.root, camera, 800, 600, 400, 300);
  assert.ok(hit() && hit()?.node !== station.rock);
  lift.setLowered(true);
  lift.update(4);
  assert.equal(lift.progress, 0.5);
  assert.equal(lift.platform.matrix![13], -50);
  assert.ok(hit() && hit()?.node !== station.rock);
  assert.throws(() => lift.update(NaN), /Lift delta/);
  assert.equal(lift.progress, 0.5);
  lift.update(4);
  assert.equal(lift.platform.matrix![13], -100);
  assert.ok(hit() && hit()?.node !== station.rock);
  lift.setLowered(false);
  lift.update(8);
  assert.equal(lift.progress, 0);
  assert.ok(lift.platform.matrix![13] === 0);
  assert.ok(hit() && hit()?.node !== station.rock);
});
