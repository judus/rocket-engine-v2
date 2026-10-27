import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Mesh3D,
  MeshGeometry,
  staticMeshBatches,
  identityMatrix,
  matrixPoint,
  TextureImage,
  PerspectiveCamera,
  multiplyMatrices,
  transformMatrix,
} from '../src/3d/index.js';
import { meshIntersectsClip } from '../src/3d/MeshClipBounds.js';
import { meshColorVertices } from '../src/webgl/MeshRenderer3D.js';
const geometry = new MeshGeometry(
  [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
  ],
  [{ id: 'face', indices: [0, 1, 2], material: 0 }],
  [],
  {
    normals: [
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: 1 },
    ],
    tangents: [
      [1, 0, 0, 1],
      [1, 0, 0, 1],
      [1, 0, 0, 1],
    ],
    texCoords: [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
  },
);
const matrix = (x = 0, scale = 1) =>
  transformMatrix({
    position: { x, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: scale, y: 2, z: 3 },
  });
void test('static batching preserves placement, UVs and per-vertex surface response in one compatible draw', () => {
  const a = new Mesh3D(geometry, [
    {
      color: '#ff0000',
      baseColorFactor: [1, 0, 0, 1],
      emissiveFactor: [2, 0, 0],
      metallicFactor: 0.2,
    },
  ]);
  const b = new Mesh3D(geometry, [{ color: '#0000ff', roughnessFactor: 0.8 }]);
  const [batch, ...rest] = staticMeshBatches([
    { mesh: a, matrix: matrix(10) },
    { mesh: b, matrix: matrix(-10) },
  ]);
  assert.equal(rest.length, 0);
  assert.equal(batch!.geometry.faces.length, 2);
  const output = meshColorVertices(batch!, true, true, true);
  const expected = [
    ...meshColorVertices(a, true, true, true).map((v) => ({
      ...v,
      position: matrixPoint(matrix(10), v.position),
    })),
    ...meshColorVertices(b, true, true, true).map((v) => ({
      ...v,
      position: matrixPoint(matrix(-10), v.position),
    })),
  ];
  assert.deepEqual(output, expected);
  assert.equal(a.geometry, geometry);
  assert.deepEqual(staticMeshBatches([]), []);
});
void test('reflected batches preserve winding, inverse-transpose normals and tangent handedness', () => {
  const mesh = new Mesh3D(geometry, [{ color: '#ffffff' }]);
  const [batch] = staticMeshBatches([{ mesh, matrix: matrix(4, -2) }]);
  assert.deepEqual(batch!.geometry.vertices, [
    { x: 4, y: 2, z: 0 },
    { x: 2, y: 0, z: 0 },
    { x: 4, y: 0, z: 0 },
  ]);
  assert.ok(batch!.geometry.normals.every((n) => n.z === 1 / 3));
  assert.ok(batch!.geometry.tangents.every((t) => t[0] === -1 && t[3] === -1));
  assert.throws(
    () => staticMeshBatches([{ mesh, matrix: matrix(0, 0) }]),
    /invertible/,
  );
});
void test('batch groups separate incompatible uniforms, bindings and vertex layouts; coverage rejects', () => {
  const image = new TextureImage(1, 1, new Uint8Array([255, 255, 255, 255]));
  const materials = [
    { color: '#ffffff' },
    { color: '#ffffff', unlit: true },
    { color: '#ffffff', saturation: 0.2 },
    { color: '#ffffff', normalScale: 2 },
    { color: '#ffffff', occlusionStrength: 0.2 },
    { color: '#ffffff', environmentIntensityScale: 3.125 },
    { color: '#ffffff', baseColorTexture: { image } },
  ];
  assert.equal(
    staticMeshBatches(
      materials.map((m) => ({
        mesh: new Mesh3D(geometry, [m]),
        matrix: identityMatrix,
      })),
    ).length,
    materials.length,
  );
  const flat = new Mesh3D(new MeshGeometry(geometry.vertices, geometry.faces), [
    { color: '#ffffff' },
  ]);
  assert.equal(
    staticMeshBatches([
      { mesh: flat, matrix: identityMatrix },
      { mesh: new Mesh3D(geometry, [materials[0]!]), matrix: identityMatrix },
    ]).length,
    2,
  );
  for (const m of [
    { color: '#ffffff', opacity: 0.5 },
    { color: '#ffffff', textureAlpha: true },
    { color: '#ffffff', screenDoor: { repeat: [1, 1] as const, fill: 0.5 } },
  ])
    assert.throws(
      () =>
        staticMeshBatches([
          { mesh: new Mesh3D(geometry, [m]), matrix: identityMatrix },
        ]),
      /opaque/,
    );
});
void test('clip bounds conservatively reject all six planes and retain crossings, reflections and camera motion', () => {
  const box = new MeshGeometry(
    [
      { x: -1, y: -1, z: -1 },
      { x: 1, y: 1, z: 1 },
    ],
    [],
  );
  for (const axis of ['x', 'y', 'z'] as const)
    for (const sign of [-1, 1]) {
      const transform = {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      };
      transform.position[axis] = sign * 3;
      assert.equal(meshIntersectsClip(box, transformMatrix(transform)), false);
      transform.position[axis] = sign * 1.5;
      assert.equal(meshIntersectsClip(box, transformMatrix(transform)), true);
    }
  assert.equal(
    meshIntersectsClip(new MeshGeometry([], []), identityMatrix),
    false,
  );
  assert.equal(meshIntersectsClip(box, matrix(0, -1)), true);
  const camera = new PerspectiveCamera();
  assert.equal(
    meshIntersectsClip(
      geometry,
      multiplyMatrices(camera.clipMatrix(800, 600), matrix(0)),
    ),
    false,
  );
  camera.yaw = Math.PI;
  const moved = transformMatrix({
    position: { x: 0, y: 0, z: 10 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
  });
  assert.equal(
    meshIntersectsClip(
      box,
      multiplyMatrices(camera.clipMatrix(800, 600), moved),
    ),
    false,
  );
  camera.yaw = 0;
  assert.equal(
    meshIntersectsClip(
      box,
      multiplyMatrices(camera.clipMatrix(800, 600), moved),
    ),
    true,
  );
});
