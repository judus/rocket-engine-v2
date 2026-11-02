import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createFrames,
  framesFromGrid,
  createAnimations,
  createAtlas,
  AnimationPlayer,
  Sprite2D,
  LayeredSprite2D,
  createLayerSet,
  drawSprite,
  getSpriteBounds,
  validateSpriteImage,
} from '../src/sprites/index.js';
import type { CatalogueFrameInput, SpriteImage } from '../src/sprites/index.js';
const rect = { x: 0, y: 0, width: 8, height: 8 };
const sheets = { a: { width: 16, height: 8 }, b: { width: 8, height: 16 } };
function catalogue() {
  return createFrames({
    sheets,
    frames: {
      one: { parts: [{ sheet: 'a', source: rect }], pivot: { x: 4, y: 8 } },
      two: {
        parts: [
          { sheet: 'b', source: { ...rect, y: 8 }, x: 2, y: -2 },
          { sheet: 'a', source: { ...rect, x: 8 }, x: 10, y: 0 },
        ],
        pivot: { x: 4, y: 8 },
      },
    },
  });
}
void test('independent catalogue supports cross-sheet multipart frames, grid shortcuts and shared playback', () => {
  const frames = catalogue();
  assert.equal(Object.keys(frames.frames).length, 2);
  assert.ok(Object.isFrozen(frames.frames.two?.parts));
  const animations = createAnimations(frames, {
    walk: [
      { frame: 'one', duration: 0.1 },
      { frame: 'two', duration: 0.2 },
    ],
  });
  const player = new AnimationPlayer(animations);
  player.play('walk');
  assert.equal(player.snapshot?.name, 'one');
  player.advance(0.1);
  assert.equal(player.snapshot?.name, 'two');
  assert.deepEqual(getSpriteBounds(player.snapshot!), {
    x: -2,
    y: -10,
    width: 16,
    height: 10,
  });
  assert.deepEqual(
    getSpriteBounds(player.snapshot!, { flipX: true, flipY: true }),
    { x: -14, y: 0, width: 16, height: 10 },
  );
  const grid = framesFromGrid({
    width: 16,
    height: 8,
    cellWidth: 8,
    cellHeight: 8,
  });
  assert.equal(grid.frames['1']?.source.x, 8);
  assert.equal(
    createAnimations(grid, { walk: { frames: [1, 0, 1], duration: 0.2 } }).clips
      .walk?.duration,
    0.6000000000000001,
  );
  assert.equal(
    framesFromGrid({
      width: 8,
      height: 8,
      cellWidth: 8,
      cellHeight: 8,
      sheet: 'custom',
    }).frames['0']?.parts?.[0]?.sheet,
    'custom',
  );
  assert.throws(() =>
    framesFromGrid({ width: 9, height: 8, cellWidth: 8, cellHeight: 8 }),
  );
  assert.throws(() =>
    framesFromGrid({ width: 8, height: 8, cellWidth: 0, cellHeight: 8 }),
  );
  assert.throws(() =>
    createAnimations({} as ReturnType<typeof createFrames>, {}),
  );
  const fallback = createFrames({
    sheets,
    frames: { default: { parts: [{ sheet: 'a', source: rect }] } },
  });
  assert.deepEqual(fallback.frames.default?.pivot, { x: 4, y: 8 });
});
void test('catalogue rejects missing, sparse, invalid and overflowing parts before playback', () => {
  const invalid: CatalogueFrameInput[] = [
    { parts: [] },
    { parts: Array<CatalogueFrameInput['parts'][number]>(1) },
    { parts: [{ sheet: 'absent', source: rect }] },
    { parts: [{ sheet: 'a', source: { ...rect, x: 20 } }] },
    { parts: [{ sheet: 'a', source: rect, x: NaN }] },
    { parts: [{ sheet: 'a', source: rect, y: Infinity }] },
    { parts: [{ sheet: 'a', source: rect }], pivot: { x: NaN, y: 0 } },
    {
      parts: [
        { sheet: 'a', source: rect, x: -1e308 },
        { sheet: 'a', source: rect, x: 1e308 },
      ],
    },
  ];
  for (const frame of invalid)
    assert.throws(() => createFrames({ sheets, frames: { bad: frame } }));
  assert.throws(() =>
    createFrames({ sheets: { bad: { width: 0, height: 1 } }, frames: {} }),
  );
});
class Bitmap {
  constructor(
    public width: number,
    public height: number,
  ) {}
}
void test('sprite and layer renderers select actual images per part; appearance swaps retain the shared clock', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'ImageBitmap');
  Object.defineProperty(globalThis, 'ImageBitmap', {
    value: Bitmap,
    configurable: true,
  });
  try {
    const images = {
      a: new Bitmap(16, 8) as ImageBitmap,
      b: new Bitmap(8, 16) as ImageBitmap,
    };
    const frames = catalogue(),
      animations = createAnimations(frames, {
        walk: [
          { frame: 'one', duration: 0.1 },
          { frame: 'two', duration: 0.2 },
        ],
      });
    validateSpriteImage(animations, images);
    assert.throws(
      () =>
        validateSpriteImage(animations, { a: {} as SpriteImage, b: images.b }),
      /Unsupported/,
    );
    assert.throws(
      () => validateSpriteImage(animations, images.a),
      /Multiple sheets/,
    );
    assert.throws(
      () => validateSpriteImage(animations, { a: images.a }),
      /missing/,
    );
    const sprite = new Sprite2D(animations, images, 'walk', {
      clock: 'manual',
    });
    sprite.advance(0.1);
    const calls: unknown[][] = [];
    const ctx = {
      save() {},
      restore() {},
      scale() {},
      drawImage(...args: unknown[]) {
        calls.push(args);
      },
    } as unknown as CanvasRenderingContext2D;
    drawSprite(ctx, images, sprite.player.snapshot!);
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.[0], images.b);
    assert.equal(calls[1]?.[0], images.a);
    const before = calls.length;
    assert.throws(() =>
      drawSprite(ctx, { a: images.a }, sprite.player.snapshot!),
    );
    assert.equal(calls.length, before);
    assert.throws(() =>
      getSpriteBounds({ ...sprite.player.snapshot!, parts: [] }),
    );
    const set = createLayerSet({
      timeline: animations,
      layers: [{ id: 'body', atlas: frames }],
    });
    const layered = new LayeredSprite2D(set, { body: images }, 'walk', {
      clock: 'manual',
    });
    layered.advance(0.1);
    const snapshot = layered.player.snapshot;
    layered.setAppearance(set, { body: images });
    assert.deepEqual(layered.player.snapshot, snapshot);
    const single = createAtlas({
      width: 16,
      height: 8,
      frames: { one: { source: rect } },
      clips: { walk: [{ frame: 'one', duration: 0.1 }] },
    });
    validateSpriteImage(single, images.a as SpriteImage);
    const grid = createAnimations(
      framesFromGrid({ width: 16, height: 8, cellWidth: 8, cellHeight: 8 }),
      { walk: { frames: [0, 1], duration: 0.1 } },
    );
    const simple = new Sprite2D(grid, images.a, 'walk');
    drawSprite(ctx, images.a, simple.player.snapshot!);
    sprite.dispose();
    layered.dispose();
    simple.dispose();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'ImageBitmap', previous);
    else Reflect.deleteProperty(globalThis, 'ImageBitmap');
  }
});

void test('multi-sheet appearance loading validates URLs first and owns each acquired image lease', async () => {
  const { loadLayeredAppearance } = await import('../src/sprites/index.js');
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'ImageBitmap');
  Object.defineProperty(globalThis, 'ImageBitmap', {
    value: Bitmap,
    configurable: true,
  });
  try {
    const frames = catalogue(),
      timeline = createAnimations(frames, {
        walk: { frames: ['one', 'two'], duration: 0.1 },
      }),
      set = createLayerSet({
        timeline,
        layers: [{ id: 'body', atlas: frames }],
      });
    let acquired = 0,
      released = 0;
    const assets = {
      acquireImage: async (url: string | URL) => {
        acquired++;
        return {
          image: new Bitmap(
            url === 'a' ? 16 : 8,
            url === 'a' ? 8 : 16,
          ) as ImageBitmap,
          dispose: () => {
            released++;
            return undefined;
          },
        };
      },
    };
    await assert.rejects(loadLayeredAppearance(assets, set, { body: 'a' }));
    assert.equal(acquired, 0);
    const lease = await loadLayeredAppearance(assets, set, {
      body: { a: 'a', b: 'b' },
    });
    assert.equal(acquired, 2);
    const sprite = new LayeredSprite2D(set, lease.images, 'walk');
    sprite.dispose();
    assert.equal(released, 0);
    lease.dispose();
    lease.dispose();
    assert.equal(released, 2);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'ImageBitmap', previous);
    else Reflect.deleteProperty(globalThis, 'ImageBitmap');
  }
});
