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
/** Attached class behavior. Constructors initialize local state; acquire resources in start(). */
export class NodeScript2D implements Behavior {
  readonly node: Node2D;
  readonly scene: Scene2D;
  readonly input: ActionContext;
  readonly nodes: ReadonlyMap<string, Node2D>;
  readonly overlaps: OverlapWorld2D;
  #owned: Cleanup[] = [];
  #state: 'new' | 'running' | 'stopped' = 'new';
  constructor(context: ScriptContext2D) {
    this.node = context.node;
    this.scene = context.scene;
    this.input = context.input;
    this.nodes = context.nodes;
    this.overlaps = context.overlaps;
  }
  start(): undefined {}
  update(_dt: number, _frame: Frame): undefined {}
  fixedUpdate(_dt: number, _frame: FixedFrame): undefined {}
  stop(): undefined {}
  protected own<T extends Cleanup>(resource: T): T {
    if (this.#state !== 'running')
      throw new Error('Acquire script resources in start or later hooks');
    this.#owned.push(resource);
    return resource;
  }
  protected onAction(name: string, handler: ActionHandler): void {
    this.own(this.input.subscribe(name, handler));
  }
  onAttach(node: Node2D): undefined {
    if (node !== this.node || this.#state !== 'new')
      throw new Error('Script must attach once to its authored node');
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
export class AreaScript2D extends NodeScript2D {
  readonly area: Area2D;
  constructor(context: ScriptContext2D) {
    super(context);
    if (!(context.area instanceof Area2D))
      throw new Error('AreaScript2D requires an authored Area2D');
    this.area = context.area;
  }
  entered(_other: Collider2D): undefined {}
  exited(_other: Collider2D): undefined {}
  override onAttach(node: Node2D): undefined {
    super.onAttach(node);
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
