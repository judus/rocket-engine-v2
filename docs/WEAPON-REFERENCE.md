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
these ship-local positions. Slot identities, groups and energy split are unchanged.
Current firing types (25 October, provisional tuning):

| Mounts | Type                   | Nominal funded cadence    | Visual signature             |
| ------ | ---------------------- | ------------------------- | ---------------------------- |
| 1–2    | Rapid gun, no spool-up | 24 rounds/s each          | Short warm tracers           |
| 3–4    | Plasma cannon          | 4 rounds/s each           | Broad violet core/glow       |
| 5–6    | Pulse laser            | 8 paired volleys/s each   | Narrow red streaks           |
| 7      | Heavy cannon           | One paired volley per 2 s | Heavy amber projectile/trail |

All four currently share 2400 m/s speed, 2.5 s flight life and the same aiming
solution. Each installation retains its existing 50 MW useful-output budget;
round energy sets recharge time. Capacitors charge while enabled, retain charge
across release/group changes, and cannot fire when switched off, failed or
unpowered. A charged rapid gun fires on the next fixed trigger step. No mechanical
spool-up, ammunition consumption or heavy recoil is implemented. Mining and
long-range specializations remain ideas.

Tracers grow only over distance already travelled, up to their weapon-specific maximum length (16/40/68/85 m). They no longer spawn a full backward tail through the cabin.
