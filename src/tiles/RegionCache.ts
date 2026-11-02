import { assertSynchronous, invokeSynchronous } from '../synchronous.js';
import { ResourceScope, type Cleanup } from '../ResourceScope.js';
import type { Cell, TileBounds } from './ChunkStream.js';

export interface RegionBuildResources {
  /** Zeroed on eviction, failed construction and disposal. Charged against bytesPerRegion. */
  canvas(width: number, height: number): HTMLCanvasElement;
  own<T extends Cleanup>(resource: T): T;
}
export interface RegionCacheOptions<T> {
  capacity?: number;
  maxBytes?: number;
  /** Worst-case canvas RGBA allocation for one region, reserved before construction. */
  bytesPerRegion: number;
  revision(): number;
  ready(cell: Readonly<Cell>): boolean;
  signature(cell: Readonly<Cell>): string;
  build(cell: Readonly<Cell>, resources: RegionBuildResources): T;
}
interface Entry<T> {
  cell: Readonly<Cell>;
  value: T;
  signature: string;
  revision: number;
  resources: ResourceScope;
  bytes: number;
}
const key = (cell: Cell) => `${cell.x},${cell.y}`;
function coordinate(cell: Cell) {
  if (!Number.isSafeInteger(cell.x) || !Number.isSafeInteger(cell.y))
    throw new RangeError('Region coordinates must be safe integers');
}
/** Bounded synchronous artwork/resources. Drawing reads peek(); update prepares or acquires. */
export class RegionCache<T> {
  #entries = new Map<string, Entry<T>>();
  #disposed = false;
  #inCallback = false;
  #builds = 0;
  #hits = 0;
  #invalidations = 0;
  #evictions = 0;
  #lastMs = 0;
  #peakMs = 0;
  readonly capacity: number;
  readonly #options: RegionCacheOptions<T>;
  constructor(options: RegionCacheOptions<T>) {
    const {
      capacity = 64,
      maxBytes = 16 * 1024 * 1024,
      bytesPerRegion,
    } = options;
    if (
      !Number.isSafeInteger(capacity) ||
      capacity < 1 ||
      capacity > 4096 ||
      !Number.isSafeInteger(bytesPerRegion) ||
      bytesPerRegion < 0 ||
      !Number.isSafeInteger(maxBytes) ||
      maxBytes < bytesPerRegion ||
      maxBytes < 0
    )
      throw new RangeError('Invalid region capacity or byte budget');
    this.capacity = bytesPerRegion
      ? Math.min(capacity, Math.floor(maxBytes / bytesPerRegion))
      : capacity;
    for (const name of ['revision', 'ready', 'signature', 'build'] as const) {
      if (typeof options[name] !== 'function')
        throw new TypeError(`Region ${name} must be a function`);
      assertSynchronous(options[name], `Region ${name}`);
    }
    this.#options = { ...options };
  }
  get disposed() {
    return this.#disposed;
  }
  get stats() {
    return Object.freeze({
      regions: this.#entries.size,
      builds: this.#builds,
      hits: this.#hits,
      invalidations: this.#invalidations,
      evictions: this.#evictions,
      lastMs: this.#lastMs,
      peakMs: this.#peakMs,
      pixelBytes: [...this.#entries.values()].reduce(
        (sum, e) => sum + e.bytes,
        0,
      ),
    });
  }
  /** Borrowed values; callers must not retain them across preparation/eviction. */
  *entries(): IterableIterator<readonly [Readonly<Cell>, T]> {
    this.#live();
    for (const e of this.#entries.values()) yield [e.cell, e.value];
  }
  peek(cell: Cell): T | undefined {
    this.#live();
    coordinate(cell);
    return this.#entries.get(key(cell))?.value;
  }
  #live() {
    if (this.#disposed) throw new Error('Region cache disposed');
    if (this.#inCallback)
      throw new Error('Region cache callbacks cannot re-enter the cache');
  }
  #call<R>(callback: () => R): R {
    this.#inCallback = true;
    let result!: R;
    try {
      invokeSynchronous(
        () => (result = callback()),
        undefined,
        [],
        'Region cache callback',
      );
      return result;
    } finally {
      this.#inCallback = false;
    }
  }
  #ready(cell: Readonly<Cell>) {
    const ready = this.#call(() => this.#options.ready(cell));
    if (typeof ready !== 'boolean')
      throw new TypeError('Region readiness must be boolean');
    return ready;
  }
  #revision() {
    const revision = this.#call(() => this.#options.revision());
    if (!Number.isSafeInteger(revision) || revision < 0)
      throw new RangeError('Invalid artwork revision');
    return revision;
  }
  #remove(id: string) {
    const entry = this.#entries.get(id)!;
    this.#entries.delete(id);
    this.#invalidations++;
    this.#call(() => entry.resources.dispose());
  }
  /** Prune unavailable regions, optionally restricting retention to explicit region bounds. */
  prune(bounds?: TileBounds): void {
    this.#live();
    if (bounds) this.#bounds(bounds);
    const errors: unknown[] = [];
    for (const [id, e] of this.#entries) {
      const { x, y } = e.cell;
      if (
        (bounds &&
          (x < bounds.minX ||
            x >= bounds.maxX ||
            y < bounds.minY ||
            y >= bounds.maxY)) ||
        !this.#ready(e.cell)
      ) {
        try {
          this.#remove(id);
        } catch (error) {
          errors.push(error);
        }
      }
    }
    if (errors.length)
      throw new AggregateError(errors, 'Region cleanup failed');
  }
  #bounds(bounds: TileBounds) {
    coordinate({ x: bounds.minX, y: bounds.minY });
    coordinate({ x: bounds.maxX, y: bounds.maxY });
    const count = (bounds.maxX - bounds.minX) * (bounds.maxY - bounds.minY);
    if (
      bounds.maxX <= bounds.minX ||
      bounds.maxY <= bounds.minY ||
      !Number.isSafeInteger(count) ||
      count > this.capacity
    )
      throw new RangeError('Region demand exceeds capacity or is empty');
  }
  #refresh(cell: Readonly<Cell>, revision: number) {
    const id = key(cell);
    let entry = this.#entries.get(id);
    if (!this.#ready(cell)) {
      if (entry) this.#remove(id);
      return null;
    }
    if (entry?.revision === revision)
      return { entry, signature: entry.signature };
    const signature = this.#call(() => this.#options.signature(cell));
    if (typeof signature !== 'string')
      throw new TypeError('Region signature must be a string');
    if (entry && entry.signature !== signature) {
      this.#remove(id);
      entry = undefined;
    }
    if (entry) entry.revision = revision;
    return { entry, signature };
  }
  #build(cell: Readonly<Cell>, signature: string, revision: number): T {
    if (this.#entries.size === this.capacity) {
      this.#remove(this.#entries.keys().next().value!);
      this.#evictions++;
    }
    const scope = new ResourceScope();
    let bytes = 0;
    const resources: RegionBuildResources = {
      own: (resource) => scope.own(resource),
      canvas: (width, height) => {
        const allocation = width * height * 4;
        if (
          ![width, height].every(
            (n) => Number.isSafeInteger(n) && n > 0 && n <= 16384,
          ) ||
          !Number.isSafeInteger(allocation) ||
          bytes + allocation > this.#options.bytesPerRegion
        )
          throw new RangeError('Region canvas exceeds reserved byte budget');
        const canvas = document.createElement('canvas');
        scope.own(() => {
          canvas.width = canvas.height = 0;
        });
        canvas.width = width;
        canvas.height = height;
        bytes += allocation;
        return canvas;
      },
    };
    const started = performance.now();
    try {
      const value = this.#call(() => this.#options.build(cell, resources));
      this.#entries.set(key(cell), {
        cell,
        value,
        signature,
        revision,
        resources: scope,
        bytes,
      });
      this.#builds++;
      this.#lastMs = performance.now() - started;
      this.#peakMs = Math.max(this.#peakMs, this.#lastMs);
      return value;
    } catch (error) {
      try {
        this.#call(() => scope.dispose());
      } catch (cleanup) {
        throw new AggregateError(
          [error, cleanup],
          'Region build and cleanup failed',
          { cause: cleanup },
        );
      }
      throw error;
    }
  }
  /** Synchronous LRU acquisition. Not-ready regions return undefined, never fabricated artwork. */
  acquire(input: Cell): T | undefined {
    this.#live();
    coordinate(input);
    const cell = Object.freeze({ ...input }),
      revision = this.#revision();
    const checked = this.#refresh(cell, revision);
    if (!checked) return undefined;
    if (checked.entry) {
      this.#entries.delete(key(cell));
      this.#entries.set(key(cell), checked.entry);
      this.#hits++;
      return checked.entry.value;
    }
    return this.#build(cell, checked.signature, revision);
  }
  /** Row-major update; invalidation is not deferred when the construction budget is exhausted. */
  prepare(bounds: TileBounds, budget = 2, maxBuildMs = Infinity): void {
    this.#live();
    this.#bounds(bounds);
    if (
      !Number.isSafeInteger(budget) ||
      budget < 0 ||
      budget > 4096 ||
      !(maxBuildMs > 0)
    )
      throw new RangeError('Invalid artwork build budget');
    const revision = this.#revision(),
      started = performance.now();
    this.prune(bounds);
    for (let y = bounds.minY; y < bounds.maxY; y++)
      for (let x = bounds.minX; x < bounds.maxX; x++) {
        const cell = Object.freeze({ x, y }),
          checked = this.#refresh(cell, revision);
        if (!checked || checked.entry) continue;
        if (budget > 0 && performance.now() - started < maxBuildMs) {
          this.#build(cell, checked.signature, revision);
          budget--;
        }
      }
  }
  dispose(): undefined {
    if (this.#disposed) return;
    if (this.#inCallback)
      throw new Error('Region cache callbacks cannot re-enter the cache');
    this.#disposed = true;
    const scopes = [...this.#entries.values()].map((e) => e.resources);
    this.#entries.clear();
    const errors: unknown[] = [];
    for (const scope of scopes)
      try {
        this.#call(() => scope.dispose());
      } catch (error) {
        errors.push(error);
      }
    if (errors.length)
      throw new AggregateError(errors, 'Region cleanup failed');
  }
}
