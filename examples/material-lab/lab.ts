import { Rocket, Scene2D } from '../../src/index.js';
import { PerspectiveCamera, pickMesh3D } from '../../src/3d/index.js';
import type { Material3D, Light3D } from '../../src/3d/index.js';
import {
  WebGLSurface,
  WebGLMeshRenderer3D,
  decodeTexturedGlb,
  loadTextureImage,
} from '../../src/webgl/index.js';
import { KinematicCharacter3D } from '../../src/physics/3d/index.js';
import { shipIndirectLight } from '../../games/farwake/interior/ShipIndirect.js';
import { readCatalog } from './Materials.js';
import type { LabMaterial } from './Materials.js';
import {
  installMaterialRoom,
  roomGroups,
  isRoomGroup,
  roomViews,
  roomLighting,
} from './Room.js';
import type { RoomGroup } from './Room.js';

const status = document.querySelector<HTMLOutputElement>('#status')!;
const select = (id: string) =>
  document.querySelector<HTMLSelectElement>(`#${id}`)!;
const input = (id: string) =>
  document.querySelector<HTMLInputElement>(`#${id}`)!;
const target = select('target'),
  lighting = select('lighting'),
  viewpoint = select('viewpoint');
const tile = input('tile'),
  rotation = select('rotation'),
  normal = input('normal'),
  opacity = input('opacity');
const base = new URL('../../../examples/material-lab/assets/', import.meta.url);
const events = new AbortController(),
  signal = events.signal;
let app: Rocket | undefined;
function fail(error: unknown) {
  status.value = `ERROR · ${String(error)}`;
}
async function json(path: string): Promise<unknown> {
  const response = await fetch(new URL(path, base), { signal });
  if (!response.ok) throw Error(`${path}: HTTP ${response.status}`);
  return response.json() as Promise<unknown>;
}
interface Choice {
  material: LabMaterial | null;
  tile: number;
  rotation: number;
  normal: number;
  revision: number;
}
async function start() {
  const catalog = readCatalog(await json('catalog.json'));
  const response = await fetch(new URL('test-room.glb', base), { signal });
  if (!response.ok) throw Error(`Room HTTP ${response.status}`);
  const room = installMaterialRoom(
    (
      await decodeTexturedGlb(await response.arrayBuffer(), { maxImages: 64 })
    ).instantiate(),
  );
  const cache = new Map<string, Material3D>();
  async function material(entry: LabMaterial): Promise<Material3D> {
    const known = cache.get(entry.id);
    if (known) return known;
    if (!entry.ready) throw Error('This material has not been converted yet');
    const paths = ['basecolor', 'roughness', 'metallic', 'normal'];
    const images = await Promise.all(
      paths.map((name) =>
        loadTextureImage(new URL(`${entry.id}/${name}.png`, base).href, {
          signal,
          colorSpace: name === 'basecolor' ? 'srgb' : 'linear',
        }),
      ),
    );
    // Bake scalar channels separately so their meaning is unambiguous, then pack G/B for Rocket.
    const rough = images[1]!,
      metal = images[2]!;
    if (rough.width !== metal.width || rough.height !== metal.height)
      throw Error('Material channel dimensions differ');
    const pixels = rough.copyPixels(),
      roughness = rough.copyPixels(),
      metals = metal.copyPixels();
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = 255;
      pixels[i + 1] = roughness[i]!;
      pixels[i + 2] = metals[i]!;
      pixels[i + 3] = 255;
    }
    const { TextureImage } = await import('../../src/3d/index.js');
    const packed = new TextureImage(rough.width, rough.height, pixels, {
      colorSpace: 'linear',
    });
    const binding = (image: typeof packed) => ({
      image,
      filter: 'trilinear' as const,
      wrapS: 'repeat' as const,
      wrapT: 'repeat' as const,
    });
    const value: Material3D = {
      name: entry.name,
      color: '#ffffff',
      metallicFactor: 1,
      roughnessFactor: 1,
      baseColorTexture: binding(images[0]!),
      metallicRoughnessTexture: binding(packed),
      normalTexture: binding(images[3]!),
      normalScale: 1,
    };
    cache.set(entry.id, value);
    return value;
  }
  const choices = new Map<RoomGroup, Choice>(
    Object.keys(roomGroups).map((group) => [
      group as RoomGroup,
      { material: null, tile: 1, rotation: 0, normal: 1, revision: 0 },
    ]),
  );
  let active: RoomGroup = 'walls';
  let coverOpacity = 0.45;
  const application = new Rocket({ fixed: {}, onError: fail });
  app = application;
  const actor = new KinematicCharacter3D(room.world, roomViews.entrance.feet);
  const camera = new PerspectiveCamera();
  camera.near = 0.04;
  camera.far = 40;
  camera.verticalFov = (70 * Math.PI) / 180;
  let yaw: number = roomViews.entrance.yaw,
    pitch: number = roomViews.entrance.pitch;
  const keys = new Set<string>();
  let focused = false;
  const scene = application.scene(
    new Scene2D({
      fixedUpdate(dt) {
        const controls = focused && document.activeElement === surface.canvas;
        if (controls) {
          yaw +=
            ((keys.has('ArrowRight') ? 1 : 0) -
              (keys.has('ArrowLeft') ? 1 : 0)) *
            dt *
            1.6;
          pitch = Math.max(
            -1.25,
            Math.min(
              1.25,
              pitch +
                ((keys.has('ArrowUp') ? 1 : 0) -
                  (keys.has('ArrowDown') ? 1 : 0)) *
                  dt *
                  1.2,
            ),
          );
        }
        room.world.step(dt);
        actor.step(dt, {
          forward: controls ? Number(keys.has('w')) - Number(keys.has('s')) : 0,
          right: controls ? Number(keys.has('d')) - Number(keys.has('a')) : 0,
          yaw,
          sprint: controls && keys.has('Shift'),
          jump: false,
        });
      },
    }),
  );
  scene.own(room.world);
  scene.own(actor);
  const surface = scene.own(
    new WebGLSurface({
      target: document.querySelector<HTMLElement>('#view')!,
      scene,
      label: 'Furnished ship material room',
      onError: fail,
    }),
  );
  const gpu = surface.manage((gl) => {
    const value = new WebGLMeshRenderer3D(gl, {
      lighting: true,
      textures: true,
      materialResponse: true,
      materialMaps: true,
      normalMapping: true,
      environment: true,
      pointShadows: true,
    });
    return { value, dispose: () => value.dispose() };
  });
  const environment = shipIndirectLight(),
    workLights = roomLighting(false),
    moodLights = roomLighting(true);
  const fill: Light3D = { kind: 'ambient', color: [1, 1, 1], intensity: 0.045 };
  application.presentation({
    scene,
    render() {
      if (!gpu.current || surface.lost) return;
      surface.resize(1, 16 / 10);
      const feet = actor.sample(application.fixed!.alpha);
      camera.x = feet.x;
      camera.y = feet.y + 1.62;
      camera.z = feet.z;
      camera.yaw = yaw;
      camera.pitch = pitch;
      const mood = lighting.value === 'ship';
      gpu.current.render(
        room.root,
        camera,
        surface.canvas.width,
        surface.canvas.height,
        {
          lights: [fill, ...(mood ? moodLights : workLights).lights],
          pointShadows: mood ? moodLights : workLights,
          environment: { ...environment, intensity: 0.08 },
          toneMapping: 'aces',
          exposure: 1,
          clearColor: [0.005, 0.01, 0.025],
        },
      );
      surface.canvas.setAttribute(
        'aria-label',
        `Furnished ship material room. Feet ${feet.x.toFixed(2)}, ${feet.y.toFixed(2)}, ${feet.z.toFixed(2)}. ${actor.telemetry.grounded ? 'Grounded' : 'Airborne'}. ${lighting.value} lighting. Selected ${roomGroups[active]}.`,
      );
    },
  });
  function detail() {
    const choice = choices.get(active)!;
    document.querySelector<HTMLElement>('#opacity-control')!.hidden =
      active !== 'reactor-cover';
    document.querySelector<HTMLOutputElement>('#opacity-value')!.value =
      `${Math.round(coverOpacity * 100)}%`;
    opacity.value = String(Math.round(coverOpacity * 100));
    document.querySelector('#selected-name')!.textContent = roomGroups[active];
    document.querySelector('#selected-material')!.textContent =
      choice.material?.name ?? 'Original ship finish';
    document.querySelector<HTMLOutputElement>('#tile-value')!.value =
      `${choice.tile.toFixed(2)} m`;
    document.querySelector<HTMLOutputElement>('#normal-value')!.value =
      choice.normal.toFixed(1);
  }
  function edit(group: RoomGroup) {
    active = group;
    target.value = group;
    const choice = choices.get(group)!;
    tile.value = String(choice.tile);
    rotation.value = String(choice.rotation);
    normal.value = String(choice.normal);
    detail();
    status.value = `${roomGroups[group]} · ${room.counts.get(group)} surfaces · ${choice.material?.name ?? 'original ship finish'}`;
  }
  async function update(group: RoomGroup) {
    const choice = choices.get(group)!,
      request = ++choice.revision;
    const entry = choice.material;
    status.value = `Preparing ${roomGroups[group]}…`;
    try {
      const binding = entry ? await material(entry) : null;
      if (signal.aborted || choice.revision !== request) return;
      room.apply(
        group,
        binding,
        choice.tile,
        (choice.rotation * Math.PI) / 180,
        choice.normal,
      );
      if (active === group) {
        detail();
        status.value = `${roomGroups[group]} · ${entry?.name ?? 'original ship finish'} · room geometry and collision unchanged`;
      }
    } catch (error) {
      if (choice.revision === request) throw error;
    }
  }
  for (const [id, label] of Object.entries(roomGroups)) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = label;
    target.append(option);
  }
  for (const [id, pose] of Object.entries(roomViews)) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = pose.label;
    viewpoint.append(option);
  }
  function library() {
    const entries = catalog.filter(
      (m) =>
        (!input('ready').checked || m.ready) &&
        m.name.toLowerCase().includes(input('search').value.toLowerCase()),
    );
    document.querySelector('#count')!.textContent =
      `${catalog.length} bookmarked · ${catalog.filter((m) => m.ready).length} ready · ${entries.length} shown`;
    document.querySelector('#library')!.replaceChildren(
      ...entries.map((entry) => {
        const button = document.createElement('button');
        button.className = `material-card${entry.ready ? '' : ' pending'}`;
        button.title = `${entry.name} · ${entry.license}`;
        if (entry.thumbnail) {
          const image = document.createElement('img');
          image.src = new URL(entry.thumbnail, base).href;
          image.alt = '';
          image.loading = 'lazy';
          button.append(image);
        }
        const name = document.createElement('span');
        name.textContent = entry.name;
        const badge = document.createElement('small');
        badge.textContent = entry.ready
          ? 'Apply to selected surface'
          : 'Awaiting conversion';
        button.append(name, badge);
        button.addEventListener(
          'click',
          () => {
            if (!entry.ready) {
              status.value = `${entry.name} is bookmarked but not converted yet.`;
              return;
            }
            choices.get(active)!.material = entry;
            void update(active).catch(fail);
          },
          { signal },
        );
        return button;
      }),
    );
  }
  target.addEventListener(
    'change',
    () => {
      if (!isRoomGroup(target.value)) throw Error('Unknown room surface');
      edit(target.value);
    },
    { signal },
  );
  viewpoint.addEventListener(
    'change',
    () => {
      const pose = roomViews[viewpoint.value as keyof typeof roomViews];
      if (!pose) throw Error('Unknown room viewpoint');
      actor.teleport(pose.feet);
      yaw = pose.yaw;
      pitch = pose.pitch;
      keys.clear();
      status.value = `${pose.label} · click the room to walk; drag to look`;
      surface.canvas.focus();
    },
    { signal },
  );
  opacity.addEventListener(
    'input',
    () => {
      const value = Number(opacity.value) / 100;
      room.setCoverOpacity(value);
      coverOpacity = value;
      detail();
      status.value = `Reactor covering · ${Math.round(value * 100)}% opaque · glowing core remains independent`;
    },
    { signal },
  );
  for (const control of [tile, rotation, normal])
    control.addEventListener(
      'input',
      () => {
        const choice = choices.get(active)!;
        choice.tile = Number(tile.value);
        choice.rotation = Number(rotation.value);
        choice.normal = Number(normal.value);
        detail();
        void update(active).catch(fail);
      },
      { signal },
    );
  for (const id of ['search', 'ready'])
    input(id).addEventListener('input', library, { signal });
  document.querySelector('#original')!.addEventListener(
    'click',
    () => {
      choices.get(active)!.material = null;
      void update(active).catch(fail);
    },
    { signal },
  );
  document.querySelector('#reset')!.addEventListener(
    'click',
    () => {
      actor.teleport(roomViews.entrance.feet);
      yaw = roomViews.entrance.yaw;
      pitch = roomViews.entrance.pitch;
      viewpoint.value = 'entrance';
      keys.clear();
      surface.canvas.focus();
    },
    { signal },
  );
  document.querySelector('#export')!.addEventListener(
    'click',
    () => {
      const preset = {
        schema: 'rocket.material-room/2',
        reactorCoverOpacity: coverOpacity,
        source: 'ship-v49',
        lighting: lighting.value,
        surfaces: [...choices].map(([group, c]) => ({
          group,
          materialId: c.material?.id ?? null,
          name: c.material?.name ?? null,
          tileMetres: c.tile,
          rotationDegrees: c.rotation,
          normalStrength: c.normal,
        })),
      };
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(preset, null, 2)], {
          type: 'application/json',
        }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = 'rocket-room-materials.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.value = 'Room material choices exported; ship source unchanged.';
    },
    { signal },
  );
  surface.canvas.addEventListener(
    'focus',
    () => {
      focused = true;
    },
    { signal },
  );
  surface.canvas.addEventListener(
    'blur',
    () => {
      focused = false;
      keys.clear();
    },
    { signal },
  );
  surface.canvas.addEventListener(
    'keydown',
    (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (
        [
          'w',
          'a',
          's',
          'd',
          'Shift',
          'ArrowLeft',
          'ArrowRight',
          'ArrowUp',
          'ArrowDown',
        ].includes(key)
      ) {
        event.preventDefault();
        keys.add(key);
      }
    },
    { signal },
  );
  window.addEventListener(
    'keyup',
    (event) => {
      keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
    },
    { signal },
  );
  window.addEventListener(
    'blur',
    () => {
      keys.clear();
    },
    { signal },
  );
  let pointer: {
    id: number;
    x: number;
    y: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null = null;
  surface.canvas.addEventListener(
    'pointerdown',
    (event) => {
      surface.canvas.focus();
      pointer = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
      };
      surface.canvas.setPointerCapture(event.pointerId);
    },
    { signal },
  );
  surface.canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!pointer || pointer.id !== event.pointerId) return;
      const dx = event.clientX - pointer.x,
        dy = event.clientY - pointer.y;
      if (
        Math.hypot(
          event.clientX - pointer.startX,
          event.clientY - pointer.startY,
        ) > 4
      )
        pointer.moved = true;
      yaw += dx * 0.004;
      pitch = Math.max(-1.25, Math.min(1.25, pitch - dy * 0.004));
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    },
    { signal },
  );
  surface.canvas.addEventListener(
    'pointerup',
    (event) => {
      if (pointer && !pointer.moved) {
        const rect = surface.canvas.getBoundingClientRect();
        const hit = pickMesh3D(
          room.root,
          camera,
          surface.canvas.width,
          surface.canvas.height,
          ((event.clientX - rect.left) * surface.canvas.width) / rect.width,
          ((event.clientY - rect.top) * surface.canvas.height) / rect.height,
        );
        const group = hit ? room.groupFor(hit.node) : null;
        if (group) edit(group);
      }
      pointer = null;
    },
    { signal },
  );
  surface.canvas.addEventListener(
    'pointercancel',
    () => {
      pointer = null;
    },
    { signal },
  );
  library();
  const initialCover = catalog.find(
    (entry) => entry.id === 'ac39f94c-e3bb-4c21-b51a-49a9fdfe797d',
  );
  if (!initialCover?.ready)
    throw Error('Missing prepared default reactor covering material');
  choices.get('reactor-cover')!.material = initialCover;
  edit('reactor-cover');
  await update('reactor-cover');
  await application.start();
}
window.addEventListener(
  'pagehide',
  () => {
    events.abort();
    void app?.dispose().catch(fail);
  },
  { once: true },
);
void start().catch(fail);
