# Docking entrance: Rocket LDR variant

Source: Bart's directly modelled Blender prototype, 25 October 2026.
Original folder: `/home/maduser/workspace/madhouse/agents/bart/artwork/asteroid-docking-model-v1`.
Original GLB SHA-256: `93f0edbec26c82e2f022a381d43cc295668e841437365469355aaaa8c7a4e8f9`.
Derived GLB SHA-256: `7d0282d859178f9adf13b2ac71bb0f0e8512a64094bc3109599a351521862a37`.

The geometry, node identities and aperture are unchanged. The embedded image
is replaced with `entrance-opaque.png`, an RGB export of the source PNG (Pillow
`convert("RGB")`, no colour adjustment). Source materials use OPAQUE, so glTF
does not use its alpha; Rocket currently rejects any texture alpha. Ignoring
unused alpha for OPAQUE imports remains an engine gap. The RGB export SHA-256
is `46b200e1a8c6600063d3c239307501c45d67a2a05bfc9e3ee5bfaf84950b72cf`.
The
source uses `KHR_materials_emissive_strength`. Rocket currently rejects that
extension and its renderer has bounded LDR emission, not HDR radiance. The import
script explicitly multiplies emission by the authored strength and clamps it to
0–1, then removes that extension. This is an asset variant for the current
renderer, not new engine support or a runtime fallback. The original GLB/Blender
file is preserved. Native HDR/emissive-strength support remains an engine gap.

Reproduce after building:

```sh
node dist/scripts/prepare-docking-entrance.js /path/to/original/docking-entrance.glb games/farwake/assets/asteroid-station-v1/docking-entrance.glb games/farwake/assets/asteroid-station-v1/entrance-opaque.png
```

Nominal source frame: 64 × 21.2 × 3 m; rear aperture: 48.5 × 12 m, chamfered corners.
The station trial uses uniform scale 8: frame 512 × 169.6 × 24 m, rear aperture
388 × 96 m. Mounting rotates 180° about Y so glTF front +Z faces the -Z approach;
the source aperture Y offset -0.6 m is recentered. No source mesh distortion.

The front image includes painted shading and is not a complete PBR map set.
Eight named emissive lamp meshes remain. There are no scene lights, cameras or
collision proxy. Rocket supplies the rock cut-out, passage, cylindrical chamber,
placeholder procedural wall images and presentation bloom separately.
