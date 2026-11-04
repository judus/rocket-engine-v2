import {
  ResourceCatalogue,
  type ResourceKind,
  type ResourceReference,
} from '../resources/index.js';
import { ResourceScope, type Cleanup } from '../ResourceScope.js';
import { assertSynchronous } from '../synchronous.js';

export interface PluginContext {
  readonly resources: ResourceCatalogue;
  /** Explicit ownership: cleanup runs in reverse order on stop or failed startup. */
  own<T extends Cleanup>(resource: T): T;
  /** Only declared dependencies can be accessed during setup. */
  require<T>(plugin: RocketPlugin<T>): T;
}
export interface PluginOptions<T> {
  readonly id: string;
  readonly requires?: readonly RocketPlugin<unknown>[];
  readonly resourceTypes?: readonly ResourceKind[];
  readonly uses?: readonly ResourceReference[];
  readonly start: (context: PluginContext) => T;
}
/** Optional code module, not a node. One instance per game session, no global registry. */
export class RocketPlugin<T> {
  readonly id: string;
  readonly requires: readonly RocketPlugin<unknown>[];
  readonly resourceTypes: readonly ResourceKind[];
  readonly uses: readonly ResourceReference[];
  readonly start: (context: PluginContext) => T;
  constructor(options: PluginOptions<T>) {
    if (!options.id || options.id.trim() !== options.id)
      throw new Error('Plugin ID must be non-empty and unpadded');
    assertSynchronous(options.start, `${options.id}.start`);
    this.id = options.id;
    this.requires = Object.freeze([...(options.requires ?? [])]);
    this.resourceTypes = Object.freeze([...(options.resourceTypes ?? [])]);
    this.uses = Object.freeze(
      (options.uses ?? []).map((ref) => Object.freeze({ ...ref })),
    );
    this.start = options.start;
    Object.freeze(this);
  }
}

/** Explicit synchronous startup. Dependencies and content are validated before setup.
 * Host owns the clock; this class never schedules updates, timers or global events.
 */
export class PluginSession {
  readonly resources: ResourceCatalogue;
  readonly #services = new Map<RocketPlugin<unknown>, unknown>();
  readonly #scope = new ResourceScope();
  #disposed = false;
  constructor(
    plugins: readonly RocketPlugin<unknown>[],
    documents: unknown = [],
  ) {
    const ids = new Set<string>();
    for (const plugin of plugins) {
      if (ids.has(plugin.id)) throw new Error(`Duplicate plugin: ${plugin.id}`);
      ids.add(plugin.id);
    }
    const ordered: RocketPlugin<unknown>[] = [];
    const visiting = new Set<RocketPlugin<unknown>>();
    const visited = new Set<RocketPlugin<unknown>>();
    const visit = (plugin: RocketPlugin<unknown>): undefined => {
      if (!plugins.includes(plugin))
        throw new Error(`Missing plugin dependency: ${plugin.id}`);
      if (visiting.has(plugin))
        throw new Error(`Cyclic plugin dependency: ${plugin.id}`);
      if (visited.has(plugin)) return;
      visiting.add(plugin);
      for (const dependency of plugin.requires) visit(dependency);
      visiting.delete(plugin);
      visited.add(plugin);
      ordered.push(plugin);
    };
    for (const plugin of plugins) visit(plugin);
    this.resources = new ResourceCatalogue(
      ordered.flatMap((plugin) => plugin.resourceTypes),
      documents,
    );
    for (const plugin of ordered) {
      for (const reference of plugin.uses) this.resources.resolve(reference);
    }
    try {
      for (const plugin of ordered) {
        const scope = this.#scope.own(new ResourceScope());
        const service = plugin.start({
          resources: this.resources,
          own: (resource) => scope.own(resource),
          require: (dependency) => {
            if (!plugin.requires.includes(dependency))
              throw new Error(
                `${plugin.id}: undeclared dependency ${dependency.id}`,
              );
            return this.require(dependency);
          },
        });
        if (
          service &&
          (typeof service === 'object' || typeof service === 'function') &&
          'then' in service &&
          typeof service.then === 'function'
        ) {
          Promise.resolve(service).catch(() => {});
          throw new Error(`${plugin.id}.start must be synchronous`);
        }
        this.#services.set(plugin, service);
      }
    } catch (error) {
      try {
        this.dispose();
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Plugin startup and cleanup failed',
        );
      }
      throw error;
    }
  }
  require<T>(plugin: RocketPlugin<T>): T {
    if (this.#disposed) throw new Error('Plugin session is disposed');
    if (!this.#services.has(plugin))
      throw new Error(`Plugin is not started: ${plugin.id}`);
    return this.#services.get(plugin) as T;
  }
  dispose(): undefined {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#services.clear();
    this.#scope.dispose();
  }
}
