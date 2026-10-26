# Original ship weapon reference

Julien supplied this reference on 22 October 2026 for the later weapons slice.
The original ship had seven mount slots; three mounts were double-muzzled.
A mount slot is not a muzzle count. This image is reference material, not a
new firing implementation or a confirmed 3D hardpoint calibration.

![Original ship and numbered mounts](references/farwake-original-seven-mounts.png)

Resolve exact muzzle positions, grouping and firing behaviour during ticket #8.

## Current muzzle layout

Julien's revised placement uses a tight single pair just outside the cockpit
walls and farther forward; an intermediate single pair; widely spaced outer
upper/lower doubles with a 2.5 m vertical separation; and a roof-mounted
double with 2.4 m between barrels. The tips sit forward of the current cockpit mesh, including clearance
for its cosmetic sway and tracer width. A hull mesh is not required to establish
these ship-local positions. Hardpoint positions and paired-volley energy splits are preserved.
Current firing types (26 October, provisional tuning):

| Mounts | Type                   | Nominal funded cadence    | Visual signature             |
| ------ | ---------------------- | ------------------------- | ---------------------------- |
| 1–2    | Rapid gun, no spool-up | 24 rounds/s each          | Short warm tracers           |
| 3      | Mining laser           | Continuous funded output  | Steady blue beam             |
| 4      | Plasma cannon          | 4 rounds/s                | Broad violet core/glow       |
| 5      | Pulse laser            | 8 paired volleys/s        | Narrow red streaks           |
| 6      | Tractor beam           | Continuous funded output  | Translucent forward cone     |
| 7      | Heavy cannon           | One paired volley per 2 s | Heavy amber projectile/trail |

The four projectile families share 2400 m/s speed, 2.5 s flight life and the same aiming
solution. Each installation retains its existing 50 MW useful-output budget;
round energy sets recharge time. Capacitors charge while enabled, retain charge
across release/group changes, and cannot fire when switched off, failed or
unpowered. A charged rapid gun fires on the next fixed trigger step. No mechanical
spool-up, ammunition consumption or heavy recoil is implemented. Long-range specializations remain open.

Tracers grow only over distance already travelled, up to their weapon-specific maximum length (16/40/68/85 m). They no longer spawn a full backward tail through the cabin.

## Continuous mining tool

The left plasma installation is replaced by `mining-port` on mount 3, using the existing mining-laser module profile: 5 MW baseline, 100 MW active input and 50 MW nominal useful output. It has no capacitor. Group 2 contains this mount plus the independent tractor on mount 6; the normal combat groups exclude both tools. Group 5 is tractor-only. Other fire groups and the physical muzzle positions remain available for configuration in the dashboard.

`ShipMining` runs after the committed ship/mount interval and shared target lock. The instantaneous beam uses actual current delivered joules rather than projectile cadence, velocity inheritance or lead. It stops at its first traced surface or 2,000 m range. The renderer keeps the same blue core/glow meshes alive across frames, from the external muzzle to the committed endpoint; contact and loose ore have retained scene geometry. It introduces no independent timer, resource ledger or render-time extraction.

`MiningField` belongs to the session. Ore potential is deterministic per stable asteroid ID (12–24 units in this first profile), and 100 MJ of work extracts one unit. Partial work remains on that asteroid. Extracted ore lives in Workshop fragment inventories attached to fragment identities; its position is world state. Depletion does not destroy the asteroid. Station geometry and nearer asteroids occlude the beam. Creating fragment stock reconciles verified post-commit reporting failures once and never adopts an existing inventory ID.

Release, deselection, switch-off, missing useful power, failed health or thermal shutdown stops the beam. Limited useful power/condition proportionally reduces work and intensity. Rooms clear firing; pause has no progression or catch-up. Mining grants no direct Cargo credit. The separate mounted collector below transfers loose stock only on arrival. Free fragment drift and asteroid facilities remain open.

Validation: `npm run check` and focused mining tests cover finite extraction, conserved real fragment stock, work at different fixed rates, no idle charging/free shot, instantaneous aiming while moving, range/occlusion, module gates, pause, depletion, stable IDs, observer failures and retained beam geometry. Browser checks establish local appearance and input behavior, not physical-device acceptance.

## Independent tractor mount

Mount 6 replaces the second pulse installation with `tractor-starboard` / `tractor-beam`: 5 MW baseline, 40 MW active input, 50% useful output, and its own existing module health/thermal lifecycle. **5 + hold Fire** runs the tractor alone; **2 + hold Fire** runs mining and tractor together. It is excluded from combat groups 1 and 3. There is no capacitor or idle collection. The pulse-laser equipment definition, projectile behavior, visuals and paired mount-6 muzzle coordinates are retained; a test reinstalls a pulse laser with a fresh installation identity and fires it. No equipment swapping UI is added.

`ShipTractor` uses committed mount output on the existing ship clock. The cone originates at the installed hardpoint's muzzle centre and follows ship forward, with **25° half-angle**, **750 m axial reach**, **100 m/s nominal pull speed** and **15 m capture radius**. All candidates must be forward and within the cone side surface, including near the intake. Each candidate has a first-surface obstruction trace. Speed and visible intensity scale with actual useful output. Switch-off, faults, release or deselection stop the cone. Views render a retained translucent cone and end rim rather than per-target beams.

The session owns `LooseCargo`: world positions and references to existing Workshop inventories. Mining registers its ore fragments there; other loot sources can register arbitrary bulk or individual-item cargo without depending on mining. Registration creates no goods. Arrival uses one atomic mixed exchange for every available bulk good and unreserved selected item, preserving item IDs and attributes. Reservations and refused destination admission retain source stock. A verified post-commit reporting failure acknowledges pickup once, then raises the error. Cargo Link access gates unloading; its health/power does not fund tractor motion. Paused sessions do not advance; non-piloted views clear firing and docking/berthing suspend operation.

The HUD has a separate tractor/range/total-cargo line. Cargo-to-Refinery remains the existing room command boundary. `npm run check` passes **974 tests and coverage**. Tests cover cone boundaries and rotation, mount output/health/heat, release/selection, swapped pulse firing, mixed cargo/item reservations and identity, observer failures, occlusion and the complete mined-ore-to-alloy chain. Browser flight mined five units, then collected all five with group 5 alone: total Cargo 68 → 73, without browser warnings/errors. Physical-device acceptance remains separate.
