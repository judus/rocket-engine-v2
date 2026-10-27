import { Rocket, Scene2D, Input, firstPersonInput } from '../../src/index.js';
import { PerspectiveCamera } from '../../src/3d/index.js';
import { WebGLSurface, WebGLMeshRenderer3D } from '../../src/webgl/index.js';
import {
  CollisionWorld3D,
  KinematicCharacter3D,
} from '../../src/physics/3d/index.js';
import { ShipMetrics } from './ShipMetrics.js';
import { ShipGlow } from './ShipGlow.js';
import type { BloomOptions, ToneMapping3D } from '../../src/webgl/index.js';
import { MovingCourse } from './MovingCourse.js';
import type {
  Light3D,
  Node3D,
  Vec3,
  PointShadows3D,
  EnvironmentLight3D,
} from '../../src/3d/index.js';
export interface WalkingLocation {
  readonly id: string;
  readonly label: string;
  readonly feet: Readonly<Vec3>;
  readonly yaw: number;
}
export interface WalkingDemoCourse {
  readonly root: Node3D;
  readonly world: CollisionWorld3D;
  readonly spawns: readonly WalkingLocation[];
  readonly platforms: MovingCourse | null;
  readonly summary: string;
  readonly presentation?: {
    readonly textured: boolean;
    readonly pointShadows?: PointShadows3D;
    readonly pointShadowsEnabled?: boolean;
    readonly toneMapping?: ToneMapping3D;
    readonly exposure?: number;
    readonly environment?: EnvironmentLight3D | undefined;
    readonly bloom?: BloomOptions;
    readonly bloomEnabled?: boolean;
    readonly antialiasEnabled?: boolean;
    readonly contactShadingEnabled?: boolean;
    readonly profileEnabled?: boolean;
    readonly lights: readonly Light3D[];
    readonly lightsForNode: (node: Node3D) => readonly Light3D[];
  };
}
export function runWalkingDemo(
  createCourse: () => WalkingDemoCourse | Promise<WalkingDemoCourse>,
): void {
  const host = document.querySelector<HTMLElement>('#walking-view')!;
  const status = document.querySelector<HTMLOutputElement>('#walking-status')!;
  const capture = document.querySelector<HTMLInputElement>('#mouse-capture')!;
  const pause = document.querySelector<HTMLButtonElement>('#pause')!;
  const restart = document.querySelector<HTMLButtonElement>('#restart')!;
  const platformsButton =
    document.querySelector<HTMLButtonElement>('#platforms-toggle');
  const state = document.querySelector<HTMLElement>('#walking-state')!;
  let app: Rocket | undefined,
    starting = false;
  async function start() {
    if (starting) return;
    starting = true;
    restart.disabled = capture.disabled = true;
    try {
      await app?.dispose();
      const application = new Rocket({
        fixed: {},
        performance: true,
        onError(error) {
          status.value = String(error);
          state.textContent = 'ERROR';
        },
      });
      app = application;
      const { root, world, platforms, spawns, summary, presentation } =
        await createCourse();
      const spawn = spawns[0]!;
      const character = new KinematicCharacter3D(world, spawn.feet);
      const camera = new PerspectiveCamera();
      camera.near = 0.04;
      camera.far = 100;
      camera.verticalFov = (Math.PI * 70) / 180;
      camera.yaw = spawn.yaw;
      camera.pitch = -0.06;
      let profileText = '';
      let draws = 0,
        triangles = 0;
      let lookYaw = spawn.yaw,
        jump = false,
        paused = false,
        eyeY = spawn.feet.y + 1.62,
        resets = 0,
        platformsRunning = true;
      const scene = application.scene(
        new Scene2D({
          fixedUpdate(dt) {
            if (paused) return;
            platforms?.request(dt, platformsRunning);
            world.step(dt);
            character.step(dt, {
              forward: controls.value('forward'),
              right: controls.value('right'),
              yaw: lookYaw,
              sprint: controls.value('sprint') !== 0,
              jump,
            });
            jump = false;
            if (character.telemetry.feet.y < -12) {
              character.teleport(spawn.feet);
              resets++;
            }
          },
          update(dt) {
            if (!paused) {
              lookYaw +=
                controls.value('lookX') + controls.value('turn') * dt * 1.5;
              camera.pitch = Math.max(
                -1.35,
                Math.min(
                  1.35,
                  camera.pitch -
                    controls.value('lookY') +
                    controls.value('tilt') * dt,
                ),
              );
            }
            const alpha = paused ? 1 : application.fixed!.alpha;
            const pose = character.sample(alpha);
            camera.yaw = character.sampleHeading(lookYaw, alpha);
            camera.x = pose.x;
            camera.z = pose.z;
            const target = pose.y + 1.62;
            eyeY = platforms?.isPlatform(character.telemetry.groundColliderId)
              ? target
              : Math.min(
                  target,
                  eyeY + (target - eyeY) * (1 - Math.exp(-20 * dt)),
                );
            camera.y = eyeY;
            const t = character.telemetry,
              stats = world.stats;
            state.textContent = paused
              ? 'PAUSED'
              : t.grounded
                ? platforms?.isPlatform(t.groundColliderId)
                  ? `RIDING ${t.groundColliderId!.toUpperCase()}`
                  : 'GROUNDED'
                : 'AIRBORNE';
            const motion = platforms
              ? ` · turntable ${(((platforms.turntable.telemetry.yaw * 180) / Math.PI) % 360).toFixed(0)}° · lift ${(platforms.lift.telemetry.position.y + 0.1).toFixed(2)} m${platforms.lift.telemetry.blockedBy ? ` blocked by ${platforms.lift.telemetry.blockedBy}` : ''} · shuttle x${platforms.shuttle.telemetry.position.x.toFixed(2)} m`
              : '';
            const text = `Feet ${t.feet.x.toFixed(2)}, ${t.feet.y.toFixed(2)}, ${t.feet.z.toFixed(2)} m · ${t.grounded ? 'grounded' : 'airborne'} · support ${t.groundColliderId ?? 'none'} · facing ${(((camera.yaw * 180) / Math.PI) % 360).toFixed(0)}°${motion} · ${stats.triangles} collision triangles · last query ${stats.testedTriangles} candidates · resets ${resets} · ${summary} · ${draws} draws / ${triangles} drawn triangles · ${application.performance?.fps?.toFixed(0) ?? '…'} FPS${profileText ? ` · ${profileText}` : ''}`;
            if (status.value !== text) status.value = text;
            surface.canvas.setAttribute(
              'aria-label',
              `Walking viewport. ${text}`,
            );
          },
        }),
      );
      scene.own(world);
      scene.own(character);
      const surface = scene.own(
        new WebGLSurface({
          target: host,
          scene,
          label: 'Walking viewport',
          onError(error) {
            status.value = String(error);
            state.textContent = 'ERROR';
          },
        }),
      );
      const gpu = surface.manage((gl) => {
        const value = new WebGLMeshRenderer3D(gl, {
          lighting: true,
          ...(presentation?.textured
            ? {
                textures: true,
                materialResponse: true,
                materialMaps: true,
                normalMapping: true,
                pointShadows: !!presentation.pointShadows,
                environment: !!presentation.environment,
              }
            : {}),
        });
        return { value, dispose: () => value.dispose() };
      });
      const glow = presentation?.bloom
        ? surface.manage((gl) => {
            const value = new ShipGlow(gl);
            return { value, dispose: () => value.dispose() };
          })
        : undefined;
      const metrics = presentation?.bloom
        ? surface.manage((gl) => {
            const value = new ShipMetrics(gl);
            return { value, dispose: () => value.dispose() };
          })
        : undefined;
      const controls = application
        .use(Input)
        .actions(scene)
        .use(firstPersonInput);
      controls.bind(surface, {
        capture: capture.checked ? 'pointer-lock' : 'focus',
      });
      controls.on('jump', (event) => {
        if (event.cancelled) jump = false;
        else if (event.value && !paused) jump = true;
      });
      controls.on('reset', (event) => {
        if (!event.value || event.cancelled) return;
        character.teleport(spawn.feet);
        eyeY = spawn.feet.y + 1.62;
        jump = false;
      });
      const events = new AbortController();
      scene.own((): undefined => {
        events.abort();
      });
      const locations = new Map(
        spawns.map((location) => [location.id, () => location] as const),
      );
      if (platforms)
        for (const id of ['lift', 'shuttle', 'turntable'] as const) {
          locations.set(id, () => ({
            id,
            label: `Ride ${id}`,
            ...platforms.location(id),
          }));
        }
      const locationButtons =
        document.querySelector<HTMLElement>('.walk-locations')!;
      locationButtons.replaceChildren();
      for (const [id, readLocation] of locations) {
        const button = document.createElement('button');
        button.textContent = readLocation().label;
        button.dataset.spawn = id;
        button.addEventListener(
          'click',
          () => {
            const location = readLocation();
            character.teleport(location.feet);
            lookYaw = location.yaw - character.telemetry.carrierYaw;
            camera.pitch = -0.06;
            eyeY = location.feet.y + 1.62;
            jump = false;
            controls.activate();
          },
          { signal: events.signal },
        );
        locationButtons.append(button);
      }
      if (platformsButton) {
        platformsButton.hidden = !platforms;
        platformsButton.textContent = 'Stop platforms';
        platformsButton.addEventListener(
          'click',
          () => {
            platformsRunning = !platformsRunning;
            platformsButton.textContent = platformsRunning
              ? 'Stop platforms'
              : 'Start platforms';
          },
          { signal: events.signal },
        );
      }
      pause.textContent = 'Pause';
      pause.addEventListener(
        'click',
        () => {
          paused = !paused;
          jump = false;
          controls.setEnabled(!paused);
          pause.textContent = paused ? 'Resume' : 'Pause';
        },
        { signal: events.signal },
      );
      application.presentation({
        scene,
        render() {
          platforms?.present(paused ? 1 : application.fixed!.alpha);
          surface.resize(1, 16 / 9);
          const renderer = gpu.current;
          if (renderer) {
            const frame: NonNullable<
              Parameters<WebGLMeshRenderer3D['render']>[4]
            > = {
              clearColor: [0.035, 0.05, 0.075],
              ...(presentation?.pointShadows
                ? {
                    pointShadows: presentation.pointShadows,
                    pointShadowsEnabled:
                      presentation.pointShadowsEnabled ?? true,
                  }
                : {}),
              ...(presentation?.toneMapping
                ? { toneMapping: presentation.toneMapping }
                : {}),
              ...(presentation?.exposure !== undefined
                ? { exposure: presentation.exposure }
                : {}),
              ...(presentation?.environment
                ? { environment: presentation.environment }
                : {}),
              frustumCulling: true,
              ...(presentation
                ? { lightsForNode: presentation.lightsForNode }
                : {}),
              lights: presentation?.lights ?? [
                { kind: 'ambient', color: [0.75, 0.87, 1], intensity: 0.65 },
                {
                  kind: 'directional',
                  color: [1, 0.93, 0.79],
                  direction: { x: -0.4, y: 1, z: -0.3 },
                  intensity: 0.8,
                },
              ],
            };
            const post = glow?.current;
            const measure = presentation?.profileEnabled
              ? metrics?.current
              : null;
            const mode = [
              presentation?.bloomEnabled,
              presentation?.antialiasEnabled,
              presentation?.contactShadingEnabled,
              presentation?.environment?.intensity,
              presentation?.pointShadowsEnabled,
              presentation?.toneMapping,
              surface.canvas.width,
              surface.canvas.height,
            ].join(':');
            measure?.begin(mode);
            try {
              const usePost =
                presentation?.bloomEnabled !== false ||
                presentation?.antialiasEnabled ||
                presentation?.contactShadingEnabled;
              const stats =
                post && presentation?.bloom && usePost
                  ? post.render(
                      renderer,
                      root,
                      camera,
                      surface.canvas.width,
                      surface.canvas.height,
                      frame,
                      {
                        ...presentation.bloom,
                        strength:
                          presentation.bloomEnabled === false
                            ? 0
                            : (presentation.bloom.strength ?? 0.6),
                        antialias: presentation.antialiasEnabled ?? false,
                      },
                      presentation.contactShadingEnabled ?? false,
                    )
                  : renderer.render(
                      root,
                      camera,
                      surface.canvas.width,
                      surface.canvas.height,
                      frame,
                    );
              draws = stats.drawCalls;
              triangles = stats.triangles;
            } finally {
              measure?.end();
            }
            profileText = measure?.text ?? '';
          }
        },
      });
      await application.start();
    } finally {
      starting = false;
      restart.disabled = capture.disabled = false;
    }
  }
  restart.addEventListener('click', () => {
    void start().catch(fail);
  });
  capture.addEventListener('change', () => {
    void start().catch(fail);
  });
  function fail(error: unknown) {
    status.value = String(error);
    state.textContent = 'ERROR';
  }
  window.addEventListener(
    'pagehide',
    () => {
      void app?.dispose().catch(fail);
    },
    { once: true },
  );
  void start().catch(fail);
}
