import { Node3D } from '../../../src/3d/index.js';

/** Authored metre geometry: reflect glTF depth once, without fitting or relocation. */
export function mountCockpitModel(modelRoot: Node3D) {
  const assembly = new Node3D('source coordinates');
  assembly.transform = { ...assembly.transform, scale: { x: 1, y: 1, z: -1 } };
  assembly.add(modelRoot);
  return { assembly };
}
