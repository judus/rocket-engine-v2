import { matrixPoint } from '../../../src/3d/index.js';
import type { asteroidStation } from './AsteroidStation.js';
import { PortRenderBudget } from './PortRenderBudget.js';

/** Bind the station's two prototype ports to the shared single-view budget.
 * Call after authoritative world geometry/clearance has been installed. */
export function registerStationPortViews(
  budget: PortRenderBudget,
  station: ReturnType<typeof asteroidStation>,
  id: string,
  enabled: () => boolean = () => true,
  shadows: () => boolean = () => true,
) {
  const matrix = station.root.worldMatrix();
  station.lift.root.visible = false;
  station.bay.root.visible = false;
  budget.register({
    id,
    positionM: matrixPoint(matrix, station.lift.port),
    create: () => ({
      updateView(distanceM) {
        station.lift.setViewDistance(distanceM);
        station.lift.root.visible = enabled();
        station.rock.receivesShadow =
          station.lift.level === 'close' && shadows() && enabled();
      },
      dispose() {
        station.lift.root.visible = false;
        station.rock.receivesShadow = false;
      },
    }),
  });
  budget.register({
    id: `${id}/entrance`,
    positionM: matrixPoint(matrix, station.bay.port),
    create: () => ({
      updateView(distanceM) {
        station.bay.setViewDistance(distanceM);
        station.bay.root.visible = enabled();
      },
      dispose() {
        station.bay.root.visible = false;
      },
    }),
  });
}
