# Selective ship bloom

V42's Glow switch uses the existing `WebGLBloomPipeline` and `WebGLBloomPass`.
The source asset, lighting/exposure, indirect-fill calibration and simulation
remain the same. Older asset presentations do not enable this optional path.

`examples/walking/ShipGlow.ts` renders the normal scene to the pipeline's retained
RGBA8/depth target. It then renders a lightless image of the same geometry into a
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
context retirement. Offscreen targets are single-sample. Glow off bypasses the
whole post pipeline and uses the original direct-render path; retained allocations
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
