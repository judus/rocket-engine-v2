import type { Mesh3D } from './Mesh3D.js';
import type { Transform3D } from './Transform3D.js';
import {
  identityMatrix,
  multiplyMatrices,
  transformMatrix,
} from './Matrix4.js';
import type { Matrix4 } from './Matrix4.js';

/** Scene-owned data. No registration, clock, DOM listeners or external resources. */
export class Node3D {
  transform: Transform3D = {
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
  };
  #matrix: Matrix4 | null = null;
  /** Exact imported affine transform. Overrides TRS until cleared. */
  get matrix(): Matrix4 | null {
    return this.#matrix;
  }
  set matrix(value: Matrix4 | null) {
    if (
      value &&
      (value.length !== 16 ||
        !Array.from(value).every(Number.isFinite) ||
        value[3] !== 0 ||
        value[7] !== 0 ||
        value[11] !== 0 ||
        value[15] !== 1)
    )
      throw new Error('Node matrix must be finite and affine');
    this.#matrix = value ? (Object.freeze([...value]) as Matrix4) : null;
  }
  extras: Readonly<Record<string, unknown>> = Object.freeze({});
  mesh: Mesh3D | null = null;
  visible = true;
  #opacity = 1;
  #renderOrder = 0;
  /** Translucent primitive order before depth sorting; larger values draw later.
   * Explicit per node, not inherited. Depth testing remains enabled.
   */
  get renderOrder(): number {
    return this.#renderOrder;
  }
  set renderOrder(value: number) {
    if (!Number.isSafeInteger(value))
      throw new Error('Render order must be a safe integer');
    this.#renderOrder = value;
  }

  /** WebGL coverage multiplier inherited by descendants, independent of mesh uploads. */
  get opacity(): number {
    return this.#opacity;
  }
  set opacity(value: number) {
    if (!Number.isFinite(value) || value < 0 || value > 1)
      throw new Error('Node opacity must be finite in 0..1');
    this.#opacity = value;
  }
  worldOpacity(): number {
    return this.#opacity * (this.#parent?.worldOpacity() ?? 1);
  }
  /** Optional shadow backend flags, independent of mesh/material identity. */
  castsShadow = true;
  receivesShadow = true;
  #parent: Node3D | null = null;
  #children = new Set<Node3D>();
  constructor(readonly name = '') {}
  get parent(): Node3D | null {
    return this.#parent;
  }
  get children(): readonly Node3D[] {
    return [...this.#children];
  }

  /** Reparent with local transform preserved. Cycles reject before mutation. */
  add(child: Node3D): this {
    for (
      let ancestor: Node3D | null = this;
      ancestor;
      ancestor = ancestor.#parent
    )
      if (ancestor === child)
        throw new Error('A node hierarchy cannot contain cycles');
    child.#parent?.remove(child);
    this.#children.add(child);
    child.#parent = this;
    return this;
  }
  remove(child: Node3D): this {
    if (this.#children.delete(child)) child.#parent = null;
    return this;
  }
  #trs: readonly number[] = [];
  #local: Matrix4 | null = null;
  #world: Matrix4 | null = null;
  #worldLocal: Matrix4 | null = null;
  #worldParent: Matrix4 | null = null;
  #resolveWorld(parent: Matrix4): Matrix4 {
    let local = this.#matrix;
    if (!local) {
      const { position: p, rotation: r, scale: s } = this.transform;
      const old = this.#trs;
      if (
        !this.#local ||
        !Object.is(p.x, old[0]) ||
        !Object.is(p.y, old[1]) ||
        !Object.is(p.z, old[2]) ||
        !Object.is(r.x, old[3]) ||
        !Object.is(r.y, old[4]) ||
        !Object.is(r.z, old[5]) ||
        !Object.is(s.x, old[6]) ||
        !Object.is(s.y, old[7]) ||
        !Object.is(s.z, old[8])
      ) {
        // Validate before publishing: nested vector edits remain immediately visible.
        this.#local = Object.freeze(transformMatrix(this.transform));
        this.#trs = [p.x, p.y, p.z, r.x, r.y, r.z, s.x, s.y, s.z];
      }
      local = this.#local;
    }
    if (
      !this.#world ||
      local !== this.#worldLocal ||
      parent !== this.#worldParent
    ) {
      this.#world = Object.freeze(multiplyMatrices(parent, local));
      this.#worldLocal = local;
      this.#worldParent = parent;
    }
    return this.#world;
  }
  worldMatrix(): Matrix4 {
    return this.#resolveWorld(this.#parent?.worldMatrix() ?? identityMatrix);
  }
  /** Visit owned nodes, including invisible subtrees, without resolving transforms.
   * Suitable for resource ownership; render visibility is a separate concern. */
  traverseNodes(visitor: (node: Node3D) => void): void {
    visitor(this);
    for (const child of this.#children) child.traverseNodes(visitor);
  }
  /** Reads current transforms lazily; unchanged matrices are reused without an update-order contract. */
  traverse(visitor: (node: Node3D, world: Matrix4) => void): void {
    this.#visit(visitor, this.#parent?.worldMatrix() ?? identityMatrix);
  }
  #visit(
    visitor: (node: Node3D, world: Matrix4) => void,
    parent: Matrix4,
  ): void {
    if (!this.visible) return;
    const world = this.#resolveWorld(parent);
    visitor(this, world);
    for (const child of this.#children) child.#visit(visitor, world);
  }
}
