export const hotasAxes = [
  'yaw',
  'pitch',
  'roll',
  'forward',
  'right',
  'up',
] as const;
/** Direction buttons share intent with calibrated axes; device choice stays in input. */
export const hotasDirectionButtons = {
  forward: 'thrust-forward',
  reverse: 'thrust-reverse',
  right: 'strafe-right',
  left: 'strafe-left',
  up: 'strafe-up',
  down: 'strafe-down',
  yawRight: 'yaw-right',
  yawLeft: 'yaw-left',
  pitchUp: 'pitch-up',
  pitchDown: 'pitch-down',
  rollRight: 'roll-right',
  rollLeft: 'roll-left',
} as const;
export const hotasAxisLabels = {
  yaw: 'Yaw · left / right',
  pitch: 'Pitch · up / down',
  roll: 'Roll · left / right',
  forward: 'Throttle · forward',
  right: 'Strafe · left / right',
  up: 'Strafe · down / up',
} as const;
export const hotasButtons = [
  ...Object.values(hotasDirectionButtons),
  'fire',
  'dampers',
  'systems',
  'target-ahead',
  'next-target',
  'previous-target',
  'release',
  'group1',
  'group2',
  'group3',
  'group4',
  'group5',
  'group6',
] as const;
export type HotasAxis = (typeof hotasAxes)[number];
export interface DeviceBinding {
  id: string;
  pad: number;
  index: number;
}
export interface AxisBinding extends DeviceBinding {
  centre: number;
  invert: boolean;
  throttle: boolean;
  min: number;
  max: number;
}
export interface HotasSettings {
  version: 1;
  enabled: boolean;
  deadzone: number;
  axes: Record<HotasAxis, AxisBinding | null>;
  buttons: Record<(typeof hotasButtons)[number], DeviceBinding | null>;
}
export const hotasKey = 'rocket.farwake.hotas.v1';
export function defaultHotas(): HotasSettings {
  return {
    version: 1,
    enabled: false,
    deadzone: 0.06,
    axes: Object.fromEntries(
      hotasAxes.map((a) => [a, null]),
    ) as HotasSettings['axes'],
    buttons: Object.fromEntries(
      hotasButtons.map((a) => [a, null]),
    ) as HotasSettings['buttons'],
  };
}
function object(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).sort().join() !== [...keys].sort().join()
  )
    throw new Error('Invalid HOTAS settings structure');
  return value as Record<string, unknown>;
}
function device(value: Record<string, unknown>): void {
  if (
    typeof value.id !== 'string' ||
    !value.id ||
    value.id.length > 1024 ||
    !Number.isSafeInteger(value.pad) ||
    Number(value.pad) < 0 ||
    Number(value.pad) > 255 ||
    !Number.isSafeInteger(value.index) ||
    Number(value.index) < 0 ||
    Number(value.index) > 255
  )
    throw new Error('Invalid HOTAS device binding');
}
export function validateHotas(value: unknown): HotasSettings {
  const v = object(value, [
    'version',
    'enabled',
    'deadzone',
    'axes',
    'buttons',
  ]);
  if (
    v.version !== 1 ||
    typeof v.enabled !== 'boolean' ||
    typeof v.deadzone !== 'number' ||
    !Number.isFinite(v.deadzone) ||
    v.deadzone < 0 ||
    v.deadzone > 0.4
  )
    throw new Error('Invalid HOTAS settings');
  const axes = object(v.axes, hotasAxes),
    buttons = object(v.buttons, hotasButtons);
  for (const name of hotasAxes) {
    const item = axes[name];
    if (item === null) continue;
    const b = object(item, [
      'id',
      'pad',
      'index',
      'centre',
      'invert',
      'throttle',
      'min',
      'max',
    ]);
    device(b);
    if (
      typeof b.invert !== 'boolean' ||
      b.throttle !== (name === 'forward') ||
      !['centre', 'min', 'max'].every(
        (key) =>
          typeof b[key] === 'number' &&
          Number.isFinite(b[key]) &&
          Math.abs(b[key] as number) <= 1,
      ) ||
      Math.abs(b.centre as number) >= 0.95 ||
      (b.max as number) - (b.min as number) < 0.1
    )
      throw new Error('Invalid HOTAS axis calibration');
  }
  for (const name of hotasButtons) {
    const item = buttons[name];
    if (item === null) continue;
    device(object(item, ['id', 'pad', 'index']));
  }
  return structuredClone(value) as HotasSettings;
}
export function readHotas(storage: Pick<Storage, 'getItem'>): HotasSettings {
  const value = storage.getItem(hotasKey);
  return value === null
    ? defaultHotas()
    : validateHotas(JSON.parse(value) as unknown);
}
export function saveHotas(
  storage: Pick<Storage, 'setItem'>,
  settings: unknown,
): HotasSettings {
  const valid = validateHotas(settings);
  storage.setItem(hotasKey, JSON.stringify(valid));
  return valid;
}
