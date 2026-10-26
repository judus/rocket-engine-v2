import { validateControls, saveControls } from './ControlSettings.js';
import { validateHotas, saveHotas } from './HotasSettings.js';

/** One Apply operation; reject either invalid draft before writing preferences. */
export function saveFlightControls(
  storage: Pick<Storage, 'setItem'>,
  controls: unknown,
  hotas: unknown,
) {
  const validatedControls = validateControls(controls);
  const validatedHotas = validateHotas(hotas);
  return {
    controls: saveControls(storage, validatedControls),
    hotas: saveHotas(storage, validatedHotas),
  };
}

/** One-time persisted-schema upgrade; runtime readers accept only current bindings. */
export function migrateTargetingBindings(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  key: string,
  field: 'bindings' | 'buttons',
  additions: Readonly<Record<string, unknown>>,
  validate: (value: unknown) => unknown,
): void {
  const saved = storage.getItem(key);
  if (saved === null) return;
  const value: unknown = JSON.parse(saved);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const record = value as Record<string, unknown>;
  const bindings = record[field];
  if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings))
    return;
  // Only the complete old schema is upgraded. Partial/invalid schemas still fail validation.
  if (Object.keys(additions).some((name) => name in bindings)) return;
  const upgraded = validate({
    ...record,
    [field]: { ...bindings, ...additions },
  });
  storage.setItem(key, JSON.stringify(upgraded));
}
