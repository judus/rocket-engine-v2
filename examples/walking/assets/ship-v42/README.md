# Ship lighting refinement v42

Frozen from Bart's `ship/walking-test-v42/ship-walking.glb`, matched to
`receipt.json` before copying.

- Walking SHA256: `7359c93c8778bd35585be029177c76f38c087dcb21d116d2704a3bd4bddd45f0`.
- Source SHA256: `a9a516a05c0294429a768baecdd65209f66940c3db4bab10a4055433d460fea0`.
- Source: `ship/longitudinal-lights-v42/`; file snapshot, not an artwork commit claim.

Eight corridor fixture pairs rotate rigidly about their centres: five lower and
upper 5.5/10/14.1. Housings and diffusers now run along ship Z. Upper 17.9/24.5
retain X alignment on the two lateral corridor legs. Room fixtures stay unchanged. The foremost lower pair is the measured exception:
housing/diffuser lengths shorten from 1.18/1.10 m to 0.74/0.66 m so their front
edges clear the sloped nose skin. Their centre and source remain fixed. This final
handoff supersedes an earlier preliminary v42 receipt used during integration.
All 26 downward spots broaden from 45/65 to 70/85-degree inner/outer half angles.
Positions, directions, ranges, colours and peak candela remain unchanged. Total
integrated direct output increases: Bart's squared-cone solid-angle ratio is
1.9161493727. This is a first visual pass preserving peak brightness, not constant
flux. The geometric wall cutoff at 0.8625 m radius moves from 0.402 m to 0.0755 m
below the source; the actual ceiling gap also includes its mounting offset.

Walking geometry, the corrected v41 hull, materials and caster policies remain.
Rocket's tests independently compare every unchanged mesh owner's world vertices,
check all 16 rotated members and centres, assert unchanged source definitions
except cone angles, verify clear emitter space and run the complete grounded route.

The host enables the restrained [indirect fill](../../../../docs/SHIP-INDIRECT-LIGHT.md)
for this version only. The existing prefiltered IBL pipeline supplies a dim
low-frequency interior field for paint and metal, keeping direct shadow contrast.
An Indirect fill checkbox compares the same pose at intensity 0.25 or zero.
The three cached textures occupy 3,448 bytes. This approximates bounce; it does
not compute room-specific light transport or reflections of actual furniture.

Full Rocket gate: **1,031 tests and coverage**, exit 0. Real GPU testing verified
shadowed metallic response and preserved direct occlusion/cone attenuation;
GL error 0. Browser v42 checks show longitudinal strips, broader upper-wall
illumination and readable ceiling seams with the fill on. Same-pose on/off captures
retain identical camera and direct lighting. V41 and earlier comparisons keep their
previous presentation. No cockpit, capsule or gameplay changes.

The host subsequently adds optional [selective lamp/guide bloom](../../../../docs/SHIP-GLOW.md).
Glow can be switched off independently of Indirect fill. This changes presentation
only; the pinned asset and artist's source definitions above remain exact. The
expanded project gate passes 1,034 tests and coverage.
