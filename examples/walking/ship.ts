import { decodeTexturedGlb } from '../../src/webgl/index.js';
import type { Node3D } from '../../src/3d/index.js';
import { runWalkingDemo } from './WalkingDemo.js';
import { installWalkingShip, shipAssetHash } from './ShipAsset.js';
const markers = document.querySelector<HTMLInputElement>('#ship-markers')!;
let reviewNodes: readonly Node3D[] = [];
markers.addEventListener('change', () => {
  for (const node of reviewNodes) node.visible = markers.checked;
});
const asset = (async () => {
  const response = await fetch(
    new URL(
      '../../../examples/walking/assets/ship-v32/ship-walking.glb',
      import.meta.url,
    ),
  );
  if (!response.ok) throw new Error(`Ship asset HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
  if (hash !== shipAssetHash)
    throw new Error('Ship asset does not match the v32 delivery hash');
  return decodeTexturedGlb(bytes);
})();
runWalkingDemo(async () => {
  const model = await asset;
  const instance = model.instantiate();
  const ship = installWalkingShip(instance);
  reviewNodes = instance.nodes.filter(
    (node) => node.extras.walkingRole === 'review',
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
  return {
    ...ship,
    platforms: null,
    summary: `V32 · ${ship.staticNodes} solid / ${ship.visualNodes} visual nodes · ${model.vertices.toLocaleString()} asset vertices`,
  };
});
