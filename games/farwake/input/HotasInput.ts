import type { ActionContext, ActionSource, Frame } from '../../../src/index.js';
import {
  defaultHotas,
  hotasAxes,
  hotasButtons,
  hotasDirectionButtons,
} from './HotasSettings.js';
import type {
  HotasSettings,
  AxisBinding,
  DeviceBinding,
} from './HotasSettings.js';
export interface ControllerState {
  readonly id: string;
  readonly index: number;
  readonly connected: boolean;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean }[];
}
export function boundController(
  pads: readonly (ControllerState | null)[],
  binding: DeviceBinding,
): ControllerState | null {
  const matches = pads.filter(
    (pad): pad is ControllerState =>
      !!pad && pad.connected && pad.id === binding.id,
  );
  return (
    matches.find((pad) => pad.index === binding.pad) ??
    (matches.length === 1 ? matches[0]! : null)
  );
}
export function hotasAxis(
  raw: number,
  binding: AxisBinding,
  deadzone: number,
): number {
  if (!Number.isFinite(raw) || raw < -1 || raw > 1) return 0;
  if (binding.throttle) {
    const t = Math.max(
      0,
      Math.min(1, (raw - binding.min) / (binding.max - binding.min)),
    );
    return binding.invert ? 1 - t : t;
  }
  const delta = raw - binding.centre,
    range = delta >= 0 ? 1 - binding.centre : 1 + binding.centre;
  const value = Math.max(-1, Math.min(1, delta / range)),
    magnitude = Math.abs(value);
  return magnitude <= deadzone
    ? 0
    : ((Math.sign(value) * (magnitude - deadzone)) / (1 - deadzone)) *
        (binding.invert ? -1 : 1);
}
/** Polls before Input's frame dispatch. Owns only one independent ActionSource;
 * disconnect/focus loss never releases keyboard or another device's source. */
export class HotasInput {
  settings: HotasSettings = defaultHotas();
  pads: readonly (ControllerState | null)[] = [];
  error = '';
  throttleWaiting = false;
  read: () => readonly (ControllerState | null)[] = () => {
    if (!navigator.getGamepads)
      throw new Error('Gamepad API is unavailable in this browser');
    return navigator.getGamepads();
  };
  active: () => boolean = () => false;
  sample: (pads: readonly (ControllerState | null)[], time: number) => void =
    () => {};
  #source: ActionSource | null = null;
  #armed = new Set<string>();
  #axisDevice = new Map<string, string>();
  #buttonDevice = new Map<string, string>();
  #held = new Set<string>();
  #live = false;
  bind(actions: ActionContext): void {
    this.#source?.dispose();
    for (const name of hotasAxes) actions.register(`hotas-${name}`, 'axis');
    for (const name of Object.values(hotasDirectionButtons))
      actions.register(name, 'hold');
    this.#source = actions.source();
    this.#live = false;
    this.#armed.clear();
    this.#held.clear();
  }
  beforeUpdate(frame: Frame): undefined {
    try {
      this.pads = this.read();
      this.error = '';
    } catch (error) {
      this.pads = [];
      this.error = error instanceof Error ? error.message : String(error);
    }
    this.sample(this.pads, frame.time);
    const enabled = this.settings.enabled && this.active() && !this.error;
    this.throttleWaiting = false;
    if (!enabled) {
      this.#source?.clear();
      this.#live = false;
      this.#armed.clear();
      for (const name of hotasButtons) {
        const b = this.settings.buttons[name],
          p = b && boundController(this.pads, b);
        if (b && p?.buttons[b.index]?.pressed) this.#held.add(name);
        else this.#held.delete(name);
      }
      return undefined;
    }
    if (!this.#source) return undefined;
    for (const name of hotasAxes) {
      const b = this.settings.axes[name],
        pad = b && boundController(this.pads, b);
      const raw = b && pad ? pad.axes[b.index] : undefined;
      const valid =
        raw !== undefined && Number.isFinite(raw) && Math.abs(raw) <= 1;
      let value = b && valid ? hotasAxis(raw, b, this.settings.deadzone) : 0;
      if (b?.throttle) {
        const key = pad && valid ? `${pad.id}:${pad.index}` : 'offline';
        if (this.#axisDevice.get(name) !== key || !this.#live)
          this.#armed.delete(name);
        this.#axisDevice.set(name, key);
        if (pad && valid && value <= 0.02) this.#armed.add(name);
        if (!this.#armed.has(name)) {
          if (pad) this.throttleWaiting = true;
          value = 0;
        }
      }
      this.#source.set(`hotas-${name}`, value);
    }
    for (const name of hotasButtons) {
      const b = this.settings.buttons[name],
        pad = b && boundController(this.pads, b),
        pressed = !!(b && pad?.buttons[b.index]?.pressed);
      const key = pad ? `${pad.id}:${pad.index}` : 'offline';
      if (!pressed) this.#held.delete(name);
      if ((!this.#live || this.#buttonDevice.get(name) !== key) && pressed)
        this.#held.add(name);
      this.#buttonDevice.set(name, key);
      this.#source.set(name, pressed && !this.#held.has(name) ? 1 : 0);
    }
    this.#live = true;
    return undefined;
  }
  stop(): undefined {
    this.#source?.clear();
    this.#live = false;
    this.#armed.clear();
    return undefined;
  }
  dispose(): undefined {
    this.#source?.dispose();
    this.#source = null;
    return undefined;
  }
}
