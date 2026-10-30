import { staticSceneBatches } from '../../../src/3d/index.js';
import { videoSurfaceScale } from '../settings/VideoSettings.js';
import type { VideoSettings } from '../settings/VideoSettings.js';
import { Input, firstPersonInput } from '../../../src/index.js';
import type { Rocket } from '../../../src/index.js';
import { Stage2D } from '../../../src/experimental/index.js';
import type { SceneNavigator } from '../../../src/experimental/index.js';
import { bindAuthoredCockpitDisplays } from '../presentation/AuthoredCockpitDisplays.js';
import type { CockpitInstruments } from '../presentation/CockpitInstruments.js';
import { PerspectiveCamera } from '../../../src/3d/index.js';
import {
  decodeTexturedGlb,
  WebGLSurface,
  WebGLMeshRenderer3D,
} from '../../../src/webgl/index.js';
import { KinematicCharacter3D } from '../../../src/physics/3d/index.js';
import { installWalkingShip } from '../interior/ShipAsset.js';
import {
  readSeatAnchors,
  seatCameraGeometry,
} from '../interior/SeatAnchors.js';
import { SeatTransition } from '../interior/SeatTransition.js';
import { shipVisibility } from '../interior/ShipVisibility.js';
import { shipMood } from '../interior/ShipMood.js';
import { shipShadowCasters } from '../interior/ShipShadows.js';
import { shipPresentation } from '../interior/ShipPresentation.js';
import { ShipGlow } from '../interior/ShipGlow.js';

const walkingHash =
  '37957cbff2cb84f2f952e7a8455824c31476b252de176dc86fab46033b289eab';
/** Aboard presentation uses the game's existing runtime and fixed interval. It never steps the session. */
export async function createWalkingView(
  runtime: Rocket,
  navigator: SceneNavigator,
  host: HTMLElement,
  signal: AbortSignal,
  navigate: (route: string) => void,
  compartments: () => void,
  onError: (error: unknown) => void,
  instruments: CockpitInstruments,
  video: () => VideoSettings,
) {
  const base = new URL(
    '../../../../examples/walking/assets/ship-v97/',
    import.meta.url,
  );
  const [asset, anchorResponse, visibilityResponse] = await Promise.all([
    fetch(new URL('ship-walking.glb', base), { signal }),
    fetch(new URL('pilot-seat.json', base), { signal }),
    fetch(new URL('visibility.json', base), { signal }),
  ]);
  if (!asset.ok || !anchorResponse.ok || !visibilityResponse.ok)
    throw new Error('Cannot load aboard ship, seat anchors and visibility map');
  const bytes = await asset.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
  if (hash !== walkingHash)
    throw new Error('Aboard asset does not match the pinned ship delivery');
  const anchors = readSeatAnchors(await anchorResponse.json(), hash);
  const model = await decodeTexturedGlb(bytes, { maxImages: 128 });
  signal.throwIfAborted();
  const instance = model.instantiate();
  bindAuthoredCockpitDisplays(instance.root, [
    { image: instruments.navigation.image },
    { image: instruments.computer.image },
    ...instruments.overhead.map((display) => ({ image: display.image })),
  ]);
  shipShadowCasters(instance);
  const visibility = shipVisibility(
    await visibilityResponse.json(),
    hash,
    instance.root,
    instance.nodes,
  );
  const ship = installWalkingShip(instance);
  for (const node of instance.nodes)
    if (
      node.extras.walkingRole === 'review' ||
      node.extras.lookdevOverlay === true
    )
      node.visible = false;
  const lighting = shipMood(instance);
  const on = { checked: true },
    off = { checked: false };
  const presentation = shipPresentation(
    lighting,
    'spot',
    {
      shadows: on,
      tone: on,
      indirect: on,
      glow: on,
      antialias: on,
      contact: on,
      profile: off,
    },
    true,
    0.08,
  );
  const renderShip = staticSceneBatches(ship.root, {
    cellSize: 4,
    partitionForNode: visibility.partitionForNode,
    lightsForNode: presentation.lightsForNode,
  });
  let portalCulling = true;
  const actor = new KinematicCharacter3D(ship.world, anchors.approach.feet);
  const cameraGeometry = seatCameraGeometry(instance);
  const seat = new SeatTransition(anchors, ship.world, actor, cameraGeometry);
  const camera = new PerspectiveCamera();
  camera.near = 0.04;
  camera.far = 100;
  camera.verticalFov = (Math.PI * 70) / 180;
  let yaw = anchors.exit.yaw,
    pitch = 0,
    jump = false,
    eyeY = anchors.exit.feet.y + 1.62;
  const profile = new URLSearchParams(location.search).has('profile');
  const metrics = document.createElement('output');
  metrics.className = 'aboard-metrics';
  metrics.hidden = !profile;
  host.append(metrics);
  let samples = 0,
    submitMs = 0,
    reportAt = 0;
  const toolbar = document.createElement('div');
  toolbar.className = 'aboard-toolbar';
  const interact = document.createElement('button');
  const rooms = document.createElement('button');
  rooms.textContent = 'Compartments';
  const status = document.createElement('output');
  const lookMode = document.createElement('button');
  lookMode.textContent = 'Use keyboard look';
  const pause = document.createElement('button');
  pause.textContent = 'Pause';
  pause.addEventListener('click', () => navigate('menu'), { signal });
  toolbar.append(interact, rooms, lookMode, pause, status);
  const profilePositions: HTMLButtonElement[] = [];
  if (profile) {
    const culling = document.createElement('button');
    culling.textContent = 'Room culling: on';
    culling.addEventListener(
      'click',
      () => {
        portalCulling = !portalCulling;
        culling.textContent = `Room culling: ${portalCulling ? 'on' : 'off'}`;
        samples = submitMs = 0;
        reportAt = performance.now();
      },
      { signal },
    );
    toolbar.append(culling);
    for (const location of [
      { id: 'pilot exit', feet: anchors.exit.feet, yaw: anchors.exit.yaw },
      {
        id: 'cockpit side',
        feet: { x: 0.636, y: 1.812, z: 1.013 },
        yaw: -2.24,
      },
      {
        id: 'galley stair join',
        feet: { x: 4.415, y: 1.177, z: -13.644 },
        yaw: -7.002,
      },
      ...ship.spawns,
      ...ship.route
        .filter((point) => point.id.startsWith('stair-'))
        .map((point) => ({ ...point, yaw: Math.PI })),
    ]) {
      const button = document.createElement('button');
      button.textContent = `Profile: ${location.id}`;
      button.disabled = true;
      button.addEventListener(
        'click',
        () => {
          actor.teleport(location.feet);
          yaw = location.yaw;
          pitch = 0;
          eyeY = location.feet.y + 1.62;
          samples = submitMs = 0;
          reportAt = performance.now();
        },
        { signal },
      );
      profilePositions.push(button);
      toolbar.append(button);
    }
  }
  host.append(toolbar);
  let physicsMs = 0,
    physicsSteps = 0;
  const scene = new Stage2D({
    fixed: true,
    fixedUpdate(dt): undefined {
      if (document.visibilityState === 'hidden') return;
      const physicsStarted = profile ? performance.now() : 0;
      ship.world.step(dt);
      actor.step(dt, {
        forward: seat.walking ? controls.value('forward') : 0,
        right: seat.walking ? controls.value('right') : 0,
        yaw,
        sprint: controls.value('sprint') !== 0,
        jump: seat.walking && jump,
      });
      if (profile) {
        physicsMs += performance.now() - physicsStarted;
        physicsSteps++;
      }
      jump = false;
      if (actor.telemetry.feet.y < -12)
        throw new Error(
          'Left the walkable ship: return to the menu and reload',
        );
      instruments.update(dt);
      const before = seat.mode;
      seat.advance(dt);
      if (before === 'sitting' && seat.mode === 'seated') {
        navigate('flight');
        return;
      }
      if (before === 'standing' && seat.walking) {
        yaw = anchors.exit.yaw;
        pitch = 0;
        eyeY = anchors.exit.feet.y + 1.62;
      }
      return undefined;
    },
    update(dt): undefined {
      if (document.visibilityState === 'hidden') return;
      if (seat.walking) {
        yaw += controls.value('lookX') + controls.value('turn') * dt * 1.5;
        pitch = Math.max(
          -1.35,
          Math.min(
            1.35,
            pitch - controls.value('lookY') + controls.value('tilt') * dt,
          ),
        );
      }
      const feet = actor.sample(runtime.fixed!.alpha);
      const target = feet.y + 1.62;
      eyeY = Math.min(
        target,
        eyeY + (target - eyeY) * (1 - Math.exp(-20 * dt)),
      );
      Object.assign(
        camera,
        seat.transitioning
          ? { ...seat.pose.eye, yaw: seat.pose.yaw, pitch: seat.pose.pitch }
          : { x: feet.x, y: eyeY, z: feet.z, yaw, pitch },
      );
      for (const button of profilePositions) button.disabled = !seat.walking;
      interact.hidden = seat.walking && !seat.available;
      interact.disabled = seat.transitioning;
      interact.textContent = seat.transitioning
        ? seat.mode === 'standing'
          ? 'Standing up…'
          : 'Taking the helm…'
        : 'Take the helm [E]';
      status.textContent =
        seat.reason ||
        `Aboard · WASD move · arrows/mouse look · Space jump · ${actor.telemetry.grounded ? 'grounded' : 'airborne'}`;
      return undefined;
    },
  });
  navigator.add('aboard:walk', { create: () => scene, retain: true });
  const surface = new WebGLSurface({
    target: host,
    scene,
    label: 'Ship interior. WASD walk, E takes the helm, Escape opens the menu.',
    onError,
  });
  const controls = runtime.use(Input).actions(scene).use(firstPersonInput);
  let captureMouse = true;
  let binding = controls.bind(surface, { capture: 'pointer-lock' });
  lookMode.addEventListener(
    'click',
    () => {
      captureMouse = !captureMouse;
      binding.dispose();
      binding = controls.bind(surface, {
        capture: captureMouse ? 'pointer-lock' : 'focus',
      });
      lookMode.textContent = captureMouse
        ? 'Use keyboard look'
        : 'Use mouse look';
      controls.activate();
    },
    { signal },
  );
  controls.map('interact', 'KeyE');
  controls
    .register('aboard-menu', 'press', () => {
      navigate('menu');
      return undefined;
    })
    .map('aboard-menu', 'Escape');
  const sit = () =>
    seat.request({
      eye: { x: camera.x, y: camera.y, z: camera.z },
      yaw: camera.yaw,
      pitch: camera.pitch,
    });
  controls.on('interact', (event) => {
    if (event.value && !event.cancelled) sit();
  });
  controls.on('jump', (event) => {
    if (event.value && !event.cancelled) jump = true;
  });
  interact.addEventListener('click', sit, { signal });
  rooms.addEventListener('click', compartments, { signal });
  const gpu = surface.manage((gl) => {
    const renderer = new WebGLMeshRenderer3D(gl, {
      lighting: true,
      textures: true,
      materialResponse: true,
      materialMaps: true,
      normalMapping: true,
      pointShadows: true,
      environment: true,
    });
    const glow = new ShipGlow(gl, profile, 'rgba16f');
    return {
      value: { renderer, glow },
      dispose() {
        glow.dispose();
        renderer.dispose();
      },
    };
  });
  runtime.presentation({
    scene: navigator,
    render() {
      if (navigator.current !== 'aboard:walk' || !gpu.current) return;
      surface.resize(
        videoSurfaceScale(video(), window.devicePixelRatio || 1),
        host.clientWidth / Math.max(1, host.clientHeight),
      );
      const started = performance.now();
      const view = portalCulling
        ? visibility.graph.visible(
            camera,
            surface.canvas.width,
            surface.canvas.height,
          )
        : null;
      const visibilityMs = profile ? performance.now() - started : 0;
      const stats = gpu.current.glow.render(
        gpu.current.renderer,
        renderShip.root,
        camera,
        surface.canvas.width,
        surface.canvas.height,
        {
          clearColor: [0.005, 0.009, 0.015],
          frustumCulling: true,
          colorVisible: (node) =>
            !view ||
            visibility.visibleBounds(
              renderShip.partitionForNode(node),
              view,
              renderShip.boundsForNode(node),
            ),
          lights: presentation.lights,
          lightsForNode: renderShip.lightsForNode,
          pointShadows: presentation.pointShadows,
          ...(presentation.environment
            ? { environment: presentation.environment }
            : {}),
        },
        {
          ...presentation.bloom,
          threshold: 1,
          strength: 0.2,
          radius: 3.6,
          toneMapping: presentation.toneMapping,
          exposure: 1,
          antialias: true,
        },
        true,
      );
      if (profile) {
        submitMs += performance.now() - started;
        samples++;
        if (started - reportAt >= 1000) {
          metrics.textContent = `${view ? `${view.cells.size}/${visibility.graph.cells.length} cells${view.conservative ? ' (conservative)' : ''}` : 'Room culling OFF'} · ${renderShip.sourceMeshes} → ${renderShip.renderMeshes} meshes · ${stats.drawCalls} draws · ${stats.triangles} triangles · CPU submit ${(submitMs / samples).toFixed(2)} ms · ${surface.canvas.width}×${surface.canvas.height}`;
          metrics.textContent += ` · eye ${camera.x.toFixed(3)},${camera.y.toFixed(3)},${camera.z.toFixed(3)} yaw ${camera.yaw.toFixed(3)} pitch ${camera.pitch.toFixed(3)} · visibility ${visibilityMs.toFixed(2)} ms / ${view?.traversed ?? 0} paths · physics ${(physicsMs / Math.max(1, physicsSteps)).toFixed(2)} ms/step (${physicsSteps}) · uploads ${gpu.current.renderer.textureUploadStats?.allocations ?? 0} · shadow builds ${gpu.current.renderer.pointShadowStats?.builds ?? 0}`;
          physicsMs = physicsSteps = 0;
          metrics.textContent +=
            ' · CPU stages ' +
            [...gpu.current.glow.cpu]
              .map(
                ([stage, samples]) =>
                  `${stage}: ${(samples.reduce((sum, n) => sum + n, 0) / samples.length).toFixed(2)}`,
              )
              .join(' / ') +
            ' · GPU ' +
            [...gpu.current.glow.timers]
              .map(([name, timer]) => {
                const timing = timer.stats;
                return `${name}: ${timing.averageMs === null ? timing.status : timing.averageMs.toFixed(2) + ' ms'}`;
              })
              .join(' / ');
          reportAt = started;
          samples = submitMs = 0;
        }
      }
    },
    dispose() {
      metrics.remove();
      surface.dispose();
      actor.dispose();
      ship.world.dispose();
      cameraGeometry.dispose();
      toolbar.remove();
      return undefined;
    },
  });
  let active = false;
  return {
    enterFromHelm() {
      seat.leaveHelm();
      yaw = anchors.seated.yaw;
      pitch = anchors.seated.pitch;
    },
    show(visible: boolean) {
      host.hidden = !visible;
      controls.setEnabled(visible);
      if (!visible && active) {
        binding.capture?.release();
        surface.canvas.blur();
        jump = false;
      }
      active = visible;
    },
    focus() {
      surface.canvas.focus();
    },
    activate() {
      controls.activate();
    },
  };
}
