import { Mesh3D } from '../../../src/3d/index.js';
import type { GlbInstance } from '../../../src/3d/index.js';

// Equal mix of the authored cool [0.69, 0.86, 1] and warm [1, 0.76, 0.49]
// room lights, in linear RGB. Diffusers and their emitted light share one hue.
const lampColor = [0.845, 0.81, 0.745] as const;

/** Shared accepted room lighting: dim corridors, brighter workrooms, readable ceilings. */
export function shipMood(
  instance: GlbInstance,
  readableCeilings = true,
): GlbInstance {
  const authored = new Set(instance.nodes);
  for (const node of instance.nodes) {
    const ceiling =
      readableCeilings &&
      (node.extras.walkingRole === 'ceiling-finish' ||
        node.extras.walkingRole === 'roof');
    const fixture =
      node.extras.lightingFixture === true &&
      node.extras.emissiveFaceOnly === true;
    if (!ceiling && !fixture) continue;
    for (const part of [
      node,
      ...node.children.filter((child) => !authored.has(child)),
    ])
      if (part.mesh)
        part.mesh = new Mesh3D(
          part.mesh.geometry,
          part.mesh.materials.map((material) => {
            const emission = Math.max(
              ...(material.emissiveFactor ?? [0, 0, 0]),
            );
            return {
              ...material,
              ...(ceiling ? { environmentIntensityScale: 0.25 / 0.08 } : {}),
              ...(fixture && emission > 0
                ? {
                    color: '#ede8e0',
                    emissiveFactor: lampColor.map(
                      (channel) => channel * emission,
                    ) as [number, number, number],
                  }
                : {}),
            };
          }),
        );
  }
  const brighter = /^(Galley|Engineering|Cargo)_light(_2)?_source$/;
  return {
    ...instance,
    lights: instance.lights.map((light) => ({
      ...light,
      color: lampColor,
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
