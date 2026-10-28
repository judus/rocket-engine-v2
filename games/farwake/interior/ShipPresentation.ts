import type { GlbInstance } from '../../../src/3d/index.js';
import { shipLighting } from './ShipLighting.js';
import { shipIndirectLight } from './ShipIndirect.js';
import { shipGlow } from './ShipGlow.js';

interface Switch {
  readonly checked: boolean;
}
export interface ShipLightingControls {
  readonly shadows: Switch;
  readonly tone: Switch;
  readonly indirect: Switch;
  readonly glow: Switch;
  readonly antialias: Switch;
  readonly contact: Switch;
  readonly profile: Switch;
}
/** Retain live accessors on the final presentation object. Spreading an accessor
 * object would evaluate its settings once and freeze comparison controls. */
export function shipPresentation(
  instance: GlbInstance,
  kind: 'point' | 'spot',
  controls: ShipLightingControls,
  effects: boolean,
  indirectIntensity = 0.25,
) {
  const bounce = effects
    ? Object.freeze({ ...shipIndirectLight(), intensity: indirectIntensity })
    : undefined;
  const unlit = bounce ? Object.freeze({ ...bounce, intensity: 0 }) : undefined;
  return {
    ...shipLighting(instance, kind),
    get pointShadowsEnabled() {
      return controls.shadows.checked;
    },
    get toneMapping() {
      return controls.tone.checked ? ('aces' as const) : ('none' as const);
    },
    ...(effects ? { bloom: shipGlow } : {}),
    get bloomEnabled() {
      return controls.glow.checked;
    },
    get antialiasEnabled() {
      return effects && controls.antialias.checked;
    },
    get contactShadingEnabled() {
      return effects && controls.contact.checked;
    },
    get profileEnabled() {
      return effects && controls.profile.checked;
    },
    get environment() {
      return controls.indirect.checked ? bounce : unlit;
    },
    exposure: 1,
  };
}
