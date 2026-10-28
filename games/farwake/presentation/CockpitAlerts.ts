import { Mesh3D } from '../../../src/3d/index.js';
import type { Node3D } from '../../../src/3d/index.js';

/** Game predicates own warning/critical meaning; only these confirmed lens owners change. */
export function cockpitAlerts(root: Node3D) {
  const names = ['Overhead_lens', 'Overhead_lens.001'] as const;
  const nodes: Node3D[] = [];
  root.traverse((node) => nodes.push(node));
  const lenses = names.map((name) => {
    const matches = nodes.filter((node) => node.name === name);
    if (matches.length !== 1 || !matches[0]!.mesh)
      throw new Error(`Missing cockpit alert lens: ${name}`);
    const node = matches[0]!;
    const mesh = node.mesh!;
    const materials = [false, true].map(
      (powered) =>
        new Mesh3D(
          mesh.geometry,
          mesh.materials.map((source) => {
            const color = source.baseColorFactor ?? [1, 1, 1, 1];
            return {
              ...source,
              baseColorFactor: [
                ...color.slice(0, 3).map((v) => v * (powered ? 1 : 0.12)),
                color[3]!,
              ],
              emissiveFactor: color
                .slice(0, 3)
                .map((v) => v * (powered ? 2 : 0)),
            };
          }),
        ),
    );
    return { node, materials };
  });
  return (warning: boolean, critical: boolean) => {
    lenses.forEach(({ node, materials }, i) => {
      node.mesh = materials[(i === 0 ? warning : critical) ? 1 : 0]!;
    });
  };
}
