import { maxGpuLights } from './LightUniforms.js';
/** Manual depth-array cube comparison. One layer per lamp face; fixed geometry
 * depth and receiver world-space bias share the authored finite lamp range. */
export function pointShadowFragmentSource(
  source: string,
  material: boolean,
): string {
  source = source.replace(
    'out vec4 pixel;',
    `uniform highp sampler2DArray pointShadowDepth;
uniform int pointShadowIndices[${maxGpuLights}];
uniform float pointShadowNear;
uniform float pointShadowBias;
uniform float pointShadowSlopeBias;
uniform float pointShadowTexel;
uniform bool pointShadowPcf;
uniform bool receivePointShadow;
out vec4 pixel;
float pointTap(vec2 uv,vec3 receiver,vec2 gradient,float layer){
  uv=clamp(uv,vec2(pointShadowTexel*.5),vec2(1.0-pointShadowTexel*.5));
  vec2 centre=(floor(uv/pointShadowTexel)+0.5)*pointShadowTexel;
  float reference=receiver.z+dot(gradient,centre-receiver.xy);
  return reference<=texture(pointShadowDepth,vec3(uv,layer)).r?1.0:0.0;
}
float pointVisibility(int index,vec3 normal,vec3 towardLight,float contribution){
  int slot=pointShadowIndices[index];
  if(slot<0 || !receivePointShadow)return 1.0;
  vec3 d=worldPosition-lightVectors[index].xyz, a=abs(d);
  float major;int face;vec2 uv;
  if(a.x>=a.y && a.x>=a.z){major=a.x;face=d.x>=0.0?0:1;uv=vec2(d.x>=0.0?-d.z:d.z,d.y);}
  else if(a.y>=a.z){major=a.y;face=d.y>=0.0?2:3;uv=vec2(d.x,d.y>=0.0?-d.z:d.z);}
  else{major=a.z;face=d.z>=0.0?4:5;uv=vec2(d.z>=0.0?d.x:-d.x,d.y);}
  if(major<=pointShadowNear)return 1.0;
  uv=uv/major*0.5+0.5;
  float far=lightLimits[index].y;
  float bias=pointShadowBias+pointShadowSlopeBias*(1.0-max(dot(normal,towardLight),0.0));
  float receiver=max(pointShadowNear,major-bias);
  float reference=far/(far-pointShadowNear)-(far*pointShadowNear)/((far-pointShadowNear)*receiver);
  float unbiassed=far/(far-pointShadowNear)-(far*pointShadowNear)/((far-pointShadowNear)*major);
  vec3 plane=vec3(uv,unbiassed), dx=dFdx(plane),dy=dFdy(plane);
  float determinant=dx.x*dy.y-dx.y*dy.x;
  vec2 gradient=abs(determinant)>1e-20?vec2(dy.y*dx.z-dx.y*dy.z,dx.x*dy.z-dy.x*dx.z)/determinant:vec2(0.0);
  // Derivatives above must execute before any per-fragment contribution branch.
  // A light outside its cone/range or behind the shaded normal adds exactly zero.
  // Skip filtering when this light contributes no radiance.
  if(contribution<=0.0)return 1.0;
  vec3 receiverPlane=vec3(uv,reference);
  float layer=float(slot*6+face);
  if(!pointShadowPcf)return pointTap(uv,receiverPlane,gradient,layer);
  vec2 grid=uv/pointShadowTexel-0.5;
  vec2 weight=fract(grid), origin=(floor(grid)+0.5)*pointShadowTexel;
  float tap00=pointTap(origin,receiverPlane,gradient,layer);
  float tap10=pointTap(origin+vec2(pointShadowTexel,0.0),receiverPlane,gradient,layer);
  float tap01=pointTap(origin+vec2(0.0,pointShadowTexel),receiverPlane,gradient,layer);
  float tap11=pointTap(origin+vec2(pointShadowTexel),receiverPlane,gradient,layer);
  return mix(mix(tap00,tap10,weight.x),mix(tap01,tap11,weight.x),weight.y);
}`,
  );
  return material
    ? source.replace(
        'radiance+=energy*(materialResponseEnabled',
        'radiance+=energy*pointVisibility(i,safeUnit(worldNormal),l,max(energy.r,max(energy.g,energy.b))*max(dot(n,l),0.0))*(materialResponseEnabled',
      )
    : source.replace(
        'illumination+=lightColors[i].rgb*lightColors[i].a*diffuse*attenuation;',
        'illumination+=lightColors[i].rgb*lightColors[i].a*diffuse*attenuation*pointVisibility(i,n,source.w>=2.0?normalize(source.xyz-worldPosition):source.xyz,diffuse*attenuation);',
      );
}
