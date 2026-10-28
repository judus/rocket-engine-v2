import type { GlbInstance, Node3D } from '../../../src/3d/index.js';

/** Validate every authored owner before mutating render state. Generated material
 * primitives inherit only their direct owner; authored descendants never do. */
export function shipShadowCasters(instance: GlbInstance): number {
  const authored = new Set(instance.nodes);
  const assignments = new Map<Node3D, boolean>();
  let owners = 0;
  for (const node of instance.nodes) {
    const primitives = node.children.filter(
      (child) => !authored.has(child) && child.mesh,
    );
    if (!node.mesh && !primitives.length) continue;
    const value = node.extras.shadowCaster;
    if (typeof value !== 'boolean')
      throw new Error(
        `Ship shadows: missing/invalid shadowCaster on ${node.name}`,
      );
    owners++;
    assignments.set(node, value);
    for (const primitive of primitives) assignments.set(primitive, value);
  }
  instance.root.traverse((node) => {
    if (node.mesh && !assignments.has(node))
      throw new Error(`Ship shadows: unowned primitive ${node.name}`);
  });
  for (const [node, value] of assignments) node.castsShadow = value;
  return owners;
}
