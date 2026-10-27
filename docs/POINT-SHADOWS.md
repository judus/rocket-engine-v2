# Positional light shadows and lighting display

Create a `WebGLMeshRenderer3D` with `lighting: true` and `pointShadows: true`.
The optional point pipeline and the existing directional `shadows` pipeline are
mutually exclusive. Existing renderers retain their default behavior.

Pass `pointShadows` on every frame of a point-enabled renderer:

```ts
const pointShadows = {
  lights: lamps,
  revision: 0,
  resolution: 256,
  near: 0.03,
  bias: 0.002,
  slopeBias: 0.004,
  filter: 'pcf' as const,
};
// Include these in the renderer frame options:
const frameOptions = {
  pointShadows,
  pointShadowsEnabled: true,
  exposure: 1,
  toneMapping: 'aces' as const,
};
```

Lamp objects must be the same objects used in the frame/per-mesh light arrays;
local light ordering can differ. Sets require 1–32 unique point or spot lights, explicit
finite ranges beyond `near`, a nonnegative safe revision, and power-of-two
resolution in 64–2048. Invalid configuration rejects explicitly. Biases are world
metres. `hard` and nine-tap `pcf` filters are supported, with receiver-plane depth
correction to reduce acne. There is no cross-face PCF seam blending.

The atlas captures six depth faces per lamp, including spot emitters. A spot uses
its position/range for the same depth capture; its direction and inner/outer cone
remain unchanged in the lighting shader. The `PointShadows3D` name refers to this
positional capture, not a conversion of spots to omni lights. Six faces cost more
than a cone-fitted spot map but reuse the validated shared backend. Replace the set or increment its
revision after changing lamps, caster geometry/transforms, caster membership or
visibility. Camera movement does not invalidate static captures. Off-camera
opaque casters are retained independently of color-pass frustum culling.
`castsShadow: false` excludes a mesh; `receivesShadow: false` skips receiver
comparison. Transparent/alpha-tested shadow silhouettes are not implemented.

The context owns and disposes the atlas/program; restoration creates a fresh
owner and recaptures. Allocation and capture failures reject, restore pass state
and leave capture eligible for retry. Texture unit 10 is reserved for this atlas.
`pointShadowStats` exposes builds, resolution, layers, depthBytes, drawCalls and
triangles for the latest capture. A cache hit retains capture statistics.

V35 uses 26 lamps, 156 layers and about 39 MiB of depth storage at 256 pixels per
face. All selected casters are submitted to each face on capture; initial capture
can hitch. Subsequent camera motion reuses the atlas. This is a static interior
proof, not a moving-scene shadow scheduler or room streaming system.

Lit pipelines accept positive finite exposure up to 64 and tone mapping `none`
(default) or `aces`. The fitted ACES curve runs after lighting/emission and before
linear-to-sRGB conversion. Debug material channels bypass this display transform.
Unlit pipelines reject display options. These features do not supply reflections,
ambient occlusion, area lights or indirect illumination. Spotlight cone attenuation is supported.

Validation: the full gate passed 1,023 tests and coverage. A real GPU probe verified
occlusion by a wall behind the camera: receiver RGB 145 without shadows, 39 with
shadows, 145 after caster removal plus revision change. Atlas builds were 1 before
invalidation and 2 afterward; `gl.getError()` returned 0. The textured ship was
also compared in-browser at the same pose with shadows/tone mapping on and off.

Spot extension validation: the full gate passed **1,026 tests and coverage**.
A real GPU probe verified an off-camera wall shadows a spotlight: centre RGB
92 without shadows, 0 with the blocker, 92 after caster removal/revision change,
and 0 after pointing the cone away. Static capture built once; both explicit
changes rebuilt it (three builds total). GL error was 0.
