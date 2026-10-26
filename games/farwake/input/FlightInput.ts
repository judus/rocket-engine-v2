import type { ActionContext } from '../../../src/index.js';
import type { ShipControl } from '../ship/ShipControl.js';
import type { ShipMounts } from '../ship/ShipMounts.js';
import type { ControlSettings } from './ControlSettings.js';
import { MouseSteering, mouseSteeringResponse } from './MouseSteering.js';

/** Device adaptation only. Produces the same intent for the existing ship pipeline. */
export class FlightInput {
  readonly #mouse = new MouseSteering();
  #x = 0;
  #y = 0;
  constructor(
    private readonly control: ShipControl,
    private readonly weapons: Pick<ShipMounts, 'requestFiring'>,
    private readonly cue: (yaw: number, pitch: number, active: boolean) => void,
  ) {}
  moveX(value: number): void {
    this.#x += value;
  }
  moveY(value: number): void {
    this.#y += value;
  }
  reset(): void {
    this.#x = this.#y = 0;
    this.#mouse.reset();
    this.cue(0, 0, false);
  }
  step(
    actions: Pick<ActionContext, 'enabled' | 'value'>,
    preferences: Readonly<ControlSettings>,
    mouseReleased: boolean,
    captured: boolean,
    width: number,
    height: number,
  ): void {
    const value = (name: string) => (actions.enabled ? actions.value(name) : 0);
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const active =
      actions.enabled &&
      preferences.steering === 'mouse' &&
      !mouseReleased &&
      captured;
    if (active) {
      this.#mouse.move(
        this.#x,
        this.#y,
        Math.min(width, height) * mouseSteeringResponse.viewportRadiusFraction,
        preferences.sensitivity,
        preferences.invertPitch,
      );
      this.#x = this.#y = 0;
    } else this.reset();
    const steering = this.#mouse.intent,
      deflection = this.#mouse.deflection;
    this.cue(deflection.yaw, deflection.pitch, active);
    this.control.thrust({
      x: value('right') || value('hotas-right'),
      y: value('up') || value('hotas-up'),
      z: value('forward') || value('hotas-forward'),
    });
    this.control.turn(clamp(value('yaw') + value('hotas-yaw') + steering.yaw));
    this.control.pitch(
      clamp(value('pitch') + value('hotas-pitch') + steering.pitch),
    );
    this.control.roll(clamp(value('roll') + value('hotas-roll')));
    this.weapons.requestFiring(value('fire') > 0);
  }
}
