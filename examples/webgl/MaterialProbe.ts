import {
  Mesh3D,
  MeshGeometry,
  Node3D,
  PerspectiveCamera,
  TextureImage,
} from '../../src/3d/index.js';
import type { Light3D } from '../../src/3d/index.js';
import type { WebGLMeshRenderer3D } from '../../src/webgl/index.js';

/** Normal-incidence closed-form checks, deliberately separate from the general shader. */
export function materialProbe(
  renderer: WebGLMeshRenderer3D,
  width: number,
  height: number,
): string {
  const geometry = new MeshGeometry(
    [
      { x: -2, y: -1, z: 3 },
      { x: 2, y: -1, z: 3 },
      { x: 2, y: 1, z: 3 },
      { x: -2, y: 1, z: 3 },
    ],
    [{ id: 'front', indices: [0, 3, 2, 1], material: 0 }],
  );
  const root = new Node3D('material probe'),
    camera = new PerspectiveCamera();
  const encode = (linear: number) =>
    Math.round(
      255 *
        (linear <= 0.0031308
          ? 12.92 * linear
          : 1.055 * linear ** (1 / 2.4) - 0.055),
    );
  const samples: string[] = [];
  let pass = true;
  const sample = (
    label: string,
    metallic: number,
    roughness: number,
    expected: number,
    lights: readonly Light3D[],
    enabled = true,
    response = true,
  ) => {
    root.mesh = new Mesh3D(geometry, [
      {
        color: '#ffffff',
        metallicFactor: metallic,
        roughnessFactor: roughness,
      },
    ]);
    renderer.render(root, camera, width, height, {
      lights,
      lightingEnabled: enabled,
      materialResponseEnabled: response,
    });
    const actual = renderer.readPixel(
      Math.floor(width / 2),
      Math.floor(height / 2),
    )[0]!;
    pass &&= Math.abs(actual - expected) <= 2;
    samples.push(`${label} ${actual}/${expected}`);
    return actual;
  };
  const direct = (intensity: number): readonly Light3D[] => [
    {
      kind: 'directional',
      direction: { x: 0, y: 0, z: -1 },
      color: [1, 1, 1],
      intensity,
    },
  ];
  sample('dielectric r1', 0, 1, encode(0.97 / Math.PI), direct(1));
  sample('metal r1', 1, 1, encode(1 / (4 * Math.PI)), direct(1));
  sample(
    'metal r0.5',
    1,
    0.5,
    encode(0.1 / (4 * Math.PI * 0.5 ** 4)),
    direct(0.1),
  );
  sample('Lambert comparison', 1, 0.5, encode(0.25), direct(0.25), true, false);
  sample('metal diffuse ambient', 1, 0.5, 0, [
    { kind: 'ambient', color: [1, 1, 1], intensity: 1 },
  ]);
  sample('unlit', 1, 0.5, 255, [], false);
  sample('back light', 0, 0.5, 0, [
    {
      kind: 'directional',
      direction: { x: 0, y: 0, z: 1 },
      color: [1, 1, 1],
      intensity: 1,
    },
  ]);
  const facing = sample(
    'facing',
    1,
    0.5,
    encode(0.1 / (4 * Math.PI * 0.5 ** 4)),
    direct(0.1),
  );
  camera.x = 3;
  camera.yaw = -Math.PI / 4;
  renderer.render(root, camera, width, height, { lights: direct(0.1) });
  const moved = renderer.readPixel(
    Math.floor(width / 2),
    Math.floor(height / 2),
  )[0]!;
  pass &&= moved < facing / 2;
  samples.push(`view moved ${moved} < ${facing / 2}`);
  // A tiny camera-adjacent point light must not poison an otherwise ambient-lit
  // distant surface. This catches float32 cosine overshoot / undefined Fresnel
  // pow(), including pixels that only fail after moving the camera.
  const extent = 7000 * Math.max(1, width / height);
  root.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: -extent, y: -extent, z: 3500 },
        { x: extent, y: -extent, z: 3500 },
        { x: extent, y: extent, z: 3500 },
        { x: -extent, y: extent, z: 3500 },
      ],
      [{ id: 'distant', indices: [0, 3, 2, 1], material: 0 }],
    ),
    [{ color: '#ffffff', metallicFactor: 0, roughnessFactor: 1 }],
  );
  camera.yaw = 0;
  camera.near = 0.05;
  camera.far = 100000;
  let dark = 0,
    checked = 0;
  for (const x of [0, 10, 300]) {
    camera.x = x;
    renderer.render(root, camera, width, height, {
      lights: [
        { kind: 'ambient', color: [1, 1, 1], intensity: 0.1 },
        {
          kind: 'point',
          position: { x, y: 0.35, z: -0.4 },
          color: [1, 0.9, 0.76],
          intensity: 0.7,
          minimumDistance: 1.5,
        },
      ],
    });
    for (let row = 0; row < 12; row++)
      for (let column = 0; column < 16; column++) {
        const pixel = renderer.readPixel(
          Math.floor((width * (column + 1)) / 17),
          Math.floor((height * (row + 1)) / 13),
        );
        if (Math.min(pixel[0]!, pixel[1]!, pixel[2]!) < encode(0.1) - 2) dark++;
        checked++;
      }
  }
  pass &&= dark === 0;
  samples.push(
    `distant camera-light dark pixels ${dark}/${checked} (expected 0)`,
  );
  // Exact colour probes verify near/mid/far detail fade without relying on light
  // intensity or an image comparison. Geometry and image bindings stay unchanged.
  const detailColor = new TextureImage(
    1,
    1,
    new Uint8Array([255, 255, 255, 255]),
  );
  const detailNormal = new TextureImage(
    1,
    1,
    new Uint8Array([128, 128, 255, 255]),
    { colorSpace: 'linear' },
  );
  root.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: -10000, y: -10000, z: 3 },
        { x: 10000, y: -10000, z: 3 },
        { x: 10000, y: 10000, z: 3 },
        { x: -10000, y: 10000, z: 3 },
      ],
      [{ id: 'detail', indices: [0, 3, 2, 1], material: 0 }],
      [],
      {
        texCoords: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      },
    ),
    [
      {
        color: '#808080',
        detailSurface: {
          colorTexture: { image: detailColor },
          normalTexture: { image: detailNormal },
          uvScale: 4,
          near: 50,
          far: 150,
          colorStrength: 1,
          normalStrength: 0,
          colorMidpoint: 0.5,
        },
      },
    ],
  );
  camera.x = 0;
  const linearGrey = ((128 / 255 + 0.055) / 1.055) ** 2.4;
  for (const [label, z, factor] of [
    ['near', 0, 1.5],
    ['mid', -97, 1.25],
    ['far', -200, 1],
  ] as const) {
    camera.z = z;
    renderer.render(root, camera, width, height, {
      lights: [],
      lightingEnabled: false,
    });
    const actual = renderer.readPixel(
      Math.floor(width / 2),
      Math.floor(height / 2),
    )[0]!;
    const expected = encode(linearGrey * factor);
    pass &&= Math.abs(actual - expected) <= 2;
    samples.push(`detail ${label} ${actual}/${expected}`);
  }
  return `${pass ? 'PASS' : 'FAIL'} · ${samples.join(' · ')} (actual/expected red, tolerance 2).`;
}
