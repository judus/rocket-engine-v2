import type { Node2D } from '../Node2D.js';
import { assertSynchronous, invokeSynchronous } from '../synchronous.js';

export interface InteractionTarget {
  readonly id: string;
  readonly node: Node2D;
  /** Radius in world pixels around the node origin, independent of collision. */
  readonly radius: number;
  readonly label: string;
  readonly activate: (actor: Node2D) => undefined;
}
function visible(node: Node2D): boolean {
  for (let n: Node2D | null = node; n; n = n.parent)
    if (n.disposed || !n.visible) return false;
  return true;
}
/** Session-owned proximity interactions. Stable IDs break equal-distance ties. */
export class TopDownInteractions {
  #targets = new Map<string, InteractionTarget>();
  #disposed = false;
  register(target: InteractionTarget): { dispose(): undefined } {
    this.#live();
    if (
      !target.id ||
      !target.label.trim() ||
      !Number.isFinite(target.radius) ||
      target.radius <= 0 ||
      target.node.disposed ||
      typeof target.activate !== 'function'
    )
      throw new Error('Invalid interaction target');
    if (this.#targets.has(target.id))
      throw new Error('Duplicate interaction target');
    assertSynchronous(target.activate, 'interaction handler');
    const snapshot = Object.freeze({ ...target });
    this.#targets.set(target.id, snapshot);
    return {
      dispose: () => {
        if (this.#targets.get(target.id) === snapshot)
          this.#targets.delete(target.id);
      },
    };
  }
  nearest(actor: Node2D): InteractionTarget | null {
    this.#live();
    if (!visible(actor)) return null;
    const origin = actor.localToWorld({ x: 0, y: 0 });
    let result: InteractionTarget | null = null,
      best = Infinity;
    for (const target of this.#targets.values()) {
      if (!visible(target.node)) continue;
      let owner: Node2D | null = target.node;
      while (owner && owner !== actor) owner = owner.parent;
      if (owner) continue;
      const point = target.node.localToWorld({ x: 0, y: 0 });
      const distance = Math.hypot(point.x - origin.x, point.y - origin.y);
      if (!Number.isFinite(distance))
        throw new Error('Interaction positions must be finite');
      if (
        distance <= target.radius &&
        (distance < best || (distance === best && target.id < result!.id))
      ) {
        result = target;
        best = distance;
      }
    }
    return result;
  }
  activate(actor: Node2D): InteractionTarget | null {
    const target = this.nearest(actor);
    if (target)
      invokeSynchronous(
        target.activate,
        target,
        [actor],
        'interaction handler',
      );
    return target;
  }
  dispose(): undefined {
    this.#disposed = true;
    this.#targets.clear();
  }
  #live(): void {
    if (this.#disposed) throw new Error('Interactions are disposed');
  }
}
