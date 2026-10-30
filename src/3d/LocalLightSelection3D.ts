import { matrixPoint } from './Matrix4.js';
import type { Matrix4 } from './Matrix4.js';
import { normalMatrix } from './NormalMatrix.js';
import { prepareLights } from './Lighting3D.js';
import type { Light3D, PointLight3D, SpotLight3D } from './Lighting3D.js';
import type { Node3D } from './Node3D.js';
import type { Mesh3D } from './Mesh3D.js';
import type { Vec3 } from './PerspectiveCamera.js';

/** Bounds-based light budget. Call setLights after editing/replacing lights;
 * node/parent transform and immutable mesh changes invalidate automatically.
 * Returned lights retain source identity for shadow-atlas lookup. */
export class LocalLightSelection3D {
  #global: readonly Light3D[] = [];
  #lamps: readonly (PointLight3D | SpotLight3D)[] = [];
  #cache = new WeakMap<
    Node3D,
    { matrix: Matrix4; mesh: Mesh3D; lights: readonly Light3D[] }
  >();
  #hits = 0;
  #selections = 0;
  #candidates = 0;
  constructor(
    readonly limit: number,
    lights: readonly Light3D[],
  ) {
    if (!Number.isSafeInteger(limit) || limit < 1)
      throw new Error('Light budget must be a positive integer');
    this.setLights(lights);
  }
  setLights(lights: readonly Light3D[]): void {
    prepareLights(lights);
    const global = lights.filter(
      (light) => light.kind === 'ambient' || light.kind === 'directional',
    );
    if (global.length > this.limit)
      throw new Error('Global lights exceed light budget');
    this.#global = global;
    this.#lamps = lights.filter(
      (light): light is PointLight3D | SpotLight3D =>
        light.kind === 'point' || light.kind === 'spot',
    );
    this.#cache = new WeakMap();
  }
  readonly lightsForNode = (node: Node3D): readonly Light3D[] => {
    if (!node.mesh || !node.mesh.geometry.vertices.length)
      throw new Error('Light selection needs a mesh primitive');
    const matrix = node.worldMatrix();
    const cached = this.#cache.get(node);
    if (cached && cached.matrix === matrix && cached.mesh === node.mesh) {
      this.#hits++;
      return cached.lights;
    }
    this.#selections++;
    this.#candidates += this.#lamps.length;
    const world = matrix,
      transform = normalMatrix(world);
    const min = { x: Infinity, y: Infinity, z: Infinity },
      max = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const p of node.mesh.geometry.vertices) {
      const v = matrixPoint(world, p);
      for (const key of ['x', 'y', 'z'] as const) {
        min[key] = Math.min(min[key], v[key]);
        max[key] = Math.max(max[key], v[key]);
      }
    }
    const normals = node.mesh.geometry.normals.map((n) => ({
      x: transform[0]! * n.x + transform[3]! * n.y + transform[6]! * n.z,
      y: transform[1]! * n.x + transform[4]! * n.y + transform[7]! * n.z,
      z: transform[2]! * n.x + transform[5]! * n.y + transform[8]! * n.z,
    }));
    const ranked = this.#lamps
      .map((lamp, index) => {
        const delta: Vec3 = {
          x:
            lamp.position.x - Math.max(min.x, Math.min(max.x, lamp.position.x)),
          y:
            lamp.position.y - Math.max(min.y, Math.min(max.y, lamp.position.y)),
          z:
            lamp.position.z - Math.max(min.z, Math.min(max.z, lamp.position.z)),
        };
        const distance = Math.hypot(delta.x, delta.y, delta.z);
        const inRange = lamp.range === undefined || distance < lamp.range;
        // Don't spend the floor's light budget on lamps behind its sole normal.
        // Closed/multifacing meshes keep any potentially front-facing source.
        const facing =
          distance < 1e-8 ||
          !normals.length ||
          normals.some(
            (n) => n.x * delta.x + n.y * delta.y + n.z * delta.z > 0,
          );
        // Conservative sphere/cone intersection: a broad primitive can cross
        // the cone even when its centre is outside. Never cull on centre alone.
        let cone = 1;
        if (lamp.kind === 'spot') {
          const v = {
            x: (min.x + max.x) / 2 - lamp.position.x,
            y: (min.y + max.y) / 2 - lamp.position.y,
            z: (min.z + max.z) / 2 - lamp.position.z,
          };
          const length = Math.hypot(v.x, v.y, v.z);
          const radius =
            Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2;
          if (length > radius) {
            const cosine =
              (v.x * lamp.direction.x +
                v.y * lamp.direction.y +
                v.z * lamp.direction.z) /
              (length *
                Math.hypot(
                  lamp.direction.x,
                  lamp.direction.y,
                  lamp.direction.z,
                ));
            const angle = Math.max(
              0,
              Math.acos(Math.max(-1, Math.min(1, cosine))) -
                Math.asin(radius / length),
            );
            cone = angle >= lamp.outerConeAngle ? 0 : 1;
          }
        }
        const fade =
          lamp.range === undefined
            ? 1
            : Math.max(0, 1 - (distance / lamp.range) ** 4) ** 2;
        return {
          lamp,
          index,
          score:
            inRange && facing && cone > 0
              ? (lamp.intensity * fade) /
                Math.max(
                  distance * distance,
                  (lamp.minimumDistance ?? 0.1) ** 2,
                )
              : 0,
        };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index);
    const selected = Object.freeze([
      ...this.#global,
      ...ranked
        .slice(0, this.limit - this.#global.length)
        .map((entry) => entry.lamp),
    ]);
    this.#cache.set(node, { matrix, mesh: node.mesh, lights: selected });
    return selected;
  };
  get stats() {
    return {
      cacheHits: this.#hits,
      selections: this.#selections,
      candidates: this.#candidates,
    };
  }
}
