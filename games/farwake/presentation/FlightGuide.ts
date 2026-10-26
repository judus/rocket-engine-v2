import { bindingLabel } from '../input/ControlSettings.js';
import type { ControlSettings } from '../input/ControlSettings.js';

export const flightGuideKey = 'rocket.farwake.hide-flight-guide';
export function readFlightGuideHidden(
  storage: Pick<Storage, 'getItem'>,
): boolean {
  const saved = storage.getItem(flightGuideKey);
  if (saved === null) return false;
  const value: unknown = JSON.parse(saved);
  if (typeof value !== 'boolean')
    throw new Error('Invalid flight guide preference');
  return value;
}
/** Menu-owned onboarding: the flight scene stays paused until Continue. */
export class FlightGuide {
  constructor(
    private readonly dialog: HTMLDialogElement,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly controls: () => ControlSettings,
    private readonly launch: () => void,
    settings: () => void,
    signal: AbortSignal,
  ) {
    this.node('#guide-continue').addEventListener(
      'click',
      () => {
        this.storage.setItem(
          flightGuideKey,
          JSON.stringify(this.node<HTMLInputElement>('#guide-hide').checked),
        );
        this.dialog.close();
        this.launch();
      },
      { signal },
    );
    this.node('#guide-settings').addEventListener(
      'click',
      () => {
        this.dialog.close();
        settings();
      },
      { signal },
    );
  }
  private node<T extends HTMLElement>(selector: string): T {
    const node = this.dialog.querySelector<T>(selector);
    if (!node) throw new Error(`Missing flight guide element ${selector}`);
    return node;
  }
  open(): void {
    if (readFlightGuideHidden(this.storage)) {
      this.launch();
      return;
    }
    const settings = this.controls();
    const key = (id: string) => bindingLabel(settings.bindings[id]!);
    const rows = [
      [
        'Thrust / strafe',
        `${key('forward')} / ${key('reverse')} · ${key('left')} / ${key('right')}`,
      ],
      ['Strafe down / up', `${key('down')} / ${key('up')}`],
      ['Roll left / right', `${key('rollLeft')} / ${key('rollRight')}`],
      ['Fire', key('fire')],
      ['Systems display', `${key('systems')} → 1 Ship · 2 Map · 3 Crew`],
      ['Target ahead', key('target-ahead')],
      [
        'Previous / next target',
        `${key('previous-target')} / ${key('next-target')}`,
      ],
      ['Release / resume mouse', 'C / Right mouse'],
      ['Back / menu', 'Esc'],
    ];
    const list = this.node('#guide-keys');
    list.replaceChildren();
    for (const [label, keys] of rows) {
      const term = document.createElement('dt'),
        detail = document.createElement('dd');
      term.textContent = label!;
      detail.textContent = keys!;
      list.append(term, detail);
    }
    this.node('#guide-steering').textContent =
      settings.steering === 'mouse'
        ? 'Move the mouse away from centre to turn; bring it back to stop turning. Release the mouse to click cockpit displays.'
        : `Steer with ${key('yawLeft')} / ${key('yawRight')} and ${key('pitchUp')} / ${key('pitchDown')}, or your configured controller.`;
    this.node<HTMLInputElement>('#guide-hide').checked = false;
    this.dialog.showModal();
    this.node('#guide-continue').focus();
  }
}
