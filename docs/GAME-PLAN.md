# Farwake: current work plan

Agreed order, 22 October 2026. This is the current game work queue. Earlier engine
roadmaps and consolidation logs are historical context, not this game's schedule.

| Order | Ticket                                                   | Scope                                                               | State            |
| ----- | -------------------------------------------------------- | ------------------------------------------------------------------- | ---------------- |
| 1     | [#4](https://github.com/judus/rocket-engine-v2/issues/4) | Move demo HTML into demos/, update routes/assets/package and verify | Ready for review |
| 2     | [#5](https://github.com/judus/rocket-engine-v2/issues/5) | Bounded code cleanup and current documentation                      | Ready for review |
| 3     | [#6](https://github.com/judus/rocket-engine-v2/issues/6) | Improve the currently dark illumination                             | In progress      |
| 4     | [#7](https://github.com/judus/rocket-engine-v2/issues/7) | Rework mouse, keyboard, HOTAS and gamepad control concepts          | In progress      |
| 5     | [#8](https://github.com/judus/rocket-engine-v2/issues/8) | Weapon systems and actual firing                                    | In progress      |

## Current baseline

The game has a retained cockpit, 3D ship simulation, power/thermal/module health,
shields/hull, cargo, mounts, onboard production, navigation and system displays.
The windshield has crew portraits, biography pages and video-call previews.
Dialogue choices are placeholders. The gunship now fires funded pulse bolts
and registers swept asteroid hits, energy-based integrity loss and destruction
with brief decorative debris. Room backgrounds are inspection scenes.

Current working release: main is deployed after accepted PRs; development uses
dev. Every slice runs the complete quality gate and verifies its actual browser
consumer. No unreviewed deployment, unrelated framework rewrite or silent tuning
changes are part of cleanup.

## Cleanup boundaries

HTML entry pages live in demos/, including nested inventory, capability examples
and diagnostic tools. Their implementation/assets keep existing owners under
examples/, games/ and apps/. The root index is a small directory entry; the real
Farwake game stays at games/farwake/. Update consumers to the new URLs together,
without legacy duplicate pages or redirect aliases. Later, demos should become
how-to pages with code examples; that content redesign is not the relocation.

The code pass first records concrete findings: dead code, stale claims and
responsibility leaks between engine, examples and game. Correct those in small
behavior-preserving changes. Preserve accepted physics profiles, cockpit fitting,
asset identities and ship state/lifetimes. Broad engine API redesign is excluded.

## Input direction

Devices need different interaction semantics and calibration, but all adapters
must submit the same ship intent contract. Sustained mouse turning must not need
endless desk movement. Keyboard, HOTAS and gamepad should use suitable controls;
no device gets a parallel ship simulation. Agree throttle, response/dead zones,
flight/cursor ownership and failure/disconnection behavior before implementation.

Tablet performance profiling, touch-layout redesign, deeper crew simulation and
other expansion remain deferred unless explicitly brought into this sequence.

Cleanup status: game-owned rendering and power helpers no longer depend on demo
modules. Demo flight easing and power trial fixtures remain in examples/. The
current game overview replaces incremental claims; detailed notes are archived.
The complete gate passes 837 tests. PR #9 remains unmerged; redeployment is deferred.

Illumination first pass: ambient fill 0.015 → 0.025 and one faint cool cabin
point light at the pilot eye (intensity 0.18, minimum distance 1.5). Sun strength,
sky, exposure and materials are unchanged. This is a local visual trial pending
Julien’s assessment; no new PR or deployment until the combined work is ready.

Illumination effects trial: existing engine bloom pipeline (threshold 0.7,
strength 0.18, radius 1), fitted display spill at 0.25×, existing lamp spill,
and a 4096² PCF sun-shadow map fitted to the cockpit plus finite asteroid field.
Single-map detail and unshadowed local spill are current renderer limitations.
Managed GPU resources own resize, disposal and context restoration.

Post-processing trial: optional engine `midtoneLift` in the existing bloom
composition pass. Defaults to identity; Farwake tries 0.2. The bounded
display-referred curve preserves black/white and diagnostic views remain raw.
This does not add HDR/exposure or recover already clipped detail. Neutral bloom
demo includes a control and real-GPU black/midtone/white pixel check.

Warm-grade trial: star tint [1, 0.94, 0.82], brightness curve 0.35, and optional
engine three-way grading at 0.25 strength. Blue shadows, warm orange/yellow
midtones and pale yellow highlights; tint multipliers retain neutral luminance
before LDR clipping. Raw diagnostic views bypass both brightness and tint.
Neutral bloom demo exposes all three tints and grade strength, with GPU pixel
checks for tonal separation and black preservation.

Cabin counter-fill trial: existing single point light moved 0.35 above and 0.4
behind the pilot eye, warm [1, 0.9, 0.76], strength 0.7 (increased from 0.45). Sun, ambient fill and
post grade stay unchanged; the light follows the ship pose.

Instrument theme cleanup: InstrumentPalette.ts owns only the turquoise family
(displays, HUD, reticle and matching spill). Default colours remain byte-identical.
One validated hue offset can audition alternatives; a persistent settings slider
is optional follow-up, not part of the palette extraction. Other colour roles
and the lighting grade are unchanged.

Mouse steering prototype (#7): captured relative mouse displacement accumulates
into a circular virtual stick. Full deflection is 25% of the shorter cockpit
viewport dimension at sensitivity 1. Sensitivity changes travel, not ship torque.
No automatic spring return or temporal smoothing. The current response has a
8% radial deadzone and soft activation over the next 15% of remaining travel. A small
stabilized 3D command marker shows deflection. C/right mouse, capture loss,
blur/hidden page, menu/room/settings and reconfiguration recenter the command.
Keyboard/touch still feed the existing ShipControl; HOTAS/gamepad adapters and
their calibration remain subsequent slices. Ship physics/profiles are untouched.

Weapon reference saved in [WEAPON-REFERENCE.md](WEAPON-REFERENCE.md): seven slots,
three double-muzzled mounts. Exact firing geometry is deferred to #8.

HUD/targeting discussion is captured in [HUD-TARGETING-DESIGN.md](HUD-TARGETING-DESIGN.md).
It records the agreed ring meanings and persistent target-lock behaviour; targeting
mechanics are not yet implemented. Steering stays a separate line and bubble.

Gunfire first slice (#8): the game now loads ships/gunship.json (seven pulse
cannons, three dual-muzzled mounts; ten muzzles total). Science-ship/lab loadouts
remain intact. Hold Space/left mouse to fire; groups 1–6 choose all, port,
starboard, centre dual, outer dual pair, forward pair. Existing mount power,
heat, health and restart rules fund each volley; there is no extra energy bill.
ShipGunfire is an optional game behavior after committed ship motion. Swept
segments use cached static asteroid mesh triangles with AABB broad-phase tests.
Bolts inherit ship velocity and converge at 2 km using provisional hardpoints.
Muzzle flashes and impact bursts use retained shared geometry; all simulation
pauses with the retained flight scene. Asteroid impacts are confirmed hits with
energy totals; asteroid destruction, auto-aim/acquisition, audio, mining and
ship-to-ship damage remain later work.

Gunfire validation: complete quality gate passes 853 tests. Browser gunship
startup, keyboard firing/movement input and impact rendering were smoke-checked
without console errors. Desktop feel and muzzle/effect styling remain for Julien
to assess. No new PR, merge or deployment.

Weapon continuation: asteroid integrity now consumes bolt hit energy; destroyed
rocks immediately leave collision queries and disappear, with twelve temporary
shared-mesh debris pieces. Navigation drops destroyed contacts on the next ship
commit. This is game-owned prototype balance, not engine fracture physics or
mining loot. Complete quality gate: 855 tests, coverage passed. Fresh-origin
browser launch/firing smoke produced no console warnings/errors; destruction
lifecycle and energy accounting are verified by focused simulation tests.
Acquisition and auto-aim are implemented in the next slice below; visual polish is still provisional.
No PR, merge or deployment.

Targeting continuation: automatic centre-priority acquisition, persistent combat
lock, reserved T cycling and visibility/range-gated pulse tracking now share one
fixed-step firing solution with the HUD. The small aiming ring shows that solution;
the segmented target ring follows lock and closes/shrinks when trackable in range.
Crosshair and steering remain independent. Static-target interception accounts for
inherited ship velocity. Candidate occlusion scans run on acquisition/cycling;
retained tracking checks only its locked target. No physics tuning changed.
Full gate: 861 tests, coverage passed. Fresh-origin browser verified automatic
acquisition, T cycling and open/closed ring states with no console warnings/errors.
Focused tests verify off-axis auto-aim hits, lock retention/re-entry, occlusion,
range, destroyed-target release and calibrated tilted-plane projection.
No commit, PR, merge or deployment.

Release authorization, 23 October: Julien requested deploying this complete state
now, coordinating the changed game/demo paths with Netzy. This supersedes the
earlier deployment hold for this combined release. PR #9 carries the cleanup,
lighting, mouse control and weapon/targeting slices; subsequent tuning waits.

25 October continuation: shared engine audio loading/playback and a neutral demo;
Farwake gets Space Runner placeholder pulse/hit/destruction audio and session
volume control. The close front pair becomes a faster, smaller-round gatling
prototype within its existing useful-power budget. No ammo inventory is consumed.

Next proposed gameplay chain, from Julien: mining laser extracts asteroid feedstock
→ onboard refining yields metals → production fabricates ammunition. Existing
cargo and production capabilities should supply storage/recipes; resource yields,
collection, mining beam behavior and ammo consumption need their own bounded
contract before implementation. The chain is recorded, not implemented. Julien
will look for final sound samples later.

Validation: `npm run check` passes all 871 tests and the coverage gate. Native
browser audio demo confirms shared decoding, user-gesture unlock, four overlapping
voices and stop-all, with no console warnings/errors. Farwake launches, and its
session volume control updates from mute back to 50%. The embedded browser refuses
mouse capture; this is not a mouse-flight acceptance test. Subjective sound/mix
approval awaits Julien. No commit, PR or deployment.

25 October weapon/dashboard continuation: Julien authorized choosing the order
and implementing the display, group configuration and weapon-response changes.
The earlier gatling experiment is now an immediate rapid gun (no spool-up).
Mounts 3–4 are plasma cannons, 5–6 pulse lasers, and 7 a long-recharge heavy cannon.
Funded capacitors retain charge across trigger release/group switching. Physics,
propulsion and damper tuning are unchanged; recoil and new audio await later work.

The right physical dashboard now has systems button grids and a weapons page
using option B: independent membership in six overlapping fire groups. The group
being edited is the active firing group. Changes are session-only. Core/glow
projectiles, trails, flashes and impacts have four procedural signatures.

Validation: full `npm run check` passes 875 tests and coverage. Browser checks
verify the grid, group selection, adding/removing membership (HUD 1/1 → 2/2),
keyboard firing and no console warnings/errors on the fresh localhost origin.
The existing 127.0.0.1 embedded tab retained an older module; localhost loads the
current build. Mouse capture remains refused in the embedded browser. GPU cost
and subjective visual/audio acceptance are not established. No commit, PR or deploy.

25 October input investigation: Julien confirmed that disabling virtual
controllers restored desktop capture/steering. The existing preset selects
focus-only input whenever virtual controllers are enabled; no pointer-lock
binding is created in that configuration. C still changed modes, which helped
separate the toggle from the selected binding. The attempted helper and event
changes were reverted; input binding/toggle code matches release f7c316c. Future
settings UX should explain this interaction. The restored checkpoint passes the
full gate (875 tests); desktop recovery was confirmed by Julien.

First-version location scope is recorded in [FARWAKE-PRESENTATION.md](FARWAKE-PRESENTATION.md):
3D spaceflight, docking transition, illustrated station hub/character/shop scenes,
and a huge finite procedural production schematic. No asteroid surface exploration
or walkable landing. A separate exterior station study tests a huge procedural
rock with a tiny shallow docking facade; no hollow interior mesh is needed.
Station-study receipt: procedural rock and generated albedo/normal maps, shallow
360 × 120 m docking facade, sparse guidance lights and an 18 m ship-scale block.
Whole-body, approach and 2.5 km stand-off presets plus bounded orbit/zoom were
added to the review demos. Full gate: 878 tests and coverage passed. Browser
verified the three presets, locator toggle, normal-mapped exterior and no console
warnings/errors; the sampled view submits 34,008 triangles in 47 draw calls.
This is an isolated visual experiment, not a docking or surface simulation.

## 25 October: close docking entrance study

Implemented in the isolated asteroid-station demo: Bart’s open GLB facade,
actual rock aperture, entrance passage and a large cylindrical chamber with
placeholder procedural industrial wall textures, light bands and simple decks.
The camera remains outside, down to 300 m; no docking/collision/gameplay added.
The 388 × 96 m aperture and 1.8 km × 3 km chamber are visual trial dimensions.
Source GLB remains untouched; the documented derived asset bounds unsupported
HDR emission and removes unused image alpha. Native emissive-strength/HDR and
OPAQUE image-alpha handling remain engine capabilities to address separately.
See `games/farwake/assets/asteroid-station-v1/README.md` and
`docs/FARWAKE-PRESENTATION.md` for the asset and scope boundaries.

## 25 October: first playable station visit

Implemented the agreed bounded loop in Farwake: station exterior/contact and
windshield Map request → safe clearance → automatic approach/fade → placeholder
illustrated hub → departure to a safe exterior pose. Uses existing Rocket fixed
clock, retained scene navigation, asset leases and rendering lifecycle. Docking
rules and scene-transfer state belong to Farwake; no new engine subsystem.
The same ship is retained and its simulation pauses outside flight. Station
services, collision and station-time progression remain open; no content beyond
the placeholder hub is implied. Local browser verified request, arrival and
return to flight; 882 tests and the complete quality gate passed.

## 25 October: station field clearance correction

Reserve the placed station's conservative world bounds plus a 250 m buffer and
its front approach/departure corridor before building asteroid combat IDs and
navigation contacts. Remove any intersecting small rock by its complete world
bounds, not just its centre. Remaining rocks keep their seeded placement and
materials. This prevents swallowed rocks and hangar/approach obstructions; it is
static scene composition, not ship/station collision. Regression checks cover
interior, boundary-overlap, corridor and real chamber cases. Full gate: 885 tests.

## 25 October: moving dark bands on lit asteroid surfaces

Fixed in Rocket's shared material shader, not the textures. Float32-normalized
vectors can produce dot products slightly above one; the GGX Fresnel pow() then
receives a negative base and can yield NaN even for a very weak distant point
light. Bound BRDF cosines to their valid [0,1] interval, including the environment
Fresnel path. Restored all normal Farwake camera/lighting settings after diagnostic
isolation. Extended the neutral material demo's requested GPU pixel check with a
3.5 km surface and camera-adjacent light across three camera positions: old shader
fails 32/576 sampled pixels; corrected shader passes 0/576. Farwake browser image
also confirms the moving bands are gone with lighting and normal maps enabled.

## 25 October: station rock surface material

Farwake's station reuses the already-loaded Rock035 base colour, packed
roughness/occlusion and normal images from the small-asteroid family. A positive
UV scale of 16 increases the station's eight circumferential repeats to 128
(roughly several hundred metres per tile); geometry and triangle count stay the
same. Images are shared with the field, not decoded/uploaded as a separate
station texture set. The procedural material remains available for the isolated
station geometry study. Browser checked the new surface; no frame-rate benchmark
or claim of zero shading cost is implied.

## 25 October: procedural macro colour plus material detail fade

The fully tiled station material exposed oversized/repeated features. Restored
the procedural macro colour and normal map, then layered subtle, smaller-scale
Rock035 detail with a smooth per-fragment distance fade. Both Farwake and the
isolated station preview share the same art tuning. No geometry LOD or displacement.
Implemented as an opt-in Rocket GPU material feature, with validation, shared
immutable textures and explicit pipeline/texture-unit ownership. See
`docs/DETAIL-SURFACES.md`. Neutral GPU probes verify near/mid/far colour values;
headless tests cover invalid contracts, opt-in enforcement and upload reuse.

## 25 October: close-up rock scale correction

The first material-detail trial used the full Rock035 image as a tiny tile;
Julien correctly flagged that scale as wrong. Current trial uses UV scale 4
(kilometre-scale full-image patches, closer to the other scaled asteroid meshes),
colour strength 0.7 and normal strength 0.9. The distance fade and procedural
base remain. Added Rock detail on/off to the isolated station preview so the
same camera pose can compare the layer directly. These are visual tuning values,
not a promise that periodic mapping is globally non-repeating.

## 25 October: bounded distant-depth precision improvement

Station ridges and the small dock showed edge flicker at long range. The station
rock has no exact duplicate triangles. The flight camera unnecessarily used a
0.05 m near plane: fitted cockpit geometry starts beyond 1.4 m (in-view vertices
beyond 2.45 m at the checked default pose). Changed the flight near plane to 1 m,
leaving margin for cockpit response, and the exterior-only study from 2 m to 10 m.
At 15 km a conventional 24-bit depth buffer's approximate depth interval improves
from 268 m to 13.4 m for the flight camera. Far range, camera position, fitting and
geometry are unchanged. Browser checked intact cockpit and HUD. This is a cheap
precision improvement, not a claim that all thin/subpixel distant detail flicker
is solved. Broader depth-rendering changes are outside this bounded adjustment.

## 25 October: exterior pad landing sequence

Haven now uses Pad 02 for the playable docking trial. The original entrance and
cylinder remain as exterior scenery. Pad clearance, guided approach, settling,
synchronized ship/lift descent, hatch closure and hub transition are implemented.
Departure opens the hatch, raises the ship and clears the pad before returning
control. Pad assignment lights and shaft guide lights make the sequence readable.
One existing fixed clock owns the cinematic and lift progress; ship state is
retained and combat/input stay inactive outside flight. Current detailed trial
values and scope are in `FARWAKE-PRESENTATION.md`.

Next: Julien tests scale, pacing, sightlines and approach. Then use those findings
to design a shared terrace with multiple pads. Traffic, collisions, manual pad
capture and multiple-pad allocation remain open. No new PR or deployment.

## 25 October: architecture checkpoint before production gameplay

Grouped Farwake by application, ship, world, combat, station, input, crew and
presentation responsibilities. Cockpit rendering no longer constructs combat
authority or edits contacts. Docking application coordination moved out of main.
ShipMovement is now ShipSimulation, reflecting its existing systems pipeline;
flight tuning and scene pause behavior are unchanged. Domain-to-UI and engine-to-game
dependency restrictions are part of the normal lint gate.

See `games/farwake/ARCHITECTURE.md` for ownership and the upcoming mining/tractor/
production/ammunition/construction boundaries. Before asteroid production is
implemented, move Workshop clock ownership to one world/session host and choose
world-time behavior in production/room/station screens. Shared stock and item IDs
must remain in one Workshop authority rather than separate ship/asteroid ledgers.

## 25 October: session foundation

Implemented session ownership of ship, retained world, combat and world assets.
One ProductionRuntime advances Workshop after service gates; clock-free command
ports keep adapters out of scheduling. Stable asteroid records connect collision,
contacts and rendering independently of mesh order. Cockpit construction borrows
the world and can rebind its aim projection without another combat-world install.

Time now continues in rooms, docking and station screens. Menu/settings/hidden
pages pause the session. Physical docking remains cinematic and preserves its
pose while service/production time advances. No shore power or offline catch-up.

Headless acceptance covers two remote facilities plus onboard work on one clock,
power interruption, refused/successful stock transfer, view reparenting/rebinding,
stable identity, duplicate-tick rejection and committed observer errors. The
disposable session lab visualizes real two-site refining/fabricating plus onboard
production without cockpit/GPU assets. These are seeded proof facilities, not yet
a player-built settlement. See `games/farwake/FOUNDATION-PLAN.md`.

Next connected gameplay: Workshop recipe selection, then mining laser → tractor
collection → refinery → player-selected fabricator → parts/ammunition. Factory
placement/construction, transport, full saves and HOTAS remain separate slices.
