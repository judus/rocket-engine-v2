import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import {
  parseGlb,
  PerspectiveCamera,
  matrixPoint,
  TextureImage,
  embeddedGlbImages,
  glbWorldLights,
  Node3D,
  Mesh3D,
  MeshGeometry,
} from '../src/3d/index.js';
import { KinematicCharacter3D } from '../src/physics/3d/index.js';
import {
  installWalkingShip,
  shipToRocket,
} from '../games/farwake/interior/ShipAsset.js';
import {
  shipVersions,
  resolveShipVersion,
} from '../examples/walking/ShipVersions.js';
import {
  shipLighting,
  shipLampScale,
} from '../games/farwake/interior/ShipLighting.js';
import { shipPresentation } from '../games/farwake/interior/ShipPresentation.js';
import { shipIndirectLight } from '../games/farwake/interior/ShipIndirect.js';
import { shipShadowCasters } from '../games/farwake/interior/ShipShadows.js';
import { lightUniforms, maxGpuLights } from '../src/webgl/LightUniforms.js';
const shipAssetHash = shipVersions.v32.sha256;
const bytes = await readFile(
  new URL(
    '../../examples/walking/assets/ship-v32/ship-walking.glb',
    import.meta.url,
  ),
);
const model = parseGlb(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
);
const idle = { forward: 0, right: 0, yaw: 0, sprint: false, jump: false };
const dt = 1 / 60;
void test('the pinned v32 ship has explicit policies, valid starts and collision independent of render visibility', () => {
  assert.equal(createHash('sha256').update(bytes).digest('hex'), shipAssetHash);
  const instance = model.instantiate();
  instance.root.visible = false;
  const ship = installWalkingShip(instance);
  assert.equal(ship.staticNodes, 355);
  assert.equal(ship.visualNodes, 202);
  assert.equal(ship.primitives, 357);
  assert.equal(ship.route.length, 14);
  for (const start of ship.spawns) {
    const actor = new KinematicCharacter3D(ship.world, start.feet);
    for (let i = 0; i < 60; i++) {
      ship.world.step(dt);
      actor.step(dt, idle);
    }
    assert.equal(actor.telemetry.grounded, true);
    assert.ok(Math.abs(actor.telemetry.feet.y - start.feet.y) < 0.01);
    actor.dispose();
  }
  const profile = { radius: 0.3, height: 1.8 };
  assert.equal(
    ship.world.sweep(shipToRocket({ x: 0, y: 0.002, z: 5.85 }), profile, {
      x: 1.25,
      y: 0,
      z: 0,
    }),
    null,
  );
  assert.ok(
    ship.world.sweep(shipToRocket({ x: 0, y: 0.002, z: 6.5 }), profile, {
      x: 1.2,
      y: 0,
      z: 0,
    }),
  );
  assert.match(
    ship.world.sweep(shipToRocket({ x: 1.25, y: 0.002, z: 5.85 }), profile, {
      x: 1.8,
      y: 0,
      z: 0,
    })!.colliderId,
    /Lower_cabin_04_Bunk_post/,
  );
  assert.match(
    ship.world.sweep(shipToRocket({ x: 0, y: 0.002, z: 6.5 }), profile, {
      x: 0,
      y: 0.6,
      z: 0,
    })!.colliderId,
    /Upper_corridor/,
  );
  assert.equal(
    ship.world.overlaps(shipToRocket({ x: 0, y: 0, z: 8 }), profile),
    false,
  );
  for (const point of ship.route)
    assert.equal(ship.world.overlaps(point.feet, profile), false, point.id);
  const pilot = ship.route.find((p) => p.id === 'pilot-well')!;
  assert.match(
    ship.world.sweep(pilot.feet, profile, { x: 0, y: 2, z: 0 })!.colliderId,
    /Canopy/,
  );
  ship.world.dispose();
});
function walkInspectionRoute(
  ship: ReturnType<typeof installWalkingShip>,
): void {
  const route = new Map(ship.route.map((p) => [p.id, p.feet]));
  const point = (id: string) => route.get(id)!;
  const bottom = point('stair-bottom'),
    turn = point('stair-turn'),
    top = point('stair-top');
  const path: {
    id: string;
    feet: Readonly<{ x: number; y: number; z: number }>;
  }[] = [
    { id: 'door approach', feet: { x: 0, y: 0, z: point('cabin-04-door').z } },
    { id: 'cabin', feet: point('cabin-04-inside') },
    { id: 'cabin return', feet: { x: 0, y: 0, z: point('cabin-04-door').z } },
    { id: 'aft', feet: { x: 0, y: 0, z: bottom.z } },
    { id: 'bottom', feet: bottom },
    { id: 'first flight', feet: { x: turn.x, y: turn.y, z: bottom.z } },
    { id: 'turn', feet: turn },
    { id: 'upper flight start', feet: { x: turn.x, y: turn.y, z: top.z } },
    { id: 'top', feet: top },
    { id: 'upper corridor exit', feet: { x: 0, y: top.y, z: top.z } },
    {
      id: 'situation approach',
      feet: { x: 0, y: top.y, z: point('situation-door').z },
    },
    { id: 'situation', feet: point('situation-inside') },
    {
      id: 'situation return',
      feet: { x: 0, y: top.y, z: point('situation-door').z },
    },
    {
      id: 'production approach',
      feet: { x: 0, y: top.y, z: point('production-door').z },
    },
    { id: 'production', feet: point('production-inside') },
    {
      id: 'production return',
      feet: { x: 0, y: top.y, z: point('production-door').z },
    },
    { id: 'upper corridor', feet: point('upper-corridor') },
    { id: 'pilot approach', feet: point('pilot-step-top') },
    { id: 'pilot well', feet: point('pilot-well') },
    { id: 'pilot ascent', feet: point('pilot-step-top') },
    { id: 'back to stairs', feet: { x: 0, y: top.y, z: top.z } },
    { id: 'reverse top', feet: top },
    { id: 'reverse upper flight', feet: { x: turn.x, y: turn.y, z: top.z } },
    { id: 'reverse turn', feet: turn },
    {
      id: 'reverse first flight start',
      feet: { x: turn.x, y: turn.y, z: bottom.z },
    },
    { id: 'reverse bottom', feet: bottom },
    { id: 'lower exit', feet: { x: 0, y: 0, z: bottom.z } },
    { id: 'lower corridor', feet: ship.spawns[0]!.feet },
  ];
  const actor = new KinematicCharacter3D(ship.world, ship.spawns[0]!.feet);
  for (const stop of path) {
    let reached = false;
    for (let ticks = 0; ticks < 480; ticks++) {
      const feet = actor.telemetry.feet,
        dx = stop.feet.x - feet.x,
        dz = stop.feet.z - feet.z,
        distance = Math.hypot(dx, dz);
      if (distance < 0.025) {
        reached = true;
        break;
      }
      ship.world.step(dt);
      actor.step(dt, {
        ...idle,
        yaw: Math.atan2(dx, dz),
        forward: Math.min(1, distance / (actor.profile.speed * dt)),
      });
    }
    for (let i = 0; i < 20; i++) {
      ship.world.step(dt);
      actor.step(dt, idle);
    }
    assert.ok(
      reached,
      `${stop.id}: blocked at ${JSON.stringify(actor.telemetry.feet)}`,
    );
    assert.equal(actor.telemetry.grounded, true, stop.id);
    assert.ok(
      Math.abs(actor.telemetry.feet.y - stop.feet.y) < 0.16,
      `${stop.id}: wrong height`,
    );
    assert.equal(
      ship.world.overlaps(actor.telemetry.feet, actor.profile),
      false,
      stop.id,
    );
  }
  actor.dispose();
  ship.world.dispose();
}
void test('the actual v32 ship route walks cabin, U stairs, upper rooms and pilot steps in both directions', () => {
  walkInspectionRoute(installWalkingShip(model.instantiate()));
});

void test('ship metadata rejects missing policies, unsupported schemas, bad poses and incomplete ownership', () => {
  for (const mutation of [
    (i: ReturnType<typeof model.instantiate>) => {
      i.nodes.find((n) => n.mesh)!.extras = {};
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.mesh)!;
      n.extras = { ...n.extras, collision: 'guess' };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.extras.walkingTest)!;
      n.extras = { walkingTest: { schema: 'unknown' } };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.extras.walkingTest)!;
      const m = n.extras.walkingTest as Record<string, unknown>;
      n.extras = {
        walkingTest: {
          ...m,
          spawns: [{ id: 'bad', feet: [0, NaN, 0], yaw: 0 }],
        },
      };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.extras.walkingTest)!;
      const m = n.extras.walkingTest as Record<string, unknown>;
      n.extras = {
        walkingTest: {
          ...m,
          spawns: [{ id: 'bad', feet: [0, 0, 6.5], yaw: Infinity }],
        },
      };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.extras.walkingTest)!;
      const m = n.extras.walkingTest as Record<string, unknown>;
      n.extras = {
        walkingTest: {
          ...m,
          spawns: [{ id: 'air', feet: [0, 50, 6.5], yaw: 0 }],
        },
      };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      const n = i.nodes.find((n) => n.extras.walkingTest)!;
      const m = n.extras.walkingTest as Record<string, unknown>;
      n.extras = {
        walkingTest: {
          ...m,
          route: [
            { id: 'same', feet: [0, 0, 0] },
            { id: 'same', feet: [0, 0, 0] },
          ],
        },
      };
    },
    (i: ReturnType<typeof model.instantiate>) => {
      i.nodes.find((n) => n.mesh)!.parent!.remove(i.nodes.find((n) => n.mesh)!);
    },
  ]) {
    const instance = model.instantiate();
    mutation(instance);
    assert.throws(() => installWalkingShip(instance), /Walking asset/);
  }
});

void test('right-handed ship geometry, camera heading, collision and walking share one coordinate conversion', () => {
  const instance = model.instantiate();
  const floor = instance.nodes.find((n) => n.name === 'Lower_deck_floor')!;
  const local = floor.mesh!.geometry.vertices.find(
    (v) => Math.abs(matrixPoint(floor.worldMatrix(), v).z) > 1,
  )!;
  const authoredPoint = matrixPoint(floor.worldMatrix(), local);
  const ship = installWalkingShip(instance);
  const lower = ship.spawns[0]!;
  assert.equal(lower.feet.z, -6.5);
  assert.equal(lower.yaw, Math.PI);
  const camera = new PerspectiveCamera();
  camera.x = lower.feet.x;
  camera.y = lower.feet.y + 1.62;
  camera.z = lower.feet.z;
  camera.yaw = lower.yaw;
  // In a right-handed authoring view facing +Z, +X appears to the LEFT.
  const segment = camera.segment(
    shipToRocket({ x: 1, y: 1.62, z: 8 }),
    shipToRocket({ x: 1, y: 1.62, z: 9 }),
    800,
    600,
  )!;
  assert.ok(segment[0].x < 400);
  const rendered = matrixPoint(floor.worldMatrix(), local);
  // The return hierarchy owns the same reflection that collision snapshots use.
  assert.equal(rendered.x, authoredPoint.x);
  assert.equal(rendered.y, authoredPoint.y);
  assert.equal(rendered.z, -authoredPoint.z);
  const actor = new KinematicCharacter3D(ship.world, lower.feet);
  const before = actor.telemetry.feet;
  ship.world.step(dt);
  actor.step(dt, { ...idle, yaw: lower.yaw, right: 1 });
  assert.ok(
    actor.telemetry.feet.x < before.x,
    'D moves screen-right when facing converted aft',
  );
  assert.equal(actor.telemetry.grounded, true);
  actor.dispose();
  ship.world.dispose();
});

void test('the enlarged v34 delivery retains the capsule and deck heights and completes the full walking itinerary', async () => {
  const data = await readFile(
    new URL(
      '../../examples/walking/assets/ship-v34/ship-walking.glb',
      import.meta.url,
    ),
  );
  assert.equal(
    createHash('sha256').update(data).digest('hex'),
    shipVersions.v34.sha256,
  );
  const enlargedModel = parseGlb(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  );
  const ship = installWalkingShip(enlargedModel.instantiate());
  assert.equal(ship.staticNodes, 356);
  assert.equal(ship.visualNodes, 202);
  assert.equal(ship.route.length, 14);
  assert.ok(Math.abs(ship.spawns[0]!.feet.z + 7.95) < 1e-10);
  assert.equal(ship.spawns[1]!.feet.y, 2.35);
  const pilot = ship.route.find((p) => p.id === 'pilot-well')!;
  assert.deepEqual(pilot.feet, { x: 0, y: 1.812, z: -0.73 });
  for (const p of ship.route)
    assert.equal(
      ship.world.overlaps(p.feet, { radius: 0.3, height: 1.8 }),
      false,
      p.id,
    );
  const corridor = ship.spawns[0]!.feet;
  assert.ok(
    ship.world.sweep(
      { ...corridor, y: 0.002 },
      { radius: 0.3, height: 1.8 },
      { x: 2, y: 0, z: 0 },
    ),
    'corridor wall still blocks',
  );
  assert.ok(
    ship.world.sweep(
      { ...corridor, y: 0.002 },
      { radius: 0.3, height: 1.8 },
      { x: 0, y: 0.6, z: 0 },
    ),
    'upper slab still blocks',
  );
  walkInspectionRoute(ship);
});
void test('the demo defaults to materials/lights, retains older layouts and rejects unknown versions', () => {
  assert.equal(resolveShipVersion(null), shipVersions.v97);
  assert.equal(resolveShipVersion('v32'), shipVersions.v32);
  assert.equal(resolveShipVersion('v34'), shipVersions.v34);
  assert.equal(resolveShipVersion('v35'), shipVersions.v35);
  assert.equal(resolveShipVersion('v40'), shipVersions.v40);
  assert.equal(resolveShipVersion('v41'), shipVersions.v41);
  assert.equal(resolveShipVersion('v42'), shipVersions.v42);
  assert.equal(shipVersions.v41.indirectFill, false);
  assert.equal(shipVersions.v42.indirectFill, true);
  assert.throws(() => resolveShipVersion('v33'), /Unknown ship layout/);
});

void test('v35 retains the accepted geometry, all material bindings and 26 transformed lights within each draw budget', async () => {
  const bytes = await readFile(
    new URL(
      '../../examples/walking/assets/ship-v35/ship-walking.glb',
      import.meta.url,
    ),
  );
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    shipVersions.v35.sha256,
  );
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  );
  assert.equal(embeddedGlbImages(buffer).length, 25);
  const spaces = new Set<string>(),
    images = new Map<string, TextureImage>();
  // CPU route/material-binding tests need no browser decoder. Neutral texels are
  // deliberate test images; browser acceptance decodes the real embedded PNGs.
  const instance = parseGlb(buffer, {
    resolveImage(index, colorSpace) {
      spaces.add(colorSpace);
      const key = `${index}/${colorSpace}`;
      let image = images.get(key);
      if (!image) {
        image = new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
          colorSpace,
        });
        images.set(key, image);
      }
      return image;
    },
  }).instantiate();
  assert.deepEqual(spaces, new Set(['srgb', 'linear']));
  const sourceLights = glbWorldLights(instance.lights);
  assert.equal(sourceLights.length, 26);
  const ship = installWalkingShip(instance);
  assert.equal(ship.staticNodes, 356);
  assert.equal(ship.visualNodes, 278);
  assert.equal(ship.world.stats.triangles, 5282);
  const presentation = shipLighting(instance);
  assert.equal(presentation.lamps.length, 26);
  const firstSource = sourceLights[0]!;
  assert.equal(firstSource.kind, 'point');
  if (firstSource.kind === 'point') {
    assert.deepEqual(
      presentation.lamps[0]!.position,
      shipToRocket(firstSource.position),
    );
    assert.equal(
      presentation.lamps[0]!.intensity,
      firstSource.intensity * shipLampScale,
    );
    assert.equal(instance.lights[0]!.intensity, firstSource.intensity);
  }
  const used = new Set(),
    bindings = new Set();
  function visit(node: Node3D) {
    if (node.mesh) {
      const chosen = presentation.lightsForNode(node);
      assert.ok(chosen.length <= maxGpuLights);
      assert.doesNotThrow(() => lightUniforms(chosen));
      node.visible = false;
      assert.equal(presentation.lightsForNode(node), chosen);
      node.visible = true;
      for (const light of chosen) if (light.kind === 'point') used.add(light);
      for (const material of node.mesh.materials)
        for (const key of [
          'baseColorTexture',
          'normalTexture',
          'metallicRoughnessTexture',
        ] as const) {
          if (material[key]) {
            bindings.add(key);
            assert.equal(
              node.mesh.geometry.texCoords.length,
              node.mesh.geometry.vertices.length,
            );
          }
          if (material.normalTexture) {
            assert.equal(
              node.mesh.geometry.normals.length,
              node.mesh.geometry.vertices.length,
            );
            assert.equal(
              node.mesh.geometry.tangents.length,
              node.mesh.geometry.vertices.length,
            );
          }
        }
    }
    for (const child of node.children) visit(child);
  }
  visit(ship.root);
  assert.equal(
    used.size,
    26,
    'every authored lamp contributes to at least one primitive',
  );
  assert.deepEqual(
    bindings,
    new Set(['baseColorTexture', 'normalTexture', 'metallicRoughnessTexture']),
  );
  walkInspectionRoute(ship);
});
void test('local ship lighting rejects irrelevant/back-facing sources, ranks nearby lamps and caches static draw sets', () => {
  const root = new Node3D('test floor');
  root.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: -1, y: 0, z: -1 },
        { x: 1, y: 0, z: -1 },
        { x: 0, y: 0, z: 1 },
      ],
      [{ id: 'floor', indices: [0, 2, 1], material: 0 }],
      [],
      {
        normals: [
          { x: 0, y: 1, z: 0 },
          { x: 0, y: 1, z: 0 },
          { x: 0, y: 1, z: 0 },
        ],
      },
    ),
    [{ color: '#ffffff' }],
  );
  const lights = Array.from({ length: 20 }, (_, i) => {
    const node = new Node3D(`lamp${i}`);
    node.transform = {
      ...node.transform,
      position: {
        x: 0,
        y: i === 0 ? -0.1 : i === 1 ? 20 : 1 + i / 20,
        z: 0,
      },
    };
    return {
      node,
      type: 'point' as const,
      color: [1, 1, 1] as const,
      intensity: 10,
      range: 5,
      innerConeAngle: 0,
      outerConeAngle: Math.PI / 4,
    };
  });
  const presentation = shipLighting({
    root,
    nodes: [root],
    lights,
    cameras: [],
  });
  const selected = presentation.lightsForNode(root);
  assert.equal(selected.length, maxGpuLights);
  assert.equal(selected[1], presentation.lamps[2]);
  assert.ok(!selected.includes(presentation.lamps[0]!));
  assert.ok(!selected.includes(presentation.lamps[1]!));
  assert.equal(presentation.lightsForNode(root), selected);
  assert.throws(
    () => presentation.lightsForNode(new Node3D()),
    /mesh primitive/,
  );
  assert.throws(
    () => shipLighting({ root, nodes: [root], lights: [], cameras: [] }),
    /authored point lights/,
  );
});

const standardSpotDelivery = {
  images: 25,
  owners: 634,
  casting: 477,
  static: 356,
  visual: 278,
  triangles: 5282,
  lamps: 26,
};
const spotDeliveries = {
  v40: standardSpotDelivery,
  v41: standardSpotDelivery,
  v42: standardSpotDelivery,
  v43: {
    images: 25,
    owners: 645,
    casting: 486,
    static: 363,
    visual: 282,
    triangles: 5350,
    lamps: 28,
  },
  v45: {
    images: 55,
    owners: 609,
    casting: 462,
    static: 363,
    visual: 246,
    triangles: 5953,
    lamps: 28,
  },
  v46: {
    images: 55,
    owners: 627,
    casting: 478,
    static: 393,
    visual: 234,
    triangles: 5726,
    lamps: 28,
  },
  v47: {
    images: 55,
    owners: 633,
    casting: 481,
    static: 393,
    visual: 240,
    triangles: 5726,
    lamps: 31,
  },
  v49: {
    images: 52,
    owners: 640,
    casting: 487,
    static: 402,
    visual: 238,
    triangles: 6344,
    lamps: 30,
  },
  v48: {
    images: 52,
    owners: 630,
    casting: 479,
    static: 392,
    visual: 238,
    triangles: 5882,
    lamps: 30,
  },
};
for (const version of [
  'v40',
  'v41',
  'v42',
  'v43',
  'v45',
  'v46',
  'v47',
  'v48',
  'v49',
] as const)
  void test(`${version} preserves spot cones, explicit caster ownership and the full grounded walking route`, async () => {
    const expected = spotDeliveries[version];
    const bytes = await readFile(
      new URL(
        `../../examples/walking/assets/ship-${version}/ship-walking.glb`,
        import.meta.url,
      ),
    );
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      shipVersions[version].sha256,
    );
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    );
    assert.equal(embeddedGlbImages(buffer).length, expected.images);
    const instance = parseGlb(buffer, {
      resolveImage: (_i, colorSpace) =>
        new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
          colorSpace,
        }),
    }).instantiate();
    const original = glbWorldLights(instance.lights);
    assert.equal(shipShadowCasters(instance), expected.owners);
    const owners = instance.nodes.filter(
      (n) => typeof n.extras.shadowCaster === 'boolean',
    );
    assert.equal(owners.filter((n) => n.castsShadow).length, expected.casting);
    assert.equal(
      owners.filter((n) => !n.castsShadow).length,
      expected.owners - expected.casting,
    );
    const housing = owners.find(
      (n) => n.name === 'Lower_corridor_light_8_housing',
    )!;
    assert.equal(housing.extras.collision, 'none');
    assert.equal(housing.castsShadow, true);
    const ship = installWalkingShip(instance);
    assert.equal(ship.staticNodes, expected.static);
    assert.equal(ship.visualNodes, expected.visual);
    assert.equal(ship.world.stats.triangles, expected.triangles);
    assert.throws(() => shipLighting(instance), /authored point/);
    const presentation = shipLighting(instance, 'spot');
    assert.equal(presentation.pointShadows.lights.length, expected.lamps);
    const used = new Set();
    for (const [i, lamp] of presentation.lamps.entries()) {
      assert.equal(lamp.kind, 'spot');
      const source = original[i]!;
      assert.equal(source.kind, 'spot');
      if (lamp.kind !== 'spot' || source.kind !== 'spot')
        throw Error('expected spots');
      assert.deepEqual(lamp.position, shipToRocket(source.position));
      assert.deepEqual(lamp.direction, shipToRocket(source.direction));
      assert.ok(lamp.direction.y < -0.999);
      assert.equal(lamp.innerConeAngle, source.innerConeAngle);
      assert.equal(lamp.outerConeAngle, source.outerConeAngle);
      assert.equal(lamp.range, 5);
      assert.equal(lamp.intensity, source.intensity * shipLampScale);
    }
    instance.root.traverse((node) => {
      if (!node.mesh) return;
      const chosen = presentation.lightsForNode(node);
      assert.ok(chosen.length <= maxGpuLights);
      assert.doesNotThrow(() => lightUniforms(chosen));
      for (const light of chosen) if (light.kind === 'spot') used.add(light);
    });
    assert.equal(used.size, expected.lamps);
    walkInspectionRoute(ship);
  });
void test('explicit ship casters validate atomically and never inherit across authored children', () => {
  const root = new Node3D(),
    owner = new Node3D('owner'),
    primitive = new Node3D('generated'),
    child = new Node3D('authored child');
  const mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 },
      ],
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#fff' }],
  );
  primitive.mesh = child.mesh = mesh;
  root.add(owner);
  owner.add(primitive).add(child);
  owner.extras = { shadowCaster: false };
  const instance = { root, nodes: [owner, child], lights: [], cameras: [] };
  assert.throws(() => shipShadowCasters(instance), /authored child/);
  assert.equal(
    primitive.castsShadow,
    true,
    'validation must precede all assignments',
  );
  child.extras = { shadowCaster: true };
  assert.equal(shipShadowCasters(instance), 2);
  assert.equal(primitive.castsShadow, false);
  assert.equal(child.castsShadow, true);
  for (const value of [undefined, 0, 'false', null]) {
    child.extras = { shadowCaster: value };
    assert.throws(() => shipShadowCasters(instance), /shadowCaster/);
  }
  child.extras = { shadowCaster: true };
  const unowned = new Node3D('unowned');
  unowned.mesh = mesh;
  root.add(unowned);
  assert.throws(() => shipShadowCasters(instance), /unowned/);
});
void test('spot selection rejects an away-facing cone without discarding intersecting broad primitives', () => {
  const root = new Node3D('floor');
  root.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: -0.1, y: 0, z: -0.1 },
        { x: 0.1, y: 0, z: -0.1 },
        { x: 0, y: 0, z: 0.1 },
      ],
      [{ id: 'floor', indices: [0, 2, 1], material: 0 }],
      [],
      { normals: Array.from({ length: 3 }, () => ({ x: 0, y: 1, z: 0 })) },
    ),
    [{ color: '#ffffff' }],
  );
  const nodes = [new Node3D('down'), new Node3D('up')];
  nodes.forEach((node, i) => {
    node.transform = {
      position: { x: 0, y: 2, z: 0 },
      rotation: { x: i === 0 ? -Math.PI / 2 : Math.PI / 2, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    };
  });
  const lights = nodes.map((node) => ({
    node,
    type: 'spot' as const,
    color: [1, 1, 1] as const,
    intensity: 10,
    range: 5,
    innerConeAngle: 0.2,
    outerConeAngle: 0.4,
  }));
  const instance = { root, nodes: [root, ...nodes], lights, cameras: [] };
  const presentation = shipLighting(instance, 'spot');
  assert.deepEqual(presentation.lightsForNode(root).slice(1), [
    presentation.lamps[0],
  ]);
  // A wide receiver overlaps the cone although its centre falls outside it.
  root.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: 0, y: 0, z: 0 },
        { x: 4, y: 0, z: 0 },
        { x: 4, y: 0, z: 1 },
      ],
      [{ id: 'wide', indices: [0, 2, 1], material: 0 }],
      [],
      { normals: Array.from({ length: 3 }, () => ({ x: 0, y: 1, z: 0 })) },
    ),
    [{ color: '#ffffff' }],
  );
  const wide = shipLighting(instance, 'spot');
  assert.ok(wide.lightsForNode(root).includes(wide.lamps[0]!));
});

/** Check actual shadow geometry, including non-colliding hull. Short downward
 * rays below each emitter must reach the room before hitting a ceiling/fixture. */
function obstructedLamps(instance: ReturnType<typeof model.instantiate>) {
  type V = { x: number; y: number; z: number };
  const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a: V, b: V): V => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  });
  const triangles: [V, V, V][] = [];
  instance.root.traverse((node) => {
    if (!node.mesh || !node.castsShadow) return;
    const world = node.worldMatrix(),
      vertices = node.mesh.geometry.vertices.map((v) => matrixPoint(world, v));
    for (const f of node.mesh.geometry.faces)
      for (let k = 1; k < f.indices.length - 1; k++)
        triangles.push([
          vertices[f.indices[0]!]!,
          vertices[f.indices[k]!]!,
          vertices[f.indices[k + 1]!]!,
        ]);
  });
  return glbWorldLights(instance.lights).filter((lamp) => {
    if (lamp.kind !== 'spot') throw Error('expected spot fixture');
    const ray = { x: 0, y: -0.2, z: 0 },
      origin = lamp.position;
    return triangles.some(([a, b, c]) => {
      const e1 = sub(b, a),
        e2 = sub(c, a),
        h = cross(ray, e2),
        det = dot(e1, h);
      if (Math.abs(det) < 1e-9) return false;
      const s = sub(origin, a),
        u = dot(s, h) / det;
      if (u < 0 || u > 1) return false;
      const q = cross(s, e1),
        v = dot(ray, q) / det;
      if (v < 0 || u + v > 1) return false;
      const t = dot(e2, q) / det;
      return t > 1e-5 && t < 0.99999;
    });
  });
}

void test('v41 clears all26 emitting fixtures without changing colliders, lights or caster flags', async () => {
  async function load(version: 'v40' | 'v41') {
    const b = await readFile(
      new URL(
        `../../examples/walking/assets/ship-${version}/ship-walking.glb`,
        import.meta.url,
      ),
    );
    const i = parseGlb(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      {
        resolveImage: (_n, colorSpace) =>
          new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
            colorSpace,
          }),
      },
    ).instantiate();
    shipShadowCasters(i);
    return i;
  }
  const before = await load('v40'),
    after = await load('v41');
  assert.equal(
    obstructedLamps(before).length,
    14,
    'frozen comparison reproduces the reported obstruction',
  );
  assert.equal(
    obstructedLamps(after).length,
    0,
    'each spotlight must emit into clear room space',
  );
  function solids(i: ReturnType<typeof model.instantiate>) {
    const authored = new Set(i.nodes),
      parts: unknown[] = [];
    for (const owner of i.nodes)
      if (owner.extras.collision === 'static') {
        for (const node of [
          owner,
          ...owner.children.filter((n) => !authored.has(n)),
        ])
          if (node.mesh)
            parts.push([
              node.name,
              node.mesh.geometry.faces,
              node.mesh.geometry.vertices.map((v) =>
                matrixPoint(node.worldMatrix(), v),
              ),
            ]);
      }
    return parts;
  }
  assert.deepEqual(
    solids(after),
    solids(before),
    'world collision triangles must stay exact',
  );
  assert.deepEqual(glbWorldLights(after.lights), glbWorldLights(before.lights));
  assert.deepEqual(
    after.nodes.map((n) => [n.name, n.extras.shadowCaster]),
    before.nodes.map((n) => [n.name, n.extras.shadowCaster]),
  );
});

void test('indirect ship fill reuses a bounded prefiltered interior map across scene rebuilds', () => {
  const fill = shipIndirectLight();
  assert.equal(shipIndirectLight(), fill);
  assert.ok(
    fill.intensity > 0 && fill.intensity < 0.5,
    'preserve the deliberately dark interior',
  );
  const images = [
    ...fill.map.specular.flat(),
    ...fill.map.diffuse,
    fill.map.brdf,
  ];
  assert.ok(images.every((image) => image.colorSpace === 'linear'));
  assert.ok(
    images.reduce((sum, image) => sum + image.width * image.height * 4, 0) <=
      4096,
    'tiny static map, not a scene capture',
  );
  assert.ok(
    fill.map.diffuse.some((image) =>
      image.copyPixels().some((n, i) => i % 4 !== 3 && n > 0),
    ),
  );
});

void test('v42 rotates only the eight fore/aft corridor fixtures and broadens spots without moving lights or colliders', async () => {
  async function load(version: 'v41' | 'v42') {
    const b = await readFile(
      new URL(
        `../../examples/walking/assets/ship-${version}/ship-walking.glb`,
        import.meta.url,
      ),
    );
    const instance = parseGlb(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      {
        resolveImage: (_n, colorSpace) =>
          new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
            colorSpace,
          }),
      },
    ).instantiate();
    shipShadowCasters(instance);
    return instance;
  }
  const before = await load('v41'),
    after = await load('v42');
  const oldNodes = new Map(before.nodes.map((n) => [n.name, n]));
  const rotated = new Set(
    [
      'Lower_corridor_light_4',
      'Lower_corridor_light_8',
      'Lower_corridor_light_11',
      'Lower_corridor_light_14',
      'Lower_corridor_light_24',
      'Upper_corridor_light_5.5',
      'Upper_corridor_light_10',
      'Upper_corridor_light_14.1',
    ].flatMap((name) => [`${name}_housing`, `${name}_diffuser`]),
  );
  function positions(instance: typeof after, node: Node3D) {
    const authored = new Set(instance.nodes);
    return [node, ...node.children.filter((n) => !authored.has(n))].flatMap(
      (part) =>
        part.mesh
          ? part.mesh.geometry.vertices.map((v) =>
              matrixPoint(part.worldMatrix(), v),
            )
          : [],
    );
  }
  function bounds(points: ReturnType<typeof positions>) {
    const min = { x: Infinity, y: Infinity, z: Infinity },
      max = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const p of points)
      for (const key of ['x', 'y', 'z'] as const) {
        min[key] = Math.min(min[key], p[key]);
        max[key] = Math.max(max[key], p[key]);
      }
    return { min, max };
  }
  let changed = 0;
  for (const node of after.nodes) {
    if (typeof node.extras.shadowCaster !== 'boolean') continue;
    const old = oldNodes.get(node.name)!;
    assert.deepEqual(node.extras.collision, old.extras.collision);
    assert.equal(node.extras.shadowCaster, old.extras.shadowCaster);
    const a = positions(after, node),
      b = positions(before, old);
    if (!rotated.has(node.name)) {
      assert.deepEqual(a, b, `${node.name} must remain unchanged`);
      continue;
    }
    changed++;
    assert.equal(node.extras.collision, 'none');
    const aa = bounds(a),
      bb = bounds(b);
    assert.ok(
      aa.max.z - aa.min.z > 3 * (aa.max.x - aa.min.x),
      'new long axis follows corridor Z',
    );
    assert.ok(
      bb.max.x - bb.min.x > 5 * (bb.max.z - bb.min.z),
      'comparison is crosswise',
    );
    const expectedLength =
      node.name === 'Lower_corridor_light_4_housing'
        ? 0.74
        : node.name === 'Lower_corridor_light_4_diffuser'
          ? 0.66
          : bb.max.x - bb.min.x;
    assert.ok(
      Math.abs(aa.max.z - aa.min.z - expectedLength) < 1e-5,
      'only the nose-adjacent pair shortens',
    );
    if (node.name.startsWith('Lower_corridor_light_4_'))
      assert.ok(aa.min.z > 3.62, 'front edge clears the nose skin');
    for (const key of ['x', 'y', 'z'] as const)
      assert.ok(
        Math.abs(aa.min[key] + aa.max[key] - (bb.min[key] + bb.max[key])) <
          1e-5,
        'fixture centre retained',
      );
  }
  assert.equal(changed, 16);
  const oldLights = glbWorldLights(before.lights),
    lights = glbWorldLights(after.lights);
  assert.equal(lights.length, 26);
  for (const [i, lamp] of lights.entries()) {
    const old = oldLights[i]!;
    if (lamp.kind !== 'spot' || old.kind !== 'spot')
      throw Error('expected spots');
    assert.deepEqual(lamp.position, old.position);
    assert.deepEqual(lamp.direction, old.direction);
    assert.equal(lamp.intensity, old.intensity);
    assert.equal(lamp.range, old.range);
    assert.deepEqual(lamp.color, old.color);
    assert.ok(Math.abs(lamp.innerConeAngle - (70 * Math.PI) / 180) < 1e-6);
    assert.ok(Math.abs(lamp.outerConeAngle - (85 * Math.PI) / 180) < 1e-6);
  }
  assert.equal(obstructedLamps(after).length, 0);
});

void test('ship comparison controls stay live without rebuilding maps or losing optional-pipeline capability', () => {
  const root = new Node3D();
  const instance = {
    root,
    nodes: [root],
    lights: [
      {
        node: root,
        type: 'spot' as const,
        color: [1, 1, 1] as const,
        intensity: 10,
        range: 5,
        innerConeAngle: 0.2,
        outerConeAngle: 0.6,
      },
    ],
    cameras: [],
  };
  const controls = {
    shadows: { checked: true },
    tone: { checked: true },
    indirect: { checked: false },
    glow: { checked: false },
    antialias: { checked: true },
    contact: { checked: true },
    profile: { checked: false },
  };
  const p = shipPresentation(instance, 'spot', controls, true);
  assert.ok(
    p.bloom,
    'pipeline capability does not depend on initial checkbox value',
  );
  assert.equal(p.bloomEnabled, false);
  assert.equal(p.antialiasEnabled, true);
  assert.equal(p.contactShadingEnabled, true);
  assert.equal(p.profileEnabled, false);
  assert.equal(p.environment!.intensity, 0);
  const map = p.environment!.map,
    shadow = p.pointShadows;
  controls.indirect.checked = controls.glow.checked = true;
  controls.shadows.checked = controls.tone.checked = false;
  assert.equal(p.bloomEnabled, true);
  assert.equal(p.environment!.intensity, 0.25);
  assert.equal(p.environment!.map, map);
  assert.equal(p.pointShadows, shadow);
  assert.equal(p.pointShadowsEnabled, false);
  assert.equal(p.toneMapping, 'none');
  controls.indirect.checked = controls.glow.checked = false;
  assert.equal(p.bloomEnabled, false);
  assert.equal(p.environment!.intensity, 0);
  controls.antialias.checked = controls.contact.checked = false;
  controls.profile.checked = true;
  assert.equal(p.antialiasEnabled, false);
  assert.equal(p.contactShadingEnabled, false);
  assert.equal(p.profileEnabled, true);
  const older = shipPresentation(instance, 'spot', controls, false);
  assert.equal(older.antialiasEnabled, false);
  assert.equal(older.contactShadingEnabled, false);
  assert.equal(older.profileEnabled, false);
  assert.equal(older.bloom, undefined);
  assert.equal(older.environment, undefined);
});

void test('v43 changes only manifested owners, preserves original lamps and clears the lift interdeck cap', async () => {
  async function load(version: 'v42' | 'v43') {
    const b = await readFile(
      new URL(
        `../../examples/walking/assets/ship-${version}/ship-walking.glb`,
        import.meta.url,
      ),
    );
    return parseGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {
      resolveImage: (_i, colorSpace) =>
        new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
          colorSpace,
        }),
    }).instantiate();
  }
  const before = await load('v42'),
    after = await load('v43');
  const manifest = JSON.parse(
    await readFile(
      new URL(
        '../../examples/walking/assets/ship-v43/structural-repairs.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ) as {
    changedMeshes: string[];
    removedMeshes: string[];
    addedMeshes: { name: string }[];
  };
  const changed = new Set(manifest.changedMeshes),
    removed = new Set(manifest.removedMeshes),
    added = new Set(manifest.addedMeshes.map((n) => n.name));
  function owners(instance: typeof before) {
    const authored = new Set(instance.nodes);
    return new Map(
      instance.nodes
        .filter((n) => typeof n.extras.shadowCaster === 'boolean')
        .map((n) => [
          n.name,
          {
            policy: n.extras,
            positions: [
              n,
              ...n.children.filter((c) => !authored.has(c)),
            ].flatMap((part) =>
              part.mesh
                ? part.mesh.geometry.vertices.map((p) =>
                    matrixPoint(part.worldMatrix(), p),
                  )
                : [],
            ),
          },
        ]),
    );
  }
  const old = owners(before),
    next = owners(after);
  for (const [name, value] of old) {
    if (removed.has(name)) {
      assert.equal(next.has(name), false);
      continue;
    }
    assert.ok(next.has(name), name);
    if (!changed.has(name)) assert.deepEqual(next.get(name), value, name);
  }
  assert.deepEqual(new Set([...next.keys()].filter((n) => !old.has(n))), added);
  const previousLights = new Map(before.lights.map((l) => [l.node.name, l]));
  for (const [name, lamp] of previousLights) {
    const nextLamp = after.lights.find((l) => l.node.name === name)!;
    assert.deepEqual(glbWorldLights([nextLamp]), glbWorldLights([lamp]));
  }
  const ship = installWalkingShip(after),
    actor = new KinematicCharacter3D(
      ship.world,
      shipToRocket({ x: 3.88, y: 2.5, z: 21 }),
    );
  for (let i = 0; i < 180; i++) {
    ship.world.step(dt);
    actor.step(dt, idle);
  }
  assert.equal(actor.telemetry.grounded, true);
  assert.ok(actor.telemetry.feet.y < 0.1 && actor.telemetry.feet.y >= 0);
  actor.dispose();
  ship.world.dispose();
});

void test('v46 reactor glass blocks walking without casting opaque shadows, stair rail is physical and original lights stay exact', async () => {
  const { CollisionWorld3D } = await import('../src/physics/3d/index.js');
  async function load(version: 'v45' | 'v46') {
    const b = await readFile(
      new URL(
        `../../examples/walking/assets/ship-${version}/ship-walking.glb`,
        import.meta.url,
      ),
    );
    return parseGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {
      resolveImage: (_i, colorSpace) =>
        new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
          colorSpace,
        }),
    }).instantiate();
  }
  const previous = await load('v45'),
    instance = await load('v46');
  assert.deepEqual(
    glbWorldLights(instance.lights),
    glbWorldLights(previous.lights),
  );
  shipShadowCasters(instance);
  const ship = installWalkingShip(instance);
  for (const name of [
    'Reactor_viewing_glass_lower',
    'Reactor_viewing_glass_upper',
    'Stair_side_midrail',
  ]) {
    const owner = instance.nodes.find((n) => n.name === name)!;
    assert.ok(owner?.mesh, name);
    assert.equal(owner.extras.collision, 'static');
    if (name.startsWith('Reactor')) {
      assert.equal(owner.castsShadow, false);
      for (const material of owner.mesh!.materials)
        assert.ok(Math.abs(material.opacity! - 0.16) < 1e-7);
    }
    const snapshot = new Node3D(name);
    snapshot.mesh = owner.mesh;
    snapshot.matrix = owner.worldMatrix();
    const isolated = new CollisionWorld3D();
    isolated.addMesh(name, snapshot);
    const points = owner.mesh!.geometry.vertices.map((p) =>
      matrixPoint(owner.worldMatrix(), p),
    );
    const min = {
        x: Math.min(...points.map((p) => p.x)),
        y: Math.min(...points.map((p) => p.y)),
        z: Math.min(...points.map((p) => p.z)),
      },
      max = {
        x: Math.max(...points.map((p) => p.x)),
        y: Math.max(...points.map((p) => p.y)),
        z: Math.max(...points.map((p) => p.z)),
      };
    const feet = {
        x: (min.x + max.x) / 2,
        y: (min.y + max.y) / 2 - 0.9,
        z: (min.z + max.z) / 2,
      },
      capsule = { radius: 0.3, height: 1.8 };
    assert.equal(isolated.overlaps(feet, capsule), true, name);
    const axis = max.x - min.x < max.z - min.z ? 'x' : 'z',
      start = { ...feet, [axis]: feet[axis] - 1 },
      delta = { x: 0, y: 0, z: 0, [axis]: 2 };
    assert.equal(isolated.sweep(start, capsule, delta)?.colliderId, name);
    isolated.dispose();
  }
  assert.equal(ship.primitives, 394);
  ship.world.dispose();
});

void test('v47 exports both matched room lamps and retains all v46 walking geometry', async () => {
  async function load(version: 'v46' | 'v47') {
    const b = await readFile(
      new URL(
        `../../examples/walking/assets/ship-${version}/ship-walking.glb`,
        import.meta.url,
      ),
    );
    return parseGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {
      resolveImage: (_i, colorSpace) =>
        new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
          colorSpace,
        }),
    }).instantiate();
  }
  const before = await load('v46'),
    after = await load('v47');
  for (const room of ['Galley', 'Engineering', 'Cargo']) {
    const first = after.lights.find(
        (l) => l.node.name === `${room}_light_source`,
      )!,
      second = after.lights.find(
        (l) => l.node.name === `${room}_light_2_source`,
      )!;
    assert.ok(first && second, room);
    assert.equal(first.intensity, second.intensity);
    assert.deepEqual(first.color, second.color);
    assert.equal(first.range, second.range);
    assert.equal(first.innerConeAngle, second.innerConeAngle);
    assert.equal(first.outerConeAngle, second.outerConeAngle);
    for (const [lamp, suffix] of [
      [first, ''],
      [second, '_2'],
    ] as const) {
      assert.equal(
        lamp.node.extras.emitterNode,
        `${room}_light${suffix}_diffuser`,
      );
      assert.equal(
        lamp.node.extras.backingNode,
        `${room}_light${suffix}_housing`,
      );
      assert.ok(
        after.nodes.some((n) => n.name === lamp.node.extras.emitterNode),
      );
    }
  }
  function staticPoints(instance: typeof before) {
    const authored = new Set(instance.nodes);
    return new Map(
      instance.nodes
        .filter((n) => n.extras.collision === 'static')
        .map((n) => [
          n.name,
          [n, ...n.children.filter((c) => !authored.has(c))].flatMap((p) =>
            p.mesh
              ? p.mesh.geometry.vertices.map((v) =>
                  matrixPoint(p.worldMatrix(), v),
                )
              : [],
          ),
        ]),
    );
  }
  assert.deepEqual(staticPoints(after), staticPoints(before));
});

void test('v48 imports all four floor regions, retains the room pairs and removes coplanar/redundant parts', async () => {
  async function load(version: 'v47' | 'v48') {
    const b = await readFile(
      new URL(
        `../../examples/walking/assets/ship-${version}/ship-walking.glb`,
        import.meta.url,
      ),
    );
    return parseGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {
      resolveImage: (_i, colorSpace) =>
        new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
          colorSpace,
        }),
    }).instantiate();
  }
  const previous = await load('v47'),
    instance = await load('v48');
  assert.deepEqual(
    glbWorldLights(instance.lights),
    glbWorldLights(
      previous.lights.filter(
        (l) => l.node.name !== 'Upper_corridor_light_24.5_source',
      ),
    ),
  );
  for (const name of [
    'Upper_corridor_light_24.5_source',
    'Upper_corridor_light_24.5_housing',
    'Upper_corridor_light_24.5_diffuser',
    'Lower_U_stair_tread.007',
  ])
    assert.equal(
      instance.nodes.some((n) => n.name === name),
      false,
      name,
    );
  for (const room of ['Galley', 'Engineering', 'Cargo'])
    for (const suffix of ['', '_2'])
      assert.ok(
        instance.lights.some(
          (l) => l.node.name === `${room}_light${suffix}_source`,
        ),
      );
  const ship = installWalkingShip(instance),
    owner = instance.nodes.find((n) => n.name === 'Lower_deck_floor')!;
  assert.equal(owner.extras.collision, 'static');
  assert.equal(owner.mesh, null);
  const parts = owner.children.filter((n) => n.mesh);
  assert.equal(parts.length, 4);
  assert.equal(ship.primitives, 396);
  const names = new Set(
    parts.flatMap((n) => n.mesh!.materials.map((m) => m.name)),
  );
  assert.deepEqual(
    names,
    new Set([
      'V44 finished stud rubber',
      'V44 warm synthetic floor',
      'V44 clinical seamless floor',
      'V44 service composite',
    ]),
  );
  for (const part of parts)
    assert.equal(
      part.mesh!.geometry.texCoords.length,
      part.mesh!.geometry.vertices.length,
    );
  const cases: [number, number, string][] = [
    [0, 1.8, 'V44 finished stud rubber'],
    [0, 10.6, 'V44 finished stud rubber'],
    [-0.65, 16, 'V44 finished stud rubber'],
    [-2, 4, 'V44 clinical seamless floor'],
    [2, 7, 'V44 warm synthetic floor'],
    [0, 24.7, 'V44 service composite'],
  ];
  for (const [x, sourceZ, expected] of cases) {
    const z = -sourceZ,
      hits = new Set<string>();
    for (const part of parts) {
      const mesh = part.mesh!,
        points = mesh.geometry.vertices.map((p) =>
          matrixPoint(part.worldMatrix(), p),
        );
      for (const face of mesh.geometry.faces)
        for (let j = 1; j < face.indices.length - 1; j++) {
          const a = points[face.indices[0]!]!,
            b = points[face.indices[j]!]!,
            c = points[face.indices[j + 1]!]!;
          if ([a, b, c].some((p) => Math.abs(p.y) > 0.00001)) continue;
          const bx = b.x - a.x,
            bz = b.z - a.z,
            cx = c.x - a.x,
            cz = c.z - a.z,
            det = bx * cz - bz * cx;
          if (Math.abs(det) < 1e-9) continue;
          const u = ((x - a.x) * cz - (z - a.z) * cx) / det,
            v = (bx * (z - a.z) - bz * (x - a.x)) / det;
          if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6)
            hits.add(mesh.materials[face.material]!.name!);
        }
    }
    assert.deepEqual(
      hits,
      new Set([expected]),
      `floor at ship ${x},${sourceZ}`,
    );
  }
  const base = instance.nodes.find((n) => n.name === 'Reactor_base')!,
    p = base.mesh!.geometry.vertices.map((v) =>
      matrixPoint(base.worldMatrix(), v),
    );
  assert.ok(Math.abs(Math.min(...p.map((v) => v.z)) + 22.68) < 1e-5);
  assert.ok(Math.abs(Math.max(...p.map((v) => v.z)) + 19.34) < 1e-5);
  ship.world.dispose();
});

void test('v49 has physical corridor glazing and equal clear widths between all room jambs', async () => {
  const bytes = await readFile(
    new URL(
      '../../examples/walking/assets/ship-v49/ship-walking.glb',
      import.meta.url,
    ),
  );
  const instance = parseGlb(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    {
      resolveImage: (_, colorSpace) =>
        new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
          colorSpace,
        }),
    },
  ).instantiate();
  shipShadowCasters(instance);
  for (const name of [
    'Reactor_corridor_glass_lower',
    'Reactor_corridor_glass_upper',
  ]) {
    const pane = instance.nodes.find((n) => n.name === name)!;
    assert.equal(pane.extras.collision, 'static');
    assert.equal(pane.castsShadow, false);
    assert.ok(Math.abs(pane.mesh!.materials[0]!.opacity! - 0.16) < 1e-7);
  }
  const report = JSON.parse(
    await readFile(
      new URL(
        '../../examples/walking/assets/ship-v49/access-report.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ) as { doors: { jambs: string[] }[] };
  assert.equal(report.doors.length, 15);
  for (const door of report.doors) {
    const bounds = door.jambs.map((name) => {
      const node = instance.nodes.find((n) => n.name === name)!;
      assert.ok(node.mesh, name);
      const points = node.mesh.geometry.vertices.map((p) =>
        matrixPoint(node.worldMatrix(), p),
      );
      return {
        min: ['x', 'y', 'z'].map((axis) =>
          Math.min(...points.map((p) => p[axis as 'x' | 'y' | 'z'])),
        ),
        max: ['x', 'y', 'z'].map((axis) =>
          Math.max(...points.map((p) => p[axis as 'x' | 'y' | 'z'])),
        ),
      };
    });
    const gap = Math.max(
      ...[0, 1, 2].map((axis) =>
        Math.max(
          bounds[0]!.min[axis]! - bounds[1]!.max[axis]!,
          bounds[1]!.min[axis]! - bounds[0]!.max[axis]!,
        ),
      ),
    );
    assert.ok(
      Math.abs(gap - 1.15) < 1e-5,
      `${door.jambs.join('/')} has ${gap}m clear`,
    );
  }
});
