import {
  Shape2D,
  shapeBounds,
  shapesOverlap,
  sweepShape,
  type Convex,
} from '../physics/2d/Shape2D.js';
import {
  polygon,
  overlapsPolygon,
  sweepPolygon,
  crossesPolygon,
  type Polygon,
} from '../physics/2d/polygon.js';
import { sweepPointAabb } from '../projectiles/index.js';
import { position2DWriter } from '../Node2D.js';
import type { Behavior, Node2D } from '../Node2D.js';

export interface Rectangle {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
function rectangle(value: Rectangle): Readonly<Rectangle> {
  if (
    ![
      value.x,
      value.y,
      value.width,
      value.height,
      value.x + value.width,
      value.y + value.height,
    ].every(Number.isFinite) ||
    value.width <= 0 ||
    value.height <= 0
  )
    throw new RangeError(
      'Rectangle must have finite coordinates and positive dimensions',
    );
  return Object.freeze({ ...value });
}
/** Shared kinematic world calculation. Bodies call it on Rocket's fixed clock; it owns no clock or registry. */
export class TopDownWorld {
  readonly bounds: Readonly<Rectangle>;
  readonly obstacles: readonly Readonly<Rectangle>[];
  readonly polygons: readonly Polygon[];
  readonly #pieces: readonly Convex[];
  readonly colliders: readonly TopDownCollider[];
  readonly #shapes: readonly Shape2D[];
  constructor({
    bounds,
    obstacles,
    polygons = [],
    colliders = [],
  }: {
    bounds: Rectangle;
    obstacles: readonly Rectangle[];
    polygons?: readonly Polygon[];
    /** Live obstacle transforms; exclude the body being solved. Stable scene order gives deterministic kinematic priority. */
    colliders?: readonly TopDownCollider[];
  }) {
    this.colliders = Object.freeze([...colliders]);
    this.#shapes = colliders.map(
      (c) =>
        new Shape2D({
          rings: c.rings ?? [
            [
              { x: 0, y: 0 },
              { x: c.width, y: 0 },
              { x: c.width, y: c.height },
              { x: 0, y: c.height },
            ],
          ],
        }),
    );
    this.bounds = rectangle(bounds);
    this.obstacles = Object.freeze(obstacles.map(rectangle));
    this.polygons = Object.freeze(polygons.map(polygon));
    this.#pieces = Object.freeze([
      ...this.obstacles.map((r) =>
        Object.freeze([
          { x: r.x, y: r.y },
          { x: r.x + r.width, y: r.y },
          { x: r.x + r.width, y: r.y + r.height },
          { x: r.x, y: r.y + r.height },
        ]),
      ),
      ...this.polygons.flatMap((p) => new Shape2D(p).pieces),
    ]);
  }
  #obstaclePieces(): readonly Convex[] {
    return [
      ...this.#pieces,
      ...this.colliders.flatMap((c, i) =>
        c.node.disposed ? [] : this.#shapes[i]!.worldPieces(c.node),
      ),
    ];
  }
  /** Engine-owned prepared geometry; TopDownBody supplies its transformed convex pieces. */
  validateShape(pieces: readonly Convex[]): void {
    const box = shapeBounds(pieces),
      b = this.bounds;
    if (
      box.minX < b.x - 1e-8 ||
      box.minY < b.y - 1e-8 ||
      box.maxX > b.x + b.width + 1e-8 ||
      box.maxY > b.y + b.height + 1e-8
    )
      throw new RangeError('Body spawn must fit world bounds');
    if (shapesOverlap(pieces, this.#obstaclePieces()))
      throw new Error('Body spawn overlaps an obstacle');
  }
  /** Continuous polygon translation with the same X-then-Y sliding contract as rectangles. */
  solveShape(
    pieces: readonly Convex[],
    vx: number,
    vy: number,
    dt: number,
  ): { x: number; y: number } {
    const box = shapeBounds(pieces),
      b = this.bounds,
      obstacles = this.#obstaclePieces();
    let x = Math.max(
      b.x - box.minX,
      Math.min(b.x + b.width - box.maxX, vx * dt),
    );
    x *= sweepShape(pieces, obstacles, { x: 0, y: 0 }, { x, y: 0 });
    let y = Math.max(
      b.y - box.minY,
      Math.min(b.y + b.height - box.maxY, vy * dt),
    );
    y *= sweepShape(pieces, obstacles, { x, y: 0 }, { x: 0, y });
    return { x, y };
  }
  canReach(
    from: { x: number; y: number },
    to: { x: number; y: number },
  ): boolean {
    return (
      !this.colliders
        .flatMap((c, i) =>
          c.node.disposed ? [] : this.#shapes[i]!.worldPieces(c.node),
        )
        .some((ring) => crossesPolygon({ rings: [ring] }, from, to)) &&
      !this.polygons.some((p) => crossesPolygon(p, from, to)) &&
      !this.obstacles.some(
        (p) =>
          sweepPointAabb(from, to, {
            minX: p.x,
            minY: p.y,
            maxX: p.x + p.width,
            maxY: p.y + p.height,
          }) !== null,
      )
    );
  }
  validateSpawn(
    node: { x: number; y: number },
    width: number,
    height: number,
  ): void {
    const b = this.bounds;
    if (
      ![node.x, node.y, width, height].every(Number.isFinite) ||
      width <= 0 ||
      height <= 0
    )
      throw new RangeError(
        'Body requires a live finite spawn and positive size',
      );
    if (
      node.x - width / 2 < b.x ||
      node.x + width / 2 > b.x + b.width ||
      node.y - height / 2 < b.y ||
      node.y + height / 2 > b.y + b.height
    )
      throw new RangeError('Body spawn must fit world bounds');
    if (this.colliders.length) {
      this.validateShape([
        [
          { x: node.x - width / 2, y: node.y - height / 2 },
          { x: node.x + width / 2, y: node.y - height / 2 },
          { x: node.x + width / 2, y: node.y + height / 2 },
          { x: node.x - width / 2, y: node.y + height / 2 },
        ],
      ]);
      return;
    }
    if (
      this.polygons.some((p) => overlapsPolygon(p, node, width, height)) ||
      this.obstacles.some(
        (p) =>
          node.x + width / 2 > p.x &&
          node.x - width / 2 < p.x + p.width &&
          node.y + height / 2 > p.y &&
          node.y - height / 2 < p.y + p.height,
      )
    )
      throw new Error('Body spawn overlaps an obstacle');
  }
  /** Axis-separated swept AABB movement, with deterministic X-then-Y sliding. */
  solve(
    node: { x: number; y: number },
    width: number,
    height: number,
    vx: number,
    vy: number,
    dt: number,
  ): void {
    if (this.colliders.length) {
      const delta = this.solveShape(
        [
          [
            { x: node.x - width / 2, y: node.y - height / 2 },
            { x: node.x + width / 2, y: node.y - height / 2 },
            { x: node.x + width / 2, y: node.y + height / 2 },
            { x: node.x - width / 2, y: node.y + height / 2 },
          ],
        ],
        vx,
        vy,
        dt,
      );
      node.x += delta.x;
      node.y += delta.y;
      return;
    }
    const b = this.bounds,
      hw = width / 2,
      hh = height / 2;
    const oldX = node.x,
      oldY = node.y;
    let x = Math.max(b.x + hw, Math.min(b.x + b.width - hw, oldX + vx * dt));
    for (const p of this.obstacles) {
      if (oldY + hh <= p.y || oldY - hh >= p.y + p.height) continue;
      if (vx > 0 && oldX + hw <= p.x && x + hw > p.x) x = Math.min(x, p.x - hw);
      if (vx < 0 && oldX - hw >= p.x + p.width && x - hw < p.x + p.width)
        x = Math.max(x, p.x + p.width + hw);
    }
    const dx = x - oldX;
    let tx = 1;
    for (const p of this.polygons)
      tx = Math.min(tx, sweepPolygon(p, node, { x: dx, y: 0 }, width, height));
    if (tx < 1) x = oldX + dx * tx;
    let y = Math.max(b.y + hh, Math.min(b.y + b.height - hh, oldY + vy * dt));
    for (const p of this.obstacles) {
      if (x + hw <= p.x || x - hw >= p.x + p.width) continue;
      if (vy > 0 && oldY + hh <= p.y && y + hh > p.y) y = Math.min(y, p.y - hh);
      if (vy < 0 && oldY - hh >= p.y + p.height && y - hh < p.y + p.height)
        y = Math.max(y, p.y + p.height + hh);
    }
    const dy = y - oldY;
    let ty = 1;
    for (const p of this.polygons)
      ty = Math.min(
        ty,
        sweepPolygon(p, { x, y: oldY }, { x: 0, y: dy }, width, height),
      );
    if (ty < 1) y = oldY + dy * ty;
    node.x = x;
    node.y = y;
  }
}

/** Geometry belongs to the collider; the body only references it. */
export interface TopDownCollider {
  /** Local polygon outline and optional holes; absence retains the rectangle path. Ellipses use polygon rings. */
  readonly rings?: Polygon['rings'] | undefined;
  readonly node: Node2D;
  readonly width: number;
  readonly height: number;
}

/** World-space kinematic body (axis-aligned rectangle or transformed polygon). The collider must be a descendant of its owner. */
export class TopDownBody implements Behavior {
  readonly writes = [position2DWriter];
  readonly fixedOrder = 0;
  readonly collider: TopDownCollider;
  readonly world: TopDownWorld;
  readonly #shape: Shape2D | null;
  #owner: Node2D | null = null;
  #retired = false;
  #vx = 0;
  #vy = 0;
  #steps = 0;
  constructor({
    collider,
    world,
  }: {
    collider: TopDownCollider;
    world: TopDownWorld;
  }) {
    if (
      ![collider.width, collider.height].every(
        (n) => Number.isFinite(n) && n > 0,
      )
    )
      throw new RangeError('Body dimensions must be positive and finite');
    this.#shape =
      collider.rings || world.colliders.length
        ? new Shape2D({
            rings: collider.rings ?? [
              [
                { x: 0, y: 0 },
                { x: collider.width, y: 0 },
                { x: collider.width, y: collider.height },
                { x: 0, y: collider.height },
              ],
            ],
          })
        : null;
    this.collider = collider;
    this.world = world;
  }
  get steps() {
    return this.#steps;
  }
  onAttach(node: Node2D): undefined {
    if (this.#owner || this.#retired)
      throw new Error('Body already attached or retired');
    this.#validateCollider(node);
    if (this.#shape)
      this.world.validateShape(this.#shape.worldPieces(this.collider.node));
    else {
      const bounds = this.#bounds(node);
      this.world.validateSpawn(bounds, bounds.width, bounds.height);
    }
    this.#owner = node;
  }
  assertOwner(node: Node2D): void {
    this.#assertLive();
    if (this.#owner !== node) throw new Error('Body owner mismatch');
  }
  setVelocity(x: number, y: number): void {
    this.#assertLive();
    if (![x, y].every(Number.isFinite))
      throw new RangeError('Velocity must be finite');
    this.#vx = x;
    this.#vy = y;
  }
  fixedUpdate(dt: number): undefined {
    this.#assertLive();
    if (!Number.isFinite(dt) || dt < 0)
      throw new RangeError('Body timestep must be finite and non-negative');
    const owner = this.#owner!;
    this.#validateCollider(owner);
    if (this.#shape) {
      const pieces = this.#shape.worldPieces(this.collider.node);
      this.world.validateShape(pieces);
      const delta = this.world.solveShape(pieces, this.#vx, this.#vy, dt);
      const position = owner.localToWorld({ x: 0, y: 0 });
      const target = { x: position.x + delta.x, y: position.y + delta.y };
      const local = owner.parent ? owner.parent.worldToLocal(target) : target;
      owner.x = local.x;
      owner.y = local.y;
      this.#steps++;
      return;
    }
    const bounds = this.#bounds(owner);
    const oldX = bounds.x,
      oldY = bounds.y;
    this.world.validateSpawn(bounds, bounds.width, bounds.height);
    this.world.solve(
      bounds,
      bounds.width,
      bounds.height,
      this.#vx,
      this.#vy,
      dt,
    );
    const position = owner.localToWorld({ x: 0, y: 0 });
    // Preserve the collider offset without adding and subtracting the owner position.
    const target = {
      x: bounds.x - (oldX - position.x),
      y: bounds.y - (oldY - position.y),
    };
    const local = owner.parent ? owner.parent.worldToLocal(target) : target;
    owner.x = local.x;
    owner.y = local.y;
    this.#steps++;
  }
  dispose(): undefined {
    this.#retired = true;
    this.#owner = null;
    this.#vx = this.#vy = 0;
  }
  #bounds(owner: Node2D): {
    x: number;
    y: number;
    width: number;
    height: number;
  } {
    const { node, width, height } = this.collider;
    this.#validateCollider(owner);
    const a = node.localToWorld({ x: 0, y: 0 });
    const b = node.localToWorld({ x: width, y: 0 });
    const c = node.localToWorld({ x: 0, y: height });
    if (Math.abs(b.y - a.y) > 1e-8 || Math.abs(c.x - a.x) > 1e-8)
      throw new Error('Top-down colliders must be axis-aligned');
    const w = Math.abs(b.x - a.x),
      h = Math.abs(c.y - a.y);
    rectangle({ x: a.x, y: a.y, width: w, height: h });
    const center = node.localToWorld({ x: width / 2, y: height / 2 });
    return { ...center, width: w, height: h };
  }
  #validateCollider(owner: Node2D): void {
    const { node } = this.collider;
    if (node.disposed) throw new Error('Collider is disposed');
    let ancestor = node.parent;
    while (ancestor && ancestor !== owner) ancestor = ancestor.parent;
    if (!ancestor)
      throw new Error('Collider must be a descendant of the body owner');
  }
  #assertLive(): void {
    if (this.#retired || !this.#owner || this.#owner.disposed)
      throw new Error('Body is detached or retired');
  }
}
