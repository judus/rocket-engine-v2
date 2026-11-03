/** Serializable custom data, kept separate from Node2D and script class members. */
export type NodePropertyValue = string | number | boolean;
export type NodePropertyType = 'string' | 'number' | 'boolean';
export interface NodePropertyTypes {
  string: string;
  number: number;
  boolean: boolean;
}
export function validatePropertyKey(key: string): void {
  if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,159}$/.test(key))
    throw new Error(`Invalid custom property key: ${key}`);
}
export function validatePropertyValue(
  value: unknown,
): asserts value is NodePropertyValue {
  if (
    typeof value !== 'string' &&
    typeof value !== 'boolean' &&
    !(typeof value === 'number' && Number.isFinite(value))
  )
    throw new TypeError(
      'Custom properties require a string, finite number or boolean',
    );
}
/** Each node owns its values. Missing optional reads return undefined; typed reads never coerce. */
export class NodeProperties {
  #values = new Map<string, NodePropertyValue>();
  constructor(values: Readonly<Record<string, NodePropertyValue>> = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values))
      throw new TypeError('Custom properties must be a record');
    for (const [key, value] of Object.entries(values)) this.set(key, value);
  }
  get(key: string): NodePropertyValue | undefined;
  get<T extends NodePropertyType>(
    key: string,
    type: T,
  ): NodePropertyTypes[T] | undefined;
  get(key: string, type?: NodePropertyType): NodePropertyValue | undefined {
    validatePropertyKey(key);
    const value = this.#values.get(key);
    if (value !== undefined && type !== undefined && typeof value !== type)
      throw new TypeError(
        `Custom property ${key}: expected ${type}, received ${typeof value}`,
      );
    return value;
  }
  require(key: string): NodePropertyValue;
  require<T extends NodePropertyType>(
    key: string,
    type: T,
  ): NodePropertyTypes[T];
  require(key: string, type?: NodePropertyType): NodePropertyValue {
    const value = type === undefined ? this.get(key) : this.get(key, type);
    if (value === undefined) throw new Error(`Missing custom property: ${key}`);
    return value;
  }
  set(key: string, value: NodePropertyValue): void {
    validatePropertyKey(key);
    validatePropertyValue(value);
    this.#values.set(key, value);
  }
  has(key: string): boolean {
    return this.#values.has(key);
  }
  delete(key: string): boolean {
    return this.#values.delete(key);
  }
  /** Snapshot for ordinary array filtering and mapping. */
  entries(): [string, NodePropertyValue][] {
    return [...this.#values];
  }
  /** Fresh JSON-safe record; changing it does not mutate this node. */
  toJSON(): Record<string, NodePropertyValue> {
    return Object.fromEntries(this.#values);
  }
}
