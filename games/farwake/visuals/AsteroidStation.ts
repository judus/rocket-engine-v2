import { modularPort, portSite, portShafts } from './PortKit.js';
import type { PortKit } from './PortKit.js';
import { dockingBay, dockingTrial } from './DockingBay.js';
import { stationOpening } from './StationOpening.js';
import {
  Mesh3D,
  MeshGeometry,
  Node3D,
  TextureImage,
} from '../../../src/3d/index.js';
import type {
  Vec3,
  Material3D,
  TextureBinding3D,
} from '../../../src/3d/index.js';

/** Exterior and bounded interior scenery, not a playable landing surface. */
export const stationTrial = Object.freeze({
  diameterM: 24000,
  entranceWidthM: dockingTrial.entranceWidthM,
  entranceHeightM: dockingTrial.entranceHeightM,
  standOffM: 300,
});
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const unit = (v: Vec3): Vec3 => {
  const n = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / n, y: v.y / n, z: v.z / n };
};
function rockTextures() {
  const size = 512,
    pixels = new Uint8Array(size * size * 4),
    heights = new Float32Array(size * size);
  const noise = (x: number, y: number) => {
    let t = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
    t = Math.imul(t ^ (t >>> 13), 1274126177);
    return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (x: number, y: number, period: number) => {
    const xx = x / period,
      yy = y / period,
      ix = Math.floor(xx),
      iy = Math.floor(yy);
    const f = (v: number) => v * v * (3 - 2 * v),
      fx = f(xx - ix),
      fy = f(yy - iy);
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const count = size / period;
    const n = (a: number, b: number) => noise(a % count, b % count);
    return lerp(
      lerp(n(ix, iy), n(ix + 1, iy), fx),
      lerp(n(ix, iy + 1), n(ix + 1, iy + 1), fx),
      fy,
    );
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const value =
        0.42 +
        smooth(x, y, 128) * 0.28 +
        smooth(x, y, 32) * 0.2 +
        smooth(x, y, 8) * 0.12 +
        noise(x, y) * 0.12;
      heights[y * size + x] = value;
      const i = (y * size + x) * 4;
      pixels[i] = Math.round(115 * value);
      pixels[i + 1] = Math.round(108 * value);
      pixels[i + 2] = Math.round(99 * value);
      pixels[i + 3] = 255;
    }
  const bumps = new Uint8Array(pixels.length);
  const height = (x: number, y: number) =>
    heights[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const n = unit({
        x: (height(x - 1, y) - height(x + 1, y)) * 3,
        y: (height(x, y - 1) - height(x, y + 1)) * 3,
        z: 1,
      });
      const i = (y * size + x) * 4;
      bumps[i] = Math.round((n.x * 0.5 + 0.5) * 255);
      bumps[i + 1] = Math.round((n.y * 0.5 + 0.5) * 255);
      bumps[i + 2] = Math.round((n.z * 0.5 + 0.5) * 255);
      bumps[i + 3] = 255;
    }
  return {
    color: new TextureImage(size, size, pixels),
    normal: new TextureImage(size, size, bumps, { colorSpace: 'linear' }),
  };
}
export function asteroidStation(
  facade: Node3D,
  kit: PortKit,
  seed = 2126,
  surface: {
    readonly material: Material3D;
    readonly uvScale: number;
  } | null = null,
) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('Station seed must be an unsigned 32-bit integer');
  if (
    surface &&
    (!Number.isFinite(surface.uvScale) ||
      surface.uvScale <= 0 ||
      surface.uvScale > 128)
  )
    throw new RangeError('Invalid station surface UV scale');
  const rng = random(seed);
  const craters = Array.from({ length: 28 }, () => {
    const z = rng() * 2 - 1,
      angle = rng() * Math.PI * 2,
      h = Math.sqrt(1 - z * z);
    return {
      center: { x: Math.cos(angle) * h, y: Math.sin(angle) * h, z },
      size: 0.09 + rng() * 0.19,
      depth: 0.015 + rng() * 0.035,
    };
  });
  const phase = rng() * 6;
  const radius = (p: Vec3) => {
    let r =
      1 +
      0.13 * Math.sin(p.x * 3.1 + p.y * 2.7 + phase) +
      0.08 * Math.cos(p.y * 5 - p.z * 3 + phase) +
      0.035 * Math.sin(p.x * 16 + p.z * 13) * Math.cos(p.y * 11);
    for (const c of craters) {
      const d =
        Math.hypot(p.x - c.center.x, p.y - c.center.y, p.z - c.center.z) /
        c.size;
      r -= c.depth * Math.exp(-d * d * 3);
      r += c.depth * 0.5 * Math.exp(-(((d - 1) / 0.18) ** 2));
    }
    return r;
  };
  const portZ = -10000 * radius({ x: 0, y: 0, z: -1 });
  let vertices: Vec3[] = [
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 },
  ];
  let faces: number[][] = [
    [2, 4, 0],
    [2, 1, 4],
    [2, 5, 1],
    [2, 0, 5],
    [3, 0, 4],
    [3, 4, 1],
    [3, 1, 5],
    [3, 5, 0],
  ];
  for (let level = 0; level < 6; level++) {
    const cache = new Map<string, number>();
    const midpoint = (a: number, b: number) => {
      const key = `${Math.min(a, b)}/${Math.max(a, b)}`;
      let index = cache.get(key);
      if (index !== undefined) return index;
      const p = vertices[a]!,
        q = vertices[b]!;
      index =
        vertices.push(unit({ x: p.x + q.x, y: p.y + q.y, z: p.z + q.z })) - 1;
      cache.set(key, index);
      return index;
    };
    faces = faces.flatMap(([a, b, c]) => {
      const ab = midpoint(a!, b!),
        bc = midpoint(b!, c!),
        ca = midpoint(c!, a!);
      return [
        [a!, ab, ca],
        [ab, b!, bc],
        [ca, bc, c!],
        [ab, bc, ca],
      ];
    });
  }
  let points = vertices.map((p) => {
    const r = radius(p),
      distance = Math.hypot(p.x, p.y);
    const flatten =
      p.z < 0 ? Math.max(0, Math.min(1, (0.09 - distance) / 0.05)) : 0;
    const blend = flatten * flatten * (3 - 2 * flatten);
    return {
      x: p.x * r * 12000,
      y: p.y * r * 8800,
      z: p.z * r * 10000 * (1 - blend) + portZ * blend,
    };
  });
  // A separate excavated terrace high on the front hemisphere, well away from
  // the existing entrance. Flatten its local rock and cut a genuine vertical shaft.
  const nearestTop = points
    .filter((p) => p.y > 0)
    .reduce((best, p) =>
      Math.hypot(p.x - portSite.x, p.z - portSite.z) <
      Math.hypot(best.x - portSite.x, best.z - portSite.z)
        ? p
        : best,
    );
  const liftSurfaceY = nearestTop.y + 20;
  points = points.map((p) => {
    if (p.y <= 0) return p;
    const d = Math.max(
      Math.abs(p.x - portSite.x) / 700,
      Math.abs(p.z - portSite.z) / 800,
    );
    const t = Math.max(0, Math.min(1, 2 - d)),
      weight = t * t * (3 - 2 * t);
    return { ...p, y: p.y + (liftSurfaceY - p.y) * weight };
  });
  for (const shaft of portShafts(kit.layout)) {
    const aperture: readonly (readonly [number, number])[] = [
      [-shaft.width / 2, shaft.length / 2],
      [shaft.width / 2, shaft.length / 2],
      [shaft.width / 2, -shaft.length / 2],
      [-shaft.width / 2, -shaft.length / 2],
    ];
    const topOpening = stationOpening(
      points.map((p) => ({ x: p.x - shaft.x, y: p.z - shaft.z, z: -p.y })),
      vertices.map((p) => ({ x: p.x, y: p.z, z: -p.y })),
      faces,
      aperture,
    );
    points = topOpening.points.map((p) => ({
      x: p.x + shaft.x,
      y: -p.z,
      z: p.y + shaft.z,
    }));
    vertices = topOpening.directions.map((p) => ({ x: p.x, y: -p.z, z: p.y }));
    faces = topOpening.faces;
  }
  const opening = stationOpening(points, vertices, faces);
  points = opening.points;
  vertices = opening.directions.map(unit);
  faces = opening.faces;
  const normals = points.map(() => ({ x: 0, y: 0, z: 0 }));
  for (const [a, b, c] of faces) {
    const p = points[a!]!,
      q = points[b!]!,
      r = points[c!]!;
    const u = { x: q.x - p.x, y: q.y - p.y, z: q.z - p.z },
      v = { x: r.x - p.x, y: r.y - p.y, z: r.z - p.z };
    const n = {
      x: u.y * v.z - u.z * v.y,
      y: u.z * v.x - u.x * v.z,
      z: u.x * v.y - u.y * v.x,
    };
    for (const index of [a!, b!, c!]) {
      normals[index]!.x += n.x;
      normals[index]!.y += n.y;
      normals[index]!.z += n.z;
    }
  }
  const smoothNormals = normals.map(unit);
  const texCoords = vertices.map(
    (p) =>
      [
        (Math.atan2(p.x, -p.z) / Math.PI) * 4 + 4,
        (Math.asin(p.y) / Math.PI) * 8 + 4,
      ] as [number, number],
  );
  const tangents = vertices.map((p, i) => {
    const angle = Math.atan2(p.x, -p.z),
      n = smoothNormals[i]!,
      axis = { x: Math.cos(angle), y: 0, z: Math.sin(angle) };
    const dot = n.x * axis.x + n.z * axis.z;
    const t = unit({
      x: axis.x - n.x * dot,
      y: -n.y * dot,
      z: axis.z - n.z * dot,
    });
    return [t.x, t.y, t.z, -1] as const;
  });
  // Duplicate only UV-wrap vertices; positions and smooth normals remain identical.
  // The seam lives at the rear, but also remains correct when a triangle crosses it.
  const geometryFaces = faces.map((indices, i) => {
    const pole = (index: number) => Math.abs(vertices[index]!.y) > 1 - 1e-8;
    const us = indices
      .filter((index) => !pole(index))
      .map((index) => texCoords[index]![0]);
    const wrap = Math.max(...us) - Math.min(...us) > 4;
    const lift = (u: number) => (wrap && u < 4 ? u + 8 : u);
    const poleU = us.reduce((sum, u) => sum + lift(u), 0) / us.length;
    return {
      id: String(i),
      material: 0,
      indices: indices.map((index) => {
        const u = pole(index) ? poleU : lift(texCoords[index]![0]);
        if (u === texCoords[index]![0]) return index;
        const next = points.push(points[index]!) - 1;
        smoothNormals.push(smoothNormals[index]!);
        tangents.push(tangents[index]!);
        texCoords.push([u, texCoords[index]![1]]);
        return next;
      }),
    };
  });
  const textures = surface ? null : rockTextures();
  const root = new Node3D(`Asteroid station · seed ${seed}`),
    rock = new Node3D('24 km rock exterior');
  rock.mesh = new Mesh3D(
    new MeshGeometry(points, geometryFaces, [], {
      normals: smoothNormals,
      tangents,
      texCoords: surface
        ? texCoords.map(
            ([u, v]) => [u * surface.uvScale, v * surface.uvScale] as const,
          )
        : texCoords,
    }),
    [
      surface?.material ?? {
        color: '#ffffff',
        roughnessFactor: 1,
        metallicFactor: 0,
        baseColorTexture: {
          image: textures!.color,
          filter: 'trilinear',
          wrapS: 'repeat',
          wrapT: 'repeat',
        },
        normalTexture: {
          image: textures!.normal,
          filter: 'trilinear',
          wrapS: 'repeat',
          wrapT: 'repeat',
        },
        normalScale: 0.8,
      },
    ],
  );
  root.add(rock);
  // Bury the entire chamber behind the local irregular rock surface, not just
  // behind the centre of the flattened entrance patch.
  const chamberStartZ = Math.max(
    portZ + dockingTrial.passageLengthM,
    ...points
      .filter(
        (p) =>
          p.z < 0 && Math.hypot(p.x, p.y) < dockingTrial.chamberRadiusM + 400,
      )
      .map((p) => p.z + 150),
  );
  const bay = dockingBay(facade, portZ, chamberStartZ);
  root.add(bay.root);
  const lift = modularPort(kit, liftSurfaceY + portSite.elevationM);
  root.add(lift.root);
  return {
    root,
    port: bay.port,
    rock,
    reference: bay.reference,
    triangleCount: faces.length,
    bay,
    lift,
  };
}

/** Farwake art tuning: small-scale Rock035 detail over the broad procedural base.
 * The measured linear colour midpoint keeps this dark rock map from replacing
 * the macro colour. The immutable images can be shared with the asteroid field. */
export function applyStationRockDetail(
  rock: Node3D,
  colorTexture: TextureBinding3D,
  normalTexture: TextureBinding3D,
): void {
  const macro = rock.mesh;
  if (!macro || macro.materials.length !== 1)
    throw new Error('Station rock requires one macro material');
  rock.mesh = new Mesh3D(macro.geometry, [
    {
      ...macro.materials[0]!,
      detailSurface: {
        colorTexture,
        normalTexture,
        uvScale: 4,
        near: 5000,
        far: 20000,
        colorStrength: 0.7,
        normalStrength: 0.9,
        colorMidpoint: 0.01055,
      },
    },
  ]);
}
