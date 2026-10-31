/** Transform local positions directly, matching depth capture without world-space rounding. */
export function shadowVertexSource(source: string): string {
  return source.replace(
    'void main(){',
    `uniform mat4 shadowMatrix;
uniform mat4 detailShadowMatrix;
out vec3 shadowPosition;
out vec3 detailShadowPosition;
void main(){
  shadowPosition=(shadowMatrix*vec4(position,1.0)).xyz;
  detailShadowPosition=(detailShadowMatrix*vec4(position,1.0)).xyz;`,
  );
}

/** Optional direct-light visibility. Nearest comparison or a continuous four-texel-wide tent PCF. */
export function shadowFragmentSource(
  source: string,
  material: boolean,
): string {
  source = source.replace(
    'out vec4 pixel;',
    `uniform highp sampler2D shadowDepth;
in vec3 shadowPosition;
uniform int shadowLightIndex;
uniform float shadowBias;
uniform float shadowSlopeBias;
uniform float shadowTexel;
uniform bool shadowPcf;
uniform bool receiveShadow;
uniform bool shadowDebug;
out vec4 pixel;
uniform highp sampler2D detailShadowDepth;
in vec3 detailShadowPosition;
uniform vec4 detailShadowSettings;
uniform bool detailShadowEnabled;
float shadowTap(highp sampler2D depthMap, float texel, vec2 uv,vec3 receiver,vec2 depthGradient,float bias){
  if(any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0))))return 1.0;
  vec2 centre=(floor(uv/texel)+0.5)*texel;
  float reference=receiver.z+dot(depthGradient,centre-receiver.xy)-bias;
  return reference<=texture(depthMap,uv).r ? 1.0 : 0.0;
}
float regionVisibility(highp sampler2D depthMap, vec3 p, vec2 depthGradient, vec4 settings, vec3 n, vec3 l){
  float bias=settings.x+settings.y*(1.0-max(dot(n,l),0.0));
  if(settings.w<0.5)return shadowTap(depthMap,settings.z,p.xy,p,depthGradient,bias);
  vec2 grid=p.xy/settings.z-0.5;
  vec2 phase=fract(grid), origin=(floor(grid)+0.5)*settings.z;
  float visibility=0.0;
  // A separable tent spans four texels. Its weights sum to four per axis
  // at every subtexel phase, so translating the edge cannot change brightness.
  for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){
    vec2 offset=vec2(float(x),float(y));
    vec2 weight=max(vec2(0.0),vec2(2.0)-abs(offset-phase));
    visibility+=weight.x*weight.y*shadowTap(depthMap,settings.z,origin+offset*settings.z,p,depthGradient,bias);
  }
  return visibility/16.0;
}
vec2 receiverGradient(vec3 p){
  vec3 dx=dFdx(p),dy=dFdy(p);
  float determinant=dx.x*dy.y-dx.y*dy.x;
  return abs(determinant)>1e-20
    ? vec2(dy.y*dx.z-dx.y*dy.z,dx.x*dy.z-dy.x*dx.z)/determinant
    : vec2(0.0);
}
float shadowVisibility(vec3 n,vec3 l){
  // Derivatives must be evaluated before per-fragment region selection.
  vec3 projected=shadowPosition;
  vec3 detailProjected=detailShadowPosition;
  // Differentiate before adding 0.5: that offset destroys small depth differences
  // in long capture volumes and creates false receiver-plane slopes.
  vec2 gradient=receiverGradient(projected),detailGradient=receiverGradient(detailProjected);
  vec3 p=projected*0.5+0.5,detail=detailProjected*0.5+0.5;
  if(shadowLightIndex<0 || !receiveShadow) return 1.0;
  float margin=detailShadowSettings.z*2.0;
  if(detailShadowEnabled && all(greaterThanEqual(detail,vec3(margin))) && all(lessThanEqual(detail,vec3(1.0-margin))))
    return regionVisibility(detailShadowDepth,detail,detailGradient,detailShadowSettings,n,l);
  if(any(lessThan(p,vec3(0.0)))||any(greaterThan(p,vec3(1.0))))return 1.0;
  return regionVisibility(shadowDepth,p,gradient,vec4(shadowBias,shadowSlopeBias,shadowTexel,shadowPcf?1.0:0.0),n,l);
}`,
  );
  source = source.replace(
    'void main(){',
    `void main(){
  if(shadowDebug){
    float visibility=shadowLightIndex<0 ? 1.0 : shadowVisibility(normalize(worldNormal),lightVectors[shadowLightIndex].xyz);
    pixel=vec4(vec3(visibility),1.0);return;
  }`,
  );
  return material
    ? source.replace(
        'radiance+=energy*(materialResponseEnabled',
        'radiance+=energy*(i==shadowLightIndex ? shadowVisibility(safeUnit(worldNormal),l) : 1.0)*(materialResponseEnabled',
      )
    : source.replace(
        'illumination+=lightColors[i].rgb*lightColors[i].a*diffuse*attenuation;',
        'illumination+=lightColors[i].rgb*lightColors[i].a*diffuse*attenuation*(i==shadowLightIndex ? shadowVisibility(n,source.xyz) : 1.0);',
      );
}
