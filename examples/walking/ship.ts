import { Mesh3D } from '../../src/3d/index.js';
import { readSeatAnchors, seatCameraGeometry } from './SeatAnchors.js';
import { decodeTexturedGlb } from '../../src/webgl/index.js';
import type { Node3D } from '../../src/3d/index.js';
import { runWalkingDemo } from './WalkingDemo.js';
import { installWalkingShip } from './ShipAsset.js';
import { shipShadowCasters } from './ShipShadows.js';
import { shipPresentation } from './ShipPresentation.js';
import { resolveShipVersion } from './ShipVersions.js';
const antialias = document.querySelector<HTMLInputElement>('#ship-aa')!;
const contact = document.querySelector<HTMLInputElement>('#ship-contact')!;
const profile = document.querySelector<HTMLInputElement>('#ship-profile')!;
const glow = document.querySelector<HTMLInputElement>('#ship-glow')!;
const indirect = document.querySelector<HTMLInputElement>('#ship-indirect')!;
const shadows = document.querySelector<HTMLInputElement>('#ship-shadows')!;
const tone = document.querySelector<HTMLInputElement>('#ship-tone')!;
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
  let seatAnchors;
  if (
    version.id === 'v43' ||
    version.id === 'v45' ||
    version.id === 'v46' ||
    version.id === 'v47' ||
    version.id === 'v48' ||
    version.id === 'v49' ||
    version.id === 'v85' ||
    version.id === 'v86'
  ) {
    const response = await fetch(
      new URL(
        `../../../examples/walking/assets/ship-${version.id}/pilot-seat.json`,
        import.meta.url,
      ),
    );
    if (!response.ok) throw new Error(`Seat anchors HTTP ${response.status}`);
    seatAnchors = readSeatAnchors(await response.json(), version.sha256);
  }
  return {
    model: await decodeTexturedGlb(bytes, {
      maxImages:
        version.id === 'v85' || version.id === 'v86'
          ? 128
          : version.id === 'v45' ||
              version.id === 'v46' ||
              version.id === 'v47' ||
              version.id === 'v48' ||
              version.id === 'v49'
            ? 64
            : 32,
    }),
    version,
    seatAnchors,
  };
})();
runWalkingDemo(async () => {
  const { model, version, seatAnchors } = await asset;
  layout.value = version.id;
  document.querySelector<HTMLElement>('.walk-subtitle')!.textContent =
    `Bart’s two-deck ship · ${version.label} · walk the actual interior.`;
  const instance = model.instantiate();
  if (version.lighting === 'spot') shipShadowCasters(instance);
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
  shadows.parentElement!.hidden = tone.parentElement!.hidden =
    version.lighting === 'legacy';
  indirect.parentElement!.hidden =
    glow.parentElement!.hidden =
    antialias.parentElement!.hidden =
    contact.parentElement!.hidden =
    profile.parentElement!.hidden =
      !version.indirectFill;
  function classifyCaster(node: Node3D, inherited: unknown): void {
    const policy = node.extras.collision ?? inherited;
    node.castsShadow = policy === 'static';
    for (const child of node.children) classifyCaster(child, policy);
  }
  if (version.lighting !== 'spot') classifyCaster(instance.root, undefined);
  // V46 onward mood pass: retain authored assets and older comparison lighting.
  // Corridors at 30%; galley, engineering and cargo at 160%.
  // Direct lighting and shadow sources share this calibration.
  const brighterRooms = new Set(
    ['Galley', 'Engineering', 'Cargo'].flatMap((room) => [
      `${room}_light_source`,
      `${room}_light_2_source`,
    ]),
  );
  const lightingInstance =
    version.id === 'v46' ||
    version.id === 'v47' ||
    version.id === 'v48' ||
    version.id === 'v49' ||
    version.id === 'v85' ||
    version.id === 'v86'
      ? {
          ...instance,
          lights: instance.lights.map((light) => ({
            ...light,
            intensity:
              light.intensity *
              (/^(Lower|Upper)_corridor_light_.*_source$/.test(light.node.name)
                ? 0.3
                : brighterRooms.has(light.node.name)
                  ? 1.6
                  : 1),
          })),
        }
      : instance;
  if (
    version.id === 'v47' ||
    version.id === 'v48' ||
    version.id === 'v49' ||
    version.id === 'v85' ||
    version.id === 'v86'
  ) {
    // Restore ceiling IBL to its readable 0.25 response, retaining 0.08 elsewhere.
    // Clone material bindings only; geometry, textures and collision stay shared.
    const authored = new Set(instance.nodes);
    for (const node of instance.nodes) {
      if (
        node.extras.walkingRole !== 'ceiling-finish' &&
        node.extras.walkingRole !== 'roof'
      )
        continue;
      for (const part of [
        node,
        ...node.children.filter((child) => !authored.has(child)),
      ]) {
        if (!part.mesh) continue;
        part.mesh = new Mesh3D(
          part.mesh.geometry,
          part.mesh.materials.map((material) => ({
            ...material,
            environmentIntensityScale: 0.25 / 0.08,
          })),
        );
      }
    }
  }
  const presentation =
    version.lighting !== 'legacy'
      ? shipPresentation(
          lightingInstance,
          version.lighting,
          { shadows, tone, indirect, glow, antialias, contact, profile },
          version.indirectFill,
          version.id === 'v47' ||
            version.id === 'v48' ||
            version.id === 'v49' ||
            version.id === 'v85' ||
            version.id === 'v86'
            ? 0.08
            : 0.25,
        )
      : undefined;
  return {
    ...ship,
    ...(seatAnchors
      ? {
          seat: {
            anchors: seatAnchors,
            cameraGeometry: seatCameraGeometry(instance),
          },
          spawns: [
            ...ship.spawns,
            {
              id: 'pilot-seat',
              label: 'Pilot seat approach',
              ...seatAnchors.approach,
            },
          ],
        }
      : {}),
    ...(presentation ? { presentation } : {}),
    platforms: null,
    summary: `${version.label} · ${ship.staticNodes} solid / ${ship.visualNodes} visual nodes · ${model.vertices.toLocaleString()} asset vertices${presentation ? ` · ${presentation.lamps.length} authored lights` : ''}`,
  };
});
