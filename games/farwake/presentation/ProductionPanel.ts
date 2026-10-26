import type {
  OnboardProduction,
  ProductionRoom,
} from '../application/OnboardProduction.js';

import { isProductionRoom } from '../application/OnboardProduction.js';
import { materialIcon } from './MaterialSymbols.js';

const consoles: Readonly<
  Record<ProductionRoom, { title: string; serial: string; section: string }>
> = {
  fabricator: {
    title: 'PARTS FABRICATOR',
    serial: 'FB—01',
    section: 'PRODUCTION',
  },
  refinery: { title: 'ORE PROCESSOR', serial: 'RF—02', section: 'PRODUCTION' },
  galley: { title: 'GALLEY', serial: 'GL—03', section: 'MEAL PREPARATION' },
  'science-lab': { title: 'SCIENCE LAB', serial: 'SC—05', section: 'RESEARCH' },
  infirmary: {
    title: 'INFIRMARY',
    serial: 'MD—06',
    section: 'MEDICAL PREPARATION',
  },
};
const crew: Readonly<
  Record<string, { name: string; portrait: string | null }>
> = {
  'engineer-a': { name: 'Bram Mercer', portrait: 'bram' },
  scientist: { name: 'Ren Talbot', portrait: 'ren' },
  physician: { name: 'Sera Vale', portrait: 'sera' },
  navigator: { name: 'Nadia Varga', portrait: 'nadia' },
  generalist: { name: 'Generalist', portrait: null },
};

/** A machine console over committed readings. All actions use game commands. */
export function createProductionPanel(
  root: HTMLElement,
  production: OnboardProduction,
  signal: AbortSignal,
) {
  root.innerHTML = `
    <header class="machine-header"><div><span class="machine-serial" data-serial></span><h2 data-title></h2></div><span class="machine-badge" data-mode></span></header>
    <div class="machine-status"><i aria-hidden="true"></i><strong data-status></strong><button type="button" data-power></button></div>
    <section class="machine-crew-section" aria-label="Operator">
      <details class="machine-crew"><summary><div class="machine-operator">
        <img src="assets/crew/bram-reference-v1.png" alt="Bram Mercer, chief engineer" />
        <div><span>OPERATOR</span><strong data-operator-name>UNASSIGNED</strong><small data-engineer-location></small></div>
        <span class="machine-crew-action">CHANGE ▸</span>
      </div></summary><div class="machine-crew-picker"><div data-workers role="group" aria-label="Production operator"></div></div></details>
    </section>
    <section class="machine-production" aria-label="Production">
      <div class="machine-section-heading"><span data-section-title>PRODUCTION</span><button type="button" data-hold>HOLD</button></div>
      <div class="machine-current"><span class="machine-schematic" data-current-symbols></span><div><strong data-current-title></strong><small data-current-formula></small></div></div>
      <details class="machine-catalogue"><summary>CHANGE RECIPE <span data-recipe-count></span></summary><input type="search" data-search aria-label="Find recipe" placeholder="FIND SCHEMATIC…" autocomplete="off" /><div class="machine-recipes" data-recipes role="group" aria-label="Production recipes"></div><p data-no-recipes hidden>No matching schematics</p></details>
      <div class="machine-cycle">
        <div class="machine-cycle-label"><span>CYCLE <b data-cycle-number></b> · <span data-cycle-count></span></span><span data-percent></span></div>
        <div class="machine-gauge" role="progressbar" aria-label="Production cycle" aria-valuemin="0" aria-valuemax="100"><div data-fill></div></div>
        <p data-reason></p>
      </div>
    </section>
    <section class="machine-materials" aria-label="Materials">
      <div class="machine-section-heading"><span>MATERIALS</span></div>
      <div class="machine-bins" data-bins aria-label="Machine inventory"></div>
      <div data-routes></div>
    </section>
    <details class="machine-service"><summary>DIAGNOSTICS</summary><p data-operation></p></details>
    <p class="machine-receipt" data-receipt role="status" aria-live="polite"></p>`;
  const get = <T extends HTMLElement>(selector: string): T => {
    const node = root.querySelector<T>(selector);
    if (!node) throw new Error(`Missing production control ${selector}`);
    return node;
  };
  let room: ProductionRoom | null = null;
  let structure = '';
  const current = () => {
    if (!room) throw new Error('Production console is not active');
    return room;
  };
  const pending = () => {
    get('[data-receipt]').textContent = 'COMMAND SENT';
  };
  const filterRecipes = () => {
    const query = get<HTMLInputElement>('[data-search]')
      .value.trim()
      .toLocaleLowerCase();
    let visible = 0;
    for (const button of get(
      '[data-recipes]',
    ).querySelectorAll<HTMLButtonElement>('button')) {
      button.hidden = !(button.textContent ?? '')
        .toLocaleLowerCase()
        .includes(query);
      if (!button.hidden) visible++;
    }
    get('[data-no-recipes]').hidden = visible !== 0;
  };
  get('[data-search]').addEventListener('input', filterRecipes, { signal });
  root.addEventListener(
    'click',
    (event) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>('button')
          : null;
      if (!button || button.disabled) return;
      const r = current();
      const reading = production.read(r);
      if (button.dataset.recipe !== undefined) {
        production.selectRecipe(r, button.dataset.recipe);
        get<HTMLDetailsElement>('.machine-catalogue').open = false;
        get<HTMLElement>('.machine-catalogue summary').focus();
      } else if (button.dataset.worker !== undefined) {
        production.reassignWorker(r, button.dataset.worker || null);
        get<HTMLDetailsElement>('.machine-crew').open = false;
        get<HTMLElement>('.machine-crew summary').focus();
      } else if (button.hasAttribute('data-power'))
        production.setEnabled(r, !reading.installation.operation.requested);
      else if (button.hasAttribute('data-hold'))
        production.selectRecipe(r, null);
      else if (button.dataset.route !== undefined) {
        const route = reading.routes[Number(button.dataset.route)];
        if (!route) throw new Error('Unknown onboard route');
        production.transfer(route.from, route.to, route.resource, 1);
      } else return;
      pending();
    },
    { signal },
  );
  const write = (selector: string, text: string) => {
    const node = get(selector);
    if (node.textContent !== text) node.textContent = text;
  };
  return {
    show(id: string | null) {
      room = isProductionRoom(id) ? id : null;
      root.hidden = room === null;
      if (room) this.update();
    },
    update() {
      if (!room) return;
      const reading = production.read(room),
        { installation, recipes, automatic } = reading;
      const operation = installation.operation;
      const resourceName = (id: string) => {
        const resource = reading.resources.find((r) => r.id === id);
        if (!resource) throw new Error(`Unknown production resource ${id}`);
        return resource.label;
      };
      const quantities = (values: Readonly<Record<string, number>>) =>
        Object.entries(values)
          .map(([id, n]) => `${n} ${resourceName(id)}`)
          .join(' + ') || '—';
      const key = installation.installationId;
      if (structure !== key) {
        structure = key;
        root.scrollTop = 0;
        get<HTMLDetailsElement>('.machine-catalogue').open = false;
        get<HTMLDetailsElement>('.machine-crew').open = false;
        get<HTMLInputElement>('[data-search]').value = '';
        get<HTMLInputElement>('[data-search]').hidden = recipes.length <= 6;
        get('[data-no-recipes]').hidden = true;
        write('[data-title]', consoles[room].title);
        write('[data-serial]', `BUCKET / ${consoles[room].serial}`);
        write('[data-section-title]', consoles[room].section);
        get('[data-bins]').replaceChildren(
          ...reading.materials.map((resource) => {
            const bin = document.createElement('div');
            bin.innerHTML = `${materialIcon(resource.id)}<strong>0</strong><span></span>`;
            bin.dataset.resource = resource.id;
            bin.querySelector('span')!.textContent =
              resource.label.toUpperCase();
            return bin;
          }),
        );
        get('[data-routes]').replaceChildren(
          ...reading.routes.map((route, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'machine-route';
            button.dataset.route = String(index);
            const label = document.createElement('span');
            label.textContent = route.label;
            const amount = document.createElement('b');
            amount.textContent = '+1';
            button.append(label, amount);
            return button;
          }),
        );
        write('[data-mode]', automatic ? 'AUTO FEED' : 'MANUAL');
        get('[data-recipes]').replaceChildren(
          ...recipes.map(({ recipe }) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.recipe = recipe.id;
            button.disabled = automatic;
            button.setAttribute('aria-label', recipe.label);
            const input = Object.keys(recipe.inputs)[0]!,
              output = Object.keys(recipe.outputs)[0]!;
            button.innerHTML = `<span class="machine-schematic">${materialIcon(input)}<span>→</span>${materialIcon(output)}</span><strong></strong><small></small>`;
            button.querySelector('strong')!.textContent = recipe.label;
            button.querySelector('small')!.textContent =
              `${quantities(recipe.inputs)} → ${quantities(recipe.outputs)} / ${recipe.durationSeconds}s`;
            return button;
          }),
        );
        get('[data-workers]').replaceChildren(
          ...[{ id: '', label: 'Release operator' }, ...reading.workers].map(
            (w) => {
              const button = document.createElement('button');
              button.type = 'button';
              button.dataset.worker = w.id;
              button.textContent = w.label;
              return button;
            },
          ),
        );
      }
      const selected = recipes.find((r) => r.job.enabled);
      const display =
        selected ?? recipes.find((r) => r.job.active) ?? recipes[0]!;
      get<HTMLDetailsElement>('.machine-catalogue').hidden = automatic;
      write(
        '[data-recipe-count]',
        ` / ${recipes.length} ${recipes.length === 1 ? 'SCHEMATIC' : 'SCHEMATICS'}`,
      );
      write('[data-current-title]', display.recipe.label);
      write(
        '[data-current-formula]',
        `${quantities(display.recipe.inputs)} → ${quantities(display.recipe.outputs)} / ${display.recipe.durationSeconds}s`,
      );
      const symbols = get('[data-current-symbols]');
      if (symbols.dataset.recipe !== display.recipe.id) {
        symbols.dataset.recipe = display.recipe.id;
        symbols.innerHTML = `${materialIcon(Object.keys(display.recipe.inputs)[0]!)}<span>→</span>${materialIcon(Object.keys(display.recipe.outputs)[0]!)}`;
      }
      const gates = installation.facility!.conditions;
      let status = 'STANDBY',
        reason = automatic
          ? 'Awaiting raw material'
          : 'Select a schematic to begin';
      if (!operation.requested) {
        status = 'POWER OFF';
        reason = 'Engage machine power';
      } else if (!gates.healthy) {
        status = 'MODULE FAILURE';
        reason = 'Service required';
      } else if (!gates['temperature-safe']) {
        status = 'THERMAL LOCK';
        reason = 'Cooling required';
      } else if (!gates.staffed) {
        status = 'NO OPERATOR';
        reason = 'Assign a crew member';
      } else if (!gates.powered) {
        status = 'NO POWER';
        reason =
          operation.state === 'restarting'
            ? 'Restart sequence in progress'
            : 'Waiting for funded power';
      } else if (selected?.job.state === 'output-blocked') {
        status = 'OUTPUT FULL';
        reason = 'Clear the output bin';
      } else if (selected?.job.state === 'producing') {
        status = 'PROCESSING';
        reason = `${quantities(selected.recipe.inputs)} → ${quantities(selected.recipe.outputs)}`;
      } else if (automatic || selected?.job.state === 'waiting-inputs') {
        status = 'INPUT EMPTY';
        reason = selected
          ? `Required: ${quantities(selected.job.missingInputs)}`
          : 'Load ore to resume automatic processing';
      } else if (!selected) {
        status = 'CYCLE HELD';
        reason = 'Select a schematic to resume retained work';
      }
      root.dataset.running = String(status === 'PROCESSING');
      root.dataset.alert = String(
        !['PROCESSING', 'STANDBY', 'POWER OFF', 'CYCLE HELD'].includes(status),
      );
      root.dataset.automatic = String(automatic);
      write('[data-status]', status);
      write('[data-reason]', reason);
      const completed = recipes.reduce((n, r) => n + r.job.batchesCompleted, 0);
      write(
        '[data-cycle-count]',
        `${String(completed).padStart(2, '0')} COMPLETE`,
      );
      write(
        '[data-cycle-number]',
        String(display.job.batchesCompleted + 1).padStart(2, '0'),
      );
      const percent = Math.floor(display.job.progress * 100);
      write('[data-percent]', `${String(percent).padStart(2, '0')}%`);
      get('[data-fill]').style.width = `${percent}%`;
      get('.machine-gauge').setAttribute('aria-valuenow', String(percent));
      get('.machine-gauge').setAttribute(
        'aria-label',
        `${display.recipe.label} progress`,
      );
      for (const button of get(
        '[data-recipes]',
      ).querySelectorAll<HTMLButtonElement>('button')) {
        const r = recipes.find(
          (candidate) => candidate.recipe.id === button.dataset.recipe,
        )!;
        button.setAttribute('aria-pressed', String(r.job.enabled));
        button.title = `${r.recipe.label}. Available inputs: ${quantities(r.available)}${r.job.active && !r.job.enabled ? '. Unfinished batch retained.' : ''}`;
      }
      for (const bin of get('[data-bins]').querySelectorAll<HTMLElement>(
        '[data-resource]',
      )) {
        const id = bin.dataset.resource!;
        const quantity = String(
          installation.inventory!.quantities[id] ?? 0,
        ).padStart(2, '0');
        if (bin.querySelector('strong')!.textContent !== quantity)
          bin.querySelector('strong')!.textContent = quantity;
      }
      for (const button of get(
        '[data-routes]',
      ).querySelectorAll<HTMLButtonElement>('button'))
        button.disabled =
          !reading.routes[Number(button.dataset.route)]!.enabled;
      const assigned = installation.facility!.workerSlots[0]?.id;
      const operator = assigned ? crew[assigned] : null;
      const preferred = crew[reading.preferredWorker.id];
      if (!preferred || (assigned && !operator))
        throw new Error('Missing crew presentation');
      const preferredAssignment = reading.assignments.find(
        (a) => a.workerId === reading.preferredWorker.id,
      );
      write(
        '[data-operator-name]',
        operator?.name.toUpperCase() ?? 'UNASSIGNED',
      );
      const portrait = get<HTMLImageElement>('.machine-operator img');
      portrait.hidden = !operator?.portrait;
      if (operator?.portrait) {
        const source = `assets/crew/${operator.portrait}-reference-v1.png`;
        if (portrait.getAttribute('src') !== source) portrait.src = source;
        portrait.alt = operator.name;
      }
      write(
        '[data-engineer-location]',
        assigned
          ? 'ON STATION'
          : preferredAssignment
            ? `${preferred.name.split(' ')[0]!.toUpperCase()} AT ${preferredAssignment.label.toUpperCase()}`
            : `${preferred.name.split(' ')[0]!.toUpperCase()} AVAILABLE`,
      );
      get('.machine-operator').classList.toggle(
        'is-assigned',
        Boolean(assigned),
      );
      const power = get<HTMLButtonElement>('[data-power]');
      power.setAttribute('aria-pressed', String(operation.requested));
      power.setAttribute(
        'aria-label',
        operation.requested ? 'Switch machine off' : 'Switch machine on',
      );
      write('[data-power]', operation.requested ? '● ON' : '○ OFF');
      get<HTMLButtonElement>('[data-hold]').hidden = automatic;
      get<HTMLButtonElement>('[data-hold]').disabled = !selected;
      for (const button of get(
        '[data-workers]',
      ).querySelectorAll<HTMLButtonElement>('button')) {
        const id = button.dataset.worker!;
        button.setAttribute('aria-pressed', String(id === (assigned ?? '')));
        if (id) {
          const person = crew[id];
          if (!person) throw new Error('Missing crew presentation');
          const assignment = reading.assignments.find(
            (a) => a.workerId === id && a.slotId !== installation.slotId,
          );
          const label = assignment
            ? `${person.name} · Reassign from ${assignment.label}`
            : person.name;
          if (button.textContent !== label) button.textContent = label;
        }
      }
      write(
        '[data-operation]',
        `${(operation.suppliedW / 1e6).toFixed(1)} / ${(operation.demandW / 1e6).toFixed(1)} MW · ${Math.round(operation.thermal.temperatureK)} K · CONDITION ${Math.round(operation.health.fraction * 100)}%`,
      );
      write('[data-receipt]', reading.receipt);
    },
  };
}
