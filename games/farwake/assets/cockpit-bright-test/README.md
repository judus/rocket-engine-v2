# Bright cockpit texture trial

Deliberately bright off-white painted-metal trial requested by Julien.
`basecolor.png` is an imagegen recolour of the embedded 1024px base-colour atlas
from `examples/3d/assets/cockpit-hi3d-v3-smartglass.glb`. The generated atlas is
1254px square. This is a visual experiment, not a pixel-identical colour transform.

`cockpit.glb` replaces only the first material's embedded base-colour image.
Node transforms, meshes, accessors, materials, glass, UVs, normal/ORM maps and
lower-panel fade are unchanged. The original GLB is preserved. Farwake loads the
trial locally; renderer demos retain the original. No lighting or gameplay tuning
is part of this comparison.
