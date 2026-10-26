import { Node3D } from '../../src/3d/index.js';
import type { Vec3 } from '../../src/3d/index.js';
import { CollisionWorld3D } from '../../src/physics/3d/index.js';
import type { KinematicPlatform3D } from '../../src/physics/3d/index.js';
import { createBoxAssembly } from '../3d/BoxAssembly.js';
interface Route {
  readonly platform: KinematicPlatform3D;
  readonly node: Node3D;
  readonly axis: 'x' | 'y';
  readonly low: number;
  readonly high: number;
  readonly speed: number;
  readonly dwell: number;
  direction: 1 | -1;
  waiting: number;
}
function platformArtwork(size: Vec3, color: string): Node3D {
  const parts = [
    {
      id: 'deck',
      color: '#647b88',
      transform: {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: size.x / 2, y: size.y / 2, z: size.z / 2 },
      },
    },
  ];
  for (const x of [-size.x / 2 + 0.04, size.x / 2 - 0.04])
    parts.push({
      id: `edge ${x}`,
      color,
      transform: {
        position: { x, y: size.y / 2 + 0.002, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 0.035, y: 0.003, z: size.z / 2 },
      },
    });
  for (const z of [-size.z / 2 + 0.04, size.z / 2 - 0.04])
    parts.push({
      id: `end ${z}`,
      color,
      transform: {
        position: { x: 0, y: size.y / 2 + 0.002, z },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: size.x / 2, y: 0.003, z: 0.035 },
      },
    });
  parts.push({
    id: 'heading stripe',
    color: '#e9e3ff',
    transform: {
      position: { x: 0, y: size.y / 2 + 0.004, z: 0.3 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 0.06, y: 0.004, z: 0.55 },
    },
  });
  return createBoxAssembly(parts);
}
/** Demo path planning only. Targets are speed-limited from committed positions:
 * an obstructed lift never jumps ahead to catch up with an animation timer. */
export class MovingCourse {
  readonly root = new Node3D('moving platforms');
  readonly lift: KinematicPlatform3D;
  readonly shuttle: KinematicPlatform3D;
  readonly turntable: KinematicPlatform3D;
  #turntableNode: Node3D;
  #routes: Route[];
  constructor(world: CollisionWorld3D) {
    const size = { x: 3, y: 0.2, z: 2.5 };
    this.lift = world.addPlatform('lift', size, { x: -0.4, y: 0.15, z: 14 });
    this.shuttle = world.addPlatform('shuttle', size, { x: 3, y: 0.15, z: -3 });
    const turntableSize = { x: 4, y: 0.2, z: 3 };
    this.turntable = world.addPlatform('turntable', turntableSize, {
      x: 0,
      y: 0.15,
      z: 3.5,
    });
    this.#turntableNode = platformArtwork(turntableSize, '#bc9bff');
    this.root.add(this.#turntableNode);
    this.#routes = [
      {
        platform: this.lift,
        node: platformArtwork(size, '#67ead8'),
        axis: 'y',
        low: 0.15,
        high: 2.9,
        speed: 0.9,
        dwell: 1.5,
        waiting: 1.5,
        direction: 1,
      },
      {
        platform: this.shuttle,
        node: platformArtwork(size, '#ffcc79'),
        axis: 'x',
        low: 3,
        high: 8,
        speed: 1.3,
        dwell: 0.8,
        waiting: 0.8,
        direction: 1,
      },
    ];
    for (const route of this.#routes) this.root.add(route.node);
    this.present(1);
  }
  request(dt: number, running: boolean): void {
    this.turntable.rotateTo(
      this.turntable.telemetry.yaw + (running ? (Math.PI / 6) * dt : 0),
    );
    for (const route of this.#routes) {
      const position = route.platform.telemetry.position;
      if (!running) {
        route.platform.moveTo(position);
        continue;
      }
      if (route.waiting > 0) {
        route.waiting = Math.max(0, route.waiting - dt);
        route.platform.moveTo(position);
        continue;
      }
      const goal = route.direction === 1 ? route.high : route.low;
      if (Math.abs(position[route.axis] - goal) < 1e-7) {
        route.direction = route.direction === 1 ? -1 : 1;
        route.waiting = route.dwell;
        route.platform.moveTo(position);
        continue;
      }
      route.platform.moveTo({
        ...position,
        [route.axis]:
          position[route.axis] +
          route.direction *
            Math.min(Math.abs(goal - position[route.axis]), route.speed * dt),
      });
    }
  }
  present(alpha: number): void {
    for (const { platform, node } of [
      ...this.#routes,
      { platform: this.turntable, node: this.#turntableNode },
    ]) {
      const pose = platform.sample(alpha);
      node.transform = {
        ...node.transform,
        position: pose.position,
        rotation: { x: 0, y: pose.yaw, z: 0 },
      };
    }
  }
  location(id: 'lift' | 'shuttle' | 'turntable') {
    const reading = this[id].telemetry;
    return {
      feet: {
        x:
          reading.position.x +
          (id === 'turntable' ? 0.8 * Math.cos(reading.yaw) : 0),
        y: reading.position.y + reading.size.y / 2,
        z:
          reading.position.z -
          (id === 'turntable' ? 0.8 * Math.sin(reading.yaw) : 0),
      },
      yaw: id === 'lift' ? -Math.PI / 2 : reading.yaw,
    };
  }
  isPlatform(id: string | null): boolean {
    return id === 'lift' || id === 'shuttle' || id === 'turntable';
  }
}
