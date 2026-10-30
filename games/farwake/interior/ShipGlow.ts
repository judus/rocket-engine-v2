import {
  WebGLBloomPipeline,
  WebGLGpuTimer,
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

/** Demo-owned composition of existing backends. The lightless pass retains
 * depth/occlusion and authored emission, excluding direct/indirect wall lighting.
 * CPU geometry/materials and the simulation stay shared; no second scene/clock. */
export class ShipGlow {
  readonly pipeline: WebGLBloomPipeline;
  readonly emission: WebGLRenderTarget;
  readonly cpu = new Map<string, number[]>();
  readonly #frameCpu = new Map<string, number>();
  readonly #recordCpu = (stage: string, milliseconds: number): void => {
    this.#frameCpu.set(stage, (this.#frameCpu.get(stage) ?? 0) + milliseconds);
  };
  readonly timers = new Map<string, WebGLGpuTimer>();
  constructor(
    readonly gl: WebGL2RenderingContext,
    readonly profile = false,
    format: 'rgba8' | 'rgba16f' = 'rgba8',
  ) {
    this.pipeline = new WebGLBloomPipeline(gl, { format });
    try {
      this.emission = new WebGLRenderTarget(gl, 1, 1, true, {
        depthTexture: true,
        format,
      });
    } catch (error) {
      this.pipeline.dispose();
      throw error;
    }
  }
  measure<T>(name: string, draw: () => T): T {
    if (!this.profile) return draw();
    let timer = this.timers.get(name);
    if (!timer) {
      timer = new WebGLGpuTimer(this.gl);
      this.timers.set(name, timer);
    }
    timer.poll();
    const active = timer.begin();
    try {
      return draw();
    } finally {
      if (active) timer.end();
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
    this.#frameCpu.clear();
    if (this.profile) frame = { ...frame, profileCpu: this.#recordCpu };
    const needsMask = (options.strength ?? 0.6) > 0 || contact;
    if (needsMask) this.emission.resize(width, height);
    const prepared = renderer.prepareFrame(root, camera, width, height, {
      ...frame,
      ...(frame.pointShadows ? { automaticPointShadows: true } : {}),
    });
    const stats = this.pipeline.render(
      width,
      height,
      (target) => {
        const emission = needsMask
          ? this.measure('emission', () =>
              prepared.render({
                target: this.emission,
                clearColor: [0, 0, 0],
                lights: noLights,
                useNodeLights: false,
                pointShadowsEnabled: false,
                ...(frame.environment
                  ? { environment: { ...frame.environment, intensity: 0 } }
                  : {}),
              }),
            )
          : undefined;
        const scene = this.measure('scene', () =>
          prepared.render({
            target,
          }),
        );
        return {
          ...scene,
          drawCalls: scene.drawCalls + (emission?.drawCalls ?? 0),
          triangles: scene.triangles + (emission?.triangles ?? 0),
        };
      },
      {
        ...options,
        ...(this.profile
          ? {
              profilePass: (name: string, draw: () => void) =>
                this.measure(name, draw),
            }
          : {}),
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
    for (const [stage, milliseconds] of this.#frameCpu) {
      const samples = this.cpu.get(stage) ?? [];
      samples.push(milliseconds);
      if (samples.length > 64) samples.shift();
      this.cpu.set(stage, samples);
    }
    return {
      ...stats,
      drawCalls: stats.drawCalls + this.pipeline.bloom.stats.drawCalls,
      triangles: stats.triangles + this.pipeline.bloom.stats.drawCalls,
    };
  }
  dispose(): undefined {
    for (const timer of this.timers.values()) timer.dispose();
    this.timers.clear();
    this.emission.dispose();
    this.pipeline.dispose();
  }
}
