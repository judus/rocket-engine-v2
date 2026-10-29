import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Node3D,
  PerspectiveCamera,
  matrixPoint,
  pickMesh3D,
  multiplyMatrices,
  transformMatrix,
} from '../src/3d/index.js';
import {
  WindshieldSurface,
  cockpitPaneNames,
} from '../games/farwake/presentation/WindshieldSurface.js';
import {
  WindshieldHud,
  hudGlyphGeometry,
} from '../games/farwake/presentation/WindshieldHud.js';
import { surfaceVariantSwitcher } from '../games/farwake/presentation/SurfaceVariants.js';
import { cockpitModel } from './helpers/cockpitModel.js';

const rasterize = () => hudGlyphGeometry(1, 1, new Uint8ClampedArray(4));
const eye = { x: 0, y: 3.01, z: 1.35 };

void test('Authored five-pane glass keeps full hierarchy and separate runtime materials across modes and quality switches', async () => {
  const { modelRoot, assembly } = await cockpitModel();
  const originals = new Map<
    string,
    {
      world: import('../src/3d/index.js').Matrix4;
      geometry: import('../src/3d/index.js').MeshGeometry;
    }
  >();
  modelRoot.traverse((n) => {
    if (cockpitPaneNames.includes(n.name as (typeof cockpitPaneNames)[number]))
      originals.set(n.name, {
        world: n.worldMatrix(),
        geometry: n.mesh!.geometry,
      });
  });
  const hud = new WindshieldHud(rasterize);
  const glass = new WindshieldSurface(modelRoot, hud, eye);
  assert.deepEqual(
    glass.panes.map((p) => p.name),
    cockpitPaneNames.map((name) => `${name}__UIProjection`),
  );
  assert.equal(glass.screens.length, cockpitPaneNames.length);
  for (const [index, screen] of glass.screens.entries()) {
    assert.equal(screen.parent, glass.panes[index]);
    {
      const physical = originals.get(cockpitPaneNames[index]!)!;
      const shade = screen.mesh!.geometry;
      assert.equal(shade.vertices.length, physical.geometry.vertices.length);
      if (index === 0)
        assert.equal(shade.faces.length, physical.geometry.faces.length);
      else {
        assert.ok(shade.faces.length > physical.geometry.faces.length * 0.4);
        assert.ok(shade.faces.length < physical.geometry.faces.length * 0.6);
      }
      shade.vertices.forEach((vertex, i) => {
        const actual = matrixPoint(screen.worldMatrix(), vertex);
        const source = matrixPoint(
          physical.world,
          physical.geometry.vertices[i]!,
        );
        assert.ok(
          Math.abs(
            Math.hypot(
              actual.x - source.x,
              actual.y - source.y,
              actual.z - source.z,
            ) - 0.001,
          ) < 1e-8,
        );
        assert.ok(
          Math.hypot(actual.x - eye.x, actual.y - eye.y, actual.z - eye.z) <
            Math.hypot(source.x - eye.x, source.y - eye.y, source.z - eye.z),
        );
      });
    }
    assert.equal(screen.mesh!.materials[0]!.screenDoor?.fill, 0.8);
    assert.equal(screen.opacity, 0);
  }
  assert.equal(hud.root.parent, glass.pane);
  assert.equal(hud.root.transform.rotation.x, 0);
  assert.equal(hud.reticle.visible, true);
  for (const [name, original] of originals) {
    let physical: Node3D | undefined;
    modelRoot.traverse((node) => {
      if (node.name === name) physical = node;
    });
    assert.deepEqual(physical!.worldMatrix(), original.world);
    assert.equal(physical!.mesh!.geometry, original.geometry);
    assert.equal(physical!.mesh!.materials[0]!.opacity, 0.02);
    assert.equal(physical!.mesh!.materials[0]!.color, '#ffffff');
  }
  assert.equal(new Set(glass.panes.map((p) => p.mesh!.materials[0])).size, 5);
  const select = surfaceVariantSwitcher(assembly);
  glass.setMode('display');
  assert.equal(glass.transition, 0);
  glass.update(0.55);
  for (const screen of glass.screens) assert.equal(screen.opacity, 1);
  const meshes = glass.panes.map((p) => p.mesh);
  assert.equal(hud.reticle.visible, false);
  for (const pane of glass.panes)
    assert.equal(pane.mesh!.materials[0]!.opacity, 0);
  for (const variant of ['scalar-pbr', 'no-normal', 'full'] as const) {
    select(variant);
    assert.deepEqual(
      glass.panes.map((p) => p.mesh),
      meshes,
    );
  }
  glass.setMode('display');
  assert.deepEqual(
    glass.panes.map((p) => p.mesh),
    meshes,
  );
  assert.throws(() => glass.setMode('invalid' as 'clear'), /mode/);
  glass.setMode('clear');
  glass.update(0.55);
  for (const screen of glass.screens) assert.equal(screen.opacity, 0);
  assert.equal(hud.reticle.visible, true);
  assert.throws(
    () => new WindshieldSurface(new Node3D(), hud, eye),
    /WindshieldSurface/,
  );
});

void test('Real GLB HUD sightline remains centered at 16:9 and 4:3, under full ship attitude', async () => {
  const { modelRoot, assembly } = await cockpitModel();
  const hud = new WindshieldHud(rasterize);
  new WindshieldSurface(modelRoot, hud, eye);
  const rig = new Node3D();
  rig.add(assembly);
  for (const [yaw, pitch, roll] of [
    [0, 0, 0],
    [0.4, 0.2, -0.3],
  ]) {
    const cy = Math.cos(yaw!),
      sy = Math.sin(yaw!),
      cp = Math.cos(pitch!),
      sp = Math.sin(pitch!),
      cr = Math.cos(roll!),
      sr = Math.sin(roll!);
    const right = { x: cy, y: 0, z: -sy },
      up = { x: -sy * sp, y: cp, z: -cy * sp },
      forward = { x: sy * cp, y: sp, z: cy * cp };
    const r = {
      x: right.x * cr - up.x * sr,
      y: -up.y * sr,
      z: right.z * cr - up.z * sr,
    };
    const u = {
      x: right.x * sr + up.x * cr,
      y: up.y * cr,
      z: right.z * sr + up.z * cr,
    };
    rig.matrix = [
      r.x,
      r.y,
      r.z,
      0,
      u.x,
      u.y,
      u.z,
      0,
      forward.x,
      forward.y,
      forward.z,
      0,
      100,
      -20,
      300,
      1,
    ];
    const worldEye = matrixPoint(rig.worldMatrix(), eye);
    const camera = new PerspectiveCamera();
    Object.assign(camera, worldEye, { yaw, pitch, roll, far: 100 });
    const center = matrixPoint(hud.reticle.worldMatrix(), { x: 0, y: 0, z: 0 });
    for (const [width, height] of [
      [1600, 900],
      [1200, 900],
    ]) {
      const p = camera.segment(center, center, width!, height!)![0];
      assert.ok(Math.abs(p.x - width! / 2) < 1e-8);
      assert.ok(Math.abs(p.y - height! / 2) < 1e-8);
    }
  }
});

void test('Authored UI patches support UV picking after head turn and keep front borders inside the canopy opening', async () => {
  const { modelRoot, assembly } = await cockpitModel();
  const hud = new WindshieldHud(rasterize);
  const glass = new WindshieldSurface(modelRoot, hud, eye);
  for (const [index, pane] of glass.panes.entries()) {
    const camera = new PerspectiveCamera();
    Object.assign(camera, eye, { far: 100, near: 0.05 });
    const geometry = pane.mesh!.geometry;
    const positions = geometry.faces[0]!.indices.map(
      (i) => geometry.vertices[i]!,
    );
    const local = {
      x: positions.reduce((s, p) => s + p.x, 0) / positions.length,
      y: positions.reduce((s, p) => s + p.y, 0) / positions.length,
      z: 0,
    };
    const target = matrixPoint(pane.worldMatrix(), local);
    camera.yaw = Math.atan2(target.x - eye.x, target.z - eye.z);
    camera.pitch = Math.atan2(
      target.y - eye.y,
      Math.hypot(target.x - eye.x, target.z - eye.z),
    );
    camera.roll = 0.17;
    const hit = pickMesh3D(
      assembly,
      camera,
      1200,
      900,
      600,
      450,
      (n) => n === pane,
    );
    assert.equal(hit?.node, pane, `pane ${index} geometric hit`);
    assert.ok(hit!.uv!.every((v) => v >= 0 && v <= 1));
  }
  const camera = new PerspectiveCamera();
  Object.assign(camera, eye, { far: 100 });
  let buried = 0,
    open = 0;
  for (const p of glass.pane.mesh!.geometry.vertices) {
    const world = matrixPoint(glass.pane.worldMatrix(), p);
    const screen = camera.segment(world, world, 1600, 900)?.[0];
    if (!screen) continue;
    const hit = pickMesh3D(
      assembly,
      camera,
      1600,
      900,
      screen.x,
      screen.y,
      (n) =>
        n !== glass.screen &&
        !glass.screens.includes(n) &&
        n !== hud.root &&
        !n.name.startsWith('HUD') &&
        !n.name.includes('ring') &&
        !n.name.includes('cross') &&
        n !== hud.reticle,
    );
    if (hit && hit.node !== glass.pane) buried++;
    if (hit?.node === glass.pane) open++;
  }
  assert.equal(
    buried,
    0,
    'inscribed UI patch must not bury its border behind the frame',
  );
  assert.ok(open > 0, 'front glass remains selectable in the opening');
});

void test('Mesh fade reverses continuously and keeps glyph holes registered to the authored front pane', async () => {
  const { modelRoot } = await cockpitModel();
  const hud = new WindshieldHud(() =>
    hudGlyphGeometry(1, 1, new Uint8ClampedArray([255, 255, 255, 255])),
  );
  const glass = new WindshieldSurface(modelRoot, hud, eye);
  const mesh = glass.screen.mesh;
  glass.setMode('display');
  glass.update(0.2);
  const halfway = glass.screen.opacity;
  assert.ok(halfway > 0 && halfway < 1);
  glass.setMode('clear');
  assert.equal(glass.screen.opacity, halfway, 'request does not jump coverage');
  glass.update(0.1);
  assert.ok(glass.screen.opacity < halfway);
  glass.setMode('display');
  glass.update(1);
  hud.setOpacity(0.5);
  // Populate geometry using an existing committed reading.
  const { StandaloneShip: Ship } =
    await import('../examples/ship/StandaloneShip.js');
  const { starterSetup } = await import('./helpers/shipSetup.js');
  const { cockpitReadings } =
    await import('../games/farwake/presentation/CockpitReadings.js');
  const ship = new Ship(starterSetup.profile, starterSetup.initialState);
  try {
    hud.update(cockpitReadings(ship.telemetry, ship.computer.telemetry));
    const text = hud.root.children.find((n) => n.name === 'HUD speed')!;
    assert.deepEqual(
      text.mesh!.materials[0]!.screenDoor,
      glass.screen.mesh!.materials[0]!.screenDoor,
    );
    const points = glass.pane.mesh!.geometry.vertices;
    const minX = Math.min(...points.map((v) => v.x)),
      maxX = Math.max(...points.map((v) => v.x));
    const minY = Math.min(...points.map((v) => v.y)),
      maxY = Math.max(...points.map((v) => v.y));
    const local = matrixPoint(
      multiplyMatrices(
        transformMatrix(hud.root.transform),
        transformMatrix(text.transform),
      ),
      text.mesh!.geometry.vertices[0]!,
    );
    const uv = text.mesh!.geometry.texCoords[0]!;
    assert.ok(Math.abs(uv[0] - (local.x - minX) / (maxX - minX)) < 1e-10);
    assert.ok(Math.abs(uv[1] - (local.y - minY) / (maxY - minY)) < 1e-10);
  } finally {
    ship.dispose();
  }
  glass.setMode('clear');
  glass.update(1);
  assert.equal(hud.root.opacity, 1);
  assert.equal(glass.screen.mesh, mesh, 'fade does not rebuild GPU geometry');
  assert.throws(() => glass.update(-1), /delta/);
  assert.throws(() => glass.update(NaN), /delta/);
});

void test('separate video projection inherits fade and geometry fit, while keeping its own registered mesh and texture revision', async () => {
  const { VideoTextureImage } = await import('../src/3d/index.js');
  const { modelRoot } = await cockpitModel();
  const glass = new WindshieldSurface(
    modelRoot,
    new WindshieldHud(rasterize),
    eye,
  );
  const image = new VideoTextureImage({
    videoWidth: 512,
    videoHeight: 512,
    readyState: 2,
  } as HTMLVideoElement);
  glass.setCallVideo(image);
  assert.equal(glass.callScreen.parent, glass.screen);
  assert.equal(glass.callScreen.renderOrder, 1);
  assert.equal(glass.callScreen.worldOpacity(), 0);
  glass.setMode('display');
  glass.update(0.55);
  assert.equal(glass.callScreen.worldOpacity(), 1);
  const mesh = glass.callScreen.mesh!;
  assert.equal(mesh.materials[0]!.baseColorTexture!.image, image);
  assert.equal(mesh.materials[0]!.saturation, 0.25);
  const pattern = mesh.materials[0]!.screenDoor!;
  const expectedRepeat = [(308 * 690 * 1.2) / 2048, (196 * 690 * 1.2) / 1408];
  const expectedOffset = [
    (308 * (319 * 1.2 - 204.8)) / 2048,
    (196 * (390 * 1.2 - 90)) / 1408,
  ];
  for (let axis = 0; axis < 2; axis++) {
    assert.ok(Math.abs(pattern.repeat[axis]! - expectedRepeat[axis]!) < 1e-10);
    assert.ok(Math.abs(pattern.offset![axis]! - expectedOffset[axis]!) < 1e-10);
  }
  image.update();
  glass.setCallVideo(image);
  assert.equal(
    glass.callScreen.mesh,
    mesh,
    'a decoded frame never rebuilds geometry or UI',
  );
  glass.setCallVideo(null);
  assert.equal(glass.callScreen.visible, false);
  assert.equal(glass.callScreen.mesh, null);
});
