# Distance-faded surface detail

An optional GPU material layer. Enable `detailMapping: true` together with
`lighting`, `textures` and `materialResponse` on `WebGLMeshRenderer3D`. Materials
without `detailSurface` keep their original appearance. Other renderers do not
implement this layer.

`Material3D.detailSurface` supplies an sRGB colour texture, a linear normal texture,
positive `uvScale`, world-space `near`/`far` distances, colour and normal strengths
in 0–1, and a positive linear-luminance `colorMidpoint` in 0–1. Distances must satisfy
0 ≤ near < far. Images and parameters use the existing immutable material/texture
ownership; leases and GPU restoration remain with their host.

The weight falls smoothly from one at `near` to zero at `far`, independently for
each fragment. The detail colour modulates the base colour around its supplied
midpoint, bounded to 0.5–1.5 before the configured strength is applied. The broad
base colour remains visible. Detail normals blend with the base normal; they
require the normal-mapping pipeline, a base normal texture, vertex normals and
tangents. Disabling normal mapping leaves only colour detail. Standard mipmap
filtering still applies. Detail sampling adds colour/normal fetches on materials
using the layer; it adds no geometry, extra draw or per-frame image upload.

Texture units 8 and 9 hold detail colour/normal, separate from base/PBR slots 0–3,
environment slots 4–6 and shadow slot 7. Pipelines opt in explicitly; trying to
render a detail material with the feature disabled is an error.

Farwake's station keeps its procedural macro colour and normal map. Its existing
Rock035 images provide detail at UV scale 4 (roughly a kilometre or two per full image patch,
matching the large apparent features on the other scaled asteroid meshes). Trial fade: full at
250 m, absent at 2.2 km from each surface fragment; colour strength 0.7 and normal
strength 0.9. `colorMidpoint: 0.01055` approximates the source image's mean linear
luminance. This is art tuning, not displacement or geometry LOD.

Inspect near/far views in `demos/farwake-asteroid-station.html`; its Rock detail
checkbox compares the layer against the procedural base at the same camera pose. The neutral
`demos/webgl-materials.html` **Check material math** diagnostic verifies expected
near/middle/far pixel colours; this real GPU check is separate from the headless
quality gate. No frame-rate benchmark is claimed.
