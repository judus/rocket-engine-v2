import { FrameRate } from './presentation/FrameRate.js';
import { createWalkingView } from './application/WalkingView.js';
import { FlightGuide } from './presentation/FlightGuide.js';
import { HotasInput } from './input/HotasInput.js';
import {
  hotasKey,
  validateHotas,
  readHotas,
  hotasDirectionButtons,
} from './input/HotasSettings.js';
import {
  saveFlightControls,
  migrateTargetingBindings,
} from './input/FlightControlSettings.js';
import { HotasPanel } from './presentation/HotasPanel.js';
import { FarwakeSession, sessionMode } from './application/FarwakeSession.js';
import {
  OnboardProduction,
  provisionOnboardProduction,
} from './application/OnboardProduction.js';
import { loadSessionWorld } from './application/loadSessionWorld.js';
import { DockingFlow } from './application/DockingFlow.js';
import { StationDocking, stationLocation } from './stations/StationDocking.js';
import { Assets } from '../../src/index.js';
import { GunfireAudio } from './presentation/GunfireAudio.js';
import { FlightInput } from './input/FlightInput.js';
import { Rocket, Input, createVirtualCornerPreset } from '../../src/index.js';
import type { ActionContext } from '../../src/index.js';
import { Stage2D, SceneNavigator } from '../../src/experimental/index.js';
import { createShipInteriors } from './presentation/ShipInteriors.js';
import { enterMobileScreen } from './presentation/MobileScreen.js';
import { loadShipSetup } from './application/loadShipSetup.js';
import { createCockpitView } from './application/CockpitView.js';
import {
  controlPreset,
  virtualMode,
  defaultControls,
  readControls,
  settingsKey,
  validateControls,
} from './input/ControlSettings.js';
import { VideoPanel } from './presentation/VideoPanel.js';
import {
  defaultVideo,
  readVideo,
  migrateVideoStorage,
} from './settings/VideoSettings.js';
import { SettingsPanel } from './presentation/SettingsPanel.js';

function element<T extends HTMLElement>(id: string): T {
  const node = document.querySelector<T>(id);
  if (!node) throw new Error(`Missing game element ${id}`);
  return node;
}
const loading = element('#loading'),
  entry = element('#entry');
const fly = element<HTMLButtonElement>('#fly'),
  settingsButton = element<HTMLButtonElement>('#open-settings'),
  settingsRoot = element('#settings-scene'),
  touch = element('#touch-controls');
const lifetime = new AbortController();
let runtime: Rocket | undefined;
function fail(error: unknown): void {
  runtime?.stop();
  entry.hidden = false;
  fly.disabled = true;
  settingsButton.disabled = true;
  settingsRoot.hidden = true;
  element('#interior-scene').hidden = true;
  element('#walking-viewport').hidden = true;
  element('#flight-aboard').hidden = true;
  element('#station-scene').hidden = true;
  element('#docking-transition').hidden = true;
  loading.textContent = error instanceof Error ? error.message : String(error);
}
async function start(): Promise<void> {
  const setup = await loadShipSetup(
    new URL('../../../games/farwake/ships/gunship.json', import.meta.url),
  );
  lifetime.signal.throwIfAborted();
  const engine = new Rocket({
    fixed: { step: 1 / 60, maxSteps: 8 },
    onError: fail,
  });
  runtime = engine;
  let view: Awaited<ReturnType<typeof createCockpitView>> | undefined;
  let actions: ActionContext;
  let binding: ReturnType<ActionContext['bind']>;
  let flightInput: FlightInput;
  const clearMouse = () => flightInput?.reset();
  const touchFirst = window.matchMedia('(pointer: coarse)').matches;
  let preferences = defaultControls();
  const activeVirtualMode = () => virtualMode(preferences, touchFirst);
  let controlPreferenceError = '';
  let videoPreferenceError = '';
  const preferenceError = () =>
    [controlPreferenceError, videoPreferenceError].filter(Boolean).join(' ');
  try {
    migrateTargetingBindings(
      localStorage,
      settingsKey,
      'bindings',
      {
        'target-ahead': 'KeyT',
        'next-target': 'BracketRight',
        'previous-target': 'BracketLeft',
      },
      validateControls,
    );
    preferences = readControls(localStorage);
  } catch (error) {
    controlPreferenceError = `Saved controls could not be loaded: ${error instanceof Error ? error.message : String(error)}. Restore defaults in Settings to replace them.`;
  }
  let videoPreferences = defaultVideo();
  try {
    migrateVideoStorage(localStorage);
    videoPreferences = readVideo(localStorage);
  } catch (error) {
    videoPreferenceError = `Saved video settings could not be loaded: ${error instanceof Error ? error.message : String(error)}. Apply valid Video settings to replace them.`;
  }
  let launched = false;
  const docking = new StationDocking();
  let dockingFlow: DockingFlow;
  const stage = new Stage2D({
    fixed: true,
    update(dt): undefined {
      view?.update(dt);
      gunAudio.update(gunfire.telemetry);
      return undefined;
    },
  });
  let interiors: ReturnType<typeof createShipInteriors> | undefined;
  let walking: Awaited<ReturnType<typeof createWalkingView>> | undefined;
  let resumeWalking = false;
  const session = new FarwakeSession(
    setup.profile,
    setup.initialState,
    setup.profile.production,
  );
  const { ship, gunfire } = session;
  const onboardProduction = new OnboardProduction(ship);
  provisionOnboardProduction(ship);
  lifetime.signal.addEventListener('abort', () => session.dispose(), {
    once: true,
  });
  const worldAssets = await loadSessionWorld(session, lifetime.signal);
  flightInput = new FlightInput(
    ship.control,
    ship.mounts,
    (yaw, pitch, active) => view?.setMouseSteering(yaw, pitch, active),
  );
  const gunAudio = await GunfireAudio.load(engine.use(Assets), lifetime.signal);
  element<HTMLInputElement>('#effects-volume').addEventListener(
    'input',
    () => {
      const value = element<HTMLInputElement>('#effects-volume').valueAsNumber;
      gunAudio.volume = value / 100;
      element<HTMLOutputElement>('#effects-volume-value').value = `${value}%`;
    },
    { signal: lifetime.signal },
  );
  lifetime.signal.addEventListener(
    'abort',
    () => {
      void gunAudio.dispose().catch(fail);
    },
    { once: true },
  );
  for (const installation of setup.profile.mounts.loadout)
    if (
      setup.profile.mounts.equipment.find(
        (e) => e.id === installation.equipmentId,
      )!.kind === 'weapon'
    )
      ship.mounts.requestEnabled(installation.slotId, true);
  ship.dampers.requestEnabled(true);
  ship.cooling.requestEnabled(true);
  ship.cargo.requestEnabled(true);
  const hotas = engine.use(HotasInput);
  let hotasLoadError = '';
  try {
    migrateTargetingBindings(
      localStorage,
      hotasKey,
      'buttons',
      {
        'target-ahead': null,
        'previous-target': null,
        ...Object.fromEntries(
          Object.values(hotasDirectionButtons).map((name) => [name, null]),
        ),
      },
      validateHotas,
    );
    migrateTargetingBindings(
      localStorage,
      hotasKey,
      'buttons',
      Object.fromEntries(
        Object.values(hotasDirectionButtons).map((name) => [name, null]),
      ),
      validateHotas,
    );
    hotas.settings = readHotas(localStorage);
  } catch (error) {
    hotasLoadError = `HOTAS settings could not be loaded: ${error instanceof Error ? error.message : String(error)}`;
  }
  const input = engine.use(Input);
  let usingSystems = false;
  let mouseReleased = false;
  const updateStationStatus = () => {
    const t = ship.telemetry;
    const text = `Ship secured · hull ${Math.round((t.hull.remainingJ / t.hull.capacityJ) * 100)}% · reserves ${Math.round((t.power.energyJ / setup.profile.power.capacityJ) * 100)}%`;
    const label = element('#station-ship-status');
    if (label.textContent !== text) label.textContent = text;
  };
  const navigator = engine
    .scene(
      new SceneNavigator({
        fixed: true,
        onChange() {
          engine.refreshScenes();
          const inFlight = navigator.current === 'flight';
          const inWalking = navigator.current === 'aboard:walk';
          walking?.show(inWalking);
          element('#flight-aboard').hidden = !inFlight;
          element('#viewport').hidden = inWalking;
          const inDocking = navigator.current === 'docking';
          const inStation = navigator.current === 'station';
          element('#station-scene').hidden = !inStation;
          element('#docking-transition').hidden = !inDocking;
          if (inStation) updateStationStatus();
          gunAudio.setActive(
            inFlight && document.visibilityState !== 'hidden',
            gunfire.telemetry,
          );
          const inRoom = interiors?.show(navigator.current) ?? false;
          actions.setEnabled(inFlight);
          element('#viewport').inert = !inFlight;
          entry.hidden = navigator.current !== 'menu';
          if (navigator.current === 'menu' && launched) {
            fly.textContent = resumeWalking ? 'Resume aboard' : 'Resume flight';
            loading.textContent =
              preferenceError() ||
              (resumeWalking ? 'Aboard paused.' : 'Flight paused.');
          }
          settingsRoot.hidden = navigator.current !== 'settings';
          touch.hidden = !inFlight || activeVirtualMode() === 'off';
          element('#rotate-hint').hidden = !inFlight;
          element('#screen-status').hidden = !inFlight;
          if (!inFlight) {
            binding.capture?.release();
            view!.surface.canvas.blur();
            clearMouse();
            ship.control.clear();
            ship.mounts.requestFiring(false);
            if (navigator.current === 'settings') {
              panel.open();
              videoPanel.open();
              selectSettingsPage('controls');
              hotasPanel.open();
              element<HTMLButtonElement>('#settings-back').focus();
            } else if (inWalking) walking!.focus();
            else if (inRoom) interiors!.focus();
            else if (inStation)
              element<HTMLButtonElement>('#station-depart').focus();
            else if (!inDocking) fly.focus();
          }
          return undefined;
        },
      }),
    )
    .add('flight', { create: () => stage, retain: true })
    .add('menu', { create: () => new Stage2D(), retain: true })
    .add('settings', { create: () => new Stage2D(), retain: true })
    .add('station', {
      create: () =>
        new Stage2D({
          update(): undefined {
            updateStationStatus();
            return undefined;
          },
        }),
      retain: true,
    })
    .add('docking', {
      create: () =>
        new Stage2D({
          fixed: true,
          update(dt): undefined {
            view!.update(dt);
            return undefined;
          },
        }),
      retain: true,
    });
  hotas.active = () =>
    navigator.current === 'flight' &&
    document.visibilityState !== 'hidden' &&
    document.hasFocus();
  view = await createCockpitView(
    engine,
    navigator,
    stage,
    session,
    worldAssets,
    element('#viewport'),
    lifetime.signal,
    () => videoPreferences,
    fail,
    {
      read: () => {
        const body = ship.telemetry.body;
        const distance = Math.hypot(
          body.positionM.x - stationLocation.positionM.x,
          body.positionM.y - stationLocation.positionM.y,
          body.positionM.z - stationLocation.positionM.z,
        );
        const reason = docking.clearance(
          body,
          ship.mounts.telemetry.firingRequested,
        );
        return {
          status: `${(Math.round(distance / 100) / 10).toFixed(1)} km · ${reason ?? 'Clearance available'}`,
          allowed: reason === null,
        };
      },
      request: () => {
        dockingFlow.request(navigator.current);
      },
    },
    {
      aboard: () => {
        walking!.enterFromHelm();
        navigate('aboard:walk');
      },
      openMap: () => ship.navigation.selectDestination(stationLocation.id),
    },
  );
  element('#station-arrival').textContent =
    `ARRIVAL / PAD ${stationLocation.padLabel}`;
  dockingFlow = new DockingFlow(ship, docking, {
    navigate: (route) => navigate(route),
    closeDisplays: () => setSystems(false),
    landingState: (progress, assigned) =>
      view!.setLandingState(progress, assigned),
    fade: (value) => {
      element('#docking-fade').style.opacity = String(value);
    },
    message: (value) => {
      element('#docking-message').textContent = value;
      view!.setCommsMessage(
        docking.phase === 'approach'
          ? `DOCK AT PAD ${stationLocation.padLabel}`
          : docking.phase === 'departure'
            ? `DEPARTING PAD ${stationLocation.padLabel}`
            : '',
      );
    },
  });
  const setSystems = (active: boolean) => {
    usingSystems = active;
    view!.setWindshieldDisplay(active);
    if (!binding.capture?.active) view!.surface.canvas.focus();
  };
  const configure = () => {
    actions?.dispose();
    actions = input.actions(stage).use(controlPreset(preferences, touchFirst));
    clearMouse();
    actions.on('lookX', (event) => {
      if (event.cancelled) clearMouse();
      else flightInput.moveX(event.value);
      return undefined;
    });
    actions.on('lookY', (event) => {
      if (event.cancelled) clearMouse();
      else flightInput.moveY(event.value);
      return undefined;
    });
    actions
      .register('dampers', 'press', () => {
        ship.dampers.requestEnabled(!ship.telemetry.dampers.requested);
        return undefined;
      })
      .map('dampers', preferences.bindings.dampers!);
    for (const [action, selection] of [
      ['target-ahead', 'ahead'],
      ['next-target', 'next'],
      ['previous-target', 'previous'],
    ] as const)
      actions
        .register(action, 'press', () => {
          if (!usingSystems) gunfire.selectTarget(selection);
          return undefined;
        })
        .map(action, preferences.bindings[action]!);
    for (let i = 1; i <= 6; i++)
      actions
        .register(`group${i}`, 'press', () => {
          if (!usingSystems) ship.mounts.selectGroup(`group-${i}`);
          return undefined;
        })
        .map(`group${i}`, preferences.bindings[`group${i}`]!);
    for (let i = 1; i <= 4; i++)
      actions
        .register(`display-page-${i}`, 'press', () => {
          if (usingSystems) view!.selectWindshieldPage(i - 1);
          return undefined;
        })
        .map(`display-page-${i}`, `Digit${i}`);
    actions
      .register('systems', 'press', () => {
        setSystems(!usingSystems);
        return undefined;
      })
      .map('systems', preferences.bindings.systems!);
    actions.register('release', 'press', () => {
      navigate('menu');
      return undefined;
    });
    binding = actions.bind(view!.surface, {
      capture: mouseReleased
        ? 'focus'
        : controlPreset(preferences, touchFirst).capture,
      mouseButtons: !mouseReleased,
    });
    hotas.bind(actions);
    const mode = activeVirtualMode();
    if (mode !== 'off') {
      const corners = createVirtualCornerPreset(
        {
          sticks: [
            { label: 'Thrust', x: 'right', y: 'forward' },
            { label: 'Rotate', x: 'yaw', y: 'pitch' },
          ],
          buttons: [
            { label: 'Up', action: 'up' },
            { label: 'Down', action: 'up', value: -1 },
            { label: 'Roll left', action: 'roll', value: -1 },
            { label: 'Roll right', action: 'roll' },
            { label: 'Fire', action: 'fire' },
            { label: 'Dampers', action: 'dampers' },
            { label: 'Displays', action: 'systems' },
            { label: 'Menu', action: 'release' },
          ],
        },
        mode,
      );
      for (const corner of [corners.left, corners.right])
        actions.virtual({
          target: touch,
          corner,
          theme: { color: '#fff', opacity: 0.5 },
        });
    }
    actions.setEnabled(navigator.current === 'flight');
  };
  const navigate = (route: string) => {
    if (route === 'menu') resumeWalking = navigator.current === 'aboard:walk';
    actions.setEnabled(false);
    binding.capture?.release();
    void navigator
      .run(route)
      .then(() => {
        if (route === 'flight') actions.activate();
        if (route === 'aboard:walk') walking!.activate();
      })
      .catch(fail);
  };
  interiors = createShipInteriors(
    engine,
    navigator,
    element('#interior-scene'),
    () => ship.telemetry.internals,
    onboardProduction,
    navigate,
    lifetime.signal,
  );
  walking = await createWalkingView(
    engine,
    navigator,
    element('#walking-viewport'),
    lifetime.signal,
    navigate,
    () => navigate(interiors!.lastRoute),
    fail,
    view.instruments,
    () => videoPreferences,
  );
  walking.show(false);
  const fpsCounter = element('#fps-counter');
  const frameRate = new FrameRate();
  let fpsRoute: string | undefined;
  const resetFps = () => {
    frameRate.reset();
    fpsCounter.textContent = 'FPS —';
  };
  document.addEventListener('visibilitychange', resetFps, {
    signal: lifetime.signal,
  });
  for (const canvas of document.querySelectorAll(
    '#viewport canvas, #walking-viewport canvas',
  )) {
    canvas.addEventListener('webglcontextlost', resetFps, {
      signal: lifetime.signal,
    });
    canvas.addEventListener('webglcontextrestored', resetFps, {
      signal: lifetime.signal,
    });
  }
  // Sample after both presentations, sharing one counter across helm and walking.
  engine.presentation({
    scene: navigator,
    render() {
      const route = navigator.current;
      const visible =
        videoPreferences.showFps &&
        (route === 'flight' ||
          route === 'docking' ||
          route === 'aboard:walk') &&
        document.visibilityState !== 'hidden';
      const nextRoute = visible ? route : undefined;
      if (fpsRoute !== nextRoute) {
        fpsRoute = nextRoute;
        resetFps();
      }
      fpsCounter.hidden = !visible;
      if (!visible) return;
      const fps = frameRate.frame(performance.now());
      if (fps !== null) fpsCounter.textContent = `FPS ${fps.toFixed(1)}`;
    },
  });
  element('#flight-aboard').addEventListener(
    'click',
    () => {
      walking!.enterFromHelm();
      navigate('aboard:walk');
    },
    { signal: lifetime.signal },
  );
  const depart = () => dockingFlow.depart();
  element('#station-depart').addEventListener('click', depart, {
    signal: lifetime.signal,
  });
  element('#station-scene').addEventListener(
    'keydown',
    (event) => {
      if (event.code === 'Escape' && !event.repeat && !event.defaultPrevented) {
        event.preventDefault();
        depart();
      }
    },
    { signal: lifetime.signal },
  );
  const panel = new SettingsPanel(
    settingsRoot,
    () => preferences,
    (settings) => {
      const saved = saveFlightControls(
        localStorage,
        settings,
        hotasPanel.readDraft(),
      );
      preferences = saved.controls;
      hotasPanel.accept(saved.hotas);
      configure();
      controlPreferenceError = '';
      loading.textContent =
        preferenceError() ||
        (launched ? 'Flight paused.' : 'Your ship is ready.');
    },
    lifetime.signal,
  );
  const hotasPanel = new HotasPanel(
    element('#controls-page'),
    hotas,
    lifetime.signal,
    element('#settings-status'),
    hotasLoadError,
  );
  panel.beforeListen = () => hotasPanel.cancel();
  hotasPanel.beforeLearn = () => panel.cancel();
  const videoPanel = new VideoPanel(
    settingsRoot,
    () => videoPreferences,
    (settings) => {
      videoPreferences = settings;
      videoPreferenceError = '';
      loading.textContent =
        preferenceError() ||
        (launched ? 'Flight paused.' : 'Your ship is ready.');
    },
    element('#settings-status'),
    () => ({
      width: element('#viewport').clientWidth,
      height: element('#viewport').clientHeight,
      devicePixelRatio: window.devicePixelRatio || 1,
    }),
    lifetime.signal,
  );
  const selectSettingsPage = (page: 'controls' | 'video') => {
    panel.cancel();
    element('.settings-content').scrollTop = 0;
    for (const name of ['controls', 'video'] as const) {
      const active = page === name;
      element(`#${name}-page`).hidden = !active;
      element(`#${name}-buttons`).hidden = !active;
      const tab = element<HTMLButtonElement>(`#${name}-tab`);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
  };
  for (const page of ['controls', 'video'] as const) {
    const tab = element(`#${page}-tab`);
    tab.addEventListener('click', () => selectSettingsPage(page), {
      signal: lifetime.signal,
    });
    tab.addEventListener(
      'keydown',
      (event) => {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.code)) {
          event.preventDefault();
          const next =
            event.code === 'Home'
              ? 'controls'
              : event.code === 'End'
                ? 'video'
                : page === 'controls'
                  ? 'video'
                  : 'controls';
          selectSettingsPage(next);
          element(`#${next}-tab`).focus();
        }
      },
      { signal: lifetime.signal },
    );
  }
  configure();
  const toggleMouse = () => {
    mouseReleased = !mouseReleased;
    configure();
    ship.control.clear();
    ship.mounts.requestFiring(false);
    actions.activate();
  };
  document.addEventListener(
    'mousedown',
    (event) => {
      if (
        event.button !== 2 ||
        navigator.current !== 'flight' ||
        (event.target !== view!.surface.canvas && !binding.capture?.active)
      )
        return;
      event.preventDefault();
      toggleMouse();
    },
    { signal: lifetime.signal },
  );
  view.surface.canvas.addEventListener(
    'contextmenu',
    (event) => event.preventDefault(),
    {
      signal: lifetime.signal,
    },
  );
  let handledCaptureEscape = false;
  const leaveCockpitPanel = () => {
    if (usingSystems) {
      if (!view!.backWindshield()) setSystems(false);
    } else navigate('menu');
  };
  document.addEventListener(
    'keydown',
    (event) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        navigator.current !== 'flight'
      )
        return;
      if (event.code === 'Escape') {
        event.preventDefault();
        handledCaptureEscape = hadMouseCapture;
        leaveCockpitPanel();
      } else if (event.code === 'KeyC') {
        event.preventDefault();
        toggleMouse();
      }
    },
    { signal: lifetime.signal },
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (
        navigator.current === 'settings' &&
        event.code === 'Escape' &&
        !event.defaultPrevented
      ) {
        panel.cancel();
        event.preventDefault();
        navigate('menu');
      }
    },
    { signal: lifetime.signal },
  );
  window.addEventListener('blur', clearMouse, { signal: lifetime.signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') clearMouse();
      gunAudio.setActive(
        document.visibilityState !== 'hidden' && navigator.current === 'flight',
        gunfire.telemetry,
      );
    },
    { signal: lifetime.signal },
  );
  let hadMouseCapture = false;
  document.addEventListener(
    'pointerlockchange',
    () => {
      const captured = document.pointerLockElement === view!.surface.canvas;
      const released = hadMouseCapture && !captured;
      hadMouseCapture = captured;
      if (
        released &&
        !mouseReleased &&
        actions.enabled &&
        navigator.current === 'flight'
      ) {
        if (!handledCaptureEscape) leaveCockpitPanel();
      }
      if (released) {
        clearMouse();
        handledCaptureEscape = false;
      }
    },
    { signal: lifetime.signal },
  );
  view.surface.canvas.addEventListener(
    'click',
    (event) => {
      if (!binding.capture?.active) view!.click(event);
    },
    { signal: lifetime.signal },
  );
  fly.disabled = false;
  settingsButton.disabled = false;
  loading.textContent = preferenceError() || 'Your ship is ready.';
  const launch = () => {
    if (resumeWalking) {
      resumeWalking = false;
      navigate('aboard:walk');
      return;
    }
    void gunAudio.player.unlock().catch((error: unknown) => {
      loading.textContent = `Audio unavailable: ${error instanceof Error ? error.message : String(error)}`;
    });
    // Fullscreen must be requested within the original user gesture.
    if (touchFirst) {
      void enterMobileScreen(
        element('#game'),
        document,
        window.screen.orientation as ScreenOrientation & {
          lock?: (orientation: 'landscape') => Promise<void>;
        },
      )
        .then((message) => {
          element('#screen-status').textContent = message;
        })
        .catch(fail);
    }
    launched = true;
    fly.textContent = 'Resume flight';
    loading.textContent = preferenceError() || 'Flight paused.';
    element('#menu-note').textContent =
      'Your ship is held here while the menu is open.';
    void navigator
      .run('flight')
      .then(() => actions.activate())
      .catch(fail);
  };
  const guide = new FlightGuide(
    element<HTMLDialogElement>('#flight-guide'),
    localStorage,
    () => preferences,
    launch,
    () => navigate('settings'),
    lifetime.signal,
  );
  fly.addEventListener(
    'click',
    () => {
      if (launched) launch();
      else guide.open();
    },
    { signal: lifetime.signal },
  );
  settingsButton.addEventListener('click', () => navigate('settings'), {
    signal: lifetime.signal,
  });
  element('#settings-back').addEventListener(
    'click',
    () => {
      panel.cancel();
      navigate('menu');
    },
    { signal: lifetime.signal },
  );
  engine.scene(
    new Stage2D({
      fixed: true,
      fixedUpdate(dt, frame): undefined {
        const mode =
          document.visibilityState === 'hidden'
            ? 'paused'
            : sessionMode(navigator.current);
        if (mode === 'piloted') {
          const canvas = view!.surface.canvas;
          flightInput.step(
            actions,
            preferences,
            mouseReleased,
            binding.capture?.active === true,
            canvas.clientWidth,
            canvas.clientHeight,
          );
        }
        session.step(dt, frame, mode);
        interiors?.update();
        if (mode === 'cinematic') dockingFlow.step(dt);
        return undefined;
      },
    }),
    { keepAlive: true },
  );
  await navigator.run('flight');
  await navigator.run('menu');
  await engine.start();
}
window.addEventListener(
  'pagehide',
  () => {
    lifetime.abort();
    void runtime?.dispose().catch(fail);
  },
  { once: true },
);
void start().catch(async (error) => {
  lifetime.abort(error);
  fail(error);
  await runtime?.dispose();
});
