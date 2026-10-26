import type {
  OnboardProduction,
  InventoryRoom,
  StockRoom,
} from '../application/OnboardProduction.js';
import { isInventoryRoom } from '../application/OnboardProduction.js';
import { materialIcon } from './MaterialSymbols.js';

/** Storage presentation: resource piles and real transfers, with no production controls. */
export function createInventoryPanel(
  root: HTMLElement,
  stores: OnboardProduction,
  signal: AbortSignal,
) {
  root.innerHTML = `<header class="machine-header"><div><span class="machine-serial" data-serial></span><h2 data-title></h2></div><span class="machine-badge" data-badge></span></header>
    <div class="inventory-capacity"><strong data-capacity></strong><span data-access></span></div>
    <div class="machine-gauge" data-capacity-meter role="progressbar" aria-label="Fridge capacity" aria-valuemin="0"><div data-capacity-fill></div></div>
    <p class="inventory-note" data-note></p>
    <div class="inventory-grid" data-grid role="group" aria-label="Stock piles"></div>
    <section class="inventory-move" data-move hidden aria-label="Transfer stock"><h3 data-selected></h3><p data-available></p><span class="machine-serial">SEND TO</span><div data-destinations class="inventory-destinations"></div><div class="inventory-move-actions"><button type="button" data-quantity="one">SEND 1</button><button type="button" data-quantity="all">SEND ALL</button></div></section>
    <p class="machine-receipt" data-receipt role="status" aria-live="polite"></p>`;
  const get = <T extends HTMLElement>(selector: string): T => {
    const node = root.querySelector<T>(selector);
    if (!node) throw new Error(`Missing inventory control ${selector}`);
    return node;
  };
  const write = (selector: string, text: string) => {
    const node = get(selector);
    if (node.textContent !== text) node.textContent = text;
  };
  let room: InventoryRoom | null = null;
  let selected: string | null = null,
    destination: StockRoom | null = null;
  let structure = '',
    destinationsKey = '';
  const count = new Intl.NumberFormat('en', {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  const panel = {
    show(id: string | null) {
      const next = isInventoryRoom(id) ? id : null;
      if (next !== room) {
        selected = null;
        destination = null;
        destinationsKey = '';
        root.scrollTop = 0;
      }
      room = next;
      root.hidden = room === null;
      if (room) this.update();
    },
    update() {
      if (!room) return;
      const stock = stores.readStock(room);
      const materials = stock.resources.filter(
        (r) =>
          r.kind === 'material' &&
          (!stock.inventory.rules?.accepts ||
            stock.inventory.rules.accepts.includes(r.id)),
      );
      const key = `${stock.inventory.id}:${materials.map((r) => r.id).join(',')}`;
      if (key !== structure) {
        structure = key;
        write(
          '[data-title]',
          room === 'fridge' ? 'COLD STORAGE' : 'CARGO POCKET',
        );
        write(
          '[data-serial]',
          room === 'fridge' ? 'BUCKET / CS—04' : 'BUCKET / POCKET ACCESS',
        );
        write('[data-badge]', room === 'fridge' ? 'REFRIGERATED' : 'UNLIMITED');
        get('[data-grid]').replaceChildren(
          ...materials.map((r) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'inventory-pile';
            button.dataset.resource = r.id;
            button.innerHTML = `<span class="pile-art">${materialIcon(r.id)}</span><strong>00</strong><span class="pile-label"></span><small></small>`;
            button.querySelector('.pile-label')!.textContent = r.label;
            return button;
          }),
        );
      }
      const total = Object.values(stock.inventory.quantities).reduce(
        (sum, n) => sum + n,
        0,
      );
      write(
        '[data-capacity]',
        stock.capacity
          ? `${stock.capacity.used} / ${stock.capacity.limit} UNITS`
          : `${count.format(total)} UNITS · NO CAPACITY LIMIT`,
      );
      write(
        '[data-access]',
        stock.accessible
          ? room === 'fridge'
            ? 'FOOD ONLY'
            : 'LINK CONNECTED'
          : `LINK ${stock.linkState.toUpperCase()}`,
      );
      write(
        '[data-note]',
        room === 'fridge'
          ? 'Ingredients and prepared meals share the available space.'
          : stock.accessible
            ? 'Select a stock pile to route materials aboard.'
            : 'Pocket access unavailable. Stored goods stay in the pocket.',
      );
      root.dataset.locked = String(!stock.accessible);
      get('[data-capacity-meter]').hidden = stock.capacity === null;
      if (stock.capacity) {
        get('[data-capacity-meter]').setAttribute(
          'aria-valuemax',
          String(stock.capacity.limit),
        );
        get('[data-capacity-meter]').setAttribute(
          'aria-valuenow',
          String(stock.capacity.used),
        );
        get('[data-capacity-fill]').style.width =
          `${(stock.capacity.used / stock.capacity.limit) * 100}%`;
      }
      for (const button of get(
        '[data-grid]',
      ).querySelectorAll<HTMLButtonElement>('[data-resource]')) {
        const id = button.dataset.resource!,
          quantity = stock.inventory.quantities[id] ?? 0;
        const resource = materials.find((r) => r.id === id)!;
        button.disabled = !stock.accessible;
        button.dataset.empty = String(quantity === 0);
        button.setAttribute('aria-pressed', String(selected === id));
        button.setAttribute(
          'aria-label',
          `${resource.label}: ${quantity} units`,
        );
        button.title = `${quantity} total · ${stock.available[id] ?? 0} available`;
        const number = count.format(quantity).padStart(2, '0');
        if (button.querySelector('strong')!.textContent !== number)
          button.querySelector('strong')!.textContent = number;
        const reserved = quantity - (stock.available[id] ?? 0),
          note = reserved > 0 ? `${reserved} RESERVED` : 'STOCK PILE';
        if (button.querySelector('small')!.textContent !== note)
          button.querySelector('small')!.textContent = note;
      }
      get('[data-move]').hidden = !selected || !stock.accessible;
      if (selected && stock.accessible) {
        const resource = stock.resources.find((r) => r.id === selected)!;
        write('[data-selected]', resource.label.toUpperCase());
        write(
          '[data-available]',
          `${stock.available[selected] ?? 0} available / ${stock.inventory.quantities[selected] ?? 0} stored`,
        );
        const destinations = stores.destinations(room, selected);
        const nextKey = `${selected}:${destinations.map((d) => d.room).join(',')}`;
        if (destinationsKey !== nextKey) {
          destinationsKey = nextKey;
          get('[data-destinations]').replaceChildren(
            ...destinations.map((d) => {
              const button = document.createElement('button');
              button.type = 'button';
              button.dataset.destination = d.room;
              button.textContent = d.label;
              return button;
            }),
          );
        }
        if (destination && !destinations.some((d) => d.room === destination))
          destination = null;
        for (const button of get(
          '[data-destinations]',
        ).querySelectorAll<HTMLButtonElement>('button')) {
          const d = destinations.find(
            (candidate) => candidate.room === button.dataset.destination,
          )!;
          button.disabled = !d.canReceive;
          button.setAttribute('aria-pressed', String(destination === d.room));
        }
        const canMove =
          (stock.available[selected] ?? 0) > 0 &&
          destinations.some((d) => d.room === destination && d.canReceive);
        for (const button of get(
          '.inventory-move-actions',
        ).querySelectorAll<HTMLButtonElement>('button'))
          button.disabled = !canMove;
      }
      write('[data-receipt]', stock.receipt);
    },
  };
  root.addEventListener(
    'click',
    (event) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>('button')
          : null;
      if (!room || !button || button.disabled) return;
      if (button.dataset.resource) {
        selected = button.dataset.resource;
        destination = null;
        panel.update();
        get('[data-move]').scrollIntoView({ block: 'nearest' });
      } else if (button.dataset.destination) {
        destination = button.dataset.destination as StockRoom;
        panel.update();
      } else if (button.dataset.quantity && selected && destination) {
        const source = stores.readStock(room),
          target = stores.readStock(destination);
        const maximum = Math.min(
          source.available[selected] ?? 0,
          target.capacity?.free ?? Number.MAX_SAFE_INTEGER,
        );
        const quantity = button.dataset.quantity === 'all' ? maximum : 1;
        if (maximum < 1) {
          write(
            '[data-receipt]',
            'Transfer unavailable: no free stock or storage space',
          );
          return;
        }
        stores.transfer(room, destination, selected, quantity);
        write('[data-receipt]', 'TRANSFER REQUESTED');
      }
    },
    { signal },
  );
  return panel;
}
