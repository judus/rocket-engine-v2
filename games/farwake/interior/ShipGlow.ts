import {
  WebGLBloomPipeline,
  WebGLRenderTarget,
} from '../../../src/webgl/index.js';
import type {
  BloomOptions,
  WebGLMeshRenderer3D,
} from '../../../src/webgl/index.js';
import type {
  Light3D,
  Node3D,
  PerspectiveCamera,
} from '../../../src/3d/index.js';

export const shipGlow: BloomOptions = Object.freeze({
  threshold: 0.5,
  strength: 0.4,
  radius: 1.8,
});
type Frame = NonNullable<Parameters<WebGLMeshRenderer3D['render']>[4]>;
const noLights: readonly Light3D[] = Object.freeze([]);
const emissionLights = () => noLights;

/** Demo-owned composition of existing backends. The lightless pass retains
 * depth/occlusion and authored emission, excluding direct/indirect wall lighting.
 * CPU geometry/materials and the simulation stay shared; no second scene/clock. */
export class ShipGlow {
  readonly pipeline: WebGLBloomPipeline;
  readonly emission: WebGLRenderTarget;
  constructor(gl: WebGL2RenderingContext) {
    this.pipeline = new WebGLBloomPipeline(gl);
    try {
      this.emission = new WebGLRenderTarget(gl, 1, 1, true, {
        depthTexture: true,
      });
    } catch (error) {
      this.pipeline.dispose();
      throw error;
    }
  }
  render(
    renderer: WebGLMeshRenderer3D,
    root: Node3D,
    camera: PerspectiveCamera,
    width: number,
    height: number,
    frame: Frame,
    options: BloomOptions,
    contact = false,
  ) {
    const needsMask = (options.strength ?? 0.6) > 0 || contact;
    if (needsMask) this.emission.resize(width, height);
    const stats = this.pipeline.render(
      width,
      height,
      (target) => {
        const emission = needsMask
          ? renderer.render(root, camera, width, height, {
              ...frame,
              target: this.emission,
              clearColor: [0, 0, 0],
              lights: noLights,
              lightsForNode: emissionLights,
              pointShadowsEnabled: false,
              ...(frame.environment
                ? { environment: { ...frame.environment, intensity: 0 } }
                : {}),
            })
          : undefined;
        const scene = renderer.render(root, camera, width, height, {
          ...frame,
          target,
        });
        return {
          ...scene,
          drawCalls: scene.drawCalls + (emission?.drawCalls ?? 0),
          triangles: scene.triangles + (emission?.triangles ?? 0),
        };
      },
      {
        ...options,
        ...(needsMask ? { glowSource: this.emission } : {}),
        ...(contact
          ? {
              contact: {
                source: this.emission,
                near: camera.near,
                far: camera.far,
                tanHalfFov: Math.tan(camera.verticalFov / 2),
                radius: 0.25,
                strength: 0.22,
              },
            }
          : {}),
      },
    );
    return {
      ...stats,
      drawCalls: stats.drawCalls + this.pipeline.bloom.stats.drawCalls,
      triangles: stats.triangles + this.pipeline.bloom.stats.drawCalls,
    };
  }
  dispose(): undefined {
    this.emission.dispose();
    this.pipeline.dispose();
  }
}
