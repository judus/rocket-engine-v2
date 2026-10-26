import {
  defaultHotas,
  hotasAxes,
  hotasButtons,
  hotasAxisLabels,
  validateHotas,
} from '../input/HotasSettings.js';
import type {
  HotasSettings,
  HotasAxis,
  DeviceBinding,
  AxisBinding,
} from '../input/HotasSettings.js';
import { boundController, hotasAxis } from '../input/HotasInput.js';
import type { HotasInput, ControllerState } from '../input/HotasInput.js';
type Row = {
  name: string;
  axis: boolean;
  select: HTMLSelectElement;
  invert: HTMLInputElement | null;
  learn: HTMLButtonElement;
  output: HTMLOutputElement;
  options: Map<string, DeviceBinding>;
};
export class HotasPanel {
  beforeLearn: () => void = () => {};
  #draft: HotasSettings;
  #rows: Row[] = [];
  #signature = '';
  #time = 0;
  #idle: number | null = null;
  #learning: {
    row: Row;
    start: number;
    pads: readonly (ControllerState | null)[];
  } | null = null;
  constructor(
    private root: HTMLElement,
    private input: HotasInput,
    signal: AbortSignal,
    private status: HTMLElement,
    private warning = '',
  ) {
    this.#draft = structuredClone(input.settings);
    for (const [axis, names] of [
      [true, hotasAxes],
      [false, hotasButtons],
    ] as const)
      for (const name of names) {
        const row = document.createElement('div');
        row.className = axis ? 'axis-row' : 'controller-input';
        const label = document.createElement('label');
        label.textContent = axis ? hotasAxisLabels[name as HotasAxis] : name;
        const select = document.createElement('select');
        select.setAttribute('aria-label', `HOTAS ${name} binding`);
        label.append(select);
        const learn = document.createElement('button');
        learn.type = 'button';
        learn.textContent = 'Learn';
        learn.setAttribute('aria-label', `Learn HOTAS ${name}`);
        const invert = axis ? document.createElement('input') : null;
        const output = document.createElement('output');
        output.setAttribute('aria-label', `HOTAS ${name} value`);
        const record: Row = {
          name,
          axis,
          select,
          invert,
          learn,
          output,
          options: new Map(),
        };
        this.#rows.push(record);
        row.append(...(axis ? [label, learn] : [select, learn]));
        if (invert) {
          invert.type = 'checkbox';
          invert.setAttribute('aria-label', `Invert HOTAS ${name}`);
          const invLabel = document.createElement('label');
          invLabel.textContent = 'Invert';
          invLabel.prepend(invert);
          row.append(invLabel);
          invert.addEventListener(
            'change',
            () => {
              const b = this.binding(record) as AxisBinding | null;
              if (b) b.invert = invert.checked;
            },
            { signal },
          );
        }
        row.append(output);
        this.node(
          axis ? '#hotas-bindings' : `[data-hotas-button="${name}"]`,
        ).append(row);
        select.addEventListener(
          'change',
          () => {
            this.cancel();
            const value = record.options.get(select.value);
            this.assign(record, value ?? null);
            this.notice(
              'Controller binding updated in this draft. Apply to save.',
            );
          },
          { signal },
        );
        learn.addEventListener(
          'click',
          () => {
            if (this.#learning?.row === record) {
              this.cancel();
              this.notice('Learning cancelled.');
              return;
            }
            this.beforeLearn();
            this.cancel();
            this.#learning = {
              row: record,
              start: this.#time,
              pads: this.input.pads.map((p) =>
                p
                  ? {
                      id: p.id,
                      index: p.index,
                      connected: p.connected,
                      axes: [...p.axes],
                      buttons: p.buttons.map((b) => ({ pressed: b.pressed })),
                    }
                  : null,
              ),
            };
            learn.textContent = 'Cancel';
            this.notice(
              axis
                ? 'Move only this axis. Waiting up to 10 seconds…'
                : 'Press a controller button. Waiting up to 10 seconds…',
            );
          },
          { signal },
        );
      }
    this.node<HTMLDetailsElement>('#axis-setup').addEventListener(
      'toggle',
      () => {
        if (
          !this.node<HTMLDetailsElement>('#axis-setup').open &&
          this.#learning?.row.axis
        )
          this.cancel();
      },
      { signal },
    );
    this.node<HTMLInputElement>('#hotas-enabled').addEventListener(
      'change',
      () => {
        this.#draft.enabled =
          this.node<HTMLInputElement>('#hotas-enabled').checked;
      },
      { signal },
    );
    this.node<HTMLInputElement>('#hotas-deadzone').addEventListener(
      'change',
      () => {
        this.#draft.deadzone =
          this.node<HTMLInputElement>('#hotas-deadzone').valueAsNumber;
      },
      { signal },
    );
    this.node('#hotas-centre').addEventListener(
      'click',
      () => this.calibrateCentres(),
      { signal },
    );
    this.node('#hotas-idle').addEventListener(
      'click',
      () => {
        const raw = this.throttleRaw();
        if (raw === null) return;
        this.#idle = raw;
        this.notice('Idle captured. Move throttle to full and capture full.');
      },
      { signal },
    );
    this.node('#hotas-full').addEventListener(
      'click',
      () => {
        const raw = this.throttleRaw(),
          b = this.#draft.axes.forward;
        if (raw === null || !b) return;
        if (this.#idle === null || Math.abs(raw - this.#idle) < 0.1) {
          this.notice(
            'Capture idle first, then move through the throttle range.',
          );
          return;
        }
        b.min = Math.min(raw, this.#idle);
        b.max = Math.max(raw, this.#idle);
        b.invert = this.#idle > raw;
        this.#idle = null;
        this.render();
        this.notice('Throttle endpoints captured. Apply controls to save.');
      },
      { signal },
    );
    this.node('#hotas-reset').addEventListener(
      'click',
      () => {
        this.cancel();
        this.#draft = defaultHotas();
        this.render();
        this.notice(
          'HOTAS draft reset. Apply to save; keyboard bindings are unchanged.',
        );
      },
      { signal },
    );
    root.addEventListener(
      'keydown',
      (event) => {
        if (event.code === 'Escape' && this.#learning) {
          event.preventDefault();
          event.stopPropagation();
          this.cancel();
          this.notice('Learning cancelled.');
        }
      },
      { signal },
    );
    input.sample = (pads, time) => this.sample(pads, time);
  }
  private node<T extends HTMLElement>(selector: string): T {
    const n = this.root.querySelector<T>(selector);
    if (!n) throw Error(`Missing ${selector}`);
    return n;
  }
  private notice(text: string) {
    this.status.textContent = text;
  }
  private binding(row: Row): DeviceBinding | AxisBinding | null {
    return row.axis
      ? this.#draft.axes[row.name as HotasAxis]
      : this.#draft.buttons[row.name as (typeof hotasButtons)[number]];
  }
  private assign(row: Row, value: DeviceBinding | null) {
    if (row.axis)
      this.#draft.axes[row.name as HotasAxis] = value
        ? {
            ...value,
            centre: 0,
            invert: row.invert!.checked,
            throttle: row.name === 'forward',
            min: -1,
            max: 1,
          }
        : null;
    else this.#draft.buttons[row.name as (typeof hotasButtons)[number]] = value;
    this.#idle = null;
    this.#signature = '';
    this.render();
  }
  cancel(): void {
    if (this.#learning) this.#learning.row.learn.textContent = 'Learn';
    this.#learning = null;
  }
  readDraft(): HotasSettings {
    this.cancel();
    this.#draft.enabled = this.node<HTMLInputElement>('#hotas-enabled').checked;
    this.#draft.deadzone =
      this.node<HTMLInputElement>('#hotas-deadzone').valueAsNumber;
    return validateHotas(this.#draft);
  }
  accept(settings: HotasSettings): void {
    this.input.settings = settings;
    this.input.stop();
    this.#draft = structuredClone(settings);
    this.warning = '';
    this.notice('HOTAS saved. Return throttle to idle before flight.');
  }
  open(): void {
    this.cancel();
    this.#draft = structuredClone(this.input.settings);
    this.#idle = null;
    this.#signature = '';
    this.render();
    this.notice(
      this.warning ||
        'Press a controller button to connect. Learn bindings, calibrate axes, then Apply.',
    );
  }
  private render() {
    this.node<HTMLInputElement>('#hotas-enabled').checked = this.#draft.enabled;
    this.node<HTMLInputElement>('#hotas-deadzone').value = String(
      this.#draft.deadzone,
    );
    for (const row of this.#rows)
      if (row.invert)
        row.invert.checked =
          (this.binding(row) as AxisBinding | null)?.invert ?? false;
    this.refresh(this.input.pads);
  }
  private refresh(pads: readonly (ControllerState | null)[]) {
    for (const row of this.#rows) {
      row.options.clear();
      row.select.replaceChildren(new Option('Unbound', ''));
      for (const pad of pads) {
        if (!pad?.connected) continue;
        const count = row.axis ? pad.axes.length : pad.buttons.length;
        for (let index = 0; index < count; index++) {
          const b = { id: pad.id, pad: pad.index, index },
            key = `${pad.index}:${index}`;
          row.options.set(key, b);
          row.select.add(
            new Option(
              `D${pad.index} · ${row.axis ? 'Axis' : 'Button'} ${index}`,
              key,
            ),
          );
        }
      }
      const b = this.binding(row),
        pad = b && boundController(pads, b);
      row.select.title = b ? b.id : 'Select or learn a controller input';
      if (b) {
        const key = pad
          ? `${pad.index}:${b.index}`
          : `disconnected:${b.id}:${b.index}`;
        if (!pad)
          row.select.add(
            new Option(
              `Disconnected · D${b.pad} · ${row.axis ? 'Axis' : 'Button'} ${b.index}`,
              key,
            ),
          );
        row.select.value = key;
      }
    }
  }
  private throttleRaw(): number | null {
    const b = this.#draft.axes.forward,
      p = b && boundController(this.input.pads, b),
      raw = b && p ? p.axes[b.index] : undefined;
    if (raw === undefined || !Number.isFinite(raw) || Math.abs(raw) > 1) {
      this.notice('Bind a connected throttle axis first.');
      return null;
    }
    return raw;
  }
  private calibrateCentres() {
    const updates: { b: AxisBinding; raw: number }[] = [];
    for (const b of Object.values(this.#draft.axes)) {
      if (!b || b.throttle) continue;
      const p = boundController(this.input.pads, b),
        raw = p?.axes[b.index];
      if (raw === undefined || !Number.isFinite(raw) || Math.abs(raw) >= 0.95) {
        this.notice(
          'Centre all bound stick axes and reconnect their devices first.',
        );
        return;
      }
      updates.push({ b, raw });
    }
    for (const u of updates) u.b.centre = u.raw;
    this.notice('Stick centres captured. Apply controls to save.');
  }
  sample(pads: readonly (ControllerState | null)[], time: number): void {
    this.#time = time;
    if (this.root.closest('[hidden]')) {
      this.cancel();
      return;
    }
    const signature = JSON.stringify(
      pads.map((p) =>
        p?.connected ? [p.index, p.id, p.axes.length, p.buttons.length] : null,
      ),
    );
    if (signature !== this.#signature) {
      this.#signature = signature;
      this.refresh(pads);
    }
    const raw =
      pads
        .filter((p): p is ControllerState => !!p && p.connected)
        .map(
          (p) =>
            `Device ${p.index}: ${p.id}\nAxes: ${p.axes.map((v, i) => `${i}=${v.toFixed(3)}`).join(' ')}\nPressed buttons: ${p.buttons.flatMap((b, i) => (b.pressed ? [i] : [])).join(', ') || 'none'}`,
        )
        .join('\n\n') ||
      'No controllers exposed yet. Focus this page and press a device button.';
    const devices = this.node('#hotas-devices');
    if (devices.textContent !== raw) devices.textContent = raw;
    this.node('#hotas-runtime').textContent =
      this.input.error ||
      (this.input.throttleWaiting
        ? 'Return throttle to idle to arm thrust.'
        : 'Keyboard translation overrides throttle while held; rotations combine and clamp.');
    for (const row of this.#rows) {
      const b = this.binding(row),
        p = b && boundController(pads, b);
      row.output.value =
        b && p
          ? row.axis
            ? hotasAxis(
                p.axes[b.index]!,
                b as AxisBinding,
                this.node<HTMLInputElement>('#hotas-deadzone').valueAsNumber,
              ).toFixed(2)
            : p.buttons[b.index]?.pressed
              ? '1'
              : '0'
          : '—';
    }
    const learning = this.#learning;
    if (!learning) return;
    if (time - learning.start > 10) {
      this.cancel();
      this.notice('Learning timed out. Try again.');
      return;
    }
    for (const pad of pads) {
      if (!pad?.connected) continue;
      const before = learning.pads.find(
        (p) => p?.id === pad.id && p.index === pad.index,
      );
      if (!before) continue;
      let index = -1;
      if (learning.row.axis) {
        let largest = 0.35;
        pad.axes.forEach((v, i) => {
          const delta = Math.abs(v - before.axes[i]!);
          if (Number.isFinite(v) && Math.abs(v) <= 1 && delta > largest) {
            largest = delta;
            index = i;
          }
        });
      } else
        index = pad.buttons.findIndex(
          (b, i) => b.pressed && !before.buttons[i]?.pressed,
        );
      if (index < 0) continue;
      this.assign(learning.row, { id: pad.id, pad: pad.index, index });
      const b = this.binding(learning.row) as AxisBinding | null;
      if (
        learning.row.axis &&
        b &&
        !b.throttle &&
        Math.abs(before.axes[index]!) < 0.95
      )
        b.centre = before.axes[index]!;
      this.cancel();
      this.notice(
        'Control learned. Check inversion, calibrate and Apply controls.',
      );
      return;
    }
  }
}
