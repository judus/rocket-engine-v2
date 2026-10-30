import type { Node3D } from './Node3D.js';
import type { Mesh3D } from './Mesh3D.js';
import type { Matrix4 } from './Matrix4.js';
import { validatePointShadows } from './PointShadow.js';
import type { PointShadows3D } from './PointShadow.js';

/** Detect authored shadow-source and opaque caster changes before camera culling.
 * The current backend owns one atlas: a change invalidates that atlas, not just
 * selected lamp layers. Camera movement and non-casters do not invalidate it. */
export class PointShadowTracker3D {
  #casters = new Map<Node3D, { mesh: Mesh3D; world: Matrix4 }>();
  #source: PointShadows3D | undefined;
  #signature = '';
  #prepared: PointShadows3D | undefined;
  #revision = 0;
  update(root: Node3D, source: PointShadows3D): PointShadows3D {
    const signature = JSON.stringify(source);
    let changed = source !== this.#source || signature !== this.#signature;
    const casters = new Map<Node3D, { mesh: Mesh3D; world: Matrix4 }>();
    root.traverse((node, world) => {
      if (
        !node.mesh ||
        !node.castsShadow ||
        node.worldOpacity() !== 1 ||
        !node.mesh.geometry.faces.length ||
        node.mesh.geometry.faces.some((face) => {
          const material = node.mesh!.materials[face.material]!;
          return (
            (material.opacity ?? 1) !== 1 ||
            material.screenDoor ||
            material.textureAlpha
          );
        })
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
