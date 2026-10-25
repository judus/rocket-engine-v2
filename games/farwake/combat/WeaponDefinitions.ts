/** Gameplay tuning, independent of propulsion and of cosmetic projectile size.
 * Every round spends funded mount output; no spool-up or free first shot. */
export type WeaponKind = 'rapid' | 'plasma' | 'pulse' | 'heavy';
export interface WeaponDefinition {
  readonly kind: WeaponKind;
  readonly volleyEnergyJ: number;
  readonly speedMps: number;
  readonly lifeSeconds: number;
  readonly convergenceM: number;
}
const flight = { speedMps: 2400, lifeSeconds: 2.5, convergenceM: 2000 };
export const weaponDefinitions: Readonly<Record<string, WeaponDefinition>> =
  Object.freeze({
    'rapid-gun': Object.freeze({
      ...flight,
      kind: 'rapid',
      volleyEnergyJ: 6250000 / 3,
    }),
    'plasma-cannon': Object.freeze({
      ...flight,
      kind: 'plasma',
      volleyEnergyJ: 12500000,
    }),
    'pulse-laser': Object.freeze({
      ...flight,
      kind: 'pulse',
      volleyEnergyJ: 6250000,
    }),
    'heavy-cannon': Object.freeze({
      ...flight,
      kind: 'heavy',
      volleyEnergyJ: 100000000,
    }),
  });
export const pulseLaser = weaponDefinitions['pulse-laser']!;
