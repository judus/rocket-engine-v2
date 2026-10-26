import { numberPortPad } from './PortPadMarkings.js';
import { portOverview } from './PortOverview.js';
import {
  portAtmosphereLights,
  portDust,
  softPortFloods,
} from './PortAtmosphere.js';
import {
  Node3D,
  Mesh3D,
  glbWorldLights,
  matrixPoint,
  multiplyMatrices,
  staticMeshBatches,
} from '../../../src/3d/index.js';
import type {
  GlbModel,
  GlbInstance,
  Light3D,
  Matrix4,
  Vec3,
} from '../../../src/3d/index.js';
import type { WebGLAssets } from '../../../src/webgl/index.js';
import { numberIn } from '../ship/ShipProfiles.js';

import { portSite, portPadLabel } from '../stations/PortDefinition.js';
export { portSite } from '../stations/PortDefinition.js';
export interface PortTile {
  readonly id: string;
  readonly asset: string;
  readonly root: string;
  readonly position: readonly number[];
  readonly footprint: readonly number[];
  readonly yaw: number;
}
export interface PortLayout {
  readonly modules: readonly PortTile[];
}
export function readPortLayout(value: unknown): PortLayout {
  const v = value as {
    layoutVersion?: number;
    units?: string;
    up?: string;
    modules?: unknown[];
  };
  if (
    !v ||
    v.layoutVersion !== 5 ||
    v.units !== 'metres' ||
    v.up !== '+Y' ||
    !Array.isArray(v.modules) ||
    v.modules.length > 128
  )
    throw Error('Invalid port layout');
  const ids = new Set<string>();
  const modules = v.modules.map((raw) => {
    const m = raw as PortTile;
    if (
      !m ||
      typeof m.id !== 'string' ||
      !m.id ||
      ids.has(m.id) ||
      typeof m.root !== 'string' ||
      !m.root ||
      !/^assembled-v2\/[a-z0-9-]+\.glb$/.test(m.asset) ||
      !Array.isArray(m.position) ||
      m.position.length !== 3 ||
      !m.position.every(Number.isFinite) ||
      m.position[1] !== 0 ||
      !Array.isArray(m.footprint) ||
      m.footprint.length !== 2 ||
      !m.footprint.every(
        (n) => typeof n === 'number' && [56, 112, 224, 448].includes(n),
      ) ||
      !Number.isFinite(m.yaw) ||
      Math.abs(m.yaw / (Math.PI / 2) - Math.round(m.yaw / (Math.PI / 2))) > 1e-6
    )
      throw Error('Invalid port tile');
    ids.add(m.id);
    if (m.root === 'PadS' || m.root === 'PadM') portPadLabel(m.id);
    return structuredClone(m);
  });
  if (!ids.has(portSite.assignedId))
    throw Error('Port requires its assigned docking pad');
  return { modules };
}
export interface PortKit {
  readonly layout: PortLayout;
  readonly models: ReadonlyMap<string, GlbModel>;
}
export async function loadPortKit(assets: WebGLAssets, signal: AbortSignal) {
  const loading = new AbortController(),
    active = AbortSignal.any([signal, loading.signal]);
  const leases: { dispose(): undefined }[] = [];
  const dispose = (): undefined => {
    loading.abort();
    for (const lease of leases) lease.dispose();
    leases.length = 0;
  };
  try {
    const base = new URL(
      '../../../../games/farwake/assets/port-kit-v2/',
      import.meta.url,
    );
    const response = await fetch(new URL('site-layout.json', base), {
      signal: active,
    });
    if (!response.ok) throw Error(`Port layout HTTP ${response.status}`);
    const layout = readPortLayout(await response.json());
    const models = new Map<string, GlbModel>();
    await Promise.all(
      [...new Set(layout.modules.map((m) => m.asset))].map(async (asset) => {
        const lease = await assets.acquireModel(
          new URL(asset.slice('assembled-v2/'.length), base),
          { signal: active },
        );
        if (active.aborted) {
          lease.dispose();
          active.throwIfAborted();
        }
        leases.push(lease);
        models.set(asset, lease.value);
      }),
    );
    active.throwIfAborted();
    return { layout, models, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
const smooth = (v: number) => v * v * (3 - 2 * v);
function part(instance: GlbInstance, name: string): Node3D {
  const matches = instance.nodes.filter((n) => n.name === name);
  if (matches.length !== 1) throw Error(`Port requires exactly one ${name}`);
  return matches[0]!;
}
/** Layout in the station-local horizontal plane. Rotate the whole kit so its
 * authored +Z approach side meets the game's existing -Z approach corridor. */
export function portPlacement(layout: PortLayout) {
  const assigned = layout.modules.find((m) => m.id === portSite.assignedId)!;
  return (tile: PortTile) => ({
    x: portSite.x + assigned.position[0]! - tile.position[0]!,
    z: portSite.z + assigned.position[2]! - tile.position[2]!,
    yaw: Math.PI + tile.yaw,
  });
}
export function portShafts(layout: PortLayout) {
  const placement = portPlacement(layout);
  return layout.modules
    .filter((m) => m.root === 'PadS' || m.root === 'PadM')
    .map((tile) => {
      const p = placement(tile),
        medium = tile.root === 'PadM';
      let width = medium ? 208 : 104,
        length = medium ? 256 : 128;
      if (Math.abs(Math.sin(p.yaw)) > 0.5) [width, length] = [length, width];
      return { ...p, width, length };
    });
}
function translated(base: Matrix4, x: number, y: number): Matrix4 {
  const movement: Matrix4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, 0, 1];
  return multiplyMatrices(movement, base);
}
/** Batch only immutable opaque parts. Keep authored controls and their ancestry
 * intact; imported light nodes still resolve through their original hierarchy. */
function prepareStaticPort(instance: GlbInstance, cached?: readonly Mesh3D[]) {
  const protectedNodes = new Set(instance.lights.map((l) => l.node));
  const parts: { mesh: Mesh3D; matrix: Matrix4 }[] = [];
  const sources: Node3D[] = [];
  instance.root.traverse((node, matrix) => {
    if (
      [
        'LiftPlatform',
        'BlastDoorLeft',
        'BlastDoorRight',
        'TerrainSkirt',
      ].includes(node.name) ||
      node.extras.signalRole === 'followMe'
    ) {
      node.traverse((n) => protectedNodes.add(n));
    }
    if (
      !node.mesh ||
      protectedNodes.has(node) ||
      node.worldOpacity() !== 1 ||
      !node.castsShadow ||
      !node.receivesShadow ||
      node.renderOrder !== 0 ||
      node.mesh.materials.some(
        (m) =>
          (m.opacity ?? 1) !== 1 ||
          m.textureAlpha ||
          m.screenDoor ||
          m.detailSurface,
      )
    )
      return;
    parts.push({ mesh: node.mesh, matrix });
    sources.push(node);
  });
  const meshes = cached ?? staticMeshBatches(parts);
  for (const node of sources) node.mesh = null;
  const prune = (node: Node3D) => {
    for (const child of node.children) {
      prune(child);
      if (!child.mesh && !child.children.length && !protectedNodes.has(child))
        node.remove(child);
    }
  };
  prune(instance.root);
  return meshes;
}
export function modularPort(kit: PortKit, surfaceY: number) {
  const root = new Node3D('Haven · modular surface port');
  const detail = new Node3D('Port close detail');
  root.add(detail);
  const placement = portPlacement(kit.layout);
  const modules: { tile: PortTile; instance: GlbInstance; root: Node3D }[] = [];
  const owner = new WeakMap<Node3D, GlbInstance>();
  const batches = new Map<GlbModel, readonly Mesh3D[]>();
  for (const tile of kit.layout.modules) {
    const model = kit.models.get(tile.asset);
    if (!model) throw Error(`Missing port asset ${tile.asset}`);
    const instance = model.instantiate(),
      p = placement(tile);
    // glTF assets use the opposite view handedness to Rocket's +Z-forward
    // camera. Reflect the asset's lateral axis at this integration boundary;
    // keep its authored approach axis and the site's docking coordinates intact.
    instance.root.transform = {
      ...instance.root.transform,
      scale: { x: -1, y: 1, z: 1 },
    };
    if (tile.root === 'PadS' || tile.root === 'PadM')
      numberPortPad(instance, portPadLabel(tile.id));
    const wrapper = new Node3D(tile.id);
    wrapper.transform = {
      ...wrapper.transform,
      position: { x: p.x, y: surfaceY, z: p.z },
      rotation: { x: 0, y: p.yaw, z: 0 },
    };
    const meshes = prepareStaticPort(instance, batches.get(model));
    batches.set(model, meshes);
    wrapper.add(instance.root);
    const staticRoot = new Node3D('Static port batches');
    for (const mesh of meshes) {
      const node = new Node3D('Static opaque batch');
      node.mesh = mesh;
      staticRoot.add(node);
    }
    wrapper.add(staticRoot);
    detail.add(wrapper);
    wrapper.traverse((n) => owner.set(n, instance));
    modules.push({ tile, instance, root: wrapper });
  }
  const dust = portDust({ x: portSite.x, y: surfaceY, z: portSite.z });
  detail.add(dust);
  const medium = portOverview(kit.layout, placement, surfaceY, true);
  const distant = portOverview(kit.layout, placement, surfaceY, false);
  root.add(medium).add(distant);
  let level: 'close' | 'overview' | 'distant' = 'close';
  const assigned = modules.find((m) => m.tile.id === portSite.assignedId)!;
  const platform = part(assigned.instance, 'LiftPlatform');
  const left = part(assigned.instance, 'BlastDoorLeft'),
    right = part(assigned.instance, 'BlastDoorRight');
  if (!platform.matrix || !left.matrix || !right.matrix)
    throw Error('Port mechanisms require imported matrices');
  const platformBase = platform.matrix,
    leftBase = left.matrix,
    rightBase = right.matrix;
  const lights = new Map<GlbInstance, readonly Light3D[]>();
  let progress = 0,
    lowered = false,
    assignedActive = false,
    atmospheric = true;
  const signals = assigned.instance.nodes.filter(
    (n) => n.extras.signalRole === 'followMe',
  );
  const original = new Map<Node3D, Mesh3D>();
  for (const signal of signals)
    signal.traverse((n) => {
      if (n.mesh) original.set(n, n.mesh);
    });
  const setProgress = (v: number) => {
    numberIn('Lift progress', v, 0, 1);
    progress = v;
    platform.matrix = translated(
      platformBase,
      0,
      -portSite.travelM * smooth(v),
    );
    const close = smooth(Math.max(0, Math.min(1, (v - 0.6) / 0.35)));
    left.matrix = translated(leftBase, 54 * close, 0);
    right.matrix = translated(rightBase, -54 * close, 0);
  };
  return {
    root,
    get level() {
      return level;
    },
    setViewDistance(distance: number) {
      numberIn('Port view distance', distance, 0);
      if (distance < 3000 || (level === 'close' && distance < 4000))
        level = 'close';
      else if (distance < 10000 || (level === 'overview' && distance < 12000))
        level = 'overview';
      else level = 'distant';
      detail.visible = level === 'close';
      medium.visible = level === 'overview';
      distant.visible = level === 'distant';
    },
    modules,
    dust,
    platform,
    port: Object.freeze({
      x: portSite.x,
      y: surfaceY,
      z: portSite.z,
    }) as Readonly<Vec3>,
    /** Re-evaluate world matrices after the station placement is committed. All
     * authored floods remain on; per-tile groups fit the renderer's light budget. */
    lightsForNode(
      node: Node3D,
      base: readonly Light3D[],
    ): readonly Light3D[] | undefined {
      const instance = owner.get(node);
      if (!instance) return undefined;
      let group = lights.get(instance);
      if (!group) {
        group = [
          ...(atmospheric ? portAtmosphereLights(base) : base),
          ...softPortFloods(glbWorldLights(instance.lights)),
        ];
        lights.set(instance, group);
      }
      return group;
    },
    setAtmosphere(active: boolean) {
      atmospheric = active;
      dust.visible = active;
      lights.clear();
    },
    refreshLights() {
      lights.clear();
    },
    setProgress,
    setAssigned(active: boolean) {
      if (active === assignedActive) return;
      assignedActive = active;
      for (const [n, mesh] of original)
        n.mesh = active
          ? new Mesh3D(
              mesh.geometry,
              mesh.materials.map((m) => ({
                ...m,
                emissiveFactor: [0.2, 1, 0.35],
              })),
            )
          : mesh;
    },
    get progress() {
      return progress;
    },
    get lowered() {
      return lowered;
    },
    setLowered(v: boolean) {
      if (typeof v !== 'boolean')
        throw Error('Lift destination must be boolean');
      lowered = v;
    },
    update(dt: number) {
      numberIn('Lift delta', dt, 0);
      setProgress(
        Math.max(0, Math.min(1, progress + ((lowered ? 1 : -1) * dt) / 8)),
      );
    },
    /** Surface position of the assigned lift, including its animated travel. */
    platformPosition() {
      return matrixPoint(platform.worldMatrix(), { x: 0, y: 0, z: 0 });
    },
  };
}
