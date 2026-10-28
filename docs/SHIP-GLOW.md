# Selective ship bloom

V42's Glow switch uses the existing `WebGLBloomPipeline` and `WebGLBloomPass`.
The source asset, lighting/exposure, indirect-fill calibration and simulation
remain the same. Older asset presentations do not enable this optional path.

`games/farwake/interior/ShipGlow.ts` renders the normal scene to the pipeline's retained
RGBA8/depth target. Before that, it renders a lightless image of the same geometry into a
second retained target: no direct lights and environment intensity zero. Authored
emission remains, and opaque non-emissive geometry writes black with normal depth
occlusion. Unlit surfaces, if present, retain their self-lit base response. The
same renderer/immutable meshes are shared; geometry is not cloned or re-uploaded.
Both passes use the same camera and committed pose, with no simulation step between.

The bloom pass accepts an optional `glowSource` for extraction, which must have the
same dimensions and context as the sharp scene target. It validates this before
GPU work. Callers own that source; the pass does not dispose it. Existing callers
without the option retain scene-threshold bloom. Extraction decodes the sRGB source
to linear, then uses the existing half-resolution blur and linear additive composite.
The sharp normal scene remains the composite base.

Ship defaults: threshold 0.5, strength 0.4, radius 1.8 half-resolution texels. This
provides white/warm lamp halos and cyan emissive-guide glow without making lit ivory
walls bloom. It is an optical post effect, not additional room illumination,
volumetric light transport or new reflections. No colour grade, vignette or grain
is applied. The input is display-referred RGBA8 after the existing tone mapping;
there is no claim of HDR highlight recovery.

Cost while enabled: two geometry draws (normal and lightless), then six fullscreen
post passes (extraction, four blur, composite). Counters include both geometry
passes and post triangles. Two full-resolution RGBA8/depth targets plus two
half-resolution scratch colour targets estimate roughly 18 bytes per screen pixel
(about 36 MiB at 1920x1080). Targets/meshes are reused until resize, rebuild or
context retirement. Offscreen targets are single-sample. With Glow, Smooth edges and Contact shading all off, the
whole post pipeline is bypassed for the original direct-render path; retained allocations
remain available for re-enabling. Context-managed factories own recreation/disposal. `ShipPresentation.ts` retains
live control accessors on the final presentation object; optional settings must
not be materialized by spreading getter objects. Regression checks start with
both controls off, enable them without rebuilding, and verify map identity and
independent shadow/tone switches.

Validation: full gate passed **1,034 tests and coverage**. Unit checks cover alternate
source binding, wrong dimensions/context/disposal, shared meshes, lightless mask
selection, retained allocations, resize and cleanup. A real WebGL2 probe measured
cyan halo RGB (0,76,76) where the original scene was black. A bright non-emissive
surface stayed exactly RGB (232,232,232) and its surrounding black stayed black.
The mask measured black for that surface and RGB (0,252,252) for the cyan emitter.
An opaque foreground blocker removed the hidden emitter's halo completely. GL error
was 0. Browser ship comparison retained the same pose across Glow on/off; rebuilding
through the shared host restored the complete effect with grounded walking intact.

## Edge smoothing, contact shading and profiling

V42 now enables **Smooth edges** and **Contact shading** alongside Glow. Each
switch is live and independent. Older asset presentations retain their existing
paths. No ship assets, collision geometry, movement or simulation timing changed.

Smooth edges uses a contrast-sensitive, FXAA-style filter in the existing final
compositor. It has no temporal history, extra geometry pass or multisample target.
Flat regions are retained, while high-contrast diagonal edges are softened.

Contact shading reconstructs camera-space positions and surface normals from the
lightless pass's optional DEPTH_COMPONENT24 texture. Sixteen nearby samples, a
0.25 m radius and 0.22 maximum strength add subtle shading around visible joins.
It runs in the same final compositor. Authored emission is protected using the
lightless colour image. This is a screen-space artistic approximation: it darkens
non-emissive lighting including direct light after tone mapping, cannot see hidden
or off-screen surfaces, and does not calculate indirect light transport. It can
show view-dependent edge artifacts. It is deliberately subtle rather than a
replacement for authored occlusion or physically correct GI.

`WebGLRenderTarget` keeps its existing renderbuffer default. Callers explicitly
request `{ depthTexture: true }` in the fifth constructor argument when sampling
depth is needed. Resize remains atomic and disposal owns both colour and depth.

With only Smooth edges active, the demo skips the lightless geometry pass and all
five bloom extraction/blur passes: one scene draw plus one fullscreen composite.
Glow and/or contact shading share the same lightless pass. Contact adds texture
sampling in the final composite, with no additional geometry or fullscreen pass.

**Profile** adds a rolling 32-sample CPU submission average and asynchronous GPU
elapsed-time queries through the existing timer. CPU submission is render work,
not complete frame or simulation time. GPU queries never block; unsupported,
disjoint and pending states are explicit. Configuration and viewport changes reset
the sample window. Draw counters include scene, mask and fullscreen passes; cached
shadow-map work is excluded from steady-state counts.

Real WebGL2 probe: an aliased triangle went from 0 to 561 intermediate edge pixels
at 192x192, retaining flat white/black regions. A white floor/wall join darkened
480 pixels, at most 9/255 display levels; all 16 cyan emitter pixels were unchanged.
GL error was zero. The temporary probe was removed after verification.

At one fixed corridor pose in the local browser, steady-state counts were 333 draws
for direct rendering, 334 for smoothing alone and 672 for Glow plus smoothing,
with or without contact shading. Observed GPU rolling averages were roughly
1.1-1.6 ms; CPU submission roughly 6-11 ms. These are local observations under a
running development workload, not portable benchmarks or isolated effect timings.
The extra geometry submission is more significant here than GPU shading time.
