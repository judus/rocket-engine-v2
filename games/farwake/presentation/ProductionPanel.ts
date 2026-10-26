import type {
  OnboardProduction,
  ProductionRoom,
} from '../application/OnboardProduction.js';

/** DOM controls issue game commands; rendering reads committed Workshop/ship state. */
export function createProductionPanel(
  root: HTMLElement,
  production: OnboardProduction,
  signal: AbortSignal,
) {
  root.innerHTML = `<h2>Onboard production</h2>
    <p data-policy></p>
    <div class="production-controls">
      <label>Recipe <select data-recipe aria-label="Production recipe"></select></label>
      <label>Operator <select data-worker aria-label="Production operator"></select></label>
      <button type="button" data-power></button>
    </div>
    <p data-operation></p>
    <div data-recipes></div>
    <p data-stock></p>
    <button type="button" data-transfer>Send 1 alloy to Fabricator</button>
    <p data-receipt role="status" aria-live="polite"></p>`;
  const get = <T extends HTMLElement>(selector: string): T => {
    const node = root.querySelector<T>(selector);
    if (!node) throw new Error(`Missing production control ${selector}`);
    return node;
  };
  const recipe = get<HTMLSelectElement>('[data-recipe]'),
    worker = get<HTMLSelectElement>('[data-worker]'),
    power = get<HTMLButtonElement>('[data-power]'),
    transfer = get<HTMLButtonElement>('[data-transfer]');
  let room: ProductionRoom | null = null;
  let structure = '';
  const current = () => {
    if (!room) throw new Error('Production panel is not active');
    return room;
  };
  const pending = () => {
    get('[data-receipt]').textContent = 'Command queued…';
  };
  recipe.addEventListener(
    'change',
    () => {
      production.selectRecipe(current(), recipe.value || null);
      pending();
    },
    { signal },
  );
  worker.addEventListener(
    'change',
    () => {
      production.assignWorker(current(), worker.value || null);
      pending();
    },
    { signal },
  );
  power.addEventListener(
    'click',
    () => {
      const r = current();
      production.setEnabled(
        r,
        !production.read(r).installation.operation.requested,
      );
      pending();
    },
    { signal },
  );
  transfer.addEventListener(
    'click',
    () => {
      production.transfer('refinery', 'fabricator', 'alloy', 1);
      pending();
    },
    { signal },
  );
  const write = (node: HTMLElement, text: string) => {
    if (node.textContent !== text) node.textContent = text;
  };
  return {
    show(id: string | null) {
      room = id === 'fabricator' || id === 'refinery' ? id : null;
      root.hidden = room === null;
      if (!room) return;
      this.update();
    },
    update() {
      if (!room) return;
      const reading = production.read(room),
        { installation, recipes, automatic } = reading;
      const name = (id: string) => {
        const resource = reading.resources.find((r) => r.id === id);
        if (!resource) throw new Error(`Unknown production resource ${id}`);
        return resource.label;
      };
      const quantities = (values: Readonly<Record<string, number>>) =>
        Object.entries(values)
          .map(([id, n]) => `${n} ${name(id)}`)
          .join(', ') || 'none';
      const key = `${installation.installationId}:${recipes.map((r) => r.recipe.id).join(',')}`;
      if (structure !== key) {
        structure = key;
        recipe.replaceChildren(
          new Option(
            automatic ? 'Waiting for raw materials' : 'Pause all recipes',
            '',
          ),
          ...recipes.map(({ recipe: r }) => new Option(r.label, r.id)),
        );
        worker.replaceChildren(
          new Option('Unassigned', ''),
          ...reading.workers.map((w) => new Option(w.label, w.id)),
        );
        get('[data-recipes]').replaceChildren(
          ...recipes.map(({ recipe: r }) => {
            const article = document.createElement('article');
            article.dataset.recipeId = r.id;
            const heading = document.createElement('h3');
            heading.textContent = r.label;
            const formula = document.createElement('p');
            formula.textContent = `${quantities(r.inputs)} → ${quantities(r.outputs)} · ${r.durationSeconds}s at base rate`;
            const progress = document.createElement('progress');
            progress.max = 1;
            progress.setAttribute('aria-label', `${r.label} progress`);
            const state = document.createElement('p');
            state.dataset.state = '';
            article.append(heading, formula, progress, state);
            return article;
          }),
        );
      }
      recipe.disabled = automatic;
      recipe.value = recipes.find((r) => r.job.enabled)?.recipe.id ?? '';
      worker.value = installation.facility!.workerSlots[0]?.id ?? '';
      power.textContent = installation.operation.requested
        ? 'Switch off'
        : 'Switch on';
      write(
        get('[data-policy]'),
        automatic
          ? 'Automatic: finish retained work first, then the first recipe with enough available inputs. Waiting for input requires no manual recipe selection.'
          : 'Select a recipe, then switch on. Switching retains unfinished batches; reselect a recipe to resume it.',
      );
      const operation = installation.operation;
      write(
        get('[data-operation]'),
        `${operation.state} · ${(operation.suppliedW / 1e6).toFixed(1)} / ${(operation.demandW / 1e6).toFixed(1)} MW · ${Math.round(operation.thermal.temperatureK)} K · ${Math.round(operation.health.fraction * 100)}% condition`,
      );
      const gates = Object.entries(installation.facility!.conditions)
        .filter(([, ok]) => !ok)
        .map(
          ([id]) =>
            ({
              powered: 'power unavailable',
              'temperature-safe': 'thermal shutdown',
              healthy: 'module failed',
              staffed: 'operator required',
            })[id] ?? id,
        );
      for (const { recipe: r, job, available } of recipes) {
        const article = Array.from(get('[data-recipes]').children).find(
          (node) => (node as HTMLElement).dataset.recipeId === r.id,
        )!;
        const progress = article.querySelector('progress')!;
        progress.value = job.progress;
        const reasons = !job.enabled
          ? [
              job.active
                ? 'Paused; batch retained'
                : automatic
                  ? 'Waiting for eligible raw materials'
                  : 'Not selected',
            ]
          : !operation.requested
            ? ['Switched off']
            : gates.length
              ? gates
              : job.state === 'waiting-inputs'
                ? [`Missing: ${quantities(job.missingInputs)}`]
                : job.state === 'output-blocked'
                  ? ['Output storage full']
                  : [job.state === 'producing' ? 'Producing' : job.state];
        write(
          article.querySelector('[data-state]')!,
          `${reasons.join(' · ')} · ${Math.floor(job.progress * 100)}% · ${job.batchesCompleted} completed · available inputs: ${quantities(available)}`,
        );
      }
      write(
        get('[data-stock]'),
        `Here: ${quantities(Object.fromEntries(Object.entries(installation.inventory!.quantities).filter(([, n]) => n > 0)))}. ${reading.other.label}: ${quantities(Object.fromEntries(Object.entries(reading.other.inventory!.quantities).filter(([, n]) => n > 0)))}.`,
      );
      const refinery = room === 'refinery' ? installation : reading.other;
      const fabricator = room === 'fabricator' ? installation : reading.other;
      transfer.disabled =
        (refinery.inventory!.quantities.alloy ?? 0) < 1 ||
        (fabricator.inventory!.capacity?.free ?? 0) < 1;
      write(
        get('[data-receipt]'),
        reading.receipt ? `Last onboard command: ${reading.receipt}` : '',
      );
    },
  };
}
