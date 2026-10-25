import { matrixPoint } from './Matrix4.js';
import type { Node3D } from './Node3D.js';
import type { Light3D, LinearColor } from './Lighting3D.js';
export interface GlbLight {
  readonly node: Node3D;
  readonly type: 'point' | 'spot' | 'directional';
  readonly color: LinearColor;
  readonly intensity: number;
  readonly range?: number;
  readonly innerConeAngle: number;
  readonly outerConeAngle: number;
}
export type GlbLightDefinition = Omit<GlbLight, 'node'>;
export function glbExtensions(
  value: unknown,
  allowed: readonly string[],
): Record<string, unknown> {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('GLB: invalid extensions');
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((key) => !allowed.includes(key)))
    throw Error('GLB: unsupported extensions');
  return record;
}
export function glbLights(value: unknown): readonly GlbLightDefinition[] {
  if (value === undefined) return [];
  const root = value as { lights?: unknown };
  if (!root || !Array.isArray(root.lights))
    throw Error('GLB: invalid punctual lights');
  return root.lights.map((value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw Error('GLB: invalid punctual light');
    const l = value as Partial<GlbLightDefinition> & {
      spot?: { innerConeAngle?: number; outerConeAngle?: number };
    };
    if (
      l.spot !== undefined &&
      (!l.spot || typeof l.spot !== 'object' || Array.isArray(l.spot))
    )
      throw Error('GLB: invalid spot definition');
    const type = l.type,
      color = l.color ?? [1, 1, 1],
      intensity = l.intensity ?? 1;
    const innerConeAngle = l.spot?.innerConeAngle ?? 0,
      outerConeAngle = l.spot?.outerConeAngle ?? Math.PI / 4;
    if (
      !['point', 'spot', 'directional'].includes(String(type)) ||
      !Array.isArray(color) ||
      color.length !== 3 ||
      !Array.from(color).every((c) => Number.isFinite(c) && c >= 0 && c <= 1) ||
      !Number.isFinite(intensity) ||
      intensity < 0 ||
      (l.range !== undefined && (!Number.isFinite(l.range) || l.range <= 0)) ||
      !Number.isFinite(innerConeAngle) ||
      !Number.isFinite(outerConeAngle) ||
      innerConeAngle < 0 ||
      outerConeAngle <= innerConeAngle ||
      outerConeAngle > Math.PI / 2
    )
      throw Error('GLB: invalid punctual light');
    return {
      type: type!,
      color: [...color] as unknown as LinearColor,
      intensity,
      innerConeAngle,
      outerConeAngle,
      ...(l.range === undefined ? {} : { range: l.range }),
    };
  });
}
/** Resolve authored -Z emission axes through the current instance hierarchy. */
export function glbWorldLights(
  lights: readonly GlbLight[],
): readonly Light3D[] {
  return lights.map((l) => {
    const m = l.node.worldMatrix(),
      position = matrixPoint(m, { x: 0, y: 0, z: 0 }),
      target = matrixPoint(m, { x: 0, y: 0, z: -1 });
    const d = {
      x: target.x - position.x,
      y: target.y - position.y,
      z: target.z - position.z,
    };
    const length = Math.hypot(d.x, d.y, d.z);
    if (!length) throw Error('GLB: degenerate light transform');
    const direction = { x: d.x / length, y: d.y / length, z: d.z / length };
    const common = { color: l.color, intensity: l.intensity };
    if (l.type === 'directional')
      return {
        ...common,
        kind: 'directional',
        direction: { x: -direction.x, y: -direction.y, z: -direction.z },
      };
    const local = {
      ...common,
      position,
      ...(l.range === undefined ? {} : { range: l.range }),
    };
    return l.type === 'spot'
      ? {
          ...local,
          kind: 'spot',
          direction,
          innerConeAngle: l.innerConeAngle,
          outerConeAngle: l.outerConeAngle,
        }
      : { ...local, kind: 'point' };
  });
}
