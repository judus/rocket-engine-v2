export type ToneMapping3D = 'none' | 'aces';
export function displaySettings(
  exposure = 1,
  toneMapping: ToneMapping3D = 'none',
) {
  if (
    !Number.isFinite(exposure) ||
    exposure <= 0 ||
    exposure > 64 ||
    !['none', 'aces'].includes(toneMapping)
  )
    throw new Error('Invalid lighting exposure or tone mapping');
  return { exposure, mode: toneMapping === 'aces' ? 1 : 0 };
}
/** Optional display transform after lighting/emission and before linear-to-sRGB.
 * Defaults preserve the existing clamp; channel/normal debug exits remain raw. */
export function displayFragmentSource(source: string): string {
  return source
    .replace(
      'out vec4 pixel;',
      'uniform bool lightingLinearOutput;\nuniform float lightingExposure;\nuniform int lightingToneMapping;\nout vec4 pixel;',
    )
    .replace(
      'vec3 c=clamp(radiance,0.0,1.0);',
      `if(lightingLinearOutput){pixel=vec4(max(radiance,vec3(0.0)),1.0);return;}
  vec3 value=max(radiance*lightingExposure,vec3(0.0));
  vec3 c=lightingToneMapping==1?clamp((value*(2.51*value+0.03))/(value*(2.43*value+0.59)+0.14),0.0,1.0):clamp(value,0.0,1.0);`,
    );
}
