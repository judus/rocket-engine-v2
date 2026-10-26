import { Node3D, Mesh3D, MeshGeometry } from '../../src/3d/index.js';
import { FarwakeSession } from '../../games/farwake/application/FarwakeSession.js';
import type { SessionMode } from '../../games/farwake/application/FarwakeSession.js';
import type { ShipProfile } from '../../games/farwake/ship/ShipProfiles.js';
import { FlightWorld } from '../../games/farwake/world/FlightWorld.js';
import { LooseCargo } from '../../games/farwake/cargo/LooseCargo.js';
import { MiningField } from '../../games/farwake/mining/MiningField.js';
import { gunshipSetup } from './shipSetup.js';

export function oreSurface(z: number, x = 0) {
  const node = new Node3D('ore surface');
  node.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: -100, y: -100, z: 0 },
        { x: 100, y: -100, z: 0 },
        { x: 100, y: 100, z: 0 },
        { x: -100, y: 100, z: 0 },
      ],
      [{ id: 'surface', indices: [0, 1, 2, 3], material: 0 }],
    ),
    [{ color: '#666666' }],
  );
  node.transform = { ...node.transform, position: { x, y: 0, z } };
  return node;
}
export function miningFixture({
  z = 300,
  x = 0,
  station = false,
  profile = gunshipSetup.profile,
  empty = false,
  velocity = { x: 0, y: 0, z: 0 },
}: {
  z?: number;
  x?: number;
  station?: boolean;
  profile?: Readonly<ShipProfile>;
  empty?: boolean;
  velocity?: { x: number; y: number; z: number };
} = {}) {
  const session = new FarwakeSession(
    profile,
    {
      ...gunshipSetup.initialState,
      velocityMps: velocity,
      energyJ: empty ? 0 : gunshipSetup.initialState.energyJ,
    },
    profile.production,
  );
  const field = new Node3D('field'),
    rock = oreSurface(z, x);
  field.add(rock);
  const world = new FlightWorld(
    field,
    station ? oreSurface(100) : null,
    [{ id: 'ore-rock', label: 'Ore rock', node: rock }],
    [],
    ['ore-rock'],
    () => {},
  );
  session.installWorld(world, () => {});
  session.setAimProjection((p) =>
    p.z > 0 ? { x: p.x / p.z, y: p.y / p.z } : null,
  );
  session.ship.mounts.requestEnabled('mount-3', true);
  session.ship.mounts.selectGroup('group-2');
  if (empty) session.ship.power.requestEnabled(false);
  let tick = 0,
    time = 0;
  return {
    session,
    world,
    step(count = 1, mode: SessionMode = 'piloted', dt = 0.05) {
      for (let i = 0; i < count; i++) {
        tick++;
        time += dt;
        session.step(dt, { tick, time, dt }, mode);
      }
    },
    field() {
      return new MiningField(
        world,
        session.economy.simulation,
        new LooseCargo(session.economy.simulation),
      );
    },
  };
}
