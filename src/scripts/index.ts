import type { Frame, FixedFrame } from '../types.js';
import type { Node2D, Behavior } from '../Node2D.js';
import type { Scene2D } from '../Scene2D.js';
import type { ActionContext, ActionHandler } from '../ActionContext.js';
import type { Cleanup } from '../ResourceScope.js';
import {
  Area2D,
  type Collider2D,
  type OverlapWorld2D,
} from '../physics/2d/index.js';
import { invokeSynchronous } from '../synchronous.js';
export interface ScriptContext2D {
  readonly node: Node2D;
  readonly scene: Scene2D;
  readonly input: ActionContext;
  readonly nodes: ReadonlyMap<string, Node2D>;
  readonly overlaps: OverlapWorld2D;
  readonly area?: Area2D | undefined;
}
/**
 * Base for synchronous node behaviors. The host passes ScriptContext2D explicitly;
 * no constructor reflection or automatic service lookup is involved.
 *
 * Override start/update/fixedUpdate/stop for game logic. None requires super.
 * Hooks return void: ordinary methods need no return annotation. Async hooks remain
 * unsupported and are rejected at runtime; return values are ignored.
 * Constructors initialize local state; acquire resources in start or later hooks.
 * onAttach/onAttached/dispose are engine lifecycle plumbing: do not override them in scripts.
 * See docs/AREAS-SCRIPTS-2D.md for scheduling and error semantics.
 */
export class NodeScript2D implements Behavior {
  readonly node: Node2D;
  readonly scene: Scene2D;
  readonly input: ActionContext;
  readonly nodes: ReadonlyMap<string, Node2D>;
  readonly overlaps: OverlapWorld2D;
  #owned: Cleanup[] = [];
  #state: 'new' | 'attached' | 'running' | 'stopped' = 'new';
  constructor(context: ScriptContext2D) {
    this.node = context.node;
    this.scene = context.scene;
    this.input = context.input;
    this.nodes = context.nodes;
    this.overlaps = context.overlaps;
  }
  /** Runs once after attachment completes and the tree is unlocked, before updates. Use own/onAction here to acquire resources.
   * A failed start still invokes stop and releases all resources already acquired.
   */
  start(): void {}
  /** Per-frame game logic; dt is seconds, frame carries the engine clock. No super call needed. */
  update(_dt: number, _frame: Frame): void {}
  /** Fixed-clock game logic; dt is seconds. Overlap queries see the most recently
   * published world snapshot. The host schedules overlap detection after movement.
   */
  fixedUpdate(_dt: number, _frame: FixedFrame): void {}
  /** Runs once when a started script is disposed, before owned resources are released.
   * Do not acquire resources here. Cleanup continues even if this hook throws.
   */
  stop(): void {}
  /** Register a cleanup function or disposable. Released in reverse acquisition order
   * after stop, including failed startup. Returns the same resource for convenient assignment.
   */
  protected own<T extends Cleanup>(resource: T): T {
    if (this.#state !== 'running')
      throw new Error('Acquire script resources in start or later hooks');
    this.#owned.push(resource);
    return resource;
  }
  /** Subscribe additively to a named action; automatically unsubscribed on disposal.
   * Other subscribers remain registered. The script chooses the meaning of the action.
   */
  protected onAction(name: string, handler: ActionHandler): void {
    this.own(this.input.subscribe(name, handler));
  }
  /** Engine validation entry point. Override start instead. */
  onAttach(node: Node2D): undefined {
    if (node !== this.node || this.#state !== 'new')
      throw new Error('Script must attach once to its authored node');
    this.#state = 'attached';
  }
  /** Engine post-attachment entry point. Override start instead; child creation is safe here. */
  onAttached(node: Node2D): undefined {
    if (node !== this.node || this.#state !== 'attached')
      throw new Error('Script must start once after attachment');
    this.#state = 'running';
    try {
      invokeSynchronous(this.start, this, [], 'script.start');
    } catch (error) {
      try {
        this.dispose();
      } catch (cleanup) {
        throw new AggregateError(
          [error, cleanup],
          'Script startup and cleanup failed',
        );
      }
      throw error;
    }
  }
  /** Engine teardown entry point; idempotent. Override stop instead.
   * All owned cleanup is attempted; failures are reported together as AggregateError.
   */
  dispose(): undefined {
    if (this.#state === 'stopped') return;
    const started = this.#state === 'running';
    this.#state = 'stopped';
    const errors: unknown[] = [];
    if (started)
      try {
        invokeSynchronous(this.stop, this, [], 'script.stop');
      } catch (error) {
        errors.push(error);
      }
    for (const resource of this.#owned.splice(0).reverse())
      try {
        if (typeof resource === 'function')
          invokeSynchronous(resource, undefined, [], 'script cleanup');
        else
          invokeSynchronous(resource.dispose, resource, [], 'script cleanup');
      } catch (error) {
        errors.push(error);
      }
    if (errors.length)
      throw new AggregateError(errors, 'Script cleanup failed');
  }
}
/** Node script attached to an authored nonblocking Area2D.
 * Read area.overlaps for presence checks; entered/exited are optional reactions,
 * never bookkeeping. They require no super call. Area subscriptions are installed
 * after start completes and released automatically on disposal.
 */
export class AreaScript2D extends NodeScript2D {
  /** Sensor supplied by the host; exposes shape, filters and read-only overlap state. */
  readonly area: Area2D;
  constructor(context: ScriptContext2D) {
    super(context);
    if (!(context.area instanceof Area2D))
      throw new Error('AreaScript2D requires an authored Area2D');
    this.area = context.area;
  }
  /** Called for a newly detected collider after all area snapshots are published.
   * other.node identifies its owner. Initial overlaps enter on the first world update.
   * Must complete synchronously; return values are ignored and exceptions propagate to the host.
   */
  entered(_other: Collider2D): void {}
  /** Called after a collider leaves the snapshot, including disable/disposal detected
   * on the next update. All exits precede entries. No exits are emitted to a disposed
   * area or during world teardown. Mutations in callbacks affect the next detection pass.
   */
  exited(_other: Collider2D): void {}
  /** Engine attachment entry point. Override start/entered/exited instead. */
  override onAttached(node: Node2D): undefined {
    super.onAttached(node);
    this.own(
      this.area.on('entered', (other) => {
        invokeSynchronous(this.entered, this, [other], 'script.entered');
      }),
    );
    this.own(
      this.area.on('exited', (other) => {
        invokeSynchronous(this.exited, this, [other], 'script.exited');
      }),
    );
  }
}
export type ScriptClass2D = new (context: ScriptContext2D) => NodeScript2D;
