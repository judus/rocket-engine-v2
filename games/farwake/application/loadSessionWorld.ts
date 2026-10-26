import { PortRenderBudget } from '../visuals/PortRenderBudget.js';
import { registerStationPortViews } from '../visuals/StationPortViews.js';
import { cockpitShadowFit } from '../visuals/CockpitShadowFit.js';
import { loadPortKit } from '../visuals/PortKit.js';
import { WebGLAssets } from '../../../src/webgl/index.js';
import { loadAsteroidFamily } from '../visuals/AsteroidFamily.js';
import { originalAsteroidField } from '../visuals/OriginalAsteroidField.js';
import {
  asteroidStation,
  applyStationRockDetail,
} from '../visuals/AsteroidStation.js';
import { stationLocation } from '../stations/StationDocking.js';
import { createFlightWorld } from './createFlightWorld.js';
import type { FarwakeSession } from './FarwakeSession.js';

/** Session-owned CPU assets/geometry. No canvas, HUD, GPU context or cockpit is
 * needed to install the collision world. The application releases this lease. */
export async function loadSessionWorld(
  session: FarwakeSession,
  signal: AbortSignal,
) {
  const assets = new WebGLAssets({ maxTexturePixels: 67108864 });
  const loading = new AbortController();
  const active = AbortSignal.any([signal, loading.signal]);
  const base = new URL('../../../../', import.meta.url);
  try {
    const [family, entrance, kit] = await Promise.all([
      loadAsteroidFamily(active),
      assets.acquireModel(
        new URL(
          'games/farwake/assets/asteroid-station-v1/docking-entrance.glb',
          base,
        ),
        { signal: active },
      ),
      loadPortKit(assets, active),
    ]);
    active.throwIfAborted();
    const material = family.materials.find((m) => m.name === 'Rock035');
    if (!material) throw new Error('Missing station rock material Rock035');
    const station = asteroidStation(entrance.value.instantiate().root, kit);
    applyStationRockDetail(
      station.rock,
      material.baseColorTexture!,
      material.normalTexture!,
    );
    station.reference.visible = false;
    station.root.transform = {
      ...station.root.transform,
      position: {
        x: stationLocation.positionM.x - station.lift.port.x,
        y: stationLocation.positionM.y - station.lift.port.y,
        z: stationLocation.positionM.z - station.lift.port.z,
      },
    };
    // The giant rock stays out of the depth pass. Port visuals retain their
    // own caster policy (paint, haze and distance proxies do not cast shadows).
    station.bay.root.traverse((node) => {
      node.castsShadow = node.receivesShadow = false;
    });
    station.rock.castsShadow = false;
    station.rock.receivesShadow = true;
    const portShadowFit = cockpitShadowFit(station.lift.root);
    const world = createFlightWorld(
      originalAsteroidField(2126, 72, family.variants, true),
      2126,
      station.root,
      [stationLocation],
      (contacts) => session.ship.navigation.setContacts(contacts),
    );
    const portViews = new PortRenderBudget();
    registerStationPortViews(portViews, station, stationLocation.id);
    const lease = {
      station,
      portViews,
      portShadowFit,
      dispose() {
        loading.abort();
        portViews.dispose();
        kit.dispose();
        entrance.dispose();
        assets.dispose();
      },
    };
    session.installWorld(world, () => lease.dispose());
    return lease;
  } catch (error) {
    loading.abort();
    assets.dispose();
    throw error;
  }
}
