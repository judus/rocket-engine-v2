import test from 'node:test';
import assert from 'node:assert/strict';
import { portKit } from './helpers/portKit.js';
import { stationEntrance } from './helpers/stationEntrance.js';
import {
  modularPort,
  portShafts,
  readPortLayout,
} from '../games/farwake/visuals/PortKit.js';
import { asteroidStation } from '../games/farwake/visuals/AsteroidStation.js';
import {
  glbWorldLights,
  matrixPoint,
  PerspectiveCamera,
  pickMesh3D,
} from '../src/3d/index.js';

void test('complete modular port uses 15 reusable assets for 22 placements, eight pads and all 36 authored lights', () => {
  assert.equal(portKit.models.size, 15);
  const port = modularPort(portKit, 100);
  assert.equal(port.modules.length, 22);
  assert.equal(portShafts(portKit.layout).length, 8);
  assert.equal(
    port.modules.reduce((sum, m) => sum + m.instance.lights.length, 0),
    36,
  );
  assert.equal(
    port.modules.reduce(
      (sum, m) =>
        sum +
        m.instance.nodes.filter((n) => n.extras.signalRole === 'followMe')
          .length,
      0,
    ),
    48,
  );
  const base = [
    { kind: 'ambient' as const, color: [1, 1, 1] as const, intensity: 0.1 },
  ];
  for (const m of port.modules) {
    let ground = false;
    m.root.traverse((n) => {
      if (n.mesh?.materials.some((x) => x.name === 'PortGround')) ground = true;
    });
    assert.ok(ground);
    const node = m.instance.nodes.find((n) => n.mesh)!;
    const group = port.lightsForNode(node, base)!;
    assert.equal(group.length, 1 + m.instance.lights.length);
    assert.equal(port.lightsForNode(node, base), group);
    assert.ok(group.every((l) => l.intensity > 0));
  }
  const pads = port.modules.filter((m) => m.tile.root === 'PadS');
  assert.notEqual(pads[0]!.instance.nodes[0], pads[1]!.instance.nodes[0]);
  const a = pads[0]!.instance.nodes.find((n) => n.mesh),
    b = pads[1]!.instance.nodes.find((n) => n.mesh);
  assert.equal(a!.mesh, b!.mesh);
  const module = port.modules.find((m) => m.instance.lights.length)!;
  const node = module.instance.nodes.find((n) => n.mesh)!;
  const old = port.lightsForNode(node, base)!.find((l) => l.kind === 'spot');
  port.root.transform = {
    ...port.root.transform,
    position: { x: 40, y: 0, z: 0 },
  };
  port.refreshLights();
  const next = port.lightsForNode(node, base)!.find((l) => l.kind === 'spot');
  assert.ok(old?.kind === 'spot' && next?.kind === 'spot');
  assert.ok(Math.abs(next.position.x - old.position.x - 40) < 1e-6);
});
void test('only the assigned pad travels 100 metres and its doors close after clearance; other instances retain matrices', () => {
  const port = modularPort(portKit, 100);
  const other = port.modules.find((m) => m.tile.id === 'pad-s-south-right')!;
  const otherLift = other.instance.nodes.find(
    (n) => n.name === 'LiftPlatform',
  )!;
  const baseline = otherLift.matrix;
  const assigned = port.modules.find((m) => m.tile.id === 'pad-s-south-left')!;
  const left = assigned.instance.nodes.find((n) => n.name === 'BlastDoorLeft')!;
  port.setProgress(0.5);
  assert.equal(port.platform.matrix![13], -50);
  assert.equal(left.matrix![12], -80);
  port.setProgress(1);
  assert.equal(port.platform.matrix![13], -100);
  assert.equal(left.matrix![12], -26);
  assert.deepEqual(otherLift.matrix, baseline);
  assert.equal(port.platformPosition().y, 0);
  port.setAssigned(true);
  port.setAssigned(true);
  port.setAssigned(false);
  port.setLowered(false);
  port.update(8);
  assert.equal(port.progress, 0);
  assert.equal(port.platformPosition().y, 100);
  const forward = matrixPoint(assigned.root.worldMatrix(), {
    x: 0,
    y: 0,
    z: 1,
  });
  assert.ok(forward.z < port.port.z);
});
void test('all eight authored shaft holes pass through the asteroid surface', () => {
  const station = asteroidStation(stationEntrance(), portKit);
  const camera = new PerspectiveCamera();
  camera.near = 1;
  camera.far = 40000;
  camera.pitch = -Math.PI / 2;
  for (const shaft of portShafts(portKit.layout)) {
    camera.x = shaft.x;
    camera.z = shaft.z;
    camera.y = station.lift.port.y + 500;
    const hit = pickMesh3D(station.rock, camera, 800, 600, 400, 300);
    assert.ok(!hit || hit.point.y < 0, `surface blocks ${shaft.x},${shaft.z}`);
  }
});
void test('port layout rejects invalid tiles and missing assigned pad before instantiation', () => {
  assert.throws(() => readPortLayout(null), /layout/);
  assert.throws(
    () =>
      readPortLayout({
        layoutVersion: 5,
        units: 'metres',
        up: '+Y',
        modules: [],
      }),
    /assigned/,
  );
  const modules = portKit.layout.modules;
  for (const bad of [
    { ...modules[0], yaw: 0.2 },
    { ...modules[0], asset: '../outside.glb' },
    { ...modules[0], footprint: [57, 57] },
  ])
    assert.throws(
      () =>
        readPortLayout({
          layoutVersion: 5,
          units: 'metres',
          up: '+Y',
          modules: [bad, ...modules.slice(1)],
        }),
      /tile/,
    );
  assert.throws(
    () => modularPort({ ...portKit, models: new Map() }, 0),
    /Missing port asset/,
  );
});

void test('v2 skirts enclose every elevated tile and overlap the excavated terrain', () => {
  const station = asteroidStation(stationEntrance(), portKit);
  const camera = new PerspectiveCamera();
  camera.near = 1;
  camera.far = 40000;
  camera.pitch = -Math.PI / 2;
  for (const m of station.lift.modules) {
    const skirts = m.instance.nodes.filter((n) => n.name === 'TerrainSkirt');
    assert.equal(skirts.length, 1, m.tile.id);
    let bottom = Infinity;
    let triangles = 0;
    skirts[0]!.traverse((node, world) => {
      for (const p of node.mesh?.geometry.vertices ?? [])
        bottom = Math.min(bottom, matrixPoint(world, p).y);
      for (const face of node.mesh?.geometry.faces ?? [])
        triangles += face.indices.length - 2;
    });
    assert.equal(triangles, 48);
    assert.ok(Math.abs(bottom - (station.lift.port.y - 112)) < 1e-4);
    for (const xSign of [-1, 1]) {
      for (const zSign of [-1, 1]) {
        const corner = matrixPoint(m.root.worldMatrix(), {
          x: xSign * (m.tile.footprint[0]! / 2 - 4),
          y: 0,
          z: zSign * (m.tile.footprint[1]! / 2 - 4),
        });
        camera.x = corner.x;
        camera.z = corner.z;
        camera.y = corner.y + 100;
        const rock = pickMesh3D(station.rock, camera, 800, 600, 400, 300);
        assert.ok(rock, m.tile.id);
        // Terrain triangles interpolate at the terrace edge. The paving must
        // clear the rock while the skirt remains buried below it.
        assert.ok(corner.y - rock.point.y > 6, m.tile.id);
        assert.ok(bottom < rock.point.y, m.tile.id);
      }
    }
  }
});

void test('port batches preserve every triangle and independent follow-me controls with shared static meshes', () => {
  const port = modularPort(portKit, 100);
  let calls = 0,
    triangles = 0;
  for (const module of port.modules)
    module.root.traverse((n) => {
      if (n.mesh) {
        calls++;
        triangles += n.mesh.geometry.faces.reduce(
          (v, f) => v + f.indices.length - 2,
          0,
        );
      }
    });
  assert.equal(triangles, 90281 + 8 * 2);
  assert.ok(calls < 450, String(calls));
  const pads = port.modules.filter((m) => m.tile.root === 'PadS');
  const batch = (root: typeof port.root) =>
    root.children.find((n) => n.name === 'Static port batches')!.children[0]!
      .mesh;
  assert.equal(batch(pads[0]!.root), batch(pads[1]!.root));
  const assigned = port.modules.find((m) => m.tile.id === 'pad-s-south-left')!;
  const signal = assigned.instance.nodes.find(
    (n) => n.extras.signalRole === 'followMe',
  )!;
  const original = new Map();
  signal.traverse((n) => {
    if (n.mesh) original.set(n, n.mesh);
  });
  port.setAssigned(true);
  signal.traverse((n) => {
    if (n.mesh) assert.notEqual(n.mesh, original.get(n));
  });
  port.setAssigned(false);
  signal.traverse((n) => {
    if (n.mesh) assert.equal(n.mesh, original.get(n));
  });
});

void test('port atmosphere stays separate from authored geometry and preserves the sunlight shadow slot', () => {
  const port = modularPort(portKit, 100);
  const base = [
    { kind: 'ambient' as const, color: [1, 1, 1] as const, intensity: 0.025 },
    {
      kind: 'directional' as const,
      color: [1, 1, 1] as const,
      intensity: 1.1,
      direction: { x: -0.6, y: 0.35, z: -0.72 },
    },
  ];
  const module = port.modules[0]!;
  const meshNode = module.root.children.find(
    (n) => n.name === 'Static port batches',
  )!.children[0]!;
  const lit = port.lightsForNode(meshNode, base)!;
  assert.equal(lit[1]!.kind, 'directional');
  assert.ok(lit[1]!.kind === 'directional');
  assert.deepEqual(lit[1]!.direction, base[1]!.direction);
  assert.deepEqual(lit[1]!.color, [1, 0.83, 0.62]);
  assert.deepEqual(base[1]!.color, [1, 1, 1]);
  assert.equal(port.dust.children.length, 4);
  const haze = port.dust.children[0]!.mesh!;
  const pixels = haze.materials[0]!.baseColorTexture!.image;
  assert.ok('copyPixels' in pixels);
  const rgba = pixels.copyPixels();
  assert.equal(rgba[3], 0);
  assert.ok(rgba.some((v, i) => i % 4 === 3 && v > 0 && v < 255));
  for (const node of port.dust.children) {
    assert.equal(node.mesh, haze);
    assert.equal(node.castsShadow, false);
    assert.equal(node.receivesShadow, false);
    assert.ok(node.transform.position.y > 0 && node.transform.position.y < 20);
  }
  port.setAtmosphere(false);
  assert.equal(port.dust.visible, false);
  assert.deepEqual(port.lightsForNode(meshNode, base)!.slice(0, 2), base);
  port.setAtmosphere(true);
  assert.equal(port.dust.visible, true);
  assert.deepEqual(port.lightsForNode(meshNode, base), lit);
});

void test('port floods use broad soft cones and capped near-source intensity without changing fixture placement', () => {
  const port = modularPort(portKit, 100);
  const module = port.modules.find((m) => m.tile.root === 'PadS')!;
  const node = module.root.children.find(
    (n) => n.name === 'Static port batches',
  )!.children[0]!;
  const lights = port.lightsForNode(node, [])!;
  const authored = glbWorldLights(module.instance.lights);
  assert.equal(lights.length, authored.length);
  for (const [i, light] of lights.entries()) {
    const source = authored[i]!;
    assert.ok(light.kind === 'spot' && source.kind === 'spot');
    assert.ok(light.intensity < source.intensity);
    assert.ok(light.minimumDistance! > (source.minimumDistance ?? 0.1));
    assert.ok(light.innerConeAngle < source.innerConeAngle);
    assert.ok(light.outerConeAngle > source.outerConeAngle);
    assert.deepEqual(light.position, source.position);
    assert.deepEqual(light.direction, source.direction);
    assert.equal(light.range, source.range);
  }
});

void test('pad lettering projects left-to-right from above while its authored approach axis is retained', () => {
  const port = modularPort(portKit, 100);
  const assigned = port.modules.find((m) => m.tile.id === 'pad-s-south-left')!;
  const deck = assigned.instance.nodes.find((n) =>
    n.mesh?.materials.some((m) => m.name === 'Lift deck paint and seams'),
  )!;
  const g = deck.mesh!.geometry,
    matrix = deck.worldMatrix();
  const at = (u: number, v: number) => {
    const i = g.texCoords.findIndex((t) => t[0] === u && t[1] === v);
    assert.ok(i >= 0);
    return matrixPoint(matrix, g.vertices[i]!);
  };
  const center = port.platformPosition();
  const camera = new PerspectiveCamera();
  camera.x = center.x;
  camera.y = center.y + 300;
  camera.z = center.z;
  camera.pitch = -Math.PI / 2;
  camera.far = 1000;
  const project = (p: ReturnType<typeof at>) =>
    camera.segment(p, p, 800, 600)![0]!;
  const topLeft = project(at(0, 0)),
    topRight = project(at(1, 0)),
    bottomLeft = project(at(0, 1));
  assert.ok(
    topLeft.x < topRight.x,
    'lettering must read left-to-right, not mirrored',
  );
  assert.ok(
    topLeft.y < bottomLeft.y,
    'texture top must remain above texture bottom',
  );
  const origin = matrixPoint(assigned.instance.root.worldMatrix(), {
    x: 0,
    y: 0,
    z: 0,
  });
  const forward = matrixPoint(assigned.instance.root.worldMatrix(), {
    x: 0,
    y: 0,
    z: 1,
  });
  assert.ok(
    forward.z < origin.z,
    'existing approach-axis rotation must remain unchanged',
  );
});

void test('every pad has a unique, opaque deck identifier attached to its lift, including assigned S-02', () => {
  const port = modularPort(portKit, 100),
    labels = new Set<string>();
  for (const module of port.modules.filter(
    (m) => m.tile.root === 'PadS' || m.tile.root === 'PadM',
  )) {
    const lift = module.instance.nodes.find((n) => n.name === 'LiftPlatform')!;
    const found: (typeof lift)[] = [];
    lift.traverse((n) => {
      if (typeof n.extras.padLabel === 'string') found.push(n);
    });
    assert.equal(found.length, 1);
    const node = found[0]!,
      label = node.extras.padLabel as string;
    assert.ok(!labels.has(label));
    labels.add(label);
    const image = node.mesh!.materials[0]!.baseColorTexture!.image;
    assert.equal(image.width, 256);
    assert.equal(image.height, 128);
    if (module.tile.id === 'pad-s-south-left') assert.equal(label, 'S-02');
    assert.equal(node.castsShadow, false);
  }
  assert.deepEqual([...labels].sort(), [
    'M-01',
    'M-02',
    'S-01',
    'S-02',
    'S-03',
    'S-04',
    'S-05',
    'S-06',
  ]);
});
