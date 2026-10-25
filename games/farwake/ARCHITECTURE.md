# Farwake architecture

Current implementation: 25 October 2026. This describes the game, not a proposed
replacement engine. Preserve the tuned flight behavior and existing scene lifecycle.

## Source map and dependency direction

| Folder                                          | Responsibility                                                                                                                                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `main.ts`                                       | Browser entry, runtime/lifetime, scene registration, DOM and input wiring. No recipes, extraction, construction, ammo accounting or world rules.                                                                                           |
| `application/`                                  | Load/validate content, compose assets into a retained world and views, coordinate domain operations and scene transitions. `DockingFlow` handles the control handoff; `CockpitView` owns asset leases and the GPU presentation lifetime.   |
| `ship/`                                         | Intrinsic ship state and capabilities: body, control intent, powered equipment, thermal/damage state, mounts and onboard production adapter. `Ship` assembles these; `ShipSimulation` runs their ordered fixed step and commits telemetry. |
| `world/`                                        | Retained asteroid/contact state, static collision adapter and station clearance composition. `FlightWorld` owns combat/contact setup; drawing does not create, reset or damage targets.                                                    |
| `combat/`                                       | Firing, targeting and weapon definitions. `CombatWorld` is the query/damage port; it does not import asteroid geometry or cockpit code.                                                                                                    |
| `stations/`                                     | Docking clearance and cinematic pose/progress rules. No DOM or scene navigation.                                                                                                                                                           |
| `input/`                                        | `FlightInput` maps device actions/deflection into ship intent. Devices do not own physics or directly change pose.                                                                                                                         |
| `crew/`                                         | Validated character definitions and biography visibility/pagination rules.                                                                                                                                                                 |
| `settings/`                                     | Validated control-independent video preferences and storage migration. Control preferences live with input.                                                                                                                                |
| `presentation/`                                 | Cockpit panels, HUD, menus, calls, room scenes and audio consumers. View callbacks issue explicit commands to known collaborators.                                                                                                         |
| `visuals/`                                      | Mesh factories, fitted cockpit geometry, material/lighting helpers and effects. No production, stock or construction authority.                                                                                                            |
| `profiles/`, `ships/`, `characters/`, `assets/` | Authored definitions and assets. Runtime state does not get written back into definitions.                                                                                                                                                 |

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

## Clock and persistence boundary to settle before asteroid production

**Current behavior is preserved:** ShipInternals advances the onboard Workshop
instance within the ship's fixed step. Flight scene suspension pauses it, including
room visits, docking, station visits and menus. The adapter conservatively retains
failed power/staffing intervals until Workshop crosses its fractional tick boundary.

Before introducing asteroid production, lift that advance into one world/session
production host, after all active sites have supplied their conditions. One
shared Workshop authority should own ship and settlement inventories in that
session so transfers retain identity. Existing Workshop cross-simulation identity
transfer is not available. Ship and settlement adapters must not each advance that
shared simulation. Preserve the fractional-tick service gate and observer receipts.

The game must explicitly choose when world time runs while viewing rooms, station
services and production screens. A menu/navigation change is not an implicit world
clock policy. Do not add private timers or silently enable offline progression.

Persistence must save Workshop state and the game's world/placement/transport
state together, with stable IDs connecting them. Meshes, transient effects and
asset leases are reconstructed views. Docking currently retains the same Ship and
Workshop instance; full game save/restore is not implemented by this refactor.

## Validation boundary

The normal `npm run check` gate includes typing, dependency lint rules, formatting,
tests and engine coverage. Focused tests cover world destruction/contact updates
without any cockpit, and docking coordination/control release without DOM/GPU or
a second simulation clock. Input tests cover capture loss, released mouse with
keyboard flight retained, and disabled firing. Existing flight, power, production and presentation
checks remain the regression baseline. Browser checks cover game assets, controls,
docking/departure and the station study after module relocation.
