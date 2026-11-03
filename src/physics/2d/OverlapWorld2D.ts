import type { Node2D } from '../../Node2D.js';
import { assertSynchronous, invokeSynchronous } from '../../synchronous.js';
import { Shape2D, shapesOverlap } from './Shape2D.js';
import type { Polygon } from './polygon.js';
export interface ColliderOptions2D {
  id: string;
  node: Node2D;
  shape: Polygon;
  /** Bit field, independent of rendering visibility. */
  layer?: number;
  mask?: number;
  enabled?: boolean;
}
export type OverlapListener2D = (other: Collider2D) => undefined;
export class Collider2D {
  readonly id: string;
  readonly node: Node2D;
  readonly shape: Shape2D;
  readonly layer: number;
  readonly mask: number;
  enabled: boolean;
  #disposed = false;
  constructor(options: ColliderOptions2D) {
    if (!options.id || options.node.disposed)
      throw new Error('Invalid collider owner or ID');
    this.id = options.id;
    this.node = options.node;
    this.shape = new Shape2D(options.shape);
    this.layer = options.layer ?? 1;
    this.mask = options.mask ?? 0xffffffff;
    for (const bits of [this.layer, this.mask])
      if (!Number.isInteger(bits) || bits < 0 || bits > 0xffffffff)
        throw new RangeError(
          'Collision filters must be unsigned 32-bit integers',
        );
    this.enabled = options.enabled ?? true;
  }
  get disposed() {
    return this.#disposed || this.node.disposed;
  }
  dispose(): undefined {
    this.#disposed = true;
  }
}
// Module-private publication keeps scripts from changing detection state.
const areaOverlaps = new WeakMap<Area2D, ReadonlySet<Collider2D>>();
const emptyOverlaps: ReadonlySet<Collider2D> = new Set();

/** Nonblocking sensor. Detection is owned by OverlapWorld2D, not event listeners. */
export class Area2D extends Collider2D {
  /**
   * Live read-only view of the last completed detection snapshot. Initially empty.
   * All areas publish their new state before any entered/exited callback runs.
   * Movement, enabled-state changes and target disposal are reflected on the next
   * world update. Disposing this area clears its view immediately; disposing its
   * owner makes the view empty too. Rendering visibility does not affect detection.
   * The view has no add/delete/clear methods; retain it safely across updates.
   */
  readonly overlaps: ReadonlySet<Collider2D> = this.#overlapView();

  #overlapView(): ReadonlySet<Collider2D> {
    const current = () =>
      this.disposed ? emptyOverlaps : (areaOverlaps.get(this) ?? emptyOverlaps);
    const view: ReadonlySet<Collider2D> = {
      get size() {
        return current().size;
      },
      has: (other) => current().has(other),
      entries: () => current().entries(),
      keys: () => current().keys(),
      values: () => current().values(),
      [Symbol.iterator]: () => current()[Symbol.iterator](),
      forEach: (callback, thisArg) => {
        current().forEach((other) =>
          callback.call(thisArg, other, other, view),
        );
      },
    };
    return Object.freeze(view);
  }

  #entered = new Set<OverlapListener2D>();
  #exited = new Set<OverlapListener2D>();
  on(event: 'entered' | 'exited', listener: OverlapListener2D) {
    if (this.disposed) throw new Error('Area is disposed');
    assertSynchronous(listener, 'Area listener');
    const listeners = event === 'entered' ? this.#entered : this.#exited;
    listeners.add(listener);
    return {
      dispose: (): undefined => {
        listeners.delete(listener);
      },
    };
  }
  /** World dispatch; subscribe with on(). */
  emit(event: 'entered' | 'exited', other: Collider2D): undefined {
    const listeners = event === 'entered' ? this.#entered : this.#exited;
    for (const listener of [...listeners]) {
      if (this.disposed) break;
      if (listeners.has(listener))
        invokeSynchronous(listener, undefined, [other], `Area2D.${event}`);
    }
  }
  override dispose(): undefined {
    super.dispose();
    areaOverlaps.delete(this);
    this.#entered.clear();
    this.#exited.clear();
  }
}
/** Geometry-only overlap service. Call once after movement on the fixed clock.
 * Strict interior overlap: touching edges are not overlaps. No swept pass-through detection.
 */
export class OverlapWorld2D {
  #colliders = new Map<string, Collider2D>();
  #active = new Map<Area2D, Set<Collider2D>>();
  #disposed = false;
  #updating = false;
  register<T extends Collider2D>(collider: T): T {
    if (this.#disposed || collider.disposed)
      throw new Error('Cannot register disposed collider/world');
    if (this.#colliders.has(collider.id))
      throw new Error(`Duplicate collider ${collider.id}`);
    this.#colliders.set(collider.id, collider);
    return collider;
  }
  update(): undefined {
    if (this.#disposed || this.#updating)
      throw new Error('Overlap world is disposed or updating');
    this.#updating = true;
    try {
      const all = [...this.#colliders.values()].sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      );
      const pieces = new Map(
        all
          .filter((c) => !c.disposed && c.enabled)
          .map((c) => [c, c.shape.worldPieces(c.node)]),
      );
      const next = new Map<Area2D, Set<Collider2D>>();
      for (const area of all) {
        if (!(area instanceof Area2D) || area.disposed) continue;
        const overlaps = new Set<Collider2D>();
        const shape = pieces.get(area);
        if (shape)
          for (const other of all) {
            if (
              other === area ||
              other.node === area.node ||
              !(area.mask & other.layer)
            )
              continue;
            const target = pieces.get(other);
            if (target && shapesOverlap(shape, target)) overlaps.add(other);
          }
        next.set(area, overlaps);
      }
      const previous = this.#active;
      this.#active = next;
      for (const [area, overlaps] of next) areaOverlaps.set(area, overlaps);
      for (const area of previous.keys())
        if (!next.has(area)) areaOverlaps.delete(area);
      // Publish all exits before entries. Changes in callbacks take effect next update.
      for (const [area, overlaps] of previous)
        if (!area.disposed)
          for (const other of overlaps)
            if (!next.get(area)?.has(other)) area.emit('exited', other);
      for (const [area, overlaps] of next)
        if (!area.disposed)
          for (const other of overlaps)
            if (!other.disposed && !previous.get(area)?.has(other))
              area.emit('entered', other);
      for (const collider of all)
        if (collider.disposed) this.#colliders.delete(collider.id);
    } finally {
      this.#updating = false;
    }
  }
  dispose(): undefined {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const collider of this.#colliders.values()) collider.dispose();
    this.#colliders.clear();
    this.#active.clear();
  }
}
