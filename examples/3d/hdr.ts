import { Node3D, Mesh3D, PerspectiveCamera } from '../../src/3d/index.js';
import {
  WebGLMeshRenderer3D,
  WebGLBloomPipeline,
  WebGLRenderTarget,
  WebGLBloomPass,
  WebGLGpuTimer,
} from '../../src/webgl/index.js';
import { cubeGeometry } from './CubeGeometry.js';
const canvas = document.querySelector<HTMLCanvasElement>('canvas')!;
const status = document.querySelector<HTMLOutputElement>('#status')!;
const proof = document.querySelector<HTMLOutputElement>('#proof')!;
const exposure = document.querySelector<HTMLInputElement>('#exposure')!;
const bloom = document.querySelector<HTMLInputElement>('#bloom')!;
const power = document.querySelector<HTMLInputElement>('#power')!;
const moving = document.querySelector<HTMLInputElement>('#moving')!;
const lightOn = document.querySelector<HTMLInputElement>('#light')!;
const view = document.querySelector<HTMLSelectElement>('#view')!;
try {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    depth: true,
    antialias: false,
  });
  if (!gl) throw new Error('WebGL2 required');
  // Numerical GPU proof: values above white survive, bloom precedes exposure.
  const probe = new WebGLRenderTarget(gl, 2, 2, false, { format: 'rgba16f' });
  const compositor = new WebGLBloomPass(gl);
  try {
    probe.bind(gl);
    gl.clearColor(4, 4, 4, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const pixel = new Uint8Array(4);
    compositor.render(probe, {
      strength: 0,
      exposure: 0.125,
      toneMapping: 'none',
    });
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const scene = pixel[0]!;
    compositor.render(probe, {
      threshold: 2,
      strength: 1,
      radius: 0,
      exposure: 0.0625,
      toneMapping: 'none',
    });
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const combined = pixel[0]!;
    if (Math.abs(scene - 188) > 2 || Math.abs(combined - 188) > 2)
      throw new Error(`HDR GPU proof failed: ${scene}/${combined}`);
    // A narrow bright strip exposes sparse-kernel ringing that a uniform image
    // cannot. Read the actual composite at matching dimensions, before resizing
    // the fixture to its display size in draw().
    canvas.width = 256;
    canvas.height = 128;
    probe.resize(256, 128);
    const row = new Uint8Array(256 * 4);
    for (const radius of [0, 1, 1.8, 3.6, 8]) {
      probe.bind(gl);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(126, 0, 4, 128);
      gl.clearColor(4, 4, 4, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
      compositor.render(probe, {
        radius,
        threshold: 1,
        strength: 1,
        view: 'bloom',
        toneMapping: 'none',
        exposure: 0.125,
      });
      gl.readPixels(0, 64, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
      for (let x = 129; x < 255; x++)
        if (row[(x + 1) * 4]! > row[x * 4]! + 1)
          throw new Error(
            `Bloom GPU proof: halo ripple at radius ${radius}, x=${x}`,
          );
      for (let x = 0; x < 128; x++)
        if (Math.abs(row[x * 4]! - row[(255 - x) * 4]!) > 2)
          throw new Error(
            `Bloom GPU proof: asymmetric halo at radius ${radius}`,
          );
    }
    proof.value = `GPU proof passed: radiance 4 × exposure ⅛ → ${scene}/255; (4 + bloom 4) × exposure ¹⁄₁₆ → ${combined}/255. Bloom radii 0–8: smooth, symmetric falloff.`;
  } finally {
    compositor.dispose();
    probe.dispose();
  }
  const renderer = new WebGLMeshRenderer3D(gl, {
    lighting: true,
    materialResponse: true,
  });
  const pipeline = new WebGLBloomPipeline(gl, { format: 'rgba16f' });
  const timer = new WebGLGpuTimer(gl);
  const root = new Node3D();
  function box(
    name: string,
    position: [number, number, number],
    scale: [number, number, number],
    color: string,
    metallic = 0,
    roughness = 0.8,
  ) {
    const node = new Node3D(name);
    node.mesh = new Mesh3D(
      cubeGeometry,
      Array.from({ length: 6 }, () => ({
        color,
        metallicFactor: metallic,
        roughnessFactor: roughness,
      })),
    );
    node.transform = {
      ...node.transform,
      position: { x: position[0], y: position[1], z: position[2] },
      scale: { x: scale[0], y: scale[1], z: scale[2] },
    };
    root.add(node);
    return node;
  }
  box('floor', [0, -0.2, 4], [4, 0.2, 6], '#737a86');
  box('left wall', [-4, 2, 4], [0.15, 2, 6], '#c6b7a0');
  box('right wall', [4, 2, 4], [0.15, 2, 6], '#899aa8');
  box('door left', [-2.6, 2, 7], [1.4, 2, 0.15], '#b7b9b5');
  box('door right', [2.6, 2, 7], [1.4, 2, 0.15], '#b7b9b5');
  box('door lintel', [0, 3.6, 7], [1.2, 0.4, 0.15], '#b7b9b5');
  box('beyond door', [0, 1, 9], [0.7, 1, 0.7], '#b35730');
  const object = box(
    'polished moving block',
    [-1.4, 0.8, 3],
    [0.7, 0.8, 0.7],
    '#b6bdc8',
    0.8,
    0.15,
  );
  box('rough block', [1.4, 0.65, 4], [0.7, 0.65, 0.7], '#ac5041', 0, 0.9);
  const panel = box('emitting panel', [0, 3.3, 4], [1.1, 0.07, 0.4], '#222222');
  let lastPower = -1;
  const camera = new PerspectiveCamera();
  camera.y = 2;
  camera.z = -3;
  camera.pitch = -0.08;
  let frame = 0,
    disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    timer.dispose();
    pipeline.dispose();
    renderer.dispose();
  };
  window.addEventListener('pagehide', dispose, { once: true });
  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault();
      dispose();
      status.value = 'Context lost. Reload to recreate GPU resources.';
    },
    { once: true },
  );
  function draw(time: number) {
    if (disposed) return;
    try {
      const w = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio)),
        h = Math.max(1, Math.round(canvas.clientHeight * devicePixelRatio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const intensity = lightOn.checked ? Number(power.value) : 0;
      if (intensity !== lastPower) {
        panel.mesh = new Mesh3D(
          cubeGeometry,
          Array.from({ length: 6 }, () => ({
            color: '#222222',
            emissiveFactor: [intensity, intensity * 0.85, intensity * 0.6],
          })),
        );
        lastPower = intensity;
      }
      if (moving.checked)
        object.transform = {
          ...object.transform,
          rotation: { x: 0, y: time * 0.0004, z: 0 },
        };
      timer.poll();
      timer.begin();
      try {
        pipeline.render(
          w,
          h,
          (target) =>
            renderer.render(root, camera, w, h, {
              target,
              lights: [
                { kind: 'ambient', color: [1, 1, 1], intensity: 0.04 },
                {
                  kind: 'point',
                  position: { x: 0, y: 3, z: 4 },
                  color: [1, 0.85, 0.6],
                  intensity: intensity * 3,
                  range: 12,
                },
              ],
              clearColor: [0, 0, 0],
            }),
          {
            threshold: 1,
            strength: Number(bloom.value),
            exposure: Number(exposure.value),
            toneMapping: 'aces',
            view: view.value as 'composite' | 'scene' | 'bright' | 'bloom',
          },
        );
      } finally {
        timer.end();
      }
      status.value = `${w}×${h} · linear RGBA16F · GPU ${timer.stats.averageMs?.toFixed(2) ?? 'pending'} ms · color buffers ${(((w * h + 2 * Math.ceil(w / 2) * Math.ceil(h / 2)) * 8) / 1048576).toFixed(1)} MiB + depth · exposure ${exposure.value}`;
      frame = requestAnimationFrame(draw);
    } catch (error) {
      dispose();
      status.value = String(error);
      throw error;
    }
  }
  frame = requestAnimationFrame(draw);
} catch (error) {
  status.value = String(error);
  throw error;
}
