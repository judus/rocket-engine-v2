import type { Vec3 } from '../../../src/3d/index.js';
export interface PortViewLease {
  updateView(distanceM: number): void;
  dispose(): void;
}
interface PortViewEntry {
  readonly id: string;
  readonly positionM: Vec3;
  /** Lazy visual allocation. Gameplay and station state are owned elsewhere. */
  readonly create: () => PortViewLease;
}
/** One visual port at a time. Catalog entries are cheap; only the selected entry
 * acquires a view. 20% switch hysteresis avoids churn between nearby stations. */
export class PortRenderBudget {
  readonly #entries = new Map<string, PortViewEntry>();
  #active: { entry: PortViewEntry; lease: PortViewLease } | null = null;
  #disposed = false;
  get activeId(): string | null {
    return this.#active?.entry.id ?? null;
  }
  register(entry: PortViewEntry): void {
    if (this.#disposed) throw Error('Port render budget is disposed');
    if (
      !entry.id ||
      this.#entries.has(entry.id) ||
      !entry.positionM ||
      ![entry.positionM.x, entry.positionM.y, entry.positionM.z].every(
        Number.isFinite,
      ) ||
      typeof entry.create !== 'function'
    )
      throw Error('Port view requires a unique identity and finite position');
    this.#entries.set(entry.id, {
      ...entry,
      positionM: Object.freeze({ ...entry.positionM }),
    });
  }
  update(eye: Vec3): void {
    if (this.#disposed) throw Error('Port render budget is disposed');
    if (![eye.x, eye.y, eye.z].every(Number.isFinite))
      throw Error('Port view eye must be finite');
    const distance = (e: PortViewEntry) =>
      Math.hypot(
        eye.x - e.positionM.x,
        eye.y - e.positionM.y,
        eye.z - e.positionM.z,
      );
    let nearest: PortViewEntry | null = null,
      nearestDistance = Infinity;
    for (const entry of this.#entries.values()) {
      const d = distance(entry);
      if (d <= 60000 && d < nearestDistance) {
        nearest = entry;
        nearestDistance = d;
      }
    }
    const current = this.#active?.entry;
    const currentDistance = current ? distance(current) : Infinity;
    const retain =
      current &&
      currentDistance <= 66000 &&
      nearestDistance >= currentDistance * 0.8;
    const selected = retain ? current : nearest;
    const best = retain ? currentDistance : nearestDistance;
    if (selected !== this.#active?.entry) {
      const previous = this.#active;
      this.#active = null;
      previous?.lease.dispose();
      if (selected)
        this.#active = { entry: selected, lease: selected.create() };
    }
    this.#active?.lease.updateView(best);
  }
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    const previous = this.#active;
    this.#active = null;
    this.#entries.clear();
    previous?.lease.dispose();
  }
}
