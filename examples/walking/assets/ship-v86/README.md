# V86 clean export / corrected white accents

Source: Bart's `white-accents-v86/decks-layout.glb`; exact source and runtime SHA256 pins are in `receipt.json`. V85 remains selectable.

The source fixes 14 white accents without changing their roughness, metallic or normal maps. Bart now removes the 1,711 zero-area triangles at export and omits invalid tangents. Node definitions and light definitions are byte-for-byte equivalent as JSON to V85. The exhaustive collision manifest and measured seat anchors therefore retain their geometry, with fresh source pins. Rocket's full two-deck route and repeated sit/stand tests run for both deliveries.

Preparation: `python3 scripts/ship-walking/prepare.py v86 /path/to/decks-layout.glb` (Python, Pillow, NumPy). Same 512px runtime texture budget, glass presentation and material/emissive support as [V85](../ship-v85/README.md). Source authored lights and placement remain unchanged. `geometry-repairs.json` is empty: cleanup is already upstream.

This is the static walking demo delivery. FARWAKE flight integration is a separate consumer; this asset receipt alone does not claim gameplay acceptance.

## Visibility pilot

`visibility.json` is Bart's separate `farwake.visibility/1` sidecar, tied to the
runtime GLB hash. It does not change mesh, light, collision or material data.
The delivery has 25 cells and explicit ownership for all 1,397 authored
mesh owners. Only enclosed-room furnishings are culled; shared structure and
complex circulation remain global. Camera coverage deliberately overlaps, so
this is a conservative pilot rather than a fully segmented ship topology.

Source authoring and measurement evidence:
`madhouse/agents/bart/farwake-artwork/handoffs/v86-visibility/` (`build.py`,
`check.py`, `opening-evidence.json`, `mesh-bounds.json`). Geometry comes from
this pinned runtime asset, not historical room dimensions. The importer and
engine contracts are documented in `docs/STATIC-SCENE-RENDERING.md`.

Exterior links are local canopy, front-vestibule, cargo and room-window envelopes;
there is no whole-ship shared-circulation/exterior shortcut.
