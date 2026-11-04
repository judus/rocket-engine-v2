import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AnimationPlayer, createAtlas } from '../src/sprites/index.js';
import type { AtlasInput, PlayOptions } from '../src/sprites/index.js';
function metadata(): AtlasInput {
  return {
    width: 32,
    height: 16,
    frames: {
      a: { source: { x: 0, y: 0, width: 8, height: 8 } },
      b: {
        source: { x: 8, y: 0, width: 12, height: 16 },
        pivot: { x: 6, y: 16 },
      },
    },
    clips: {
      walk: [
        { frame: 'a', duration: 0.25 },
        { frame: 'b', duration: 0.5 },
      ],
      blink: [
        { frame: 'b', duration: 0.125 },
        { frame: 'a', duration: 0.125 },
      ],
    },
  };
}
function readSnapshot(p: AnimationPlayer) {
  return p.snapshot;
}
function player(): AnimationPlayer {
  return new AnimationPlayer(createAtlas(metadata()));
}
// Adjacent representable values, rather than an arbitrary decimal epsilon.
function adjacent(value: number, direction: bigint): number {
  const bits = new BigUint64Array(new Float64Array([value]).buffer);
  bits[0] = (bits[0] ?? 0n) + direction;
  return new Float64Array(bits.buffer)[0] ?? 0;
}
void test('copies nested metadata; frozen snapshots; shared atlas survives disposal', () => {
  const source = metadata();
  const atlas = createAtlas(source);
  const a = new AnimationPlayer(atlas),
    b = new AnimationPlayer(atlas);
  a.play('walk');
  b.play('walk');
  const inputFrame = source.frames.a;
  assert.ok(inputFrame);
  Object.assign(inputFrame.source, { width: 100 });
  const inputStep = source.clips.walk?.[0];
  assert.ok(inputStep);
  Object.assign(inputStep, { duration: 999 });
  assert.equal(a.snapshot?.source.width, 8);
  assert.equal(atlas.clips.walk?.duration, 0.75);
  const snapshot = a.snapshot;
  assert.ok(snapshot);
  for (const object of [
    atlas,
    atlas.frames,
    atlas.clips,
    atlas.clips.walk?.steps,
    snapshot,
    snapshot.source,
    snapshot.pivot,
    snapshot.bounds,
  ])
    assert.ok(Object.isFrozen(object));
  assert.throws(() => Object.assign(snapshot.bounds, { x: 0 }), TypeError);
  a.advance(0.25);
  assert.equal(a.snapshot?.name, 'b');
  assert.equal(b.snapshot?.name, 'a');
  a.dispose();
  b.advance(0.25);
  assert.equal(b.snapshot?.name, 'b');
});
void test('half-open exact/adjacent frame and loop endpoints', () => {
  for (const [time, frame] of [
    [adjacent(0.25, -1n), 'a'],
    [0.25, 'b'],
    [adjacent(0.25, 1n), 'b'],
    [adjacent(0.75, -1n), 'b'],
    [0.75, 'a'],
    [adjacent(0.75, 1n), 'a'],
  ] as const) {
    const p = player();
    p.play('walk');
    p.advance(time);
    assert.equal(p.snapshot?.name, frame);
  }
});
void test('variable-duration partitions and bounded many-loop advancement', () => {
  const direct = player(),
    split = player();
  direct.play('walk');
  split.play('walk');
  direct.advance(10.4375);
  for (let i = 0; i < 167; i++) split.advance(0.0625);
  assert.deepEqual(split.snapshot, direct.snapshot);
  const many = player();
  many.play('walk');
  many.advance(0.75 * 1_000_000_000 + 0.25);
  assert.equal(many.snapshot?.phase, 0.25);
  assert.equal(many.snapshot?.name, 'b');
  // Non-binary durations: compare phase tolerance away from boundaries.
  const atlas = createAtlas({
    ...metadata(),
    clips: {
      walk: [
        { frame: 'a', duration: 0.1 },
        { frame: 'b', duration: 0.2 },
      ],
    },
  });
  const x = new AnimationPlayer(atlas),
    y = new AnimationPlayer(atlas);
  x.play('walk');
  y.play('walk');
  x.advance(1.15);
  for (let i = 0; i < 115; i++) y.advance(0.01);
  assert.equal(x.snapshot?.name, y.snapshot?.name);
  assert.ok(
    Math.abs((x.snapshot?.phase ?? 0) - (y.snapshot?.phase ?? 0)) < 1e-12,
  );
});
void test('one completion per generation, holds final frame and cannot resume completed', () => {
  const p = player();
  p.play('walk', { mode: 'once' });
  assert.equal(p.advance(adjacent(0.75, -1n)), null);
  const done = p.advance(0.75 - (p.snapshot?.phase ?? 0));
  assert.deepEqual(done, { clip: 'walk', generation: 1n });
  assert.ok(Object.isFrozen(done));
  assert.equal(p.snapshot?.name, 'b');
  assert.equal(p.status, 'completed');
  p.pause();
  p.resume();
  assert.equal(p.status, 'completed');
  assert.equal(p.advance(0), null);
  assert.equal(p.advance(1e20), null);
  p.play('walk', { mode: 'once', restart: false });
  assert.equal(p.status, 'completed');
  assert.equal(p.generation, 1n);
  p.play('walk', { mode: 'once' });
  assert.deepEqual(p.advance(1e100), { clip: 'walk', generation: 2n });
});
void test('pause/rate/reset and clip/mode switches have explicit generation semantics', () => {
  const p = player();
  assert.equal(readSnapshot(p), null);
  p.pause();
  p.resume();
  p.reset();
  assert.equal(p.generation, 0n);
  p.play('walk');
  p.advance(0.125);
  p.pause();
  p.advance(10);
  p.play('walk', { restart: false });
  assert.equal(p.status, 'paused');
  assert.equal(p.snapshot?.phase, 0.125);
  p.resume();
  p.setRate(0);
  p.advance(10);
  assert.equal(p.status, 'playing');
  assert.equal(p.snapshot?.phase, 0.125);
  p.setRate(2);
  p.advance(0.0625);
  assert.equal(p.snapshot?.name, 'b');
  p.play('walk', { restart: false });
  assert.equal(p.generation, 1n);
  p.play('walk', { mode: 'once', restart: false });
  assert.equal(p.generation, 2n);
  assert.equal(p.snapshot?.phase, 0);
  p.reset();
  assert.equal(p.generation, 3n);
  assert.equal(p.status, 'paused');
  assert.equal(p.advance(10), null);
  p.resume();
  assert.deepEqual(p.advance(1), { clip: 'walk', generation: 3n });
  p.play('blink', { mode: 'once' });
  p.advance(0.125);
  p.play('walk', { mode: 'once' });
  assert.deepEqual(p.advance(1), { clip: 'walk', generation: 5n });
});
void test('invalid commands and times do not mutate state, including paused and completed', () => {
  const p = player();
  p.play('walk');
  p.advance(0.125);
  for (const status of ['playing', 'paused', 'completed'] as const) {
    if (status === 'paused') p.pause();
    if (status === 'completed') {
      p.play('walk', { mode: 'once' });
      p.advance(1);
    }
    const before = p.snapshot;
    for (const dt of [-1, NaN, Infinity, -Infinity])
      assert.throws(() => p.advance(dt), RangeError);
    for (const rate of [NaN, Infinity, -Infinity])
      assert.throws(() => p.setRate(rate), RangeError);
    assert.throws(() => p.play('missing'), RangeError);
    assert.throws(
      () => p.play('walk', { mode: 'bad' } as unknown as PlayOptions),
      RangeError,
    );
    assert.throws(
      () => p.play('walk', { restart: 1 } as unknown as PlayOptions),
      TypeError,
    );
    assert.deepEqual(p.snapshot, before);
  }
  p.play('walk');
  p.setRate(2);
  const before = p.snapshot;
  assert.throws(() => p.advance(Number.MAX_VALUE), RangeError);
  assert.deepEqual(p.snapshot, before);
});
void test('phase arithmetic avoids overflow even for huge finite clips', () => {
  const atlas = createAtlas({
    ...metadata(),
    clips: {
      huge: [
        { frame: 'a', duration: 1e308 },
        { frame: 'b', duration: 7e307 },
      ],
    },
  });
  const p = new AnimationPlayer(atlas);
  p.play('huge');
  p.advance(1e308);
  p.advance(1e308);
  assert.ok(Number.isFinite(p.snapshot?.phase));
  assert.ok(Math.abs((p.snapshot?.phase ?? 0) / 3e307 - 1) < 1e-14);
  p.play('huge', { mode: 'once' });
  p.advance(1e308);
  assert.deepEqual(p.advance(1e308), { clip: 'huge', generation: 2n });
});
void test('snapshot reads cannot advance time, bounds preserve origin and are not collision shapes', () => {
  const p = player();
  p.play('walk');
  const before = p.snapshot;
  for (let i = 0; i < 1000; i++) assert.deepEqual(p.snapshot, before);
  assert.deepEqual(p.snapshot?.bounds, { x: -4, y: -8, width: 8, height: 8 });
  p.advance(0.25);
  assert.deepEqual(p.snapshot?.pivot, { x: 6, y: 16 });
  assert.deepEqual(p.snapshot?.bounds, {
    x: -6,
    y: -16,
    width: 12,
    height: 16,
  });
});
void test('disposal is final, idempotent, snapshot null; diagnostics remain readable', () => {
  const p = player();
  p.play('walk');
  p.dispose();
  p.dispose();
  assert.equal(p.status, 'disposed');
  assert.equal(readSnapshot(p), null);
  assert.equal(p.generation, 1n);
  assert.equal(p.rate, 1);
  for (const command of [
    () => p.play('walk'),
    () => p.pause(),
    () => p.resume(),
    () => p.reset(),
    () => p.setRate(1),
    () => p.advance(0),
  ])
    assert.throws(command, /disposed/);
});
void test('rejects malformed dimensions, rectangles, pivots, references, names and durations', () => {
  const bad: AtlasInput[] = [
    { ...metadata(), width: 0 },
    { ...metadata(), height: 1.5 },
    { ...metadata(), width: Number.MAX_SAFE_INTEGER + 1 },
    { ...metadata(), frames: {} },
    { ...metadata(), clips: {} },
    {
      ...metadata(),
      frames: { ' ': { source: { x: 0, y: 0, width: 8, height: 8 } } },
    },
    {
      ...metadata(),
      frames: { a: { source: { x: -1, y: 0, width: 8, height: 8 } } },
    },
    {
      ...metadata(),
      frames: { a: { source: { x: 31, y: 0, width: 8, height: 8 } } },
    },
    {
      ...metadata(),
      frames: { a: { source: { x: 0, y: 0, width: 0, height: 8 } } },
    },
    {
      ...metadata(),
      frames: {
        a: {
          source: { x: 0, y: 0, width: 8, height: 8 },
          pivot: { x: Infinity, y: 0 },
        },
      },
    },
    {
      ...metadata(),
      frames: {
        a: {
          source: { x: 0, y: 0, width: 8, height: 8 },
          pivot: { x: 1e308, y: 0 },
        },
      },
    },
    { ...metadata(), clips: { walk: [] } },
    { ...metadata(), clips: { '': [{ frame: 'a', duration: 1 }] } },
    { ...metadata(), clips: { walk: [{ frame: 'unknown', duration: 1 }] } },
    ...[0, -1, NaN, Infinity].map((duration) => ({
      ...metadata(),
      clips: { walk: [{ frame: 'a', duration }] },
    })),
    {
      ...metadata(),
      clips: {
        walk: [
          { frame: 'a', duration: Number.MAX_VALUE },
          { frame: 'b', duration: Number.MAX_VALUE },
        ],
      },
    },
    {
      ...metadata(),
      clips: {
        walk: [
          { frame: 'a', duration: 1e20 },
          { frame: 'b', duration: 1 },
        ],
      },
    },
  ];
  for (const input of bad) assert.throws(() => createAtlas(input));
  assert.throws(
    () =>
      new AnimationPlayer(
        metadata() as unknown as ReturnType<typeof createAtlas>,
      ),
    TypeError,
  );
});
void test('prototype-like names remain ordinary metadata names', () => {
  const atlas = createAtlas({
    ...metadata(),
    clips: {
      constructor: [{ frame: 'a', duration: 1 }],
      ['__proto__']: [{ frame: 'b', duration: 1 }],
    },
  });
  const p = new AnimationPlayer(atlas);
  p.play('__proto__');
  assert.equal(p.snapshot?.name, 'b');
  p.play('constructor');
  assert.equal(p.snapshot?.name, 'a');
  assert.throws(() => p.play('toString'));
});

void test('idle invalid inputs and supplied malformed pivots are rejected', () => {
  const p = player();
  for (const dt of [-1, NaN, Infinity]) assert.throws(() => p.advance(dt));
  assert.equal(p.status, 'idle');
  assert.equal(readSnapshot(p), null);
  assert.equal(p.generation, 0n);
  const input = metadata();
  const a = input.frames.a;
  assert.ok(a);
  assert.throws(() =>
    createAtlas({
      ...input,
      frames: {
        a: { ...a, pivot: { x: 1 } as unknown as { x: number; y: number } },
      },
    }),
  );
});
void test('exact once endpoint, zero advancement, reset/switch cancel earlier generations', () => {
  const p = player();
  p.play('walk', { mode: 'once' });
  assert.equal(p.advance(0), null);
  p.advance(0.25);
  p.reset();
  p.resume();
  assert.equal(p.advance(0.5), null);
  p.play('blink', { mode: 'once' });
  assert.deepEqual(p.advance(0.25), { clip: 'blink', generation: 3n });
  assert.equal(p.snapshot?.name, 'a');
  assert.equal(p.advance(0), null);
});

void test('rejects fully sparse and leading/interior/trailing clip holes; dense clips play', () => {
  const step = { frame: 'a', duration: 0.25 };
  const fully = new Array<{ frame: string; duration: number }>(1);
  const leading = new Array<{ frame: string; duration: number }>(2);
  leading[1] = step;
  const interior = new Array<{ frame: string; duration: number }>(3);
  interior[0] = step;
  interior[2] = step;
  const trailing = new Array<{ frame: string; duration: number }>(2);
  trailing[0] = step;
  for (const sparse of [fully, leading, interior, trailing]) {
    assert.throws(
      () => createAtlas({ ...metadata(), clips: { broken: sparse } }),
      /Missing clip step/,
    );
  }
  // A prototype entry must not disguise an absent own array element.
  const inherited = new Array<{ frame: string; duration: number }>(1);
  Object.setPrototypeOf(
    inherited,
    Object.assign(Object.create(Array.prototype) as object, { 0: step }),
  );
  assert.throws(
    () => createAtlas({ ...metadata(), clips: { broken: inherited } }),
    /Missing clip step/,
  );
  const atlas = createAtlas({
    ...metadata(),
    clips: { dense: [step, { frame: 'b', duration: 0.5 }] },
  });
  assert.equal(atlas.clips.dense?.duration, 0.75);
  assert.equal(atlas.clips.dense?.steps.length, 2);
  const p = new AnimationPlayer(atlas);
  p.play('dense');
  p.advance(0.25);
  assert.equal(p.snapshot?.name, 'b');
  p.advance(0.5);
  assert.equal(p.snapshot?.name, 'a');
});

void test('completion is committed before return; captured immutable snapshot is not a live reference', () => {
  const p = player();
  p.play('walk', { mode: 'once' });
  const old = p.snapshot;
  assert.ok(old);
  const record = p.advance(0.75);
  assert.ok(record);
  assert.equal(p.status, 'completed');
  assert.equal(p.generation, record.generation);
  p.play('blink', { mode: 'once' });
  assert.notEqual(p.generation, record.generation);
  assert.equal(old.name, 'a');
  assert.equal(old.phase, 0);
  assert.equal(old.status, 'playing');
  p.reset();
  assert.equal(p.advance(1), null);
  p.resume();
  const next = p.advance(1);
  assert.ok(next);
  p.dispose();
  assert.equal(old.source.width, 8);
  assert.equal(record.generation, 1n);
  assert.equal(readSnapshot(p), null);
  const other = player();
  other.play('walk', { mode: 'once' });
  assert.equal(other.advance(1)?.generation, record.generation);
  assert.notEqual(other, p);
  other.dispose();
});

void test('seek samples boundaries immediately and preserves pause, rate and mode', () => {
  const p = player();
  assert.throws(() => p.seek(0), /active clip/);
  p.play('walk', { mode: 'once' });
  p.setRate(2);
  p.seek(0.25);
  assert.equal(p.snapshot?.frameIndex, 1);
  assert.equal(p.status, 'playing');
  assert.equal(p.rate, 2);
  p.pause();
  p.seek(0.1);
  assert.equal(p.snapshot?.frameIndex, 0);
  assert.equal(p.status, 'paused');
  const before = p.snapshot;
  for (const value of [-1, NaN, Infinity, 0.751]) {
    assert.throws(() => p.seek(value), /within/);
    assert.deepEqual(p.snapshot, before);
  }
  p.seek(0.75);
  assert.equal(p.snapshot?.frameIndex, 1);
  assert.equal(p.status, 'paused');
  p.resume();
  assert.equal(p.advance(0.01)?.clip, 'walk');
  p.seek(0);
  assert.equal(p.status, 'paused');
  assert.equal(p.snapshot?.frameIndex, 0);
  p.play('walk');
  p.seek(0.75);
  p.advance(0.05);
  assert.equal(p.snapshot?.frameIndex, 0);
  p.dispose();
  assert.throws(() => p.seek(0), /disposed/);
});

void test('reverse playback preserves phase on direction changes and completes at the first frame', () => {
  const p = player();
  p.setRate(-1);
  p.play('walk', { mode: 'once' });
  assert.equal(p.snapshot?.phase, 0.75);
  assert.equal(p.snapshot?.name, 'b');
  p.advance(0.625);
  assert.equal(p.snapshot?.name, 'a');
  assert.deepEqual(p.advance(0.125), { clip: 'walk', generation: 1n });
  assert.equal(p.snapshot?.phase, 0);
  assert.equal(p.snapshot?.name, 'a');
  assert.equal(p.advance(1), null);
  p.setRate(1);
  assert.equal(p.snapshot?.name, 'a');
  p.resume();
  assert.equal(p.status, 'completed');
  p.seek(0.25);
  p.resume();
  p.setRate(-1);
  p.advance(0.125);
  assert.equal(p.snapshot?.phase, 0.125);
  p.setRate(1);
  p.advance(0.125);
  assert.equal(p.snapshot?.phase, 0.25);
  p.setRate(-1);
  p.reset();
  assert.equal(p.snapshot?.phase, 0.75);
  assert.equal(p.status, 'paused');
});
void test('reverse looping handles wrap, multiple loops, zero rate and partitioned time', () => {
  const p = player(),
    split = player();
  for (const item of [p, split]) {
    item.setRate(-1);
    item.play('walk');
  }
  p.advance(10.4375);
  for (let i = 0; i < 167; i++) split.advance(0.0625);
  assert.deepEqual(split.snapshot, p.snapshot);
  p.seek(0);
  p.advance(0.125);
  assert.equal(p.snapshot?.phase, 0.625);
  p.advance(0.75 * 1_000_000 + 0.625);
  assert.equal(p.snapshot?.phase, 0);
  p.setRate(0);
  p.advance(100);
  assert.equal(p.snapshot?.phase, 0);
  p.setRate(-2);
  const before = p.snapshot;
  assert.throws(() => p.advance(Number.MAX_VALUE), /overflow/);
  assert.deepEqual(p.snapshot, before);
});
