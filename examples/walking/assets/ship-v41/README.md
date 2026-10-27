# Ship ceiling-clearance correction v41

Frozen copy from Bart's `ship/walking-test-v41/ship-walking.glb`, matched to
its `receipt.json` before copying.

- Walking SHA256: `dba13724aade6eab1e93d6aa5fa97573b6f30578fb67a7056e87b5f30fd398f5`.
- Source layout SHA256: `f2c80064b1bf7e14b0135b4e0e39f7d92c1c9bdf90121f038a00df926a15b502`.
- File snapshot in Bart's artwork checkout; not a new artwork Git commit.
- Source: `ship/ceiling-clearance-v41/`, following the measured v40 obstruction.

Bart raised the bottom band of the non-colliding upper exterior shell by 270 mm.
The broad underside now spans Y 2.215–2.285, inside the existing interdeck slab
Y 2.15–2.35, instead of covering the lower-deck lamps at Y 1.945–2.015.
Six exterior mesh owners change; X/Z, roof, fixtures and room dimensions remain.

All 26 actual downward spotlights, their cones/ranges/intensities, explicit caster
flags and the 356 static / 278 visual policies remain v40. The shared consumer
validates ownership, applies shadow flags independently of collision, keeps the
spot cone attenuation and reuses the static positional shadow atlas.

Independent Rocket validation: full gate **1,028 tests and coverage**. Tests
compare exact world collision geometry, lights and caster flags against v40;
all 26 emitters have clear space for the first 200 mm downward. The frozen v40
comparison reproduces 14 blocked emitters. Both spot assets pass the complete
walking route; source/image/material tests also remain in place.

Browser verification loaded actual embedded textures with shadows enabled, showed
visible lower/upper fixtures and downward illumination, and entered cabin 04 at
(1.80, 0.00, -7.04) grounded. Earlier v40 upper-deck walking and pause/resume checks
also passed. This is direct lighting/shadow validation, not indirect illumination,
reflected surroundings, final art acceptance or an audit of every room/exterior.
V40, v35, v34 and v32 remain selectable unchanged; cockpit assets are unrelated.
