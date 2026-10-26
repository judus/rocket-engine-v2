import test from 'node:test';
import assert from 'node:assert/strict';
import { Node3D, Mesh3D, MeshGeometry } from '../src/3d/index.js';
import {
  FarwakeSession,
  sessionMode,
} from '../games/farwake/application/FarwakeSession.js';
import type { SessionMode } from '../games/farwake/application/FarwakeSession.js';
import {
  OnboardProduction,
  provisionOnboardProduction,
} from '../games/farwake/application/OnboardProduction.js';
import { FlightWorld } from '../games/farwake/world/FlightWorld.js';
import { gunshipSetup } from './helpers/shipSetup.js';
import type { ShipProfile } from '../games/farwake/ship/ShipProfiles.js';

function fixture(profile: Readonly<ShipProfile> = gunshipSetup.profile) {
  const session = new FarwakeSession(
    profile,
    gunshipSetup.initialState,
    profile.production,
  );
  const field = new Node3D('field'),
    node = new Node3D('rock');
  node.mesh = new Mesh3D(
    new MeshGeometry(
      [
        { x: -1, y: -1, z: 100 },
        { x: 1, y: -1, z: 100 },
        { x: 0, y: 1, z: 100 },
      ],
      [{ id: 'face', indices: [0, 1, 2], material: 0 }],
    ),
    [{ color: '#ffffff' }],
  );
  field.add(node);
  session.installWorld(
    new FlightWorld(
      field,
      null,
      [{ id: 'rock', label: 'Rock', node }],
      [],
      ['rock'],
      () => {},
    ),
    () => {},
  );
  session.setAimProjection(() => null);
  const commands = new OnboardProduction(session.ship);
  let tick = 0;
  return {
    session,
    commands,
    step(count = 1, mode: SessionMode = 'unpiloted') {
      for (let i = 0; i < count; i++) {
        tick++;
        session.step(0.05, { tick, dt: 0.05, time: tick * 0.05 }, mode);
      }
    },
  };
}
void test('onboard commands consume real stock, switch retained recipes, and resume without a second input charge', () => {
  const f = fixture();
  try {
    provisionOnboardProduction(f.session.ship);
    f.step();
    assert.equal(
      f.commands.read('fabricator').installation.inventory!.quantities.alloy,
      8,
    );
    assert.equal(
      f.commands
        .read('fabricator')
        .workers.filter((w) => w.specialty === 'engineer').length,
      1,
    );
    assert.equal(
      f.commands.read('fabricator').installation.facility!.workerSlots[0],
      null,
    );
    assert.equal(
      f.commands.read('refinery').installation.facility!.workerSlots[0]?.id,
      'engineer-a',
    );
    f.commands.assignWorker('refinery', null);
    f.commands.assignWorker('fabricator', 'engineer-a');
    f.commands.setEnabled('fabricator', true);
    f.step(20);
    const first = f.commands.read('fabricator').recipes[0]!.job;
    assert.ok(first.active && first.progress > 0);
    const stock =
      f.commands.read('fabricator').installation.inventory!.quantities.alloy;
    f.commands.selectRecipe('fabricator', 'fabricate-parts-batch');
    assert.equal(
      f.commands.read('fabricator').recipes[0]!.job.enabled,
      true,
      'queued commands do not change committed readings',
    );
    f.step(20);
    assert.equal(
      f.commands.read('fabricator').recipes[0]!.job.progress,
      first.progress,
    );
    assert.equal(
      f.commands.read('fabricator').installation.inventory!.quantities.alloy,
      stock! - 5,
    );
    const second = f.commands.read('fabricator').recipes[1]!.job;
    assert.ok(second.active && second.progress > 0);
    f.commands.selectRecipe('fabricator', null);
    f.step(80);
    assert.equal(
      f.commands.read('fabricator').recipes[1]!.job.progress,
      second.progress,
    );
    f.commands.selectRecipe('fabricator', 'fabricate-part');
    f.step(50);
    const reading = f.commands.read('fabricator');
    assert.equal(reading.installation.inventory!.quantities.part, 1);
    assert.equal(reading.installation.inventory!.quantities.alloy, 1);
    assert.equal(reading.recipes[1]!.job.progress, second.progress);
    assert.throws(
      () => f.commands.selectRecipe('fabricator', 'unknown'),
      /not available/,
    );
    assert.throws(
      () => f.commands.selectRecipe('refinery', 'refine-alloy'),
      /automatic/,
    );
  } finally {
    f.session.dispose();
  }
});
void test('automatic refinery uses authored eligibility order, waits for raw material and resumes on supply', () => {
  const original = gunshipSetup.profile;
  const profile = {
    ...original,
    internals: {
      ...original.internals,
      definitions: original.internals.definitions.map((d) =>
        d.id === 'refinery-starter'
          ? { ...d, inventoryAccepts: ['ore', 'alloy', 'part'] }
          : d,
      ),
    },
    production: {
      ...original.production,
      recipes: [
        ...original.production.recipes,
        {
          id: 'recycle-part',
          label: 'Recycle part',
          durationSeconds: 1,
          inputs: { part: 1 },
          outputs: { alloy: 1 },
        },
      ],
      facilities: original.production.facilities.map((d) =>
        d.id === 'onboard-refinery'
          ? { ...d, recipes: ['refine-alloy', 'recycle-part'] }
          : d,
      ),
    },
  };
  const f = fixture(profile);
  try {
    const ship = f.session.ship;
    ship.internals.assignWorker('internal-2', 'engineer-a');
    ship.internals.requestEnabled('internal-2', true);
    f.step(20);
    assert.ok(f.commands.read('refinery').recipes.every((r) => !r.job.enabled));
    ship.internals.supply('internal-2', 'ore', 2);
    ship.internals.supply('internal-2', 'part', 1);
    f.step(10);
    assert.equal(f.commands.read('refinery').recipes[0]!.job.active, true);
    assert.equal(f.commands.read('refinery').recipes[1]!.job.active, false);
    f.step(100);
    const result = f.commands.read('refinery');
    assert.equal(result.installation.inventory!.quantities.alloy, 2);
    assert.equal(result.installation.inventory!.quantities.ore, 0);
    assert.equal(result.installation.inventory!.quantities.part, 0);
    assert.ok(result.recipes.every((r) => !r.job.enabled));
    ship.internals.supply('internal-2', 'ore', 2);
    f.step(75);
    assert.equal(
      f.commands.read('refinery').installation.inventory!.quantities.alloy,
      3,
    );
  } finally {
    f.session.dispose();
  }
});
void test('rooms retain production, menus pause without catch-up, operating gates block/resume and transfers conserve stock', () => {
  const f = fixture();
  try {
    provisionOnboardProduction(f.session.ship);
    f.commands.assignWorker('refinery', null);
    f.commands.assignWorker('fabricator', 'engineer-a');
    f.commands.setEnabled('fabricator', true);
    f.commands.assignWorker('refinery', 'generalist');
    f.step(20, sessionMode('aboard:fabricator'));
    const before = f.commands.read('fabricator').recipes[0]!.job.progress;
    f.step(10, sessionMode('aboard:refinery'));
    assert.ok(f.commands.read('fabricator').recipes[0]!.job.progress > before);
    const paused = f.session.economy.simulation.save();
    f.step(100, sessionMode('settings'));
    f.step(100, sessionMode('menu'));
    assert.deepEqual(f.session.economy.simulation.save(), paused);
    f.commands.setEnabled('fabricator', false);
    f.step();
    const stopped = f.commands.read('fabricator').recipes[0]!.job.progress;
    f.step(60);
    assert.equal(
      f.commands.read('fabricator').recipes[0]!.job.progress,
      stopped,
    );
    f.commands.setEnabled('fabricator', true);
    f.step(10);
    assert.ok(f.commands.read('fabricator').recipes[0]!.job.progress > stopped);
    f.session.ship.internals.damage('internal-1', 100);
    f.step();
    assert.equal(
      f.commands.read('fabricator').installation.facility!.conditions.healthy,
      false,
    );
    const damaged = f.commands.read('fabricator').recipes[0]!.job.progress;
    f.step(10);
    assert.equal(
      f.commands.read('fabricator').recipes[0]!.job.progress,
      damaged,
    );
    f.session.ship.internals.repair('internal-1', 100);
    f.step(10);
    assert.ok(f.commands.read('fabricator').recipes[0]!.job.progress > damaged);
    f.step(120, 'berthed');
    const alloy = () =>
      ['fabricator', 'refinery'].reduce(
        (n, room) =>
          n +
          (f.commands.read(room as 'fabricator' | 'refinery').installation
            .inventory!.quantities.alloy ?? 0),
        0,
      );
    f.commands.setEnabled('fabricator', false);
    f.commands.setEnabled('refinery', false);
    f.step();
    const total = alloy();
    f.commands.transfer('refinery', 'fabricator', 'alloy', 1);
    f.step();
    assert.equal(alloy(), total);
    assert.match(f.commands.read('fabricator').receipt, /transferred/);
    f.commands.transfer('refinery', 'fabricator', 'alloy', 999);
    f.step();
    assert.equal(alloy(), total);
    assert.match(f.commands.read('fabricator').receipt, /unavailable|full/);
    f.commands.assignWorker('refinery', 'engineer-a');
    f.step();
    assert.match(f.commands.read('refinery').receipt, /already operating/);
    f.commands.assignWorker('fabricator', null);
    f.step();
    assert.equal(
      f.commands.read('fabricator').installation.facility!.conditions.staffed,
      false,
    );
  } finally {
    f.session.dispose();
  }
});

void test('galley, science lab and infirmary use their real recipes, operators and the session clock', () => {
  const f = fixture();
  try {
    provisionOnboardProduction(f.session.ship);
    for (const room of ['galley', 'science-lab', 'infirmary'] as const)
      f.commands.setEnabled(room, true);
    f.step(350, sessionMode('aboard:galley'));
    for (const [room, input, output, expected] of [
      ['galley', 'ingredients', 'meal', 4],
      ['science-lab', 'part', 'science', 3],
      ['infirmary', 'medical-supplies', 'health-pack', 4],
    ] as const) {
      const reading = f.commands.read(room);
      assert.equal(reading.installation.inventory!.quantities[input], 0);
      assert.equal(
        reading.installation.inventory!.quantities[output],
        expected,
      );
      assert.equal(reading.recipes[0]!.job.batchesCompleted, expected);
      assert.equal(reading.installation.facility!.conditions.staffed, true);
    }
    const before = f.session.economy.simulation.save();
    f.step(40, 'paused');
    assert.deepEqual(f.session.economy.simulation.save(), before);
    f.commands.transfer('galley', 'fridge', 'meal', 2);
    f.step();
    assert.equal(f.commands.readStock('fridge').inventory.quantities.meal, 6);
    assert.equal(
      f.commands.read('galley').installation.inventory!.quantities.meal,
      2,
    );
    f.commands.reassignWorker('galley', 'scientist');
    f.step();
    assert.equal(
      f.commands.read('science-lab').installation.facility!.conditions.staffed,
      false,
    );
    assert.equal(
      f.commands.read('galley').installation.facility!.workerSlots[0]?.id,
      'scientist',
    );
  } finally {
    f.session.dispose();
  }
});

void test('fridge enforces shared food capacity while the session cargo pocket has no gameplay size limit', () => {
  const f = fixture();
  try {
    provisionOnboardProduction(f.session.ship);
    f.session.ship.cargo.requestEnabled(true);
    f.step(70);
    const sim = f.session.economy.simulation;
    const pocketId = f.session.ship.cargoLink.pocketId;
    assert.equal(f.commands.readStock('cargo-link').inventory.id, pocketId);
    assert.equal(f.commands.readStock('cargo-link').capacity, null);
    assert.equal(sim.inventory(pocketId).summary().capacity, undefined);
    assert.equal(
      sim.deposit(pocketId, { ingredients: 1000, ore: 1_000_000 }),
      true,
    );
    f.commands.transfer('cargo-link', 'fridge', 'ingredients', 48);
    f.step();
    assert.equal(f.commands.readStock('fridge').capacity!.used, 60);
    const stock = sim.inventory(pocketId).quantity('ingredients');
    f.commands.transfer('cargo-link', 'fridge', 'ingredients', 1);
    f.step();
    assert.equal(sim.inventory(pocketId).quantity('ingredients'), stock);
    assert.equal(f.commands.readStock('fridge').capacity!.used, 60);
    assert.match(f.commands.readStock('cargo-link').receipt, /refused/);
    f.commands.transfer('fridge', 'cargo-link', 'meal', 2);
    f.step();
    assert.equal(f.commands.readStock('fridge').capacity!.used, 58);
    const alloy = sim.inventory(pocketId).quantity('alloy');
    f.commands.transfer('cargo-link', 'fridge', 'alloy', 1);
    f.step();
    assert.equal(sim.inventory(pocketId).quantity('alloy'), alloy);
    assert.equal(f.commands.readStock('fridge').inventory.quantities.alloy, 0);
    assert.equal(
      f.commands
        .destinations('cargo-link', 'alloy')
        .some((d) => d.room === 'fridge'),
      false,
    );
    assert.equal(
      f.commands
        .destinations('science-lab', 'science')
        .some((d) => d.room === 'cargo-link'),
      false,
    );
    const inventory = f.commands.readStock('cargo-link').inventory;
    f.step(5, sessionMode('aboard:fridge'));
    f.step(5, sessionMode('aboard:cargo-link'));
    assert.deepEqual(
      f.commands.readStock('cargo-link').inventory.quantities,
      inventory.quantities,
    );
  } finally {
    f.session.dispose();
  }
});

void test('cargo transfers check live access at commit, retain stock across outages, and resume after recovery', () => {
  const f = fixture();
  try {
    provisionOnboardProduction(f.session.ship);
    f.session.ship.cargo.requestEnabled(true);
    f.step(70);
    assert.equal(f.commands.readStock('cargo-link').accessible, true);
    const before =
      f.commands.readStock('cargo-link').inventory.quantities[
        'medical-supplies'
      ];
    f.commands.transfer('cargo-link', 'infirmary', 'medical-supplies', 1);
    f.session.ship.cargo.requestEnabled(false);
    f.step();
    assert.equal(
      f.commands.readStock('cargo-link').inventory.quantities[
        'medical-supplies'
      ],
      before,
    );
    assert.match(
      f.commands.readStock('cargo-link').receipt,
      /link unavailable/,
    );
    f.session.ship.cargo.requestEnabled(true);
    f.step(70);
    f.commands.transfer('cargo-link', 'infirmary', 'medical-supplies', 1);
    f.step();
    assert.equal(
      f.commands.readStock('cargo-link').inventory.quantities[
        'medical-supplies'
      ],
      before! - 1,
    );
    assert.equal(
      f.commands.read('infirmary').installation.inventory!.quantities[
        'medical-supplies'
      ],
      9,
    );
    f.session.ship.cargo.requestEnabled(false);
    f.step(400);
    assert.equal(f.session.ship.cargoLink.telemetry.state, 'lost');
    const lostStock = f.commands.readStock('cargo-link').inventory.quantities;
    f.commands.transfer('infirmary', 'cargo-link', 'medical-supplies', 1);
    f.step();
    assert.equal(f.commands.readStock('cargo-link').accessible, false);
    assert.deepEqual(
      f.commands.readStock('cargo-link').inventory.quantities,
      lostStock,
    );
  } finally {
    f.session.dispose();
  }
});
