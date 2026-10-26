import { assignedPadLabel } from '../../games/farwake/stations/PortDefinition.js';
import { PortRenderBudget } from '../../games/farwake/visuals/PortRenderBudget.js';
import { registerStationPortViews } from '../../games/farwake/visuals/StationPortViews.js';
import type { Light3D } from '../../src/3d/index.js';
import { loadPortKit } from '../../games/farwake/visuals/PortKit.js';
import { Rocket, Scene2D } from '../../src/index.js';
import {
  Mesh3D,
  MeshGeometry,
  Node3D,
  PerspectiveCamera,
  directionalShadowMatrix,
} from '../../src/3d/index.js';
import {
  WebGLAssets,
  WebGLSurface,
  WebGLMeshRenderer3D,
  WebGLBloomPipeline,
} from '../../src/webgl/index.js';
import {
  asteroidStation,
  applyStationRockDetail,
  stationTrial,
} from '../../games/farwake/visuals/AsteroidStation.js';

function element<T extends HTMLElement>(id: string): T {
  const e = document.querySelector<T>(`#${id}`);
  if (!e) throw new Error(`Missing station preview element: ${id}`);
  return e;
}
const status = element<HTMLOutputElement>('station-status');
const events = new AbortController(),
  signal = events.signal;
const app = new Rocket({ performance: true, onError: fail });
function fail(error: unknown) {
  app.stop();
  status.value = error instanceof Error ? error.message : String(error);
}
const scene = app.scene(
  new Scene2D({
    update(dt): undefined {
      station.lift.update(dt);
      return undefined;
    },
  }),
);
const surface = new WebGLSurface({
  target: element('station-view'),
  scene,
  label:
    'A huge asteroid with a small docking entrance. Drag to orbit, scroll to approach.',
  onError: fail,
});
const assets = surface.own(new WebGLAssets());
const facadeLease = surface.own(
  await assets
    .acquireModel(
      new URL(
        '../../../games/farwake/assets/asteroid-station-v1/docking-entrance.glb',
        import.meta.url,
      ),
      { signal },
    )
    .catch((error) => {
      surface.dispose();
      fail(error);
      throw error;
    }),
);
const station = asteroidStation(
  facadeLease.value.instantiate().root,
  surface.own(await loadPortKit(assets, signal)),
);
const detailResults = await Promise.allSettled(
  [
    assets.acquireTexture(
      new URL(
        '../../../examples/assets/asteroid-family-v1/materials/Rock035/basecolor.png',
        import.meta.url,
      ),
      { signal },
    ),
    assets.acquireTexture(
      new URL(
        '../../../examples/assets/asteroid-family-v1/materials/Rock035/normal.png',
        import.meta.url,
      ),
      { signal, colorSpace: 'linear' },
    ),
  ].map(async (pending) => surface.own(await pending)),
);
const detailLeases = detailResults.map((result) => {
  if (result.status === 'fulfilled') return result.value;
  surface.dispose();
  fail(result.reason);
  throw result.reason;
});
const macroRock = station.rock.mesh!;
applyStationRockDetail(
  station.rock,
  {
    image: detailLeases[0]!.value,
    wrapS: 'repeat',
    wrapT: 'repeat',
    filter: 'trilinear',
  },
  {
    image: detailLeases[1]!.value,
    wrapS: 'repeat',
    wrapT: 'repeat',
    filter: 'trilinear',
  },
);

const detailedRock = station.rock.mesh!;
element<HTMLInputElement>('rock-detail').addEventListener(
  'change',
  () => {
    station.rock.mesh = element<HTMLInputElement>('rock-detail').checked
      ? detailedRock
      : macroRock;
  },
  { signal },
);

const worldLights: readonly Light3D[] = [
  { kind: 'ambient', color: [0.67, 0.74, 0.9], intensity: 0.12 },
  {
    kind: 'directional',
    direction: { x: -0.75, y: 0.28, z: -0.8 },
    color: [1, 0.9, 0.76],
    intensity: 2.1,
  },
];
const camera = new PerspectiveCamera();
// This exterior-only camera stops 300 m from the dock; it needs no cabin-scale
// near plane. Retain more depth precision for the distant entrance and ridges.
camera.near = 10;
camera.far = 200000;
camera.verticalFov = Math.PI / 3;
const distance = element<HTMLInputElement>('distance'),
  orbit = element<HTMLInputElement>('orbit'),
  elevation = element<HTMLInputElement>('elevation');
const clamp = (x: number, min: number, max: number) =>
  Math.max(min, Math.min(max, x));
const presets = {
  overview: [40000, 22, 10],
  approach: [12000, 8, 3],
  port: [stationTrial.standOffM, 5, 9],
  pad: [500, -30, 45],
} as const;
let preset: string = 'overview';
let focus: 'dock' | 'pad' = 'dock';
const targetPort = () => (focus === 'pad' ? station.lift.port : station.port);
for (const [id, values] of Object.entries(presets))
  element(id).addEventListener(
    'click',
    () => {
      [distance.value, orbit.value, elevation.value] = values.map(String) as [
        string,
        string,
        string,
      ];
      preset = id;
      focus = id === 'pad' ? 'pad' : 'dock';
      updateCamera();
    },
    { signal },
  );
function updateCamera() {
  const d = distance.valueAsNumber,
    yaw = (orbit.valueAsNumber * Math.PI) / 180,
    pitch = (elevation.valueAsNumber * Math.PI) / 180;
  const target = targetPort();
  camera.x = target.x + Math.sin(yaw) * Math.cos(pitch) * d;
  camera.y = target.y + Math.sin(pitch) * d;
  camera.z = target.z - Math.cos(yaw) * Math.cos(pitch) * d;
  const dx = target.x - camera.x,
    dy = target.y - camera.y,
    dz = target.z - camera.z;
  camera.yaw = Math.atan2(dx, dz);
  camera.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  element<HTMLOutputElement>('distance-value').value =
    `${(d / 1000).toFixed(1)} km`;
  element<HTMLOutputElement>('orbit-value').value = `${orbit.value}°`;
  element<HTMLOutputElement>('elevation-value').value = `${elevation.value}°`;
  element('range-readout').textContent =
    `${focus === 'pad' ? `PAD ${assignedPadLabel}` : 'DOCK 01'} RANGE / ${(d / 1000).toFixed(1)} km`;
  element('port-name').textContent =
    focus === 'pad' ? `PAD ${assignedPadLabel} / SHIP LIFT` : 'DOCK 01';
  element('port-dimensions').textContent =
    focus === 'pad' ? '104 × 128 m shaft' : '388 × 96 m entrance';
  for (const id of Object.keys(presets))
    element(id).setAttribute('aria-pressed', String(preset === id));
}
element<HTMLButtonElement>('cycle-lift').addEventListener(
  'click',
  () => {
    station.lift.setLowered(!station.lift.lowered);
    element('cycle-lift').textContent = station.lift.lowered
      ? 'Raise pad'
      : 'Lower pad';
  },
  { signal },
);
for (const input of [distance, orbit, elevation])
  input.addEventListener(
    'input',
    () => {
      preset = 'custom';
      updateCamera();
    },
    { signal },
  );
let drag: { id: number; x: number; y: number } | null = null;
surface.canvas.addEventListener(
  'pointerdown',
  (e) => {
    if (e.button !== 0 || drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    surface.canvas.setPointerCapture(e.pointerId);
  },
  { signal },
);
surface.canvas.addEventListener(
  'pointermove',
  (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    orbit.value = String(
      clamp(orbit.valueAsNumber + (e.clientX - drag.x) * 0.15, -50, 50),
    );
    elevation.value = String(
      clamp(elevation.valueAsNumber + (e.clientY - drag.y) * 0.12, -15, 75),
    );
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    preset = 'custom';
    updateCamera();
  },
  { signal },
);
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
  surface.canvas.addEventListener(
    type,
    () => {
      drag = null;
    },
    { signal },
  );
surface.canvas.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey) return;
    e.preventDefault();
    distance.value = String(
      clamp(
        distance.valueAsNumber * Math.exp(e.deltaY * 0.001),
        stationTrial.standOffM,
        60000,
      ),
    );
    preset = 'custom';
    updateCamera();
  },
  { signal, passive: false },
);

// Camera-centred background stars: one shared mesh, no distant world-coordinate drift.
const stars = new Node3D('Background stars');
const starPoints: { x: number; y: number; z: number }[] = [],
  starFaces: { id: string; indices: number[]; material: number }[] = [];
let randomState = 147;
const random = () => {
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
  return randomState / 4294967296;
};
for (let i = 0; i < 700; i++) {
  const y = random() * 2 - 1,
    a = random() * Math.PI * 2,
    h = Math.sqrt(1 - y * y),
    r = 140000;
  const p = { x: Math.cos(a) * h * r, y: y * r, z: Math.sin(a) * h * r },
    size = 12 + random() * 45,
    offset = starPoints.length;
  starPoints.push(
    { x: p.x - size, y: p.y - size, z: p.z },
    { x: p.x, y: p.y + size, z: p.z },
    { x: p.x + size, y: p.y - size, z: p.z },
  );
  starFaces.push({
    id: String(i),
    indices: [offset, offset + 1, offset + 2],
    material: i % 11 === 0 ? 1 : 0,
  });
}
stars.mesh = new Mesh3D(new MeshGeometry(starPoints, starFaces), [
  { color: '#bcc9d7', unlit: true },
  { color: '#d6ba90', unlit: true },
]);
station.root.add(stars);
let renderer: WebGLMeshRenderer3D | undefined,
  bloom: WebGLBloomPipeline | undefined;
surface.manage((gl) => {
  renderer = new WebGLMeshRenderer3D(gl, {
    logarithmicDepth: true,
    lighting: true,
    textures: true,
    materialResponse: true,
    normalMapping: true,
    detailMapping: true,
    shadows: true,
  });
  bloom = new WebGLBloomPipeline(gl);
  return {
    value: gl,
    dispose() {
      bloom?.dispose();
      bloom = undefined;
      renderer?.dispose();
      renderer = undefined;
      return undefined;
    },
  };
});
const profileAtmosphere = element<HTMLInputElement>('profile-atmosphere');
const profilePort = element<HTMLInputElement>('profile-port');
const profileLights = element<HTMLInputElement>('profile-lights');
const profileSkirts = element<HTMLInputElement>('profile-skirts');
const skirtNodes: Node3D[] = [];
station.lift.root.traverse((node) => {
  if (node.name === 'TerrainSkirt') skirtNodes.push(node);
});
const portViews = new PortRenderBudget();
registerStationPortViews(
  portViews,
  station,
  'study-port',
  () => profilePort.checked,
  () => profileAtmosphere.checked,
);
let renderMs = 0,
  renderSamples = 0;
for (const input of [
  profilePort,
  profileLights,
  profileSkirts,
  profileAtmosphere,
])
  input.addEventListener(
    'change',
    () => {
      station.lift.setAtmosphere(profileAtmosphere.checked);
      for (const node of skirtNodes) node.visible = profileSkirts.checked;
      renderMs = 0;
      renderSamples = 0;
    },
    { signal },
  );
let nextReadout = 0;
app.presentation({
  scene,
  render() {
    if (surface.lost || !renderer || !bloom) return;
    const height = clamp(window.innerHeight * 0.64, 420, 760);
    surface.resize(
      Math.min(1, 1.5 / window.devicePixelRatio),
      surface.canvas.parentElement!.clientWidth / height,
    );
    stars.transform = {
      ...stars.transform,
      position: { x: camera.x, y: camera.y, z: camera.z },
    };
    portViews.update({ x: camera.x, y: camera.y, z: camera.z });
    const renderStart = performance.now();
    const result = bloom.render(
      surface.canvas.width,
      surface.canvas.height,
      (target) =>
        renderer!.render(
          station.root,
          camera,
          surface.canvas.width,
          surface.canvas.height,
          {
            target,
            clearColor: [0.001, 0.002, 0.004],
            frustumCulling: true,
            shadow: {
              enabled:
                profileAtmosphere.checked &&
                portViews.activeId === 'study-port' &&
                station.lift.level === 'close',
              lightIndex: 1,
              matrix: directionalShadowMatrix(
                { x: -0.75, y: 0.28, z: -0.8 },
                {
                  x: station.lift.port.x - 110,
                  y: station.lift.port.y,
                  z: station.lift.port.z + 330,
                },
                750,
                2400,
                2048,
              ),
              resolution: 2048,
              bias: 0.00015,
              slopeBias: 0.0004,
              filter: 'pcf',
            },
            lightsForNode: (node) =>
              profileLights.checked
                ? station.lift.lightsForNode(node, worldLights)
                : undefined,
            lights: worldLights,
          },
        ),
      { threshold: 0.8, strength: 0.16, radius: 1, midtoneLift: 0.12 },
    );
    renderMs += performance.now() - renderStart;
    renderSamples++;
    const label = element('port-label'),
      point = camera.segment(
        targetPort(),
        targetPort(),
        surface.width,
        surface.height,
      )?.[0];
    label.hidden = !element<HTMLInputElement>('labels').checked || !point;
    if (point) {
      label.style.left = `${point.x}px`;
      label.style.top = `${point.y}px`;
    }
    const now = performance.now();
    if (now < nextReadout) return;
    nextReadout = now + 500;
    const fps = app.performance?.fps;
    element('profile-metrics').textContent =
      `${(renderMs / renderSamples).toFixed(2)} ms mean CPU render submission · ${renderSamples} samples (includes driver calls; not GPU execution time)`;
    if (renderSamples >= 120) {
      renderMs = 0;
      renderSamples = 0;
    }
    element('station-metrics').textContent =
      `${result.triangles.toLocaleString()} submitted triangles · ${result.drawCalls} draw calls · ${surface.canvas.width} × ${surface.canvas.height} pixels · ${fps?.toFixed(0) ?? '—'} callback FPS · port ${portViews.activeId?.endsWith('/entrance') ? 'entrance' : portViews.activeId ? station.lift.level : 'hidden'}`;
  },
  dispose() {
    portViews.dispose();
    events.abort();
    surface.dispose();
  },
});
window.addEventListener(
  'pagehide',
  () => {
    void app.dispose().catch(fail);
  },
  { once: true, signal },
);
updateCamera();
status.value = 'Exterior ready · trial dimensions';
await app.start().catch(fail);
