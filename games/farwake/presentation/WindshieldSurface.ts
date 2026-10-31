import {
  Mesh3D,
  MeshGeometry,
  Node3D,
  matrixPoint,
} from '../../../src/3d/index.js';
import { cockpitProjectionData } from './CockpitProjectionData.js';
import type { Vec3, DynamicTextureImage } from '../../../src/3d/index.js';
import { localPoint } from '../combat/AimProjection.js';
import type { VideoTextureImage } from '../../../src/3d/index.js';
import { callFrame, windshieldLayout } from './WindshieldApp.js';
import type { WindshieldHud } from './WindshieldHud.js';

export const cockpitPaneNames = [
  'WindshieldSurface',
  'WindowSurfaceLeft',
  'WindowSurfaceRight',
  'WindowSurfaceTopLeft',
  'WindowSurfaceTopRight',
] as const;
export type WindshieldMode = 'clear' | 'display';
export const windshieldMesh = { repeat: [308, 196] as const, fill: 0.8 };
const transitionSeconds = 0.55;

/** UI projection is separate from the authored physical glazing. */
export class WindshieldSurface {
  readonly glazing: Node3D[] = [];
  readonly panes: readonly Node3D[];
  readonly pane: Node3D;
  readonly screen = new Node3D('windshield mesh screen');
  readonly callScreen = new Node3D('windshield call video');
  #callImage: VideoTextureImage | null = null;
  readonly screens: readonly Node3D[];
  #mode: WindshieldMode = 'clear';
  #progress = 0;
  constructor(
    modelRoot: Node3D,
    private readonly hud: WindshieldHud,
    pilotEye: Vec3,
  ) {
    const nodes = new Map<string, Node3D[]>();
    modelRoot.traverse((node) => {
      const entries = nodes.get(node.name) ?? [];
      entries.push(node);
      nodes.set(node.name, entries);
    });
    this.panes = Object.freeze(
      cockpitProjectionData.panes.map((record) => {
        const physical = nodes.get(record.physicalPane);
        if (physical?.length !== 1 || !physical[0]!.mesh)
          throw new Error(
            `Cockpit requires one glass mesh: ${record.physicalPane}`,
          );
        const glass = physical[0]!;
        this.glazing.push(glass);
        glass.mesh = new Mesh3D(
          glass.mesh!.geometry,
          glass.mesh!.materials.map((material) => ({
            ...material,
            color: '#ffffff',
            opacity: 0.02,
          })),
        );
        const pane = new Node3D(record.projectionName);
        pane.matrix = record.matrixColumnMajor;
        pane.mesh = new Mesh3D(
          new MeshGeometry(
            record.positions.map(([x, y, z]) => ({ x, y, z })),
            [{ id: 'projection', indices: [0, 1, 2, 3], material: 0 }],
            [],
            { texCoords: record.uv0 },
          ),
          [{ color: '#ffffff', opacity: 0, unlit: true }],
        );
        modelRoot.add(pane);
        return pane;
      }),
    );
    this.pane = this.panes[0]!;
    const world = this.pane.worldMatrix();
    // Place the fixed aiming mark at the pilot's forward sightline on this actual plane.
    // The local +Z offset moves projection toward the pilot, away from the glass.
    const eye = localPoint(world, pilotEye);
    const ahead = localPoint(world, { ...pilotEye, z: pilotEye.z + 1 });
    const dz = ahead.z - eye.z;
    if (Math.abs(dz) < 1e-9)
      throw new Error('Windshield is parallel to pilot sightline');
    const offset = 0.003,
      t = (offset - eye.z) / dz;
    if (t <= 0) throw new Error('Windshield must be ahead of pilot');
    hud.root.transform = {
      position: {
        x: eye.x + (ahead.x - eye.x) * t,
        y: eye.y + (ahead.y - eye.y) * t,
        z: offset,
      },
      rotation: { x: 0, y: 0, z: 0 },
      scale: {
        x: 0.15 / Math.hypot(world[0], world[1], world[2]),
        y: 0.15 / Math.hypot(world[4], world[5], world[6]),
        z: 1,
      },
    };
    this.pane.add(hud.root);
    for (const pane of this.panes)
      pane.castsShadow = pane.receivesShadow = false;
    for (const pane of this.panes)
      pane.mesh = new Mesh3D(pane.mesh!.geometry, [
        { color: '#ffffff', opacity: 0, unlit: true },
      ]);
    this.screens = Object.freeze(
      this.panes.map((pane, index) => {
        const screen = new Node3D(`${pane.name} glass filaments`);
        // The authored projection rectangle is only a UI patch. Shades follow
        // the complete curved glazing, inset toward the pilot to avoid z-fighting.
        const physical = nodes.get(
          cockpitProjectionData.panes[index]!.physicalPane,
        )![0]!;
        const source = physical.mesh!.geometry;
        const physicalWorld = physical.worldMatrix(),
          paneWorld = pane.worldMatrix();
        const positions = source.vertices.map((vertex) => {
          const point = matrixPoint(physicalWorld, vertex);
          const dx = pilotEye.x - point.x,
            dy = pilotEye.y - point.y,
            dz = pilotEye.z - point.z;
          const length = Math.hypot(dx, dy, dz);
          if (length < 0.001)
            throw new Error('Pilot eye intersects cockpit glazing');
          return localPoint(paneWorld, {
            x: point.x + (dx / length) * 0.001,
            y: point.y + (dy / length) * 0.001,
            z: point.z + (dz / length) * 0.001,
          });
        });
        // One metric grid: never normalize each differently sized pane to 0..1.
        // Front coordinates also align with the independent UI content patch.
        const { minX, maxX, minY, maxY } =
          cockpitProjectionData.panes[0].bounds;
        // Curved side panes are closed glass shells. Only the cabin-facing
        // skin carries filaments; copying both skins closes the holes and beats.
        // Work in source space so the cockpit's reflected Z does not flip winding.
        const localEye = localPoint(physicalWorld, pilotEye);
        const faces =
          index === 0
            ? source.faces
            : source.faces.filter((face) => {
                const [a, b, c] = face.indices
                  .slice(0, 3)
                  .map((i) => source.vertices[i]!);
                const ux = b!.x - a!.x,
                  uy = b!.y - a!.y,
                  uz = b!.z - a!.z;
                const vx = c!.x - a!.x,
                  vy = c!.y - a!.y,
                  vz = c!.z - a!.z;
                return (
                  (uy * vz - uz * vy) * (localEye.x - a!.x) +
                    (uz * vx - ux * vz) * (localEye.y - a!.y) +
                    (ux * vy - uy * vx) * (localEye.z - a!.z) >
                  0
                );
              });
        if (!faces.length)
          throw new Error(`No cabin-facing glazing: ${physical.name}`);
        const geometry = new MeshGeometry(
          positions,
          faces.map((face) => ({ ...face, material: 0 })),
          [],
          {
            texCoords: positions.map((p) => [
              (p.x - minX) / (maxX - minX),
              1 - (p.y - minY) / (maxY - minY),
            ]),
          },
        );
        screen.mesh = new Mesh3D(geometry, [
          {
            color: '#080b0e',
            opacity: 0.96,
            unlit: true,
            screenDoor: windshieldMesh,
          },
        ]);
        screen.transform = {
          ...screen.transform,
          position: { x: 0, y: 0, z: 0 },
        };
        screen.castsShadow = screen.receivesShadow = false;
        pane.add(screen);
        return screen;
      }),
    );
    // Text and controls occupy a safe rectangle; the glass covering does not.
    this.screen.mesh = new Mesh3D(this.pane.mesh!.geometry, [
      { color: '#ffffff', opacity: 0, unlit: true, screenDoor: windshieldMesh },
    ]);
    this.screen.transform = {
      ...this.screen.transform,
      position: { x: 0, y: 0, z: 0.002 },
    };
    this.screen.renderOrder = 1;
    this.screen.castsShadow = this.screen.receivesShadow = false;
    this.pane.add(this.screen);
    const vertices = this.pane.mesh!.geometry.vertices;
    hud.configureScreenDoor(windshieldMesh, {
      minX: Math.min(...vertices.map((v) => v.x)),
      maxX: Math.max(...vertices.map((v) => v.x)),
      minY: Math.min(...vertices.map((v) => v.y)),
      maxY: Math.max(...vertices.map((v) => v.y)),
    });
    this.callScreen.castsShadow = this.callScreen.receivesShadow = false;
    this.callScreen.transform = {
      ...this.callScreen.transform,
      position: { x: 0, y: 0, z: 0.001 },
    };
    this.callScreen.visible = false;
    this.callScreen.renderOrder = 1;
    this.screen.add(this.callScreen);
    this.apply();
  }
  setCallVideo(image: VideoTextureImage | null): void {
    this.callScreen.visible = image !== null;
    if (image === this.#callImage) return;
    this.#callImage = image;
    if (!image) {
      this.callScreen.mesh = null;
      return;
    }
    const points = this.pane.mesh!.geometry.vertices;
    const minX = Math.min(...points.map((v) => v.x)),
      maxX = Math.max(...points.map((v) => v.x));
    const minY = Math.min(...points.map((v) => v.y)),
      maxY = Math.max(...points.map((v) => v.y));
    const { scale, x: offsetX, y: offsetY } = windshieldLayout;
    const x = (callFrame.x * scale + offsetX) / 2048,
      y = (callFrame.y * scale + offsetY) / 1408;
    const w = (callFrame.size * scale) / 2048,
      h = (callFrame.size * scale) / 1408;
    const point = (u: number, v: number) => ({
      x: minX + u * (maxX - minX),
      y: minY + v * (maxY - minY),
      z: 0,
    });
    const geometry = new MeshGeometry(
      [
        point(x, 1 - y - h),
        point(x + w, 1 - y - h),
        point(x + w, 1 - y),
        point(x, 1 - y),
      ],
      [{ id: 'call', indices: [0, 1, 2, 3], material: 0 }],
      [],
      {
        texCoords: [
          [0, 1],
          [1, 1],
          [1, 0],
          [0, 0],
        ],
      },
    );
    this.callScreen.mesh = new Mesh3D(geometry, [
      {
        color: '#ffffff',
        opacity: 0.96,
        unlit: true,
        saturation: 0.25,
        baseColorTexture: {
          image,
          filter: 'linear',
          wrapS: 'clamp',
          wrapT: 'clamp',
        },
        screenDoor: {
          fill: windshieldMesh.fill,
          repeat: [windshieldMesh.repeat[0] * w, windshieldMesh.repeat[1] * h],
          offset: [windshieldMesh.repeat[0] * x, windshieldMesh.repeat[1] * y],
        },
      },
    ]);
  }
  setDisplayImage(image: DynamicTextureImage): void {
    this.screen.mesh = new Mesh3D(this.screen.mesh!.geometry, [
      {
        color: '#ffffff',
        textureAlpha: true,
        baseColorTexture: {
          image,
          filter: 'linear',
          wrapS: 'clamp',
          wrapT: 'clamp',
        },
        opacity: 0.96,
        unlit: true,
        screenDoor: windshieldMesh,
      },
    ]);
  }
  get mode(): WindshieldMode {
    return this.#mode;
  }
  setMode(mode: WindshieldMode): void {
    if (mode !== 'clear' && mode !== 'display')
      throw new Error('Invalid windshield mode');
    if (mode === this.#mode) return;
    this.#mode = mode;
  }
  get transition(): number {
    return this.#progress;
  }
  update(dt: number): void {
    if (!Number.isFinite(dt) || dt < 0)
      throw new Error('Invalid windshield transition delta');
    const next = Math.max(
      0,
      Math.min(
        1,
        this.#progress +
          ((this.#mode === 'display' ? 1 : -1) * dt) / transitionSeconds,
      ),
    );
    if (next === this.#progress) return;
    this.#progress = next;
    this.apply();
  }
  private apply(): void {
    const p = this.#progress;
    for (const screen of this.screens) screen.opacity = p * p * (3 - 2 * p);
    this.screen.opacity = p * p * (3 - 2 * p);
    const display = p >= 0.35;
    this.hud.setDisplayMode(display);
    const alpha = display ? Math.min(1, (p - 0.35) / 0.5) : 1 - p / 0.35;
    this.hud.setProjectionFade(alpha * alpha * (3 - 2 * alpha));
  }
}
