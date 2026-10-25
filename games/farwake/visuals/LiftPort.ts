import {
  Mesh3D,
  MeshGeometry,
  Node3D,
  TextureImage,
} from '../../../src/3d/index.js';
import type { Vec3 } from '../../../src/3d/index.js';
import { numberIn } from '../ship/ShipProfiles.js';
import { stationBoxGeometry } from './StationPrimitives.js';

export const liftPortSite = Object.freeze({
  x: 3200,
  z: -4500,
  width: 140,
  length: 180,
  depth: 160,
});
export const liftAperture: readonly (readonly [number, number])[] = [
  [-70, 90],
  [70, 90],
  [70, -90],
  [-70, -90],
];
function padTexture(): TextureImage {
  const size = 512,
    data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
      let c = [44, 53, 58];
      if (x % 64 < 2 || y % 64 < 2) c = [28, 36, 41];
      if (edge < 24)
        c = Math.floor((x + y) / 24) % 2 === 0 ? [208, 162, 65] : [28, 31, 32];
      if (edge > 40 && edge < 44) c = [179, 192, 191];
      // Large centre H and a dashed approach axis, authored into one small image.
      if (
        (((x > 175 && x < 192) || (x > 320 && x < 337)) &&
          y > 170 &&
          y < 342) ||
        (y > 248 && y < 264 && x > 175 && x < 337)
      )
        c = [215, 220, 210];
      if (x > 252 && x < 260 && (y < 130 || y > 382) && y % 44 < 24)
        c = [208, 162, 65];
      const i = (y * size + x) * 4;
      data[i] = c[0]!;
      data[i + 1] = c[1]!;
      data[i + 2] = c[2]!;
      data[i + 3] = 255;
    }
  return new TextureImage(size, size, data);
}
/** A second port: exterior terrace, pad, short lift shaft and sliding hatch.
 * Visual trial only. It does not authorize landing, capture a ship or simulate collision. */
export function liftPort(surfaceY: number) {
  const root = new Node3D('Port 02 · exterior pad and ship lift');
  root.transform = {
    ...root.transform,
    position: { x: liftPortSite.x, y: surfaceY, z: liftPortSite.z },
  };
  const steel = new Mesh3D(stationBoxGeometry, [
    { color: '#475158', metallicFactor: 0.25, roughnessFactor: 0.8 },
  ]);
  const dark = new Mesh3D(stationBoxGeometry, [
    { color: '#101b23', unlit: true },
  ]);
  const amber = new Mesh3D(stationBoxGeometry, [
    { color: '#d9ac56', unlit: true },
  ]);
  const blue = new Mesh3D(stationBoxGeometry, [
    { color: '#75afb6', unlit: true },
  ]);
  const concrete = new Mesh3D(stationBoxGeometry, [
    { color: '#51514b', roughnessFactor: 1, metallicFactor: 0 },
  ]);
  const box = (
    parent: Node3D,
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
      ...n.transform,
      position: { x, y, z },
      scale: { x: w / 2, y: h / 2, z: d / 2 },
    };
    parent.add(n);
    return n;
  };
  // The four slabs border a real hole in the asteroid, never a solid deck underneath it.
  box(root, 'Terrace west', concrete, -125, 0, 0, 110, 12, 360);
  box(root, 'Terrace east', concrete, 125, 0, 0, 110, 12, 360);
  box(root, 'Terrace north', concrete, 0, 0, -135, 140, 12, 90);
  box(root, 'Terrace south', concrete, 0, 0, 135, 140, 12, 90);
  for (const x of [-73, 73])
    box(root, 'Lift shaft side', dark, x, -80, 0, 6, 160, 180);
  for (const z of [-93, 93])
    box(root, 'Lift shaft end', dark, 0, -80, z, 152, 160, 6);
  box(root, 'Lift shaft floor', dark, 0, -165, 0, 152, 10, 192);
  const platform = new Node3D('Moving ship lift');
  root.add(platform);
  box(platform, 'Lift platform structure', steel, 0, 6, 0, 136, 8, 176);
  const marking = new Node3D('Marked landing pad');
  marking.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: -68, y: 10.2, z: -88 },
        { x: -68, y: 10.2, z: 88 },
        { x: 68, y: 10.2, z: 88 },
        { x: 68, y: 10.2, z: -88 },
      ],
      [{ id: 'pad', indices: [0, 1, 2, 3], material: 0 }],
      [],
      {
        texCoords: [
          [0, 0],
          [0, 1],
          [1, 1],
          [1, 0],
        ],
      },
    ),
    [
      {
        color: '#ffffff',
        baseColorTexture: { image: padTexture(), filter: 'trilinear' },
        roughnessFactor: 1,
        metallicFactor: 0,
      },
    ],
  );
  platform.add(marking);
  const reference = box(
    platform,
    '18 metre ship scale reference',
    new Mesh3D(stationBoxGeometry, [{ color: '#d0c9b6', unlit: true }]),
    0,
    13,
    0,
    18,
    5,
    26,
  );
  for (const x of [-65, 65])
    for (const z of [-80, -40, 0, 40, 80])
      box(platform, 'Pad perimeter light', blue, x, 11, z, 2, 1.5, 4);
  const doors = [
    box(root, 'West armoured hatch', steel, -110, 12, 0, 70, 6, 180),
    box(root, 'East armoured hatch', steel, 110, 12, 0, 70, 6, 180),
  ];
  for (const x of [-165, 165]) {
    box(root, 'Blast wall', concrete, x, 22, 30, 10, 44, 230);
    box(root, 'Service crane tower', steel, x, 45, -135, 14, 90, 14);
    box(
      root,
      'Crane cross arm',
      amber,
      x > 0 ? 115 : -115,
      90,
      -135,
      110,
      8,
      12,
    );
    box(root, 'Crane hook', steel, x > 0 ? 70 : -70, 68, -135, 3, 40, 3);
  }
  box(root, 'Station service block', steel, 115, 26, 135, 80, 52, 65);
  box(root, 'Control room glazing', blue, 115, 38, 100, 60, 12, 1);
  for (const z of [-70, 0, 70])
    box(root, 'Service window', amber, 73, 25, z, 2, 9, 18);
  // Fixed shaft markers make vertical travel readable from the cockpit.
  for (const y of [-25, -65, -105, -145]) {
    for (const x of [-69, 69])
      box(root, 'Shaft guide light', blue, x, y, 0, 1, 2, 170);
    box(root, 'Shaft guide light', amber, 0, y, 89, 134, 2, 1);
  }
  let progress = 0,
    lowered = false,
    assigned = false;
  const smooth = (v: number) => v * v * (3 - 2 * v);
  const setProgress = (value: number) => {
    numberIn('Lift progress', value, 0, 1);
    progress = value;
    platform.transform = {
      ...platform.transform,
      position: { x: 0, y: -liftPortSite.depth * smooth(progress), z: 0 },
    };
    // Close the surface hatch only once the carried ship is below it.
    const close = smooth(Math.max(0, Math.min(1, (progress - 0.6) / 0.35)));
    doors.forEach((door, i) => {
      door.transform = {
        ...door.transform,
        position: { x: (i === 0 ? -1 : 1) * (110 - 75 * close), y: 12, z: 0 },
      };
    });
  };
  return {
    root,
    setProgress,
    setAssigned(active: boolean) {
      if (active === assigned) return;
      assigned = active;
      platform.traverse((node) => {
        if (node.name === 'Pad perimeter light')
          node.mesh = active ? amber : blue;
      });
    },
    platform,
    reference,
    port: Object.freeze({
      x: liftPortSite.x,
      y: surfaceY + 10,
      z: liftPortSite.z,
    }) as Readonly<Vec3>,
    get lowered() {
      return lowered;
    },
    get progress() {
      return progress;
    },
    setLowered(value: boolean) {
      if (typeof value !== 'boolean')
        throw new Error('Lift destination must be boolean');
      lowered = value;
    },
    update(dt: number) {
      numberIn('Lift delta', dt, 0);
      progress = Math.max(
        0,
        Math.min(1, progress + ((lowered ? 1 : -1) * dt) / 8),
      );
      setProgress(progress);
    },
  };
}
