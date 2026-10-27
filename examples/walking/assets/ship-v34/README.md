# Enlarged ship comparison v34

Frozen copy of Bart and Julien's horizontal spaciousness trial:
`/home/maduser/workspace/madhouse/agents/bart/farwake-artwork/cockpit/walking-test-v34/ship-walking.glb`.

- Delivered SHA256: `86211897a031dbb637210cc6d87e76dd520143279744e26103a317a6aca6ef01`.
- Authored source: `cockpit/spacious-layout-v34/decks-layout.glb`, SHA256 `80fa57730ca1bad6d259f66e2ca07c470a405c95ea6b37ff66885638e030561f`.
- Delivery provenance: working-tree trial on `artwork/refine-after-v31`, based on `df2e50b`; this file was not claimed to be contained in that commit. Its hash identifies the imported artifact.
- 558 classified mesh owners: 356 static, 202 visual only. Same `farwake.static-walk/1` node contract, two starts and 14 inspection points.

This is authored geometry, not a runtime scale on the original GLB. General horizontal
map: X'=1.5X, Z'=3.6+1.5(Z-3.6), Y unchanged. Cockpit/canopy/front ladder stay fixed;
furniture and door assemblies retain their sizes and move rigidly. Apertures are
refitted and a cockpit-neck collar closes the new junction. Corridors are 1.725 m,
stair width 1.20 m and stair going 0.30 m; deck heights stay 0/2.35 m. The default
player capsule remains unchanged. This is a size comparison, not a final size decision.

Runtime spawn/route coordinates and collision policies live only in the GLB. Rocket
retains the same handedness conversion for rendering, collision and metadata. V32 is
preserved as a separate comparison delivery; neither source artwork is edited here.
