import test from 'node:test';
import assert from 'node:assert/strict';
import {
  directionalShadowMatrix,
  matrixPoint,
  identityMatrix,
} from '../src/3d/index.js';
import { validateDirectionalShadow } from '../src/3d/DirectionalShadow.js';
const light = {
  kind: 'directional',
  direction: { x: 0, y: 1, z: 0 },
  color: [1, 1, 1],
  intensity: 1,
} as const;
void test('directional shadow volume has the light-facing depth convention and stable vertical-light basis', () => {
  const matrix = directionalShadowMatrix(
    light.direction,
    { x: 2, y: 3, z: 4 },
    5,
    20,
  );
  const center = matrixPoint(matrix, { x: 2, y: 3, z: 4 }),
    near = matrixPoint(matrix, { x: 2, y: 13, z: 4 }),
    far = matrixPoint(matrix, { x: 2, y: -7, z: 4 });
  assert.ok(Math.hypot(center.x, center.y, center.z) < 1e-12);
  assert.equal(near.z, -1);
  assert.equal(far.z, 1);
  assert.ok(Math.abs(matrixPoint(matrix, { x: 7, y: 3, z: 4 }).x) === 1);
  assert.deepEqual(
    matrix,
    directionalShadowMatrix({ x: 0, y: 10, z: 0 }, { x: 2, y: 3, z: 4 }, 5, 20),
  );
  assert.throws(
    () =>
      directionalShadowMatrix(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        5,
        20,
      ),
    /nonzero/,
  );
});
void test('shadow contract rejects non-directional indices, bad budgets, singular projections and negative bias', () => {
  validateDirectionalShadow({ lightIndex: 0, matrix: identityMatrix }, [light]);
  for (const resolution of [4096, 8192])
    validateDirectionalShadow(
      { lightIndex: 0, matrix: identityMatrix, resolution },
      [light],
    );
  for (const bad of [
    { lightIndex: 1 },
    { resolution: 63 },
    { resolution: 16384 },
    { bias: -0.1 },
    { slopeBias: NaN },
    { filter: 'blur' },
  ])
    assert.throws(() =>
      validateDirectionalShadow(
        { lightIndex: 0, matrix: identityMatrix, ...bad } as never,
        [light],
      ),
    );
  assert.throws(
    () =>
      validateDirectionalShadow({ lightIndex: 0, matrix: identityMatrix }, [
        { kind: 'ambient', color: [1, 1, 1], intensity: 1 },
      ]),
    /directional/,
  );
  const singular = [...identityMatrix];
  singular[0] = 0;
  assert.throws(
    () =>
      validateDirectionalShadow(
        { lightIndex: 0, matrix: singular as unknown as typeof identityMatrix },
        [light],
      ),
    /projection/,
  );
});

void test('optional shadow texel snapping ignores sub-texel camera shifts and advances in whole texels', () => {
  const d = { x: 0, y: 0, z: -1 };
  const a = directionalShadowMatrix(d, { x: 0, y: 0, z: 0 }, 100, 300, 1024);
  const b = directionalShadowMatrix(
    d,
    { x: 0.001, y: 0.001, z: 0 },
    100,
    300,
    1024,
  );
  assert.equal(a[12], b[12]);
  assert.equal(a[13], b[13]);
  const moved = directionalShadowMatrix(
    d,
    { x: 1, y: 1, z: 0 },
    100,
    300,
    1024,
  );
  for (const i of [12, 13])
    assert.ok(Math.abs(moved[i]! * 512 - Math.round(moved[i]! * 512)) < 1e-10);
  assert.notEqual(a[12], moved[12]);
  for (const resolution of [0, 63, 100, 16384, NaN])
    assert.throws(
      () =>
        directionalShadowMatrix(d, { x: 0, y: 0, z: 0 }, 100, 300, resolution),
      /power of two/,
    );
});
