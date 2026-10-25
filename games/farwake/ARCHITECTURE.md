# Farwake architecture

Current implementation: 25 October 2026. This describes the game, not a proposed
replacement engine. Preserve the tuned flight behavior. Session time is explicit and independent of presentation scenes.

## Source map and dependency direction

| Folder                                          | Responsibility                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.ts`                                       | Browser entry, runtime/lifetime, scene registration, DOM and input wiring. No recipes, extraction, construction, ammo accounting or world rules.                                                                                                                                                                                         |
| `application/`                                  | Load/validate content, compose assets into a retained world and views, coordinate domain operations and scene transitions. `DockingFlow` handles the control handoff; `CockpitView` owns cockpit asset leases and the GPU presentation lifetime. `loadSessionWorld` supplies the retained session world and its independent asset lease. |
| `ship/`                                         | Intrinsic ship state and capabilities: body, control intent, powered equipment, thermal/damage state, mounts and onboard production adapter. `Ship` assembles these; `ShipSimulation` runs their ordered fixed step and commits telemetry.                                                                                               |
| `world/`                                        | Retained asteroid/contact state, static collision adapter and station clearance composition. `FlightWorld` owns stable asteroid records and combat/contact setup; drawing does not create, reset or damage targets.                                                                                                                      |
| `combat/`                                       | Firing, targeting and weapon definitions. `CombatWorld` is the query/damage port; it does not import asteroid geometry or cockpit code.                                                                                                                                                                                                  |
| `stations/`                                     | Docking clearance and cinematic pose/progress rules. No DOM or scene navigation.                                                                                                                                                                                                                                                         |
| `input/`                                        | `FlightInput` maps device actions/deflection into ship intent. Devices do not own physics or directly change pose.                                                                                                                                                                                                                       |
| `crew/`                                         | Validated character definitions and biography visibility/pagination rules.                                                                                                                                                                                                                                                               |
| `settings/`                                     | Validated control-independent video preferences and storage migration. Control preferences live with input.                                                                                                                                                                                                                              |
| `presentation/`                                 | Cockpit panels, HUD, menus, calls, room scenes and audio consumers. View callbacks issue explicit commands to known collaborators.                                                                                                                                                                                                       |
| `visuals/`                                      | Mesh factories, fitted cockpit geometry, material/lighting helpers and effects. No production, stock or construction authority.                                                                                                                                                                                                          |
| `profiles/`, `ships/`, `characters/`, `assets/` | Authored definitions and assets. Runtime state does not get written back into definitions.                                                                                                                                                                                                                                               |

Rocket `src/` cannot import game code. Ship, combat, world, station and crew
modules cannot import presentation, visual factories, application orchestration,
settings or input. ESLint enforces those directions and excludes DOM/global timer
access in those state/rule folders. Shared engine math, nodes and behavior contracts
remain usable; this is not a ban on the engine's existing composition model.

`InternalProfiles` owns onboard definition validation. `ShipInternals` owns the
runtime bridge to Workshop. `ShipSimulation` is the existing systems coordinator,
renamed from ShipMovement because it covers power, thermal state and onboard
production as well as motion. `Ship.simulation` is its only public reference;
consumers were migrated together, without legacy aliases.

## Authority and communication

- ShipBody owns ship pose and velocities. ShipControl accepts controller intent;
  explicit cinematic relocation is a separate application operation.
- ShipPowerPlant/PowerLedger own the one ship energy budget. A funded tool consumes
  its delivered output; extraction or graphics must not charge the same action twice.
- Production Workshop owns inventories, reservations, recipe work, produced item
  identities and construction orders. Its observer callbacks can throw after a
  committed mutation; preserve the existing receipt/reconciliation behavior.
- World state owns asteroid integrity and contact liveness. Static mesh geometry
  supplies collision data once; hiding a mesh does not kill an asteroid. The cockpit
  reads that state to hide destroyed geometry. A view rebuild must borrow the
  existing world rather than create a replacement world as a side effect.
- UI and renderers read committed snapshots. Small explicit callbacks/ports connect
  state owners. No service locator, global mutable game singleton, generic command
  bus or extra timer is required for the current game.

## Ownership of the next production loop

These are placement/dependency decisions for upcoming work, not implemented systems:

| Piece                                      | Owner and connection                                                                                                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mining laser                               | Ship-mounted powered tool; extraction targets a world resource ID through a world operation. Weapon presentation must not create cargo directly.                                                 |
| Loose ore / tractor collection             | World-owned pickups and collection rules; a cargo adapter performs an atomic Workshop deposit/transfer before removing the world quantity. Capacity/refusal leaves uncollected ore in the world. |
| Ship cargo and refinery/fabricator buffers | Workshop inventories attached to stable object IDs. ShipCargo's current powered cargo-link state is not an alternative material ledger.                                                          |
| Refinery                                   | Workshop recipes plus an automatic supported-input selection policy. Ship adapter supplies power, heat and staffing conditions.                                                                  |
| Fabricator                                 | Workshop recipe-selection contract plus explicit player commands; UI shows authoritative inputs, progress and blockers.                                                                          |
| Ammunition                                 | Workshop-owned stock, consumed through an explicit firing/inventory adapter. Visual bolts and sounds do not own an ammo counter.                                                                 |
| Asteroid facilities                        | World/settlement-owned production sites, not Ship children. Terrain/placement validates location; Workshop reserves costs and completes construction.                                            |
| Transport links                            | Game-owned connectivity/travel scheduling using Workshop reservations and deliveries; schematic presentation reads that topology.                                                                |

Start with the ship mining → collection → refining → parts/ammunition loop. Add a
settlement site only after its placement and construction policies are explicit.
Reuse Workshop and resource/recipe IDs across both; do not fork the production model.

## Implemented session and economic clock

`FarwakeSession` owns the Ship, optional-view aiming calibration, one combat world
binding, the retained FlightWorld, its world-asset lease and ProductionRuntime.
The application loads world geometry independently of cockpit construction.
Cockpit recreation borrows these owners and updates only its aiming projection;
it does not reset integrity, contacts, selection or bind combat a second time.

`ProductionRuntime` alone advances Workshop after the ship's service conditions
have been supplied. Ship and site consumers receive a `ProductionPort` with inventory,
facility and inspection operations but without `advance` or `advanceTicks`.
ShipInternals retains failed power/staffing intervals until the host confirms a
committed Workshop tick. The host settles participants even after an observer
reports an error on committed work; it surfaces errors without retrying production.
One session fixed tick is admitted at most once. There is no independent site timer.

Economic time and the existing ship systems advance in flight, ship rooms,
docking and station screens. Unpiloted flight has no pilot/firing input. During
cinematic/berthed modes the physical pose is held or supplied by the docking
sequence while power, thermal state, damage and production continue. No shore
power is invented. Explicit menu/settings screens and hidden pages pause the
session without offline catch-up. Docking remains cinematic, not physical guidance.

Generated asteroid IDs are assigned before field clearance from the generation
namespace/seed and authored generation name. Collision, navigation and visibility
use those explicit records. Mesh child order is no longer independently turned
into identity. Persistent generation/content migrations still need a save contract.
The application explicitly selects which asteroid IDs become navigation contacts.

`examples/ship/StandaloneShip` is a one-ship laboratory/test host for the same
ProductionRuntime. It is not the game's session owner and is not a legacy branch
inside Ship. Existing testbeds were migrated to that explicit host.

The disposable `demos/farwake-session-lab.html` inspection page runs actual Workshop
jobs at two remote sites plus the onboard fabricator without a cockpit/GPU. It
shows screen-independent progress, session pause and one site's power interruption.
Seeded resources and shared local site storage are lab conditions, not mining,
construction or transport gameplay.

Persistence must save Workshop state and the game's world/placement/transport
state together, with stable IDs connecting them. Meshes, transient effects and
asset leases are reconstructed views. Full game save/restore is not implemented by this foundation.

## Validation boundary

The normal `npm run check` gate includes typing, dependency lint rules, formatting,
tests and engine coverage. Focused tests cover world destruction/contact updates
without any cockpit, and docking coordination/control release without DOM/GPU or
a second simulation clock. Input tests cover capture loss, released mouse with
keyboard flight retained, and disabled firing. Existing flight, power, production and presentation
checks remain the regression baseline. Browser checks cover game assets, controls,
docking/departure and the station study after module relocation.

## Physical controllers

`input/HotasInput` polls the browser Gamepad API before the existing Input service
and contributes through one independent ActionSource. The engine's action/source
contract is reused; controller discovery, calibration and Farwake bindings remain
in the game. `presentation/HotasPanel` owns configuration UI and learning only.
Neither the ship nor combat knows which physical device supplied an intent.

HOTAS settings use a separate validated `rocket.farwake.hotas.v1` storage record;
existing keyboard/mouse preferences are untouched. Bindings identify a device by
browser ID plus preferred slot, allowing a unique matching device to reconnect at
a different slot but refusing ambiguous replacements. Invalid samples are neutral.
Keyboard translation overrides HOTAS translation while held; rotational commands
sum through the clamped FlightInput path. No flight tuning changes are involved.

Menu/settings, hidden pages and window focus loss clear this source. Held buttons
must be released before resuming; absolute throttle must return to idle after a
pause or reconnect. Other sources retain their own state. UI live values continue
while settings pause the simulation. Calibration covers stick centres, inversion,
deadzone and throttle endpoints. The full gate covers normalization, persisted
validation, source composition, reconnect and rearming; physical mapping and flight
feel require Julien's hardware test.

## Modular surface port

`visuals/PortKit` acquires the runtime kit through session-owned WebGLAssets and
assembles independent tile roots from the authored layout. The CPU importer owns
standard GLB lights, emission, transparency and generated tangent frames; game
code owns signal roles and moving named parts. The renderer accepts explicit
bounded light groups. See `docs/GLB-PORT-ASSETS.md` for the supported subset.

`stations/PortDefinition` supplies the assigned pad identity, placement and
100 m travel used by both docking and scenery. `AsteroidStation` cuts all eight
shaft apertures, including quarter-turned rectangular openings, into the rock.
The old procedural LiftPort implementation is removed. The existing cinematic
still owns one clock and retains ship resources. No station production, defenses,
traffic or additional landing selection is implied by these render assets.
