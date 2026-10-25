import { Registry } from 'production-workshop';
import type { Configuration } from 'production-workshop';
import type { PoweredModuleProfile } from './PoweredModule.js';
import {
  numberIn,
  profileId,
  recordWithKeys,
  validateHealthProfile,
  validateThermalProfile,
} from './ShipProfiles.js';
export interface InternalWorker {
  readonly id: string;
  readonly label: string;
  readonly specialty: string | null;
}
export interface InternalDefinition extends PoweredModuleProfile {
  readonly staffing: Readonly<{
    specialty: string;
    specialistMultiplier: number;
  }> | null;
  readonly id: string;
  readonly label: string;
  readonly facilityDefinitionId: string | null;
  readonly inventoryCapacity: number | null;
  readonly inventoryAccepts: readonly string[] | null;
}
export interface InternalInstallation {
  readonly slotId: string;
  readonly definitionId: string;
  readonly installationId: string;
}
export interface InternalsProfile {
  readonly workers: readonly InternalWorker[];
  readonly id: string;
  readonly slots: readonly string[];
  readonly definitions: readonly InternalDefinition[];
  readonly loadout: readonly InternalInstallation[];
}
function array(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new TypeError(`${label} must be an array`);
  return Array.from(value as unknown[]);
}
function unique(values: readonly string[], label: string): void {
  if (new Set(values).size !== values.length)
    throw new Error(`Duplicate ${label}`);
}
export function validateInternalsProfile(
  value: unknown,
): Readonly<InternalsProfile> {
  const p = recordWithKeys(
    value,
    ['id', 'slots', 'definitions', 'loadout', 'workers'],
    'Internals profile',
  );
  const slots = array(p.slots, 'Internal slots').map((v) =>
    profileId(v, 'Internal slot'),
  );
  if (!slots.length) throw new Error('Internal slots required');
  unique(slots, 'internal slots');
  const definitions = array(p.definitions, 'Internal definitions').map((v) => {
    const d = recordWithKeys(
      v,
      [
        'id',
        'label',
        'facilityDefinitionId',
        'inventoryCapacity',
        'inventoryAccepts',
        'staffing',
        'health',
        'thermal',
        'initialTemperatureK',
        'baselineW',
        'operatingW',
        'outputEfficiency',
        'restartEnergyJ',
      ],
      'Internal definition',
    );
    if (typeof d.label !== 'string' || !d.label.trim() || d.label.length > 120)
      throw new TypeError('Invalid internal label');
    const inventoryCapacity =
      d.inventoryCapacity === null
        ? null
        : numberIn(
            'Internal inventory capacity',
            d.inventoryCapacity as number,
            1,
            1e6,
          );
    if (inventoryCapacity !== null && !Number.isSafeInteger(inventoryCapacity))
      throw new Error('Internal inventory capacity must be an integer');
    const inventoryAccepts =
      d.inventoryAccepts === null
        ? null
        : array(d.inventoryAccepts, 'Inventory accepts').map((v) =>
            profileId(v, 'Accepted resource'),
          );
    if (inventoryAccepts) unique(inventoryAccepts, 'accepted resources');
    if (inventoryCapacity === null && inventoryAccepts !== null)
      throw new Error('Inventory rules require an inventory');
    const facilityDefinitionId =
      d.facilityDefinitionId === null
        ? null
        : profileId(d.facilityDefinitionId, 'Internal facility');
    if (facilityDefinitionId && inventoryCapacity === null)
      throw new Error('Factory requires an inventory');
    let staffing: InternalDefinition['staffing'] = null;
    if (d.staffing !== null) {
      const staff = recordWithKeys(
        d.staffing,
        ['specialty', 'specialistMultiplier'],
        'Internal staffing',
      );
      staffing = Object.freeze({
        specialty: profileId(staff.specialty, 'Worker specialty'),
        specialistMultiplier: numberIn(
          'Specialist multiplier',
          staff.specialistMultiplier as number,
          1,
          100,
        ),
      });
    }
    if (Boolean(facilityDefinitionId) !== Boolean(staffing))
      throw new Error(
        'Each factory requires staffing; non-factories cannot assign workers',
      );
    return Object.freeze({
      staffing,
      id: profileId(d.id, 'Internal definition id'),
      label: d.label,
      facilityDefinitionId,
      inventoryCapacity,
      inventoryAccepts:
        inventoryAccepts === null ? null : Object.freeze(inventoryAccepts),
      health: validateHealthProfile(d.health),
      thermal: validateThermalProfile(d.thermal),
      initialTemperatureK: numberIn(
        'Internal temperature',
        d.initialTemperatureK as number,
        0,
        1e6,
      ),
      baselineW: numberIn(
        'Internal baselineW',
        d.baselineW as number,
        Number.MIN_VALUE,
      ),
      operatingW: numberIn(
        'Internal operatingW',
        d.operatingW as number,
        Number.MIN_VALUE,
      ),
      outputEfficiency: numberIn(
        'Internal outputEfficiency',
        d.outputEfficiency as number,
        0,
        1,
      ),
      restartEnergyJ: numberIn(
        'Internal restartEnergyJ',
        d.restartEnergyJ as number,
        0,
      ),
    });
  });
  unique(
    definitions.map((d) => d.id),
    'internal definitions',
  );
  const loadout = array(p.loadout, 'Internal loadout').map((v) => {
    const i = recordWithKeys(
      v,
      ['slotId', 'definitionId', 'installationId'],
      'Internal installation',
    );
    return Object.freeze({
      slotId: profileId(i.slotId, 'Internal slot'),
      definitionId: profileId(i.definitionId, 'Internal definition'),
      installationId: profileId(i.installationId, 'Internal installation'),
    });
  });
  unique(
    loadout.map((i) => i.slotId),
    'internal occupied slots',
  );
  unique(
    loadout.map((i) => i.installationId),
    'internal installations',
  );
  for (const i of loadout)
    if (
      !slots.includes(i.slotId) ||
      !definitions.some((d) => d.id === i.definitionId)
    )
      throw new Error('Unknown internal slot or definition');
  const workers = array(p.workers, 'Internal workers').map((value) => {
    const w = recordWithKeys(
      value,
      ['id', 'label', 'specialty'],
      'Internal worker',
    );
    if (typeof w.label !== 'string' || !w.label.trim() || w.label.length > 120)
      throw new Error('Invalid worker label');
    return Object.freeze({
      id: profileId(w.id, 'Worker id'),
      label: w.label,
      specialty:
        w.specialty === null
          ? null
          : profileId(w.specialty, 'Worker specialty'),
    });
  });
  unique(
    workers.map((w) => w.id),
    'worker identities',
  );
  return Object.freeze({
    workers: Object.freeze(workers),
    id: profileId(p.id, 'Internals profile id'),
    slots: Object.freeze(slots),
    definitions: Object.freeze(definitions),
    loadout: Object.freeze(loadout),
  });
}
export function validateProductionConfiguration(
  value: unknown,
): Readonly<Configuration> {
  const p = recordWithKeys(
    value,
    ['resources', 'recipes', 'facilities', 'tickMilliseconds', 'seed'],
    'Onboard production',
  );
  const registry = new Registry(p as unknown as Configuration);
  const seed = numberIn(
    'Production seed',
    p.seed as number,
    0,
    Number.MAX_SAFE_INTEGER,
  );
  if (!Number.isSafeInteger(seed))
    throw new Error('Production seed must be an integer');
  return Object.freeze({
    resources: registry.resources,
    recipes: registry.recipes,
    facilities: registry.facilities,
    tickMilliseconds: registry.tickMicroseconds / 1000,
    seed,
  });
}
