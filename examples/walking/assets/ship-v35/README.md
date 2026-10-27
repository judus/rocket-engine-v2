# Ship visual comparison v35

Frozen material/light study copied unchanged from Bart and Julien's
`farwake-artwork/cockpit/walking-test-v35/ship-walking.glb`.

- SHA256: `4c6b94451e1c6bc4a3cb1d06b72545b7bc46cd803b2073fb8c2abff625a641f0`.
- Source: `cockpit/materials-lights-v35/decks-layout.glb`, SHA256 `729c7e5293d3c9e77d3ce30b8ee05480f03e4cf8761ca6c2ca29a8c8ddd99346`.
- Provenance: uncommitted visual study on `artwork/refine-after-v31`, based on `df2e50b` plus v34. The artifact hash identifies the copy, not the base commit alone.
- 634 classified owners: 356 static, 278 visual only. The 76 added fixture/guide meshes are non-colliding. Collision geometry and dimensions remain v34.
- 25 embedded PNGs, 38 materials, 26 authored point lights. Base-colour, normal and metallic/roughness maps are retained. Uniform material emission, no emissive texture.
- Same walking schema, two starts, 14 inspection points and coordinate adapter.

The browser decodes actual PNGs and enables the existing texture, normal-map,
material-map and material-response pipelines. Light positions resolve through the
reflected hierarchy. Physical source intensities remain untouched; the host applies
an explicit unitless preview scale of 0.004 plus ambient fill 0.045. This is host
calibration, not a physical unit conversion or the Three preview's 0.012 scale.

Cached per-primitive sets use source ranges, potential normal orientations and
contribution ranking, up to 13 point lights plus fill per draw. All 26 authored
lamps remain available across draws. The host enables cached point shadows for
all 26 lamps at 256 pixels per face and ACES tone mapping at exposure 1. Shadows
and Tone mapping switches allow comparison. Static owners cast; decorative
non-colliding fixtures do not, so their housings currently do not shield the
omnidirectional sources situated below the diffusers. See
[the shadow contract](../../../../docs/POINT-SHADOWS.md).

No environment reflections, ambient occlusion or indirect lighting are enabled.
Metallic response contains direct highlights without reflected surroundings.
There is no claim of parity with the native occluded Blender reference.

V32 and v34 remain selectable unchanged. No source artwork is edited here.
