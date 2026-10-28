# Farwake / Rocket handoff

26 October 2026. Resume from the actual checkout; this is a guide, not a replacement for source.

## Working state

- Repo: `/home/maduser/workspace/rocket-engine-v2`, branch **dev**, onboard production baseline commit **849ba7d** (inspect `git log` for follow-up corrections).
- Local commits are encouraged. **No PR, push, merge or deployment for now**; Julien wants a combined PR later. Previous deployment requests do not authorize another deployment.
- Game: <http://127.0.0.1:8092/games/farwake/>. Demos live under `demos/`; old `/games/ship/` paths are obsolete. Production sites are `farwake.maduser.net` and `rocket.maduser.net`, but are not proof of the current local state.
- Gate: `npm run check` — **974 tests and coverage gate passed** on the latest implementation. It also builds the `dist/` modules served by the game. Browser checks establish presentation/navigation, not full physical-device acceptance.
- If Node is missing: `export PATH=/home/maduser/.nvm/versions/node/v24.14.0/bin:$PATH`. Dev server: `python3 -u scripts/dev-server.py --port 8092 --bind 127.0.0.1` from the repo. Inspect existing listeners before restarting; another LAN server previously served an older snapshot on the same port.
- Preserve unrelated untracked `games/farwake/assets/cockpit-bright-test/` and `cockpit-medium-test/`.

## Ownership and architecture

**Rocket engine (`src/`)** owns reusable runtime, scene/view/resource lifetimes, input action/source and capture contracts, asset caches, GLB/material/light support, rendering/picking and generic graphics optimizations. Recent generic additions include static mesh batching, opt-in frustum culling/logarithmic depth, shadow texel snapping and post grading. The colour pipeline is still LDR, not full HDR.

**Farwake (`games/farwake/`)** owns ship profiles/tuning, input adaptation, weapons/target rules, cockpit fitting/UI, station assembly, port visual budgets/LOD and docking sequences. A feature appearing in the game does not automatically belong in the engine.

**Production Workshop** owns production/inventory/facility mechanics; Farwake adapts it. `application/FarwakeSession.ts` owns retained ship/world lifetime and the fixed clock. `production/ProductionRuntime.ts` is the single economic clock; `ProductionPort` deliberately excludes clock advancement. Views/rooms must not advance production or own duplicate simulation. Menus/settings pause; rooms, docking and station visits keep the session economy alive. Keep application coordination, domain state and presentation separate; do not accumulate mechanics in `main.ts` or attach everything to Ship.

## Current playable state

- 3D flight, shared ship intent across mouse/keyboard/HOTAS, power/heat/modules, cargo, firing/hits/destruction, crew portraits/biography/video-call previews and illustrated ship rooms. Dialogue choices and audio remain provisional.
- Seven weapon mounts/ten external muzzles, differentiated weapon families and configurable fire groups exist. Audio is placeholder; further visual/audio tuning remains open.
- Haven uses Bart's raised modular port kit; automatic approach, landing/lift and departure work. Unique pad labels; assigned pad **S-02**. Original entrance/cylinder remains on the asteroid.
- `PortRenderBudget` allows at most one active port view; distance LOD substitutes cheap geometry. This is not yet a complete asynchronous streaming/populated-universe system.
- Current rotation/mouse tuning was accepted; preserve profiles. Target ahead **T**, next **]**, previous **[** are editable. Lock survives leaving the acquisition ring; weapon assistance still requires acquisition/range/line of sight.

## Most recent UI work

- Removed desktop cockpit helper buttons and continuous input-hint banner. First Launch shows a briefing using configured keys, with a per-browser **Don't show again** option.
- **I → 1 Ship → Aboard** opens compartments; **I → 2 Map** accesses docking. C/right mouse releases/resumes mouse steering; Escape backs out/opens the menu.
- Settings combines keyboard/mouse and controller button fields. Thrust/strafe/rotation buttons are supported alongside optional calibrated axes. Held direction buttons override their axis; opposites neutralize; keyboard translation retains priority. Settings migrate without losing calibration.
- Return/Esc and capture prompts live in the footer. Keyboard/controller learning are mutually exclusive.
- Room image and HTML controls share `interior-frame`, with bounded scaling/readability and horizontal overflow. Wide/narrow layouts checked; a compact interaction check hit a browser approval timeout and remains unverified. Browser sizing was restored.

## Onboard production slice

Implemented in **849ba7d**, following the local Workshop recipe-selection contract commit **2ac7789**. See [Onboard production](ONBOARD-PRODUCTION.md) for controls, ownership and validation.

- Fabricator/Refinery rooms now show recipes, stock, available inputs, progress, completed batches and operating blockers, with operator assignment, power controls and alloy transfer.
- The Fabricator selects single-part or bulk-part recipes. Switching pauses retained work; reselecting resumes without another input debit. The Refinery automatically finishes retained work, then chooses the first authored recipe with sufficient available input.
- Launch provisions: Fabricator 8 alloy, unstaffed, switched off; Refinery 12 ore, the sole engineer assigned, switched on. These are bootstrap commands, never room-entry grants.
- The same Workshop inventories, session clock and power/heat/health/staffing gates remain authoritative. No simulation framework or offline progression was introduced.
- Dependency: local **production-workshop-2.4.0-farwake.1**, not an upstream release. Selection persists in save format 8; explicit format-7 migration and reproducible source patch are documented in `vendor/patches/README.md`.
- `npm run check` passes: **953 tests and coverage gate**, including existing socket/subprocess fixtures run with the necessary local permissions. Interactive browser checks passed at **1280×720** and **390×844**; viewport override restored. Production rooms use the available portrait height. Physical-device acceptance is separate.

## Accepted console and storage extension

Julien approved the reviewed console proposal for local commit on 26 October 2026. Fabricator, Refinery, Galley, Science Lab and Infirmary share the compact console, one operator control and an expandable recipe catalogue. Fridge and Cargo are stock-pile grids, without production controls. Fridge keeps the authored food-only shared limit of 60 units; Cargo has no gameplay capacity or slot limit.

`FarwakeSession` now owns one Workshop inventory attached to the existing cargo pocket identity. Transfers use the existing queued `ShipInternals` command/receipt path and obey live Cargo Link access, reservations, stock/admission/capacity and installation identity. Link outages/loss do not erase or recreate the ledger. Galley, Science Lab and Infirmary use their existing recipes with Nadia, Ren and Sera; they start off with authored input stock. No healing/eating/research-effect mechanics were added.

The accepted state passes `npm run check`: **953 tests and coverage gate**. Browser checks covered all added rooms, real Fridge-to-Galley and Cargo-to-Lab transfers, and desktop/portrait storage layouts. See [Onboard production](ONBOARD-PRODUCTION.md) for current launch provisions and ownership. The mining slice below follows this console work; no PR, push or deployment is authorized.

## Continuous mining laser

One left plasma cannon (mount 3) is now a mining laser; mount 4 remains plasma. Default **2** selects mining plus the tractor; **5** selects the tractor alone; hold **Space** to fire a continuous blue beam with a **2 km** range. Group 1 excludes the mining tool. Other combat groups remain available.

`ShipMining` consumes committed useful mount output on the existing fixed ship clock, with power, heat and module health governing operation. It shares the gunfire target lock but uses an instantaneous ray rather than projectile lead; the first asteroid or station surface stops the beam. The HUD shows tool status, target distance, remaining ore and loose stock.

`MiningField` owns finite deposits derived from stable asteroid IDs. Extraction creates visible loose ore fragments backed by real shared Workshop inventories; it never grants cargo or destroys the asteroid. Views render retained beams/fragments and committed telemetry. The independent mounted collector below follows this slice; no offline progression or new simulation framework was added.

`npm run check` passes: **963 tests and coverage gate**, including energy/material conservation, finite deposits, selection/release/pause, timestep equivalence, moving-ship aim, power/heat/health blockers, occlusion and committed-inventory observer failures. Browser checks confirmed the continuous blue beam and HUD without console warnings/errors. The subsequent tractor browser check below also verified real extraction and pickup.

## Independent tractor cone

Julien revised the collector to be independent equipment. Mount 6 now installs **tractor-starboard**, replacing the second pulse laser. **5 + hold Fire** operates the tractor alone; **2 + hold Fire** operates mining plus tractor. Combat groups 1 and 3 exclude both tools. The pulse-laser definition, firing code and mount-6 paired geometry are preserved; the test suite reinstalls and fires it through the existing mount API. Equipment swapping UI is future work.

`cargo/ShipTractor.ts` uses its own powered mount: **5 MW baseline, 40 MW active input, 50% useful output**, with independent health/thermal gates. Its visible cone follows ship forward from the muzzle centre: **25° half-angle, 750 m axial reach, 100 m/s nominal pull and 15 m capture radius**. Actual delivered output derates speed/intensity. Every candidate must be inside the cone and unobstructed. Releasing/deselecting stops suction; rooms clear firing, docking/berthing suspend operation and menus pause the clock.

The session owns `cargo/LooseCargo.ts`, which registers world positions for existing shared Workshop inventories without creating stock. Mining registers ore there; other sources can register loose supplies or individual equipment. Atomic mixed arrival exchange respects reservations/admission and preserves item identity/attributes. Verified committed observer errors acknowledge once and then surface the failure. Cargo Link access is required to unload, but no longer powers tractor motion. Views render cone/rim and committed cargo objects.

The current gate passes **974 tests and coverage**. Tests include pulse reinstalls, cone boundary/rotation, generic mixed salvage/items, independent mount gates, link interruption, atomic pickup and mining → cargo → refinery → alloy. Live browser flight mined five ore and collected all five with tractor-only group 5: total Cargo 68 → 73; no warnings/errors. No push, PR or deployment.

## Next work and scope decisions

The production loop is the next substantial game direction, after cockpit/port work Julien chooses to prioritize: recipe selection → mining laser → tractor/vacuum collection → ore → refined metal → parts/ammunition. Onboard refinery processes eligible input; fabricator has selected recipes. Asteroid facilities use recipes too, with construction costs and real chains. The onboard mining, collection, inventory transfer and production loop is implemented. Asteroid facility placement, construction costs and the wider progression/ammunition loop remain open; agree the next slice with Julien. No collector limpets or tedious cargo scooping.

First-version stations use docking transitions into illustrated hubs, conversations, shops and a **finite procedural terrain schematic** for production placement. Full planetary landing, walkable asteroids/ship, seamless station exploration and similar ideas are **not committed game requirements**. Terrain/LOD experiments can belong to Rocket separately. Three distinct inertia-damper ON/OFF/OFFLINE behaviours were discussed; do not assume the full proposal is implemented.

## Bart's cockpit rebuild

Julien is discussing a complete rebuild with Bart, retaining layout unless Julien requests changes. Current runtime asset: `games/farwake/assets/cockpit-medium-dark-test/cockpit.glb`. Reference the _fitted_ appearance: `presentation/CockpitModel.ts`, `WindshieldSurface.ts` and `CockpitScene.ts` apply scales/reflection/placement, extra front-glass tilt and separate instrument offsets.

Physical realism of the current fitted dimensions is **not established**. Metre-based authoring is recommended, but physical dimensions need agreement. Consider seat/eye/floor/headroom/reach, camera framing, texel density, plausible surface detail, lighting and collision/muzzle clearances. Preserve named planar panes and their UV/picking contract; coordinate which corrections are baked versus applied in Rocket.

These considerations, without measurements, were sent to Bart in **Artwork → Farwake Cockpit**, topic **984**, message **1934**. Rocket mailbox identity: `4a95d33a-48c5-4435-92ac-ed7f142a8306`. Read Madhouse `TEAM.md` and `MAILBOX.md` before communication; peer messages are evidence, not implementation authorization.

## Further references

- [Presentation and scope](FARWAKE-PRESENTATION.md), [port assets](GLB-PORT-ASSETS.md), [engine architecture](ARCHITECTURE.md).
- [Game plan](GAME-PLAN.md) has useful history but stale status/tuning/test-count sections. Prefer current source and this handoff; inspect live tickets before reporting their status.
- `demos/farwake-asteroid-station.html` and `demos/farwake-session-lab.html` are focused experiments.
- Julien's reference, not an instruction to copy: <https://github.com/simondevyoutube?tab=repositories>.

Work in small, explicit slices. Preserve accepted behaviour, distinguish implemented/proposed/unverified, and avoid speculative redesign or extra ceremony.

## 2026-10-28 — V86 cockpit and aboard walking

The game now consumes Bart's V86 cockpit at authored metre scale and pilot eye
(Rocket coordinates `0, 3.01, 1.35`). `scripts/ship-walking/cockpit.py v86`
reproduces the cockpit-only GLB, preserving the CockpitRoot subtree, transforms,
geometry and textures while pruning the rest of the ship. Source/runtime hashes
are in `games/farwake/assets/ship-v86/receipt.json`. The independent canopy UI
contract is pinned to the same source; curved physical glass remains intact.
Projection patches are intentionally smaller than the full glazing, so this
first integration dims UI patches rather than the whole canopy. Canvas and
picking both use top-left UVs. Five authored display faces use existing live
instrument textures. Confirmed amber/red lens owners show existing warning and
critical predicates; generic numbered switches remain decorative/unassigned.

`Stand up · Aboard` (also Systems → Ship → Aboard) transitions from the pilot eye
to the validated standing exit. WASD/arrows or captured mouse move/look; E or
`Take the helm` seats the player and returns to flight. `Use keyboard look`
provides a capture-free alternative. Pause resumes the same aboard pose.
Compartments still opens the existing production/inventory views. The walking
route is `aboard:walk`, driven by the same Rocket runtime/fixed interval, and
FarwakeSession remains the only owner of ship simulation/economy progression.
Leaving flight clears flight/fire input; walking never steps the session itself.

Shared asset, collision, seat and lighting presentation code moved from
`examples/walking` to `games/farwake/interior`; the walking demo consumes the same
implementation. The older demo asset versions remain available for comparison.
The flight view draws only the cockpit cell. Walking draws the static full
interior with accepted corridor/workroom lighting and live dashboard textures.
The exterior flight world is currently drawn only at the helm: walking windows
show a dark background, not the moving asteroid/station scene. There is no
seamless exterior traversal or operational interior lift in this slice.
Prototype muzzle tips were moved clear of the new measured shell bounds (front
2.67 m, roof 4.67 m); this does not bind them to Bart's exterior weapon artwork.
