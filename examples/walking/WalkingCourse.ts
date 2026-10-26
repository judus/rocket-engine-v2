import { Node3D, Mesh3D, MeshGeometry } from '../../src/3d/index.js';
import type { Vec3 } from '../../src/3d/index.js';
import { createBoxAssembly } from '../3d/BoxAssembly.js';
import type { BoxPart } from '../3d/BoxAssembly.js';
export const walkingSpawns: Readonly<
  Record<
    string,
    { readonly label: string; readonly feet: Vec3; readonly yaw: number }
  >
> = {
  entrance: { label: 'Entrance', feet: { x: 0, y: 0, z: -3 }, yaw: 0 },
  stairs: { label: 'Stairs', feet: { x: -4.5, y: 0, z: -2 }, yaw: 0 },
  upper: { label: 'Upper deck', feet: { x: -5, y: 3, z: 9 }, yaw: Math.PI / 2 },
  beneath: { label: 'Under the deck', feet: { x: -5, y: 0, z: 9 }, yaw: 0 },
  ramp: { label: 'Ramp', feet: { x: 5.5, y: 0, z: -2 }, yaw: 0 },
  door: { label: 'Doorway', feet: { x: 0, y: 0, z: 8 }, yaw: 0 },
};
/** Demo-only room dimensions. Artwork and explicitly selected collision meshes
 * share authored transforms; decorative trim is deliberately not collision. */
export function walkingCourse() {
  const solids: BoxPart[] = [],
    trim: BoxPart[] = [];
  const box = (
    id: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    collision = true,
  ) => {
    const part = {
      id,
      color,
      transform: {
        position: { x, y, z },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: w / 2, y: h / 2, z: d / 2 },
      },
    };
    (collision ? solids : trim).push(part);
  };
  box('main deck', 0, -0.15, 6, 24, 0.3, 24, '#596d7a');
  box('west wall', -12, 2, 6, 0.25, 4, 24, '#788c98');
  box('east wall', 12, 2, 6, 0.25, 4, 24, '#788c98');
  box('back wall', 0, 2, -6, 24, 4, 0.25, '#80939c');
  box('end wall', 0, 2, 18, 24, 4, 0.25, '#80939c');
  box('upper deck', -5, 2.875, 10.8, 6, 0.25, 10.4, '#598a92');
  for (let i = 0; i < 12; i++) {
    const height = (i + 1) * 0.25;
    box(
      `tread ${i + 1}`,
      -4.5,
      height / 2,
      -0.725 + i * 0.55,
      3,
      height,
      0.55,
      i % 2 ? '#75969d' : '#91adb1',
    );
    box(
      `tread light ${i + 1}`,
      -4.5,
      height + 0.004,
      -0.99 + i * 0.55,
      2.9,
      0.008,
      0.025,
      '#74f2dc',
      false,
    );
  }
  box('upper outer guard', -8, 3.5, 10.8, 0.12, 1, 10.4, '#547179');
  box('upper end guard', -5, 3.5, 16, 6, 1, 0.12, '#547179');
  box(
    'open edge warning',
    -2.04,
    3.006,
    10.8,
    0.09,
    0.012,
    10,
    '#ffc36e',
    false,
  );
  for (const z of [6.2, 15.5])
    box(`deck support ${z}`, -7.6, 1.35, z, 0.4, 2.7, 0.4, '#516976');
  box('door west', -1.45, 1.75, 11, 1.1, 3.5, 0.25, '#b0a089');
  box('door east', 2.05, 1.75, 11, 2.3, 3.5, 0.25, '#b0a089');
  box('door lintel', 0, 2.85, 11, 1.8, 1.3, 0.25, '#b0a089');
  box('door light', 0, 2.22, 10.86, 1.65, 0.05, 0.03, '#ffe0a0', false);
  box('ramp landing', 5.5, 1.875, 9.5, 3, 0.25, 3, '#899082');
  box('low ceiling', 7, 1.6, 14.5, 4, 0.25, 2, '#b7936b');
  box('low ceiling support', 8.8, 0.75, 14.5, 0.25, 1.5, 2, '#887a68');
  box('corner wall A', 9.5, 1.5, 5, 0.12, 3, 3, '#859cb2');
  box('corner wall B', 10.6, 1.5, 6.5, 2.3, 3, 0.12, '#859cb2');
  for (let x = -10; x <= 10; x += 2)
    box(`floor line x${x}`, x, 0.002, 6, 0.016, 0.004, 23.8, '#79909a', false);
  for (let z = -4; z <= 16; z += 2)
    box(`floor line z${z}`, 0, 0.002, z, 23.8, 0.004, 0.016, '#79909a', false);
  for (const x of [-11.8, 11.8])
    box(`wall light ${x}`, x, 0.12, 6, 0.02, 0.05, 23.6, '#82dccd', false);
  const root = new Node3D('walking course'),
    collision = createBoxAssembly(solids);
  root.add(createBoxAssembly(solids)).add(createBoxAssembly(trim));
  const ramp = new Node3D('walkable ramp');
  ramp.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: 4, y: 0, z: 0 },
        { x: 7, y: 0, z: 0 },
        { x: 7, y: 2, z: 8 },
        { x: 4, y: 2, z: 8 },
        { x: 4, y: 0, z: 8 },
        { x: 7, y: 0, z: 8 },
      ],
      [
        { id: 'top', indices: [0, 3, 2, 1], material: 0 },
        { id: 'left', indices: [0, 4, 3], material: 0 },
        { id: 'right', indices: [1, 2, 5], material: 0 },
        { id: 'back', indices: [4, 5, 2, 3], material: 0 },
      ],
    ),
    [{ color: '#95aa8a' }],
  );
  root.add(ramp);
  const rampCollider = new Node3D('ramp collider');
  rampCollider.mesh = ramp.mesh;
  collision.add(rampCollider);
  return { root, collision };
}
