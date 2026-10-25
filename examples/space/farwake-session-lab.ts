import { Rocket } from '../../src/index.js';
import { Node3D } from '../../src/3d/index.js';
import {
  FarwakeSession,
  sessionMode,
} from '../../games/farwake/application/FarwakeSession.js';
import { loadShipSetup } from '../../games/farwake/application/loadShipSetup.js';
import { FlightWorld } from '../../games/farwake/world/FlightWorld.js';

function element<T extends HTMLElement>(id: string): T {
  const value = document.querySelector<T>(id);
  if (!value) throw new Error(`Missing ${id}`);
  return value;
}
let runtime: Rocket | undefined;
function fail(error: unknown) {
  runtime?.stop();
  element('#lab-error').textContent =
    error instanceof Error ? error.message : String(error);
}
async function start() {
  const setup = await loadShipSetup(
    new URL('../../../games/farwake/ships/gunship.json', import.meta.url),
  );
  const config = {
    ...setup.profile.production,
    facilities: [
      ...setup.profile.production.facilities,
      {
        id: 'lab-refinery',
        label: 'Site refinery',
        category: 'refining',
        recipes: ['refine-alloy'],
        constructionCost: {},
        operatingConditions: ['powered'],
      },
      {
        id: 'lab-fabricator',
        label: 'Site fabricator',
        category: 'fabricating',
        recipes: ['fabricate-part'],
        constructionCost: {},
        operatingConditions: ['powered'],
      },
    ],
  };
  const session = new FarwakeSession(setup.profile, setup.initialState, config);
  const sim = session.economy.simulation;
  const contact = {
    id: 'lab-station',
    label: 'Lab station',
    positionM: { x: 0, y: 0, z: 3500 },
    arrivalRadiusM: 100,
  };
  const world = new FlightWorld(
    new Node3D('headless field'),
    null,
    [],
    [contact],
    [],
    (contacts) => session.ship.navigation.setContacts(contacts),
  );
  session.installWorld(world, () => {});
  session.setAimProjection(() => null);
  session.ship.internals.assignWorker('internal-1', 'engineer-a');
  session.ship.internals.supply('internal-1', 'alloy', 8);
  session.ship.internals.requestEnabled('internal-1', true);
  session.ship.cooling.requestEnabled(true);
  const remote = ['site-a', 'site-b'].map((id) => {
    sim.createInventory({ id, capacityPerMaterial: 100, initial: { ore: 16 } });
    const facilities = ['lab-refinery', 'lab-fabricator'].map((definition) => {
      const built = sim.addFacility(definition, id);
      if (!built.ok) throw new Error(built.reason);
      sim.setFacilityCondition(built.facilityId, 'powered', true);
      return built.facilityId;
    });
    return { id, facilities };
  });
  const pause = element<HTMLButtonElement>('#pause'),
    power = element<HTMLButtonElement>('#site-power'),
    route = element<HTMLSelectElement>('#route');
  let paused = false,
    powered = true,
    lastTick = -1;
  pause.disabled = power.disabled = false;
  pause.addEventListener('click', () => {
    paused = !paused;
    pause.textContent = paused ? 'Resume session' : 'Pause session';
  });
  power.addEventListener('click', () => {
    powered = !powered;
    for (const id of remote[0]!.facilities)
      sim.setFacilityCondition(id, 'powered', powered);
    power.textContent = powered ? 'Cut Site A power' : 'Restore Site A power';
  });
  const engine = new Rocket({
    fixed: { step: 1 / 60, maxSteps: 8 },
    onError: fail,
  });
  runtime = engine;
  const scene = engine.scene(
    {
      fixedUpdate(dt, frame): undefined {
        session.step(
          dt,
          frame,
          paused || document.visibilityState === 'hidden'
            ? 'paused'
            : sessionMode(route.value),
        );
        return undefined;
      },
    },
    { keepAlive: true },
  );
  engine.presentation({
    scene,
    render() {
      const summary = sim.summary();
      element('#state').textContent = paused ? 'Paused' : 'Running';
      if (summary.tick === lastTick) return;
      lastTick = summary.tick;
      element('#tick').textContent = String(summary.tick);
      element('#elapsed').textContent = `${summary.timeSeconds.toFixed(1)} s`;
      const installation = session.ship.telemetry.internals.installations.find(
        (i) => i.slotId === 'internal-1',
      )!;
      const rows = [
        {
          label: 'Onboard fabricator',
          inventory: installation.inventory!,
          jobs: installation.facility!.jobs,
        },
        ...remote.map((site, index) => ({
          label: `Site ${index === 0 ? 'A' : 'B'}`,
          inventory: sim.inventory(site.id).summary(),
          jobs: site.facilities.flatMap((id) => sim.facilitySnapshot(id).jobs),
        })),
      ];
      element('#sites').replaceChildren(
        ...rows.map((row) => {
          const tr = document.createElement('tr');
          const values = [
            row.label,
            ...['ore', 'alloy', 'part'].map((id) =>
              String(row.inventory.quantities[id] ?? 0),
            ),
            row.jobs
              .map((j) => `${j.state} ${(j.progress * 100).toFixed(0)}%`)
              .join(' · '),
          ];
          tr.append(
            ...values.map((value) => {
              const td = document.createElement('td');
              td.textContent = value;
              return td;
            }),
          );
          return tr;
        }),
      );
    },
    dispose(): undefined {
      session.dispose();
      return undefined;
    },
  });
  window.addEventListener(
    'pagehide',
    () => {
      void engine.dispose().catch(fail);
    },
    { once: true },
  );
  await engine.start();
}
void start().catch(fail);
