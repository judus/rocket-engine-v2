# Linear HDR lighting

Opt in with `new WebGLBloomPipeline(gl, { format: 'rgba16f' })`.
Render a lit `WebGLMeshRenderer3D` into the pipeline target, then pass
`exposure` and `toneMapping: 'aces'` to the pipeline's final options.
RGBA8 remains the default, preserving existing consumers.

The scene writes linear radiance, including emission above 1, into RGBA16F.
Bright extraction and both half-resolution blur buffers retain that format.
The final composite adds bloom, applies exposure and tone mapping once, then
encodes sRGB. HDR defaults to exposure 1 and ACES; `toneMapping: 'none'`
provides exposure plus clipping for inspection. Thresholds use linear radiance
(0..64 for HDR, 0..1 for RGBA8). Exposure must be greater than zero and at most 64.
Clear colors in HDR are linear; material color textures retain their normal sRGB decoding.

Capability and ownership contracts:

- RGBA16F requires WebGL2 `EXT_color_buffer_float`; allocation fails explicitly
  if unsupported. There is no silent quality downgrade.
- The scene renderer requires lighting and rejects scene-level exposure/tone mapping
  for HDR targets. These belong to the final composite.
- Sky panoramas decode to linear radiance in HDR targets. Edge smoothing detects
  contrast after the display transform, then blends linear scene samples before
  bloom and final tone mapping. No additional fullscreen pass is required.
- Separate bloom sources must match context, dimensions and format.
- Scene and bloom storage persist until resize, format change or disposal.
  RGBA16F uses 8 bytes per color pixel versus 4 for RGBA8. One full-resolution
  scene plus two half-resolution blur targets uses about 12 bytes per viewport
  pixel, excluding depth and driver overhead.
- This adds no light bouncing, reflection probes, area lights or shadow algorithm.
  Farwake cockpit and walking views opt in; older walking studies remain RGBA8.

Open [/demos/lighting-hdr.html](/demos/lighting-hdr.html) for the engine fixture:
a generic room, doorway, rough/polished blocks, switchable light, exposure,
radiance and bloom controls, diagnostic views, GPU time and color-buffer size.

The fixture first runs a real GPU numerical check: radiance 4 at exposure 1/8
must become approximately sRGB 188/255. Adding bloom 4 before exposure 1/16
must produce the same result within two byte values. This detects premature
clipping and bloom after tone mapping, which mocked GL tests cannot prove.
It also blurs a narrow bright strip at radii 0, 1, 1.8, 3.6 and 8 and checks
the actual GPU pixels for symmetric, monotonic falloff. The Gaussian kernel
samples adjacent texels using paired bilinear lookups; radius expands its
support rather than spacing sparse taps farther apart. Wider radii increase
sample count, but retain the same four blur draws and two scratch buffers.

## Directional detail region and HDR multisampling

`DirectionalShadow3D.detail` is an optional independently fitted orthographic
volume for the same directional light. Receivers inside it use its depth map;
other receivers use the main map. Both maps retain off-camera casters and cull
against their own volume. Keep the detail boundary outside the important viewing
area: this is explicit spatial selection, not automatically fitted or blended
camera cascades. Each volume owns its resolution and normalized depth bias. Use
`directionalShadowMatrix(..., resolution)` for texel snapping and keep extents
stable. Its depth must include relevant sunward occluders, not only receivers.

Farwake uses a 4096 detail map around the cockpit, with a long capture depth for
external occluders, alongside the existing 4096 exterior map. Detail shadow
storage adds 64 MiB. The combined renderer shadow statistics include both maps.

`WebGLRenderTarget` and `WebGLBloomPipeline` accept `samples` (default 1).
Multisampled color/depth use renderbuffers and resolve to a single-sample color
texture before bloom. Direct target users must call `resolve()` after drawing
and before sampling. Sample counts must be supported by both color and depth
formats; unsupported counts throw before allocation. Readable depth textures
cannot currently be combined with multisampling. Context restoration remains the
host's responsibility. Resolution and HDR encoding remain unchanged.

Farwake's `?profile` cockpit exposes 4x MSAA when supported, and a separate Bloom
switch for coverage comparisons. MSAA is opt-in here, pending visual/performance
acceptance; it cannot recover all texture/shader aliasing or fix intersecting
geometry.

Directional PCF uses a separable four-texel-wide tent with 16 depth comparisons.
Weights vary continuously with subtexel position and retain unit total weight,
softening the shadow-map grid without blurring surface textures. This costs four
times the comparisons of the previous bilinear filter, with no extra attachments
or shadow-map memory. Hard filtering remains a single comparison. Shadow receiver positions use the same combined
local-to-shadow Float32 transform as depth capture, avoiding a large-world-position
round trip. Receiver-plane derivatives are evaluated before the depth offset.

The profile-only **Face port** button stops motion and points the ship toward the
station's transformed world port position, giving repeatable MSAA/bloom comparisons.

Point/spot shadows retain continuous four-comparison bilinear weighting.
Their cube-face resolution remains unchanged; the filter no longer quantizes a
moving edge to nine equal brightness increments. Cockpit detail-map bias is
3 mm plus up to 4 mm slope bias, above the approximately 1 mm depth quantization
of its long capture volume, while retaining small switch/contact shadows.
