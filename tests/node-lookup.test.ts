import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Node2D, NodeProperties } from '../src/index.js';
class Label extends Node2D {
  text = '';
}
void test('relative lookup, required types and snapshot traversal follow the real tree', () => {
  const root = new Node2D({ name: 'Root' });
  const gear = root.add(new Node2D({ name: 'Gear' }));
  const hat = gear.add(new Label({ name: 'Hat', properties: { slot: 'hat' } }));
  const child = hat.add(new Node2D({ name: 'Badge' }));
  assert.equal(root.requireNode('Gear/Hat', Label), hat);
  assert.equal(hat.requireNode('.././Hat/Badge'), child);
  assert.equal(root.getNode('Absent'), undefined);
  assert.throws(() => root.requireNode('Absent'), /Missing/);
  assert.throws(() => root.getNode('Gear', Label), /expected Label/);
  assert.throws(() => root.getNode('/Gear'), /relative/);
  assert.throws(() => root.getNode('Gear//Hat'), /relative/);
  assert.deepEqual(root.descendants(), [gear, hat, child]);
  assert.deepEqual(root.descendants(Label), [hat]);
  assert.deepEqual(
    root.descendants().filter((n) => n.properties.get('slot') === 'hat'),
    [hat],
  );
  const snapshot = root.descendants();
  hat.detach();
  assert.deepEqual(root.descendants(), [gear]);
  assert.deepEqual(snapshot, [gear, hat, child]);
  const slash = root.add(new Node2D({ name: 'A/B' }));
  assert.equal(root.requireNode('A%2FB'), slash);
  root.add(new Node2D({ name: 'Gear' }));
  assert.throws(() => root.getNode('Gear'), /Ambiguous/);
});
void test('unique names are instance-scoped and survive renaming and reparenting within their scope', () => {
  const world = new Node2D({ lookupScope: true });
  const a = world.add(new Node2D({ name: 'A', lookupScope: true }));
  const b = world.add(new Node2D({ name: 'B', lookupScope: true }));
  const first = a.add(new Label({ name: 'First', uniqueName: 'Prompt' }));
  const second = b.add(new Label({ name: 'Second', uniqueName: 'Prompt' }));
  assert.equal(first.requireUniqueNode('Prompt', Label), first);
  assert.equal(second.requireUniqueNode('Prompt'), second);
  assert.equal(world.getUniqueNode('Prompt'), undefined);
  assert.throws(() => world.requireUniqueNode('Prompt'), /Missing unique/);
  first.name = 'Renamed';
  const group = a.add(new Node2D({ name: 'Group' }));
  group.add(first.detach());
  assert.equal(a.requireUniqueNode('Prompt'), first);
  a.add(new Node2D({ uniqueName: 'Prompt' }));
  assert.throws(() => a.getUniqueNode('Prompt'), /Duplicate unique/);
  assert.throws(() => a.getUniqueNode('bad/name'), /Invalid/);
});
void test('custom data never changes class properties, validates types and isolates instances', () => {
  const data = { x: 42, enabled: true, text: 'Oak' };
  const a = new Node2D({ x: 3, properties: data });
  const b = new Node2D({ properties: data });
  a.properties.set('x', 8);
  assert.equal(a.x, 3);
  assert.equal(data.x, 42);
  assert.equal(b.properties.require('x', 'number'), 42);
  assert.equal(a.properties.get('missing'), undefined);
  assert.equal(a.properties.get('enabled', 'boolean'), true);
  assert.throws(() => a.properties.require('missing'), /Missing custom/);
  assert.throws(() => a.properties.get('text', 'number'), /expected number/);
  assert.throws(() => a.properties.set('x', NaN), /finite/);
  assert.throws(() => new NodeProperties({ x: Infinity }), /finite/);
  assert.throws(() => a.properties.set('', 'invalid'), /Invalid custom/);
  const json = a.properties.toJSON();
  json.x = 99;
  assert.equal(a.properties.get('x'), 8);
  assert.equal(a.properties.has('text'), true);
  assert.equal(a.properties.delete('text'), true);
  assert.equal(a.properties.has('text'), false);
  assert.deepEqual(a.properties.entries(), [
    ['x', 8],
    ['enabled', true],
  ]);
});
