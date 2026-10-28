# Restrained interior indirect fill

The ship proof uses the existing prefiltered image-based lighting (IBL) pipeline
as a first approximation of bounced light. It is not a scene capture, ray tracing,
real-time global illumination or a physical room light-transport solution.

`games/farwake/interior/ShipIndirect.ts` lazily bakes a small low-frequency interior
radiance field once and retains it across scene rebuilds. Muted wall, floor and
overhead values supply diffuse irradiance and rough specular response through the
existing material shader. This also lifts metal, which a diffuse ambient-only
increase cannot do. The background is unchanged and no invented room objects or
window scenery appear in the reflection data.

The map uses an 8-pixel specular cube with complete GGX mip levels, 4-pixel diffuse
faces and a 16-pixel BRDF lookup, sampled 64 times during preprocessing. Total
RGBA8 data is 3,448 bytes across three retained GPU textures. Intensity is 0.25;
exposure, source lights and direct shadow contrast remain independent. The shader
adds texture lookups but no new geometry, shadow captures or scene-render passes.
The Indirect fill switch sets the environment intensity to zero for comparison
while retaining the same map/resources.

A global field cannot reproduce room-specific bounce colours, local occlusion or
reflections of actual furniture. It intentionally provides a low dark-surface
readability floor. Direct spot cone illumination and real caster shadows still
supply the strong spatial cues. Future light probes/bakes and contact occlusion
can refine locality; glow/bloom are separate later presentation choices.

Validation: the first full gate passed 1,029 tests and coverage. A real WebGL2
probe used a fully metallic receiver behind a shadow caster: RGB was 0 without
fill and (15,13,12) with fill. Removing the caster restored the much brighter direct
response (203,203,203); pointing the spot away retained only the dim fill. Thus
fill does not disable direct occlusion or spot attenuation. Three textures /3,448
bytes remained constant across toggles; GL error was 0. Browser same-pose on/off
checks recovered ceiling seams and shadowed panel detail while retaining light
pools and the dark mood. Final asset integration is documented in SHIP-WALKING.md.
