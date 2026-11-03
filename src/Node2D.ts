import { NodeProperties, type NodePropertyValue } from './NodeProperties.js';
import type { Frame, FixedFrame, Point, Matrix2D } from './types.js';
import { assertSynchronous, invokeSynchronous } from './synchronous.js';

const hosts = new WeakSet<object>();
const roots = new WeakSet<Node2D>();
const drawing = new WeakSet<Node2D>();
const attaching = new WeakSet<Node2D>();
export function assertTreeMutable(node: Node2D) {
  if (node.disposed) throw new Error('Node is disposed');
  for (let n: Node2D | null = node; n; n = n.parent)
    if (drawing.has(n) || attaching.has(n))
      throw new Error(
        'Cannot change tree during drawing or capability attachment',
      );
}
export function withTreeDrawing<T>(node: Node2D, callback: () => T): T {
  const alreadyDrawing = drawing.has(node);
  drawing.add(node);
  try {
    return callback();
  } finally {
    if (!alreadyDrawing) drawing.delete(node);
  }
}
export function claimRoot(node: Node2D) {
  if (node.parent || node.disposed || roots.has(node))
    throw new Error('Root already owned or disposed');
  roots.add(node);
}

/** A capability may claim exclusive write access to a shared state channel. */
export const position2DWriter = Symbol('position2DWriter');
interface Attachment {
  readonly order: number;
  readonly requires: readonly Behavior[];
  readonly writes: readonly symbol[];
}
export interface Behavior {
  readonly fixedOrder?: number;
  readonly requires?: readonly Behavior[];
  readonly writes?: readonly symbol[];
  /** Validate/acquire non-tree capabilities while structural mutation is locked. */
  onAttach?(node: Node2D): undefined;
  /** Runs after registration and unlocking. May create child nodes or attach behaviors.
   * If it throws, this attachment is removed and dispose is called to release resources.
   */
  onAttached?(node: Node2D): undefined;
  fixedUpdate?(dt: number, frame: FixedFrame, node: Node2D): undefined;
  update?(dt: number, frame: Frame, node: Node2D): undefined;
  dispose?(node: Node2D): undefined;
}
export interface NodeOptions {
  /** Human-readable path segment; unnamed engine internals are omitted from named lookup. */
  name?: string;
  /** Explicit stable lookup name, resolved within the nearest lookupScope root. */
  uniqueName?: string | undefined;
  /** Starts an independent unique-name namespace, e.g. a composition instance. */
  lookupScope?: boolean;
  properties?: Readonly<Record<string, NodePropertyValue>> | undefined;
  visible?: boolean;
  childDrawOrder?: ChildDrawOrder;
  x?: number;
  y?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  draw?: (
    this: Node2D,
    ctx: CanvasRenderingContext2D,
    frame: Frame,
  ) => undefined;
}
export type NodeClass<T extends Node2D> = abstract new (...args: never[]) => T;
export type ChildDrawOrder = 'insertion' | 'y';
interface Entry {
  node: Node2D;
  revision: number;
  behaviors: [Behavior, Attachment][];
}

/** Local transforms, exclusive child ownership, and synchronous behaviors. */
export class Node2D {
  #name = '';
  #uniqueName = '';
  readonly lookupScope: boolean;
  readonly properties: NodeProperties;
  #parent: Node2D | null = null;
  #children = new Set<Node2D>();
  #behaviors = new Map<Behavior, Attachment>();
  #disposed = false;
  #revision = 0;
  #draw: NodeOptions['draw'];
  #visible = true;
  #childDrawOrder: ChildDrawOrder = 'insertion';
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;

  constructor({
    name = '',
    uniqueName = '',
    lookupScope = false,
    properties,
    x = 0,
    y = 0,
    rotation = 0,
    scaleX = 1,
    scaleY = 1,
    draw,
    visible = true,
    childDrawOrder = 'insertion',
  }: NodeOptions = {}) {
    this.name = name;
    this.uniqueName = uniqueName;
    this.lookupScope = lookupScope;
    this.properties = new NodeProperties(properties);
    this.x = x;
    this.y = y;
    this.rotation = rotation;
    this.scaleX = scaleX;
    this.scaleY = scaleY;
    assertSynchronous(draw, 'node.draw');
    this.#draw = draw;
    this.visible = visible;
    this.childDrawOrder = childDrawOrder;
  }
  get name(): string {
    return this.#name;
  }
  set name(value: string) {
    this.#assertMutable();
    if (
      typeof value !== 'string' ||
      value.length > 160 ||
      value === '.' ||
      value === '..'
    )
      throw new Error('Invalid node name');
    this.#name = value;
  }
  get uniqueName(): string {
    return this.#uniqueName;
  }
  set uniqueName(value: string) {
    this.#assertMutable();
    if (
      typeof value !== 'string' ||
      (value !== '' && !/^[A-Za-z_][A-Za-z0-9_-]{0,159}$/.test(value))
    )
      throw new Error('Invalid unique node name');
    this.#uniqueName = value;
  }
  /** Relative named path, with . and ..; encode path segments containing / with encodeURIComponent.
   * Missing node returns undefined. Ambiguous names, malformed paths and wrong types throw.
   */
  getNode<T extends Node2D = Node2D>(
    path: string,
    type?: NodeClass<T>,
  ): T | undefined {
    if (
      !path ||
      path.startsWith('/') ||
      path.endsWith('/') ||
      path.includes('//')
    )
      throw new Error(`Invalid relative node path: ${path}`);
    let node: Node2D | undefined = this;
    for (const part of path.split('/')) {
      const segment = decodeURIComponent(part);
      if (!node) break;
      if (segment === '.') continue;
      if (segment === '..') {
        node = node.parent ?? undefined;
        continue;
      }
      const matches: Node2D[] = node.children.filter(
        (child) => child.name === segment,
      );
      if (matches.length > 1) throw new Error(`Ambiguous node path: ${path}`);
      node = matches[0];
    }
    return this.#typed(node, type, path);
  }
  /** Required relative lookup. Fails clearly instead of silently returning an absent node. */
  requireNode<T extends Node2D = Node2D>(path: string, type?: NodeClass<T>): T {
    const node = this.getNode(path, type);
    if (!node) throw new Error(`Missing node at path: ${path}`);
    return node;
  }
  /** Descendant snapshot in pre-order insertion/tree order, excluding this node.
   * Optional class filtering uses instanceof. Use ordinary Array.filter for custom data.
   */
  descendants<T extends Node2D = Node2D>(type?: NodeClass<T>): T[] {
    const result: T[] = [];
    const visit = (node: Node2D) => {
      for (const child of node.children) {
        if (!type || child instanceof type) result.push(child as T);
        visit(child);
      }
    };
    visit(this);
    return result;
  }
  /** Lookup by explicit uniqueName inside the nearest scope (or topmost ancestor).
   * Includes the scope root; excludes nested scopes and their contents. Never global.
   */
  getUniqueNode<T extends Node2D = Node2D>(
    name: string,
    type?: NodeClass<T>,
  ): T | undefined {
    if (!/^[A-Za-z_][A-Za-z0-9_-]{0,159}$/.test(name))
      throw new Error('Invalid unique node name');
    let root: Node2D = this;
    while (!root.lookupScope && root.parent) root = root.parent;
    const matches: Node2D[] = [];
    const visit = (node: Node2D) => {
      if (node.uniqueName === name) matches.push(node);
      for (const child of node.children) if (!child.lookupScope) visit(child);
    };
    visit(root);
    if (matches.length > 1)
      throw new Error(`Duplicate unique node name: ${name}`);
    return this.#typed(matches[0], type, name);
  }
  requireUniqueNode<T extends Node2D = Node2D>(
    name: string,
    type?: NodeClass<T>,
  ): T {
    const node = this.getUniqueNode(name, type);
    if (!node) throw new Error(`Missing unique node: ${name}`);
    return node;
  }
  #typed<T extends Node2D>(
    node: Node2D | undefined,
    type: NodeClass<T> | undefined,
    reference: string,
  ): T | undefined {
    if (node && type && !(node instanceof type))
      throw new TypeError(`Node ${reference}: expected ${type.name}`);
    return node as T | undefined;
  }
  /** Drawing only; hidden subtrees still update and own their resources. */
  get visible() {
    return this.#visible;
  }
  set visible(value: boolean) {
    this.#assertMutable();
    if (typeof value !== 'boolean')
      throw new TypeError('visible must be boolean');
    this.#visible = value;
  }
  get childDrawOrder(): ChildDrawOrder {
    return this.#childDrawOrder;
  }
  set childDrawOrder(value: ChildDrawOrder) {
    this.#assertMutable();
    if (value !== 'insertion' && value !== 'y')
      throw new TypeError('childDrawOrder must be insertion or y');
    this.#childDrawOrder = value;
  }
  get parent(): Node2D | null {
    return this.#parent;
  }
  get children() {
    return [...this.#children];
  }
  get disposed() {
    return this.#disposed;
  }

  #assertMutable() {
    assertTreeMutable(this);
  }
  #touch() {
    this.#revision++;
    for (const child of this.#children) child.#touch();
  }
  add<T extends Node2D>(child: T): T {
    this.#assertMutable();
    if (!(child instanceof Node2D))
      throw new TypeError('child must be a Node2D');
    child.#assertMutable();
    if (child.parent || roots.has(child))
      throw new Error('Child already owned; detach it first');
    for (let n: Node2D | null = this; n; n = n.parent)
      if (n === child) throw new Error('Tree cycle');
    this.#children.add(child);
    child.#parent = this;
    child.#touch();
    return child;
  }
  detach(): this {
    this.#assertMutable();
    if (roots.has(this)) throw new Error('Scene root cannot be detached');
    if (this.#parent) this.#parent.#children.delete(this);
    this.#parent = null;
    this.#touch();
    return this;
  }
  attach<T extends Behavior>(behavior: T & ThisType<T>): T {
    this.#assertMutable();
    if (!behavior || typeof behavior !== 'object')
      throw new TypeError('behavior must be an object');
    for (const hook of [
      'onAttach',
      'onAttached',
      'fixedUpdate',
      'update',
      'dispose',
    ] as const)
      assertSynchronous(behavior[hook], `behavior.${hook}`);
    if (hosts.has(behavior))
      throw new Error('Behavior already owned; create a new instance');
    const order = behavior.fixedOrder ?? 0;
    if (!Number.isFinite(order))
      throw new RangeError('fixedOrder must be finite');
    const requires = [...(behavior.requires ?? [])];
    const writes = [...(behavior.writes ?? [])];
    if (writes.some((claim) => typeof claim !== 'symbol'))
      throw new TypeError('Write claims must be symbols');
    for (const dependency of requires)
      if (!this.#behaviors.has(dependency))
        throw new Error('Required capability is not attached to this entity');
    for (const installed of this.#behaviors.values())
      if (writes.some((claim) => installed.writes.includes(claim)))
        throw new Error('Conflicting capability state writer');
    hosts.add(behavior);
    attaching.add(this);
    try {
      invokeSynchronous(
        behavior.onAttach,
        behavior,
        [this],
        'capability.onAttach',
      );
    } catch (error) {
      try {
        invokeSynchronous(
          behavior.dispose,
          behavior,
          [this],
          'capability.dispose',
        );
      } catch (cleanup) {
        throw new AggregateError(
          [error, cleanup],
          'Capability attachment and cleanup failed',
        );
      }
      throw error;
    } finally {
      attaching.delete(this);
    }
    this.#behaviors.set(behavior, { order, requires, writes });
    try {
      invokeSynchronous(
        behavior.onAttached,
        behavior,
        [this],
        'capability.onAttached',
      );
    } catch (error) {
      // It may already have removed itself (or disposed its owner) during startup.
      if (this.#behaviors.delete(behavior)) {
        try {
          invokeSynchronous(
            behavior.dispose,
            behavior,
            [this],
            'capability.dispose',
          );
        } catch (cleanup) {
          throw new AggregateError(
            [error, cleanup],
            'Capability startup and cleanup failed',
          );
        }
      }
      throw error;
    }
    return behavior;
  }
  remove(behavior: Behavior) {
    this.#assertMutable();
    for (const entry of this.#behaviors.values())
      if (entry.requires.includes(behavior))
        throw new Error('Capability still has attached dependents');
    if (!this.#behaviors.delete(behavior)) return;
    invokeSynchronous(behavior.dispose, behavior, [this], 'behavior.dispose');
  }
  #snapshot(entries: Entry[] = []): Entry[] {
    entries.push({
      node: this,
      revision: this.#revision,
      behaviors: [...this.#behaviors],
    });
    for (const child of this.#children) child.#snapshot(entries);
    return entries;
  }
  #belongsTo(root: Node2D): boolean {
    for (let n: Node2D | null = this; n; n = n.parent)
      if (n === root) return true;
    return false;
  }
  update(dt: number, frame: Frame): undefined {
    if (this.#disposed) return;
    for (const { node, revision, behaviors } of this.#snapshot()) {
      for (const [behavior, token] of behaviors) {
        if (this.#disposed) return;
        if (
          node.#disposed ||
          node.#revision !== revision ||
          !node.#belongsTo(this)
        )
          break;
        if (node.#behaviors.get(behavior) !== token) continue;
        invokeSynchronous(
          behavior.update,
          behavior,
          [dt, frame, node],
          'behavior.update',
        );
      }
    }
  }
  /** One ordered fixed-step pass across this entire subtree, not one pipeline per node. */
  fixedUpdate(dt: number, frame: FixedFrame): undefined {
    if (this.#disposed) return;
    if (!Number.isFinite(dt) || dt <= 0)
      throw new RangeError('Fixed dt must be positive and finite');
    const tasks = this.#snapshot().flatMap(({ node, revision, behaviors }) =>
      behaviors
        .filter(([behavior]) => behavior.fixedUpdate !== undefined)
        .map(([behavior, token]) => ({ node, revision, behavior, token })),
    );
    tasks.sort((a, b) => a.token.order - b.token.order);
    for (const { node, revision, behavior, token } of tasks) {
      if (this.#disposed) return;
      if (
        node.#disposed ||
        node.#revision !== revision ||
        !node.#belongsTo(this) ||
        node.#behaviors.get(behavior) !== token
      )
        continue;
      try {
        invokeSynchronous(
          behavior.fixedUpdate,
          behavior,
          [dt, frame, node],
          'capability.fixedUpdate',
        );
      } catch (cause) {
        throw new Error(
          `Fixed capability ${behavior.constructor.name} failed at node (${node.x}, ${node.y})`,
          { cause },
        );
      }
    }
  }
  #matrix(): Matrix2D {
    const { x, y, rotation, scaleX, scaleY } = this;
    if (![x, y, rotation, scaleX, scaleY].every(Number.isFinite))
      throw new RangeError('Transform must be finite');
    const c = Math.cos(rotation),
      s = Math.sin(rotation);
    return [c * scaleX, s * scaleX, -s * scaleY, c * scaleY, x, y];
  }
  localToWorld({ x, y }: Point): Point {
    const [a, b, c, d, e, f] = this.#matrix();
    const point = { x: a * x + c * y + e, y: b * x + d * y + f };
    return this.parent ? this.parent.localToWorld(point) : point;
  }
  worldToLocal(point: Point): Point {
    const { x, y } = this.parent ? this.parent.worldToLocal(point) : point;
    const [a, b, c, d, e, f] = this.#matrix(),
      determinant = a * d - b * c;
    if (!determinant) throw new Error('Transform is not invertible');
    return {
      x: (d * (x - e) - c * (y - f)) / determinant,
      y: (-b * (x - e) + a * (y - f)) / determinant,
    };
  }
  draw(ctx: CanvasRenderingContext2D, frame: Frame): undefined {
    if (this.#disposed || !this.#visible) return;
    let children: Iterable<Node2D> = this.#children;
    if (this.#childDrawOrder === 'y') {
      const ordered = [...this.#children];
      if (ordered.some((child) => !Number.isFinite(child.y)))
        throw new RangeError('Child draw-order Y must be finite');
      // Stable sort preserves insertion order for equal local Y values.
      children = ordered.sort((a, b) => a.y - b.y);
    }
    return withTreeDrawing(this, (): undefined => {
      ctx.save();
      try {
        ctx.transform(...this.#matrix());
        // Keep callback state/path separate from descendants and siblings.
        ctx.save();
        try {
          ctx.beginPath();
          invokeSynchronous(this.#draw, this, [ctx, frame], 'node.draw');
        } finally {
          ctx.restore();
        }
        for (const child of children) child.draw(ctx, frame);
      } finally {
        ctx.restore();
      }
    });
  }
  dispose(): undefined {
    if (this.#disposed) return;
    this.#assertMutable();
    this.#disposed = true;
    if (this.#parent) this.#parent.#children.delete(this);
    this.#parent = null;
    this.#touch();
    const errors = [];
    for (const child of [...this.#children].reverse()) {
      try {
        child.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    for (const behavior of [...this.#behaviors.keys()].reverse()) {
      this.#behaviors.delete(behavior);
      try {
        invokeSynchronous(
          behavior.dispose,
          behavior,
          [this],
          'behavior.dispose',
        );
      } catch (error) {
        errors.push(error);
      }
    }
    this.#children.clear();
    this.#draw = undefined;
    if (errors.length) throw new AggregateError(errors, 'Node cleanup failed');
  }
}
