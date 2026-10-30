import { displaySettings } from './LightingDisplay.js';
import type { ToneMapping3D } from './LightingDisplay.js';
import { WebGLRenderTarget } from './RenderTarget.js';

/** Display-referred tint multipliers, normalized to retain neutral luminance.
 * Each RGB tuple is in 0..1 and must have a nonzero channel. */
export interface ColorGrade {
  readonly shadows: readonly [number, number, number];
  readonly midtones: readonly [number, number, number];
  readonly highlights: readonly [number, number, number];
  readonly strength: number;
}
export interface ContactShading {
  readonly source: WebGLRenderTarget;
  readonly near: number;
  readonly far: number;
  readonly tanHalfFov: number;
  readonly radius?: number;
  readonly strength?: number;
}
export interface BloomOptions {
  /** Final display transform for a linear RGBA16F scene only. */
  readonly exposure?: number;
  readonly toneMapping?: ToneMapping3D;
  /** Optional non-nesting instrumentation around individual GPU draw passes. */
  readonly profilePass?: (name: string, draw: () => void) => void;
  /** Edge-adaptive AA with display-space contrast detection; HDR taps blend linear radiance. No temporal history. */
  readonly antialias?: boolean;
  /** Short-range screen-space contact approximation, with emissive protection. */
  readonly contact?: ContactShading;
  /** Optional extraction input with the same encoding as the scene (for example an emissive-only scene).
   * Must share the scene's context, format and dimensions. Caller retains ownership. */
  readonly glowSource?: WebGLRenderTarget;
  /** Linear RGB peak-channel threshold (0..1 for RGBA8, 0..64 for HDR), with a fixed 0.08 soft transition. */
  readonly threshold?: number;
  readonly strength?: number;
  /** Gaussian sample spacing in half-resolution texels, 0..8. */
  readonly radius?: number;
  /** Optional display-referred curve, 0..1. Lifts midtones, preserves black/white.
   * Composite output only; zero is identity. No HDR recovery or extra render pass. */
  readonly midtoneLift?: number;
  /** Optional three-way tint, strength 0..1; composite only, after midtone lift. */
  readonly colorGrade?: ColorGrade;
  readonly view?: 'composite' | 'scene' | 'bright' | 'bloom';
}
const vertex = `#version 300 es
out vec2 uv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.0-1.0,0.0,1.0);}`;
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D sourceMap;
uniform sampler2D sceneMap;
uniform highp sampler2D contactDepth;
uniform sampler2D emissionMap;
uniform bool linearInput;
uniform float exposure;
uniform int toneMapping;
uniform bool antialiasEnabled;
uniform bool contactEnabled;
uniform vec4 contactProjection;
uniform vec2 contactParameters;
uniform int mode;
uniform int view;
uniform vec2 direction;
uniform float threshold;
uniform float strength;
uniform float midtoneLift;
uniform float gradeStrength;
uniform vec3 shadowTint;
uniform vec3 midtoneTint;
uniform vec3 highlightTint;
out vec4 pixel;
vec3 decode(vec3 c){return mix(pow((c+0.055)/1.055,vec3(2.4)),c/12.92,lessThanEqual(c,vec3(0.04045)));}
vec3 encode(vec3 c){c=clamp(c,0.0,1.0);return mix(1.055*pow(c,vec3(1.0/2.4))-0.055,12.92*c,lessThanEqual(c,vec3(0.0031308)));}
vec3 linearColor(vec3 c){return linearInput?c:decode(c);}
vec3 displayColor(vec3 c){
  if(linearInput){
    c=max(c*exposure,vec3(0.0));
    if(toneMapping==1)c=clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14),0.0,1.0);
  }
  return encode(c);
}
float aaLuma(vec3 c){return dot(linearInput?displayColor(c):c,vec3(.299,.587,.114));}
vec3 sceneColor(vec2 at){
  vec3 m=texture(sceneMap,at).rgb;
  if(!antialiasEnabled)return m;
  vec2 t=1.0/vec2(textureSize(sceneMap,0));
  vec3 nw=texture(sceneMap,at+vec2(-1,1)*t).rgb,ne=texture(sceneMap,at+vec2(1,1)*t).rgb;
  vec3 sw=texture(sceneMap,at+vec2(-1,-1)*t).rgb,se=texture(sceneMap,at+vec2(1,-1)*t).rgb;
  float a=aaLuma(nw),b=aaLuma(ne),c=aaLuma(sw),d=aaLuma(se),e=aaLuma(m);
  float lo=min(e,min(min(a,b),min(c,d))),hi=max(e,max(max(a,b),max(c,d)));
  if(hi-lo<max(.0312,hi*.125))return m;
  vec2 direction=vec2(-((a+b)-(c+d)),(b+d)-(a+c));
  float reduce=max((a+b+c+d)*.03125,.0078125);
  direction=clamp(direction/(min(abs(direction.x),abs(direction.y))+reduce),vec2(-8),vec2(8))*t;
  vec3 aa=.5*(texture(sceneMap,at+direction*(-1.0/6.0)).rgb+texture(sceneMap,at+direction*(1.0/6.0)).rgb);
  vec3 bb=aa*.5+.25*(texture(sceneMap,at-direction*.5).rgb+texture(sceneMap,at+direction*.5).rgb);
  float lb=aaLuma(bb);return lb<lo||lb>hi?aa:bb;
}
vec3 contactPosition(vec2 at){
  float depth=texture(contactDepth,at).r;
  float z=contactProjection.x*contactProjection.y/(contactProjection.y-depth*(contactProjection.y-contactProjection.x));
  return vec3((at*2.0-1.0)*vec2(contactProjection.w,1.0)*contactProjection.z*z,z);
}
float contactVisibility(vec2 at){
  if(!contactEnabled || texture(contactDepth,at).r>=.999999)return 1.0;
  vec2 size=vec2(textureSize(contactDepth,0)),t=1.0/size;
  vec3 p=contactPosition(at);
  vec3 xf=contactPosition(at+vec2(t.x,0))-p,xb=p-contactPosition(at-vec2(t.x,0));
  vec3 yf=contactPosition(at+vec2(0,t.y))-p,yb=p-contactPosition(at-vec2(0,t.y));
  vec3 x=dot(xf,xf)<dot(xb,xb)?xf:xb,y=dot(yf,yf)<dot(yb,yb)?yf:yb;
  vec3 n=cross(x,y);float nl=length(n);if(nl<1e-9)return 1.0;n/=nl;if(dot(n,-p)<0.0)n=-n;
  float radius=contactParameters.x,occlusion=0.0;
  float pixels=min(32.0,radius*size.y/(2.0*contactProjection.z*p.z));
  for(int i=0;i<16;i++){
    float angle=float(i)*.7853981634,ring=i<8?.35:.85;
    vec2 qUv=at+vec2(cos(angle),sin(angle))*pixels*ring/size;
    if(any(lessThan(qUv,t*.5))||any(greaterThan(qUv,vec2(1.0)-t*.5))||texture(contactDepth,qUv).r>=.999999)continue;
    vec3 delta=contactPosition(qUv)-p;float distance=length(delta);
    if(distance<.001||distance>radius)continue;
    float horizon=dot(n,delta)/distance;
    occlusion+=smoothstep(.06,.35,horizon)*(1.0-smoothstep(radius*.25,radius,distance));
  }
  return 1.0-contactParameters.y*min(occlusion/8.0,1.0);
}
void main(){
  if(mode==0){
    // Decode/extract each source tap before averaging into the half-size target.
    vec2 texel=1.0/vec2(textureSize(sourceMap,0));vec3 result=vec3(0.0);
    for(int y=0;y<2;y++)for(int x=0;x<2;x++){
      vec3 c=linearColor(texture(sourceMap,uv+(vec2(float(x),float(y))-0.5)*texel).rgb);
      result+=c*smoothstep(threshold,threshold+0.08,max(c.r,max(c.g,c.b)))*0.25;
    }
    pixel=vec4(result,1.0);return;
  }
  if(mode==1){
    // Widen the kernel, not the gaps between samples. Bilinear filtering pairs
    // adjacent texels into one lookup without leaving holes around small lights.
    float radius=length(direction*vec2(textureSize(sourceMap,0)));
    vec3 c=texture(sourceMap,uv).rgb;float total=1.0;
    if(radius>0.0){
      vec2 stepUV=direction/radius;
      float sigma=max(radius*1.65,0.01),extent=ceil(radius*4.0);
      for(int i=1;i<=32;i+=2){
        if(float(i)>extent)break;
        float a=float(i),b=a+1.0;
        float wa=exp(-0.5*a*a/(sigma*sigma));
        float wb=b<=extent?exp(-0.5*b*b/(sigma*sigma)):0.0;
        float weight=wa+wb;
        if(weight==0.0)break;
        vec2 offset=stepUV*((a*wa+b*wb)/weight);
        c+=(texture(sourceMap,uv+offset).rgb+texture(sourceMap,uv-offset).rgb)*weight;
        total+=2.0*weight;
      }
    }
    pixel=vec4(c/total,1.0);return;
  }
  vec3 scene=view==0?sceneColor(uv):texture(sceneMap,uv).rgb;
  if(!linearInput && (view==1 || (view==0 && strength==0.0 && midtoneLift==0.0 && gradeStrength==0.0 && !antialiasEnabled && !contactEnabled))){pixel=vec4(scene,1.0);return;}
  vec3 glow=texture(sourceMap,uv).rgb;
  vec3 base=linearColor(scene);
  if(view==0 && contactEnabled){vec3 emission=min(base,linearColor(texture(emissionMap,uv).rgb));base=(base-emission)*contactVisibility(uv)+emission;}
  vec3 c=displayColor(view>=2 ? glow : base+glow*(view==1?0.0:strength));
  // A bounded display-referred curve; exact endpoints keep black space black.
  if(view==0){
    c+=midtoneLift*c*(vec3(1.0)-c);
    if(gradeStrength>0.0){
      float luma=dot(c,vec3(0.2126,0.7152,0.0722));
      float shadow=1.0-smoothstep(0.1,0.45,luma);
      float highlight=smoothstep(0.55,0.95,luma);
      vec3 tint=shadowTint*shadow+midtoneTint*(1.0-shadow-highlight)+highlightTint*highlight;
      c=clamp(c*mix(vec3(1.0),tint,gradeStrength),0.0,1.0);
    }
  }
  pixel=vec4(c,1.0);
}`;

/** Optional bloom over sRGB RGBA8 or linear HDR RGBA16F scene targets.
 * Half-resolution linear bright pass, two horizontal/vertical Gaussian pairs,
 * then linear addition, final HDR exposure/tone mapping and sRGB output.
 * Optional display-referred midtone lift; no scene, lights or clock ownership.
 * Owns only its program/VAO/two scratch targets; caller owns the scene target.
 * Like other backends, owns GL state during the pass and presents to the default framebuffer.
 */
export class WebGLBloomPass {
  #program: WebGLProgram | null = null;
  #vao: WebGLVertexArrayObject | null = null;
  #uniforms: Record<string, WebGLUniformLocation> = {};
  #targets: [WebGLRenderTarget, WebGLRenderTarget] | undefined;
  #disposed = false;
  #draws = 0;
  constructor(readonly gl: WebGL2RenderingContext) {
    const shaders: WebGLShader[] = [];
    try {
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ] as const) {
        const shader = gl.createShader(type);
        if (!shader) throw new Error('Bloom shader allocation failed');
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw new Error(
            `Bloom shader compile: ${gl.getShaderInfoLog(shader)}`,
          );
      }
      this.#program = gl.createProgram();
      if (!this.#program) throw new Error('Bloom program allocation failed');
      for (const shader of shaders) gl.attachShader(this.#program, shader);
      gl.linkProgram(this.#program);
      if (!gl.getProgramParameter(this.#program, gl.LINK_STATUS))
        throw new Error(
          `Bloom program link: ${gl.getProgramInfoLog(this.#program)}`,
        );
      for (const name of [
        'linearInput',
        'exposure',
        'toneMapping',
        'sourceMap',
        'sceneMap',
        'contactDepth',
        'emissionMap',
        'antialiasEnabled',
        'contactEnabled',
        'contactProjection',
        'contactParameters',
        'mode',
        'view',
        'direction',
        'threshold',
        'strength',
        'midtoneLift',
        'gradeStrength',
        'shadowTint',
        'midtoneTint',
        'highlightTint',
      ]) {
        const location = gl.getUniformLocation(this.#program, name);
        if (location === null)
          throw new Error(`Missing bloom uniform: ${name}`);
        this.#uniforms[name] = location;
      }
      this.#vao = gl.createVertexArray();
      if (!this.#vao) throw new Error('Bloom VAO allocation failed');
    } catch (error) {
      this.dispose();
      throw error;
    } finally {
      for (const shader of shaders) {
        if (this.#program) gl.detachShader(this.#program, shader);
        gl.deleteShader(shader);
      }
    }
  }
  render(scene: WebGLRenderTarget, options: BloomOptions = {}): void {
    if (this.#disposed) throw new Error('Bloom pass is disposed');
    const gl = this.gl;
    scene.assertContext(gl);
    const hdr = scene.format === 'rgba16f';
    if (
      !hdr &&
      (options.exposure !== undefined || options.toneMapping !== undefined)
    )
      throw new Error(
        'Final exposure/tone mapping requires a linear HDR scene',
      );
    const display = displaySettings(
      options.exposure,
      options.toneMapping ?? (hdr ? 'aces' : 'none'),
    );
    const source = options.glowSource ?? scene;
    if (source.format !== scene.format)
      throw new Error('Bloom source must match scene format');
    source.assertContext(gl);
    if (source.width !== scene.width || source.height !== scene.height)
      throw new Error('Bloom source must match scene dimensions');
    const contact = options.contact;
    if (contact) {
      contact.source.assertContext(gl);
      if (
        !contact.source.readableDepth ||
        contact.source.width !== scene.width ||
        contact.source.height !== scene.height ||
        !options.glowSource
      )
        throw new Error(
          'Contact shading requires matching readable depth and emission source',
        );
      if (
        ![contact.near, contact.far, contact.tanHalfFov].every(
          Number.isFinite,
        ) ||
        contact.near <= 0 ||
        contact.far <= contact.near ||
        contact.tanHalfFov <= 0 ||
        contact.tanHalfFov > 10 ||
        !Number.isFinite(contact.radius ?? 0.25) ||
        (contact.radius ?? 0.25) < 0.01 ||
        (contact.radius ?? 0.25) > 1 ||
        !Number.isFinite(contact.strength ?? 0.22) ||
        (contact.strength ?? 0.22) < 0 ||
        (contact.strength ?? 0.22) > 0.8
      )
        throw new Error('Invalid contact shading parameters');
    }
    const threshold = options.threshold ?? 0.6,
      strength = options.strength ?? 0.6,
      radius = options.radius ?? 2,
      midtoneLift = options.midtoneLift ?? 0;
    for (const [value, max] of [
      [threshold, hdr ? 64 : 1],
      [strength, 4],
      [radius, 8],
      [midtoneLift, 1],
    ])
      if (!Number.isFinite(value) || value! < 0 || value! > max!)
        throw new RangeError('Invalid bloom parameter');
    const grade = options.colorGrade;
    if (grade) {
      if (
        !Number.isFinite(grade.strength) ||
        grade.strength < 0 ||
        grade.strength > 1
      )
        throw new RangeError('Invalid color grade strength');
      for (const tint of [grade.shadows, grade.midtones, grade.highlights]) {
        if (
          !Array.isArray(tint) ||
          tint.length !== 3 ||
          !tint.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) ||
          !tint.some((v) => v > 0)
        )
          throw new RangeError('Invalid color grade tint');
      }
    }
    const view = ['composite', 'scene', 'bright', 'bloom'].indexOf(
      options.view ?? 'composite',
    );
    if (view < 0) throw new Error('Invalid bloom view');
    const active = view !== 1 && (view !== 0 || strength > 0);
    const width = Math.max(1, Math.ceil(scene.width / 2)),
      height = Math.max(1, Math.ceil(scene.height / 2));
    if (
      active &&
      (!this.#targets ||
        this.#targets[0].width !== width ||
        this.#targets[0].height !== height ||
        this.#targets[0].format !== scene.format)
    ) {
      let a: WebGLRenderTarget | undefined, b: WebGLRenderTarget | undefined;
      try {
        a = new WebGLRenderTarget(gl, width, height, false, {
          format: scene.format,
        });
        b = new WebGLRenderTarget(gl, width, height, false, {
          format: scene.format,
        });
      } catch (error) {
        a?.dispose();
        b?.dispose();
        throw error;
      }
      this.#targets?.forEach((t) => t.dispose());
      this.#targets = [a, b];
    }
    this.#draws = 0;
    gl.useProgram(this.#program);
    gl.bindVertexArray(this.#vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);
    gl.depthMask(false);
    gl.uniform1i(this.#uniforms.linearInput!, hdr ? 1 : 0);
    gl.uniform1f(this.#uniforms.exposure!, display.exposure);
    gl.uniform1i(this.#uniforms.toneMapping!, display.mode);
    gl.uniform1i(this.#uniforms.sourceMap!, 0);
    gl.uniform1i(this.#uniforms.sceneMap!, 1);
    gl.uniform1i(this.#uniforms.contactDepth!, 2);
    gl.uniform1i(this.#uniforms.emissionMap!, 3);
    gl.uniform1i(this.#uniforms.antialiasEnabled!, options.antialias ? 1 : 0);
    gl.uniform1i(this.#uniforms.contactEnabled!, contact ? 1 : 0);
    gl.uniform4fv(
      this.#uniforms.contactProjection!,
      new Float32Array([
        contact?.near ?? 0.1,
        contact?.far ?? 100,
        contact?.tanHalfFov ?? 0.6,
        scene.width / scene.height,
      ]),
    );
    gl.uniform2f(
      this.#uniforms.contactParameters!,
      contact?.radius ?? 0.25,
      contact?.strength ?? 0.22,
    );
    gl.uniform1i(this.#uniforms.view!, view);
    gl.uniform1f(this.#uniforms.threshold!, threshold);
    gl.uniform1f(this.#uniforms.strength!, strength);
    gl.uniform1f(this.#uniforms.midtoneLift!, midtoneLift);
    gl.uniform1f(this.#uniforms.gradeStrength!, grade?.strength ?? 0);
    for (const [name, tint] of [
      ['shadowTint', grade?.shadows ?? [1, 1, 1]],
      ['midtoneTint', grade?.midtones ?? [1, 1, 1]],
      ['highlightTint', grade?.highlights ?? [1, 1, 1]],
    ] as const) {
      const scale = Math.max(...tint);
      const r = tint[0] / scale,
        g = tint[1] / scale,
        b = tint[2] / scale;
      const luminance = r * 0.2126 + g * 0.7152 + b * 0.0722;
      gl.uniform3f(
        this.#uniforms[name]!,
        r / luminance,
        g / luminance,
        b / luminance,
      );
    }
    const bind = (unit: number, texture: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindSampler(unit, null);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    };
    const draw = (name: string) => {
      const submit = () => {
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.#draws++;
      };
      if (options.profilePass) options.profilePass(name, submit);
      else submit();
    };
    let glow = scene.texture;
    try {
      if (active) {
        const [a, b] = this.#targets!;
        a.bind(gl);
        bind(0, source.texture);
        gl.uniform1i(this.#uniforms.mode!, 0);
        draw('extract');
        if (view !== 2) {
          gl.uniform1i(this.#uniforms.mode!, 1);
          for (let pair = 0; pair < 2; pair++) {
            b.bind(gl);
            bind(0, a.texture);
            gl.uniform2f(this.#uniforms.direction!, radius / width, 0);
            draw(`blur-${pair}-x`);
            a.bind(gl);
            bind(0, b.texture);
            gl.uniform2f(this.#uniforms.direction!, 0, radius / height);
            draw(`blur-${pair}-y`);
          }
        }
        glow = a.texture;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1i(this.#uniforms.mode!, 2);
      bind(0, glow);
      bind(1, scene.texture);
      bind(2, contact ? contact.source.depthTexture : scene.texture);
      bind(3, source.texture);
      draw('composite');
    } finally {
      for (const unit of [0, 1, 2, 3]) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindSampler(unit, null);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindVertexArray(null);
      gl.useProgram(null);
      gl.depthMask(true);
    }
  }
  get stats() {
    return {
      drawCalls: this.#draws,
      width: this.#targets?.[0].width ?? 0,
      height: this.#targets?.[0].height ?? 0,
      estimatedBytes:
        this.#targets?.reduce((n, t) => n + t.estimatedBytes, 0) ?? 0,
    };
  }
  dispose(): undefined {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#targets?.forEach((t) => t.dispose());
    this.#targets = undefined;
    if (this.#vao) this.gl.deleteVertexArray(this.#vao);
    if (this.#program) this.gl.deleteProgram(this.#program);
    this.#vao = null;
    this.#program = null;
  }
}
