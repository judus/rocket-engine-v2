import { stationLocation } from '../stations/StationDocking.js';
import { cockpitAlerts } from './CockpitAlerts.js';
import { aimProjection } from '../combat/AimProjection.js';
import { miningLaser } from '../mining/MiningDefinition.js';
import { miningView } from '../visuals/MiningView.js';
import { tractorDefinition } from '../cargo/TractorDefinition.js';
import type { ShipTractor } from '../cargo/ShipTractor.js';
import type { ShipMining } from '../mining/ShipMining.js';
import { gunfireView } from '../visuals/GunfireView.js';
import type { ShipGunfire } from '../combat/ShipGunfire.js';
import { mouseSteeringCue } from '../visuals/MouseSteeringCue.js';
import {
  Node3D,
  PerspectiveCamera,
  matrixPoint,
  directionalShadowMatrix,
  pickMesh3D,
} from '../../../src/3d/index.js';
import type {
  Light3D,
  Matrix4,
  TextureImage,
  Vec3,
} from '../../../src/3d/index.js';
import type {
  WebGLRenderTarget,
  WebGLMeshRenderer3D,
} from '../../../src/webgl/index.js';
import {
  bindAuthoredCockpitDisplays,
  authoredDisplayNames,
} from './AuthoredCockpitDisplays.js';
import { cockpitScreenLights } from '../visuals/CockpitScreenLights.js';
import {
  cockpitShadowFit,
  mergeShadowFits,
} from '../visuals/CockpitShadowFit.js';
import { mountCockpitModel } from './CockpitModel.js';
import { CockpitResponse } from './CockpitResponse.js';
import { WindshieldSurface } from './WindshieldSurface.js';
import type { WindshieldApp } from './WindshieldApp.js';
import { WindshieldHud } from './WindshieldHud.js';
import { distantSun } from '../visuals/DistantSun.js';
import { CockpitInstruments } from './CockpitInstruments.js';
import type { Ship } from '../ship/Ship.js';
import type { FlightWorld } from '../world/FlightWorld.js';

/** Shared game scene assembly and drawing. Asset/context ownership stays with its host. */
export function createCockpitScene(
  ship: Ship,
  modelRoot: Node3D,
  world: FlightWorld,
  app: WindshieldApp | null,
  gunfire: ShipGunfire | null,
  mining: ShipMining | null,
  tractor: ShipTractor | null,
  aimReady: ((projection: ReturnType<typeof aimProjection>) => void) | null,
  localLights?: (
    node: Node3D,
    base: readonly Light3D[],
  ) => readonly Light3D[] | undefined,
  portShadowFit?: { readonly center: Vec3; readonly radius: number },
) {
  const root = new Node3D('flight world'),
    rig = new Node3D('ship cockpit');
  const response = new CockpitResponse(ship);
  const { assembly } = mountCockpitModel(modelRoot);
  const field = world.field;
  root.add(field).add(rig);
  if (world.station) root.add(world.station);
  const miningEffects = mining ? miningView() : null;
  if (miningEffects) root.add(miningEffects.root);
  const gunEffects = gunfire ? gunfireView() : null;
  const asteroidWorld = world.combat;
  if (gunfire && gunEffects && asteroidWorld) {
    root.add(gunEffects.root);
  }
  rig.add(response.root);
  response.root.add(assembly);
  const instruments = new CockpitInstruments(ship, gunfire);
  const alerts = cockpitAlerts(modelRoot);
  const displays = bindAuthoredCockpitDisplays(modelRoot, [
    { image: instruments.navigation.image },
    { image: instruments.computer.image },
    ...instruments.overhead.map((display) => ({ image: display.image })),
  ]);
  const screenLights = cockpitScreenLights(
    modelRoot,
    authoredDisplayNames,
    'soft-cyan',
  );
  const pilotEye = { x: 0, y: 3.01, z: 1.35 };
  const hud = new WindshieldHud();
  const windshield = new WindshieldSurface(modelRoot, hud, pilotEye);
  hud.stabilizeInnerReticle(rig);
  aimReady?.(aimProjection(hud.stableReticle.matrix!, pilotEye));
  const steeringCue = mouseSteeringCue();
  hud.stableReticle.add(steeringCue.root);
  if (app) windshield.setDisplayImage(app.image);
  const camera = new PerspectiveCamera();
  // Metre-sized cockpit near the authored pilot eye; logarithmic depth retains exterior range.
  camera.near = 0.04;
  camera.far = 100000;
  const sun = distantSun();
  root.add(sun.node);
  const sunDirection = { x: -0.6, y: 0.35, z: -0.72 };
  const worldLights: readonly Light3D[] = [
    { kind: 'ambient', color: [1, 1, 1], intensity: 0.025 },
    {
      kind: 'directional',
      color: [1, 0.94, 0.82],
      intensity: 1.1,
      direction: sunDirection,
    },
  ];
  const cabinShadowFit = cockpitShadowFit(assembly);
  const fieldShadowFit = cockpitShadowFit(field);
  let sunlightShadows = true;
  return {
    setSunlightShadows(enabled: boolean) {
      sunlightShadows = enabled;
    },
    root,
    instruments,
    hud,
    windshield,
    app,
    setMouseSteering: steeringCue.update,
    setCommsMessage: (message: string) => hud.setCommsMessage(message),
    update(dt: number) {
      response.update(dt);
      if (mining && miningEffects)
        miningEffects.update(mining.telemetry, tractor?.telemetry ?? null);
      if (gunfire && gunEffects && asteroidWorld) {
        gunEffects.update(gunfire.telemetry);
        world.asteroids.forEach(({ node, id }) => {
          node.visible = asteroidWorld.isAlive(id);
        });
      }
    },
    draw(
      renderer: WebGLMeshRenderer3D,
      width: number,
      height: number,
      sky: TextureImage,
      target?: WebGLRenderTarget,
    ) {
      const b = ship.telemetry.body,
        p = b.positionM;
      const r = ship.body.localToWorld({ x: 1, y: 0, z: 0 }),
        u = ship.body.localToWorld({ x: 0, y: 1, z: 0 }),
        f = ship.body.localToWorld({ x: 0, y: 0, z: 1 });
      const pose: Matrix4 = [
        r.x,
        r.y,
        r.z,
        0,
        u.x,
        u.y,
        u.z,
        0,
        f.x,
        f.y,
        f.z,
        0,
        p.x,
        p.y,
        p.z,
        1,
      ];
      rig.matrix = pose;
      const eye = matrixPoint(pose, pilotEye);
      camera.x = eye.x;
      camera.y = eye.y;
      camera.z = eye.z;
      camera.yaw = b.yawRadians;
      camera.pitch = b.pitchRadians;
      camera.roll = b.rollRadians;
      sun.update(eye, sunDirection);
      alerts(
        ship.computer.telemetry.alerts.some(
          (alert) => alert.severity === 'warning',
        ),
        ship.computer.telemetry.alerts.some(
          (alert) => alert.severity === 'critical',
        ),
      );
      const targeting = gunfire?.telemetry.targeting;
      const miningReading = mining?.telemetry;
      const collection = tractor?.telemetry;
      hud.setCollectionMessage(
        collection && (collection.selected || collection.pulling.length > 0)
          ? `TRACTOR ${collection.status.toUpperCase()} · ${tractorDefinition.rangeM} m · CARGO ${collection.cargoUnits}`
          : '',
      );
      const status = miningReading?.selected
        ? {
            ...instruments.status,
            weapons: `${ship.mounts.telemetry.selectedGroupId.toUpperCase()} · MINING LASER · ${miningReading.status.toUpperCase()}`,
            target: miningReading.targetId
              ? `${world.label(miningReading.targetId)} · ${(miningReading.distanceM / 1000).toFixed(2)} km · ORE ${miningReading.oreRemaining} · LOOSE ${collection ? collection.objects.reduce((sum, object) => sum + (object.quantities.ore ?? 0), 0) : miningReading.fragments.reduce((sum, fragment) => sum + fragment.ore, 0)}`
              : `MINING RANGE ${(miningLaser.rangeM / 1000).toFixed(1)} km · NO TARGET`,
          }
        : instruments.status;
      hud.update(
        !miningReading?.selected &&
          targeting &&
          ship.navigation.telemetry.destination?.id !== stationLocation.id
          ? {
              ...status,
              target: targeting.targetId
                ? `${world.label(targeting.targetId)} · ${(targeting.distanceM / 1000).toFixed(2)} km · ${targeting.tracking ? 'TRACKING' : 'LOCKED'}`
                : 'NO TARGET',
            }
          : status,
      );
      if (targeting) hud.updateTargeting(targeting);
      const shadowFit = mergeShadowFits(
        {
          center: matrixPoint(
            response.root.worldMatrix(),
            cabinShadowFit.center,
          ),
          radius: cabinShadowFit.radius + 0.3,
        },
        portShadowFit &&
          Math.hypot(
            eye.x - portShadowFit.center.x,
            eye.y - portShadowFit.center.y,
            eye.z - portShadowFit.center.z,
          ) < 8000
          ? portShadowFit
          : fieldShadowFit,
      );
      return renderer.render(root, camera, width, height, {
        frustumCulling: true,
        ...(target ? { target } : {}),
        ...(sunlightShadows
          ? {
              shadow: {
                lightIndex: 1,
                matrix: directionalShadowMatrix(
                  sunDirection,
                  shadowFit.center,
                  Math.ceil((shadowFit.radius * 1.05) / 128) * 128,
                  Math.ceil((shadowFit.radius * 2.2) / 128) * 128,
                  4096,
                ),
                detail: {
                  matrix: directionalShadowMatrix(
                    sunDirection,
                    matrixPoint(
                      response.root.worldMatrix(),
                      cabinShadowFit.center,
                    ),
                    Math.ceil(cabinShadowFit.radius + 1),
                    16384,
                    4096,
                  ),
                  resolution: 4096,
                  // Millimetre-scale receiver bias despite the long sunward capture.
                  bias: 0.003 / 16384,
                  slopeBias: 0.004 / 16384,
                  filter: 'pcf' as const,
                },
                resolution: 4096,
                bias: 0.0003,
                slopeBias: 0.001,
                filter: 'pcf' as const,
              },
            }
          : {}),
        clearColor: [0, 0, 0],
        background: { image: sky, yaw: Math.PI / 2 },
        ...(localLights
          ? {
              lightsForNode: (node: Node3D) => localLights(node, worldLights),
            }
          : {}),
        lights: [
          ...worldLights,
          // Soft warm ceiling fill counters the darkest cabin faces without changing sunlight.
          {
            kind: 'point',
            position: matrixPoint(pose, {
              x: pilotEye.x,
              y: pilotEye.y + 0.35,
              z: pilotEye.z - 0.4,
            }),
            color: [1, 0.9, 0.76],
            intensity: 0.7,
            minimumDistance: 1.5,
          },
          ...screenLights(0.25, true),
        ],
        lightingEnabled: true,
        materialResponseEnabled: true,
        normalMappingEnabled: true,
      });
    },
    click(x: number, y: number, width: number, height: number) {
      // HUD glyphs are presentation, not selectable occluders. The authored
      // cockpit (including invisible panes) and dashboard compete by hit depth.
      const projection = new Set<Node3D>([
        ...windshield.screens,
        windshield.screen,
        windshield.callScreen,
      ]);
      hud.root.traverse((node) => projection.add(node));
      const hit = pickMesh3D(
        assembly,
        camera,
        width,
        height,
        x,
        y,
        (node) => !projection.has(node),
      );
      if (
        hit?.node === windshield.pane &&
        hit.uv &&
        windshield.mode === 'display'
      )
        app?.click(hit.uv[0], hit.uv[1]);
      if (hit && hit.node === displays[1] && hit.uv)
        instruments.clickComputer(
          hit.uv[0] * instruments.computer.image.width,
          hit.uv[1] * instruments.computer.image.height,
        );
      if (hit?.node === displays[0]) instruments.nextDestination();
    },
  };
}
