# Session foundation execution plan

Approved direction: Julien's 25 October module/connection sketch and instruction
to plan and execute. Preserve flight tuning and existing docking choreography.

1. Retain asteroid records with stable IDs. Navigation, collision, depletion and
   rendering reference one identity map; render order is not identity.
2. Load and own world assets at session composition. Cockpit views borrow them;
   combat binds once to the session world. Rebuilding a view preserves world state.
3. Give the session one Workshop authority and one production advance. Ship/site
   adapters supply conditions and receive committed readings; they own no clocks.
4. Run gameplay time in flight, rooms, docking and station screens. Explicit menus,
   settings and hidden pages pause gameplay. No offline catch-up or private timers.
5. Prove two remote production sites plus onboard production advance exactly once,
   retained view/world identity, stock conservation and interrupted power/staffing.
6. Run the complete quality gate and browser regressions; commit locally on dev.

This delivery establishes ownership and communication for the survival loop.
Mining/tractor equipment, selectable fabricator recipes, factory placement UI,
transport gameplay and full game saves remain subsequent feature slices, using
these boundaries. It does not promise those features are implemented by this plan.

## Execution receipt

Implemented the six foundation steps. The complete gate passes 898 tests. Existing flight tuning and docking geometry/timing are unchanged.

Acceptance covers a single session/Workshop clock across onboard work and two
remote sites; active-batch power interruption; refused and successful stock
transfers; committed observer errors without replay; duplicate fixed-step refusal;
world identity through mesh reorder/population growth; view geometry reparenting
and aim rebinding; one-time world-lease disposal. Browser inspection confirmed
three-location progress, global pause, screen switching, local power loss/recovery,
game startup, docking/departure and room visits. No persistent saves or player-built sites claimed.

## Agreed next order

1. Integrate Julien's X-55 HOTAS using the existing input-source contract. The
   configuration/calibration slice is implemented; physical flight acceptance is pending.
2. Integrate Bart's composable station ports after delivery and inspection.
3. Resume the survival loop: recipe selection, mining laser, tractor collection,
   refinery output and fabrication of parts/ammunition. Keep remote sites under
   the same session production authority.

Port integration receipt: the temporary pad is replaced by Bart's complete modular
surface port in the game and station study. Eight pads, all eight terrain shafts,
32 floodlights plus four reactor lights, one assigned 100 m lift and its blast
doors are integrated. Docking → hub → departure was browser-checked. Standard GLB
light/emission, texture-alpha and tangent import paths belong to the engine; port
layout, assignment and motion belong to Farwake. The full gate passes 915 tests.
The next gameplay slice remains recipe selection and the mining/collection loop.
