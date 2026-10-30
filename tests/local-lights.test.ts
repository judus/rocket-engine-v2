import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LocalLightSelection3D,
  Node3D,
  Mesh3D,
  MeshGeometry,
} from '../src/3d/index.js';
import type { PointLight3D } from '../src/3d/index.js';
import { PointShadowTracker3D } from '../src/3d/PointShadowTracker3D.js';
const mesh = new Mesh3D(
  new MeshGeometry(
    [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
    ],
    [{ id: 'face', indices: [0, 1, 2], material: 0 }],
  ),
  [{ color: '#ffffff' }, { color: '#ffffff', opacity: 0.5 }],
);
function lamp(x: number) {
  return {
    kind: 'point',
    position: { x, y: 0, z: 1 },
    color: [1, 1, 1],
    intensity: 1,
    range: 5,
  } satisfies PointLight3D;
}
void test('local light budgets preserve globals and invalidate on parent, mesh and light changes', () => {
  const root = new Node3D(),
    node = new Node3D();
  root.add(node);
  node.mesh = mesh;
  const left = lamp(0),
    right = lamp(10);
  const ambient = {
    kind: 'ambient' as const,
    color: [1, 1, 1] as const,
    intensity: 0.1,
  };
  const selection = new LocalLightSelection3D(2, [ambient, left, right]);
  const first = selection.lightsForNode(node);
  assert.deepEqual(first, [ambient, left]);
  assert.equal(selection.lightsForNode(node), first);
  root.transform = { ...root.transform, position: { x: 10, y: 0, z: 0 } };
  assert.deepEqual(selection.lightsForNode(node), [ambient, right]);
  node.mesh = new Mesh3D(mesh.geometry, [{ color: '#ff0000' }]);
  const replaced = selection.lightsForNode(node);
  assert.equal(selection.stats.selections, 3);
  assert.equal(selection.stats.cacheHits, 1);
  selection.setLights([ambient, left]);
  assert.deepEqual(selection.lightsForNode(node), [ambient]);
  assert.notEqual(selection.lightsForNode(node), replaced);
  assert.throws(() => selection.setLights([{ ...left, range: -1 }]), /range/);
  assert.deepEqual(selection.lightsForNode(node), [ambient]);
  assert.throws(() => new LocalLightSelection3D(0, []), /budget/);
  assert.throws(
    () => new LocalLightSelection3D(1, [ambient, ambient]),
    /budget/,
  );
});
void test('shadow tracking ignores non-casters but invalidates moved, removed, hidden casters and changed lamps', () => {
  const root = new Node3D(),
    caster = new Node3D(),
    decoration = new Node3D();
  caster.mesh = decoration.mesh = mesh;
  decoration.castsShadow = false;
  root.add(caster).add(decoration);
  const light = lamp(0),
    source = { lights: [light], revision: 0 };
  const tracker = new PointShadowTracker3D();
  const first = tracker.update(root, source);
  assert.equal(tracker.update(root, source), first);
  decoration.transform = {
    ...decoration.transform,
    position: { x: 5, y: 0, z: 0 },
  };
  assert.equal(tracker.update(root, source), first);
  caster.transform = { ...caster.transform, position: { x: 2, y: 0, z: 0 } };
  const moved = tracker.update(root, source);
  assert.notEqual(moved, first);
  caster.visible = false;
  const hidden = tracker.update(root, source);
  assert.notEqual(hidden, moved);
  caster.visible = true;
  const visible = tracker.update(root, source);
  assert.notEqual(visible, hidden);
  light.position.x = 3;
  const lampMoved = tracker.update(root, source);
  assert.notEqual(lampMoved, visible);
  root.remove(caster);
  assert.notEqual(tracker.update(root, source), lampMoved);
  assert.throws(
    () => tracker.update(root, { lights: [], revision: 0 }),
    /unique lamps/,
  );
});

void test('shadow coverage cache follows immutable mesh replacement and independent node state', () => {
  const root = new Node3D(),
    a = new Node3D(),
    b = new Node3D();
  a.mesh = b.mesh = mesh;
  root.add(a).add(b);
  const tracker = new PointShadowTracker3D();
  const source = { lights: [lamp(0)], revision: 0 };
  const initial = tracker.update(root, source);
  const transparent = new Mesh3D(mesh.geometry, [
    { color: '#fff', opacity: 0.5 },
  ]);
  a.mesh = transparent;
  const changed = tracker.update(root, source);
  assert.notEqual(changed, initial);
  assert.equal(tracker.update(root, source), changed);
  a.mesh = mesh;
  const restored = tracker.update(root, source);
  assert.notEqual(restored, changed);
  b.castsShadow = false;
  const disabled = tracker.update(root, source);
  assert.notEqual(disabled, restored);
  assert.equal(tracker.update(root, source), disabled);
  b.castsShadow = true;
  assert.notEqual(tracker.update(root, source), disabled);
});
