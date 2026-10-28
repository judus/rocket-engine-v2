import { CockpitDashboard } from './CockpitDashboard.js';
import type { ShipGunfire } from '../combat/ShipGunfire.js';
import { instrumentPalette } from './InstrumentPalette.js';
import { DynamicTextureImage } from '../../../src/3d/index.js';
import { updateTextureFromCanvas } from '../../../src/webgl/index.js';
import { cockpitReadings } from './CockpitReadings.js';
import type { CockpitReading } from './CockpitReadings.js';
import type { Ship } from '../ship/Ship.js';

const cyan = instrumentPalette.primary,
  muted = instrumentPalette.muted,
  amber = '#edba76';
function display(width = 512, height = 400) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Cockpit display canvas unavailable');
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  return {
    canvas,
    ctx,
    image: new DynamicTextureImage(width, height, pixels),
  };
}
/** Presentation of committed ship state. No simulation, independent clock or copied ledger. */
export class CockpitInstruments {
  readonly navigation = display();
  readonly computer = display();
  readonly overhead = [
    // V86 authored faces are 0.1248 × 0.0494 m (48:19), with full-face UVs.
    display(480, 190),
    display(480, 190),
    display(480, 190),
  ] as const;
  #elapsed = 1;
  readonly dashboard: CockpitDashboard;
  #status: CockpitReading;
  constructor(
    private readonly ship: Ship,
    gunfire: ShipGunfire | null = null,
  ) {
    this.dashboard = new CockpitDashboard(
      ship,
      (id) => gunfire?.chargeFraction(id) ?? null,
    );
    this.#status = cockpitReadings(ship.telemetry, ship.computer.telemetry);
  }
  get status(): CockpitReading {
    return this.#status;
  }
  update(dt: number): void {
    this.#elapsed += dt;
    if (this.#elapsed < 1 / 15) return;
    this.#elapsed %= 1 / 15;
    this.#status = cockpitReadings(
      this.ship.telemetry,
      this.ship.computer.telemetry,
    );
    const t = this.ship.telemetry,
      computer = this.ship.computer.telemetry;
    const all = [this.navigation, this.computer, ...this.overhead];
    for (const { ctx, canvas } of all) {
      ctx.fillStyle = instrumentPalette.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = instrumentPalette.border;
      ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
      ctx.fillStyle = cyan;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
    }
    const ctx = this.navigation.ctx;
    ctx.font = 'bold 22px monospace';
    ctx.fillText('NAVIGATION / LOCAL', 18, 30);
    const cx = 256,
      cy = 195,
      radius = 130,
      range = 10000;
    ctx.strokeStyle = instrumentPalette.border;
    for (const r of [radius / 3, (radius * 2) / 3, radius]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();
    ctx.fillStyle = amber;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.lineTo(cx + 5, cy + 5);
    ctx.closePath();
    ctx.fill();
    for (const contact of t.navigation.contacts) {
      if (contact.distanceM > range) continue;
      ctx.fillStyle =
        contact.id === t.navigation.destination?.id ? amber : cyan;
      ctx.fillRect(
        cx + (contact.localOffsetM.x / range) * radius - 3,
        cy - (contact.localOffsetM.z / range) * radius - 3,
        6,
        6,
      );
    }
    ctx.font = '18px monospace';
    ctx.fillStyle = cyan;
    const target = t.navigation.destination;
    ctx.fillText(target?.label ?? 'NO DESTINATION', 18, 344, 470);
    ctx.fillStyle = muted;
    ctx.font = '16px monospace';
    ctx.fillText(
      target
        ? `${(target.distanceM / 1000).toFixed(2)} km  /  ${target.arrived ? 'ARRIVED' : `${target.relativeBearingDegrees.toFixed(0)}° relative`}`
        : '10 km scope',
      18,
      370,
      470,
    );
    this.drawComputer();
    this.overhead.forEach(({ ctx, canvas }, i) => {
      const reading = this.#status.overhead[i]!;
      const color = reading.warning ? amber : reading.muted ? muted : cyan;
      ctx.fillStyle = color;
      ctx.font = 'bold 30px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(reading.label, 18, 60);
      ctx.textAlign = 'right';
      ctx.fillText(
        `${(reading.fraction * 100).toFixed(0)}%`,
        canvas.width - 18,
        60,
      );
      ctx.fillStyle = instrumentPalette.gaugeTrack;
      ctx.fillRect(18, 118, canvas.width - 36, 32);
      ctx.fillStyle = color;
      ctx.fillRect(18, 118, (canvas.width - 36) * reading.fraction, 32);
    });
    if (computer.alerts.length) {
      ctx.fillStyle = amber;
      ctx.fillRect(18, 48, 8, 8);
    }
    for (const d of all) updateTextureFromCanvas(d.image, d.ctx);
  }
  private drawComputer(): void {
    const c = this.ship.computer.telemetry,
      ctx = this.computer.ctx;
    for (const b of this.dashboard.buttons) {
      ctx.fillStyle = b.selected
        ? instrumentPalette.switchOn
        : instrumentPalette.switchOff;
      ctx.fillRect(b.x, b.y, b.width, b.height);
      ctx.strokeStyle = b.selected ? cyan : instrumentPalette.border;
      ctx.strokeRect(b.x, b.y, b.width, b.height);
      ctx.textAlign = 'left';
      ctx.fillStyle = b.selected ? cyan : muted;
      ctx.font = 'bold 16px monospace';
      ctx.fillText(
        b.label,
        b.x + 10,
        b.y + (b.stat ? 17 : b.height / 2),
        b.width - (this.dashboard.domain === 'weapons' && b.detail ? 145 : 20),
      );
      if (b.detail) {
        ctx.font = '13px monospace';
        if (this.dashboard.domain === 'weapons') {
          ctx.textAlign = 'right';
          ctx.fillText(
            `${b.detail}  [${b.selected ? 'ON' : 'OFF'}]`,
            b.x + b.width - 8,
            b.y + b.height / 2,
            140,
          );
        } else ctx.fillText(b.detail, b.x + 10, b.y + 39, b.width - 20);
      }
      if (b.stat) {
        ctx.font = '13px monospace';
        ctx.fillText(b.stat, b.x + 10, b.y + 59, b.width - 20);
      }
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = muted;
    ctx.font = '14px monospace';
    if (this.dashboard.domain === 'systems') {
      ctx.fillText(
        `RESERVE ${(c.reserveFraction * 100).toFixed(0)}% · ${(c.consumptionW / 1e9).toFixed(2)} GW`,
        18,
        67,
      );
      ctx.fillText(
        c.alerts[0]?.message ?? 'SYSTEMS · CLICK A TILE TO SWITCH',
        18,
        350,
        476,
      );
      ctx.textAlign = 'center';
      ctx.fillText('SYSTEM BANK', 256, 379);
    } else
      ctx.fillText('GROUP = ACTIVE + EDITING · SESSION CONFIG', 18, 380, 476);
  }
  clickComputer(x: number, y: number): void {
    this.dashboard.click(x, y);
    this.#elapsed = 1;
  }
  nextDestination(): void {
    const n = this.ship.navigation.telemetry;
    const index = n.contacts.findIndex((c) => c.id === n.destination?.id);
    const next = n.contacts[(index + 1) % n.contacts.length];
    if (next) this.ship.navigation.selectDestination(next.id);
  }
}
