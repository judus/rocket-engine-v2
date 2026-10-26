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
| 5–6    | Pulse laser            | 8 paired volleys/s each   | Narrow red streaks           |
| 7      | Heavy cannon           | One paired volley per 2 s | Heavy amber projectile/trail |

The four projectile families share 2400 m/s speed, 2.5 s flight life and the same aiming
solution. Each installation retains its existing 50 MW useful-output budget;
round energy sets recharge time. Capacitors charge while enabled, retain charge
across release/group changes, and cannot fire when switched off, failed or
unpowered. A charged rapid gun fires on the next fixed trigger step. No mechanical
spool-up, ammunition consumption or heavy recoil is implemented. Long-range specializations remain open.

Tracers grow only over distance already travelled, up to their weapon-specific maximum length (16/40/68/85 m). They no longer spawn a full backward tail through the cabin.

## Continuous mining tool

The left plasma installation is replaced by `mining-port` on mount 3, using the existing mining-laser module profile: 5 MW baseline, 100 MW active input and 50 MW nominal useful output. It has no capacitor. Group 2 contains only this mount; the normal combat group excludes it. Other fire groups and the physical muzzle positions remain available for configuration in the dashboard.

`ShipMining` runs after the committed ship/mount interval and shared target lock. The instantaneous beam uses actual current delivered joules rather than projectile cadence, velocity inheritance or lead. It stops at its first traced surface or 2,000 m range. The renderer keeps the same blue core/glow meshes alive across frames, from the external muzzle to the committed endpoint; contact and loose ore have retained scene geometry. It introduces no independent timer, resource ledger or render-time extraction.

`MiningField` belongs to the session. Ore potential is deterministic per stable asteroid ID (12–24 units in this first profile), and 100 MJ of work extracts one unit. Partial work remains on that asteroid. Extracted ore lives in Workshop fragment inventories attached to fragment identities; its position is world state. Depletion does not destroy the asteroid. Station geometry and nearer asteroids occlude the beam. Creating fragment stock reconciles verified post-commit reporting failures once and never adopts an existing inventory ID.

Release, deselection, switch-off, missing useful power, failed health or thermal shutdown stops the beam. Limited useful power/condition proportionally reduces work and intensity. Rooms clear firing; pause has no progression or catch-up. Mining grants no direct Cargo credit. The separate collector below transfers loose stock only on arrival. Free fragment drift and asteroid facilities remain open.

Validation: `npm run check` and focused mining tests cover finite extraction, conserved real fragment stock, work at different fixed rates, no idle charging/free shot, instantaneous aiming while moving, range/occlusion, module gates, pause, depletion, stable IDs, observer failures and retained beam geometry. Browser checks establish local appearance and input behavior, not physical-device acceptance.

## Automatic tractor collection

`ShipTractor` follows mining on the existing fixed ship clock. This first collector is a service of the existing powered Cargo Link, using its authored 20 MW load, thermal state, health and live pocket-access gate; it adds no independent power source. Connected online/damaged service attracts all unobstructed fragments within 750 m toward the ship intake at 100 m/s multiplied by module output health. A first-surface trace prevents pulling through asteroids or station structures. There is no manual scoop key.

At 15 m the collector uses an atomic Workshop transfer from the fragment inventory into the existing cargo-pocket inventory. Unavailable/reserved stock or refused destination admission stays loose. Empty fragments disappear from the view; no second stock ledger or destruction credit exists. Verified post-commit observer failures settle pickup once and then surface the error. Unpiloted room visits keep service alive; cinematic/berthed modes suspend it and pause advances nothing.

The HUD keeps tractor state, 750 m range and cargo ore on a separate line. Cargo-to-Refinery uses the existing room command/receipt boundary. Tests cover the complete mined-ore-to-alloy chain, motion, range/occlusion, reservations/admission, power/heat/health interruption, restoration, pause and observer errors. Browser flight verified six extracted units moving from loose ore into Cargo (24 to 28 to 30), with no warnings/errors.
