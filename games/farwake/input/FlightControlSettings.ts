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
