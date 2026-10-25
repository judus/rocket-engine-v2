import {
  Mesh3D,
  MeshGeometry,
  Node3D,
  TextureImage,
} from '../../../src/3d/index.js';

export const dockingTrial = Object.freeze({
  scale: 8,
  entranceWidthM: 388,
  entranceHeightM: 96,
  chamberRadiusM: 900,
  chamberLengthM: 3000,
  passageLengthM: 220,
});
/** Bart's rear opening, centred and uniformly scaled. Clockwise XY polygon. */
export const dockingAperture: readonly (readonly [number, number])[] =
  Object.freeze([
    [-186, 48],
    [186, 48],
    [194, 40],
    [194, -40],
    [186, -48],
    [-186, -48],
    [-194, -40],
    [-194, 40],
  ]);
function industrialTexture(end = false): TextureImage {
  const size = 512,
    pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const cellX = x % 128,
        cellY = y % 128,
        grain = ((x * 17 + y * 31) % 19) - 9;
      let c = [30 + grain, 40 + grain, 48 + grain];
      if (cellX < 3 || cellY < 3) c = [9, 13, 17];
      if (cellX > 12 && cellX < 116 && cellY > 24 && cellY < 29)
        c = [155, 128, 79];
      if (cellX > 18 && cellX < 110 && cellY > 44 && cellY < 100)
        c = [15 + grain / 2, 22 + grain / 2, 28 + grain / 2];
      if (cellX > 24 && cellX < 105 && cellY > 48 && cellY < 52)
        c = [58, 80, 91];
      if (cellX > 102 && cellX < 110 && cellY > 86 && cellY < 94)
        c = [90, 132, 135];
      if (end) {
        const xx = (x - size / 2) / (size / 2),
          yy = (y - size / 2) / (size / 2),
          r = Math.hypot(xx, yy),
          a = Math.atan2(yy, xx);
        if (Math.abs(Math.sin(a * 10)) < 0.04 && r > 0.28) c = [74, 80, 81];
        if (Math.abs(r - 0.86) < 0.008) c = [185, 147, 88];
        if (r < 0.22) c = [8, 14, 20];
        if (Math.abs(r - 0.24) < 0.01) c = [87, 142, 151];
      }
      const i = (y * size + x) * 4;
      pixels[i] = c[0]!;
      pixels[i + 1] = c[1]!;
      pixels[i + 2] = c[2]!;
      pixels[i + 3] = 255;
    }
  return new TextureImage(size, size, pixels);
}
function tube(
  radius: number,
  length: number,
  start: number,
  segments = 48,
): MeshGeometry {
  const vertices = Array.from({ length: 2 * (segments + 1) }, (_, i) => {
    const ring = Math.floor(i / (segments + 1)),
      a = ((i % (segments + 1)) / segments) * Math.PI * 2;
    return {
      x: Math.cos(a) * radius,
      y: Math.sin(a) * radius,
      z: start + ring * length,
    };
  });
  return new MeshGeometry(
    vertices,
    Array.from({ length: segments }, (_, i) => ({
      id: String(i),
      indices: [i, i + segments + 1, i + segments + 2, i + 1],
      material: 0,
    })),
    [],
    {
      texCoords: vertices.map(
        (_, i) =>
          [
            ((i % (segments + 1)) / segments) * 8,
            (Math.floor(i / (segments + 1)) * length) / 600,
          ] as const,
      ),
    },
  );
}
const boxGeometry = new MeshGeometry(
  [
    { x: -1, y: -1, z: -1 },
    { x: 1, y: -1, z: -1 },
    { x: 1, y: 1, z: -1 },
    { x: -1, y: 1, z: -1 },
    { x: -1, y: -1, z: 1 },
    { x: 1, y: -1, z: 1 },
    { x: 1, y: 1, z: 1 },
    { x: -1, y: 1, z: 1 },
  ],
  [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 4, 7, 3],
    [1, 2, 6, 5],
    [0, 1, 5, 4],
    [3, 7, 6, 2],
  ].map((indices, i) => ({ id: String(i), indices, material: 0 })),
);

/** Asset-specific mounting plus cheap baked-lit chamber scenery. No navigation,
 * playable interior, artificial gravity, collision or docking simulation. */
export function dockingBay(
  facade: Node3D,
  surfaceZ: number,
  chamberStart: number,
) {
  const root = new Node3D('Dock and cylindrical chamber');
  const frontZ = surfaceZ - 40,
    rearZ = frontZ + 3 * dockingTrial.scale;
  const placement = new Node3D('Bart docking entrance · 8x');
  placement.transform = {
    position: { x: 0, y: 0.6 * dockingTrial.scale, z: frontZ },
    rotation: { x: 0, y: Math.PI, z: 0 },
    scale: { x: 8, y: 8, z: 8 },
  };
  placement.add(facade);
  root.add(placement);
  const wallTexture = industrialTexture(),
    endTexture = industrialTexture(true);
  const wallMaterial = {
    color: '#ffffff',
    unlit: true,
    baseColorTexture: {
      image: wallTexture,
      filter: 'trilinear' as const,
      wrapS: 'repeat' as const,
      wrapT: 'repeat' as const,
    },
  };
  const passagePoints = dockingAperture.flatMap(([x, y]) => [
    { x, y, z: rearZ },
    { x, y, z: chamberStart },
  ]);
  const passage = new Node3D('Eight-sided entrance passage');
  passage.mesh = new Mesh3D(
    new MeshGeometry(
      passagePoints,
      Array.from({ length: 8 }, (_, i) => ({
        id: String(i),
        indices: [i * 2, ((i + 1) % 8) * 2, ((i + 1) % 8) * 2 + 1, i * 2 + 1],
        material: 0,
      })),
      [],
      {
        texCoords: passagePoints.map(
          (_, i) => [Math.floor(i / 2) / 2, (i % 2) * 2] as const,
        ),
      },
    ),
    [wallMaterial],
  );
  root.add(passage);
  const wall = new Node3D('Cylindrical chamber wall');
  wall.mesh = new Mesh3D(
    tube(
      dockingTrial.chamberRadiusM,
      dockingTrial.chamberLengthM,
      chamberStart,
    ),
    [wallMaterial],
  );
  root.add(wall);
  const cap = new Node3D('Chamber far wall');
  const capPoints = [
    { x: 0, y: 0, z: chamberStart + dockingTrial.chamberLengthM },
    ...Array.from({ length: 48 }, (_, i) => ({
      x: Math.cos((i / 48) * Math.PI * 2) * 900,
      y: Math.sin((i / 48) * Math.PI * 2) * 900,
      z: chamberStart + dockingTrial.chamberLengthM,
    })),
  ];
  cap.mesh = new Mesh3D(
    new MeshGeometry(
      capPoints,
      Array.from({ length: 48 }, (_, i) => ({
        id: String(i),
        indices: [0, ((i + 1) % 48) + 1, i + 1],
        material: 0,
      })),
      [],
      {
        texCoords: capPoints.map(
          (p) => [p.x / 1800 + 0.5, 0.5 - p.y / 1800] as const,
        ),
      },
    ),
    [
      {
        color: '#ffffff',
        unlit: true,
        baseColorTexture: { image: endTexture, filter: 'trilinear' },
      },
    ],
  );
  root.add(cap);
  const bands = new Mesh3D(tube(897, 4, 0), [
    { color: '#7d9ca4', unlit: true },
  ]);
  for (let i = 0; i < 7; i++) {
    const band = new Node3D('Chamber light band');
    band.mesh = bands;
    band.transform = {
      ...band.transform,
      position: { x: 0, y: 0, z: chamberStart + 120 + i * 440 },
    };
    root.add(band);
  }
  const deck = new Mesh3D(boxGeometry, [{ color: '#263541', unlit: true }]),
    lamps = new Mesh3D(boxGeometry, [{ color: '#d3b176', unlit: true }]);
  const box = (
    name: string,
    mesh: Mesh3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => {
    const n = new Node3D(name);
    n.mesh = mesh;
    n.transform = {
      position: { x, y, z },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: w / 2, y: h / 2, z: d / 2 },
    };
    root.add(n);
    return n;
  };
  for (let i = 0; i < 3; i++)
    for (const x of [-350, 350]) {
      const z = chamberStart + 700 + i * 850;
      box('Distant landing deck', deck, x, -700, z, 390, 16, 320);
      for (const edge of [-180, 180])
        box('Deck edge light', lamps, x + edge, -690, z, 4, 3, 280);
    }
  const reference = box(
    '18 metre ship scale reference',
    new Mesh3D(boxGeometry, [{ color: '#dad7c8', unlit: true }]),
    0,
    -95,
    frontZ - 70,
    18,
    5,
    26,
  );
  return {
    root,
    reference,
    port: Object.freeze({ x: 0, y: 0, z: frontZ }),
    frontZ,
    rearZ,
    chamberStart,
  };
}
