/** Authored definitions are JSON, never live nodes, services or mutable save state. */
export type ResourceValue =
  | null
  | boolean
  | number
  | string
  | ResourceValue[]
  | { [key: string]: ResourceValue };
export type ReadonlyData<T> = T extends object
  ? { readonly [K in keyof T]: ReadonlyData<T[K]> }
  : T;

/** Copy at the external boundary, rejecting values JSON would silently discard. */
function copyData(
  value: unknown,
  path: string,
  ancestors = new Set<object>(),
): ResourceValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!value || typeof value !== 'object')
    throw new Error(`${path}: expected JSON data`);
  if (ancestors.has(value)) throw new Error(`${path}: cyclic data`);
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  )
    throw new Error(`${path}: expected a plain object`);
  ancestors.add(value);
  const result: ResourceValue = Array.isArray(value)
    ? Array.from(value, (item: unknown, i) =>
        copyData(item, `${path}[${i}]`, ancestors),
      )
    : Object.fromEntries(
        Object.entries(value).map(([key, item]: [string, unknown]) => [
          key,
          copyData(item, `${path}.${key}`, ancestors),
        ]),
      );
  ancestors.delete(value);
  Object.freeze(result);
  return result;
}

export interface ResourceReference {
  readonly type: string;
  readonly id: string;
}
export interface ResourceDocument extends ResourceReference {
  readonly version: number;
  readonly data: unknown;
}
export interface Resource<T> extends ResourceReference {
  readonly version: number;
  readonly data: ReadonlyData<T>;
}
export interface ResourceKind {
  readonly id: string;
  readonly version: number;
  decode(data: unknown): unknown;
  references(data: unknown): readonly ResourceReference[];
}

/** A type owns its boundary validator. Versions are exact; migrate files offline. */
export class ResourceType<T> implements ResourceKind {
  constructor(
    readonly id: string,
    readonly version: number,
    private readonly parse: (data: unknown) => T,
    private readonly dependencies: (
      data: ReadonlyData<T>,
    ) => readonly ResourceReference[] = () => [],
  ) {
    identifier(id, 'Resource type');
    if (!Number.isSafeInteger(version) || version < 1)
      throw new Error(`${id}: invalid resource version`);
    Object.freeze(this);
  }
  decode(data: unknown): unknown {
    return this.parse(data);
  }
  references(data: unknown): readonly ResourceReference[] {
    return this.dependencies(data as ReadonlyData<T>);
  }
  ref(id: string): ResourceReference {
    identifier(id, 'Resource reference');
    return Object.freeze({ type: this.id, id });
  }
}

function identifier(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || !value.length || value.trim() !== value)
    throw new Error(`${label}: expected a non-empty, unpadded identifier`);
}

/** An immutable, fully validated snapshot. Construction never publishes partial content.
 * References are IDs, not recursive object pointers: reference cycles are allowed.
 * Loading bytes is the host's job; use the same catalogue in Node, browsers and Atlas.
 */
export class ResourceCatalogue {
  readonly #types = new Map<string, ResourceKind>();
  readonly #resources = new Map<string, Resource<unknown>>();
  readonly #references = new Map<string, readonly ResourceReference[]>();
  constructor(types: readonly ResourceKind[], documents: unknown) {
    for (const type of types) {
      if (this.#types.has(type.id))
        throw new Error(`Duplicate resource type: ${type.id}`);
      this.#types.set(type.id, type);
    }
    const input = copyData(documents, 'Resources');
    if (!Array.isArray(input)) throw new Error('Resources: expected an array');
    for (const raw of input) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        throw new Error('Invalid resource document');
      const { id, type, version, data } = raw;
      identifier(id, 'Resource ID');
      identifier(type, `${id} type`);
      if (Object.keys(raw).sort().join(',') !== 'data,id,type,version')
        throw new Error(`${id}: expected id, type, version and data only`);
      if (this.#resources.has(id))
        throw new Error(`Duplicate resource ID: ${id}`);
      const kind = this.#types.get(type);
      if (!kind) throw new Error(`${id}: unknown resource type ${type}`);
      if (version !== kind.version)
        throw new Error(
          `${id}: expected ${type} version ${kind.version}, received ${String(version)}`,
        );
      try {
        const parsed = copyData(kind.decode(data), `${id}.data`);
        this.#resources.set(
          id,
          Object.freeze({ id, type, version: kind.version, data: parsed }),
        );
        const refs = kind.references(parsed).map((ref) => {
          identifier(ref.id, `${id} reference ID`);
          identifier(ref.type, `${id} reference type`);
          return Object.freeze({ id: ref.id, type: ref.type });
        });
        this.#references.set(id, Object.freeze(refs));
      } catch (cause) {
        throw new Error(`Invalid resource ${id} (${type})`, { cause });
      }
    }
    for (const [id, refs] of this.#references) {
      for (const ref of refs) {
        const target = this.#resources.get(ref.id);
        if (!target) throw new Error(`${id}: missing resource ${ref.id}`);
        if (target.type !== ref.type)
          throw new Error(
            `${id}: ${ref.id} must have type ${ref.type}, received ${target.type}`,
          );
      }
    }
  }
  require<T>(type: ResourceType<T>, id: string): Resource<T> {
    this.assertType(type);
    return this.resolve(type.ref(id)) as Resource<T>;
  }
  /** Untyped lookup for dependency validation and editor reference pickers. */
  resolve(reference: ResourceReference): Resource<unknown> {
    const resource = this.#resources.get(reference.id);
    if (!resource) throw new Error(`Unknown resource: ${reference.id}`);
    if (resource.type !== reference.type)
      throw new Error(
        `${reference.id}: expected resource type ${reference.type}`,
      );
    return resource;
  }
  all<T>(type: ResourceType<T>): readonly Resource<T>[] {
    this.assertType(type);
    return Object.freeze(
      [...this.#resources.values()].filter(
        (resource) => resource.type === type.id,
      ),
    ) as readonly Resource<T>[];
  }
  references(id: string): readonly ResourceReference[] {
    const refs = this.#references.get(id);
    if (!refs) throw new Error(`Unknown resource: ${id}`);
    return refs;
  }
  usedBy(id: string): readonly string[] {
    if (!this.#resources.has(id)) throw new Error(`Unknown resource: ${id}`);
    return Object.freeze(
      [...this.#references]
        .filter(([, refs]) => refs.some((ref) => ref.id === id))
        .map(([owner]) => owner),
    );
  }
  private assertType(type: ResourceKind): undefined {
    if (this.#types.get(type.id) !== type)
      throw new Error(`Resource type is not registered: ${type.id}`);
  }
}
