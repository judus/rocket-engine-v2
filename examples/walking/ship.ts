import { decodeTexturedGlb } from '../../src/webgl/index.js';
import type { Node3D } from '../../src/3d/index.js';
import { runWalkingDemo } from './WalkingDemo.js';
import { installWalkingShip } from './ShipAsset.js';
import { shipLighting } from './ShipLighting.js';
import { resolveShipVersion } from './ShipVersions.js';
const layout = document.querySelector<HTMLSelectElement>('#ship-version')!;
layout.addEventListener('change', () => {
  const target = new URL(window.location.href);
  target.searchParams.set('model', layout.value);
  window.location.assign(target);
});
const markers = document.querySelector<HTMLInputElement>('#ship-markers')!;
let reviewNodes: readonly Node3D[] = [];
markers.addEventListener('change', () => {
  for (const node of reviewNodes) node.visible = markers.checked;
});
const asset = (async () => {
  const version = resolveShipVersion(
    new URL(window.location.href).searchParams.get('model'),
  );
  const response = await fetch(
    new URL(
      `../../../examples/walking/assets/ship-${version.id}/ship-walking.glb`,
      import.meta.url,
    ),
  );
  if (!response.ok) throw new Error(`Ship asset HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
  if (hash !== version.sha256)
    throw new Error(
      `Ship asset does not match the ${version.id} delivery hash`,
    );
  return { model: await decodeTexturedGlb(bytes), version };
})();
runWalkingDemo(async () => {
  const { model, version } = await asset;
  layout.value = version.id;
  document.querySelector<HTMLElement>('.walk-subtitle')!.textContent =
    `Bart’s two-deck ship · ${version.label} · walk the actual interior.`;
  const instance = model.instantiate();
  const ship = installWalkingShip(instance);
  reviewNodes = instance.nodes.filter(
    (node) =>
      node.extras.walkingRole === 'review' ||
      node.extras.lookdevOverlay === true,
  );
  for (const node of reviewNodes) node.visible = markers.checked;
  const route = document.querySelector<HTMLOListElement>('#ship-route')!;
  route.replaceChildren(
    ...ship.route.map((point) => {
      const item = document.createElement('li');
      item.textContent = point.label;
      return item;
    }),
  );
  const presentation =
    version.id === 'v35' ? shipLighting(instance) : undefined;
  return {
    ...ship,
    ...(presentation ? { presentation } : {}),
    platforms: null,
    summary: `${version.label} · ${ship.staticNodes} solid / ${ship.visualNodes} visual nodes · ${model.vertices.toLocaleString()} asset vertices${presentation ? ` · ${presentation.lamps.length} authored lights` : ''}`,
  };
});
