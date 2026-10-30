import type { Node3D } from './Node3D.js';
import type { Mesh3D } from './Mesh3D.js';
import type { Matrix4 } from './Matrix4.js';
import { validatePointShadows } from './PointShadow.js';
import type { PointShadows3D } from './PointShadow.js';

/** Detect authored shadow-source and opaque caster changes before camera culling.
 * The current backend owns one atlas: a change invalidates that atlas, not just
 * selected lamp layers. Camera movement and non-casters do not invalidate it. */
export class PointShadowTracker3D {
  #opaqueMeshes = new WeakMap<Mesh3D, boolean>();
  #casters = new Map<Node3D, { mesh: Mesh3D; world: Matrix4 }>();
  #source: PointShadows3D | undefined;
  #signature = '';
  #prepared: PointShadows3D | undefined;
  #revision = 0;
  // Mesh3D freezes geometry and materials. Replacing the mesh is the only
  // way to change coverage; transforms/visibility/opacity remain per-node checks.
  #isOpaque(mesh: Mesh3D): boolean {
    let opaque = this.#opaqueMeshes.get(mesh);
    if (opaque === undefined) {
      opaque =
        mesh.geometry.faces.length > 0 &&
        !mesh.geometry.faces.some((face) => {
          const material = mesh.materials[face.material]!;
          return (
            (material.opacity ?? 1) !== 1 ||
            material.screenDoor ||
            material.textureAlpha
          );
        });
      this.#opaqueMeshes.set(mesh, opaque);
    }
    return opaque;
  }
  update(root: Node3D, source: PointShadows3D): PointShadows3D {
    const signature = JSON.stringify(source);
    let changed = source !== this.#source || signature !== this.#signature;
    const casters = new Map<Node3D, { mesh: Mesh3D; world: Matrix4 }>();
    root.traverse((node, world) => {
      if (
        !node.mesh ||
        !node.castsShadow ||
        node.worldOpacity() !== 1 ||
        !this.#isOpaque(node.mesh)
      )
        return;
      const old = this.#casters.get(node);
      if (!old || old.mesh !== node.mesh || old.world !== world) changed = true;
      casters.set(
        node,
        old && old.mesh === node.mesh && old.world === world
          ? old
          : { mesh: node.mesh, world },
      );
    });
    if (casters.size !== this.#casters.size) changed = true;
    if (changed || !this.#prepared) {
      validatePointShadows(source);
      if (this.#revision === Number.MAX_SAFE_INTEGER)
        throw new Error('Shadow revision exhausted');
      this.#prepared = Object.freeze({ ...source, revision: ++this.#revision });
      this.#source = source;
      this.#signature = signature;
      this.#casters = casters;
    }
    return this.#prepared;
  }
}
