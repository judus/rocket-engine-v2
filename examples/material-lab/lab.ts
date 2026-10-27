import { Rocket, Scene2D } from '../../src/index.js';
import {
  MeshGeometry,
  Mesh3D,
  Node3D,
  PerspectiveCamera,
} from '../../src/3d/index.js';
import type { Material3D, Light3D } from '../../src/3d/index.js';
import {
  WebGLSurface,
  WebGLMeshRenderer3D,
  decodeTexturedGlb,
  loadTextureImage,
} from '../../src/webgl/index.js';
import { sphereGeometry } from '../3d/SphereGeometry.js';
import { shipIndirectLight } from '../walking/ShipIndirect.js';
import { readCatalog, reactorGroup, applyMaterial } from './Materials.js';
import type { LabMaterial } from './Materials.js';

const status = document.querySelector<HTMLOutputElement>('#status')!;
const select = (id: string) =>
  document.querySelector<HTMLSelectElement>(`#${id}`)!;
const input = (id: string) =>
  document.querySelector<HTMLInputElement>(`#${id}`)!;
const object = select('object'),
  target = select('target'),
  lighting = select('lighting');
const tile = input('tile'),
  rotation = select('rotation'),
  normal = input('normal');
const emission = input('emission');
const base = new URL('../../../examples/material-lab/assets/', import.meta.url);
const events = new AbortController();
const signal = events.signal;
function fail(error: unknown) {
  status.value = `ERROR · ${String(error)}`;
}
async function json(path: string): Promise<unknown> {
  const response = await fetch(new URL(path, base), { signal });
  if (!response.ok) throw Error(`${path}: HTTP ${response.status}`);
  return response.json() as Promise<unknown>;
}
function panel(): MeshGeometry {
  const vertices = [
    { x: -1.5, y: -1.5, z: 0 },
    { x: 1.5, y: -1.5, z: 0 },
    { x: 1.5, y: 1.5, z: 0 },
    { x: -1.5, y: 1.5, z: 0 },
  ];
  return new MeshGeometry(
    vertices,
    [{ id: 'panel', indices: [0, 3, 2, 1], material: 0 }],
    [],
    {
      normals: vertices.map(() => ({ x: 0, y: 0, z: -1 })),
    },
  );
}
interface Choice {
  material: LabMaterial | null;
  tile: number;
  rotation: number;
  normal: number;
}
const choices: Choice[] = [0, 1].map(() => ({
  material: null,
  tile: 1,
  rotation: 0,
  normal: 1,
}));
let active = 0,
  yaw = -0.22,
  pitch = -0.12,
  distance = 11.5;
let app: Rocket | undefined;
async function start() {
  const catalog = readCatalog(await json('catalog.json'));
  const response = await fetch(new URL('reactor.glb', base), { signal });
  if (!response.ok) throw Error(`Reactor HTTP ${response.status}`);
  const reactor = await decodeTexturedGlb(await response.arrayBuffer());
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
  const root = new Node3D('A / B material inspection');
  const slots = [new Node3D('A'), new Node3D('B')];
  for (const slot of slots) root.add(slot);
  let revision = 0;
  async function rebuild() {
    const request = ++revision;
    status.value = 'Loading selected material…';
    const materials = await Promise.all(
      choices.map((c) => (c.material ? material(c.material) : null)),
    );
    if (request !== revision || signal.aborted) return;
    slots.forEach((slot, index) => {
      for (const child of slot.children) slot.remove(child);
      slot.transform = {
        ...slot.transform,
        position: { x: index === 0 ? -4 : 4, y: 0, z: 0 },
        rotation: { x: 0, y: yaw, z: 0 },
      };
      const choice = choices[index]!;
      const chosen = materials[index];
      const binding = chosen ? { ...chosen, normalScale: choice.normal } : null;
      if (object.value === 'reactor') {
        const instance = reactor.instantiate();
        instance.root.transform = {
          ...instance.root.transform,
          scale: { x: 1.1, y: 1.1, z: 1.1 },
        };
        slot.add(instance.root);
        for (const owner of instance.nodes) {
          if (!owner.mesh) continue;
          if (
            binding &&
            (target.value === 'all' ||
              reactorGroup(owner.name) === target.value)
          )
            applyMaterial(
              owner,
              binding,
              choice.tile,
              (choice.rotation * Math.PI) / 180,
            );
          else if (!emission.checked && reactorGroup(owner.name) === 'core')
            owner.mesh = new Mesh3D(
              owner.mesh.geometry,
              owner.mesh.materials.map((m) => ({
                ...m,
                emissiveFactor: [0, 0, 0],
              })),
            );
        }
      } else {
        const node = new Node3D('sample');
        const curved = object.value === 'sphere';
        node.mesh = new Mesh3D(curved ? sphereGeometry() : panel(), [
          { color: '#9caaac', metallicFactor: 0.2, roughnessFactor: 0.45 },
        ]);
        if (binding) {
          if (curved) {
            const g = sphereGeometry(3 / choice.tile),
              c = Math.cos((choice.rotation * Math.PI) / 180),
              s = Math.sin((choice.rotation * Math.PI) / 180);
            node.mesh = new Mesh3D(
              new MeshGeometry(g.vertices, g.faces, [], {
                normals: g.normals,
                tangents: g.tangents.map(([x, y, z, w], i) => {
                  const n = g.normals[i]!;
                  const bx = (n.y * z - n.z * y) * w,
                    by = (n.z * x - n.x * z) * w,
                    bz = (n.x * y - n.y * x) * w;
                  return [x * c - bx * s, y * c - by * s, z * c - bz * s, w];
                }),
                texCoords: g.texCoords.map(([u, v]) => [
                  u * c - v * s,
                  u * s + v * c,
                ]),
              }),
              [binding],
            );
          } else
            applyMaterial(
              node,
              binding,
              choice.tile,
              (choice.rotation * Math.PI) / 180,
            );
        }
        if (object.value === 'floor' || object.value === 'ceiling')
          node.transform = {
            ...node.transform,
            rotation: { x: object.value === 'floor' ? 0.9 : -0.9, y: 0, z: 0 },
          };
        slot.add(node);
      }
      document.querySelector(`#name-${index === 0 ? 'a' : 'b'}`)!.textContent =
        choice.material?.name ??
        (object.value === 'reactor' ? 'Authored reactor' : 'Neutral reference');
    });
    document.querySelector<HTMLElement>('#target-label')!.hidden =
      object.value !== 'reactor';
    status.value = `${catalog.filter((m) => m.ready).length} prepared materials · ${object.value === 'reactor' ? '11 original V49 reactor components per sample' : object.value + ' samples'} · ${lighting.value === 'studio' ? 'neutral studio' : 'ship mood'} lighting`;
    canvasLabel();
  }
  function canvasLabel() {
    surface.canvas.setAttribute(
      'aria-label',
      `${object.value} comparison. A: ${choices[0]!.material?.name ?? 'authored'}. B: ${choices[1]!.material?.name ?? 'authored'}. ${lighting.value} lighting.`,
    );
  }
  function edit(index: number) {
    active = index;
    const choice = choices[index]!;
    tile.value = String(choice.tile);
    rotation.value = String(choice.rotation);
    normal.value = String(choice.normal);
    document
      .querySelector('#slot-a')!
      .setAttribute('aria-pressed', String(index === 0));
    document
      .querySelector('#slot-b')!
      .setAttribute('aria-pressed', String(index === 1));
    labels();
  }
  function labels() {
    document.querySelector<HTMLOutputElement>('#tile-value')!.value =
      `${Number(tile.value).toFixed(2)} m`;
    document.querySelector<HTMLOutputElement>('#normal-value')!.value = Number(
      normal.value,
    ).toFixed(1);
  }
  function library() {
    const search = input('search').value.toLowerCase();
    const entries = catalog.filter(
      (m) =>
        (!input('ready').checked || m.ready) &&
        m.name.toLowerCase().includes(search),
    );
    document.querySelector('#count')!.textContent =
      `${catalog.length} bookmarked · ${catalog.filter((m) => m.ready).length} ready · ${entries.length} shown`;
    document.querySelector('#library')!.replaceChildren(
      ...entries.map((entry) => {
        const button = document.createElement('button');
        button.className = `material-card${entry.ready ? '' : ' pending'}`;
        button.title = `${entry.name} · ${entry.license} · ${entry.id}`;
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
          ? 'Ready · 512 px bake'
          : 'Awaiting conversion';
        button.append(name, badge);
        button.addEventListener(
          'click',
          () => {
            if (!entry.ready) {
              status.value = `${entry.name} is bookmarked but not prepared. Its thumbnail is not a runtime texture.`;
              return;
            }
            choices[active]!.material = entry;
            void rebuild().catch(fail);
          },
          { signal },
        );
        return button;
      }),
    );
  }
  const application = new Rocket({ onError: fail });
  app = application;
  const scene = application.scene(new Scene2D());
  const surface = scene.own(
    new WebGLSurface({
      target: document.querySelector<HTMLElement>('#view')!,
      scene,
      label: 'Material comparison',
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
    });
    return { value, dispose: () => value.dispose() };
  });
  const camera = new PerspectiveCamera();
  camera.near = 0.05;
  camera.far = 100;
  const environment = shipIndirectLight();
  application.presentation({
    scene,
    render() {
      if (!gpu.current || surface.lost) return;
      surface.resize(1, 1.85);
      camera.yaw = 0;
      camera.pitch = pitch;
      camera.x = 0;
      camera.y = -distance * Math.sin(pitch);
      camera.z = -distance * Math.cos(pitch);
      slots.forEach((slot) => {
        slot.transform = {
          ...slot.transform,
          rotation: { x: 0, y: yaw, z: 0 },
        };
      });
      const mood = lighting.value === 'ship';
      const lights: Light3D[] = [
        {
          kind: 'ambient',
          color: [0.7, 0.8, 1],
          intensity: mood ? 0.035 : 0.12,
        },
        {
          kind: 'directional',
          direction: { x: -0.5, y: 0.7, z: -1 },
          color: mood ? [1, 0.8, 0.5] : [1, 0.97, 0.93],
          intensity: mood ? 0.9 : 2.1,
        },
        {
          kind: 'directional',
          direction: { x: 0.6, y: 0.2, z: 1 },
          color: [0.4, 0.7, 1],
          intensity: mood ? 0.35 : 0.8,
        },
      ];
      gpu.current.render(
        root,
        camera,
        surface.canvas.width,
        surface.canvas.height,
        {
          lights,
          environment: { ...environment, intensity: mood ? 0.1 : 0.55 },
          toneMapping: 'aces',
          exposure: 1,
          clearColor: mood ? [0.016, 0.024, 0.033] : [0.04, 0.055, 0.073],
        },
      );
    },
  });
  for (const id of ['slot-a', 'slot-b'])
    document
      .querySelector(`#${id}`)!
      .addEventListener('click', () => edit(id === 'slot-a' ? 0 : 1), {
        signal,
      });
  for (const control of [tile, rotation, normal])
    control.addEventListener(
      'input',
      () => {
        const choice = choices[active]!;
        choice.tile = Number(tile.value);
        choice.rotation = Number(rotation.value);
        choice.normal = Number(normal.value);
        labels();
        void rebuild().catch(fail);
      },
      { signal },
    );
  for (const control of [object, target, lighting, emission])
    control.addEventListener(
      'change',
      () => {
        void rebuild().catch(fail);
      },
      { signal },
    );
  for (const id of ['search', 'ready'])
    input(id).addEventListener('input', library, { signal });
  document.querySelector('#original')!.addEventListener(
    'click',
    () => {
      choices[active]!.material = null;
      void rebuild().catch(fail);
    },
    { signal },
  );
  document.querySelector('#reset')!.addEventListener(
    'click',
    () => {
      yaw = -0.22;
      pitch = -0.12;
      distance = 11.5;
    },
    { signal },
  );
  document.querySelector('#export')!.addEventListener(
    'click',
    () => {
      const preset = {
        schema: 'rocket.material-lab/1',
        source: 'ship-v49',
        object: object.value,
        target: target.value,
        lighting: lighting.value,
        coreEmission: emission.checked,
        slots: choices.map((c) => ({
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
      a.download = 'rocket-material-selection.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.value =
        'Selection exported. This records your choices; it does not modify the ship.';
    },
    { signal },
  );
  let pointer: { id: number; x: number; y: number } | null = null;
  surface.canvas.addEventListener(
    'pointerdown',
    (event) => {
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
      surface.canvas.setPointerCapture(event.pointerId);
    },
    { signal },
  );
  surface.canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!pointer || pointer.id !== event.pointerId) return;
      yaw += (event.clientX - pointer.x) * 0.008;
      pitch = Math.max(
        -0.9,
        Math.min(0.9, pitch + (event.clientY - pointer.y) * 0.006),
      );
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    },
    { signal },
  );
  surface.canvas.addEventListener(
    'pointerup',
    () => {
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
  surface.canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      distance = Math.max(5, Math.min(22, distance + event.deltaY * 0.01));
    },
    { passive: false, signal },
  );
  library();
  edit(0);
  await rebuild();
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
