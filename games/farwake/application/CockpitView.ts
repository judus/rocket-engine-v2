import type { FarwakeSession } from './FarwakeSession.js';
import type { loadSessionWorld } from './loadSessionWorld.js';
import { CrewCallVideo } from '../presentation/CrewCallVideo.js';
import {
  WebGLSurface,
  WebGLAssets,
  WebGLMeshRenderer3D,
  WebGLBloomPipeline,
} from '../../../src/webgl/index.js';
import { Assets } from '../../../src/index.js';
import type { ImageLease } from '../../../src/Assets.js';
import type { WindshieldActions } from '../presentation/WindshieldApp.js';
import { WindshieldApp } from '../presentation/WindshieldApp.js';
import { loadCrewProfiles } from '../crew/CrewProfiles.js';
import type { Rocket } from '../../../src/index.js';
import type {
  Stage2D,
  SceneNavigator,
} from '../../../src/experimental/index.js';
import { createCockpitScene } from '../presentation/CockpitScene.js';
import {
  surfaceVariants,
  surfaceVariantSwitcher,
} from '../presentation/SurfaceVariants.js';
import { videoSurfaceScale } from '../settings/VideoSettings.js';
import type {
  VideoSettings,
  SurfaceDetail,
} from '../settings/VideoSettings.js';

/** Game presentation: reads the ship, owns GPU/asset lifetime, never advances physics. */
export async function createCockpitView(
  runtime: Rocket,
  navigator: SceneNavigator,
  scene: Stage2D,
  session: FarwakeSession,
  worldAssets: Awaited<ReturnType<typeof loadSessionWorld>>,
  host: HTMLElement,
  signal: AbortSignal,
  video: () => VideoSettings,
  onError: (error: unknown) => void,
  docking: {
    read: () => { status: string; allowed: boolean };
    request: () => void;
  },
  windshieldActions: WindshieldActions,
) {
  signal.throwIfAborted();
  const { ship, gunfire, world } = session;
  const { station } = worldAssets;
  const loading = new AbortController();
  const assetSignal = AbortSignal.any([signal, loading.signal]);
  const surface = new WebGLSurface({
    target: host,
    scene,
    label: 'Spaceship cockpit. I opens systems; Escape opens the menu.',
    onError,
  });
  const assets = new WebGLAssets({
    maxImages: 64,
    maxTexturePixels: 67108864,
    maxTextureDimension: surface.gl.getParameter(
      surface.gl.MAX_TEXTURE_SIZE,
    ) as number,
  });
  const base = new URL('../../../../', import.meta.url);
  const imageLeases: ImageLease[] = [];
  const callVideo = new CrewCallVideo(
    new URL('games/farwake/assets/comms/', base),
    onError,
  );
  try {
    const images = runtime.use(Assets);
    const crewProfiles = await loadCrewProfiles(
      new URL('games/farwake/characters/', base),
      (url) => fetch(url, { cache: 'no-cache', signal: assetSignal }),
    );
    const portraitResults = await Promise.allSettled(
      crewProfiles.map(async (profile) => {
        const lease = await images.acquireImage(
          new URL(
            `games/farwake/assets/crew/${profile.id}-reference-v1.png`,
            base,
          ),
          { signal: assetSignal },
        );
        imageLeases.push(lease);
        return { profile, image: lease.image };
      }),
    );
    const portraits = portraitResults.map((result) => {
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });
    const [model, sky] = await Promise.all([
      assets.acquireModel(
        new URL('games/farwake/assets/ship-v97/cockpit.glb', base).href,
        { signal: assetSignal },
      ),
      assets.acquireTexture(
        new URL(
          'examples/3d/assets/galactic-plane-1/galactic-plane-1.png',
          base,
        ).href,
        { signal: assetSignal },
      ),
    ]);
    assetSignal.throwIfAborted();
    const app = new WindshieldApp(
      portraits,
      callVideo,
      windshieldActions,
      docking,
    );
    const cockpit = createCockpitScene(
      ship,
      model.value.instantiate().root,
      world,
      app,
      gunfire,
      session.mining,
      session.tractor,
      (projection) => session.setAimProjection(projection),
      (node, base) => station.lift.lightsForNode(node, base),
      worldAssets.portShadowFit,
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        app.setVisible(
          document.visibilityState !== 'hidden' &&
            navigator.scene === scene &&
            cockpit.windshield.mode === 'display',
        );
      },
      { signal: assetSignal },
    );
    const diagnostics = document.createElement('div');
    if (new URLSearchParams(location.search).has('profile')) {
      diagnostics.style.cssText =
        'position:absolute;bottom:32px;left:8px;z-index:20;display:flex;gap:8px';
      const toggle = (
        label: string,
        initial: boolean,
        apply: (enabled: boolean) => void,
      ) => {
        let enabled = initial;
        const button = document.createElement('button');
        const update = () => {
          button.textContent = `${label}: ${enabled ? 'on' : 'off'}`;
          button.setAttribute('aria-pressed', String(enabled));
          apply(enabled);
        };
        button.addEventListener(
          'click',
          (event) => {
            event.stopPropagation();
            enabled = !enabled;
            update();
          },
          { signal: assetSignal },
        );
        diagnostics.append(button);
        update();
      };
      toggle('Canopy glass', false, (enabled) => {
        for (const glass of cockpit.windshield.glazing) glass.visible = enabled;
      });
      toggle('Sun shadows', true, cockpit.setSunlightShadows);
      host.append(diagnostics);
      assetSignal.addEventListener('abort', () => diagnostics.remove(), {
        once: true,
      });
    }
    const selectMaterials = surfaceVariantSwitcher(cockpit.root);
    // One managed resource across all quality switches, including context restoration.
    const gpu = surface.manage((gl) => {
      let detail = video().surfaceDetail;
      const createRenderer = (selected: SurfaceDetail) =>
        new WebGLMeshRenderer3D(gl, {
          logarithmicDepth: true,
          lighting: true,
          textures: true,
          detailMapping: true,
          shadows: true,
          ...surfaceVariants[selected],
        });
      let renderer = createRenderer(detail);
      let bloom: WebGLBloomPipeline;
      try {
        selectMaterials(detail);
        bloom = new WebGLBloomPipeline(gl, { format: 'rgba16f' });
      } catch (error) {
        renderer.dispose();
        throw error;
      }
      return {
        value: {
          bloom,
          select(selected: SurfaceDetail) {
            if (selected !== detail) {
              const next = createRenderer(selected);
              try {
                selectMaterials(selected);
              } catch (error) {
                next.dispose();
                throw error;
              }
              const previous = renderer;
              renderer = next;
              detail = selected;
              previous.dispose();
            }
            return renderer;
          },
        },
        dispose(): undefined {
          bloom.dispose();
          renderer.dispose();
        },
      };
    });
    const presentation = runtime.presentation({
      scene: navigator,
      render() {
        app.setVisible(
          navigator.scene === scene &&
            cockpit.windshield.mode === 'display' &&
            document.visibilityState !== 'hidden',
        );
        diagnostics.style.display = navigator.scene === scene ? 'flex' : 'none';
        if (navigator.scene !== scene && navigator.current !== 'docking')
          return;
        const resource = gpu.current;
        if (!resource) return;
        worldAssets.portViews.update(ship.telemetry.body.positionM);
        const renderer = resource.select(video().surfaceDetail);
        surface.resize(
          videoSurfaceScale(video(), window.devicePixelRatio || 1),
          host.clientWidth / Math.max(1, host.clientHeight),
        );
        resource.bloom.render(
          surface.canvas.width,
          surface.canvas.height,
          (target) =>
            cockpit.draw(
              renderer,
              surface.canvas.width,
              surface.canvas.height,
              sky.value,
              target,
            ),
          {
            threshold: 1,
            exposure: 1,
            toneMapping: 'aces',
            strength: 0.18,
            radius: 1,
            midtoneLift: 0.35,
            colorGrade: {
              shadows: [0.67, 0.79, 1],
              midtones: [1, 0.88, 0.72],
              highlights: [1, 0.98, 0.88],
              strength: 0.25,
            },
          },
        );
      },
      dispose(): undefined {
        callVideo.dispose();
        loading.abort();
        surface.dispose();
        imageLeases.forEach((lease) => lease.dispose());
        model.dispose();
        sky.dispose();
        assets.dispose();
      },
    });
    return {
      surface,
      setLandingState(progress: number, assigned: boolean) {
        station.lift.setProgress(progress);
        station.lift.setAssigned(assigned);
      },
      instruments: cockpit.instruments,
      setCommsMessage: cockpit.setCommsMessage,
      setMouseSteering: cockpit.setMouseSteering,
      backWindshield() {
        return app.back();
      },
      selectWindshieldPage(index: number) {
        app.select(index);
      },
      setWindshieldDisplay(active: boolean) {
        cockpit.windshield.setMode(active ? 'display' : 'clear');
        app.setVisible(
          active &&
            navigator.scene === scene &&
            document.visibilityState !== 'hidden',
        );
      },
      update(dt: number) {
        app.update();
        cockpit.windshield.setCallVideo(app.callProjection);
        cockpit.update(dt);
        cockpit.instruments.update(dt);
        cockpit.windshield.update(dt);
      },
      click(event: MouseEvent) {
        const rect = surface.canvas.getBoundingClientRect();
        const point = surface.clientToWorld({
          x: event.clientX,
          y: event.clientY,
        });
        if (!rect.width || !rect.height) return;
        cockpit.click(point.x, point.y, surface.width, surface.height);
      },
      dispose() {
        presentation.dispose();
      },
    };
  } catch (error) {
    callVideo.dispose();
    loading.abort();
    surface.dispose();
    assets.dispose();
    imageLeases.forEach((lease) => lease.dispose());
    throw error;
  }
}
