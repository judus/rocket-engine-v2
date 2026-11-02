import test from 'node:test';
import assert from 'node:assert/strict';
import { RegionCache, type RegionCacheOptions } from '../src/tiles/index.js';
const a = { x: 0, y: 0 },
  b = { x: 1, y: 0 },
  c = { x: 2, y: 0 };
const area = { minX: 0, minY: 0, maxX: 2, maxY: 1 };
function fixture() {
  let revision = 0;
  const versions = new Map<string, string>();
  const ready = new Set([0, 1, 2]);
  const released: number[] = [];
  const options: RegionCacheOptions<number> = {
    capacity: 2,
    bytesPerRegion: 0,
    revision: () => revision,
    ready: ({ x }) => ready.has(x),
    signature: ({ x }) => versions.get(String(x)) ?? 'base',
    build: ({ x }, resources) => {
      resources.own(() => {
        released.push(x);
      });
      return x;
    },
  };
  return {
    options,
    released,
    ready,
    versions,
    change() {
      revision++;
    },
  };
}
void test('engine regions preserve LRU hits, invalidate signatures and reject oversized demand before eviction', () => {
  const f = fixture(),
    cache = new RegionCache(f.options);
  assert.equal(cache.acquire(a), 0);
  cache.acquire(b);
  cache.acquire(a);
  cache.acquire(c);
  assert.deepEqual(f.released, [1]);
  assert.equal(cache.stats.evictions, 1);
  const before = cache.stats;
  assert.throws(() => cache.prepare({ ...area, maxX: 3 }), /capacity/);
  assert.deepEqual(cache.stats, before);
  f.change();
  cache.acquire(a);
  assert.equal(cache.stats.builds, 3);
  f.versions.set('0', 'changed');
  f.change();
  cache.prepare(area, 0);
  assert.equal(cache.peek(a), undefined);
  assert.equal(cache.stats.regions, 0);
  cache.prepare(area, 1);
  assert.equal(cache.stats.regions, 1);
  cache.prepare(area, 1);
  assert.equal(cache.stats.regions, 2);
  f.ready.delete(0);
  assert.equal(cache.acquire(a), undefined);
  cache.prune();
  cache.dispose();
  cache.dispose();
  assert.throws(() => cache.peek(b), /disposed/);
  assert.throws(() => [...cache.entries()], /disposed/);
});
void test('engine region resources release every canvas and registration on failed builds and cleanup errors', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const canvases: { width: number; height: number }[] = [];
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement() {
        const canvas = { width: 0, height: 0 };
        canvases.push(canvas);
        return canvas;
      },
    },
  });
  try {
    const f = fixture();
    let fail = true,
      cleanup = false;
    const cache = new RegionCache({
      ...f.options,
      bytesPerRegion: 64,
      maxBytes: 64,
      build: (_cell, resources) => {
        resources.canvas(4, 4);
        resources.own(() => {
          if (cleanup) throw new Error('cleanup failed');
        });
        if (fail) throw new Error('paint failed');
        return 1;
      },
    });
    assert.equal(cache.capacity, 1);
    assert.throws(() => cache.acquire(a), /paint failed/);
    assert.equal(canvases[0]!.width, 0);
    assert.equal(cache.stats.regions, 0);
    cleanup = true;
    assert.throws(() => cache.acquire(a), AggregateError);
    assert.equal(canvases[1]!.height, 0);
    fail = false;
    cache.acquire(a);
    assert.equal(cache.stats.pixelBytes, 64);
    assert.throws(() => cache.dispose(), AggregateError);
    assert.equal(canvases[2]!.width, 0);
    assert.equal(cache.stats.regions, 0);
    const excessive = new RegionCache({
      ...f.options,
      bytesPerRegion: 4,
      build: (_c, r) => {
        r.canvas(2, 2);
        return 1;
      },
    });
    assert.throws(() => excessive.acquire(a), /budget/);
    excessive.dispose();
    const invalidCanvas = new RegionCache({
      ...f.options,
      build: (_c, r) => {
        r.canvas(0, 2);
        return 1;
      },
    });
    assert.throws(() => invalidCanvas.acquire(a), /budget/);
    invalidCanvas.dispose();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});
void test('engine region pruning continues cleanup after errors and time budgets defer builds without keeping stale content', () => {
  const f = fixture();
  const released: number[] = [];
  const cache = new RegionCache({
    ...f.options,
    build: ({ x }, r) => {
      r.own(() => {
        released.push(x);
        throw new Error('cleanup');
      });
      return x;
    },
  });
  cache.prepare(area, 2);
  f.ready.clear();
  assert.throws(() => cache.prune(), AggregateError);
  assert.deepEqual(released, [0, 1]);
  assert.equal(cache.stats.regions, 0);
  cache.dispose();
  const clock = Object.getOwnPropertyDescriptor(performance, 'now');
  let now = 0;
  Object.defineProperty(performance, 'now', {
    configurable: true,
    value: () => now,
  });
  try {
    const g = fixture(),
      timed = new RegionCache({
        ...g.options,
        build: ({ x }) => {
          now += 5;
          return x;
        },
      });
    timed.prepare(area, 2, 1);
    assert.equal(timed.stats.builds, 1);
    g.versions.set('0', 'changed');
    g.change();
    timed.prepare(area, 0);
    assert.equal(timed.peek(a), undefined);
    timed.dispose();
  } finally {
    if (clock) Object.defineProperty(performance, 'now', clock);
    else Reflect.deleteProperty(performance, 'now');
  }
});
void test('engine region boundaries reject bad hooks, addresses, revisions, budgets and callback reentry', () => {
  const f = fixture();
  for (const options of [
    { capacity: 0 },
    { bytesPerRegion: -1 },
    { maxBytes: -1 },
    { bytesPerRegion: 5, maxBytes: 4 },
  ])
    assert.throws(
      () => new RegionCache({ ...f.options, ...options }),
      RangeError,
    );
  assert.throws(
    () =>
      new RegionCache({ ...f.options, ready: 0 as unknown as () => boolean }),
    /function/,
  );
  assert.throws(
    () =>
      new RegionCache({
        ...f.options,
        build: (async () => 1) as unknown as () => number,
      }),
    /synchronous/,
  );
  const cache = new RegionCache(f.options);
  for (const cell of [
    { x: NaN, y: 0 },
    { x: 0, y: Infinity },
  ])
    assert.throws(() => cache.acquire(cell), /integers/);
  for (const budget of [-1, 4097, NaN])
    assert.throws(() => cache.prepare(area, budget), /budget/);
  assert.throws(() => cache.prepare(area, 1, 0), /budget/);
  assert.throws(() => cache.prune({ ...area, maxX: 0 }), /empty/);
  cache.dispose();
  const badRevision = new RegionCache({ ...f.options, revision: () => -1 });
  assert.throws(() => badRevision.acquire(a), /revision/);
  badRevision.dispose();
  const badReady = new RegionCache({
    ...f.options,
    ready: () => 1 as unknown as boolean,
  });
  assert.throws(() => badReady.acquire(a), /boolean/);
  badReady.dispose();
  const badSignature = new RegionCache({
    ...f.options,
    signature: () => 1 as unknown as string,
  });
  assert.throws(() => badSignature.acquire(a), /string/);
  badSignature.dispose();
  let reentrant: RegionCache<number>;
  reentrant = new RegionCache({
    ...f.options,
    build: () => {
      reentrant.dispose();
      return 1;
    },
  });
  assert.throws(() => reentrant.acquire(a), /re-enter/);
  assert.equal(reentrant.stats.regions, 0);
  reentrant.dispose();
  let nested: RegionCache<number>;
  nested = new RegionCache({
    ...f.options,
    signature: () => {
      nested.acquire(b);
      return '';
    },
  });
  assert.throws(() => nested.acquire(a), /re-enter/);
  nested.dispose();
});
