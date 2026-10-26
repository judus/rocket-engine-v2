# Farwake

A cockpit game prototype built with Rocket Engine. Local entry: `/games/farwake/`.
The current game uses `ships/gunship.json`; the original science ship remains
available to the lab and tests.
The diagnostic ship page is `/demos/tools/flight-foundry/ship.html`.
[Game architecture and source map](ARCHITECTURE.md) ·
[Current work plan](../../docs/GAME-PLAN.md) ·
[Detailed implementation history](../../docs/history/FARWAKE-IMPLEMENTATION-NOTES.md)

## Runtime and ownership

`main.ts` wires one Rocket runtime and retained presentation scenes.
`application/FarwakeSession.ts` owns the ship, world, combat and production lifetime;
one persistent fixed-step host advances it independently of the displayed screen. `ship/Ship.ts` attaches intrinsic typed capabilities; `ship/ShipSimulation.ts` coordinates
one committed simulation step. `ship/ShipBody.ts` owns 3D pose and motion. Cockpit sway
is presentation only, independent of the pilot camera and physical ship state.

- `ShipControl`: translation and pitch/yaw/roll intent from a controller.
- `ShipEngine`, `ShipDampers`, `ShipPowerPlant`, `PowerLedger`: thrust/torque,
  assistance, power demand, allocation and the single shared energy reserve.
- `ShipCooling`, `ModuleThermal`, `ModuleHealth`: thermal state, cooling and
  independent module health; power and health affect actual delivered output.
- `ShipShields`, `ShipHull`: stored shield energy, protection and queued damage.
- `ShipCargo`: cargo-link health, power/heat and interruption/recovery state.
- `ShipMounts`: seven replaceable slots, fire groups and powered equipment output.
- `ShipInternals`: replaceable onboard installations using Production Workshop,
  local inventories and worker/specialist assignments.
- `ShipNavigation`, `ShipComputer`: navigation contacts and committed system state.

Workshop clock authority belongs to `production/ProductionRuntime.ts`; ship/site
adapters borrow the clock-free command port. See the
[session production lab](../../demos/farwake-session-lab.html).

Profiles and initial state are JSON under `profiles/`, `ships/` and `characters/`.
They are the authority for current values. Cleanup does not retune them.

Game-specific cockpit geometry, fitted displays/lamps, reticle, cosmetic spring
and asteroid scenery live in `visuals/`. They use the engine's public rendering
primitives; demos consume these helpers, not the other way around. Source artwork
remains shared under `examples/` where it was imported. Asset URLs resolve from
the owning module, independent of HTML page location. No engine API was added for
Farwake's content. `examples/ship/PowerTrial.ts` and
`examples/webgl/CockpitFlight.ts` are demo-only fixtures/models, not game physics.

## Powered inertia dampers

The game uses physical force/torque integration. Engine and damper translation
and rotation have separate service demand and delivery; the existing allocation
funds baseline and rotation before translation. Requested switches, actual
availability, health, thermal trips and recovery remain distinct states.
Telemetry is read after a completed fixed step. No input or display directly
writes the body's pose, power reserve or module temperatures.

Turquoise instrument colours are owned by `presentation/InstrumentPalette.ts`: primary and
muted text, borders, dark surfaces, aiming marks and matching linear light spill.
Its hue offset shifts that family together. Warning/critical colours, monochrome
crew pages, menu colours, scene lights and post grading are separate. There is
no player-facing hue setting yet.

## Presentation and controls

The cockpit contains navigation, system and overhead instruments, alert lamps,
windshield HUD and display mode. The game uses restrained bloom, fitted screen
and lamp point-light spill, and one PCF sun-shadow map shared by cockpit and
asteroid field. A gentle display-referred midtone curve lifts the final image
while preserving black; a restrained three-way grade gives blue shadows, warm
yellow/orange midtones and pale yellow highlights. The single field-sized map limits fine cockpit shadow detail;
local point-light spill has no shadowing. GPU targets follow surface resize and
context restoration. The crew page has portraits, placeholder stats,
paginated unlocked biography sections and looping video-call previews. Current
call choices are placeholders. Aboard opens background inspection scenes.

Menu, Settings and compartment scenes pause the retained flight simulation;
windshield display mode does not. Escape backs out of the active panel, then
opens the menu. C/right mouse switches mouse steering and cursor use while
keyboard flight remains available. I toggles windshield display mode separately.
Captured mouse steering is a persistent virtual stick: displacement commands a
turn until brought back to centre. A small stabilized HUD marker shows the
command; ship acceleration/braking still govern actual motion. Sensitivity sets
mouse travel. A 8% radial deadzone and a short soft activation ramp shape the
command; the provisional cue shows raw stick displacement even inside neutral. Release/capture loss, blur and scene changes recenter it. Keyboard
and touch continue to submit the same ShipControl intent. HOTAS/gamepad adapters
remain upcoming.
Settings persist browser preferences, not a ship save. Mobile controls and video
settings are implemented, but the broader device-specific input redesign and
in-depth tablet profiling remain planned work.

## Current limits

The optional game `ShipGunfire` behavior turns funded weapon output into
bolts, muzzle flashes and swept-triangle asteroid impacts. The gunship has seven
guns and ten muzzles; Space/left mouse fires the selected group. Groups 1–6 select
all, port, starboard, centre dual, outer dual pair and forward pair. Muzzle
positions and 2 km convergence are provisional game calibration. Asteroids lose integrity from actual bolt energy, disappear on destruction and
leave a two-second decorative debris burst. Destroyed rocks stop intercepting
shots immediately and leave navigation contacts on the next committed ship tick.
Prototype integrity is max(25 MJ, radius² × 25 kJ/m²), using the largest bounds
half-extent as radius; this is game balance, not material fracture physics.
Debris has no collision or loot. State persists during the current flight only. Weapons now acquire unobstructed asteroid centres inside the outer ring;
T cycles candidates. Lock persists outside the ring, while auto-aim drops and the
segmented indicator opens. In-cone, in-range tracking closes it; the small aiming
ring follows the actual smoothed firing solution. Crosshair/dot remain fixed.
Static-target interception compensates ship velocity. Final authored gun audio
and ship-to-ship damage are not implemented. Shield/hull damage exists as a model
contract and lab commands. World collision, a combat loop, crew injury/fatigue,
real call dialogue outcomes, cargo item transfers, core-module replacement and
full game save/load are not implemented. Room scenes have backgrounds, not a
complete room interaction system. HOTAS/gamepad flight integration is upcoming.

`npm run check` runs the complete quality gate. Focused tests cover the actual
ship, power/thermal/health state, equipment, scene/input lifecycle and rendering
contracts. Browser smoke checks are bounded observations, not universal gameplay
or real-device acceptance.

## Placeholder sound and weapon families

The gunship uses immediate rapid guns on mounts 1–2, a continuous blue mining laser on mount 3, a plasma cannon on mount 4, a paired pulse laser on 5, an independent tractor beam on 6 and a paired heavy cannon on 7. Nominal cadence is
24 / 4 / 8 volleys per second and one heavy volley per two seconds, respectively.
Every volley spends funded capacitor energy, including its first shot. Capacitors
charge while enabled and keep charge between trigger presses/group changes.
No spool-up or recoil is implemented. Projectile flight/targeting values remain shared.

Group 2 (default **2**) selects mining laser plus tractor; group 5 (**5**) selects the tractor alone. Hold Fire (**Space/left mouse**) to operate the selected tools. Mining uses current funded output without a capacitor, reaches 2 km and stops at the first asteroid/station surface. Stable asteroid IDs have finite ore deposits; each 100 MJ of work releases one ore unit into a world inventory. No ore is teleported into Cargo.

The tractor has its own 5 MW baseline, 40 MW active load, health and thermal gates. Its translucent forward cone has a 25° half-angle and 750 m axial reach. It draws every unobstructed loose cargo object in that cone toward its mount at up to 100 m/s, scaled by actual delivered output. At 15 m, an atomic Workshop transfer moves available goods into the existing cargo pocket. Cargo Link access gates unloading, not tractor power. Bulk supplies and individual equipment items share this path, with item identities/attributes preserved. Loose objects outside the cone stay put. Release, deselection, switch-off or a tool fault stops the cone. Rooms clear firing; menus pause the shared clock.

The displaced pulse laser remains in the equipment catalogue and firing code, with its original paired hardpoint geometry. The existing mount API can reinstall it; equipment swapping UI remains future work. Use the Cargo grid to transfer collected ore into the Refinery.
See `docs/WEAPON-REFERENCE.md` for the provisional tuning.

The right dashboard has SYSTEMS and WEAPONS pages. Systems use paginated button
grids with health, temperature and supply stats; clicking a tile switches it.
Weapons use six group selectors and seven membership toggles. The highlighted
group is both active for firing and being edited; a weapon can belong to several
groups. Membership and charge/status are separate. Configuration currently lasts
for this flight session; it is not saved to browser storage. Projectiles share
procedural tapered geometry, with separate core/glow meshes and type-specific
trails, muzzle flashes and impacts. No downloaded effect assets are needed.

Audio uses engine `Assets.acquireAudio` leases and `AudioPlayer`; the game owns
funded-shot, hit and destruction triggers. Launch/Resume unlocks browser playback.
Sounds stop on scene pause/hidden pages; no queued replay on resume. Controls has
a session-only effects-volume slider (zero mutes). Placeholder samples come from
the earlier Space Runner archive, recorded in `examples/assets/audio/README.md`.
The neutral API example lives at `demos/audio.html`. New authored samples and
subjective mixing acceptance remain pending.

HOTAS setup is under Settings → Controls → HOTAS / Gamepad. Press a button on each
device if it is not listed. Enable HOTAS, Learn or select axes/buttons, check
inversion, capture stick centres and throttle idle/full, then Apply controls. Choose
Keyboard steering and apply controls to avoid mouse capture while using a stick.
HOTAS bindings save separately from keyboard/mouse settings. Default deadzone is
6%. After menu/focus loss or reconnect, release the trigger and return throttle to
idle before commanding thrust. Physical X-55 discovery is verified; mapping and
flight feel remain for the pilot to test.
