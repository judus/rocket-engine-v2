import test from 'node:test';
import assert from 'node:assert/strict';
import {
  asteroidStation,
  stationTrial,
} from '../games/farwake/visuals/AsteroidStation.js';

void test('station exterior has kilometre scale and a shallow small port with no interior', () => {
  const station = asteroidStation();
  const g = station.rock.mesh!.geometry;
  const xs = g.vertices.map((v) => v.x);
  const width = Math.max(...xs) - Math.min(...xs);
  assert.ok(width > 16000 && width < 32000);
  assert.ok(stationTrial.entranceWidthM / width < 0.025);
  assert.equal(station.triangleCount, 32768);
  const door = station.root.children.find((n) =>
    n.name.startsWith('Black entrance'),
  )!;
  assert.equal(door.transform.scale.x * 2, stationTrial.entranceWidthM);
  assert.equal(door.transform.scale.y * 2, stationTrial.entranceHeightM);
  assert.equal(door.transform.scale.z * 2, 10, 'facade, not a tunnel');
  assert.equal(station.reference.transform.scale.x * 2, 18);
  assert.ok(station.port.z < 0);
});
void test('station geometry is deterministic and normal-mapped without UV wrap discontinuities', () => {
  const a = asteroidStation(147),
    b = asteroidStation(147);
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
    assert.throws(() => asteroidStation(seed), /seed/);
});
