import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { StandaloneShip as Ship } from '../examples/ship/StandaloneShip.js';
import { CockpitDashboard } from '../games/farwake/presentation/CockpitDashboard.js';
import { loadShipSetup } from '../games/farwake/application/loadShipSetup.js';
const setup = await loadShipSetup(
  pathToFileURL(resolve('games/farwake/ships/gunship.json')),
  async (url) => new Response(await readFile(url, 'utf8')),
);
function fixture() {
  const ship = new Ship(setup.profile, setup.initialState);
  const dashboard = new CockpitDashboard(ship, () => 0.5);
  let tick = 0;
  const step = () => {
    tick++;
    ship.fixedUpdate(1 / 60, { dt: 1 / 60, time: tick / 60, tick });
  };
  const click = (id: string) => {
    const b = dashboard.buttons.find((b) => b.id === id)!;
    assert.ok(b, `Missing button ${id}`);
    dashboard.click(b.x + b.width / 2, b.y + b.height / 2);
  };
  return { ship, dashboard, step, click };
}
void test('systems dashboard exposes all modules through non-overlapping grid tiles and routes power switches', () => {
  const f = fixture();
  const seen = new Set<string>();
  for (
    let page = 0;
    page < Math.ceil(f.ship.computer.telemetry.modules.length / 6);
    page++
  ) {
    const tiles = f.dashboard.buttons.filter((b) => b.detail !== undefined);
    for (const b of tiles) {
      seen.add(b.id);
      assert.ok(
        b.x >= 0 && b.x + b.width <= 512 && b.y >= 0 && b.y + b.height <= 400,
      );
      for (const other of tiles)
        if (other !== b)
          assert.ok(
            b.x + b.width <= other.x ||
              other.x + other.width <= b.x ||
              b.y + b.height <= other.y ||
              other.y + other.height <= b.y,
          );
    }
    f.click('next');
  }
  assert.equal(seen.size, f.ship.computer.telemetry.modules.length);
  const before = f.ship.computer.telemetry.modules.find(
    (m) => m.id === 'core:shields',
  )!.requested;
  f.click('core:shields');
  assert.equal(
    f.ship.computer.telemetry.modules.find((m) => m.id === 'core:shields')!
      .requested,
    before,
  );
  f.step();
  assert.equal(
    f.ship.computer.telemetry.modules.find((m) => m.id === 'core:shields')!
      .requested,
    !before,
  );
  f.dashboard.click(-1, -1);
  assert.throws(() => f.dashboard.click(NaN, 0), /coordinates/);
  f.ship.dispose();
});
void test('weapons page edits the selected group with independent overlapping membership and committed firing selection', () => {
  const f = fixture();
  f.click('weapons');
  assert.equal(f.dashboard.domain, 'weapons');
  assert.equal(
    f.dashboard.buttons.filter((b) => b.id.startsWith('mount-')).length,
    7,
  );
  f.click('group-4');
  f.step();
  assert.equal(f.ship.mounts.telemetry.selectedGroupId, 'group-4');
  assert.deepEqual(
    f.ship.mounts.telemetry.selectedWeapons.map((i) => i.slotId),
    ['mount-7'],
  );
  f.click('mount-1');
  f.step();
  assert.deepEqual(
    f.ship.mounts.telemetry.selectedWeapons.map((i) => i.slotId),
    ['mount-1', 'mount-7'],
  );
  assert.ok(
    f.ship.mounts.telemetry.groups
      .find((g) => g.id === 'group-6')!
      .mountIds.includes('mount-1'),
  );
  f.click('mount-7');
  f.step();
  assert.deepEqual(
    f.ship.mounts.telemetry.selectedWeapons.map((i) => i.slotId),
    ['mount-1'],
  );
  f.click('systems');
  assert.equal(f.dashboard.domain, 'systems');
  f.ship.dispose();
});
