import { prepareLights } from '../src/3d/Lighting3D.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  glbExtensions,
  glbLights,
  glbWorldLights,
} from '../src/3d/GlbLights.js';
import { meshTangents } from '../src/3d/MeshTangents.js';
import {
  Node3D,
  MeshGeometry,
  TextureImage,
  shadeFaces,
} from '../src/3d/index.js';
import { lightUniforms } from '../src/webgl/LightUniforms.js';
import { meshColorVertices } from '../src/webgl/MeshRenderer3D.js';
import { Mesh3D } from '../src/3d/index.js';
void test('punctual definitions validate standard spot, point and directional lights, extras never grant behavior', () => {
  assert.deepEqual(glbExtensions(undefined, []), {});
  assert.throws(() => glbExtensions(null, []), /extensions/);
  assert.throws(() => glbExtensions({ unknown: {} }, []), /unsupported/);
  assert.deepEqual(glbLights(undefined), []);
  assert.throws(() => glbLights({}), /punctual/);
  assert.throws(() => glbLights({ lights: [null] }), /punctual/);
  assert.throws(
    () => glbLights({ lights: [{ type: 'spot', spot: null }] }),
    /spot/,
  );
  for (const invalid of [
    { type: 'unknown' },
    { type: 'point', range: -1 },
    { type: 'point', intensity: -1 },
    { type: 'spot', spot: { innerConeAngle: 1, outerConeAngle: 0.5 } },
    { type: 'point', color: [1, 1] },
  ])
    assert.throws(() => glbLights({ lights: [invalid] }), /punctual/);
  const node = new Node3D('fixture');
  node.transform = { ...node.transform, position: { x: 4, y: 5, z: 6 } };
  const definitions = glbLights({
    lights: [
      {
        type: 'spot',
        range: 20,
        spot: { innerConeAngle: 0.1, outerConeAngle: 0.5 },
      },
      { type: 'point' },
      { type: 'directional' },
    ],
  });
  const lights = glbWorldLights(definitions.map((l) => ({ ...l, node })));
  assert.equal(lights[0]!.kind, 'spot');
  const spot = lights[0]!;
  if (spot.kind === 'spot') {
    assert.deepEqual(spot.position, { x: 4, y: 5, z: 6 });
    assert.deepEqual(spot.direction, { x: 0, y: 0, z: -1 });
  }
  assert.equal(lights[1]!.kind, 'point');
  assert.equal(lights[2]!.kind, 'directional');
  assert.throws(
    () =>
      lightUniforms([
        {
          kind: 'point',
          color: [1, 1, 1],
          position: { x: 0, y: 0, z: 0 },
          intensity: 1,
          range: 1e40,
        },
      ]),
    /range/,
  );
  const packed = lightUniforms(lights);
  assert.equal(packed.vectors[3], 3);
  assert.equal(packed.limits[1], 20);
  node.transform = { ...node.transform, scale: { x: 0, y: 0, z: 0 } };
  assert.throws(
    () => glbWorldLights(definitions.map((l) => ({ ...l, node }))),
    /degenerate/,
  );
});
void test('spot cone and finite range affect actual lighting; invalid cones and ranges fail before shading', () => {
  const face = {
    id: 'sample',
    vertices: [
      { x: -1, y: -1, z: 0 },
      { x: 1, y: -1, z: 0 },
      { x: 0, y: 2, z: 0 },
    ],
    color: '#ffffff',
  };
  const light = {
    kind: 'spot' as const,
    color: [1, 1, 1] as const,
    position: { x: 0, y: 0, z: 2 },
    direction: { x: 0, y: 0, z: -2 },
    innerConeAngle: 0.1,
    outerConeAngle: 0.5,
    intensity: 4,
    range: 10,
  };
  assert.notEqual(shadeFaces([face], [light])[0]!.color, '#000000');
  assert.equal(
    shadeFaces([face], [{ ...light, direction: { x: 1, y: 0, z: 0 } }])[0]!
      .color,
    '#000000',
  );
  assert.equal(
    shadeFaces([face], [{ ...light, range: 1 }])[0]!.color,
    '#000000',
  );
  for (const invalid of [
    { ...light, range: 0 },
    { ...light, outerConeAngle: 0 },
    { ...light, direction: { x: 0, y: 0, z: 0 } },
  ])
    assert.throws(() => prepareLights([invalid]), /range|cone/);
});
void test('generated tangent frames cover ordinary, mirrored and degenerate UV triangles; invalid inputs reject', () => {
  const vertices = [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
    ],
    faces = [{ id: 't', indices: [0, 1, 2], material: 0 }],
    normals = vertices.map(() => ({ x: 0, y: 0, z: 1 }));
  for (const uv of [
    [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
    [
      [0, 0],
      [-1, 0],
      [0, 1],
    ],
    [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
  ]) {
    const g = new MeshGeometry(vertices, faces, [], {
      normals,
      texCoords: uv.map((v) => [v[0]!, v[1]!] as const),
    });
    for (const t of meshTangents(g)) {
      assert.ok(Math.abs(Math.hypot(t[0], t[1], t[2]) - 1) < 1e-9);
      assert.ok(Math.abs(t[2]) < 1e-9);
    }
  }
  assert.throws(
    () => meshTangents(new MeshGeometry(vertices, faces)),
    /normals/,
  );
  assert.throws(
    () =>
      meshTangents(
        new MeshGeometry(vertices, faces, [], {
          normals: vertices.map(() => ({ x: 0, y: 0, z: 0 })),
          texCoords: [
            [0, 0],
            [1, 0],
            [0, 1],
          ],
        }),
      ),
    /nonzero/,
  );
});
void test('straight alpha is explicit and HDR emission reaches the vertex pipeline unchanged', () => {
  const pixels = new Uint8Array([180, 120, 40, 80]);
  assert.throws(() => new TextureImage(1, 1, pixels), /opaque/);
  const image = new TextureImage(1, 1, pixels, { alpha: 'straight' });
  assert.equal(image.copyPixels()[3], 80);
  const g = new MeshGeometry(
    [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
    ],
    [{ id: 't', indices: [0, 1, 2], material: 0 }],
  );
  const vertices = meshColorVertices(
    new Mesh3D(g, [{ color: '#ffffff', emissiveFactor: [4, 2, 1] }]),
    true,
  );
  assert.deepEqual(vertices[0]!.emission, [4, 2, 1]);
});
