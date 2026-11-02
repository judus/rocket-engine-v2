import test from 'node:test';
import assert from 'node:assert/strict';
import { Node2D, ImageRegion2D } from '../src/index.js';
import type { ChildDrawOrder, ImageRegionOptions } from '../src/index.js';
const frame = { dt: 1, time: 1 };
function context() {
  const draws: unknown[][] = [];
  const stack: boolean[] = [];
  const ctx = {
    canvas: { width: 1024, height: 1024 },
    getTransform() {
      return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    },
    imageSmoothingEnabled: true,
    save() {
      stack.push(this.imageSmoothingEnabled);
    },
    restore() {
      this.imageSmoothingEnabled = stack.pop()!;
    },
    transform() {},
    beginPath() {},
    drawImage(...args: unknown[]) {
      draws.push([this.imageSmoothingEnabled, ...args]);
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, draws };
}
void test('Y drawing is stable, live, and independent of ownership and behavior order', () => {
  const calls: string[] = [];
  const root = new Node2D();
  assert.equal(root.childDrawOrder, 'insertion');
  assert.equal(root.visible, true);
  const nodes = ['a', 'b', 'c'].map((id, i) => {
    const node = root.add(
      new Node2D({
        y: [20, 10, 10][i]!,
        draw() {
          calls.push(id);
        },
      }),
    );
    node.attach({
      update() {
        calls.push(id);
      },
      dispose() {
        calls.push(id);
      },
    });
    return node;
  });
  const { ctx } = context();
  root.draw(ctx, frame);
  assert.deepEqual(calls.splice(0), ['a', 'b', 'c']);
  root.childDrawOrder = 'y';
  assert.equal(root.childDrawOrder, 'y');
  root.draw(ctx, frame);
  assert.deepEqual(calls.splice(0), ['b', 'c', 'a']);
  nodes[0]!.y = 0;
  root.draw(ctx, frame);
  assert.deepEqual(calls.splice(0), ['a', 'b', 'c']);
  assert.deepEqual(root.children, nodes);
  nodes[0]!.y = 30;
  root.update(1, frame);
  assert.deepEqual(calls.splice(0), ['a', 'b', 'c']);
  root.childDrawOrder = 'insertion';
  root.draw(ctx, frame);
  assert.deepEqual(calls.splice(0), ['a', 'b', 'c']);
  root.dispose();
  assert.deepEqual(calls, ['c', 'b', 'a']);
});
void test('visibility hides descendants but preserves fixed updates and resources', () => {
  const root = new Node2D({ visible: false, childDrawOrder: 'y' });
  assert.equal(root.visible, false);
  let draws = 0,
    updates = 0,
    disposed = 0;
  const child = root.add(
    new Node2D({
      draw() {
        draws++;
      },
    }),
  );
  child.attach({
    fixedUpdate() {
      updates++;
    },
    dispose() {
      disposed++;
    },
  });
  const { ctx } = context();
  root.draw(ctx, frame);
  root.fixedUpdate(1, { dt: 1, time: 1, tick: 1 });
  assert.equal(draws, 0);
  assert.equal(updates, 1);
  assert.equal(child.parent, root);
  assert.equal(disposed, 0);
  root.visible = true;
  root.draw(ctx, frame);
  assert.equal(draws, 1);
  root.dispose();
  root.draw(ctx, frame);
  assert.equal(disposed, 1);
  assert.equal(draws, 1);
});
void test('draw ordering stays local to direct children and keeps nested composition order', () => {
  const calls: string[] = [];
  const root = new Node2D({ childDrawOrder: 'y' });
  const group = root.add(new Node2D({ y: 20 }));
  group.add(
    new Node2D({
      y: -100,
      draw() {
        calls.push('nested-a');
      },
    }),
  );
  group.add(
    new Node2D({
      y: -200,
      draw() {
        calls.push('nested-b');
      },
    }),
  );
  root.add(
    new Node2D({
      y: 10,
      draw() {
        calls.push('sibling');
      },
    }),
  );
  root.draw(context().ctx, frame);
  assert.deepEqual(calls, ['sibling', 'nested-a', 'nested-b']);
  root.dispose();
});
void test('invalid policies fail before draw and policy mutations during drawing reject', () => {
  assert.throws(
    () => new Node2D({ visible: 1 as unknown as boolean }),
    /boolean/,
  );
  assert.throws(
    () => new Node2D({ childDrawOrder: 'bad' as ChildDrawOrder }),
    /childDrawOrder/,
  );
  let draws = 0;
  const root = new Node2D({
    childDrawOrder: 'y',
    draw() {
      draws++;
    },
  });
  root.add(new Node2D({ y: NaN }));
  assert.throws(() => root.draw(context().ctx, frame), /finite/);
  assert.equal(draws, 0);
  root.dispose();
  const node = new Node2D({
    draw() {
      assert.throws(() => {
        this.visible = false;
      }, /during drawing/);
      assert.throws(() => {
        this.childDrawOrder = 'y';
      }, /during drawing/);
    },
  });
  node.draw(context().ctx, frame);
  node.dispose();
});
function regionOptions(): ImageRegionOptions {
  return {
    image: {
      width: 64,
      height: 32,
      close() {
        throw new Error('borrowed image closed');
      },
    } as ImageBitmap,
    source: { x: 8, y: 4, width: 16, height: 16 },
    destination: { x: -12, y: -20, width: 32, height: 32 },
  };
}
void test('image regions preserve source pixels, local padding, sampling and borrowed lifetime', () => {
  const options = regionOptions();
  const region = new ImageRegion2D({ ...options, x: 100, scaleX: -1 });
  // External rectangle mutation must not change the loaded region.
  (options.source as { x: number }).x = 20;
  const { ctx, draws } = context();
  region.draw(ctx, frame);
  assert.deepEqual(draws, [
    [false, options.image, 8, 4, 16, 16, -12, -20, 32, 32],
  ]);
  assert.equal(ctx.imageSmoothingEnabled, true);
  assert.deepEqual(region.localToWorld({ x: -12, y: -20 }), { x: 112, y: -20 });
  region.dispose();
  region.draw(ctx, frame);
  assert.equal(draws.length, 1);
  const linear = new ImageRegion2D({ ...regionOptions(), sampling: 'linear' });
  linear.draw(ctx, frame);
  assert.equal(draws[1]![0], true);
  linear.dispose();
});
void test('image region boundaries reject invalid dimensions, bounds and sampling', () => {
  const base = regionOptions();
  for (const source of [
    { x: 0, y: 0, width: 0, height: 1 },
    { x: -1, y: 0, width: 1, height: 1 },
    { x: 0, y: -1, width: 1, height: 1 },
    { x: 63, y: 0, width: 2, height: 1 },
    { x: 0, y: 31, width: 1, height: 2 },
    { x: Infinity, y: 0, width: 1, height: 1 },
  ])
    assert.throws(() => new ImageRegion2D({ ...base, source }), /rectangle/);
  assert.throws(
    () =>
      new ImageRegion2D({
        ...base,
        destination: { x: 0, y: 0, width: 1, height: -1 },
      }),
    /Destination/,
  );
  for (const [width, height] of [
    [0, 1],
    [1, 0],
    [NaN, 1],
    [1, Infinity],
  ]) {
    assert.throws(
      () =>
        new ImageRegion2D({ ...base, image: { width, height } as ImageBitmap }),
      /bitmap/,
    );
  }
  assert.throws(
    () => new ImageRegion2D({ ...base, sampling: 'bad' as 'nearest' }),
    /sampling/,
  );
});

void test('bitmap regions cull offscreen, respect camera/mirror/rotation and allow effects to opt out', () => {
  const { ctx, draws } = context();
  const region = new ImageRegion2D(regionOptions());
  const matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  ctx.getTransform = () => matrix as DOMMatrix;
  region.draw(ctx, frame);
  assert.equal(draws.length, 1);
  matrix.e = 1100;
  region.draw(ctx, frame);
  assert.equal(draws.length, 1);
  matrix.e = 0;
  matrix.f = 1100;
  region.draw(ctx, frame);
  assert.equal(draws.length, 1);
  matrix.f = 0;
  matrix.e = -100;
  region.draw(ctx, frame);
  assert.equal(draws.length, 1);
  matrix.e = 0;
  matrix.f = -100;
  region.draw(ctx, frame);
  assert.equal(draws.length, 1);
  Object.assign(matrix, { a: 0, b: 2, c: -2, d: 0, e: 20, f: 20 });
  region.draw(ctx, frame);
  assert.equal(draws.length, 2);
  Object.assign(matrix, { a: -1, b: 0, c: 0, d: 1, e: 20, f: 20 });
  region.draw(ctx, frame);
  assert.equal(draws.length, 3);
  matrix.a = 0;
  region.draw(ctx, frame);
  assert.equal(draws.length, 3);
  const unculled = new ImageRegion2D({ ...regionOptions(), cull: false });
  unculled.draw(ctx, frame);
  assert.equal(draws.length, 4);
  assert.throws(
    () =>
      new ImageRegion2D({ ...regionOptions(), cull: 1 as unknown as boolean }),
    /boolean/,
  );
  region.dispose();
  unculled.dispose();
});
