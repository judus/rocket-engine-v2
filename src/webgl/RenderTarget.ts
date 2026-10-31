/** Context-owned RGBA8 or linear RGBA16F render-to-texture surface, optionally with depth.
 * Color encoding is chosen by the producer (existing scene shaders write sRGB).
 * No canvas, scene, clock or sampler ownership. Resize replaces storage atomically.
 */
export class WebGLRenderTarget {
  #multisampleFramebuffer: WebGLFramebuffer | null = null;
  #multisampleColor: WebGLRenderbuffer | null = null;
  readonly samples: number;
  #texture: WebGLTexture | null = null;
  #framebuffer: WebGLFramebuffer | null = null;
  #depth: WebGLRenderbuffer | null = null;
  #depthTexture: WebGLTexture | null = null;
  readonly readableDepth: boolean;
  readonly format: 'rgba8' | 'rgba16f';
  #width = 0;
  #height = 0;
  #disposed = false;
  constructor(
    readonly gl: WebGL2RenderingContext,
    width: number,
    height: number,
    readonly hasDepth = true,
    options: {
      readonly depthTexture?: boolean;
      readonly format?: 'rgba8' | 'rgba16f';
      readonly samples?: number;
    } = {},
  ) {
    this.format = options.format ?? 'rgba8';
    if (!['rgba8', 'rgba16f'].includes(this.format))
      throw new Error('Invalid render target format');
    if (this.format === 'rgba16f' && !gl.getExtension('EXT_color_buffer_float'))
      throw new Error('RGBA16F requires EXT_color_buffer_float');
    this.samples = options.samples ?? 1;
    if (!Number.isSafeInteger(this.samples) || this.samples < 1)
      throw new Error('Invalid render target sample count');
    if (this.samples > 1) {
      const formats = [
        this.format === 'rgba16f' ? gl.RGBA16F : gl.RGBA8,
        ...(hasDepth ? [gl.DEPTH_COMPONENT24] : []),
      ];
      if (
        formats.some(
          (format) =>
            !Array.from(
              gl.getInternalformatParameter(
                gl.RENDERBUFFER,
                format,
                gl.SAMPLES,
              ) as Int32Array,
            ).includes(this.samples),
        )
      )
        throw new Error('Render target sample count unsupported for format');
      if (options.depthTexture)
        throw new Error('Multisampling does not expose readable depth');
    }
    this.readableDepth = options.depthTexture ?? false;
    if (this.readableDepth && !hasDepth)
      throw new Error('Readable depth requires a depth target');
    this.resize(width, height);
  }
  assertContext(gl: WebGL2RenderingContext): void {
    if (this.#disposed) throw new Error('Render target is disposed');
    if (gl !== this.gl)
      throw new Error('Render target belongs to another context');
    if (gl.isContextLost()) throw new Error('Render target context is lost');
  }
  resize(width: number, height: number): void {
    const gl = this.gl;
    this.assertContext(gl);
    const limit = Math.min(
      gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number,
    );
    if (
      ![width, height].every((v) => Number.isInteger(v) && v > 0 && v <= limit)
    )
      throw new RangeError('Render target dimensions exceed context limits');
    if (width === this.#width && height === this.#height) return;
    const texture = gl.createTexture(),
      framebuffer = gl.createFramebuffer();
    const depth =
      this.hasDepth && !this.readableDepth ? gl.createRenderbuffer() : null;
    const depthTexture = this.readableDepth ? gl.createTexture() : null;
    const multisampleFramebuffer =
      this.samples > 1 ? gl.createFramebuffer() : null;
    const multisampleColor = this.samples > 1 ? gl.createRenderbuffer() : null;
    try {
      if (
        !texture ||
        !framebuffer ||
        (this.hasDepth && !(depth || depthTexture)) ||
        (this.samples > 1 && !(multisampleFramebuffer && multisampleColor))
      )
        throw new Error('Render target allocation failed');
      gl.activeTexture(gl.TEXTURE0);
      gl.bindSampler(0, null);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        this.format === 'rgba16f' ? gl.RGBA16F : gl.RGBA8,
        width,
        height,
        0,
        gl.RGBA,
        this.format === 'rgba16f' ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
        null,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        texture,
        0,
      );
      if (multisampleFramebuffer && multisampleColor) {
        if (
          gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE
        )
          throw new Error('Resolve framebuffer incomplete');
        gl.bindFramebuffer(gl.FRAMEBUFFER, multisampleFramebuffer);
        gl.bindRenderbuffer(gl.RENDERBUFFER, multisampleColor);
        gl.renderbufferStorageMultisample(
          gl.RENDERBUFFER,
          this.samples,
          this.format === 'rgba16f' ? gl.RGBA16F : gl.RGBA8,
          width,
          height,
        );
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.RENDERBUFFER,
          multisampleColor,
        );
      }
      if (depthTexture) {
        gl.bindTexture(gl.TEXTURE_2D, depthTexture);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.DEPTH_COMPONENT24,
          width,
          height,
          0,
          gl.DEPTH_COMPONENT,
          gl.UNSIGNED_INT,
          null,
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          gl.TEXTURE_2D,
          depthTexture,
          0,
        );
      }
      if (depth) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
        if (this.samples > 1)
          gl.renderbufferStorageMultisample(
            gl.RENDERBUFFER,
            this.samples,
            gl.DEPTH_COMPONENT24,
            width,
            height,
          );
        else
          gl.renderbufferStorage(
            gl.RENDERBUFFER,
            gl.DEPTH_COMPONENT24,
            width,
            height,
          );
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          gl.RENDERBUFFER,
          depth,
        );
      }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Render target framebuffer incomplete');
    } catch (error) {
      if (multisampleFramebuffer) gl.deleteFramebuffer(multisampleFramebuffer);
      if (multisampleColor) gl.deleteRenderbuffer(multisampleColor);
      if (texture) gl.deleteTexture(texture);
      if (framebuffer) gl.deleteFramebuffer(framebuffer);
      if (depth) gl.deleteRenderbuffer(depth);
      if (depthTexture) gl.deleteTexture(depthTexture);
      throw error;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    }
    this.#release();
    this.#multisampleFramebuffer = multisampleFramebuffer;
    this.#multisampleColor = multisampleColor;
    this.#texture = texture;
    this.#framebuffer = framebuffer;
    this.#depth = depth;
    this.#depthTexture = depthTexture;
    this.#width = width;
    this.#height = height;
  }
  bind(gl: WebGL2RenderingContext): void {
    this.assertContext(gl);
    gl.bindFramebuffer(
      gl.FRAMEBUFFER,
      this.#multisampleFramebuffer ?? this.#framebuffer,
    );
    gl.viewport(0, 0, this.#width, this.#height);
  }
  /** Resolve after drawing, before sampling the color texture. Owns framebuffer state. */
  resolve(): void {
    this.assertContext(this.gl);
    if (!this.#multisampleFramebuffer) return;
    const gl = this.gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.#multisampleFramebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.#framebuffer);
    gl.disable(gl.SCISSOR_TEST);
    gl.blitFramebuffer(
      0,
      0,
      this.#width,
      this.#height,
      0,
      0,
      this.#width,
      this.#height,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  get texture(): WebGLTexture {
    this.assertContext(this.gl);
    return this.#texture!;
  }
  get depthTexture(): WebGLTexture {
    this.assertContext(this.gl);
    if (!this.#depthTexture)
      throw new Error('Target has no readable depth texture');
    return this.#depthTexture;
  }
  get width(): number {
    return this.#width;
  }
  get height(): number {
    return this.#height;
  }
  get estimatedBytes(): number {
    return (
      this.#width *
      this.#height *
      ((this.format === 'rgba16f' ? 8 : 4) *
        (this.samples > 1 ? this.samples + 1 : 1) +
        (this.hasDepth ? 4 * this.samples : 0))
    );
  }
  #release(): void {
    if (this.#multisampleFramebuffer)
      this.gl.deleteFramebuffer(this.#multisampleFramebuffer);
    if (this.#multisampleColor)
      this.gl.deleteRenderbuffer(this.#multisampleColor);
    this.#multisampleFramebuffer = null;
    this.#multisampleColor = null;
    if (this.#texture) this.gl.deleteTexture(this.#texture);
    if (this.#framebuffer) this.gl.deleteFramebuffer(this.#framebuffer);
    if (this.#depth) this.gl.deleteRenderbuffer(this.#depth);
    if (this.#depthTexture) this.gl.deleteTexture(this.#depthTexture);
    this.#depthTexture = null;
    this.#texture = null;
    this.#framebuffer = null;
    this.#depth = null;
  }
  dispose(): undefined {
    if (!this.#disposed) {
      this.#release();
      this.#disposed = true;
    }
  }
}
