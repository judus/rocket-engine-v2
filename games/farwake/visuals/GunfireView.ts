import { Mesh3D, MeshGeometry, Node3D } from '../../../src/3d/index.js';
import type { Matrix4, Vec3 } from '../../../src/3d/index.js';
import type { WeaponKind } from '../combat/WeaponDefinitions.js';
import type { GunfireReading } from '../combat/ShipGunfire.js';

/** Compact, deliberately different signatures; colour is independent of instruments. */
export const projectileStyles = Object.freeze({
  rapid: {
    core: '#fff4cf',
    glow: '#ffb64c',
    width: 0.16,
    length: 16,
    halo: 2.2,
    flash: 0.35,
  },
  plasma: {
    core: '#f5eaff',
    glow: '#ab72ff',
    width: 0.5,
    length: 40,
    halo: 3,
    flash: 0.85,
  },
  pulse: {
    core: '#ffecee',
    glow: '#ff3c61',
    width: 0.23,
    length: 68,
    halo: 2.4,
    flash: 0.5,
  },
  heavy: {
    core: '#fff6de',
    glow: '#ff9b32',
    width: 0.7,
    length: 85,
    halo: 3,
    flash: 1.5,
  },
} satisfies Record<WeaponKind, object>);
/** A pointed, tapered volume, shared by every projectile. No texture uploads. */
function tracerGeometry(): MeshGeometry {
  const rings = [
    [-1, 0],
    [0.5, 0.35],
    [0.88, 1],
    [1, 0],
  ] as const;
  const vertices = rings.flatMap(([z, r]) =>
    Array.from({ length: 8 }, (_, i) => ({
      x: Math.cos((i * Math.PI) / 4) * r,
      y: Math.sin((i * Math.PI) / 4) * r,
      z,
    })),
  );
  const faces = Array.from({ length: 3 }, (_, ring) =>
    Array.from({ length: 8 }, (_, i) => ({
      id: `${ring}/${i}`,
      indices: [
        ring * 8 + i,
        ring * 8 + ((i + 1) % 8),
        (ring + 1) * 8 + ((i + 1) % 8),
        (ring + 1) * 8 + i,
      ],
      material: 0,
    })),
  ).flat();
  return new MeshGeometry(vertices, faces);
}
/** Retained shared geometry for bolts/flashes/sparks; no canvas uploads or simulation. */
export function gunfireView() {
  const root = new Node3D('gunfire effects');
  const geometry = new MeshGeometry(
    [
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: -1 },
      { x: -1, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: -1, z: 0 },
    ],
    [
      [0, 2, 4],
      [0, 4, 3],
      [0, 3, 5],
      [0, 5, 2],
      [1, 4, 2],
      [1, 3, 4],
      [1, 5, 3],
      [1, 2, 5],
    ].map((indices, i) => ({
      id: String(i),
      indices: [...indices].reverse(),
      material: 0,
    })),
  );
  const tracer = tracerGeometry();
  const meshes = Object.fromEntries(
    Object.entries(projectileStyles).map(([kind, s]) => [
      kind,
      {
        core: new Mesh3D(tracer, [{ color: s.core, unlit: true }]),
        halo: new Mesh3D(tracer, [
          { color: s.glow, unlit: true, opacity: 0.16 },
        ]),
        flash: new Mesh3D(geometry, [
          { color: s.core, unlit: true, opacity: 0.85 },
        ]),
        impact: new Mesh3D(geometry, [
          { color: s.glow, unlit: true, opacity: 0.75 },
        ]),
      },
    ]),
  ) as Record<
    WeaponKind,
    { core: Mesh3D; halo: Mesh3D; flash: Mesh3D; impact: Mesh3D }
  >;
  const debrisMesh = new Mesh3D(geometry, [{ color: '#756d63' }]);
  const nodes = new Map<string, Node3D>();
  return {
    root,
    update(reading: GunfireReading) {
      const live = new Set<string>();
      const get = (key: string, mesh: Mesh3D) => {
        live.add(key);
        let node = nodes.get(key);
        if (!node) {
          node = new Node3D(key);
          node.mesh = mesh;
          node.castsShadow = node.receivesShadow = false;
          nodes.set(key, node);
          root.add(node);
        }
        return node;
      };
      for (const bolt of reading.bolts) {
        const style = projectileStyles[bolt.weapon];
        const n = get(`bolt-${bolt.id}`, meshes[bolt.weapon].core),
          v = bolt.velocity,
          length = Math.hypot(v.x, v.y, v.z);
        const f = { x: v.x / length, y: v.y / length, z: v.z / length };
        let r: Vec3 = { x: f.z, y: 0, z: -f.x };
        const rl = Math.hypot(r.x, r.z);
        r =
          rl > 1e-8 ? { x: r.x / rl, y: 0, z: r.z / rl } : { x: 1, y: 0, z: 0 };
        const u = {
          x: f.y * r.z - f.z * r.y,
          y: f.z * r.x - f.x * r.z,
          z: f.x * r.y - f.y * r.x,
        };
        const p = bolt.position;
        // A new tracer must not extend behind its muzzle into the cockpit.
        const halfLength = Math.min(style.length / 2, bolt.travelledM / 2);
        n.visible = halfLength > 0;
        n.matrix = [
          r.x * style.width,
          r.y * style.width,
          r.z * style.width,
          0,
          u.x * style.width,
          u.y * style.width,
          u.z * style.width,
          0,
          f.x * halfLength,
          f.y * halfLength,
          f.z * halfLength,
          0,
          p.x - f.x * halfLength,
          p.y - f.y * halfLength,
          p.z - f.z * halfLength,
          1,
        ];
        const halo = get(`halo-${bolt.id}`, meshes[bolt.weapon].halo);
        halo.visible = n.visible;
        // Broaden the glow only after it has left the cabin; the tail still starts at the muzzle.
        const spread = Math.min(
          style.halo,
          0.55 / style.width + bolt.travelledM / 80,
        );
        halo.matrix = n.matrix.map((v, i) =>
          i < 8 && i % 4 !== 3 ? v * spread : v,
        ) as unknown as Matrix4;
      }
      for (const [kind, effects] of [
        ['flash', reading.flashes],
        ['impact', reading.impacts],
      ] as const)
        for (const effect of effects) {
          const n = get(`${kind}-${effect.id}`, meshes[effect.weapon][kind]),
            progress = 1 - effect.life / effect.duration;
          const style = projectileStyles[effect.weapon];
          const scale =
            kind === 'flash'
              ? style.flash * (1 + progress * 2)
              : style.flash * 2 +
                progress * (effect.weapon === 'heavy' ? 18 : 7);
          n.transform = {
            position: effect.position,
            rotation: { x: progress * 4, y: progress * 3, z: 0 },
            scale: { x: scale, y: scale, z: scale },
          };
          n.opacity = 1 - progress;
        }
      for (const effect of reading.destructions) {
        const progress = 1 - effect.life / effect.duration;
        for (let i = 0; i < 12; i++) {
          const n = get(`debris-${effect.id}-${i}`, debrisMesh);
          const angle = i * 2.399963229728653;
          const y = 1 - (2 * (i + 0.5)) / 12;
          const horizontal = Math.sqrt(1 - y * y);
          const distance = effect.radiusM * (0.4 + progress * 1.4);
          const size = Math.max(0.5, effect.radiusM * 0.13) * (1 - progress);
          n.transform = {
            position: {
              x: effect.position.x + Math.cos(angle) * horizontal * distance,
              y: effect.position.y + y * distance,
              z: effect.position.z + Math.sin(angle) * horizontal * distance,
            },
            rotation: { x: angle + progress * 3, y: progress * 4, z: angle },
            scale: { x: size, y: size * 0.65, z: size * 0.8 },
          };
          n.opacity = 1 - progress;
        }
      }
      for (const [key, node] of nodes)
        if (!live.has(key)) {
          root.remove(node);
          nodes.delete(key);
        }
    },
  };
}
