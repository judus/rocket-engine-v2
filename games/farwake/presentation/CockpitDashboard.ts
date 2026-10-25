import type { Ship } from '../ship/Ship.js';

export interface DashboardButton {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly detail?: string;
  readonly stat?: string;
  readonly selected: boolean;
  readonly activate: (() => void) | null;
}
/** Physical dashboard layout and commands. All system/group state stays on the ship. */
export class CockpitDashboard {
  domain: 'systems' | 'weapons' = 'systems';
  #page = 0;
  constructor(
    private readonly ship: Ship,
    private readonly charge: (id: string) => number | null,
  ) {}
  get buttons(): readonly DashboardButton[] {
    const result: DashboardButton[] = [];
    const add = (
      id: string,
      x: number,
      y: number,
      width: number,
      height: number,
      label: string,
      selected: boolean,
      activate: (() => void) | null,
      detail?: string,
      stat?: string,
    ) =>
      result.push({
        id,
        x,
        y,
        width,
        height,
        label,
        selected,
        activate,
        ...(detail === undefined ? {} : { detail }),
        ...(stat === undefined ? {} : { stat }),
      });
    for (const [index, domain] of (['systems', 'weapons'] as const).entries())
      add(
        domain,
        18 + index * 242,
        12,
        234,
        34,
        domain.toUpperCase(),
        this.domain === domain,
        () => {
          this.domain = domain;
        },
      );
    if (this.domain === 'systems') {
      const modules = this.ship.computer.telemetry.modules;
      const pages = Math.max(1, Math.ceil(modules.length / 6));
      this.#page %= pages;
      modules.slice(this.#page * 6, this.#page * 6 + 6).forEach((m, index) => {
        const temperature =
          m.temperatureK === null
            ? '—'
            : `${(m.temperatureK - 273.15).toFixed(0)}°C`;
        add(
          m.id,
          18 + (index % 2) * 242,
          88 + Math.floor(index / 2) * 83,
          234,
          75,
          m.label.split(' · ')[0]!.toUpperCase(),
          m.requested === true,
          m.requested === null
            ? null
            : () => this.ship.computer.setEnabled(m.id, !m.requested),
          `${m.state.toUpperCase()} · ${(m.healthFraction * 100).toFixed(0)}%`,
          `${temperature} · ${(m.suppliedW / 1e6).toFixed(0)} MW`,
        );
      });
      add('previous', 18, 365, 70, 26, '‹', false, () => {
        this.#page = (this.#page + pages - 1) % pages;
      });
      add('next', 424, 365, 70, 26, '›', false, () => {
        this.#page = (this.#page + 1) % pages;
      });
    } else {
      const mounts = this.ship.mounts.telemetry;
      const width =
        (476 - (mounts.groups.length - 1) * 6) / mounts.groups.length;
      mounts.groups.forEach((g, index) =>
        add(
          g.id,
          18 + index * (width + 6),
          58,
          width,
          30,
          `${index + 1}`,
          g.id === mounts.selectedGroupId,
          () => this.ship.mounts.selectGroup(g.id),
        ),
      );
      const group = mounts.groups.find((g) => g.id === mounts.selectedGroupId)!;
      mounts.installations
        .filter(
          (i) =>
            this.ship.mounts.profile.equipment.find(
              (e) => e.id === i.equipmentId,
            )!.kind === 'weapon',
        )
        .forEach((i, index) => {
          const equipment = this.ship.mounts.profile.equipment.find(
            (e) => e.id === i.equipmentId,
          )!;
          const member = group.mountIds.includes(i.slotId);
          const charge = this.charge(i.installationId);
          add(
            i.slotId,
            18,
            99 + index * 37,
            476,
            33,
            `${i.slotId.replace('mount-', '')}  ${equipment.label.toUpperCase()}`,
            member,
            () => {
              const current = this.ship.mounts.telemetry.groups.find(
                (g) => g.id === group.id,
              )!;
              this.ship.mounts.assign(
                group.id,
                i.slotId,
                !current.mountIds.includes(i.slotId),
              );
            },
            charge === null
              ? i.operation.state.toUpperCase()
              : `${i.operation.state === 'idle' || i.operation.state === 'operating' ? (charge >= 1 ? 'READY' : `CHG ${(charge * 100).toFixed(0)}%`) : i.operation.state.toUpperCase()}`,
          );
        });
    }
    return result;
  }
  click(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y))
      throw new RangeError('Invalid dashboard coordinates');
    const button = this.buttons.find(
      (b) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height,
    );
    button?.activate?.();
  }
}
