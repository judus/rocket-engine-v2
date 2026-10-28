import { createShadowProgram } from './ShadowPass.js';
import type { ShadowDraw } from './ShadowPass.js';
import type { PointShadows3D } from '../3d/PointShadow.js';
import {
  validatePointShadows,
  pointShadowMatrices,
} from '../3d/PointShadow.js';
import { identityMatrix, multiplyMatrices } from '../3d/Matrix4.js';
/** Context-owned static depth-array atlas. Uses existing renderer VAOs, including
 * off-camera opaque casters. Explicit revision invalidates; context restoration
 * creates a fresh owner and captures again. */
export class WebGLPointShadowPass {
  #program: WebGLProgram;
  #transform: WebGLUniformLocation;
  #texture: WebGLTexture | null = null;
  #framebuffer: WebGLFramebuffer | null = null;
  #size = 0;
  #layers = 0;
  #builds = 0;
  #draws = 0;
  #triangles = 0;
  #disposed = false;
  #source: PointShadows3D | undefined;
  #revision = -1;
  constructor(readonly gl: WebGL2RenderingContext) {
    const resource = createShadowProgram(gl);
    this.#program = resource.program;
    this.#transform = resource.transform;
  }
  needsUpdate(source: PointShadows3D): boolean {
    return this.#source !== source || this.#revision !== source.revision;
  }
  render(draws: readonly ShadowDraw[], source: PointShadows3D): void {
    if (this.#disposed || this.gl.isContextLost())
      throw new Error('Point shadow pass unavailable');
    if (!this.needsUpdate(source)) return;
    validatePointShadows(source);
    const gl = this.gl,
      size = source.resolution ?? 256,
      layers = source.lights.length * 6;
    if (
      size > (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) ||
      layers > (gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number)
    )
      throw new Error('Point shadow atlas exceeds context limits');
    const prepared = source.lights.flatMap((light) =>
      pointShadowMatrices(light, source.near ?? 0.03).map((view) =>
        draws
          .filter((d) => d.castsShadow !== false)
          .map((draw) => {
            const matrix = new Float32Array(
              multiplyMatrices(view, draw.world ?? identityMatrix),
            );
            if (!Array.from(matrix).every(Number.isFinite))
              throw new Error('Point shadow transform must be Float32-finite');
            return { draw, matrix };
          }),
      ),
    );
    if (size !== this.#size || layers !== this.#layers) {
      const texture = gl.createTexture(),
        framebuffer = gl.createFramebuffer();
      if (!texture || !framebuffer) {
        if (texture) gl.deleteTexture(texture);
        if (framebuffer) gl.deleteFramebuffer(framebuffer);
        throw new Error('Point shadow allocation failed');
      }
      try {
        gl.activeTexture(gl.TEXTURE0 + 10);
        gl.bindSampler(10, null);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
        gl.texImage3D(
          gl.TEXTURE_2D_ARRAY,
          0,
          gl.DEPTH_COMPONENT24,
          size,
          size,
          layers,
          0,
          gl.DEPTH_COMPONENT,
          gl.UNSIGNED_INT,
          null,
        );
        gl.texParameteri(
          gl.TEXTURE_2D_ARRAY,
          gl.TEXTURE_MIN_FILTER,
          gl.NEAREST,
        );
        gl.texParameteri(
          gl.TEXTURE_2D_ARRAY,
          gl.TEXTURE_MAG_FILTER,
          gl.NEAREST,
        );
        gl.texParameteri(
          gl.TEXTURE_2D_ARRAY,
          gl.TEXTURE_WRAP_S,
          gl.CLAMP_TO_EDGE,
        );
        gl.texParameteri(
          gl.TEXTURE_2D_ARRAY,
          gl.TEXTURE_WRAP_T,
          gl.CLAMP_TO_EDGE,
        );
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.NONE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTextureLayer(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          texture,
          0,
          0,
        );
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
        if (
          gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE
        )
          throw new Error('Incomplete point shadow framebuffer');
      } catch (error) {
        gl.deleteTexture(texture);
        gl.deleteFramebuffer(framebuffer);
        throw error;
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this.unbind();
      }
      if (this.#texture) gl.deleteTexture(this.#texture);
      if (this.#framebuffer) gl.deleteFramebuffer(this.#framebuffer);
      this.#texture = texture;
      this.#framebuffer = framebuffer;
      this.#size = size;
      this.#layers = layers;
    }
    this.#draws = 0;
    this.#triangles = 0;
    try {
      this.unbind();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.#framebuffer);
      gl.viewport(0, 0, size, size);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.RASTERIZER_DISCARD);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.depthRange(0, 1);
      gl.clearDepth(1);
      gl.colorMask(false, false, false, false);
      gl.useProgram(this.#program);
      prepared.forEach((views, layer) => {
        gl.framebufferTextureLayer(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          this.#texture,
          0,
          layer,
        );
        gl.clear(gl.DEPTH_BUFFER_BIT);
        for (const { draw, matrix } of views) {
          gl.bindVertexArray(draw.vao);
          gl.uniformMatrix4fv(this.#transform, false, matrix);
          gl.drawArrays(gl.TRIANGLES, 0, draw.vertexCount);
          this.#draws++;
          this.#triangles += draw.vertexCount / 3;
        }
      });
    } finally {
      gl.bindVertexArray(null);
      gl.useProgram(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.colorMask(true, true, true, true);
    }
    this.#source = source;
    this.#revision = source.revision;
    this.#builds++;
  }
  bind(): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + 10);
    gl.bindSampler(10, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.#texture);
  }
  unbind(): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + 10);
    gl.bindSampler(10, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.activeTexture(gl.TEXTURE0);
  }
  get stats() {
    return {
      builds: this.#builds,
      resolution: this.#size,
      layers: this.#layers,
      depthBytes: this.#size * this.#size * this.#layers * 4,
      drawCalls: this.#draws,
      triangles: this.#triangles,
    };
  }
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    const gl = this.gl;
    if (this.#texture) gl.deleteTexture(this.#texture);
    if (this.#framebuffer) gl.deleteFramebuffer(this.#framebuffer);
    gl.deleteProgram(this.#program);
    this.#texture = null;
    this.#framebuffer = null;
    this.#size = 0;
    this.#layers = 0;
    this.#source = undefined;
    this.#revision = -1;
  }
}
