import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AnimationPlayer,
  createAtlas,
  createLayerSet,
  sampleLayers,
} from '../src/sprites/index.js';
import type {
  FrameSnapshot,
  LayerInput,
  LayerSetInput,
} from '../src/sprites/index.js';
import {
  appearance,
  timeline,
  weaponAtlas,
} from '../examples/sprite-layers/fixture.js';
function playing() {
  const player = new AnimationPlayer(timeline);
  player.play('walk');
  return player;
}
void test('layers follow one variable-duration timeline with independent atlas geometry and draw order', () => {
  const p = playing(),
    set = appearance();
  let result = sampleLayers(set, p.snapshot);
  assert.deepEqual(
    result?.layers.map((l) => l.id),
    ['weapon', 'body', 'shirt'],
  );
  assert.equal(result?.layers[0]?.frame.name, 'low');
  assert.equal(result?.layers[0]?.frame.atlasWidth, 48);
  assert.deepEqual(result?.layers[0]?.frame.pivot, { x: 12, y: 36 });
  p.advance(0.25);
  result = sampleLayers(set, p.snapshot);
  assert.deepEqual(
    result?.layers.map((l) => l.id),
    ['body', 'shirt', 'weapon'],
  );
  assert.equal(result?.layers[2]?.frame.name, 'high');
  assert.equal(result?.layers[2]?.frame.phase, 0.25);
  assert.equal(result?.layers[2]?.frame.frameIndex, 1);
  assert.equal(result?.layers[2]?.frame.generation, p.generation);
  p.advance(0.499);
  assert.equal(sampleLayers(set, p.snapshot)?.layers[2]?.frame.name, 'high');
  p.advance(0.001);
  assert.equal(sampleLayers(set, p.snapshot)?.layers[0]?.frame.name, 'low');
  p.advance(750000);
  assert.equal(p.snapshot?.phase, 0);
});
void test('swapping appearance cannot change playing, paused, completed master state or duplicate completion', () => {
  const p = playing();
  p.setRate(2);
  p.advance(0.2);
  for (const paused of [false, true]) {
    if (paused) p.pause();
    const before = p.snapshot;
    for (let view = 0; view < 30; view++) {
      assert.equal(
        sampleLayers(appearance(true), p.snapshot)?.layers.length,
        2,
      );
      assert.equal(sampleLayers(appearance(), p.snapshot)?.layers.length, 3);
    }
    assert.deepEqual(p.snapshot, before);
  }
  p.play('walk', { mode: 'once' });
  const done = p.advance(100);
  assert.deepEqual(done, { clip: 'walk', generation: p.generation });
  const before = p.snapshot;
  for (let i = 0; i < 10; i++)
    assert.equal(
      sampleLayers(appearance(), p.snapshot)?.layers[2]?.frame.status,
      'completed',
    );
  assert.deepEqual(p.snapshot, before);
  assert.equal(p.advance(100), null);
  assert.equal(sampleLayers(appearance(true), p.snapshot)?.layers.length, 2);
  p.reset();
  assert.equal(sampleLayers(appearance(), p.snapshot)?.timeline.phase, 0);
  p.dispose();
  assert.equal(sampleLayers(appearance(), p.snapshot), null);
  assert.throws(() => p.advance(1), /disposed/);
});
void test('input arrays and maps are copied, compiled metadata and all snapshots are immutable', () => {
  const frames = { walk: ['low', 'high'] };
  const order = {
    walk: [
      ['weapon', 'body'],
      ['body', 'weapon'],
    ],
  };
  const layers = [
    { id: 'body', atlas: timeline },
    { id: 'weapon', atlas: weaponAtlas, frames },
  ];
  const set = createLayerSet({ timeline, layers, order });
  frames.walk[0] = 'high';
  order.walk[0]?.reverse();
  layers.reverse();
  const result = sampleLayers(set, playing().snapshot);
  assert.equal(result?.layers[0]?.frame.name, 'low');
  assert.equal(result?.layers[0]?.id, 'weapon');
  for (const value of [
    set,
    set.layers,
    set.layers[0],
    set.layers[1]?.frames,
    result,
    result?.timeline,
    result?.layers,
    result?.layers[0],
    result?.layers[0]?.frame,
    result?.layers[0]?.frame.source,
  ])
    assert.ok(Object.isFrozen(value));
  assert.throws(() => {
    (set.layers as LayerInput[]).pop();
  }, TypeError);
});
void test('default names, explicit null visibility and unused layer atlas timings', () => {
  const p = playing();
  const set = createLayerSet({
    timeline,
    layers: [
      { id: 'body', atlas: timeline },
      { id: 'optional', atlas: weaponAtlas, frames: { walk: [null, null] } },
    ],
  });
  assert.deepEqual(
    sampleLayers(set, p.snapshot)?.layers.map((l) => l.frame.name),
    ['a'],
  );
  const idle = new AnimationPlayer(timeline);
  assert.equal(sampleLayers(set, idle.snapshot), null);
  assert.equal(weaponAtlas.clips.unused?.duration, 10);
});
void test('rejects malformed layer IDs, metadata brands, mappings, lengths and complete permutations', () => {
  const base: LayerSetInput = {
    timeline,
    layers: [{ id: 'body', atlas: timeline }],
  };
  const cases: unknown[] = [
    { ...base, timeline: { ...timeline } },
    { ...base, layers: [] },
    { ...base, layers: [{ id: '', atlas: timeline }] },
    { ...base, layers: [{ id: 'body', atlas: { ...timeline } }] },
    { ...base, layers: [...base.layers, ...base.layers] },
    { ...base, layers: [{ id: 'weapon', atlas: weaponAtlas }] },
    {
      ...base,
      layers: [
        { id: 'body', atlas: timeline, frames: { missing: ['a', 'b'] } },
      ],
    },
    ...[['a'], ['a', 'missing'], ['a', undefined]].map((walk) => ({
      ...base,
      layers: [{ id: 'body', atlas: timeline, frames: { walk } }],
    })),
    ...[
      [],
      [['body']],
      [['missing'], ['body']],
      [['body', 'body'], ['body']],
      [['body'], []],
    ].map((walk) => ({ ...base, order: { walk } })),
    { ...base, order: { missing: [] } },
    { ...base, order: { walk: undefined } },
    {
      ...base,
      layers: [{ id: 'body', atlas: timeline, frames: { walk: undefined } }],
    },
  ];
  for (const input of cases)
    assert.throws(() => createLayerSet(input as LayerSetInput));
});
void test('rejects own-index holes at every nesting level including inherited array values', () => {
  const sparse = (items: unknown[], index: number) => {
    const copy = [...items];
    Reflect.deleteProperty(copy, index);
    return copy;
  };
  const base = { timeline, layers: [{ id: 'body', atlas: timeline }] };
  for (const index of [0, 1]) {
    assert.throws(() =>
      createLayerSet({
        ...base,
        layers: sparse(
          [...base.layers, { id: 'shirt', atlas: timeline }],
          index,
        ) as LayerInput[],
      }),
    );
    assert.throws(() =>
      createLayerSet({
        ...base,
        layers: [
          {
            id: 'body',
            atlas: timeline,
            frames: { walk: sparse(['a', 'b'], index) as string[] },
          },
        ],
      }),
    );
    assert.throws(() =>
      createLayerSet({
        ...base,
        order: { walk: sparse([['body'], ['body']], index) as string[][] },
      }),
    );
    assert.throws(() =>
      createLayerSet({
        timeline,
        layers: [...base.layers, { id: 'shirt', atlas: timeline }],
        order: {
          walk: [
            sparse(['body', 'shirt'], index) as string[],
            ['body', 'shirt'],
          ],
        },
      }),
    );
  }
  const inherited = sparse(['a', 'b'], 0);
  const prototype = Object.create(Array.prototype) as object;
  Object.defineProperty(prototype, '0', { value: 'a' });
  Object.setPrototypeOf(inherited, prototype);
  assert.throws(
    () =>
      createLayerSet({
        ...base,
        layers: [
          {
            id: 'body',
            atlas: timeline,
            frames: { walk: inherited as string[] },
          },
        ],
      }),
    /Sparse/,
  );
});
void test('validates structural timeline compatibility and rejects impossible playback snapshots', () => {
  const p = playing(),
    set = appearance();
  const frame = p.snapshot;
  assert.ok(frame);
  assert.throws(() => sampleLayers({ ...set }, frame), /createLayerSet/);
  for (const change of [
    { clip: 'missing' },
    { frameIndex: -1 },
    { frameIndex: 0.5 },
    { frameIndex: 2 },
    { name: 'b' },
    { atlasWidth: 63 },
    { source: { ...frame.source, x: 1 } },
    { pivot: { x: 1, y: 1 } },
    { bounds: { ...frame.bounds, x: 0 } },
    { phase: 0.25 },
    { phase: NaN },
    { mode: 'bad' },
    { rate: Number.NaN },
    { generation: 0n },
    { status: 'disposed' },
    { status: 'completed' },
    { mode: 'once', status: 'completed', phase: 0.75 },
  ])
    assert.throws(() =>
      sampleLayers(set, { ...frame, ...change } as FrameSnapshot),
    );
  const clone = createAtlas({
    width: 64,
    height: 32,
    frames: {
      a: { source: frame.source },
      b: { source: { x: 32, y: 0, width: 32, height: 32 } },
    },
    clips: {
      walk: [
        { frame: 'a', duration: 0.25 },
        { frame: 'b', duration: 0.5 },
      ],
    },
  });
  const clonePlayer = new AnimationPlayer(clone);
  clonePlayer.play('walk');
  assert.deepEqual(
    sampleLayers(set, clonePlayer.snapshot),
    sampleLayers(set, frame),
  );
  p.advance(0.4);
  const next = p.snapshot;
  assert.ok(next);
  assert.throws(() => sampleLayers(set, { ...next, phase: 0.1 }));
});

void test('seeking samples all layers including the exact endpoint without completing', () => {
  const p = playing(),
    set = appearance();
  p.pause();
  p.seek(0.25);
  assert.equal(sampleLayers(set, p.snapshot)?.layers[2]?.frame.name, 'high');
  p.seek(0.75);
  assert.equal(p.status, 'paused');
  assert.equal(sampleLayers(set, p.snapshot)?.layers[2]?.frame.name, 'high');
  p.seek(0);
  assert.equal(sampleLayers(set, p.snapshot)?.layers[0]?.frame.name, 'low');
});

void test('layer snapshots support reverse motion and completion at zero', () => {
  const p = playing(),
    set = appearance();
  p.setRate(-1);
  p.play('walk', { mode: 'once' });
  assert.ok(sampleLayers(set, p.snapshot));
  p.advance(0.1);
  assert.equal(p.snapshot?.rate, -1);
  assert.ok(sampleLayers(set, p.snapshot));
  p.advance(100);
  assert.equal(p.status, 'completed');
  assert.ok(sampleLayers(set, p.snapshot));
  assert.equal(p.snapshot?.frameIndex, 0);
});
