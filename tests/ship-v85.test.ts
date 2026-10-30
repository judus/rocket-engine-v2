import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import {
  matrixPoint,
  pickMesh3D,
  PerspectiveCamera,
  parseGlb,
  TextureImage,
  embeddedGlbImages,
} from '../src/3d/index.js';
import { shipVisibility } from '../games/farwake/interior/ShipVisibility.js';
import { installWalkingShip } from '../games/farwake/interior/ShipAsset.js';
import {
  readSeatAnchors,
  seatCameraGeometry,
} from '../games/farwake/interior/SeatAnchors.js';
import { SeatTransition } from '../games/farwake/interior/SeatTransition.js';
import { shipVersions } from '../examples/walking/ShipVersions.js';
import { shipShadowCasters } from '../games/farwake/interior/ShipShadows.js';
import { KinematicCharacter3D } from '../src/physics/3d/index.js';

for (const version of ['v85', 'v86', 'v94', 'v95', 'v97'] as const)
  void test(`${version} pinned delivery loads all materials, has complete collisions and supports the new pilot sit/stand path`, async () => {
    const base = new URL(
      `../../examples/walking/assets/ship-${version}/`,
      import.meta.url,
    );
    const bytes = await readFile(new URL('ship-walking.glb', base));
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      shipVersions[version].sha256,
    );
    assert.ok(bytes.length < 64 * 1024 * 1024);
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    );
    const images = embeddedGlbImages(buffer);
    assert.equal(
      images.length,
      version === 'v95' || version === 'v97'
        ? 121
        : version === 'v94'
          ? 124
          : 120,
    );
    let pixels = 0;
    for (const image of images) {
      const png = new DataView(
        image.bytes.buffer,
        image.bytes.byteOffset,
        image.bytes.byteLength,
      );
      const w = png.getUint32(16),
        h = png.getUint32(20);
      assert.ok(w <= 512 && h <= 512);
      pixels += w * h;
    }
    assert.ok(pixels <= 67108864);
    const instance = parseGlb(buffer, {
      resolveImage: (_index, colorSpace) =>
        new TextureImage(1, 1, new Uint8Array([128, 128, 255, 255]), {
          colorSpace,
        }),
    }).instantiate();
    assert.equal(
      shipShadowCasters(instance),
      version === 'v95' || version === 'v97'
        ? 1328
        : version === 'v94'
          ? 1377
          : 1397,
    );
    assert.equal(instance.lights.length, 30);
    for (const name of [
      'DisplayMainLeft',
      'DisplayMainRight',
      'DisplayOverhead01',
      'DisplayOverhead02',
      'DisplayOverhead03',
    ])
      assert.equal(
        instance.nodes.find((n) => n.name === name)?.extras.liveDisplay,
        true,
      );
    let emissive = 0;
    instance.root.traverse((n) => {
      for (const m of n.mesh?.materials ?? [])
        if (m.emissiveTexture) {
          emissive++;
          assert.equal(m.emissiveTexture.image.colorSpace, 'srgb');
          assert.ok(m.emissiveFactor!.some((v) => v > 0));
        }
    });
    assert.ok(emissive > 0);
    const visibility =
      version !== 'v85'
        ? shipVisibility(
            JSON.parse(
              await readFile(new URL('visibility.json', base), 'utf8'),
            ),
            shipVersions[version].sha256,
            instance.root,
            instance.nodes,
          )
        : null;
    const ship = installWalkingShip(instance);
    if (visibility) {
      const all = new Set(visibility.graph.cells.map((c) => c.id));
      assert.equal(all.has('shared-circulation'), false);
      let cullable = 0;
      instance.root.traverse((node) => {
        if (!node.mesh) return;
        const key = visibility.partitionForNode(node);
        assert.ok(visibility.visible(key, all));
        if (!visibility.visible(key, new Set())) cullable++;
      });
      assert.ok(
        cullable > 800,
        'delivery classifies structure and cockpit as well as furnishings',
      );
      for (const point of [
        ...ship.spawns,
        ...ship.route,
        ...[2.16, 2.3, 3.8].map((y) => ({
          id: 'stair seam',
          feet: { x: 4.673, y: y - 1.62, z: -13.831 },
        })),
      ]) {
        const eye = new PerspectiveCamera();
        Object.assign(eye, { ...point.feet, y: point.feet.y + 1.62 });
        for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          eye.yaw = yaw;
          for (const pitch of [-0.7, 0, 0.7]) {
            eye.pitch = pitch;
            const view = visibility.graph.visible(eye, 800, 600);
            assert.equal(view.conservative, false, point.id);
            // Independent geometry query: the surface directly in sight must never
            // disappear because its room was culled (especially walls/ceilings).
            const hit = pickMesh3D(instance.root, eye, 800, 600, 400, 300);
            if (hit) {
              const min = { x: Infinity, y: Infinity, z: Infinity };
              const max = { x: -Infinity, y: -Infinity, z: -Infinity };
              const matrix = hit.node.worldMatrix();
              for (const vertex of hit.node.mesh!.geometry.vertices) {
                const p = matrixPoint(matrix, vertex);
                for (const axis of ['x', 'y', 'z'] as const) {
                  min[axis] = Math.min(min[axis], p[axis]);
                  max[axis] = Math.max(max[axis], p[axis]);
                }
              }
              assert.ok(
                visibility.visibleBounds(
                  visibility.partitionForNode(hit.node),
                  view,
                  { min, max },
                ),
                `${point.id}: visible ${hit.node.name} culled at ${yaw}/${pitch}`,
              );
            }
          }
        }
      }
    }
    if (version !== 'v85') {
      // Captured cockpit position: idle support probes previously scanned thousands
      // of detailed shell triangles every tick despite an immediate floor contact.
      const position = { x: 0.636, y: 1.812, z: 1.013 };
      const standing = new KinematicCharacter3D(ship.world, position);
      try {
        for (let tick = 0; tick < 60; tick++) {
          ship.world.step(1 / 60);
          standing.step(1 / 60, {
            forward: 0,
            right: 0,
            yaw: 0,
            sprint: false,
            jump: false,
          });
          // The rounded capture position needs one tick to settle onto the floor.
          if (tick > 0) {
            assert.equal(standing.telemetry.grounded, true);
            assert.ok(ship.world.stats.testedTriangles < 200);
          }
        }
        const feet = standing.telemetry.feet;
        assert.ok(
          Math.hypot(
            feet.x - position.x,
            feet.y - position.y,
            feet.z - position.z,
          ) < 1e-5,
        );
      } finally {
        standing.dispose();
      }
    }
    const camera = seatCameraGeometry(instance);
    const anchors = readSeatAnchors(
      JSON.parse(await readFile(new URL('pilot-seat.json', base), 'utf8')),
      shipVersions[version].sha256,
    );
    const authoredEye = instance.nodes.find((n) => n.name === 'PilotEye')!;
    const eyeWorld = matrixPoint(authoredEye.worldMatrix(), {
      x: 0,
      y: 0,
      z: 0,
    });
    assert.ok(
      Math.hypot(
        eyeWorld.x - anchors.seated.eye.x,
        eyeWorld.y - anchors.seated.eye.y,
        eyeWorld.z - anchors.seated.eye.z,
      ) < 0.001,
    );
    const actor = new KinematicCharacter3D(ship.world, anchors.approach.feet);
    const idle = { forward: 0, right: 0, yaw: 0, sprint: false, jump: false };
    try {
      ship.world.step(1 / 60);
      actor.step(1 / 60, idle);
      assert.equal(actor.telemetry.grounded, true);
      const seat = new SeatTransition(anchors, ship.world, actor, camera);
      assert.equal(seat.available, true);
      for (let repeat = 0; repeat < 3; repeat++) {
        assert.equal(
          seat.request({ eye: anchors.eyePath[0]!, yaw: 0, pitch: 0 }),
          true,
        );
        seat.advance(1.2);
        assert.equal(seat.mode, 'seated');
        assert.deepEqual(seat.pose.eye, anchors.seated.eye);
        assert.equal(
          seat.request({ ...anchors.seated, yaw: 0.3, pitch: 0.1 }),
          true,
        );
        seat.advance(1.2);
        assert.equal(seat.mode, 'walking');
        ship.world.step(1 / 60);
        actor.step(1 / 60, idle);
        assert.equal(actor.telemetry.grounded, true);
      }
      function travel(
        target: { x: number; y: number; z: number },
        label: string,
      ): void {
        for (let i = 0; i < 900; i++) {
          const here = actor.telemetry.feet,
            dx = target.x - here.x,
            dz = target.z - here.z;
          const distance = Math.hypot(dx, dz);
          if (visibility && i % 30 === 0) {
            const eye = new PerspectiveCamera();
            Object.assign(eye, { ...here, y: here.y + 1.62 });
            eye.yaw = Math.atan2(dx, dz);
            assert.equal(
              visibility.graph.visible(eye, 800, 600).conservative,
              false,
              `${label}: missing coverage along walking path`,
            );
          }
          if (distance < 0.025) break;
          ship.world.step(1 / 60);
          actor.step(1 / 60, {
            ...idle,
            yaw: Math.atan2(dx, dz),
            forward: Math.min(1, distance / (actor.profile.speed / 60)),
          });
        }
        for (let i = 0; i < 20; i++) {
          ship.world.step(1 / 60);
          actor.step(1 / 60, idle);
        }
        const here = actor.telemetry.feet;
        assert.ok(
          Math.hypot(here.x - target.x, here.z - target.z) < 0.03,
          `${label}: blocked at ${JSON.stringify(here)}`,
        );
        assert.ok(
          Math.abs(here.y - target.y) < 0.16,
          `${label}: wrong height ${here.y}`,
        );
        assert.equal(actor.telemetry.grounded, true, label);
        assert.equal(ship.world.overlaps(here, actor.profile), false, label);
      }
      travel({ x: 0, y: 2.35, z: -2 }, 'new cockpit stairs up');
      travel(anchors.approach.feet, 'new cockpit stairs down');
      const points = new Map(ship.route.map((p) => [p.id, p.feet]));
      const point = (id: string) => points.get(id)!;
      const top = point('stair-top'),
        turn = point('stair-turn'),
        bottom = point('stair-bottom');
      travel({ x: 0, y: 2.35, z: -2 }, 'cockpit departure');
      for (const room of ['production', 'situation']) {
        travel(
          { x: 0, y: 2.35, z: point(`${room}-door`).z },
          `${room} approach`,
        );
        travel(point(`${room}-inside`), room);
        travel({ x: 0, y: 2.35, z: point(`${room}-door`).z }, `${room} exit`);
      }
      travel({ x: 0, y: 2.35, z: top.z }, 'main stairs approach');
      travel(top, 'main stairs top');
      travel({ x: turn.x, y: turn.y, z: top.z }, 'upper flight');
      travel(turn, 'turn');
      travel({ x: turn.x, y: turn.y, z: bottom.z }, 'lower flight approach');
      travel(bottom, 'main stairs bottom');
      travel({ x: 0, y: 0, z: bottom.z }, 'lower corridor');
      travel({ x: 0, y: 0, z: point('cabin-04-door').z }, 'cabin approach');
      travel(point('cabin-04-inside'), 'cabin interior');
      travel({ x: 0, y: 0, z: point('cabin-04-door').z }, 'cabin exit');
    } finally {
      actor.dispose();
      camera.dispose();
      ship.world.dispose();
    }
  });
