import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { Scene2D, Node2D, SpatialIndex } from '../src/index.js';
import {
  LayeredSprite2D,
  loadLayeredAppearance,
  createLayerSet,
  createAtlas,
  bindSpriteIndex,
  type LayerSet,
  type SpriteImage,
  type SpriteOptions,
} from '../src/sprites/index.js';
import {
  appearance,
  timeline,
  weaponAtlas,
} from '../examples/sprite-layers/fixture.js';
class Bitmap {
  closes = 0;
  constructor(
    public width = 64,
    public height = 32,
  ) {}
  close() {
    this.closes++;
  }
}
function setup(t: TestContext) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'ImageBitmap');
  Object.defineProperty(globalThis, 'ImageBitmap', {
    configurable: true,
    value: Bitmap,
  });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'ImageBitmap', old);
    else Reflect.deleteProperty(globalThis, 'ImageBitmap');
  });
  return {
    body: new Bitmap() as unknown as ImageBitmap,
    shirt: new Bitmap() as unknown as ImageBitmap,
    weapon: new Bitmap(48, 40) as unknown as ImageBitmap,
  };
}
function canvas() {
  const images: unknown[] = [];
  return {
    images,
    ctx: {
      save() {},
      restore() {},
      beginPath() {},
      transform() {},
      scale() {},
      strokeRect() {},
      fillRect() {},
      drawImage(image: unknown) {
        images.push(image);
      },
    } as unknown as CanvasRenderingContext2D,
  };
}
void test('one scene update drives all layers; multiple draws preserve clock, order and completion', (t) => {
  const images = setup(t),
    set = appearance(),
    scene = new Scene2D();
  let completed = 0;
  const sprite = new LayeredSprite2D(set, images, 'walk', {
    debugBounds: true,
    onComplete: () => {
      completed++;
    },
  });
  scene.root.add(sprite.node);
  const c = canvas();
  scene.draw(c.ctx, { dt: 0, time: 0 });
  assert.deepEqual(c.images, [images.weapon, images.body, images.shirt]);
  scene.update(0.25, { dt: 0.25, time: 0.25 });
  c.images.length = 0;
  scene.draw(c.ctx, { dt: 0, time: 0.25 });
  scene.draw(c.ctx, { dt: 0, time: 0.25 });
  assert.deepEqual(c.images, [
    images.body,
    images.shirt,
    images.weapon,
    images.body,
    images.shirt,
    images.weapon,
  ]);
  assert.equal(sprite.updates, 1);
  assert.equal(sprite.draws, 3);
  assert.equal(sprite.player.snapshot!.phase, 0.25);
  assert.throws(() => sprite.advance(1), /Scene owns/);
  sprite.player.play('walk', { mode: 'once' });
  scene.update(10, { dt: 10, time: 10 });
  sprite.setAppearance(appearance(true), images);
  scene.update(10, { dt: 10, time: 20 });
  assert.equal(completed, 1);
  scene.dispose();
  scene.dispose();
  assert.equal(sprite.player.status, 'disposed');
  assert.equal(sprite.snapshot, null);
  assert.equal(sprite.localBounds, null);
  assert.equal(sprite.worldBounds, null);
  assert.equal(sprite.layerAt({ x: 0, y: 0 }), null);
  assert.equal((images.body as unknown as Bitmap).closes, 0);
  assert.throws(() => sprite.setLayerVisible('body', false), /disposed/);
  assert.throws(() => sprite.setAppearance(set, images), /disposed/);
});
void test('appearance swaps preserve phase and pause; validation is atomic, copied maps and layer visibility are independent', (t) => {
  const images = setup(t),
    sprite = new LayeredSprite2D(appearance(), images, 'walk', {
      clock: 'manual',
    });
  sprite.advance(0.3);
  sprite.player.pause();
  sprite.player.setRate(2);
  const before = sprite.player.snapshot;
  const replacement = new Bitmap() as unknown as ImageBitmap;
  sprite.setLayerImage('shirt', replacement);
  const c = canvas();
  sprite.node.draw(c.ctx, { dt: 0, time: 0 });
  assert.equal(c.images[1], replacement);
  assert.deepEqual(sprite.player.snapshot, before && { ...before, rate: 2 });
  sprite.setLayerVisible('weapon', false);
  assert.equal(sprite.snapshot!.layers.length, 2);
  sprite.setAppearance(appearance(), images);
  assert.equal(sprite.snapshot!.layers.length, 2); // slot visibility survives replacement
  sprite.setLayerVisible('weapon', true);
  const alternate = createLayerSet({
    timeline,
    layers: [
      { id: 'body', atlas: timeline },
      { id: 'shirt', atlas: weaponAtlas, frames: { walk: ['low', 'high'] } },
    ],
  });
  sprite.setAppearance(alternate, { body: images.body, shirt: images.weapon });
  assert.equal(sprite.snapshot!.layers[1]!.frame.name, 'high');
  assert.equal(sprite.snapshot!.layers[1]!.frame.atlasWidth, 48);
  assert.deepEqual(sprite.player.snapshot, before);
  sprite.setAppearance(appearance(), images);
  const prior = sprite.snapshot;
  assert.throws(
    () =>
      sprite.setLayerImage('shirt', new Bitmap(1, 1) as unknown as SpriteImage),
    /dimensions/,
  );
  assert.deepEqual(sprite.snapshot, prior);
  assert.throws(() => sprite.setLayerVisible('unknown', true), /Unknown layer/);
  assert.throws(
    () => sprite.setLayerVisible('shirt', 1 as unknown as boolean),
    /boolean/,
  );
  assert.throws(
    () => sprite.setAppearance(appearance(), { body: images.body }),
    /exactly/,
  );
  assert.throws(
    () => sprite.setAppearance(appearance(), { ...images, extra: images.body }),
    /exactly/,
  );
  const other = createAtlas({
    width: 1,
    height: 1,
    frames: { a: { source: { x: 0, y: 0, width: 1, height: 1 } } },
    clips: { idle: [{ frame: 'a', duration: 1 }] },
  });
  assert.throws(
    () =>
      sprite.setAppearance(
        createLayerSet({
          timeline: other,
          layers: [{ id: 'a', atlas: other }],
        }),
        { a: images.body },
      ),
    /same timeline/,
  );
  images.shirt = new Bitmap(1, 1) as unknown as ImageBitmap;
  c.images.length = 0;
  sprite.node.draw(c.ctx, { dt: 0, time: 0 });
  assert.notEqual(c.images[1], images.shirt);
  sprite.setLayerVisible('weapon', false);
  sprite.setAppearance(
    createLayerSet({ timeline, layers: [{ id: 'body', atlas: timeline }] }),
    { body: images.body },
  );
  sprite.setAppearance(appearance(), { ...images, shirt: replacement });
  assert.equal(sprite.snapshot!.layers.length, 3); // removed slot does not retain stale visibility
  sprite.dispose();
  sprite.advance(1);
});
void test('topmost layer picking follows pivots, flips, transformed parents and visibility; index refreshes on frame changes', (t) => {
  const images = setup(t),
    scene = new Scene2D(),
    parent = scene.root.add(
      new Node2D({ x: 100, y: 50, rotation: 0.4, scaleX: 2, scaleY: 3 }),
    );
  const sprite = new LayeredSprite2D(appearance(), images, 'walk', {
    clock: 'manual',
  });
  parent.add(sprite.node);
  const point = sprite.node.localToWorld({ x: 0, y: -20 });
  assert.equal(sprite.layerAt(point), 'shirt');
  sprite.advance(0.25);
  assert.equal(sprite.layerAt(point), 'weapon');
  sprite.flips.flipX = true;
  sprite.flips.flipY = true;
  assert.equal(
    sprite.layerAt(sprite.node.localToWorld({ x: 0, y: 20 })),
    'weapon',
  );
  assert.ok(sprite.worldBounds);
  assert.equal(
    sprite.contains(sprite.node.localToWorld({ x: 500, y: 500 })),
    false,
  );
  parent.visible = false;
  assert.equal(sprite.layerAt(point), null);
  parent.visible = true;
  parent.scaleX = 0;
  assert.equal(sprite.worldBounds, null);
  assert.equal(sprite.layerAt(point), null);
  parent.scaleX = 2;
  const index = new SpatialIndex<LayeredSprite2D>(),
    membership = bindSpriteIndex(sprite, index, 'sprite');
  for (const id of ['body', 'shirt', 'weapon'])
    sprite.setLayerVisible(id, false);
  assert.equal(sprite.worldBounds, null);
  membership.refresh();
  sprite.setLayerVisible('body', true);
  membership.refresh();
  membership.refresh();
  scene.dispose();
  membership.refresh();
  membership.dispose();
});
void test('manual clock rejects invalid preparation and guards completion reentrancy without corrupting future playback', (t) => {
  const images = setup(t);
  assert.throws(() => new LayeredSprite2D({} as LayerSet, images, 'walk'));
  assert.throws(() => new LayeredSprite2D(appearance(), images, 'missing'));
  assert.throws(
    () =>
      new LayeredSprite2D(appearance(), images, 'walk', {
        clock: 'invalid',
      } as unknown as SpriteOptions),
    /owner/,
  );
  assert.throws(
    () =>
      new LayeredSprite2D(appearance(), images, 'walk', {
        debugBounds: 1,
      } as unknown as SpriteOptions),
    /boolean/,
  );
  let sprite: LayeredSprite2D;
  sprite = new LayeredSprite2D(appearance(), images, 'walk', {
    clock: 'manual',
    onComplete: () => {
      sprite.advance(0);
    },
  });
  const scene = new Scene2D();
  scene.root.add(sprite.node);
  scene.update(1, { dt: 1, time: 1 });
  assert.equal(sprite.updates, 0);
  sprite.player.play('walk', { mode: 'once' });
  assert.throws(() => sprite.advance(1), /recursively/);
  assert.equal(sprite.player.status, 'completed');
  sprite.player.play('walk');
  sprite.advance(0.1);
  assert.equal(sprite.player.snapshot!.phase, 0.1);
  scene.dispose();
});
void test('appearance loading validates before acquisition, releases partial and cancelled loads and owns exactly its leases', async (t) => {
  const images = setup(t),
    urls = { body: 'body', shirt: 'shirt', weapon: 'weapon' };
  let acquired = 0,
    released = 0;
  const assets = {
    acquireImage: async (url: string | URL) => {
      acquired++;
      return {
        image: images[String(url) as keyof typeof images],
        dispose: (): undefined => {
          released++;
        },
      };
    },
  };
  await assert.rejects(
    loadLayeredAppearance(assets, appearance(), { body: 'body' }),
    /exactly/,
  );
  await assert.rejects(
    loadLayeredAppearance(assets, appearance(), { ...urls, body: '' }),
    /nonempty/,
  );
  assert.equal(acquired, 0);
  const lease = await loadLayeredAppearance(assets, appearance(), urls);
  assert.equal(acquired, 3);
  assert.equal(released, 0);
  const sprite = new LayeredSprite2D(lease.set, lease.images, 'walk');
  sprite.dispose();
  assert.equal(released, 0);
  lease.dispose();
  lease.dispose();
  assert.equal(released, 3);
  images.shirt = new Bitmap(1, 1) as unknown as ImageBitmap;
  await assert.rejects(
    loadLayeredAppearance(assets, appearance(), urls),
    /dimensions/,
  );
  assert.equal(released, 5);
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(
    loadLayeredAppearance(assets, appearance(), urls, { signal: abort.signal }),
  );
  assert.equal(acquired, 5);
  const late = new AbortController();
  await assert.rejects(
    loadLayeredAppearance(
      {
        acquireImage: async () => {
          late.abort();
          return {
            image: images.body,
            dispose: (): undefined => {
              released++;
            },
          };
        },
      },
      appearance(),
      urls,
      { signal: late.signal },
    ),
  );
  assert.equal(released, 6);
  await assert.rejects(
    loadLayeredAppearance(
      {
        acquireImage: async () => {
          throw new Error('load failed');
        },
      },
      appearance(),
      urls,
    ),
    /load failed/,
  );
  await assert.rejects(
    loadLayeredAppearance(
      {
        acquireImage: async () => ({
          image: new Bitmap(1, 1) as unknown as ImageBitmap,
          dispose: (): undefined => {
            throw new Error('cleanup failed');
          },
        }),
      },
      appearance(),
      urls,
    ),
    /preparation and cleanup/,
  );
  let cleanups = 0;
  const cleanup = await loadLayeredAppearance(
    {
      acquireImage: async (url) => ({
        image:
          url === 'weapon'
            ? (new Bitmap(48, 40) as unknown as ImageBitmap)
            : images.body,
        dispose: (): undefined => {
          cleanups++;
          throw new Error('cleanup');
        },
      }),
    },
    appearance(),
    urls,
  );
  assert.throws(() => cleanup.dispose(), /cleanup failed/);
  assert.equal(cleanups, 3);
  cleanup.dispose();
  assert.equal(weaponAtlas.width, 48);
});
