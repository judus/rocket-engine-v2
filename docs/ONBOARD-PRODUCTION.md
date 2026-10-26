# Onboard production

Implemented on `dev`, 26 October 2026. This slice covers all five production rooms and Fridge/Cargo inventories, using the existing session, Workshop inventories and economic clock.

## Player controls

Open Systems → Ship → Aboard, then Fabricator or Refinery. The panels show recipe inputs/output and base duration, available input stock, retained batch progress, completed batches, current stock, module condition/temperature/power and operating blockers. Select an operator or switch the machine on/off. Alloy can be transferred one unit at a time from the Refinery inventory to the Fabricator inventory through the same panel in either room.

The Fabricator offers a single part (2 alloy → 1 part, 3 seconds) or a bulk batch (5 alloy → 3 parts, 8 seconds). Only the selected recipe operates. Switching recipes pauses the old batch with its consumed inputs and progress retained. Reselecting resumes it; Pause all recipes retains every batch. A machine switch-off, failed health, thermal shutdown, insufficient funded power or missing operator also prevents work. Output storage must have space. Base durations are modified by the existing operator/health productivity rules.

The Refinery is automatic. It finishes retained work first, otherwise selects the first recipe in the facility's authored recipe order for which every input is available. No eligible inputs means no selected job or reservation. The current profile defines 2 ore → 1 alloy in 4 seconds. Switching the Refinery on and assigning an operator still governs automatic processing; automatic does not bypass operating gates.

The current ship starts with 8 alloy in the Fabricator and 12 ore in the Refinery. There is one engineer, initially assigned to the Refinery; the Fabricator starts unstaffed. The Refinery starts on, the Fabricator off. Unassign the engineer before assigning them to another installation. These provisions are explicit application bootstrap commands, applied at launch rather than on room entry. They provide a playable starting stock before mining and collection are implemented. Material transfers never mint replacement stock. CargoLink remains a pocket reference, not another inventory ledger.

## Room consoles and storage

The reviewed compact console extends to Galley (Nadia), Science Lab (Ren) and Infirmary (Sera), using their existing Workshop recipes. Their launch inputs are respectively 8 food ingredients, 3 machine parts and 8 medical supplies. The operators are assigned at launch; these three machines start switched off. The same power/heat/health/staffing gates and session clock apply. These recipes make meals, science points and health packs; crew healing, eating and additional research effects are outside this UI slice.

All five consoles share machine status/power, one operator control, the selected recipe/progress/Hold, materials and routes. The recipe catalogue opens on request; larger catalogues offer search. Operator reassignment explicitly releases the previous station through the existing queued commands. The source retains one engineer.

Fridge and Cargo use inventory grids without production controls. Fridge preserves its authored shared capacity of 60 units and accepts ingredients/meals only; it starts with 8 ingredients and 4 meals. Cargo is one Workshop inventory owned by `FarwakeSession`, attached to the existing pocket identity. It has no gameplay capacity or slot limit (counts retain Workshop's safe-integer representation). Starting cargo is 24 ore, 12 alloy, 16 ingredients, 12 medical supplies and 4 parts. Science points remain research currency rather than physical cargo.

Select a pile, choose a destination and send one or all available units. Transfers share the existing `ShipInternals` command/receipt path and Workshop's atomic stock operation. They respect admission, capacity, reservations, installation identity and live Cargo Link access. Link interruptions/loss block cargo transfers without recreating or erasing the pocket's ledger. Room entry never grants stock.

The extension's `npm run check` passes with 953 tests and the coverage gate, including all three added production recipes, finite Fridge admission, large Cargo quantities, actual transfers, outage/recovery/loss, room transitions and pause. Julien approved the console and inventory extension for local commit on 26 October 2026.

## Ownership

- `ShipInternals` queues selection, operator, power and stock commands and rejects stale installation targets. The refinery policy runs there before Workshop advances.
- `OnboardProduction` adapts installed machines into room commands/readings. It owns no stock or timer.
- `ProductionPanel` issues game commands and displays committed readings. `ShipInteriors` owns presentation only.
- `FarwakeSession` continues to advance the single economy after ship operating gates. Rooms, docking and station visits keep it running; menus, settings and hidden documents pause it without catch-up.

The pinned dependency is the local `production-workshop-2.4.0-farwake.1` build. Its recipe-selection command retains Workshop-owned jobs instead of recreating facilities or emulating batch work in the game. Source patch, build provenance and format-7-to-8 migration instructions are in [vendor/patches/README.md](../vendor/patches/README.md). It is not an upstream Workshop release. No persisted world is loaded by Farwake yet.

## Validation and limits

`npm run check`: 953 tests and the existing coverage gate passed, including consumption/output, recipe switching, retained/pending output, explicit refinery eligibility order, stock arrival, command boundaries, operating gates, transfers, room/session lifetime and pause without catch-up. The check includes typecheck, lint and formatting. Existing infrastructure fixtures need local sockets and subprocess permissions.

Browser checks at 1280×720 and 390×844 confirmed cockpit-to-room navigation, recipe controls, bulk fabrication and missing inputs, operator block/resume, automatic refining, stock transfer, room transitions and readable portrait layout. These establish local browser behavior, not physical-device acceptance.

Mining lasers, tractor collection, asteroid facility placement, offline progression and weapon ammunition consumption are outside this slice. No PR, push or deployment.
