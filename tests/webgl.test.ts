import { WebGLPointShadowPass } from '../src/webgl/PointShadowPass.js';
import {
  pointShadowMatrices,
  validatePointShadows,
} from '../src/3d/PointShadow.js';
import type { PointShadows3D } from '../src/3d/PointShadow.js';
import { pointShadowFragmentSource } from '../src/webgl/PointShadowShader.js';
import {
  displaySettings,
  displayFragmentSource,
} from '../src/webgl/LightingDisplay.js';
import { litFragmentSource } from '../src/webgl/LightingShader.js';
import { WebGLSkyBackgroundPass } from '../src/webgl/SkyBackgroundPass.js';
import { skyBackgroundView } from '../src/3d/SkyBackground.js';
import { DynamicTextureImage } from '../src/3d/index.js';
import { directionalShadowMatrix } from '../src/3d/DirectionalShadow.js';
import { WebGLShadowPass } from '../src/webgl/ShadowPass.js';
import { bakeEnvironment } from '../src/3d/EnvironmentMap.js';
import { WebGLEnvironmentStore } from '../src/webgl/EnvironmentStore.js';
import { identityMatrix } from '../src/3d/Matrix4.js';
import {
  Node3D,
  MeshGeometry,
  Mesh3D,
  PerspectiveCamera,
  TextureImage,
  VideoTextureImage,
} from '../src/3d/index.js';
import { meshColorVertices } from '../src/webgl/MeshRenderer3D.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { WebGLColorRenderer, WebGLMeshRenderer3D } from '../src/webgl/index.js';
import type { ColorVertex } from '../src/webgl/index.js';
import { Presentation } from '../src/Presentation.js';
const vertices: ColorVertex[] = [
  { position: { x: -1, y: -1, z: 0 }, color: [1, 0, 0] },
  { position: { x: 1, y: -1, z: 0 }, color: [0, 1, 0] },
  { position: { x: 0, y: 1, z: 0 }, color: [0, 0, 1] },
];
function fixture(failure = '') {
  const shaders = new Set(),
    programs = new Set(),
    buffers = new Set(),
    vaos = new Set();
  let lost = false,
    draws = 0;
  const calls: { name: string; args: unknown[] }[] = [];
  const constants = Object.fromEntries(
    [
      'VERTEX_SHADER',
      'FRAGMENT_SHADER',
      'COMPILE_STATUS',
      'LINK_STATUS',
      'ARRAY_BUFFER',
      'STATIC_DRAW',
      'FLOAT',
      'FRAMEBUFFER',
      'READ_FRAMEBUFFER',
      'DRAW_FRAMEBUFFER',
      'SAMPLES',
      'FRAMEBUFFER_COMPLETE',
      'DEPTH_ATTACHMENT',
      'DEPTH_COMPONENT24',
      'DEPTH_COMPONENT',
      'UNSIGNED_INT',
      'TEXTURE_COMPARE_MODE',
      'POLYGON_OFFSET_FILL',
      'SCISSOR_TEST',
      'DEPTH_TEST',
      'DEPTH_BUFFER_BIT',
      'LESS',
      'CULL_FACE',
      'BLEND',
      'FUNC_ADD',
      'SRC_ALPHA',
      'ONE_MINUS_SRC_ALPHA',
      'ONE',
      'RASTERIZER_DISCARD',
      'COLOR_BUFFER_BIT',
      'TRIANGLES',
      'RGBA',
      'UNSIGNED_BYTE',
      'MAX_TEXTURE_SIZE',
      'TEXTURE0',
      'TEXTURE_2D',
      'TEXTURE_2D_ARRAY',
      'MAX_ARRAY_TEXTURE_LAYERS',
      'TEXTURE_CUBE_MAP',
      'TEXTURE_CUBE_MAP_POSITIVE_X',
      'MAX_CUBE_MAP_TEXTURE_SIZE',
      'TEXTURE_BASE_LEVEL',
      'TEXTURE_MAX_LEVEL',
      'TEXTURE_WRAP_R',
      'SRGB8_ALPHA8',
      'RGBA8',
      'RGBA16F',
      'HALF_FLOAT',
      'UNPACK_ALIGNMENT',
      'UNPACK_FLIP_Y_WEBGL',
      'UNPACK_PREMULTIPLY_ALPHA_WEBGL',
      'UNPACK_COLORSPACE_CONVERSION_WEBGL',
      'NONE',
      'TEXTURE_WRAP_S',
      'TEXTURE_WRAP_T',
      'REPEAT',
      'CLAMP_TO_EDGE',
      'MIRRORED_REPEAT',
      'TEXTURE_MAG_FILTER',
      'TEXTURE_MIN_FILTER',
      'NEAREST',
      'LINEAR',
      'LINEAR_MIPMAP_LINEAR',
    ].map((v, i) => [v, i + 1]),
  );
  const methods: Record<string, (...args: unknown[]) => unknown> = {
    getExtension: () => (failure === 'hdr' ? {} : null),
    getParameter: () => 4096,
    getInternalformatParameter: () => new Int32Array([4, 2]),
    createTexture: () => ({}),
    createRenderbuffer: () => ({}),
    createFramebuffer: () => (failure === 'framebuffer' ? null : {}),
    checkFramebufferStatus: () =>
      failure === 'incomplete' ? 0 : constants.FRAMEBUFFER_COMPLETE,
    createSampler: () => ({}),
    getContextAttributes: () => ({ depth: true }),
    createShader: () => {
      const v = {};
      shaders.add(v);
      return v;
    },
    deleteShader: (v) => shaders.delete(v),
    getShaderParameter: () => failure !== 'compile',
    getShaderInfoLog: () => 'compiler diagnostic',
    createProgram: () => {
      const v = {};
      programs.add(v);
      return v;
    },
    deleteProgram: (v) => programs.delete(v),
    getProgramParameter: () => failure !== 'link',
    getProgramInfoLog: () => 'link diagnostic',
    getUniformLocation: (_program, name) => ({ name }),
    createBuffer: () => {
      if (failure === 'buffer') return null;
      const v = {};
      buffers.add(v);
      return v;
    },
    deleteBuffer: (v) => buffers.delete(v),
    createVertexArray: () => {
      const v = {};
      vaos.add(v);
      return v;
    },
    deleteVertexArray: (v) => vaos.delete(v),
    isContextLost: () => lost,
    drawArrays: () => {
      draws++;
    },
  };
  const gl = new Proxy(
    { ...constants, drawingBufferWidth: 640, drawingBufferHeight: 360 },
    {
      get(target, key) {
        if (key in target) return Reflect.get(target, key) as unknown;
        return (...args: unknown[]) => {
          calls.push({ name: String(key), args });
          return methods[String(key)]?.(...args);
        };
      },
    },
  ) as unknown as WebGL2RenderingContext;
  return {
    gl,
    calls,
    shaders,
    programs,
    buffers,
    vaos,
    get draws() {
      return draws;
    },
    lose() {
      lost = true;
    },
  };
}
void test('GPU upload is retained across draws; individual and renderer cleanup retire every allocation exactly once', () => {
  const f = fixture(),
    renderer = new WebGLColorRenderer(f.gl),
    mesh = renderer.upload(vertices);
  assert.equal(f.shaders.size, 0);
  assert.equal(f.programs.size, 1);
  assert.equal(f.buffers.size, 1);
  assert.equal(f.vaos.size, 1);
  renderer.draw(mesh);
  renderer.draw(mesh);
  assert.equal(f.draws, 2);
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
  assert.deepEqual(f.calls.find((c) => c.name === 'drawArrays')!.args, [
    f.gl.TRIANGLES,
    0,
    3,
  ]);
  mesh.dispose();
  mesh.dispose();
  assert.equal(f.buffers.size, 0);
  assert.equal(f.vaos.size, 0);
  assert.throws(() => renderer.draw(mesh), /disposed/);
  renderer.upload(vertices);
  renderer.dispose();
  renderer.dispose();
  assert.equal(f.buffers.size, 0);
  assert.equal(f.vaos.size, 0);
  assert.equal(f.programs.size, 0);
  assert.equal(f.calls.filter((c) => c.name === 'deleteProgram').length, 1);
  assert.throws(() => renderer.upload(vertices), /disposed/);
});
void test('compile/link failures report diagnostics and roll back partial shader/program allocations', () => {
  for (const stage of ['compile', 'link']) {
    const f = fixture(stage);
    assert.throws(() => new WebGLColorRenderer(f.gl), /diagnostic/);
    assert.equal(f.shaders.size, 0);
    assert.equal(f.programs.size, 0);
  }
  const f = fixture('buffer'),
    renderer = new WebGLColorRenderer(f.gl);
  assert.throws(() => renderer.upload(vertices), /allocation/);
  assert.equal(f.vaos.size, 0);
  renderer.dispose();
});
void test('invalid vertices, foreign meshes and lost contexts fail before GPU draws', () => {
  const f = fixture(),
    renderer = new WebGLColorRenderer(f.gl),
    other = new WebGLColorRenderer(f.gl),
    mesh = renderer.upload(vertices);
  assert.throws(() => renderer.upload([]), /multiple/);
  assert.throws(() => renderer.upload(vertices.slice(0, 2)), /multiple/);
  const bad = structuredClone(vertices);
  bad[0] = { ...bad[0]!, position: { x: Infinity, y: 0, z: 0 } };
  assert.throws(() => renderer.upload(bad), /vertex/);
  const sparse = Array<ColorVertex>(3);
  assert.throws(() => renderer.upload(sparse), /vertex/);
  assert.throws(() => other.draw(mesh), /another renderer/);
  assert.equal(f.draws, 0);
  f.lose();
  assert.throws(() => renderer.draw(mesh), /lost/);
  renderer.dispose();
  other.dispose();
});
void test('generic presentation hooks reject async callbacks and mark disposed even if cleanup fails', () => {
  assert.throws(
    () =>
      new Presentation({
        scene: {},
        render: async () => {},
      } as unknown as ConstructorParameters<typeof Presentation>[0]),
    /synchronous/,
  );
  const slot = new Presentation({
    scene: {},
    render() {},
    dispose() {
      throw new Error('cleanup');
    },
  });
  assert.throws(() => slot.dispose(), /cleanup/);
  assert.equal(slot.disposed, true);
  slot.dispose();
  slot.render({ dt: 0, time: 0 });
});

void test('GPU mesh adapter caches immutable bindings, preserves world transforms, clears once and retires unused meshes', () => {
  const f = fixture();
  const renderer = new WebGLMeshRenderer3D(f.gl);
  const root = new Node3D('root'),
    a = new Node3D('a'),
    b = new Node3D('b');
  const geometry = new MeshGeometry(
    vertices.map((v) => v.position),
    [{ id: 'face', indices: [0, 1, 2], material: 0 }],
  );
  const mesh = new Mesh3D(geometry, [{ color: '#ff0000' }]);
  a.mesh = b.mesh = mesh;
  root.transform = { ...root.transform, position: { x: 1, y: 0, z: 5 } };
  b.transform = { ...b.transform, position: { x: 2, y: 0, z: 0 } };
  root.add(a).add(b);
  const camera = new PerspectiveCamera();
  assert.deepEqual(renderer.render(root, camera, 640, 360), {
    drawCalls: 2,
    triangles: 2,
    cachedMeshes: 1,
    uploadedBytes: 72,
  });
  assert.equal(f.calls.filter((c) => c.name === 'clear').length, 1);
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
  assert.ok(
    f.calls.some((c) => c.name === 'enable' && c.args[0] === f.gl.DEPTH_TEST),
  );
  const transforms = f.calls
    .filter((c) => c.name === 'uniformMatrix4fv')
    .map((c) => Array.from(c.args[2] as Float32Array));
  assert.notDeepEqual(transforms[0], transforms[1]);
  renderer.render(root, camera, 640, 360, { reverseOrder: true });
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
  a.visible = b.visible = false;
  assert.equal(renderer.render(root, camera, 640, 360).cachedMeshes, 0);
  assert.equal(f.buffers.size, 0);
  a.visible = true;
  renderer.render(root, camera, 640, 360, { depthTest: false });
  assert.equal(f.buffers.size, 1);
  renderer.dispose();
  renderer.dispose();
  assert.equal(f.buffers.size, 0);
  assert.equal(f.vaos.size, 0);
  assert.equal(f.programs.size, 0);
  assert.throws(() => renderer.render(root, camera, 640, 360), /disposed/);
});

void test('mesh triangulation expands convex faces once and preserves authored sRGB color', () => {
  const geometry = new MeshGeometry(
    [
      { x: -1, y: -1, z: 0 },
      { x: 1, y: -1, z: 0 },
      { x: 1, y: 1, z: 0 },
      { x: -1, y: 1, z: 0 },
    ],
    [{ id: 'quad', indices: [0, 1, 2, 3], material: 0 }],
  );
  const expanded = meshColorVertices(
    new Mesh3D(geometry, [{ color: '#808080' }]),
  );
  assert.equal(expanded.length, 6);
  assert.deepEqual(
    expanded.map((v) => v.position),
    [0, 1, 2, 0, 2, 3].map((i) => geometry.vertices[i]),
  );
  assert.ok(Math.abs(expanded[0]!.color[0] - 0.2158605) < 1e-6);
  assert.throws(
    () => meshColorVertices(new Mesh3D(geometry, [{ color: 'red' }])),
    /opaque/,
  );
});

void test('lit GPU meshes retain uploads when lights change and submit separate normal/world/light uniforms', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, { lighting: true });
  const root = new Node3D();
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  root.transform = {
    ...root.transform,
    position: { x: 0, y: 0, z: 4 },
    scale: { x: 2, y: 1, z: 0.5 },
  };
  const camera = new PerspectiveCamera();
  assert.equal(
    renderer.render(root, camera, 640, 360, { lights: [] }).uploadedBytes,
    144,
  );
  renderer.render(root, camera, 640, 360, {
    lights: [
      {
        kind: 'point',
        position: { x: 1, y: 2, z: 0 },
        color: [1, 1, 1],
        intensity: 4,
      },
    ],
  });
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
  assert.equal(f.calls.filter((c) => c.name === 'uniformMatrix3fv').length, 2);
  assert.deepEqual(
    Array.from(
      f.calls.find((c) => c.name === 'uniformMatrix3fv')!
        .args[2] as Float32Array,
    ),
    [0.5, 0, 0, 0, 1, 0, 0, 0, 2],
  );
  const before = f.draws;
  assert.throws(
    () =>
      renderer.render(root, camera, 640, 360, {
        lights: [{ kind: 'ambient', color: [1, 1, 1], intensity: -1 }],
      }),
    /intensity/,
  );
  assert.equal(f.draws, before);
  root.transform = { ...root.transform, scale: { x: 0, y: 1, z: 1 } };
  assert.throws(() => renderer.render(root, camera, 640, 360), /invertible/);
  assert.equal(f.draws, before);
  renderer.dispose();
  renderer.dispose();
  assert.equal(f.buffers.size, 0);
  assert.equal(f.vaos.size, 0);
  assert.equal(f.programs.size, 0);
});

void test('textured mesh adapter validates UV/binding boundaries and reuses image uploads across material changes', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      textures: true,
    });
  const image = new TextureImage(1, 1, new Uint8Array([128, 128, 128, 255]));
  const points = [
    { x: -1, y: -1, z: 3 },
    { x: 1, y: -1, z: 3 },
    { x: 0, y: 1, z: 3 },
  ];
  const faces = [{ id: 'a', indices: [0, 1, 2], material: 0 }];
  const geometry = new MeshGeometry(points, faces, [], {
    texCoords: [
      [0, 0],
      [1, 0],
      [0.5, 1],
    ],
  });
  const root = new Node3D('textured'),
    camera = new PerspectiveCamera();
  root.mesh = new Mesh3D(geometry, [
    { color: '#ffffff', baseColorTexture: { image } },
  ]);
  renderer.render(root, camera, 640, 360);
  renderer.render(root, camera, 640, 360);
  assert.equal(f.calls.filter((c) => c.name === 'texImage2D').length, 1);
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
  assert.equal(renderer.textureStats!.textures, 1);
  root.mesh = new Mesh3D(geometry, [
    { color: '#ffffff', baseColorTexture: { image, filter: 'nearest' } },
  ]);
  renderer.render(root, camera, 640, 360);
  assert.equal(f.calls.filter((c) => c.name === 'texImage2D').length, 1);
  assert.equal(renderer.textureStats!.samplers, 1);
  root.mesh = new Mesh3D(new MeshGeometry(points, faces), [
    { color: '#ffffff', baseColorTexture: { image } },
  ]);
  assert.throws(() => renderer.render(root, camera, 640, 360), /UV/);
  const mixed = new MeshGeometry(
    points,
    [...faces, { id: 'b', indices: [0, 2, 1], material: 1 }],
    [],
    {
      texCoords: [
        [0, 0],
        [1, 0],
        [0.5, 1],
      ],
    },
  );
  root.mesh = new Mesh3D(mixed, [
    { color: '#ffffff', baseColorTexture: { image } },
    { color: '#ffffff' },
  ]);
  assert.throws(
    () => renderer.render(root, camera, 640, 360),
    /separate primitives/,
  );
  renderer.dispose();
  const untextured = new WebGLMeshRenderer3D(f.gl, { lighting: true });
  root.mesh = new Mesh3D(geometry, [
    { color: '#ffffff', baseColorTexture: { image } },
  ]);
  assert.throws(
    () => untextured.render(root, camera, 640, 360),
    /texture pipeline/,
  );
  untextured.dispose();
});

void test('material response is opt-in, validates scalar data, and retains independent per-face factors', () => {
  const geometry = new MeshGeometry(
    [
      { x: -1, y: -1, z: 3 },
      { x: 1, y: -1, z: 3 },
      { x: 0, y: 1, z: 3 },
    ],
    [
      { id: 'a', indices: [0, 1, 2], material: 0 },
      { id: 'b', indices: [0, 2, 1], material: 1 },
    ],
  );
  const mesh = new Mesh3D(geometry, [
    { color: '#ffffff', metallicFactor: 0, roughnessFactor: 0.25 },
    { color: '#ffffff', metallicFactor: 1, roughnessFactor: 1 },
  ]);
  assert.deepEqual(
    meshColorVertices(mesh, true, true).map((v) => v.materialFactors),
    [
      [0, 0.25],
      [0, 0.25],
      [0, 0.25],
      [1, 1],
      [1, 1],
      [1, 1],
    ],
  );
  assert.equal(meshColorVertices(mesh, true)[0]!.materialFactors, undefined);
  for (const bad of [NaN, Infinity, -0.01, 1.01]) {
    assert.throws(
      () =>
        meshColorVertices(
          new Mesh3D(geometry, [
            { color: '#ffffff', metallicFactor: bad },
            { color: '#ffffff' },
          ]),
          true,
          true,
        ),
      /factors/,
    );
    assert.throws(
      () =>
        meshColorVertices(
          new Mesh3D(geometry, [
            { color: '#ffffff', roughnessFactor: bad },
            { color: '#ffffff' },
          ]),
          true,
          true,
        ),
      /factors/,
    );
  }
  assert.deepEqual(
    meshColorVertices(
      new Mesh3D(geometry, [{ color: '#ffffff' }, { color: '#ffffff' }]),
      true,
      true,
    )[0]!.materialFactors,
    [1, 1],
  );
  assert.throws(
    () => new WebGLColorRenderer(fixture().gl, { materialResponse: true }),
    /lighting/,
  );
});
void test('material pipeline uploads once, passes view position each frame and uses the correct attribute stride', () => {
  for (const textures of [false, true]) {
    const f = fixture(),
      renderer = new WebGLColorRenderer(f.gl, {
        lighting: true,
        textures,
        materialResponse: true,
      });
    const data = vertices.map((v) => ({
      ...v,
      normal: { x: 0, y: 0, z: -1 },
      materialFactors: [0.5, 0.75] as const,
      texCoord: [0, 0] as const,
    }));
    const mesh = renderer.upload(data);
    const pointer = f.calls.find(
      (c) => c.name === 'vertexAttribPointer' && c.args[0] === 5,
    )!;
    assert.equal(pointer.args[4], textures ? 64 : 56);
    assert.equal(pointer.args[5], textures ? 56 : 48);
    const world = identityMatrix;
    assert.throws(
      () =>
        renderer.drawFrame([{ mesh, transform: world }], true, { lights: [] }),
      /camera position/,
    );
    assert.equal(f.draws, 0);
    for (const x of [0, 3])
      renderer.drawFrame([{ mesh, transform: world }], true, {
        lights: [],
        cameraPosition: { x, y: 0, z: 0 },
      });
    assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
    assert.deepEqual(
      f.calls.filter((c) => c.name === 'uniform3f').map((c) => c.args.slice(1)),
      [
        [0, 0, 0],
        [3, 0, 0],
      ],
    );
    assert.throws(
      () =>
        renderer.drawFrame([{ mesh, transform: world }], true, {
          lights: [],
          cameraPosition: { x: Infinity, y: 0, z: 0 },
        }),
      /camera position/,
    );
    renderer.dispose();
    renderer.dispose();
    assert.equal(f.buffers.size, 0);
    assert.equal(f.programs.size, 0);
  }
});

void test('packed maps require the opted-in pipeline and UVs; shared ORM binds once without repeat uploads', () => {
  const f = fixture(),
    asset = new TextureImage(1, 1, new Uint8Array([64, 128, 192, 255]), {
      colorSpace: 'linear',
    });
  assert.throws(
    () => new WebGLColorRenderer(f.gl, { materialMaps: true }),
    /require/,
  );
  const renderer = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    textures: true,
    materialResponse: true,
    materialMaps: true,
  });
  const points = [
      { x: -1, y: -1, z: 3 },
      { x: 1, y: -1, z: 3 },
      { x: 0, y: 1, z: 3 },
    ],
    faces = [{ id: 'a', indices: [0, 1, 2], material: 0 }];
  const geometry = new MeshGeometry(points, faces, [], {
    texCoords: [
      [0, 0],
      [1, 0],
      [0.5, 1],
    ],
  });
  const material = {
    color: '#ffffff',
    metallicRoughnessTexture: { image: asset },
    occlusionTexture: { image: asset },
    occlusionStrength: 0.5,
  };
  const root = new Node3D('packed'),
    camera = new PerspectiveCamera();
  root.mesh = new Mesh3D(geometry, [material]);
  renderer.render(root, camera, 640, 360, { materialDebug: 'roughness' });
  renderer.render(root, camera, 640, 360, { materialDebug: 'metallic' });
  assert.equal(f.calls.filter((c) => c.name === 'texImage2D').length, 2); // one neutral base + one shared ORM
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
  assert.equal(renderer.textureStats!.textures, 2);
  const emission = new TextureImage(1, 1, new Uint8Array([80, 140, 220, 255]));
  root.mesh = new Mesh3D(geometry, [
    {
      ...material,
      emissiveTexture: { image: emission },
      emissiveFactor: [4, 2, 1],
    },
  ]);
  renderer.render(root, camera, 640, 360);
  assert.ok(
    f.calls.some(
      (c) => c.name === 'bindSampler' && c.args[0] === 11 && c.args[1] !== null,
    ),
  );
  assert.equal(renderer.textureStats!.textures, 3);

  assert.throws(
    () =>
      renderer.render(root, camera, 640, 360, {
        materialDebug: 'toString' as 'none',
      }),
    /channel view/,
  );
  assert.ok(f.calls.some((c) => c.name === 'uniform1f' && c.args[1] === 0.5));
  root.mesh = new Mesh3D(new MeshGeometry(points, faces), [material]);
  assert.throws(() => renderer.render(root, camera, 640, 360), /UV/);
  root.mesh = new Mesh3D(
    new MeshGeometry(
      points,
      [...faces, { id: 'b', indices: [0, 2, 1], material: 1 }],
      [],
      {
        texCoords: [
          [0, 0],
          [1, 0],
          [0.5, 1],
        ],
      },
    ),
    [material, { ...material, occlusionStrength: 0 }],
  );
  assert.throws(
    () => renderer.render(root, camera, 640, 360),
    /occlusion strengths/,
  );
  renderer.dispose();
  assert.equal(f.buffers.size, 0);
  const previous = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    textures: true,
    materialResponse: true,
  });
  root.mesh = new Mesh3D(geometry, [material]);
  assert.throws(
    () => previous.render(root, camera, 640, 360),
    /Material-map pipeline/,
  );
  previous.dispose();
});

void test('normal pipeline validates tangent bases, requires tangents when bound and retains the 80-byte layout', () => {
  const f = fixture();
  assert.throws(
    () => new WebGLColorRenderer(f.gl, { normalMapping: true }),
    /require/,
  );
  const renderer = new WebGLColorRenderer(f.gl, {
    lighting: true,
    textures: true,
    materialResponse: true,
    normalMapping: true,
  });
  const data = vertices.map((v) => ({
    ...v,
    normal: { x: 0, y: 0, z: -1 },
    tangent: [2, 0, 0, 1] as const,
  }));
  const mesh = renderer.upload(data),
    pointer = f.calls.find(
      (c) => c.name === 'vertexAttribPointer' && c.args[0] === 6,
    )!;
  assert.equal(pointer.args[4], 80);
  assert.equal(pointer.args[5], 64);
  const normalTexture = {
    image: new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
      colorSpace: 'linear',
    }),
  };
  renderer.drawFrame(
    [
      {
        mesh,
        transform: identityMatrix,
        world: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        normalTexture,
      },
    ],
    true,
    { lights: [], cameraPosition: { x: 0, y: 0, z: 0 } },
  );
  assert.ok(f.calls.some((c) => c.name === 'uniform1f' && c.args[1] === -1));
  assert.throws(
    () =>
      renderer.upload(
        data.map((v) => ({ ...v, tangent: [0, 0, 1, 1] as const })),
      ),
    /basis/,
  );
  const unbound = renderer.upload(
    vertices.map((v) => ({ ...v, normal: { x: 0, y: 0, z: -1 } })),
  );
  assert.throws(
    () =>
      renderer.drawFrame(
        [{ mesh: unbound, transform: identityMatrix, normalTexture }],
        true,
        { lights: [], cameraPosition: { x: 0, y: 0, z: 0 } },
      ),
    /tangent basis/,
  );
  renderer.dispose();
  assert.equal(f.buffers.size, 0);
  assert.equal(f.programs.size, 0);
});
void test('normal-map mesh adapter requires normals, tangents and UV0 without inventing a basis', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      textures: true,
      materialResponse: true,
      normalMapping: true,
    });
  const points = [
      { x: 0, y: 0, z: 3 },
      { x: 1, y: 0, z: 3 },
      { x: 0, y: 1, z: 3 },
    ],
    faces = [{ id: 'a', indices: [0, 1, 2], material: 0 }];
  const material = {
    color: '#ffffff',
    normalTexture: {
      image: new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
        colorSpace: 'linear',
      }),
    },
  };
  const root = new Node3D('normal'),
    camera = new PerspectiveCamera();
  root.mesh = new Mesh3D(new MeshGeometry(points, faces), [material]);
  assert.throws(
    () => renderer.render(root, camera, 640, 360),
    /normals and tangents/,
  );
  const geometry = new MeshGeometry(points, faces, [], {
    normals: points.map(() => ({ x: 0, y: 0, z: 1 })),
    tangents: points.map(() => [1, 0, 0, 1] as const),
    texCoords: [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
  });
  root.mesh = new Mesh3D(geometry, [material]);
  renderer.render(root, camera, 640, 360);
  renderer.render(root, camera, 640, 360, {
    normalMappingEnabled: false,
    normalDebug: true,
  });
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
  assert.equal(renderer.textureStats!.textures, 2);
  renderer.dispose();
});

void test('environment uploads retained prefiltered levels, replaces and disposes textures without regenerating ordinary mipmaps', () => {
  const f = fixture(),
    store = new WebGLEnvironmentStore(f.gl);
  const env = bakeEnvironment(() => [0.5, 0.25, 0.1], {
    size: 4,
    samples: 16,
    diffuseSize: 2,
    lutSize: 4,
  });
  store.bind(env);
  store.end();
  store.bind(env);
  store.end();
  assert.equal(f.calls.filter((c) => c.name === 'createTexture').length, 3);
  assert.equal(f.calls.filter((c) => c.name === 'texImage2D').length, 25); // 3*6 specular + 6 diffuse + LUT
  assert.equal(f.calls.filter((c) => c.name === 'generateMipmap').length, 0);
  assert.equal(
    store.stats.textureBytes,
    (16 + 4 + 1) * 6 * 4 + 4 * 6 * 4 + 16 * 4,
  );
  store.bind(
    bakeEnvironment(() => [0, 0, 0], {
      size: 2,
      samples: 16,
      diffuseSize: 1,
      lutSize: 2,
    }),
  );
  store.end();
  assert.equal(f.calls.filter((c) => c.name === 'deleteTexture').length, 3);
  store.dispose();
  store.dispose();
  assert.equal(f.calls.filter((c) => c.name === 'deleteTexture').length, 6);
  assert.throws(() => store.bind(env), /unavailable/);
});
void test('environment pipeline is opt-in, validates before drawing, and retains mesh uploads across rotation/intensity changes', () => {
  const f = fixture(),
    map = bakeEnvironment(() => [0.2, 0.3, 0.4], {
      size: 2,
      samples: 16,
      diffuseSize: 1,
      lutSize: 2,
    });
  assert.throws(
    () => new WebGLColorRenderer(f.gl, { environment: true }),
    /material response/,
  );
  const root = new Node3D(),
    camera = new PerspectiveCamera();
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'a', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  const disabled = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    materialResponse: true,
  });
  assert.throws(
    () => disabled.render(root, camera, 640, 360, { environment: { map } }),
    /disabled pipeline/,
  );
  disabled.dispose();
  const renderer = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    materialResponse: true,
    environment: true,
  });
  const before = f.calls.filter((c) => c.name === 'bufferData').length;
  renderer.render(root, camera, 640, 360, { environment: { map } });
  renderer.render(root, camera, 640, 360, {
    environment: { map, intensity: 0, rotation: Math.PI },
  });
  assert.equal(
    f.calls.filter((c) => c.name === 'bufferData').length - before,
    1,
  );
  assert.equal(renderer.environmentStats!.textures, 3);
  const draws = f.draws;
  assert.throws(
    () =>
      renderer.render(root, camera, 640, 360, {
        environment: { map, intensity: -1 },
      }),
    /Invalid environment/,
  );
  assert.throws(
    () =>
      renderer.render(root, camera, 640, 360, {
        environment: { map, rotation: NaN },
      }),
    /Invalid environment/,
  );
  assert.equal(f.draws, draws);
  renderer.dispose();
});

void test('directional shadow pass reuses VAOs and depth target, independently filters casters/receivers and skips disabled depth draws', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      materialResponse: true,
      shadows: true,
    }),
    root = new Node3D(),
    camera = new PerspectiveCamera();
  const geometry = new MeshGeometry(
    vertices.map((v) => v.position),
    [{ id: 'face', indices: [0, 1, 2], material: 0 }],
  );
  root.mesh = new Mesh3D(geometry, [{ color: '#ffffff' }]);
  const caster = new Node3D();
  caster.mesh = root.mesh;
  root.add(caster);
  root.castsShadow = false;
  const lights = [
    {
      kind: 'directional',
      direction: { x: 1, y: 2, z: 3 },
      color: [1, 1, 1],
      intensity: 1,
    },
  ] as const;
  const shadow = {
    lightIndex: 0,
    matrix: directionalShadowMatrix(
      lights[0].direction,
      { x: 0, y: 0, z: 0 },
      5,
      20,
    ),
    resolution: 128,
  };
  renderer.render(root, camera, 640, 360, { lights, shadow });
  assert.deepEqual(renderer.shadowStats, {
    resolution: 128,
    depthBytes: 65536,
    drawCalls: 1,
    triangles: 1,
  });
  assert.equal(f.draws, 3);
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
  caster.castsShadow = false;
  root.receivesShadow = false;
  renderer.render(root, camera, 640, 360, {
    lights,
    shadow,
    shadowDebug: true,
  });
  assert.equal(renderer.shadowStats!.drawCalls, 0);
  assert.equal(f.draws, 5);
  renderer.render(root, camera, 640, 360, {
    lights,
    shadow: { ...shadow, enabled: false },
  });
  assert.equal(f.draws, 7);
  assert.equal(f.calls.filter((c) => c.name === 'createFramebuffer').length, 1);
  renderer.render(root, camera, 640, 360, {
    lights,
    shadow: { ...shadow, resolution: 256 },
  });
  assert.equal(f.calls.filter((c) => c.name === 'createFramebuffer').length, 2);
  assert.equal(f.calls.filter((c) => c.name === 'deleteFramebuffer').length, 1);
  const before = f.calls.length;
  assert.throws(
    () =>
      renderer.render(root, camera, 640, 360, {
        lights,
        shadow: { ...shadow, lightIndex: 3 },
      }),
    /directional/,
  );
  assert.deepEqual(
    f.calls.slice(before).filter((c) => c.name !== 'isContextLost'),
    [],
  );
  renderer.dispose();
  renderer.dispose();
  assert.equal(f.calls.filter((c) => c.name === 'deleteFramebuffer').length, 2);
  assert.equal(f.calls.filter((c) => c.name === 'deleteTexture').length, 2);
  assert.equal(f.programs.size, 0);
  assert.equal(f.buffers.size, 0);
});
void test('shadow framebuffer failure rolls back target allocations, and shadow shaders/programs retire on compile/link failure', () => {
  for (const failure of ['framebuffer', 'incomplete']) {
    const f = fixture(failure),
      pass = new WebGLShadowPass(f.gl);
    assert.throws(
      () =>
        pass.render([], {
          lightIndex: 0,
          matrix: identityMatrix,
          resolution: 64,
        }),
      /allocation|Incomplete/,
    );
    assert.equal(f.calls.filter((c) => c.name === 'deleteTexture').length, 1);
    assert.equal(
      f.calls.filter((c) => c.name === 'deleteFramebuffer').length,
      failure === 'incomplete' ? 1 : 0,
    );
    pass.dispose();
    assert.equal(f.programs.size, 0);
  }
  for (const failure of ['compile', 'link']) {
    const f = fixture(failure);
    assert.throws(() => new WebGLShadowPass(f.gl), /compile|link/);
    assert.equal(f.shaders.size, 0);
    assert.equal(f.programs.size, 0);
  }
  assert.throws(
    () => new WebGLColorRenderer(fixture().gl, { shadows: true }),
    /lighting/,
  );
});

void test('dynamic source revisions update shared surfaces without replacing mesh or GPU geometry', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      textures: true,
    }),
    root = new Node3D(),
    other = new Node3D();
  const source = new DynamicTextureImage(
    1,
    1,
    new Uint8Array([255, 0, 0, 255]),
  );
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'a', indices: [0, 1, 2], material: 0 }],
      [],
      {
        texCoords: [
          [0, 0],
          [1, 0],
          [0, 1],
        ],
      },
    ),
    [{ color: '#ffffff', baseColorTexture: { image: source } }],
  );
  other.mesh = root.mesh;
  root.add(other);
  const camera = new PerspectiveCamera();
  renderer.render(root, camera, 640, 360);
  source.update(new Uint8Array([0, 255, 0, 255]));
  renderer.render(root, camera, 640, 360);
  renderer.render(root, camera, 640, 360);
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
  assert.equal(f.calls.filter((c) => c.name === 'createTexture').length, 1);
  assert.equal(f.calls.filter((c) => c.name === 'texSubImage2D').length, 1);
  assert.equal(renderer.textureUploadStats!.updates, 1);
  assert.equal(f.draws, 6);
  renderer.dispose();
  assert.equal(f.buffers.size, 0);
});

void test('per-draw unlit surfaces bypass lighting without leaking into the next draw', () => {
  const f = fixture();
  const renderer = new WebGLColorRenderer(f.gl, { lighting: true });
  const mesh = renderer.upload(
    vertices.map((v) => ({ ...v, normal: { x: 0, y: 0, z: 1 } })),
  );
  renderer.drawFrame(
    [
      { mesh, transform: identityMatrix, unlit: true },
      { mesh, transform: identityMatrix },
    ],
    true,
    { lights: [], enabled: true },
  );
  const uniforms = f.calls.filter((c) => c.name === 'uniform1i');
  const location = uniforms.find(
    (c) => (c.args[0] as { name: string }).name === 'lightingEnabled',
  )!.args[0];
  assert.deepEqual(
    uniforms.filter((c) => c.args[0] === location).map((c) => c.args[1]),
    [1, 0, 1],
  );
  renderer.dispose();
  assert.equal(f.buffers.size, 0);
});

void test('render targets retain storage, resize atomically, reject foreign contexts and release all allocations', async () => {
  const { WebGLRenderTarget } = await import('../src/webgl/RenderTarget.js');
  const f = fixture();
  let incomplete = false;
  const gl = new Proxy(f.gl, {
    get(target, key) {
      if (key === 'checkFramebufferStatus')
        return () => (incomplete ? 0 : target.FRAMEBUFFER_COMPLETE);
      return Reflect.get(target, key) as unknown;
    },
  });
  const target = new WebGLRenderTarget(gl, 64, 32);
  const texture = target.texture;
  target.resize(64, 32);
  assert.equal(f.calls.filter((c) => c.name === 'texImage2D').length, 1);
  assert.equal(target.estimatedBytes, 64 * 32 * 8);
  assert.equal(
    f.calls.find((c) => c.name === 'renderbufferStorage')!.args[1],
    gl.DEPTH_COMPONENT24,
  );
  assert.throws(() => target.assertContext(fixture().gl), /another context/);
  incomplete = true;
  assert.throws(() => target.resize(128, 64), /incomplete/);
  assert.equal(target.texture, texture);
  assert.equal(target.width, 64);
  incomplete = false;
  target.resize(128, 64);
  assert.notEqual(target.texture, texture);
  assert.throws(() => target.resize(0, 1), /dimensions/);
  target.dispose();
  target.dispose();
  for (const [create, remove] of [
    ['createTexture', 'deleteTexture'],
    ['createFramebuffer', 'deleteFramebuffer'],
    ['createRenderbuffer', 'deleteRenderbuffer'],
  ])
    assert.equal(
      f.calls.filter((c) => c.name === create).length,
      f.calls.filter((c) => c.name === remove).length,
    );
  assert.throws(() => target.bind(gl), /disposed/);
});

void test('mesh rendering explicitly targets offscreen dimensions and validates depth before GL work', async () => {
  const { WebGLRenderTarget } = await import('../src/webgl/RenderTarget.js');
  const f = fixture(),
    target = new WebGLRenderTarget(f.gl, 128, 64, false);
  const renderer = new WebGLMeshRenderer3D(f.gl);
  const root = new Node3D();
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  assert.throws(
    () => renderer.render(root, new PerspectiveCamera(), 64, 64, { target }),
    /viewport/,
  );
  assert.throws(
    () => renderer.render(root, new PerspectiveCamera(), 128, 64, { target }),
    /depth render target/,
  );
  renderer.render(root, new PerspectiveCamera(), 128, 64, {
    target,
    depthTest: false,
  });
  assert.deepEqual(
    f.calls.filter((c) => c.name === 'viewport').at(-1)!.args,
    [0, 0, 128, 64],
  );
  assert.deepEqual(
    f.calls.filter((c) => c.name === 'bindFramebuffer').at(-1)!.args,
    [f.gl.FRAMEBUFFER, null],
  );
  renderer.dispose();
  target.dispose();
});

void test('bloom retains scratch targets, skips work at zero strength, validates inputs and retires resized storage', async () => {
  const { WebGLRenderTarget, WebGLBloomPass } =
    await import('../src/webgl/index.js');
  const f = fixture(),
    scene = new WebGLRenderTarget(f.gl, 128, 64),
    bloom = new WebGLBloomPass(f.gl);
  bloom.render(scene);
  assert.deepEqual(bloom.stats, {
    drawCalls: 6,
    width: 64,
    height: 32,
    estimatedBytes: 64 * 32 * 8,
  });
  const allocations = f.calls.filter((c) => c.name === 'createTexture').length;
  bloom.render(scene, { threshold: 0.2, radius: 3, strength: 1 });
  assert.equal(
    f.calls.filter((c) => c.name === 'createTexture').length,
    allocations,
  );
  bloom.render(scene, { strength: 0 });
  assert.equal(bloom.stats.drawCalls, 1);
  bloom.render(scene, { strength: 0, midtoneLift: 0.2 });
  assert.equal(
    bloom.stats.drawCalls,
    1,
    'midtone lift alone needs no blur passes',
  );
  assert.equal(
    f.calls.filter((c) => c.name === 'createTexture').length,
    allocations,
    'midtone lift does not allocate extra targets',
  );
  bloom.render(scene, {
    strength: 0,
    colorGrade: {
      strength: 0.25,
      shadows: [0.7, 0.8, 1],
      midtones: [1, 0.8, 0.6],
      highlights: [1, 1, 0.8],
    },
  });
  assert.equal(
    bloom.stats.drawCalls,
    1,
    'color grading alone needs no blur passes',
  );
  assert.equal(
    f.calls.filter((c) => c.name === 'createTexture').length,
    allocations,
  );
  const grade = {
    strength: 0.2,
    shadows: [1, 1, 1],
    midtones: [1, 1, 1],
    highlights: [1, 1, 1],
  } as const;
  const drawsBeforeInvalidGrade = f.calls.filter(
    (c) => c.name === 'drawArrays',
  ).length;
  for (const colorGrade of [
    { ...grade, strength: NaN },
    { ...grade, strength: 1.1 },
    { ...grade, strength: -1 },
    { ...grade, shadows: [0, 0, 0] as const },
    { ...grade, midtones: [NaN, 1, 1] as const },
    { ...grade, highlights: [1, -1, 1] as const },
  ])
    assert.throws(() => bloom.render(scene, { colorGrade }), /color grade/);
  assert.equal(
    f.calls.filter((c) => c.name === 'drawArrays').length,
    drawsBeforeInvalidGrade,
  );
  bloom.render(scene, { view: 'bright' });
  assert.equal(bloom.stats.drawCalls, 2);
  bloom.render(scene, { view: 'scene' });
  assert.equal(bloom.stats.drawCalls, 1);
  const before = f.calls.filter((c) => c.name === 'drawArrays').length;
  for (const options of [
    { radius: NaN },
    { threshold: 2 },
    { strength: -1 },
    { midtoneLift: NaN },
    { midtoneLift: -0.1 },
    { midtoneLift: 1.1 },
  ])
    assert.throws(() => bloom.render(scene, options), /parameter/);
  assert.equal(f.calls.filter((c) => c.name === 'drawArrays').length, before);
  const foreign = new WebGLRenderTarget(fixture().gl, 32, 32);
  assert.throws(() => bloom.render(foreign), /another context/);
  foreign.dispose();
  scene.resize(256, 128);
  bloom.render(scene);
  assert.equal(bloom.stats.width, 128);
  bloom.dispose();
  bloom.dispose();
  scene.dispose();
  for (const [create, remove] of [
    ['createTexture', 'deleteTexture'],
    ['createFramebuffer', 'deleteFramebuffer'],
    ['createRenderbuffer', 'deleteRenderbuffer'],
  ])
    assert.equal(
      f.calls.filter((c) => c.name === create).length,
      f.calls.filter((c) => c.name === remove).length,
    );
  assert.equal(f.programs.size, 0);
  assert.equal(f.shaders.size, 0);
  assert.equal(f.vaos.size, 0);
  assert.throws(() => bloom.render(scene), /disposed/);
});

void test('bloom compile and framebuffer allocation failures clean up without accepting partial targets', async () => {
  const { WebGLRenderTarget, WebGLBloomPass } =
    await import('../src/webgl/index.js');
  const failed = fixture('compile');
  assert.throws(() => new WebGLBloomPass(failed.gl), /compile/);
  assert.equal(failed.shaders.size, 0);
  assert.equal(failed.programs.size, 0);
  const f = fixture();
  let allocations = 0;
  const gl = new Proxy(f.gl, {
    get(target, key) {
      if (key === 'checkFramebufferStatus')
        return () => (++allocations === 3 ? 0 : target.FRAMEBUFFER_COMPLETE);
      return Reflect.get(target, key) as unknown;
    },
  });
  const scene = new WebGLRenderTarget(gl, 64, 64),
    bloom = new WebGLBloomPass(gl);
  assert.throws(() => bloom.render(scene), /incomplete/);
  assert.equal(bloom.stats.estimatedBytes, 0);
  bloom.render(scene);
  assert.equal(bloom.stats.drawCalls, 6);
  bloom.dispose();
  scene.dispose();
  assert.equal(
    f.calls.filter((c) => c.name === 'createTexture').length,
    f.calls.filter((c) => c.name === 'deleteTexture').length,
  );
});

void test('clear color is configurable per frame and validated before clearing', () => {
  const f = fixture(),
    renderer = new WebGLColorRenderer(f.gl);
  renderer.drawFrame([], true, { lights: [], clearColor: [0, 0, 0] });
  assert.deepEqual(
    f.calls.filter((c) => c.name === 'clearColor').at(-1)!.args,
    [0, 0, 0, 1],
  );
  assert.throws(
    () => renderer.drawFrame([], true, { lights: [], clearColor: [NaN, 0, 0] }),
    /Clear color/,
  );
  renderer.drawFrame([]);
  assert.deepEqual(
    f.calls.filter((c) => c.name === 'clearColor').at(-1)!.args,
    [0.035, 0.06, 0.095, 1],
  );
  renderer.dispose();
  const sceneRenderer = new WebGLMeshRenderer3D(f.gl);
  sceneRenderer.render(
    new Node3D('empty black scene'),
    new PerspectiveCamera(),
    64,
    64,
    { clearColor: [0, 0, 0] },
  );
  assert.deepEqual(
    f.calls.filter((c) => c.name === 'clearColor').at(-1)!.args,
    [0, 0, 0, 1],
  );
  sceneRenderer.dispose();
});

void test('sky background is independent of translation and clipping distances, with correct world orientation and aspect', () => {
  const camera = new PerspectiveCamera();
  const image = new TextureImage(2, 1, new Uint8Array(8).fill(255));
  const original = skyBackgroundView({ image }, camera, 200, 100);
  assert.deepEqual(original.forward, { x: 0, y: 0, z: 1 });
  assert.ok(Math.abs(original.right.x / original.up.y - 2) < 1e-12);
  camera.x = 1e9;
  camera.y = -1e9;
  camera.z = 9999;
  camera.far = 2;
  assert.deepEqual(skyBackgroundView({ image }, camera, 200, 100), original);
  camera.yaw = Math.PI / 2;
  const turned = skyBackgroundView({ image }, camera, 200, 100);
  assert.ok(Math.abs(turned.forward.x - 1) < 1e-12);
  assert.deepEqual(
    skyBackgroundView({ image, yaw: Math.PI / 2 }, camera, 200, 100),
    original,
  );
  camera.pitch = Math.PI / 2;
  assert.ok(
    Math.abs(skyBackgroundView({ image }, camera, 200, 100).forward.y - 1) <
      1e-12,
  );
  assert.throws(
    () => skyBackgroundView({ image, yaw: NaN }, camera, 200, 100),
    /Invalid/,
  );
  assert.throws(() => skyBackgroundView({ image }, camera, 0, 100), /Invalid/);
  camera.verticalFov = Math.PI;
  assert.throws(
    () => skyBackgroundView({ image }, camera, 200, 100),
    /Invalid/,
  );
});

void test('renderer sky adds one draw before geometry without writing depth; toggle and disposal release allocations', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl),
    camera = new PerspectiveCamera(),
    root = new Node3D();
  const image = new TextureImage(2, 1, new Uint8Array(8).fill(255));
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'tri', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  const stats = renderer.render(root, camera, 640, 360, {
    background: { image },
  });
  assert.equal(stats.drawCalls, 2);
  assert.equal(stats.triangles, 2);
  assert.equal(renderer.backgroundStats!.textures, 1);
  const masks = f.calls
    .filter((c) => c.name === 'depthMask')
    .map((c) => c.args[0]);
  assert.deepEqual(masks, [true, false, true]);
  const ray = f.calls.find((c) => c.name === 'uniform3f');
  assert.deepEqual(ray!.args.slice(1), [0, 0, 1]);
  const allocations = f.calls.filter((c) => c.name === 'createTexture').length;
  renderer.render(root, camera, 640, 360, { background: { image } });
  assert.equal(
    f.calls.filter((c) => c.name === 'createTexture').length,
    allocations,
  );
  renderer.render(root, camera, 640, 360);
  assert.equal(renderer.backgroundStats, undefined);
  assert.equal(f.calls.filter((c) => c.name === 'deleteTexture').length, 1);
  renderer.render(root, camera, 640, 360, {
    background: { image },
    depthTest: false,
  });
  renderer.dispose();
  renderer.dispose();
  assert.equal(f.programs.size, 0);
  assert.equal(f.vaos.size, 0);
  assert.equal(f.buffers.size, 0);
});

void test('sky pass rejects invalid inputs and cleans failed program allocations', () => {
  const image = new TextureImage(1, 1, new Uint8Array([255, 255, 255, 255]));
  const view = skyBackgroundView({ image }, new PerspectiveCamera(), 640, 360);
  for (const failure of ['compile', 'link']) {
    const f = fixture(failure);
    assert.throws(() => new WebGLSkyBackgroundPass(f.gl), /Sky/);
    assert.equal(f.shaders.size, 0);
    assert.equal(f.programs.size, 0);
    assert.equal(f.vaos.size, 0);
  }
  for (const method of [
    'createShader',
    'createProgram',
    'createVertexArray',
    'getUniformLocation',
  ]) {
    const f = fixture();
    const gl = new Proxy(f.gl, {
      get(target, key) {
        if (key === method) return () => null;
        return Reflect.get(target, key) as unknown;
      },
    });
    assert.throws(() => new WebGLSkyBackgroundPass(gl), /Sky|sky/);
    assert.equal(f.shaders.size, 0);
    assert.equal(f.programs.size, 0);
    assert.equal(f.vaos.size, 0);
  }
  const f = fixture(),
    pass = new WebGLSkyBackgroundPass(f.gl);
  assert.throws(
    () =>
      pass.validate({
        ...view,
        image: new TextureImage(1, 1, new Uint8Array([255, 255, 255, 255]), {
          colorSpace: 'linear',
        }),
      }),
    /Invalid/,
  );
  assert.throws(
    () => pass.validate({ ...view, forward: { x: NaN, y: 0, z: 0 } }),
    /Invalid/,
  );
  pass.validate(view);
  pass.render(view);
  f.lose();
  assert.throws(() => pass.render(view), /unavailable/);
  pass.dispose();
  assert.throws(() => pass.render(view), /unavailable/);
});

void test('opacity validates early, opaque draws precede alpha draws, and blend/depth state is restored', () => {
  const f = fixture(),
    renderer = new WebGLColorRenderer(f.gl);
  const mesh = renderer.upload(vertices);
  for (const opacity of [-1, 1.1, NaN, Infinity])
    assert.throws(
      () => renderer.drawFrame([{ mesh, transform: identityMatrix, opacity }]),
      /opacity/,
    );
  renderer.drawFrame([
    { mesh, transform: identityMatrix, opacity: 0.4 },
    { mesh, transform: identityMatrix },
    { mesh, transform: identityMatrix, opacity: 0 },
  ]);
  assert.equal(f.draws, 2);
  assert.deepEqual(
    f.calls
      .filter(
        (c) =>
          c.name === 'uniform1f' &&
          (c.args[0] as { name: string }).name === 'drawOpacity',
      )
      .map((c) => c.args[1]),
    [1, 0.4],
  );
  assert.deepEqual(
    f.calls.filter((c) => c.name === 'depthMask').map((c) => c.args[0]),
    [true, false, true],
  );
  assert.ok(
    f.calls.some(
      (c) =>
        c.name === 'blendFuncSeparate' &&
        c.args[0] === f.gl.SRC_ALPHA &&
        c.args[1] === f.gl.ONE_MINUS_SRC_ALPHA,
    ),
  );
  assert.equal(
    f.calls.filter((c) => c.name === 'disable' && c.args[0] === f.gl.BLEND)
      .length,
    2,
  );
  renderer.dispose();
});

void test('transparent primitives sort by transformed bounds depth, share uploads and skip zero opacity', async () => {
  const { Mesh3D, MeshGeometry, Node3D, PerspectiveCamera } =
    await import('../src/3d/index.js');
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl),
    root = new Node3D(),
    camera = new PerspectiveCamera();
  const geometry = new MeshGeometry(
    vertices.map((v) => v.position),
    [{ id: 'tri', indices: [0, 1, 2], material: 0 }],
  );
  const opaque = new Mesh3D(geometry, [{ color: '#ffffff' }]);
  for (const opacity of [-0.1, 2, NaN])
    assert.throws(
      () => new Mesh3D(geometry, [{ color: '#ffffff', opacity }]),
      /opacity/,
    );
  const near = new Node3D(),
    far = new Node3D(),
    wall = new Node3D(),
    hidden = new Node3D();
  near.mesh = new Mesh3D(geometry, [{ color: '#ffffff', opacity: 0.5 }]);
  far.mesh = new Mesh3D(geometry, [{ color: '#ffffff', opacity: 0.25 }]);
  wall.mesh = opaque;
  hidden.mesh = new Mesh3D(geometry, [{ color: '#ffffff', opacity: 0 }]);
  near.transform = { ...near.transform, position: { x: 0, y: 0, z: 2 } };
  far.transform = { ...far.transform, position: { x: 0, y: 0, z: 6 } };
  wall.transform = { ...wall.transform, position: { x: 0, y: 0, z: 8 } };
  root.add(near).add(far).add(wall).add(hidden);
  const first = renderer.render(root, camera, 640, 360, { reverseOrder: true });
  assert.equal(first.drawCalls, 3);
  assert.deepEqual(
    f.calls
      .filter(
        (c) =>
          c.name === 'uniform1f' &&
          (c.args[0] as { name: string }).name === 'drawOpacity',
      )
      .map((c) => c.args[1]),
    [1, 0.25, 0.5],
  );
  const allocations = f.calls.filter((c) => c.name === 'createBuffer').length;
  camera.z = 10;
  camera.yaw = Math.PI;
  const start = f.calls.length;
  renderer.render(root, camera, 640, 360);
  assert.deepEqual(
    f.calls
      .slice(start)
      .filter(
        (c) =>
          c.name === 'uniform1f' &&
          (c.args[0] as { name: string }).name === 'drawOpacity',
      )
      .map((c) => c.args[1]),
    [1, 0.5, 0.25],
  );
  assert.equal(
    f.calls.filter((c) => c.name === 'createBuffer').length,
    allocations,
  );
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [
        { id: 'a', indices: [0, 1, 2], material: 0 },
        { id: 'b', indices: [0, 1, 2], material: 1 },
      ],
    ),
    [{ color: '#ffffff', opacity: 0 }, { color: '#ffffff' }],
  );
  assert.throws(
    () => renderer.render(root, camera, 640, 360),
    /Split different material opacities/,
  );
  renderer.dispose();
});

void test('Inherited node opacity animates coverage without replacing shared geometry', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl);
  const group = new Node3D(),
    child = new Node3D();
  group.add(child);
  group.opacity = 0.5;
  child.opacity = 0.4;
  child.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'triangle', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff', opacity: 0.5 }],
  );
  const camera = new PerspectiveCamera();
  renderer.render(group, camera, 800, 600);
  group.opacity = 0.25;
  renderer.render(group, camera, 800, 600);
  assert.deepEqual(
    f.calls
      .filter(
        (c) =>
          c.name === 'uniform1f' &&
          (c.args[0] as { name: string }).name === 'drawOpacity',
      )
      .map((c) => c.args[1]),
    [0.1, 0.05],
  );
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 1);
  assert.equal(child.opacity, 0.4);
  assert.throws(() => {
    group.opacity = -1;
  }, /opacity/);
  assert.throws(() => {
    group.opacity = NaN;
  }, /opacity/);
  assert.equal(group.opacity, 0.25);
  renderer.dispose();
});

void test('Screen-door coverage blends even at full opacity, resets for plain draws and validates before rendering', () => {
  const f = fixture(),
    renderer = new WebGLColorRenderer(f.gl, { lighting: true, textures: true });
  const mesh = renderer.upload(
    vertices.map((v) => ({
      ...v,
      normal: { x: 0, y: 0, z: -1 },
      texCoord: [0, 0] as const,
    })),
  );
  const pattern = { repeat: [240, 170] as const, fill: 0.72 };
  renderer.drawFrame([
    { mesh, transform: identityMatrix, screenDoor: pattern },
    { mesh, transform: identityMatrix, opacity: 0.5 },
  ]);
  const coverage = f.calls
    .filter((c) => c.name === 'uniform3fv')
    .map((c) => c.args[1]);
  assert.deepEqual(coverage, [
    [240, 170, 0.72],
    [1, 1, 0],
  ]);
  assert.ok(f.calls.some((c) => c.name === 'depthMask' && c.args[0] === false));
  for (const value of [0, 1, NaN]) {
    assert.throws(
      () =>
        renderer.drawFrame([
          {
            mesh,
            transform: identityMatrix,
            screenDoor: { ...pattern, fill: value },
          },
        ]),
      /screen-door/,
    );
  }
  const plain = new WebGLColorRenderer(f.gl);
  const other = plain.upload(vertices);
  assert.throws(
    () =>
      plain.drawFrame([
        { mesh: other, transform: identityMatrix, screenDoor: pattern },
      ]),
    /pipeline/,
  );
  renderer.dispose();
  plain.dispose();
  const broken = fixture();
  const lookup = broken.gl.getUniformLocation.bind(broken.gl);
  const gl = new Proxy(broken.gl, {
    get(target, property) {
      if (property === 'getUniformLocation')
        return (program: WebGLProgram, name: string) =>
          name === 'screenDoor' ? null : lookup(program, name);
      const value: unknown = Reflect.get(target, property);
      return value;
    },
  });
  assert.throws(
    () => new WebGLColorRenderer(gl, { lighting: true, textures: true }),
    /screen-door uniform/,
  );
  assert.equal(broken.programs.size, 0);
});

void test('Mesh screen-door materials require valid UVs, one pattern per primitive and immutable parameters', () => {
  const geometry = new MeshGeometry(
    vertices.map((v) => v.position),
    [{ id: 'a', indices: [0, 1, 2], material: 0 }],
    [],
    {
      texCoords: [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
    },
  );
  const pattern = { repeat: [200, 100] as const, fill: 0.7 };
  const material = { color: '#ffffff', screenDoor: pattern };
  const mesh = new Mesh3D(geometry, [material]);
  assert.ok(Object.isFrozen(mesh.materials[0]!.screenDoor!.repeat));
  for (const repeat of [
    [0, 1],
    [NaN, 1],
    [1e6, 1],
  ]) {
    assert.throws(
      () =>
        new Mesh3D(geometry, [
          {
            ...material,
            screenDoor: { repeat: repeat as [number, number], fill: 0.7 },
          },
        ]),
      /coverage/,
    );
  }
  assert.throws(
    () =>
      new Mesh3D(geometry, [
        { ...material, screenDoor: { repeat: [1, 1], fill: 1 } },
      ]),
    /coverage/,
  );
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      textures: true,
    });
  const root = new Node3D();
  root.mesh = mesh;
  renderer.render(root, new PerspectiveCamera(), 800, 600);
  assert.equal(f.draws, 1);
  const mixed = new MeshGeometry(
    geometry.vertices,
    [...geometry.faces, { id: 'b', indices: [0, 1, 2], material: 1 }],
    [],
    { texCoords: geometry.texCoords },
  );
  root.mesh = new Mesh3D(mixed, [
    material,
    { ...material, screenDoor: { ...pattern, fill: 0.6 } },
  ]);
  assert.throws(
    () => renderer.render(root, new PerspectiveCamera(), 800, 600),
    /different coverage/,
  );
  root.mesh = new Mesh3D(new MeshGeometry(geometry.vertices, geometry.faces), [
    material,
  ]);
  assert.throws(
    () => renderer.render(root, new PerspectiveCamera(), 800, 600),
    /UV/,
  );
  renderer.dispose();
});

void test('video draws skip temporarily unavailable loop frames, recover, and apply GPU saturation', () => {
  const f = fixture(),
    renderer = new WebGLColorRenderer(f.gl, { lighting: true, textures: true });
  const mesh = renderer.upload(
    vertices.map((v) => ({
      ...v,
      normal: { x: 0, y: 0, z: -1 },
      uv: [0, 0] as const,
    })),
  );
  const source = { videoWidth: 2, videoHeight: 2, readyState: 2 };
  const image = new VideoTextureImage(source as HTMLVideoElement);
  const draw = {
    mesh,
    transform: identityMatrix,
    world: identityMatrix,
    saturation: 0.25,
    texture: { image, filter: 'linear' as const },
  };
  renderer.drawFrame([draw]);
  assert.equal(f.draws, 1);
  assert.ok(
    f.calls.some(
      (c) =>
        c.name === 'uniform1f' &&
        (c.args[0] as { name: string }).name === 'drawSaturation' &&
        c.args[1] === 0.25,
    ),
  );
  source.readyState = 1;
  renderer.drawFrame([draw]);
  assert.equal(f.draws, 1);
  source.readyState = 2;
  image.update();
  renderer.drawFrame([draw]);
  assert.equal(f.draws, 2);
  assert.throws(
    () => renderer.drawFrame([{ ...draw, saturation: NaN }]),
    /saturation/,
  );
  renderer.dispose();
});

void test('separate projected media keeps its saturation and mesh phase; incompatible primitive materials fail before drawing', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      textures: true,
    });
  const root = new Node3D(),
    camera = new PerspectiveCamera();
  camera.z = -3;
  const geometry = new MeshGeometry(
    vertices.map((v) => v.position),
    [
      { id: 'a', indices: [0, 1, 2], material: 0 },
      { id: 'b', indices: [0, 1, 2], material: 1 },
    ],
    [],
    {
      normals: vertices.map(() => ({ x: 0, y: 0, z: -1 })),
      texCoords: [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
    },
  );
  const base = {
    color: '#ffffff',
    saturation: 0.25,
    screenDoor: {
      repeat: [100, 100] as const,
      fill: 0.8,
      offset: [3, 4] as const,
    },
  };
  root.mesh = new Mesh3D(geometry, [base, base]);
  renderer.render(root, camera, 800, 600);
  assert.ok(
    f.calls.some(
      (c) => c.name === 'uniform2fv' && JSON.stringify(c.args[1]) === '[3,4]',
    ),
  );
  for (const second of [
    { ...base, saturation: 0.5 },
    { ...base, screenDoor: { ...base.screenDoor, offset: [5, 4] as const } },
    { ...base, screenDoor: { ...base.screenDoor, offset: [3, 5] as const } },
  ]) {
    root.mesh = new Mesh3D(geometry, [base, second]);
    assert.throws(
      () => renderer.render(root, camera, 800, 600),
      /Split different coverage/,
    );
  }
  renderer.dispose();
});

void test('explicit translucent render order overrides centre sorting without disabling depth tests', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl),
    root = new Node3D(),
    camera = new PerspectiveCamera();
  camera.z = -4;
  const geometry = new MeshGeometry(
    vertices.map((v) => v.position),
    [{ id: 'tri', indices: [0, 1, 2], material: 0 }],
  );
  const front = new Node3D(),
    overlay = new Node3D();
  root.add(front);
  root.add(overlay);
  front.mesh = new Mesh3D(geometry, [{ color: '#ffffff', opacity: 0.3 }]);
  overlay.mesh = new Mesh3D(geometry, [{ color: '#ffffff', opacity: 0.7 }]);
  overlay.transform = { ...overlay.transform, position: { x: 0, y: 0, z: 1 } };
  overlay.renderOrder = 1;
  renderer.render(root, camera, 800, 600);
  assert.deepEqual(
    f.calls
      .filter(
        (c) =>
          c.name === 'uniform1f' &&
          (c.args[0] as { name: string }).name === 'drawOpacity',
      )
      .map((c) => c.args[1]),
    [0.3, 0.7],
  );
  assert.ok(
    f.calls.some((c) => c.name === 'enable' && c.args[0] === f.gl.DEPTH_TEST),
  );
  assert.throws(() => {
    overlay.renderOrder = NaN;
  }, /safe integer/);
  assert.throws(() => {
    overlay.renderOrder = 0.1;
  }, /safe integer/);
  overlay.renderOrder = -1;
  assert.equal(overlay.renderOrder, -1);
  renderer.dispose();
});

void test('detail surfaces validate their material contract and require an opted-in GPU pipeline', () => {
  const color = new TextureImage(1, 1, new Uint8Array([128, 128, 128, 255]));
  const normal = new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
    colorSpace: 'linear',
  });
  const detail = {
    colorTexture: { image: color },
    normalTexture: { image: normal },
    uvScale: 20,
    near: 10,
    far: 100,
    colorStrength: 0.25,
    normalStrength: 0.35,
    colorMidpoint: 0.2,
  };
  const geometry = new MeshGeometry(
    vertices.map((v) => v.position),
    [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    [],
    {
      texCoords: [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
    },
  );
  for (const bad of [
    { far: 10 },
    { near: -1 },
    { uvScale: NaN },
    { colorStrength: 2 },
    { normalStrength: -1 },
    { colorMidpoint: 0 },
    { colorTexture: { image: normal } },
    { normalTexture: { image: color } },
  ])
    assert.throws(
      () =>
        new Mesh3D(geometry, [
          { color: '#ffffff', detailSurface: { ...detail, ...bad } },
        ]),
      /Detail surface|detail surface/,
    );
  const root = new Node3D();
  root.mesh = new Mesh3D(geometry, [
    { color: '#ffffff', detailSurface: detail },
  ]);
  const f = fixture();
  assert.throws(
    () => new WebGLMeshRenderer3D(f.gl, { detailMapping: true }),
    /Detail mapping/,
  );
  const disabled = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    textures: true,
    materialResponse: true,
  });
  assert.throws(
    () => disabled.render(root, new PerspectiveCamera(), 640, 360),
    /Detail mapping pipeline/,
  );
  disabled.dispose();
  const renderer = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    textures: true,
    materialResponse: true,
    detailMapping: true,
  });
  renderer.render(root, new PerspectiveCamera(), 640, 360);
  assert.ok(f.calls.some((c) => c.name === 'uniform1i' && c.args[1] === 8));
  const valid = root.mesh;
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff', detailSurface: detail }],
  );
  assert.throws(
    () => renderer.render(root, new PerspectiveCamera(), 640, 360),
    /UV coordinates/,
  );
  root.mesh = valid;
  const uploads = renderer.textureUploadStats;
  renderer.render(root, new PerspectiveCamera(), 640, 360);
  assert.deepEqual(renderer.textureUploadStats, uploads);
  renderer.dispose();
});

void test('detail normal maps share image uploads with the base and reset on ordinary draws', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      textures: true,
      materialResponse: true,
      normalMapping: true,
      detailMapping: true,
    });
  const color = new TextureImage(1, 1, new Uint8Array([128, 128, 128, 255]));
  const normal = new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
    colorSpace: 'linear',
  });
  const geometry = new MeshGeometry(
    vertices.map((v) => v.position),
    [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    [],
    {
      texCoords: [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
      normals: vertices.map(() => ({ x: 0, y: 0, z: -1 })),
      tangents: vertices.map(() => [1, 0, 0, 1] as const),
    },
  );
  const root = new Node3D(),
    detail = {
      colorTexture: { image: color },
      normalTexture: { image: normal },
      uvScale: 2,
      near: 1,
      far: 10,
      colorMidpoint: 0.5,
      colorStrength: 0.2,
      normalStrength: 0.3,
    };
  root.mesh = new Mesh3D(geometry, [
    { color: '#ffffff', detailSurface: detail },
  ]);
  assert.throws(
    () => renderer.render(root, new PerspectiveCamera(), 640, 360),
    /base normal texture/,
  );
  root.mesh = new Mesh3D(geometry, [
    {
      color: '#ffffff',
      baseColorTexture: { image: color },
      normalTexture: { image: normal },
      detailSurface: detail,
    },
  ]);
  renderer.render(root, new PerspectiveCamera(), 640, 360);
  const first = renderer.textureUploadStats;
  renderer.render(root, new PerspectiveCamera(), 640, 360);
  assert.deepEqual(renderer.textureUploadStats, first);
  assert.ok(f.calls.some((c) => c.name === 'uniform1i' && c.args[1] === 9));
  root.mesh = new Mesh3D(geometry, [{ color: '#ffffff' }]);
  renderer.render(root, new PerspectiveCamera(), 640, 360);
  renderer.dispose();
});

void test('per-draw lighting groups stay bounded and texture alpha blends without writing depth', () => {
  const f = fixture(),
    renderer = new WebGLColorRenderer(f.gl, { lighting: true, textures: true });
  const mesh = renderer.upload(
    vertices.map((v) => ({
      ...v,
      normal: { x: 0, y: 0, z: 1 },
      texCoord: [0, 0] as const,
      emission: [2, 1, 0] as const,
    })),
  );
  const base = [
    { kind: 'ambient' as const, color: [1, 1, 1] as const, intensity: 0.1 },
  ];
  const group = [
    ...base,
    {
      kind: 'point' as const,
      color: [1, 1, 1] as const,
      intensity: 4,
      position: { x: 0, y: 0, z: 2 },
      range: 10,
    },
  ];
  const image = new TextureImage(1, 1, new Uint8Array([255, 255, 255, 128]), {
    alpha: 'straight',
  });
  const draw = {
    mesh,
    transform: identityMatrix,
    world: identityMatrix,
    texture: { image },
  };
  renderer.drawFrame(
    [
      { ...draw, lights: group, textureAlpha: true },
      { ...draw, lights: group },
      { ...draw },
    ],
    true,
    { lights: base },
  );
  assert.equal(f.draws, 3);
  const counts = f.calls
    .filter(
      (c) =>
        c.name === 'uniform1i' &&
        (c.args[0] as { name?: string }).name === 'lightCount',
    )
    .map((c) => c.args[1]);
  assert.deepEqual(counts, [1, 2, 1, 2]);
  assert.ok(f.calls.some((c) => c.name === 'depthMask' && c.args[0] === false));
  assert.ok(
    f.calls.some(
      (c) =>
        c.name === 'uniform1i' &&
        (c.args[0] as { name?: string }).name === 'drawTextureAlpha' &&
        c.args[1] === 1,
    ),
  );
  const before = f.draws;
  assert.throws(
    () =>
      renderer.drawFrame(
        [{ ...draw, lights: Array(15).fill(base[0]) as typeof base }],
        true,
        { lights: base },
      ),
    /at most/,
  );
  assert.equal(f.draws, before);
  renderer.dispose();
});

void test('frustum culling retains GPU caches and offscreen shadow casters independently of camera draws', () => {
  const f = fixture();
  const renderer = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    shadows: true,
  });
  const root = new Node3D(),
    node = new Node3D();
  node.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  node.transform = { ...node.transform, position: { x: 0, y: 0, z: 5 } };
  root.add(node);
  const camera = new PerspectiveCamera();
  const lights = [
    {
      kind: 'directional' as const,
      direction: { x: 0, y: 0, z: 1 },
      color: [1, 1, 1] as const,
      intensity: 1,
    },
  ];
  assert.equal(
    renderer.render(root, camera, 640, 360, { lights, frustumCulling: true })
      .drawCalls,
    1,
  );
  camera.yaw = Math.PI;
  assert.equal(
    renderer.render(root, camera, 640, 360, { lights, frustumCulling: true })
      .drawCalls,
    0,
  );
  assert.equal(
    renderer.render(root, camera, 640, 360, { lights, frustumCulling: true })
      .cachedMeshes,
    1,
  );
  const shadow = {
    lightIndex: 0,
    matrix: directionalShadowMatrix(
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: 5 },
      10,
      20,
    ),
    resolution: 64,
  };
  const result = renderer.render(root, camera, 640, 360, {
    lights,
    shadow,
    frustumCulling: true,
  });
  assert.equal(result.drawCalls, 0);
  assert.equal(result.triangles, 0);
  assert.equal(renderer.shadowStats!.drawCalls, 1);
  node.castsShadow = false;
  assert.equal(
    renderer.render(root, camera, 640, 360, {
      lights,
      shadow,
      frustumCulling: true,
    }).drawCalls,
    0,
  );
  assert.equal(renderer.shadowStats!.drawCalls, 0);
  camera.yaw = 0;
  const uploads = f.calls.filter((c) => c.name === 'bufferData').length;
  assert.equal(
    renderer.render(root, camera, 640, 360, { lights, frustumCulling: true })
      .drawCalls,
    1,
  );
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, uploads);
  renderer.dispose();
});

void test('logarithmic depth composes with lit textured shadows, validates its range before drawing and retains normal clipping', () => {
  const f = fixture();
  const renderer = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    logarithmicDepth: true,
  });
  const root = new Node3D(),
    node = new Node3D();
  node.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  node.transform = { ...node.transform, position: { x: 0, y: 0, z: 20000 } };
  root.add(node);
  const camera = new PerspectiveCamera();
  camera.far = 100000;
  assert.equal(renderer.render(root, camera, 800, 600).drawCalls, 1);
  assert.ok(
    f.calls.some(
      (c) => c.name === 'uniform1f' && c.args[1] === 1 / Math.log2(100001),
    ),
  );
  const sources = f.calls
    .filter((c) => c.name === 'shaderSource')
    .map((c) => String(c.args[1]));
  assert.ok(sources.some((s) => s.includes('gl_FragDepth=log2')));
  assert.ok(sources.some((s) => s.includes('cameraDepth=gl_Position.w')));
  renderer.dispose();
  const low = new WebGLColorRenderer(fixture().gl, { logarithmicDepth: true });
  for (const far of [undefined, 0, NaN, Infinity, 1e10])
    assert.throws(
      () =>
        low.drawFrame([], true, {
          lights: [],
          ...(far === undefined ? {} : { logarithmicDepthFar: far }),
        }),
      /finite far distance/,
    );
  low.drawFrame([], true, { lights: [], logarithmicDepthFar: 100000 });
  low.dispose();
  const ordinary = new WebGLColorRenderer(fixture().gl);
  assert.throws(
    () =>
      ordinary.drawFrame([], true, { lights: [], logarithmicDepthFar: 100 }),
    /not enabled/,
  );
  ordinary.dispose();
});

const shadowLamp = {
  kind: 'point' as const,
  position: { x: 0, y: 0, z: 0 },
  color: [1, 1, 1] as const,
  intensity: 1,
  range: 5,
};
void test('point shadow contracts validate budgets and all six cube views share projection and depth convention', () => {
  const source = { lights: [shadowLamp], revision: 0 };
  validatePointShadows(source);
  for (const bad of [
    { ...source, revision: -1 },
    { ...source, lights: [] },
    { ...source, lights: [shadowLamp, shadowLamp] },
    { ...source, resolution: 65 },
    { ...source, near: NaN },
    { ...source, bias: -1 },
    { ...source, filter: 'bad' },
    { ...source, lights: [{ ...shadowLamp, range: 0.01 }] },
    { ...source, lights: [{ ...shadowLamp, range: undefined }] },
    { ...source, lights: [{ ...shadowLamp, intensity: -1 }] },
  ])
    assert.throws(() => validatePointShadows(bad as unknown as PointShadows3D));
  const spot = {
    ...shadowLamp,
    kind: 'spot' as const,
    direction: { x: 0, y: -1, z: 0 },
    innerConeAngle: 0.3,
    outerConeAngle: 1.1,
  };
  validatePointShadows({ lights: [spot], revision: 0 });
  assert.deepEqual(
    pointShadowMatrices(spot, 0.03),
    pointShadowMatrices(shadowLamp, 0.03),
  );
  assert.throws(
    () =>
      validatePointShadows({
        lights: [{ ...spot, outerConeAngle: 0.1 }],
        revision: 0,
      }),
    /spot light cone/,
  );
  assert.throws(
    () =>
      validatePointShadows({
        lights: [{ ...spot, direction: { x: 0, y: 0, z: 0 } }],
        revision: 0,
      }),
    /spot light cone/,
  );
  const matrices = pointShadowMatrices(shadowLamp, 0.03);
  for (const [i, p] of [
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 },
  ].entries()) {
    const m = matrices[i]!;
    const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12],
      y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13],
      z = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14],
      w = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15];
    assert.ok(Math.abs(x / w) < 1e-12);
    assert.ok(Math.abs(y / w) < 1e-12);
    assert.ok(
      Math.abs(
        (z / w) * 0.5 + 0.5 - (5 / (5 - 0.03) - (5 * 0.03) / ((5 - 0.03) * 1)),
      ) < 1e-12,
    );
  }
  const sourceCode = pointShadowFragmentSource(litFragmentSource, false);
  assert.match(sourceCode, /pointVisibility\(i/);
  assert.match(sourceCode, /centre-receiver.xy/);
  assert.ok(
    sourceCode.indexOf('dFdx(plane)') <
      sourceCode.indexOf('if(contribution<=0.0)'),
  );
  assert.ok(
    sourceCode.indexOf('if(contribution<=0.0)') <
      sourceCode.indexOf('if(!pointShadowPcf)return pointTap('),
  );
  assert.match(sourceCode, /diffuse\*attenuation\);/);
  assert.deepEqual(displaySettings(), { exposure: 1, mode: 0 });
  assert.deepEqual(displaySettings(0.8, 'aces'), { exposure: 0.8, mode: 1 });
  assert.throws(() => displaySettings(0), /exposure/);
  assert.throws(() => displaySettings(1, 'bad' as 'aces'), /tone mapping/);
  assert.match(displayFragmentSource(litFragmentSource), /value\*\(2.51/);
});
void test('point shadow atlas captures six faces, caches static revisions, resizes and retires exactly once', () => {
  const f = fixture(),
    pass = new WebGLPointShadowPass(f.gl);
  const source = { lights: [shadowLamp], revision: 0, resolution: 64 };
  const draw = {
    vao: {} as WebGLVertexArrayObject,
    vertexCount: 3,
    world: identityMatrix,
  };
  pass.render([draw], source);
  assert.equal(f.draws, 6);
  assert.equal(pass.stats.layers, 6);
  assert.equal(pass.stats.builds, 1);
  pass.bind();
  pass.unbind();
  pass.render([draw], source);
  assert.equal(f.draws, 6);
  source.revision++;
  pass.render([{ ...draw, castsShadow: false }], source);
  assert.equal(f.draws, 6);
  assert.equal(pass.stats.drawCalls, 0);
  source.revision++;
  source.resolution = 128;
  pass.render([{ vao: draw.vao, vertexCount: 3 }], source);
  assert.equal(pass.stats.builds, 3);
  assert.equal(f.draws, 12);
  assert.equal(pass.stats.depthBytes, 128 * 128 * 6 * 4);
  const bad = [...identityMatrix];
  bad[0] = NaN;
  source.revision++;
  assert.throws(
    () =>
      pass.render(
        [{ ...draw, world: bad as unknown as typeof identityMatrix }],
        source,
      ),
    /Float32/,
  );
  assert.equal(pass.stats.builds, 3);
  f.lose();
  assert.throws(() => pass.render([draw], source), /unavailable/);
  pass.dispose();
  pass.dispose();
  assert.throws(() => pass.render([draw], source), /unavailable/);
  assert.equal(f.programs.size, 0);
  for (const name of ['Texture', 'Framebuffer'])
    assert.equal(
      f.calls.filter((c) => c.name === `create${name}`).length,
      f.calls.filter((c) => c.name === `delete${name}`).length,
    );
});
void test('point shadow failures retain atomic allocation and restore state after capture errors', () => {
  const source = { lights: [shadowLamp], revision: 0, resolution: 64 };
  const draw = { vao: {} as WebGLVertexArrayObject, vertexCount: 3 };
  for (const method of [
    'createTexture',
    'createFramebuffer',
    'checkFramebufferStatus',
    'getParameter',
    'drawArrays',
  ]) {
    const f = fixture();
    let broken = true;
    const gl = new Proxy(f.gl, {
      get(target, key) {
        if (key === method)
          return (...args: unknown[]) => {
            if (!broken)
              return (Reflect.get(target, key) as (...a: unknown[]) => unknown)(
                ...args,
              );
            if (method === 'drawArrays')
              throw new Error('capture draw failure');
            if (method === 'getParameter') return 1;
            if (method === 'checkFramebufferStatus') return -1;
            return null;
          };
        return Reflect.get(target, key) as unknown;
      },
    });
    const pass = new WebGLPointShadowPass(gl);
    assert.throws(
      () => pass.render([draw], source),
      /allocation|framebuffer|limits|capture/,
    );
    assert.equal(pass.stats.builds, 0);
    broken = false;
    pass.render([draw], source);
    assert.equal(pass.stats.builds, 1);
    assert.ok(
      f.calls.some(
        (c) => c.name === 'colorMask' && c.args.every((a) => a === true),
      ),
    );
    pass.dispose();
    assert.equal(f.programs.size, 0);
  }
});
void test('point shadows include off-camera casters, map reordered local lamp sets, cache and honor display controls', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      pointShadows: true,
    });
  const root = new Node3D(),
    camera = new PerspectiveCamera();
  const front = new Node3D('receiver'),
    back = new Node3D('off-camera caster');
  const geometry = new MeshGeometry(
    [
      { x: -1, y: -1, z: 0 },
      { x: 1, y: -1, z: 0 },
      { x: 0, y: 1, z: 0 },
    ],
    [{ id: 'face', indices: [0, 1, 2], material: 0 }],
  );
  front.mesh = back.mesh = new Mesh3D(geometry, [{ color: '#ffffff' }]);
  front.transform = { ...front.transform, position: { x: 0, y: 0, z: 3 } };
  front.castsShadow = false;
  back.transform = { ...back.transform, position: { x: 0, y: 0, z: -1 } };
  root.add(front).add(back);
  const other = {
    ...shadowLamp,
    kind: 'spot' as const,
    direction: { x: 0, y: 0, z: 1 },
    innerConeAngle: 0.3,
    outerConeAngle: 0.8,
    position: { x: 1, y: 0, z: -2 },
  };
  const ambient = {
    kind: 'ambient' as const,
    color: [1, 1, 1] as const,
    intensity: 0.05,
  };
  const source = { lights: [shadowLamp, other], revision: 0, resolution: 64 };
  const lights = [ambient, other, shadowLamp];
  const prepared: string[] = [];
  const localLights = (node: Node3D) => {
    prepared.push(node.name);
    return lights;
  };
  renderer.render(root, camera, 640, 360, {
    frustumCulling: true,
    lights: [ambient],
    lightsForNode: localLights,
    pointShadows: source,
    exposure: 0.8,
    toneMapping: 'aces',
  });
  assert.deepEqual(prepared, ['receiver', 'off-camera caster']);
  prepared.length = 0;
  assert.equal(renderer.pointShadowStats!.drawCalls, 12);
  assert.equal(f.draws, 13);
  const indices = f.calls.find((c) => c.name === 'uniform1iv')!
    .args[1] as Int32Array;
  assert.deepEqual([...indices].slice(0, 3), [-1, 1, 0]);
  renderer.render(root, camera, 640, 360, {
    frustumCulling: true,
    lights: [ambient],
    pointShadows: source,
    pointShadowsEnabled: false,
    lightsForNode: localLights,
  });
  assert.deepEqual(prepared, ['receiver']);
  prepared.length = 0;
  assert.equal(renderer.pointShadowStats!.builds, 1);
  assert.equal(f.draws, 14);
  source.revision++;
  front.receivesShadow = false;
  renderer.render(root, camera, 640, 360, {
    frustumCulling: true,
    lights: [ambient],
    pointShadows: source,
    lightsForNode: localLights,
  });
  assert.deepEqual(prepared, ['receiver', 'off-camera caster']);
  assert.equal(renderer.pointShadowStats!.builds, 2);
  assert.throws(
    () => renderer.render(root, camera, 640, 360, { lights: [] }),
    /explicit point shadow set/,
  );
  renderer.dispose();
  assert.equal(f.programs.size, 0);
  assert.equal(f.buffers.size, 0);
  assert.throws(
    () => new WebGLColorRenderer(fixture().gl, { pointShadows: true }),
    /Point shadows require/,
  );
  assert.throws(
    () =>
      new WebGLColorRenderer(fixture().gl, {
        lighting: true,
        pointShadows: true,
        shadows: true,
      }),
    /own shadow pipeline/,
  );
  const regular = new WebGLColorRenderer(fixture().gl, { lighting: true });
  assert.throws(
    () => regular.drawFrame([], true, { lights: [], pointShadows: source }),
    /pipeline/,
  );
  regular.dispose();
});

void test('point material shader composes with texture, normal and material maps; invalid display/pipeline uniforms fail early', () => {
  const f = fixture();
  const renderer = new WebGLColorRenderer(f.gl, {
    lighting: true,
    textures: true,
    materialResponse: true,
    materialMaps: true,
    normalMapping: true,
    pointShadows: true,
    environment: true,
  });
  const source = { lights: [shadowLamp], revision: 0 };
  renderer.drawFrame([], true, {
    lights: [],
    pointShadows: source,
    exposure: 1,
    toneMapping: 'aces',
    cameraPosition: { x: 0, y: 0, z: 0 },
    environment: {
      map: bakeEnvironment(() => [0.3, 0.3, 0.3], {
        size: 2,
        samples: 16,
        diffuseSize: 1,
        lutSize: 2,
      }),
      intensity: 0.25,
    },
  });
  renderer.dispose();
  assert.equal(f.programs.size, 0);
  const plain = new WebGLColorRenderer(fixture().gl);
  assert.throws(
    () => plain.drawFrame([], true, { lights: [], exposure: 1 }),
    /lighting pipeline/,
  );
  plain.dispose();
  const missing = fixture();
  const gl = new Proxy(missing.gl, {
    get(target, key) {
      if (key === 'getUniformLocation')
        return (p: WebGLProgram, name: string) =>
          name === 'pointShadowDepth'
            ? null
            : target.getUniformLocation(p, name);
      return Reflect.get(target, key) as unknown;
    },
  });
  assert.throws(
    () => new WebGLColorRenderer(gl, { lighting: true, pointShadows: true }),
    /Missing point shadow uniform/,
  );
  assert.equal(missing.programs.size, 0);
});

void test('selective bloom extracts only from its caller-owned source and rejects invalid targets before drawing', async () => {
  const { WebGLRenderTarget, WebGLBloomPass } =
    await import('../src/webgl/index.js');
  const f = fixture(),
    scene = new WebGLRenderTarget(f.gl, 64, 32),
    source = new WebGLRenderTarget(f.gl, 64, 32),
    bloom = new WebGLBloomPass(f.gl);
  const before = f.calls.length;
  const passes: string[] = [];
  bloom.render(scene, {
    glowSource: source,
    profilePass: (name, draw) => {
      passes.push(name);
      draw();
    },
  });
  assert.deepEqual(passes, [
    'extract',
    'blur-0-x',
    'blur-0-y',
    'blur-1-x',
    'blur-1-y',
    'composite',
  ]);
  const binds = f.calls.slice(before).filter((c) => c.name === 'bindTexture');
  assert.ok(
    binds.some((c) => c.args[1] === source.texture),
    'extraction uses source',
  );
  assert.ok(
    binds.some((c) => c.args[1] === scene.texture),
    'composite keeps sharp scene',
  );
  const draws = f.draws,
    wrongSize = new WebGLRenderTarget(f.gl, 32, 32),
    foreign = new WebGLRenderTarget(fixture().gl, 64, 32);
  assert.throws(
    () => bloom.render(scene, { glowSource: wrongSize }),
    /match scene dimensions/,
  );
  assert.throws(
    () => bloom.render(scene, { glowSource: foreign }),
    /another context/,
  );
  assert.equal(f.draws, draws);
  source.dispose();
  assert.throws(() => bloom.render(scene, { glowSource: source }), /disposed/);
  bloom.dispose();
  scene.dispose();
  wrongSize.dispose();
  foreign.dispose();
  assert.equal(f.programs.size, 0);
});
void test('ship glow shares scene meshes, clears illumination for its mask and retains post resources until resize/disposal', async () => {
  const { ShipGlow, shipGlow } =
    await import('../games/farwake/interior/ShipGlow.js');
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      materialResponse: true,
    }),
    glow = new ShipGlow(f.gl);
  const root = new Node3D(),
    camera = new PerspectiveCamera();
  camera.z = -3;
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff', emissiveFactor: [1, 0.5, 0.2] }],
  );
  const ambient = {
    kind: 'ambient' as const,
    color: [1, 1, 1] as const,
    intensity: 1,
  };
  const frame = { lights: [ambient], lightsForNode: () => [ambient] };
  const stats = glow.render(renderer, root, camera, 128, 64, frame, shipGlow);
  assert.equal(stats.drawCalls, 8);
  assert.equal(
    stats.cachedMeshes,
    1,
    'no duplicate geometry for emissive capture',
  );
  const counts = f.calls
    .filter(
      (c) =>
        c.name === 'uniform1i' &&
        (c.args[0] as { name?: string }).name === 'lightCount',
    )
    .map((c) => c.args[1]);
  assert.ok(
    counts.includes(1) && counts.includes(0),
    'main lit, mask lightless',
  );
  const allocations = f.calls.filter((c) => c.name === 'createTexture').length;
  const uploads = f.calls.filter((c) => c.name === 'bufferData').length;
  glow.render(renderer, root, camera, 128, 64, frame, shipGlow);
  assert.equal(
    f.calls.filter((c) => c.name === 'createTexture').length,
    allocations,
  );
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, uploads);
  glow.render(renderer, root, camera, 256, 128, frame, shipGlow);
  assert.equal(glow.emission.width, 256);
  assert.equal(glow.pipeline.target.height, 128);
  glow.dispose();
  glow.dispose();
  renderer.dispose();
  assert.equal(f.programs.size, 0);
  assert.equal(f.vaos.size, 0);
  assert.equal(
    f.calls.filter((c) => c.name === 'createTexture').length,
    f.calls.filter((c) => c.name === 'deleteTexture').length,
  );
});

void test('readable depth targets retain depth textures atomically and reject incompatible declarations', async () => {
  const { WebGLRenderTarget } = await import('../src/webgl/index.js');
  const f = fixture();
  let broken = false;
  const gl = new Proxy(f.gl, {
    get(target, key) {
      if (key === 'checkFramebufferStatus')
        return () => (broken ? 0 : target.FRAMEBUFFER_COMPLETE);
      return Reflect.get(target, key) as unknown;
    },
  });
  assert.throws(
    () => new WebGLRenderTarget(gl, 32, 32, false, { depthTexture: true }),
    /requires a depth/,
  );
  const ordinary = new WebGLRenderTarget(gl, 32, 32);
  assert.throws(() => ordinary.depthTexture, /no readable/);
  ordinary.dispose();
  const depth = new WebGLRenderTarget(gl, 64, 32, true, { depthTexture: true });
  assert.equal(depth.readableDepth, true);
  const texture = depth.depthTexture;
  assert.ok(
    f.calls.some(
      (c) => c.name === 'texImage2D' && c.args[2] === gl.DEPTH_COMPONENT24,
    ),
  );
  broken = true;
  assert.throws(() => depth.resize(128, 64), /incomplete/);
  assert.equal(depth.depthTexture, texture);
  broken = false;
  depth.resize(128, 64);
  assert.notEqual(depth.depthTexture, texture);
  depth.dispose();
  depth.dispose();
  assert.throws(() => depth.depthTexture, /disposed/);
  assert.equal(
    f.calls.filter((c) => c.name === 'createTexture').length,
    f.calls.filter((c) => c.name === 'deleteTexture').length,
  );
  let created = 0;
  const failed = new Proxy(f.gl, {
    get(target, key) {
      if (key === 'createTexture')
        return () => (++created === 2 ? null : target.createTexture());
      return Reflect.get(target, key) as unknown;
    },
  });
  assert.throws(
    () => new WebGLRenderTarget(failed, 32, 32, true, { depthTexture: true }),
    /allocation/,
  );
});
void test('contact shading validates projection/depth boundaries and AA without glow uses only composition', async () => {
  const { WebGLRenderTarget, WebGLBloomPass } =
    await import('../src/webgl/index.js');
  const f = fixture(),
    scene = new WebGLRenderTarget(f.gl, 64, 32),
    source = new WebGLRenderTarget(f.gl, 64, 32, true, { depthTexture: true }),
    pass = new WebGLBloomPass(f.gl);
  const contact = { source, near: 0.1, far: 100, tanHalfFov: 0.6 };
  pass.render(scene, { strength: 0, antialias: true });
  assert.equal(pass.stats.drawCalls, 1);
  pass.render(scene, {
    strength: 0,
    glowSource: source,
    contact,
    antialias: true,
  });
  assert.equal(pass.stats.drawCalls, 1);
  const draws = f.draws;
  for (const change of [
    { near: 0 },
    { far: 0.01 },
    { tanHalfFov: 0 },
    { tanHalfFov: 11 },
    { near: NaN },
    { radius: 0 },
    { radius: 2 },
    { radius: NaN },
    { strength: -1 },
    { strength: 1 },
    { strength: NaN },
  ])
    assert.throws(
      () =>
        pass.render(scene, {
          glowSource: source,
          contact: { ...contact, ...change },
        }),
      /parameters/,
    );
  assert.throws(() => pass.render(scene, { contact }), /requires matching/);
  assert.throws(
    () =>
      pass.render(scene, {
        glowSource: source,
        contact: { ...contact, source: scene },
      }),
    /requires matching/,
  );
  const small = new WebGLRenderTarget(f.gl, 32, 32, true, {
    depthTexture: true,
  });
  assert.throws(
    () =>
      pass.render(scene, {
        glowSource: source,
        contact: { ...contact, source: small },
      }),
    /requires matching/,
  );
  assert.equal(f.draws, draws);
  small.dispose();
  pass.dispose();
  source.dispose();
  scene.dispose();
});
void test('ship post skips its emission scene when only AA is enabled, and profile windows reset by configuration', async () => {
  const { ShipGlow, shipGlow } =
    await import('../games/farwake/interior/ShipGlow.js');
  const { ShipMetrics } = await import('../examples/walking/ShipMetrics.js');
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      materialResponse: true,
    }),
    post = new ShipGlow(f.gl),
    root = new Node3D(),
    camera = new PerspectiveCamera();
  camera.z = -3;
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'a', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  assert.equal(
    post.render(
      renderer,
      root,
      camera,
      128,
      64,
      {},
      { ...shipGlow, strength: 0, antialias: true },
    ).drawCalls,
    2,
  );
  assert.equal(
    post.render(
      renderer,
      root,
      camera,
      128,
      64,
      {},
      { ...shipGlow, strength: 0 },
      true,
    ).drawCalls,
    3,
  );
  let clock = 0;
  const metrics = new ShipMetrics(f.gl, () => clock);
  metrics.begin('AA');
  clock = 3;
  metrics.end();
  assert.match(metrics.text, /CPU submit 3.00 ms/);
  metrics.begin('AA');
  clock = 8;
  metrics.end();
  assert.match(metrics.text, /CPU submit 4.00 ms/);
  metrics.begin('AA+contact');
  clock = 10;
  metrics.end();
  assert.match(metrics.text, /CPU submit 2.00 ms/);
  assert.match(metrics.text, /GPU unsupported/);
  for (let i = 0; i < 40; i++) {
    metrics.begin('AA+contact');
    clock += 1;
    metrics.end();
  }
  assert.match(metrics.text, /CPU submit 1.00 ms/);
  metrics.dispose();
  post.dispose();
  renderer.dispose();
});

void test('material environment response is independent per draw, keeps the shared map and respects zero fill', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      materialResponse: true,
      environment: true,
    }),
    root = new Node3D(),
    camera = new PerspectiveCamera();
  const geometry = new MeshGeometry(
    vertices.map((v) => v.position),
    [{ id: 'face', indices: [0, 1, 2], material: 0 }],
  );
  const ordinary = new Node3D(),
    ceiling = new Node3D();
  ordinary.mesh = new Mesh3D(geometry, [{ color: '#ffffff' }]);
  ceiling.mesh = new Mesh3D(geometry, [
    { color: '#ffffff', environmentIntensityScale: 3.125 },
  ]);
  root.add(ordinary);
  root.add(ceiling);
  const map = bakeEnvironment(() => [0.3, 0.3, 0.3], {
    size: 2,
    diffuseSize: 1,
    lutSize: 2,
    samples: 16,
  });
  const values = () =>
    f.calls
      .filter(
        (c) =>
          c.name === 'uniform1f' &&
          (c.args[0] as { name?: string })?.name === 'environmentIntensity',
      )
      .map((c) => c.args[1]);
  renderer.render(root, camera, 128, 128, {
    environment: { map, intensity: 0.08 },
  });
  assert.deepEqual(values(), [0.08, 0.25]);
  const uploadCount = f.calls.filter((c) => c.name === 'bufferData').length;
  f.calls.length = 0;
  renderer.render(root, camera, 128, 128, {
    environment: { map, intensity: 0 },
  });
  assert.deepEqual(
    values(),
    [0, 0],
    'off/black emission pass wins over material gain',
  );
  assert.equal(f.calls.filter((c) => c.name === 'bufferData').length, 0);
  assert.equal(uploadCount, 2);
  assert.equal(renderer.environmentStats!.textures, 3);
  for (const scale of [-1, NaN, Infinity, 17]) {
    ceiling.mesh = new Mesh3D(geometry, [
      { color: '#ffffff', environmentIntensityScale: scale },
    ]);
    const draws = f.draws;
    assert.throws(
      () =>
        renderer.render(root, camera, 128, 128, {
          environment: { map, intensity: 0.08 },
        }),
      /Environment response scale/,
    );
    assert.equal(f.draws, draws);
  }
  ceiling.mesh = new Mesh3D(geometry, [
    { color: '#ffffff', environmentIntensityScale: 0 },
  ]);
  renderer.render(root, camera, 128, 128, {
    environment: { map, intensity: 0.08 },
  });
  const disabled = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    materialResponse: true,
  });
  assert.throws(
    () => disabled.render(root, camera, 128, 128),
    /Environment response scale/,
  );
  disabled.dispose();
  ceiling.mesh = new Mesh3D(
    new MeshGeometry(geometry.vertices, [
      { id: 'first', indices: [0, 1, 2], material: 0 },
      { id: 'second', indices: [0, 1, 2], material: 1 },
    ]),
    [
      { color: '#ffffff' },
      { color: '#ffffff', environmentIntensityScale: 3.125 },
    ],
  );
  assert.throws(
    () =>
      renderer.render(root, camera, 128, 128, {
        environment: { map, intensity: 0.08 },
      }),
    /Split different environment response scales/,
  );
  renderer.dispose();
});

void test('portal-hidden geometry retains resources and casts shadows on cache rebuilds', () => {
  const f = fixture(),
    renderer = new WebGLMeshRenderer3D(f.gl, {
      lighting: true,
      pointShadows: true,
    });
  const root = new Node3D(),
    hidden = new Node3D('hidden');
  hidden.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: -1, y: -1, z: 3 },
        { x: 1, y: -1, z: 3 },
        { x: 0, y: 1, z: 3 },
      ],
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  root.add(hidden);
  const camera = new PerspectiveCamera(),
    source = { lights: [shadowLamp], revision: 0, resolution: 64 };
  const frame = {
    lights: [shadowLamp],
    pointShadows: source,
    colorVisible: () => false,
  };
  assert.equal(renderer.render(root, camera, 640, 360, frame).drawCalls, 0);
  assert.equal(renderer.pointShadowStats!.drawCalls, 6);
  assert.equal(renderer.render(root, camera, 640, 360, frame).cachedMeshes, 1);
  assert.equal(renderer.pointShadowStats!.builds, 1);
  source.revision++;
  const prepared = renderer.prepareFrame(root, camera, 640, 360, frame);
  prepared.render({
    lights: [],
    useNodeLights: false,
    pointShadowsEnabled: false,
  });
  prepared.render();
  assert.equal(renderer.pointShadowStats!.builds, 2);
  assert.equal(renderer.pointShadowStats!.drawCalls, 6);
  assert.equal(
    renderer.render(root, camera, 640, 360, {
      ...frame,
      colorVisible: () => true,
    }).drawCalls,
    1,
  );
  renderer.dispose();
});

void test('ship pass profiling remains asynchronous, sequential and closes queries when a draw fails', async () => {
  const { ShipGlow } = await import('../games/farwake/interior/ShipGlow.js');
  const f = fixture();
  let active = false,
    ended = 0,
    deleted = 0;
  const gl = new Proxy(f.gl, {
    get(target, key) {
      if (key === 'getExtension')
        return () => ({ TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 });
      if (key === 'getParameter')
        return (p: number): unknown =>
          p === 2 ? false : target.getParameter(p);
      if (key === 'createQuery') return () => ({});
      if (key === 'beginQuery')
        return () => {
          assert.equal(active, false);
          active = true;
        };
      if (key === 'endQuery')
        return () => {
          assert.equal(active, true);
          active = false;
          ended++;
        };
      if (key === 'getQueryParameter') return () => false;
      if (key === 'deleteQuery')
        return () => {
          deleted++;
        };
      return Reflect.get(target, key) as unknown;
    },
  });
  const glow = new ShipGlow(gl, true);
  assert.equal(
    glow.measure('scene', () => 42),
    42,
  );
  assert.throws(
    () =>
      glow.measure('scene', () => {
        throw new Error('draw failed');
      }),
    /draw failed/,
  );
  assert.equal(active, false);
  for (let i = 0; i < 5; i++) glow.measure('scene', () => undefined);
  assert.equal(ended, 4, 'pending GPU work is bounded without blocking draws');
  assert.equal(glow.timers.get('scene')!.stats.averageMs, null);
  glow.dispose();
  assert.equal(deleted, 4);
});

void test('CPU profiling reports ordered finite stages without changing submissions', () => {
  const f = fixture();
  const renderer = new WebGLMeshRenderer3D(f.gl);
  const root = new Node3D();
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'triangle', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  const stages: string[] = [];
  const camera = new PerspectiveCamera();
  const baseline = renderer.render(root, camera, 640, 360);
  const profiled = renderer.render(root, camera, 640, 360, {
    profileCpu(stage, milliseconds) {
      stages.push(stage);
      assert.ok(Number.isFinite(milliseconds) && milliseconds >= 0);
    },
  });
  assert.deepEqual(profiled, baseline);
  assert.deepEqual(stages, [
    'prepare',
    'validate',
    'shadows',
    'setup',
    'submit',
  ]);
  renderer.dispose();
});

void test('prepared frames reuse visibility and lights, preserve pass order and reject stale frames', async () => {
  const { WebGLRenderTarget } = await import('../src/webgl/index.js');
  const f = fixture();
  const renderer = new WebGLMeshRenderer3D(f.gl, { lighting: true });
  const root = new Node3D();
  const camera = new PerspectiveCamera();
  camera.z = -3;
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'triangle', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  let visibility = 0,
    lights = 0;
  const stages: string[] = [];
  const prepared = renderer.prepareFrame(root, camera, 640, 360, {
    colorVisible() {
      visibility++;
      return true;
    },
    lightsForNode() {
      lights++;
      return [{ kind: 'ambient', color: [1, 1, 1], intensity: 1 }];
    },
    profileCpu(stage) {
      stages.push(stage);
    },
  });
  const emission = prepared.render({ lights: [], useNodeLights: false });
  const lit = prepared.render();
  assert.deepEqual(lit, emission);
  assert.equal(visibility, 1);
  assert.equal(lights, 1);
  assert.equal(stages.filter((s) => s === 'prepare').length, 1);
  assert.equal(stages.filter((s) => s === 'submit').length, 2);
  const lightCounts = f.calls
    .filter(
      (c) =>
        c.name === 'uniform1i' &&
        (c.args[0] as { name: string }).name === 'lightCount',
    )
    .map((c) => c.args[1]);
  assert.deepEqual(lightCounts, [0, 0, 1]);
  const invalid = new WebGLRenderTarget(f.gl, 32, 32);
  const draws = f.draws;
  assert.throws(() => prepared.render({ target: invalid }), /viewport/);
  assert.equal(f.draws, draws);
  invalid.dispose();
  root.visible = false;
  const next = renderer.prepareFrame(root, camera, 640, 360);
  assert.throws(() => prepared.render(), /no longer valid/);
  assert.equal(next.render().drawCalls, 0);
  assert.equal(f.buffers.size, 0);
  assert.throws(
    () => renderer.prepareFrame(root, camera, 0, 0),
    /viewport|positive|dimensions/i,
  );
  assert.throws(() => next.render(), /no longer valid/);
  const last = renderer.prepareFrame(root, camera, 640, 360);
  renderer.dispose();
  assert.throws(() => last.render(), /disposed/);
});

void test('prepared opaque and translucent passes preserve conventional GPU submission', () => {
  const f = fixture();
  const renderer = new WebGLMeshRenderer3D(f.gl, { lighting: true });
  const root = new Node3D();
  const camera = new PerspectiveCamera();
  camera.z = -3;
  const geometry = new MeshGeometry(
    vertices.map((v) => v.position),
    [{ id: 'triangle', indices: [0, 1, 2], material: 0 }],
  );
  for (const [z, opacity] of [
    [1, 0.5],
    [3, 0.5],
    [2, 1],
  ] as const) {
    const node = new Node3D();
    node.mesh = new Mesh3D(geometry, [{ color: '#ffffff', opacity }]);
    node.transform = { ...node.transform, position: { x: 0, y: 0, z } };
    root.add(node);
  }
  const ambient = [
    { kind: 'ambient' as const, color: [1, 1, 1] as const, intensity: 1 },
  ];
  const frame = {
    reverseOrder: true,
    frustumCulling: true,
    lightsForNode: () => ambient,
  };
  renderer.render(root, camera, 640, 360, frame);
  f.calls.length = 0;
  renderer.render(root, camera, 640, 360, {
    ...frame,
    lightsForNode: () => [],
    clearColor: [0, 0, 0],
  });
  renderer.render(root, camera, 640, 360, frame);
  const submission = () => {
    const uniforms = new Map<string, unknown[]>();
    const draws: unknown[] = [];
    let depthMask: unknown;
    for (const call of f.calls) {
      if (call.name.startsWith('uniform'))
        uniforms.set(
          (call.args[0] as { name: string }).name,
          call.args.slice(1),
        );
      if (call.name === 'depthMask') depthMask = call.args[0];
      if (call.name === 'drawArrays')
        draws.push({ uniforms: new Map(uniforms), depthMask, args: call.args });
    }
    return draws;
  };
  const expected = submission();
  f.calls.length = 0;
  const prepared = renderer.prepareFrame(root, camera, 640, 360, frame);
  prepared.render({ lights: [], useNodeLights: false, clearColor: [0, 0, 0] });
  prepared.render();
  assert.deepEqual(submission(), expected);
  renderer.dispose();
});

void test('scene texture residency survives culling and hidden subtrees, updates lazily and releases detached owners', () => {
  const f = fixture();
  const renderer = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    textures: true,
  });
  const image = new DynamicTextureImage(
    1,
    1,
    new Uint8Array([255, 255, 255, 255]),
  );
  const geometry = new MeshGeometry(
    vertices.map((v) => ({ ...v.position, z: 3 })),
    [{ id: 'triangle', indices: [0, 1, 2], material: 0 }],
    [],
    {
      texCoords: [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
    },
  );
  const root = new Node3D(),
    group = new Node3D(),
    a = new Node3D(),
    b = new Node3D();
  a.mesh = b.mesh = new Mesh3D(geometry, [
    { color: '#ffffff', baseColorTexture: { image } },
  ]);
  group.add(a).add(b);
  root.add(group);
  const camera = new PerspectiveCamera();
  renderer.render(root, camera, 640, 360, { colorVisible: () => false });
  assert.equal(
    renderer.textureUploadStats!.allocations,
    0,
    'residency does not preload',
  );
  renderer.render(root, camera, 640, 360);
  assert.equal(
    renderer.textureUploadStats!.allocations,
    1,
    'shared source uploads once',
  );
  renderer.render(root, camera, 640, 360, { colorVisible: () => false });
  group.visible = false;
  renderer.render(root, camera, 640, 360);
  assert.equal(renderer.textureStats!.textures, 1);
  assert.equal(renderer.textureStats!.samplers, 1);
  image.update(new Uint8Array([100, 100, 100, 255]));
  renderer.render(root, camera, 640, 360);
  assert.equal(
    renderer.textureUploadStats!.updates,
    0,
    'hidden dynamic revisions stay lazy',
  );
  group.visible = true;
  renderer.render(root, camera, 640, 360);
  assert.equal(renderer.textureUploadStats!.allocations, 1);
  assert.equal(renderer.textureUploadStats!.updates, 1);
  group.remove(a);
  renderer.render(root, camera, 640, 360);
  assert.equal(
    renderer.textureStats!.textures,
    1,
    'remaining shared owner retains source',
  );
  root.remove(group);
  renderer.render(root, camera, 640, 360);
  assert.equal(renderer.textureStats!.textures, 0);
  assert.equal(renderer.textureStats!.samplers, 0);
  renderer.dispose();
});

void test('texture residency replacement is atomic and context-local', async () => {
  const { WebGLTextureStore } = await import('../src/webgl/TextureStore.js');
  const f = fixture();
  const store = new WebGLTextureStore(f.gl);
  const binding = {
    image: new TextureImage(1, 1, new Uint8Array([255, 255, 255, 255])),
  };
  store.setResidency([binding]);
  store.begin();
  store.bind(binding);
  store.end();
  assert.throws(
    () => store.setResidency([{ ...binding, filter: 'invalid' as 'linear' }]),
    /Invalid texture binding/,
  );
  store.begin();
  store.end();
  assert.equal(store.stats.textures, 1);
  f.lose();
  assert.throws(() => store.setResidency([]), /unavailable/);
  store.dispose();
  assert.equal(store.stats.textures, 0);
  assert.throws(() => store.setResidency([binding]), /unavailable/);
  const restored = new WebGLTextureStore(fixture().gl);
  restored.setResidency([binding]);
  restored.begin();
  restored.bind(binding);
  restored.end();
  assert.equal(restored.uploadStats.allocations, 1);
  restored.setResidency([]);
  restored.begin();
  restored.end();
  assert.equal(restored.stats.textures, 0);
  restored.dispose();
});

void test('automatic light selection bounds large sets and refreshes mutated lights without stale shadow captures', () => {
  const f = fixture();
  const renderer = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    pointShadows: true,
  });
  const root = new Node3D(),
    camera = new PerspectiveCamera();
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => ({ ...v.position, z: 3 })),
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  const lamps = Array.from({ length: 20 }, (_, i) => ({
    kind: 'point' as const,
    position: { x: i * 10, y: 0, z: 2 },
    color: [1, 1, 1] as const,
    intensity: 1,
    range: 5,
  }));
  const frame = {
    lights: lamps,
    automaticLightSelection: true,
    automaticPointShadows: true,
    pointShadows: { lights: [lamps[0]!], revision: 0, resolution: 64 },
  };
  renderer.render(root, camera, 640, 360, frame);
  const selected = renderer.lightSelectionStats!.selections;
  renderer.render(root, camera, 640, 360, frame);
  assert.equal(renderer.lightSelectionStats!.selections, selected);
  assert.equal(renderer.pointShadowStats!.builds, 1);
  lamps[0]!.position.x = 2;
  renderer.render(root, camera, 640, 360, frame);
  assert.equal(renderer.lightSelectionStats!.selections, selected + 1);
  assert.equal(renderer.pointShadowStats!.builds, 2);
  root.transform = { ...root.transform, position: { x: 3, y: 0, z: 0 } };
  renderer.render(root, camera, 640, 360, {
    ...frame,
    colorVisible: () => false,
  });
  assert.equal(
    renderer.pointShadowStats!.builds,
    3,
    'camera-hidden moved caster updates atlas',
  );
  assert.equal(renderer.pointShadowStats!.drawCalls, 6);
  camera.x = 1;
  renderer.render(root, camera, 640, 360, frame);
  assert.equal(
    renderer.pointShadowStats!.builds,
    3,
    'camera does not invalidate world-space shadow atlas',
  );
  assert.throws(
    () =>
      renderer.render(root, camera, 640, 360, {
        ...frame,
        lightsForNode: () => [],
      }),
    /exclusive/,
  );
  assert.throws(
    () =>
      renderer.render(root, camera, 640, 360, { automaticPointShadows: true }),
    /requires/,
  );
  renderer.dispose();
});

void test('HDR requires float attachments and retains linear storage through bloom', async () => {
  const { WebGLRenderTarget, WebGLBloomPipeline } =
    await import('../src/webgl/index.js');
  assert.throws(
    () =>
      new WebGLRenderTarget(fixture().gl, 8, 8, true, { format: 'rgba16f' }),
    /EXT_color_buffer_float/,
  );
  assert.throws(
    () =>
      new WebGLRenderTarget(fixture().gl, 8, 8, true, {
        format: 'bad' as 'rgba8',
      }),
    /format/,
  );
  const f = fixture('hdr'),
    pipeline = new WebGLBloomPipeline(f.gl, { format: 'rgba16f' });
  assert.equal(pipeline.target.format, 'rgba16f');
  const root = new Node3D(),
    camera = new PerspectiveCamera();
  const renderer = new WebGLMeshRenderer3D(f.gl, { lighting: true });
  pipeline.render(
    64,
    32,
    (target) => renderer.render(root, camera, 64, 32, { target }),
    { threshold: 2, exposure: 0.125 },
  );
  assert.ok(
    f.calls.some(
      (c) =>
        c.name === 'texImage2D' &&
        c.args[2] === f.gl.RGBA16F &&
        c.args[7] === f.gl.HALF_FLOAT,
    ),
  );
  const count = f.calls.filter((c) => c.name === 'texImage2D').length;
  pipeline.render(64, 32, () => {}, { strength: 0, toneMapping: 'none' });
  assert.equal(f.calls.filter((c) => c.name === 'texImage2D').length, count);
  assert.equal(pipeline.target.estimatedBytes, 64 * 32 * 12);
  assert.equal(pipeline.bloom.stats.estimatedBytes, 2 * 32 * 16 * 8);
  const ldr = new WebGLRenderTarget(f.gl, 64, 32);
  assert.throws(
    () => pipeline.bloom.render(ldr, { exposure: 1 }),
    /linear HDR/,
  );
  pipeline.bloom.render(pipeline.target, { antialias: true });
  const sky = new TextureImage(1, 1, new Uint8Array([128, 128, 128, 255]), {
    colorSpace: 'srgb',
  });
  renderer.render(root, camera, 64, 32, {
    target: pipeline.target,
    background: { image: sky },
  });
  assert.ok(
    f.calls.some(
      (call) =>
        call.name === 'uniform1i' &&
        (call.args[0] as { name?: string })?.name === 'linearOutput' &&
        call.args[1] === 1,
    ),
  );
  assert.throws(
    () => pipeline.bloom.render(pipeline.target, { glowSource: ldr }),
    /format/,
  );
  assert.throws(
    () => pipeline.bloom.render(pipeline.target, { exposure: 0 }),
    /exposure/,
  );
  assert.throws(
    () =>
      renderer.render(root, camera, 64, 32, {
        target: pipeline.target,
        exposure: 1,
      }),
    /final-pass/,
  );
  assert.throws(
    () =>
      renderer.render(root, camera, 64, 32, {
        target: pipeline.target,
        toneMapping: 'aces',
      }),
    /final-pass/,
  );
  const unlit = new WebGLMeshRenderer3D(f.gl);
  assert.throws(
    () => unlit.render(root, camera, 64, 32, { target: pipeline.target }),
    /requires lighting/,
  );
  pipeline.bloom.render(ldr);
  assert.ok(f.calls.filter((c) => c.name === 'texImage2D').length > count);
  unlit.dispose();
  renderer.dispose();
  ldr.dispose();
  pipeline.dispose();
  assert.equal(f.programs.size, 0);
});

void test('directional detail region retains off-camera casters, culls each volume and releases both maps', () => {
  const f = fixture();
  const renderer = new WebGLMeshRenderer3D(f.gl, {
    lighting: true,
    shadows: true,
  });
  const root = new Node3D();
  root.mesh = new Mesh3D(
    new MeshGeometry(
      vertices.map((v) => v.position),
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  root.transform = { ...root.transform, position: { x: 20000, y: 0, z: 0 } };
  const remote = new Node3D();
  remote.mesh = root.mesh;
  remote.transform = { ...remote.transform, position: { x: 100, y: 0, z: 0 } };
  root.add(remote);
  const camera = new PerspectiveCamera();
  camera.z = -5;
  camera.x = 20000;
  const direction = { x: 0, y: 0, z: 1 };
  const lights = [
    { kind: 'directional', direction, color: [1, 1, 1], intensity: 1 },
  ] as const;
  const detail = {
    matrix: directionalShadowMatrix(
      direction,
      { x: 20100, y: 0, z: 0 },
      4,
      20,
      128,
    ),
    resolution: 128,
  };
  const shadow = {
    lightIndex: 0,
    matrix: directionalShadowMatrix(
      direction,
      { x: 20000, y: 0, z: 0 },
      4,
      20,
      64,
    ),
    resolution: 64,
    detail,
  };
  renderer.render(root, camera, 640, 360, {
    lights,
    shadow,
    frustumCulling: true,
  });
  assert.equal(renderer.shadowStats!.drawCalls, 2);
  const matrices = f.calls.filter((c) => c.name === 'uniformMatrix4fv');
  const depthMatrix = matrices.find(
    (c) => (c.args[0] as { name: string }).name === 'transform',
  )!;
  const receiverMatrix = matrices.find(
    (c) => (c.args[0] as { name: string }).name === 'shadowMatrix',
  )!;
  assert.deepEqual(
    receiverMatrix.args[2],
    depthMatrix.args[2],
    'capture and receiver use the same combined Float32 transform at large world coordinates',
  );
  assert.ok(f.calls.some((c) => c.name === 'bindSampler' && c.args[0] === 12));

  const stats = renderer.shadowStats!;
  assert.ok('detail' in stats);
  assert.equal(stats.detail.drawCalls, 1);
  assert.equal(renderer.shadowStats!.depthBytes, (64 * 64 + 128 * 128) * 4);
  const allocations = f.calls.filter(
    (c) => c.name === 'createFramebuffer',
  ).length;
  renderer.render(root, camera, 640, 360, {
    lights,
    shadow,
    frustumCulling: true,
  });
  assert.equal(
    f.calls.filter((c) => c.name === 'createFramebuffer').length,
    allocations,
  );
  renderer.render(root, camera, 640, 360, {
    lights,
    shadow: { ...shadow, enabled: false },
  });
  assert.equal(renderer.shadowStats!.drawCalls, 0);
  assert.throws(
    () =>
      renderer.render(root, camera, 640, 360, {
        lights,
        shadow: { ...shadow, detail: { ...detail, resolution: 3 } },
      }),
    /resolution/,
  );
  renderer.dispose();
  assert.equal(
    f.calls.filter((c) => c.name === 'deleteFramebuffer').length,
    allocations,
  );
  assert.equal(f.programs.size, 0);
});

void test('multisample targets resolve into a single-sample texture and reject unsupported formats before allocation', async () => {
  const { WebGLRenderTarget } = await import('../src/webgl/RenderTarget.js');
  const f = fixture('hdr');
  const target = new WebGLRenderTarget(f.gl, 32, 16, true, {
    format: 'rgba16f',
    samples: 4,
  });
  assert.equal(target.estimatedBytes, 32 * 16 * (8 * 5 + 4 * 4));
  assert.equal(
    f.calls.filter((c) => c.name === 'renderbufferStorageMultisample').length,
    2,
  );
  target.bind(f.gl);
  target.resolve();
  assert.equal(f.calls.filter((c) => c.name === 'blitFramebuffer').length, 1);
  const before = f.calls.filter((c) => c.name === 'createFramebuffer').length;
  assert.throws(
    () => new WebGLRenderTarget(f.gl, 32, 16, true, { samples: 3 }),
    /unsupported/,
  );
  assert.throws(
    () =>
      new WebGLRenderTarget(f.gl, 32, 16, true, {
        samples: 4,
        depthTexture: true,
      }),
    /readable depth/,
  );
  assert.equal(
    f.calls.filter((c) => c.name === 'createFramebuffer').length,
    before,
  );
  target.resize(64, 32);
  target.dispose();
  target.dispose();
  assert.equal(f.calls.filter((c) => c.name === 'deleteFramebuffer').length, 4);
  assert.equal(
    f.calls.filter((c) => c.name === 'deleteRenderbuffer').length,
    4,
  );
});

void test('multisample allocation failures roll back all resources', async () => {
  const { WebGLRenderTarget } = await import('../src/webgl/RenderTarget.js');
  for (const failure of ['framebuffer', 'incomplete']) {
    const f = fixture(failure);
    assert.throws(
      () => new WebGLRenderTarget(f.gl, 32, 16, true, { samples: 4 }),
      /allocation|incomplete/,
    );
    assert.equal(
      f.calls.filter((c) => c.name === 'deleteRenderbuffer').length,
      2,
    );
    assert.equal(f.calls.filter((c) => c.name === 'deleteTexture').length, 1);
  }
  assert.throws(
    () => new WebGLRenderTarget(fixture().gl, 32, 16, true, { samples: 0 }),
    /sample count/,
  );
});
