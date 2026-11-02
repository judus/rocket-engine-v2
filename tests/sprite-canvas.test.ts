import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAtlas, AnimationPlayer } from '../src/sprites/index.js';
import {
  drawSprite,
  getSpriteBounds,
  validateSpriteImage,
} from '../src/sprites/canvas2d.js';
import type { DrawOptions, SpriteImage } from '../src/sprites/canvas2d.js';
import type { FrameSnapshot } from '../src/sprites/index.js';
class CanvasSource {
  width = 32;
  height = 16;
}
class ImageSource {
  width = 999;
  height = 999;
  naturalWidth = 32;
  naturalHeight = 16;
  complete = true;
}
class BitmapSource {
  width = 32;
  height = 16;
  closes = 0;
  close() {
    this.closes++;
    this.width = 0;
    this.height = 0;
  }
}
function withSources(run: () => void): void {
  const definitions = {
    HTMLCanvasElement: CanvasSource,
    HTMLImageElement: ImageSource,
    ImageBitmap: BitmapSource,
  };
  const previous = Object.entries(definitions).map(
    ([name]) =>
      [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
  );
  for (const [name, value] of Object.entries(definitions))
    Object.defineProperty(globalThis, name, { value, configurable: true });
  try {
    run();
  } finally {
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}
function fixture() {
  const atlas = createAtlas({
    width: 32,
    height: 16,
    frames: {
      a: {
        source: { x: 8, y: 0, width: 12, height: 16 },
        pivot: { x: 3, y: 11 },
      },
    },
    clips: { one: [{ frame: 'a', duration: 1 }] },
  });
  const p = new AnimationPlayer(atlas);
  p.play('one');
  const snapshot = p.snapshot;
  assert.ok(snapshot);
  return { p, snapshot, atlas };
}
function context(throwDraw = false) {
  const calls: unknown[][] = [];
  let depth = 0;
  const fake = {
    save() {
      depth++;
      calls.push(['save']);
    },
    restore() {
      depth--;
      calls.push(['restore']);
    },
    scale(x: number, y: number) {
      calls.push(['scale', x, y]);
    },
    drawImage(...args: unknown[]) {
      calls.push(['drawImage', ...args]);
      if (throwDraw) throw new Error('draw failed');
    },
  };
  return {
    ctx: fake as unknown as CanvasRenderingContext2D,
    calls,
    depth: () => depth,
  };
}
void test('source/destination rectangles and both origin flips match pure asymmetric bounds', () =>
  withSources(() => {
    const { snapshot } = fixture();
    const image = new CanvasSource() as unknown as SpriteImage;
    for (const flipX of [false, true])
      for (const flipY of [false, true]) {
        const c = context();
        drawSprite(c.ctx, image, snapshot, { flipX, flipY });
        assert.deepEqual(c.calls, [
          ['save'],
          ['scale', flipX ? -1 : 1, flipY ? -1 : 1],
          ['drawImage', image, 8, 0, 12, 16, -3, -11, 12, 16],
          ['restore'],
        ]);
        assert.deepEqual(getSpriteBounds(snapshot, { flipX, flipY }), {
          x: flipX ? -9 : -3,
          y: flipY ? -5 : -11,
          width: 12,
          height: 16,
        });
        assert.equal(c.depth(), 0);
        assert.ok(Object.isFrozen(getSpriteBounds(snapshot)));
      }
  }));
void test('uses intrinsic image dimensions; rejects unready/mismatched/unsupported/closed sources', () =>
  withSources(() => {
    const { snapshot } = fixture();
    const c = context();
    const image = new ImageSource();
    drawSprite(c.ctx, image as unknown as SpriteImage, snapshot); // display 999 != natural 32
    image.complete = false;
    assert.throws(
      () => drawSprite(c.ctx, image as unknown as SpriteImage, snapshot),
      /not ready/,
    );
    image.complete = true;
    image.naturalWidth = 0;
    assert.throws(
      () => drawSprite(c.ctx, image as unknown as SpriteImage, snapshot),
      /dimensions/,
    );
    const canvas = new CanvasSource();
    canvas.width = 31;
    assert.throws(
      () => drawSprite(c.ctx, canvas as unknown as SpriteImage, snapshot),
      /dimensions/,
    );
    assert.throws(
      () => drawSprite(c.ctx, {} as SpriteImage, snapshot),
      /Unsupported/,
    );
    const bitmap = new BitmapSource();
    drawSprite(c.ctx, bitmap, snapshot);
    bitmap.close();
    assert.throws(() => drawSprite(c.ctx, bitmap, snapshot), /dimensions/);
  }));
void test('validation precedes drawing; malformed geometry/options fail clearly', () =>
  withSources(() => {
    const { snapshot } = fixture(),
      c = context(),
      image = new CanvasSource() as unknown as SpriteImage;
    for (const frame of [
      null,
      { ...snapshot, atlasWidth: 0 },
      { ...snapshot, source: { ...snapshot.source, x: 31 } },
      { ...snapshot, pivot: { x: NaN, y: 0 } },
      { ...snapshot, bounds: { ...snapshot.bounds, x: 1 } },
    ]) {
      assert.throws(() => drawSprite(c.ctx, image, frame as FrameSnapshot));
    }
    for (const options of [{ flipX: 1 }, { flipY: 'yes' }, null]) {
      assert.throws(() =>
        drawSprite(c.ctx, image, snapshot, options as unknown as DrawOptions),
      );
      assert.throws(() =>
        getSpriteBounds(snapshot, options as unknown as DrawOptions),
      );
    }
    assert.deepEqual(c.calls, []);
  }));
void test('restores context after draw failure without closing borrowed image', () =>
  withSources(() => {
    const { snapshot } = fixture(),
      c = context(true),
      bitmap = new BitmapSource();
    assert.throws(() => drawSprite(c.ctx, bitmap, snapshot), /draw failed/);
    assert.equal(c.depth(), 0);
    assert.deepEqual(c.calls.at(-1), ['restore']);
    assert.equal(bitmap.closes, 0);
  }));
void test('repeated drawing cannot advance either shared-image player or release image', () =>
  withSources(() => {
    const { p, snapshot, atlas } = fixture();
    const other = new AnimationPlayer(atlas);
    other.play('one');
    other.advance(0.25);
    const otherBefore = other.snapshot;
    const bitmap = new BitmapSource();
    const c = context();
    const before = p.snapshot;
    for (let i = 0; i < 100; i++) drawSprite(c.ctx, bitmap, snapshot);
    assert.deepEqual(p.snapshot, before);
    assert.deepEqual(other.snapshot, otherBefore);
    assert.equal(bitmap.closes, 0);
    p.dispose();
    assert.equal(bitmap.closes, 0);
  }));

void test('preparation validator shares readiness rules and cannot confer permanent image validity', () =>
  withSources(() => {
    const { p, atlas, snapshot } = fixture();
    const before = p.snapshot;
    const canvas = new CanvasSource(),
      image = new ImageSource(),
      bitmap = new BitmapSource();
    for (const source of [canvas, image, bitmap])
      validateSpriteImage(atlas, source as unknown as SpriteImage);
    assert.deepEqual(p.snapshot, before);
    assert.equal(bitmap.closes, 0);
    assert.throws(
      () => validateSpriteImage({ ...atlas }, canvas as unknown as SpriteImage),
      TypeError,
    );
    assert.throws(
      () => validateSpriteImage(atlas, {} as SpriteImage),
      TypeError,
    );
    image.complete = false;
    assert.throws(
      () => validateSpriteImage(atlas, image as unknown as SpriteImage),
      RangeError,
    );
    image.complete = true;
    image.naturalWidth = 0;
    assert.throws(
      () => validateSpriteImage(atlas, image as unknown as SpriteImage),
      RangeError,
    );
    canvas.width = 0;
    assert.throws(
      () => validateSpriteImage(atlas, canvas as unknown as SpriteImage),
      RangeError,
    );
    canvas.width = 31;
    assert.throws(
      () => validateSpriteImage(atlas, canvas as unknown as SpriteImage),
      RangeError,
    );
    canvas.width = 32;
    validateSpriteImage(atlas, canvas as unknown as SpriteImage);
    canvas.width = 31;
    assert.throws(
      () =>
        drawSprite(context().ctx, canvas as unknown as SpriteImage, snapshot),
      RangeError,
    );
    validateSpriteImage(atlas, bitmap);
    bitmap.close();
    assert.throws(() => validateSpriteImage(atlas, bitmap), RangeError);
    assert.throws(
      () => drawSprite(context().ctx, bitmap, snapshot),
      RangeError,
    );
    assert.deepEqual(p.snapshot, before);
    assert.equal(bitmap.closes, 1);
    p.dispose();
  }));
