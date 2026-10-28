import { Mesh3D } from '../../../src/3d/index.js';
import type { GlbInstance } from '../../../src/3d/index.js';

/** Shared accepted room lighting: dim corridors, brighter workrooms, readable ceilings. */
export function shipMood(
  instance: GlbInstance,
  readableCeilings = true,
): GlbInstance {
  const authored = new Set(instance.nodes);
  for (const node of instance.nodes) {
    if (
      !readableCeilings ||
      (node.extras.walkingRole !== 'ceiling-finish' &&
        node.extras.walkingRole !== 'roof')
    )
      continue;
    for (const part of [
      node,
      ...node.children.filter((child) => !authored.has(child)),
    ])
      if (part.mesh)
        part.mesh = new Mesh3D(
          part.mesh.geometry,
          part.mesh.materials.map((material) => ({
            ...material,
            environmentIntensityScale: 0.25 / 0.08,
          })),
        );
  }
  const brighter = /^(Galley|Engineering|Cargo)_light(_2)?_source$/;
  return {
    ...instance,
    lights: instance.lights.map((light) => ({
      ...light,
      intensity:
        light.intensity *
        (/^(Lower|Upper)_corridor_light_.*_source$/.test(light.node.name)
          ? 0.3
          : brighter.test(light.node.name)
            ? 1.6
            : 1),
    })),
  };
}
