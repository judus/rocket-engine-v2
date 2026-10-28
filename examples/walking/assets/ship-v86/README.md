# V86 clean export / corrected white accents

Source: Bart's `white-accents-v86/decks-layout.glb`; exact source and runtime SHA256 pins are in `receipt.json`. V85 remains selectable.

The source fixes 14 white accents without changing their roughness, metallic or normal maps. Bart now removes the 1,711 zero-area triangles at export and omits invalid tangents. Node definitions and light definitions are byte-for-byte equivalent as JSON to V85. The exhaustive collision manifest and measured seat anchors therefore retain their geometry, with fresh source pins. Rocket's full two-deck route and repeated sit/stand tests run for both deliveries.

Preparation: `python3 scripts/ship-walking/prepare.py v86 /path/to/decks-layout.glb` (Python, Pillow, NumPy). Same 512px runtime texture budget, glass presentation and material/emissive support as [V85](../ship-v85/README.md). Source authored lights and placement remain unchanged. `geometry-repairs.json` is empty: cleanup is already upstream.

This is the static walking demo delivery. FARWAKE flight integration is a separate consumer; this asset receipt alone does not claim gameplay acceptance.

## Visibility cells

`visibility.json` is Bart's `farwake.visibility/1` sidecar, tied to the runtime
GLB hash. Geometry, lights, collision and materials are unchanged. The tightened
map has 34 cells and 147 portals, with explicit ownership for all 1,397 mesh
owners: 839 assigned to viewing cells and 558 conservatively global.

Separate deck corridors, crosspass, reactor lanes, shafts, cockpit and computer
room replace the original whole-ship circulation cell. Structural owners include
all touching viewing cells. Broad slabs and merged pieces that span many spaces
remain global; Bart lists 15 candidates for a future source split. Window/canopy
portals still use conservative local bounding envelopes.

Authoring and measurement evidence:
`madhouse/agents/bart/farwake-artwork/handoffs/v86-visibility-tight/`
(`build.py`, `check.py`, `ownership-evidence.json`, `opening-evidence.json`,
`mesh-bounds.json`, `split-candidates.json`). The original pilot remains in
`handoffs/v86-visibility/` and repository commit `7b5a472` for comparison.
Measurements use this exact runtime asset rather than historical room dimensions.

Consumer checks cover camera coverage and nearest visible geometry at authored
route/spawn points in twelve viewing directions, plus coverage along the physics
walking route and repeated sit/stand transitions. See
`docs/STATIC-SCENE-RENDERING.md` for matched browser comparisons and limitations.
