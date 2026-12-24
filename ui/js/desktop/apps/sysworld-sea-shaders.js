import * as THREE from 'three';
import { WAVES } from './sysworld-sea-waves.js';
import { boats } from './sysworld-island-city-layout.js';
// GLSL of the sea. SHORE_GLSL is also handed to the terrain material for the wet sand band.

// World-space shore functions: field lookup, the swash run-up and wetness(worldXZ, t).
export const SHORE_GLSL = `
uniform sampler2D swSeaField;uniform vec4 swSeaFieldXf;uniform float swSeaClock;
vec2 swSeaFieldUv(vec2 p){return (p-swSeaFieldXf.xy)*swSeaFieldXf.z+0.5;}
// x signed distance to the waterline (+ inland), y ground height, z swell exposure, w beachness
vec4 swSeaFieldAt(vec2 p){vec2 uv=swSeaFieldUv(p);float inside=smoothstep(0.0,0.03,min(min(uv.x,1.0-uv.x),min(uv.y,1.0-uv.y)));
return mix(vec4(-900.0,-30.0,1.0,0.0),textureLod(swSeaField,clamp(uv,0.0,1.0),0.0),inside);}
// Two run-up trains. Every wave has its own reach and lobes, so the fronts cross and leave strand lines behind.
float swSeaHash(float n){return fract(sin(mod(n,289.0)*91.3458)*47453.5453);}
// x phase 0..1 of the running wave, y its number, z the period (s)
vec3 swSeaPhase(vec2 p,float t,float k){
  float slow=sin(p.x*0.071+p.y*0.047)+0.6*sin(p.x*0.029-p.y*0.093+1.7);
  float period=k<0.5?7.4:5.1,cycle=t/period+slow*0.17+k*0.37;
  return vec3(fract(cycle),floor(cycle),period);
}
// furthest distance inland (m) of wave n
float swSeaReach(vec2 p,float k,float n){
  float h=swSeaHash(n+k*17.0),h2=swSeaHash(n*1.7+k*5.0+3.0);
  float lobe=sin(p.x*0.62+p.y*0.41+2.0*sin(p.y*0.23)+h*6.283)*sin(p.y*0.71-p.x*0.33+1.3*sin(p.x*0.19)+h2*6.283);
  float tooth=sin(p.x*1.9-p.y*0.7+1.5*sin(p.y*0.9)+h2*6.283)*sin(p.y*1.7+p.x*0.8+h*9.0);
  // cusps and fingers a metre or two wide, different for every wave
  float cusp=abs(sin(p.x*1.35+p.y*0.95+1.8*sin(p.y*0.83-p.x*0.4)+h*17.0))-0.64;
  float fray=sin(p.x*4.3-p.y*2.1+2.0*sin(p.y*2.7+h2*9.0))*sin(p.y*3.9+p.x*2.4+h*5.0);
  return (k<0.5?3.7:3.0)*(0.55+0.8*h)*max(0.45,1.0+0.36*lobe+0.13*tooth)+0.55*cusp+0.13*fray;
}
// where the sheet of a wave with this reach is at phase u
float swSeaRun(float u,float reach){float shape=u<0.3?sin(u/0.3*1.570796):1.0-pow((u-0.3)/0.7,1.6);return -0.45+(reach+0.45)*shape;}
// phase at which its backwash leaves the distance s
float swSeaLeft(float reach,float s){return 0.3+0.7*pow(clamp(1.0-(s+0.45)/(reach+0.45),0.0,1.0),0.625);}
// phase of the surge that hits this stretch of rock (shared by the climbing water and its foam)
float swSeaSurge(vec2 p,float t){return fract(t/6.3+sin(p.x*0.11+p.y*0.083)*0.35+sin(p.y*0.047-p.x*0.031)*0.4+sin(p.x*0.23-p.y*0.19)*0.18);}
float wetness(vec2 worldXZ,float t){
  vec4 f=swSeaFieldAt(worldXZ);float s=f.x;
  if(s<-0.45)return 1.0;if(s>9.0)return 0.0;
  float rock=smoothstep(1.3,0.25,f.y);
  if(f.w<0.01)return rock;
  float ragged=sin(worldXZ.x*0.83+worldXZ.y*0.37+2.0*sin(worldXZ.y*0.51))*sin(worldXZ.y*1.13-worldXZ.x*0.29);
  float wet=0.42*smoothstep(2.6,0.3,s+ragged*0.8);
  for(int k=0;k<2;k++){
    vec3 w=swSeaPhase(worldXZ,t,float(k));
    for(int back=0;back<3;back++){
      float reach=swSeaReach(worldXZ,float(k),w.y-float(back));
      float u=w.x+float(back),age=(u-swSeaLeft(reach,s))*w.z;
      if(back==0&&s<swSeaRun(w.x,reach)){wet=1.0;continue;}
      if(s<reach&&age>0.0)wet=max(wet,0.74*exp(-age/5.5)*smoothstep(0.0,0.07,reach-s));
      float line=(s-reach+0.06)/0.085,since=(u-0.3)*w.z;
      if(since>0.0)wet=max(wet,exp(-line*line)*exp(-since/13.0));
    }
  }
  return mix(rock,wet*smoothstep(1.5,1.0,f.y),f.w);
}`;

export const MESH_WAVES = 6;

// The race boat's wake (sysworld-wake.js owns the uniforms). Off (swWakeFrame.w = 0, no hull size) the sea is as if it
// were not there.
export const idleWake = () => ({
  swWakeMap: { value: null }, swWakeHeight: { value: null }, swWakeFrame: { value: new THREE.Vector4(0, 0, 1, 0) },
  swWakeVee: { value: 0 }, swWakeHull: { value: new THREE.Vector4(0, 0, 1, 0) }, swWakeHullY: { value: new THREE.Vector3() },
  swWakeHullSize: { value: new THREE.Vector2() }, swWakeLamp: { value: 0 },
  swWakeTower: { value: new THREE.Vector3(1, 0, 0) }, swWakeTowerAt: { value: new THREE.Vector3() },
});
// Reads the wake at world xz. With the maps around the boat (swWakeFrame.w = 1) this is two texture reads that fade
// towards the border. The low tier compiles a plain V from the boat's pose instead (SW_WAKE_PLAIN, w = 2). Kept free of
// early returns: these are called several times per pixel and vertex, and the D3D compiler pays for every branch.
const WAKE_GLSL = `
uniform sampler2D swWakeMap;uniform sampler2D swWakeHeight;uniform vec4 swWakeFrame;uniform vec4 swWakeHull;uniform float swWakeVee;
#ifdef SW_WAKE_PLAIN
float swWakeSq(float v){return v*v;}
// x foam density, y freshness, z height (m) of the V
vec3 swWakePlain(vec2 p){
  vec2 off=p-swWakeHull.xy,f=swWakeHull.zw;
  float back=-dot(off,f),side=abs(dot(off,vec2(-f.y,f.x))),d=back+3.4,astern=max(back-4.4,0.0),on=swWakeVee*step(1.5,swWakeFrame.w);
  float arm=exp(-swWakeSq((side-0.5-d*0.35)/(0.35+max(d,0.0)*0.025)))*smoothstep(-0.8,1.6,d)*exp(-max(d,0.0)/26.0);
  float wash=exp(-swWakeSq(side/(0.85+astern*0.045)))*smoothstep(3.7,5.0,back)*exp(-astern/22.0);
  float density=max(arm*0.7,wash*0.95)*on;
  return vec3(density,density*exp(-astern/9.0),arm*0.13*on);
}
// x foam density, y freshness, z breaking crest
vec3 swWakeFoam(vec2 p){return vec3(swWakePlain(p).xy,0.0);}
float swWakeLift(vec2 p){return swWakePlain(p).z;}
float swWakeAir(vec2 p){return swWakePlain(p).x;}
#else
// weight of the maps at uv: 0 while they are off and beyond their border
float swWakeAt(vec2 uv){vec2 e=clamp(min(uv,1.0-uv)/0.07,0.0,1.0);return e.x*e.y*step(0.5,swWakeFrame.w);}
vec2 swWakeUv(vec2 p){return (p-swWakeFrame.xy)*swWakeFrame.z+0.5;}
vec3 swWakeFoam(vec2 p){vec2 uv=swWakeUv(p);return vec3(textureLod(swWakeMap,uv,0.0).rg,textureLod(swWakeHeight,uv,0.0).b)*swWakeAt(uv);}
float swWakeLift(vec2 p){vec2 uv=swWakeUv(p),h=textureLod(swWakeHeight,uv,0.0).rg;return (h.x-h.y)*swWakeAt(uv);}
float swWakeAir(vec2 p){vec2 uv=swWakeUv(p);return textureLod(swWakeMap,uv,0.0).r*swWakeAt(uv);}
#endif`;

// Half beam of the race boat at 17 stations from x = -4.25 in steps of 0.5 m, cut from its model at two heights
// (waterline and 0.35 m above it). The sea inside the open cockpit part of this is not drawn, at any trim and heel.
const HULL_GLSL = `
uniform vec3 swWakeHullY;uniform vec2 swWakeHullSize;uniform float swWakeLamp;uniform vec3 swWakeTower,swWakeTowerAt;
const float swHullMid[17]=float[17](0.52,1.07,1.11,1.14,1.16,1.17,1.15,1.12,1.10,1.04,0.89,0.68,0.44,0.18,0.0,0.0,0.0);
const float swHullTop[17]=float[17](0.55,1.11,1.15,1.18,1.21,1.23,1.21,1.18,1.14,1.09,1.00,0.86,0.73,0.55,0.29,0.04,0.0);
// 1 under the hull, fading out within a metre around it.
float swWakeUnderHull(vec2 p){
  if(swWakeHullSize.x<=0.0)return 0.0;
  vec2 f=swWakeHull.zw,flat_=p-swWakeHull.xy;
  float x=dot(flat_,f),z=dot(flat_,vec2(-f.y,f.x));
  return (1.0-smoothstep(4.6,5.8,abs(x+0.3)))*(1.0-smoothstep(1.0,1.9,abs(z)));
}
bool swWakeInHull(vec3 p){
  vec2 f=swWakeHull.zw,flat_=p.xz-swWakeHull.xy;
  if(dot(flat_,flat_)>swWakeHullSize.x*swWakeHullSize.x+4.0)return false;
  float x=dot(flat_,f),z=dot(flat_,vec2(-f.y,f.x)),y=p.y-swWakeHullY.x;
  float cp=cos(swWakeHullY.y),sp=sin(swWakeHullY.y),cr=cos(swWakeHullY.z),sr=sin(swWakeHullY.z);
  float lx=x*cp+y*sp,up=y*cp-x*sp,ly=up*cr+z*sr,lz=z*cr-up*sr;
  float at=(lx+4.25)/0.5;
  // Water can only show in the open cockpit, whose floor lies just below the rest waterline; the closed hull hides it
  // everywhere else. A wider cut opened holes under the stern and showed the screws through the sea.
  if(ly<-0.06||ly>0.95||lx<-1.75||lx>2.0)return false;
  int i=int(at);float t=at-float(i);
  float mid=mix(swHullMid[i],swHullMid[i+1],t),top=mix(swHullTop[i],swHullTop[i+1],t);
  return abs(lz)<mix(mid,top,clamp(ly/0.35,0.0,1.0))-0.04;
}`;
// The gondolas at the quay are open and their floor lies below the waves: no water inside the hull. The curves are those
// of gondola() in assets/system-world/island/models/props.py; the other boats have a deck above the sea.
const GONDOLAS = boats().filter(b => b.asset === 'gondola');
const GONDOLA_GLSL = `
const vec4 swGondola[${GONDOLAS.length}]=vec4[${GONDOLAS.length}](${GONDOLAS.map(b => `vec4(${[b.x, b.z, Math.cos(b.yaw), -Math.sin(b.yaw)].map(v => v.toFixed(5)).join(',')})`).join(',')});
bool swInGondola(vec3 p){
  for(int i=0;i<${GONDOLAS.length};i++){
    vec2 off=p.xz-swGondola[i].xy,f=swGondola[i].zw;
    if(dot(off,off)>11.5)continue;
    float x=dot(off,f)/3.3,z=abs(dot(off,vec2(-f.y,f.x))),e=abs(x);
    if(e>1.0)return false;
    float top=0.42+0.85*pow(e,3.2),keel=-0.16+0.55*pow(e,3.4),s=pow(clamp((p.y-keel)/(top-keel),0.0,1.0),1.0/2.2);
    return z<0.97*0.62*pow(sin((x*0.48+0.5)*3.14159265),0.55)*(1.0-pow(1.0-s,2.2));
  }
  return false;
}`;
// The same cut for whatever is drawn at the height of the surface (the sea life): swSeaCut(point on the sea).
const CUT_GLSL = `${HULL_GLSL}${GONDOLA_GLSL}
bool swSeaCut(vec3 p){return (swWakeHullSize.x>0.0&&swWakeInHull(p))||swInGondola(p);}`;
export const HULL_CUT_GLSL = `uniform vec4 swWakeHull;${CUT_GLSL}
`;
export const hullUniforms = wake => ({ swWakeHull: wake.swWakeHull, swWakeHullY: wake.swWakeHullY, swWakeHullSize: wake.swWakeHullSize });

const waveDefines = count => `#define SW_WAVES ${count}
const vec4 swSeaDir[8]=vec4[8](${WAVES.map(w => `vec4(${w.dx.toFixed(6)},${w.dz.toFixed(6)},${w.k.toFixed(6)},${w.amplitude.toFixed(5)})`).join(',')});
const vec4 swSeaMore[8]=vec4[8](${WAVES.map(w => `vec4(${w.omega.toFixed(6)},${w.phase.toFixed(4)},${w.steep.toFixed(3)},${w.shelter.toFixed(3)})`).join(',')});
const float swSeaLength[8]=float[8](${WAVES.map(w => w.length.toFixed(2)).join(',')});
float swSeaTheta(int i,vec2 p,float t){vec2 d=swSeaDir[i].xy;float k=swSeaDir[i].z;
  return k*dot(d,p)-swSeaMore[i].x*t+swSeaMore[i].y+1.5*sin(dot(vec2(-d.y,d.x),p)*k*0.23+swSeaMore[i].y*3.0);}
float swSeaAmp(int i,float depth,float expo){return swSeaDir[i].w*(1.0+(expo-1.0)*swSeaMore[i].w)*smoothstep(0.0,0.3+swSeaLength[i]*0.07,depth);}`;

export function seaVertexShader(count, plainWake = false) {
  return `${plainWake ? '#define SW_WAKE_PLAIN\n' : ''}${waveDefines(count)}
#define SW_MESH_WAVES ${Math.min(count, MESH_WAVES)}
${SHORE_GLSL}
${WAKE_GLSL}
uniform vec4 swSeaGrid;uniform vec2 swSeaPolar;
varying vec3 vSwWorld;varying vec2 vSwRest;varying float vSwWave;
void main(){
  float ring=position.x,angle=swSeaPolar.x+position.y*swSeaPolar.y;
  float H=swSeaGrid.z,r=H*sinh(ring*swSeaGrid.w);
  vec2 p=swSeaGrid.xy+r*vec2(cos(angle),sin(angle));
  float spacing=max(swSeaGrid.w*sqrt(r*r+H*H),r*swSeaPolar.y);
  vec4 f=swSeaFieldAt(p);
  vec3 d=vec3(0.0);
  for(int i=0;i<SW_MESH_WAVES;i++){
    float a=swSeaAmp(i,-f.y,f.z)*(1.0-smoothstep(swSeaLength[i]*0.25,swSeaLength[i]*0.5,spacing));
    float theta=swSeaTheta(i,p,swSeaClock);
    d.xz+=swSeaDir[i].xy*(cos(theta)*a*swSeaMore[i].z);d.y+=sin(theta)*a;
  }
  // the waves of the boat, only where the grid is fine enough to carry them
  d.y+=swWakeLift(p)*(1.0-smoothstep(0.9,2.4,spacing));
  vec3 world=vec3(p.x+d.x,d.y,p.y+d.z);
  vSwWave=d.y;
  // Over beaches the mesh is lifted above the sand so that the run-up can be drawn per pixel on the true terrain.
  float lift=smoothstep(0.25,0.6,f.w)*smoothstep(-2.0,-0.2,f.x)*(1.0-smoothstep(7.0,9.5,f.x));
  world.y=mix(world.y,max(world.y,clamp(f.y,0.0,1.15)+0.16),lift);
  float w=swSeaSurge(p,swSeaClock),climb=smoothstep(0.0,0.14,w)*(1.0-smoothstep(0.14,0.6,w));
  climb*=(1.0-smoothstep(0.4,2.6,-f.x))*(1.0-smoothstep(2.0,4.0,f.x))*(1.0-smoothstep(0.1,0.4,f.w))*smoothstep(0.35,0.9,f.z)*(0.3+0.25*sin(p.x*0.71+p.y*0.53)*sin(p.y*0.37-p.x*0.29));
  world.y+=climb;vSwWave+=climb;
  vSwWorld=world;vSwRest=p;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.0);
  gl_Position.z=min(gl_Position.z,gl_Position.w*0.999999);
}`;
}

const FRAGMENT_PARS = `
uniform sampler2D swSeaSlopesA;uniform sampler2D swSeaSlopesB;uniform sampler2D swSeaPattern;uniform sampler2D swSeaShadow;
uniform sampler2D swSeaColor;uniform sampler2D swSeaDepth;uniform vec2 swSeaResolution;
uniform mat4 swSeaViewProj;uniform mat4 swSeaInvViewProj;uniform vec2 swSeaProj;
uniform vec3 swSeaSun;uniform vec3 swSeaSunLight;uniform vec3 swSeaDeepColor;uniform vec3 swSeaShallowColor;uniform vec3 swSeaScatterColor;
uniform float swSeaDebug;
varying vec3 vSwWorld;varying vec2 vSwRest;varying float vSwWave;
vec3 swSeaWorldAt(vec2 uv,float depth){vec4 w=swSeaInvViewProj*vec4(vec3(uv,depth)*2.0-1.0,1.0);return w.xyz/w.w;}
float swSeaViewDist(float depth){return swSeaProj.y/(depth*2.0-1.0+swSeaProj.x);}
// slope (xy) and slope variance (z) of one ripple map, tiled 'size' metres, turned by 'turn' and drifting
float swSeaValue(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+vec2(1,1),vec2(127.1,311.7))))*43758.5453);
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
vec3 swSeaRipple(sampler2D map,vec2 p,float size,vec2 turn,vec2 drift,float strength){
  mat2 m=mat2(turn.x,turn.y,-turn.y,turn.x);
  vec4 s=texture(map,(m*p)/size+drift*swSeaClock);
  vec2 slope=s.xy*m;vec2 var=max(s.zw-s.xy*s.xy,0.0);
  return vec3(slope*strength,(var.x+var.y)*0.5*strength*strength);
}
float swSeaLace(vec2 p,vec2 carry,float density){
  vec2 q=p-carry;
  float torn=texture(swSeaPattern,q/5.1).r,torn2=texture(swSeaPattern,mat2(0.8,0.6,-0.6,0.8)*(q-carry*0.25)/2.3+swSeaClock*0.004).r;
  float froth=texture(swSeaPattern,q/1.7-swSeaClock*0.011).g;
  float patchy=texture(swSeaPattern,p/13.0+vec2(swSeaClock*0.009,0.0)).b;
  float pat=clamp((torn*0.5+torn2*0.34+froth*0.3)*(0.45+1.15*patchy),0.0,1.0);
  float edge=fwidth(pat)*0.7+0.09;
  float lace=smoothstep(1.0-density-edge,1.0-density+edge,pat);
  float body=smoothstep(0.7,1.1,density)*smoothstep(0.1,0.7,froth);
  float alpha=clamp(max(lace*(0.3+0.55*density+0.35*froth),body*0.85),0.0,0.93);
  float blurred=clamp(min(fwidth(q.x),fwidth(q.y))*3.0-0.12,0.0,1.0);
  alpha=mix(alpha,density*density*density*0.65*(0.3+1.4*patchy),blurred);
  return clamp(alpha,0.0,0.93)*smoothstep(0.015,0.08,density);
}`;

const REFLECT = `
#if SW_SSR>0
// Marches the reflected ray through the opaque depth; returns colour and how much to trust it.
vec4 swSeaTrace(vec3 origin,vec3 dir){
  float t=0.35,last=0.0,stride=0.7;
  for(int i=0;i<SW_SSR;i++){
    t+=stride;
    vec3 q=origin+dir*t;vec4 c=swSeaViewProj*vec4(q,1.0);
    if(c.w<=0.0)break;
    vec2 uv=c.xy/c.w*0.5+0.5;
    if(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0)break;
    float depth=textureLod(swSeaDepth,uv,0.0).r;
    float behind=c.w-swSeaViewDist(depth);
    if(behind>0.0&&depth<0.99999){
      if(behind<stride*1.6+1.0){
        float lo=last,hi=t;
        for(int j=0;j<5;j++){float mid=(lo+hi)*0.5;vec4 m=swSeaViewProj*vec4(origin+dir*mid,1.0);vec2 muv=m.xy/m.w*0.5+0.5;
          if(m.w>swSeaViewDist(textureLod(swSeaDepth,muv,0.0).r))hi=mid;else lo=mid;}
        vec4 h=swSeaViewProj*vec4(origin+dir*hi,1.0);uv=h.xy/h.w*0.5+0.5;
        float hd=textureLod(swSeaDepth,uv,0.0).r;
        if(swSeaWorldAt(uv,hd).y<0.12)return vec4(0.0);
        // a ray that only slips behind a silhouette is not a hit
        float solid=1.0-smoothstep(0.25+hi*0.006,1.2+hi*0.03,h.w-swSeaViewDist(hd));
        vec2 edge=smoothstep(vec2(0.0),vec2(0.07),uv)*smoothstep(vec2(0.0),vec2(0.07),1.0-uv);
        return vec4(textureLod(swSeaColor,uv,0.0).rgb,solid*edge.x*edge.y*(1.0-smoothstep(150.0,230.0,t)));
      }
    }
    last=t;stride*=SW_SSR_GROW;
  }
  return vec4(0.0);
}
#endif
vec3 swSeaEnvironment(vec3 origin,vec3 dir,vec3 broad,float spread,vec3 skyUp){
  // three taps stand in for the cone of directions a rough patch of sea mirrors
  vec3 up=normalize(dir+vec3(spread*0.5,spread*1.3,-spread*0.6));
  vec3 low=normalize(vec3(dir.x-spread*0.6,max(dir.y-spread*0.45,0.01),dir.z+spread*0.5));
  vec3 sky=min(skyRadianceCone(dir,up,low),vec3(8.0));
  float hidden=0.0;
  float t=2.5;
  for(int i=0;i<7;i++){
    vec3 q=origin+broad*t;vec4 f=swSeaFieldAt(q.xz);
    hidden=max(hidden,smoothstep(-0.6,2.0+t*0.12,f.y-q.y)*smoothstep(-2.0,0.5,f.x));
    t*=1.85;
  }
  vec3 rock=vec3(0.27,0.25,0.19)*(swSeaSunLight*0.12+skyUp*0.55);
  return mix(sky,rock,hidden*0.85);
}`;

const FRAGMENT_MAIN = `
// 1 where the picture shows the race boat's own bottom at p, 0 for the bed and everything beside the boat.
float swBoatBelow(vec3 p){
  float under=smoothstep(0.45,0.75,swWakeUnderHull(p.xz));
  return under>0.0?under*smoothstep(0.2,0.5,p.y-swSeaFieldAt(p.xz).y):0.0;
}
void main(){
  if(swSeaDebug>0.5){gl_FragColor=vec4(vSwWorld,1.0);return;}
  vec3 ray=normalize(vSwWorld-cameraPosition);
  vec3 P=vSwWorld;
  float lifted=step(0.004,vSwWorld.y-vSwWave);
  if(lifted>0.5&&ray.y<-0.001&&cameraPosition.y>vSwWave+0.05)P=cameraPosition+ray*((cameraPosition.y-vSwWave)/-ray.y);
  vec3 V=-ray;
  if(swSeaCut(P))discard;

  vec2 uv=gl_FragCoord.xy/swSeaResolution;
  float depth=texture(swSeaDepth,uv).r;
  bool open=depth>0.999999;
  vec3 floorPos=open?P+ray*(40.0/max(V.y,0.03)):swSeaWorldAt(uv,depth);
  float thick=open?40.0:P.y-floorPos.y;
  float path=open?40.0/max(V.y,0.03):distance(floorPos,P);

  vec4 field=swSeaFieldAt(P.xz);
  // The edge of a run-up stands in front of things far behind it: on a beach the water is never deeper than the sand allows.
  if(field.w>0.3&&P.y-field.y<1.5){
    float most=max(P.y-field.y,0.0)*1.3+0.03;
    if(thick>most){thick=most;path=most/max(V.y,0.08);open=false;}
  }
  vec4 ground=swSeaFieldAt(floorPos.xz);
  float dist=distance(P,cameraPosition);
  float footprint=max(length(dFdx(P.xz)),length(dFdy(P.xz)));

  // ---- shore: run-up sheet, foam and the direction towards land ----
  float s=thick<0.0||thick<0.6?ground.x:field.x;
  vec2 shoreAt=thick<0.6?floorPos.xz:P.xz;
  float beach=thick<0.6?ground.w:field.w;
  vec2 inland=vec2(0.0);
  if(s>-18.0&&s<11.0){
    vec2 g=vec2(swSeaFieldAt(shoreAt+vec2(1.3,0.0)).x-swSeaFieldAt(shoreAt-vec2(1.3,0.0)).x,swSeaFieldAt(shoreAt+vec2(0.0,1.3)).x-swSeaFieldAt(shoreAt-vec2(0.0,1.3)).x);
    inland=g/max(length(g),0.001);
  }
  float foam=0.0,carried=0.0,covered=0.0,drips=0.0;
  float crestSlope=0.0;
  if(beach>0.01&&s>-18.0&&s<11.0){
    for(int k=0;k<2;k++){
      vec3 w=swSeaPhase(shoreAt,swSeaClock,float(k));
      float reach=swSeaReach(shoreAt,float(k),w.y),before=swSeaReach(shoreAt,float(k),w.y-1.0);
      float run=swSeaRun(w.x,reach),weight=k==0?1.0:0.8;
      float inside=run-s,soft=max(fwidth(inside),0.04);
      float cover=smoothstep(-soft,soft,inside)*step(s,reach+0.1);
      covered=max(covered,cover);
      float advancing=1.0-smoothstep(0.24,0.5,w.x);
      // bright ragged lip, then lace that thins out behind it
      float lip=exp(-max(inside,0.0)/(0.2+0.32*advancing))*cover*(0.62+0.42*advancing);
      float trail=exp(-max(inside,0.0)/2.4)*cover*(0.62-0.28*w.x);
      // what the backwash leaves on the sand: this wave's, or the last one's while the new one has not arrived
      float age=(w.x-swSeaLeft(reach,s))*w.z,far=reach;
      if(age<0.0){age=(w.x+1.0-swSeaLeft(before,s))*w.z;far=before;}
      float residue=0.55*exp(-age/1.4)*step(s,far-0.05)*(1.0-cover);
      float mark=(s-before+0.06)/0.09;
      float strand=0.55*exp(-mark*mark)*(1.0-0.8*w.x)*(1.0-cover);
      float source=max(max(lip,trail),max(residue,strand))*weight;
      if(source>foam){foam=source;carried=clamp(run,-0.5,reach)*0.75;}
      // breaker line travelling in from the lagoon
      float period=w.z,delta=-s-(1.0-w.x)*period*2.1;
      float broken=smoothstep(0.36,0.6,texture(swSeaPattern,shoreAt/23.0+vec2(float(k)*0.37,w.y*0.19)).b);
      float comingIn=smoothstep(14.0,4.0,(1.0-w.x)*period*2.1)*weight*smoothstep(-0.5,-2.0,s)*broken;
      float line=smoothstep(-0.45,0.05,delta)*exp(-max(delta,0.0)/(0.8+2.0*w.x))*comingIn;
      if(line*0.86>foam){foam=line*0.86;carried=-(1.0-w.x)*period*0.9;}
      float bump=exp(-delta*delta/0.9)*comingIn*0.11;
      crestSlope+=-2.0*delta/0.9*bump;
    }
    foam*=beach;covered*=beach;crestSlope*=beach;
  }
  // surf at rocks, cliffs, quay and mole: a torn band that follows the rock, then wash and drips carried outwards
  if(beach<0.99&&field.x>-13.0&&field.x<2.5){
    vec3 n1=texture(swSeaPattern,P.xz/11.0+vec2(swSeaClock*0.004,0.0)).rgb,n2=texture(swSeaPattern,P.xz/3.1-vec2(0.0,swSeaClock*0.009)).rgb;
    float off=max(-field.x+(n1.b-0.5)*2.6+(n2.b-0.5)*1.3,0.0);
    float along=smoothstep(0.36,0.6,texture(swSeaPattern,P.xz/29.0+vec2(swSeaClock*0.006,0.31)).b);
    float w=fract(swSeaSurge(P.xz,swSeaClock)+(n1.b-0.5)*0.12);
    float hit=smoothstep(0.0,0.1,w)*(1.0-smoothstep(0.1,0.85,w));
    float exposed=field.z;
    float width=0.7+(0.8+2.8*along)*exposed*(0.45+hit);
    float band=(1.0-smoothstep(width*0.3,width,off))*(0.52+0.22*along+0.24*hit)*(0.7+0.6*n2.b);
    float front=1.2+w*(4.0+7.0*exposed);
    float wash=(1.0-smoothstep(front*0.55,front+0.5,off))*(1.0-0.75*w)*(0.34+0.34*along)*(0.4+0.6*exposed);
    // fingers: a pattern that is constant along the way out from the shore point draws streaks of foam leaving the rock
    vec2 g=vec2(swSeaFieldAt(P.xz+vec2(2.0,0.0)).x-swSeaFieldAt(P.xz-vec2(2.0,0.0)).x,swSeaFieldAt(P.xz+vec2(0.0,2.0)).x-swSeaFieldAt(P.xz-vec2(0.0,2.0)).x);
    vec2 foot=P.xz+g/max(length(g),0.001)*max(-field.x,0.0);
    float finger=smoothstep(0.5,0.78,texture(swSeaPattern,foot/4.3+n2.rg*0.12).r*0.75+texture(swSeaPattern,foot/13.0).b*0.45);
    float trail=finger*(1.0-smoothstep(front*0.6,front*1.5+1.5,off))*(1.0-0.6*w)*(0.35+0.65*along)*exposed;
    float torn=0.55+0.9*smoothstep(0.3,0.7,n2.b+(n1.b-0.5)*0.6);
    float surf=min(max(max(band,wash)*torn,trail*0.62),0.7+0.12*hit)*(1.0-beach);
    if(surf>foam){foam=surf;carried=-w*2.6;shoreAt=P.xz;drips=max(wash,trail*0.5)*(1.0-beach);}
  }
  // anything standing in the water (rocks and hulls that are not in the height field)
  if(!open&&thick>0.0&&thick<0.35&&beach<0.5&&floorPos.y>-0.35){
    // Narrow, and by the way over the water: by depth alone a low view would whiten a whole side of a boat. The lace
    // lies on the water; read where the ray meets an upright wall it would hang down from it as stripes.
    float touch=(1.0-smoothstep(0.02,0.35,thick))*(1.0-smoothstep(0.05,0.4,distance(P.xz,floorPos.xz)))*0.5*smoothstep(0.02,0.12,abs(ground.y-floorPos.y));
    if(touch>foam){foam=touch;carried=0.0;shoreAt=P.xz;}
  }

  float onSand=0.0;
  if(thick<=0.0){
    if(lifted>0.5||beach>0.3){
      if((covered<0.01&&foam<0.02)||floorPos.y>1.4)discard;
      onSand=1.0;
    }
    thick=0.0;path=0.0;
    if(onSand>0.5){P=floorPos;dist=distance(P,cameraPosition);}
  }
  float sheet=max(covered,smoothstep(0.0,0.035,thick));
  if(onSand<0.5)sheet=mix(sheet,1.0,step(0.035,thick));

  // ---- surface normal ----
  float expo=field.z,groundDepth=max(-field.y,0.0);
  vec2 slope=vec2(0.0);float variance=0.0;
  vec2 rest=vSwRest+(P.xz-vSwWorld.xz)*lifted;
  for(int i=0;i<SW_WAVES;i++){
    float a=swSeaAmp(i,groundDepth,expo)*swSeaDir[i].z;
    float fade=1.0-smoothstep(swSeaLength[i]*0.05,swSeaLength[i]*0.25,footprint);
    float theta=swSeaTheta(i,rest,swSeaClock);
    vec2 d=swSeaDir[i].xy,across=vec2(-d.y,d.x);
    vec2 grad=d+across*(0.345*cos(dot(across,rest)*swSeaDir[i].z*0.23+swSeaMore[i].y*3.0));
    slope+=grad*(cos(theta)*a*fade);
    variance+=(1.0-fade*fade)*a*a*0.25;
  }
  vec2 longSlope=slope;
  // the boat's wake: its waves tilt the surface (and with it what the water mirrors), its churn breaks it up
  vec3 wake=swWakeFoam(P.xz);
  vec2 wakeSlope=vec2(0.0),churned=vec2(0.0);
  if(swWakeFrame.w>0.5){
    vec2 e=vec2(0.4,0.0);
    wakeSlope=vec2(swWakeLift(P.xz+e.xy)-swWakeLift(P.xz-e.xy),swWakeLift(P.xz+e.yx)-swWakeLift(P.xz-e.yx))/(2.0*e.x)*(1.0-smoothstep(0.7,2.5,footprint));
    longSlope+=wakeSlope;
    float stir=clamp(wake.x*0.35+wake.y*0.8+wake.z*0.4,0.0,1.0)*(1.0-smoothstep(0.08,0.5,footprint));
    if(stir>0.01){
      vec2 q=P.xz/2.6+vec2(swSeaClock*0.021,-swSeaClock*0.013),k=vec2(0.035,0.0);
      float here=texture(swSeaPattern,q).g+texture(swSeaPattern,q*0.41).b*1.6;
      churned=vec2(texture(swSeaPattern,q+k.xy).g+texture(swSeaPattern,(q+k.xy)*0.41).b*1.6-here,
        texture(swSeaPattern,q+k.yx).g+texture(swSeaPattern,(q+k.yx)*0.41).b*1.6-here)*(0.95*stir);
    }
  }
  vec2 blow=P.xz+vec2(swSeaClock*1.1,-swSeaClock*0.45);
  float gust=smoothstep(0.2,0.8,swSeaValue(mat2(0.8,0.6,-0.6,0.8)*blow/67.0)*0.6+swSeaValue(mat2(0.28,-0.96,0.96,0.28)*blow/23.0)*0.25+swSeaValue(blow/191.0+31.0)*0.35-0.1);
  float wind=(0.45+0.55*expo)*(0.62+0.62*gust);
  float calm=0.3+0.7*smoothstep(0.02,0.9,thick);
  vec3 r=swSeaRipple(swSeaSlopesB,P.xz,1.9,vec2(-0.454,0.891),vec2(0.09,0.05),0.034*wind*calm);
  r+=swSeaRipple(swSeaSlopesA,P.xz,4.7,vec2(1.0,0.0),vec2(0.043,-0.019),0.075*wind*calm);
  vec2 bend=vec2(sin(P.z*0.047+sin(P.x*0.019)*2.0),sin(P.x*0.039+sin(P.z*0.023)*2.0));
  r+=swSeaRipple(swSeaSlopesB,P.xz+bend*3.5,17.0,vec2(0.799,0.602),vec2(0.021,0.006),0.072*wind*calm);
#if SW_LAYERS>2
  r+=swSeaRipple(swSeaSlopesB,P.xz+bend.yx*15.0,71.0,vec2(0.326,-0.946),vec2(0.0072,-0.0031),0.038*wind*calm);
#endif
  r.xy*=1.0-0.45*wake.y;
  slope+=r.xy;variance+=r.z+0.018*wake.x+0.02*wake.y;
  float keep=1.0-0.9*smoothstep(0.1,1.4,footprint);
  variance+=(1.0-keep*keep)*dot(slope,slope)*0.5;
  slope*=keep;
  slope+=-inland*crestSlope;
  slope+=wakeSlope+churned;
  if(onSand>0.5){slope*=0.3;variance*=0.2;}
  vec3 N=normalize(vec3(-slope.x,1.0,-slope.y));
  float facing=dot(N,V);
  if(facing<0.04)N=normalize(N+V*(0.04-facing));
  float NoV=clamp(dot(N,V),0.001,1.0);

  vec3 L=swSeaSun;
  vec2 shadowUv=swSeaFieldUv(P.xz);
  float lit=texture(swSeaShadow,clamp(shadowUv,0.0,1.0)).r;
  if(shadowUv.x<0.0||shadowUv.x>1.0||shadowUv.y<0.0||shadowUv.y>1.0)lit=1.0;
  vec3 skyUp=skyRadiance(vec3(0.0,1.0,0.0));

  // ---- refraction, absorption, caustics ----
  // The race boat ends at the waterline. Its bottom would be a shallow bed to the optics below, and stood in the clear
  // sea as a block of another colour; the water there is as deep as beside the boat and shows the bed beside it.
  float column=max(P.y-field.y,0.1),slant=max(sqrt(1.0-0.565*(1.0-V.y*V.y)),0.66);
  float deep=open||onSand>0.5?thick:mix(thick,max(thick,column),swBoatBelow(floorPos));
  vec2 ruv=uv;vec3 seen=floorPos;float seenThick=deep,seenPath=max(path,deep);
  if(!open&&deep>0.02){
    // Aim along the bent ray at the depth the field knows below this point; the grab supplies the colour there.
    // Depth for the optics stays the smooth field value wherever the grab cannot see that spot, so no edges appear.
    vec3 bent=refract(-V,N,0.752);bent.y=min(bent.y,-0.3);
    vec2 under=P.xz+bent.xz*(min(deep,8.0)/-bent.y);
    float bed=(swSeaFieldAt(under).y*2.0+swSeaFieldAt(under+vec2(2.4,1.7)).y+swSeaFieldAt(under-vec2(2.4,1.7)).y)*0.25;
    float aim=clamp(min(P.y-bed,deep*1.4),0.02,12.0);
    seenThick=aim;
    // The bend dies away towards the border of the picture: past it nothing was drawn, and its last row would be
    // drawn out into streaks.
    float reach=0.0;
    vec4 full=swSeaViewProj*vec4(P+bent*(aim/-bent.y),1.0);
    if(full.w>0.01){
      vec2 shift=full.xy/full.w*0.5+0.5-uv,room=mix(uv,1.0-uv,step(0.0,shift)),ease=smoothstep(vec2(0.0),abs(shift)*3.0+1e-4,room);
      reach=ease.x*ease.y;
    }
    for(int i=0;i<3&&reach>0.02;i++){
      vec3 goal=P+bent*(aim*reach/-bent.y);
      vec4 c=swSeaViewProj*vec4(goal,1.0);
      vec2 tryUv=c.xy/c.w*0.5+0.5;
      if(all(greaterThan(tryUv,vec2(0.001)))&&all(lessThan(tryUv,vec2(0.999)))){
        float tryDepth=texture(swSeaDepth,tryUv).r;
        if(tryDepth<0.999999){
          vec3 q=swSeaWorldAt(tryUv,tryDepth);
          if(q.y<P.y-0.015&&distance(q.xz,goal.xz)<2.0+aim*1.5){
            ruv=tryUv;seen=q;seenThick=mix(aim,min(P.y-q.y,aim*1.6),reach);break;
          }
        }
      }
      reach*=0.55;
    }
    // ripples shift the picture a little more than the bent ray alone would
    seenPath=seenThick/slant;
  }
  // Light bends to at least 41 degrees below the surface, so a thin film is a short way at any angle of view.
  if(!open){seenThick=min(seenThick,deep*2.3+0.03);seenPath=min(seenPath,seenThick/0.66);}
  vec3 floorColor=open?vec3(0.0):textureLod(swSeaColor,ruv,0.0).rgb;
  float own=open||onSand>0.5?0.0:swBoatBelow(seen),bedSeen=1.0;
  if(own>0.0){
    vec2 near=normalize(cameraPosition.xz-P.xz+vec2(1e-4));vec3 bed=vec3(0.0);float found=0.0;
    for(int i=0;i<3&&found<0.5;i++){
      vec2 at=P.xz+near*(1.5+2.0*float(i));float y=swSeaFieldAt(at).y;
      vec4 c=swSeaViewProj*vec4(at.x,y,at.y,1.0);vec2 u=c.xy/max(c.w,0.01)*0.5+0.5;
      if(c.w>0.5&&all(greaterThan(u,vec2(0.002)))&&all(lessThan(u,vec2(0.998)))){
        vec3 q=swSeaWorldAt(u,texture(swSeaDepth,u).r);
        if(distance(q.xz,at)<4.0&&swBoatBelow(q)<0.01&&q.y<P.y-0.2){bed=textureLod(swSeaColor,u,0.0).rgb;found=1.0;}
      }
    }
    floorColor=mix(floorColor,bed,own);bedSeen=mix(1.0,found,own);
    seenThick=mix(seenThick,column,own);seenPath=mix(seenPath,column/slant,own);seen=mix(seen,vec3(P.x,field.y,P.z),own);
  }
  float sunUp=smoothstep(0.03,0.45,L.y);
  float causticK=smoothstep(0.02,0.5,seenThick)*exp(-seenThick*0.2)*lit*(0.35+0.65*sunUp)*(1.0-onSand*0.5);
  if(!open&&causticK>0.01){
    vec2 cp=(seen.xz+seen.y*vec2(0.83,0.57)-L.xz/max(L.y,0.35)*seenThick*0.6)/7.7;
    vec2 wob=(texture(swSeaPattern,cp*0.6+swSeaClock*0.017).bb-0.5)*0.11;
    vec2 ca=cp+wob+vec2(swSeaClock*0.024,swSeaClock*0.011),cb=cp*1.61-wob+vec2(-swSeaClock*0.018,swSeaClock*0.021)+0.37;
    float c1=texture(swSeaPattern,ca).a,c2=texture(swSeaPattern,cb).a;float c=min(c1,c2)+0.3*max(c1,c2);
    causticK*=mix(0.25,1.0,max(field.w,smoothstep(2.0,8.0,-field.x)));
    floorColor*=1.0+(c*2.6-0.22)*causticK*(0.35+1.3*texture(swSeaPattern,cp*0.23-swSeaClock*0.006).b);
  }
  // water scatters the colour out of the picture: deeper beds keep their light and dark but lose their own hue
  float bedLight=dot(floorColor,vec3(0.2126,0.7152,0.0722));
  floorColor=mix(floorColor,bedLight*vec3(1.1,1.0,0.8),smoothstep(0.8,5.0,seenThick)*0.72);
  vec3 sigma=vec3(0.62,0.118,0.086);
  vec3 through=exp(-sigma*(seenPath+seenThick*0.8))*mix(vec3(1.0),vec3(0.8,0.86,0.86),smoothstep(0.0,0.25,seenThick));
  float floorSeen=(1.0-smoothstep(3.8,9.6,seenThick))*bedSeen;
  float optical=seenThick+14.0*smoothstep(6.0,10.2,seenThick);
  float deepness=smoothstep(1.2,11.5,optical);
  vec3 body=mix(swSeaShallowColor*0.95,swSeaDeepColor*1.3,sqrt(deepness))*(0.55+0.45*lit);
  float scatterPath=min(seenPath*1.4+(1.0-floorSeen)*30.0,90.0);
  vec3 water=floorColor*through*floorSeen+body*(1.0-exp(-0.2*scatterPath));
  // light through the thin crests, looking towards the sun
  vec2 toSun=normalize(L.xz+vec2(1e-4));
  float against=pow(max(dot(normalize(ray.xz+vec2(1e-4)),toSun),0.0),3.0);
  float crest=clamp(vSwWave*4.0+0.25+dot(slope,-toSun)*2.2,0.0,1.0);
  // the glow belongs to crests seen against the sun; elsewhere it would paint the swell as even stripes
  float patchy=smoothstep(0.3,0.75,swSeaValue(P.xz/13.0+swSeaClock*0.11));
  water+=swSeaScatterColor*swSeaSunLight*(0.025*patchy*(1.0-smoothstep(30.0,160.0,dist))+0.6*against*crest*(0.4+0.6*patchy)*(1.0-0.9*smoothstep(0.3,0.7,L.y)))*crest*lit*smoothstep(0.2,1.5,thick);

  // air churned into the water lights it up turquoise, wider and longer than the white on top
  if(swWakeFrame.w>0.5&&onSand<0.5){
    float air=(wake.x*2.0+swWakeAir(P.xz+vec2(1.3,0.7))+swWakeAir(P.xz-vec2(1.3,0.7))
      +swWakeAir(P.xz+vec2(-0.8,1.5))+swWakeAir(P.xz-vec2(-0.8,1.5)))/6.0;
    if(air>0.004){
      vec3 bright=vec3(0.035,0.33,0.31)*(swSeaSunLight*lit*0.22+skyUp*0.8);
      water=mix(water,bright,smoothstep(0.0,0.6,air)*(0.42+0.38*wake.y));
    }
  }

  // ---- reflection and sun glitter ----
  float rough=clamp(sqrt(variance*2.0),0.0,1.0);
  vec3 mirrorN=normalize(vec3(-(longSlope.x+r.x*0.55),1.0,-(longSlope.y+r.y*0.55)));
  if(onSand>0.5)mirrorN=N;
  vec3 R=reflect(-V,mirrorN);
  float far=smoothstep(40.0,420.0,dist);
  R.y=max(R.y,0.0)+rough*0.75+0.09*far;R=normalize(R);
  vec3 broad=reflect(-V,normalize(vec3(-longSlope.x*0.6,1.0,-longSlope.y*0.6)));broad.y=max(broad.y,0.02);
  vec3 reflected=swSeaEnvironment(P,R,broad,0.03+rough*0.55+0.16*far,skyUp);
#if SW_SSR>0
  if(R.y<0.6&&sheet>0.5&&onSand<0.5&&dist<420.0){
    // the swell alone steers the march: per-ripple rays hit and miss at random and leave specks
    vec3 Ns=normalize(vec3(-longSlope.x*0.6-r.x*0.04,1.0,-longSlope.y*0.6-r.y*0.04));
    vec3 Rs=reflect(-V,Ns);Rs.y=abs(Rs.y);
    vec4 hit=swSeaTrace(P+vec3(0.0,0.03,0.0),Rs);
    reflected=mix(reflected,hit.rgb,hit.a*(0.85-0.4*smoothstep(0.02,0.25,rough)));
  }
#endif
  float fresnel=0.02+(max(1.0-rough*1.5,0.3)-0.02-0.14*far)*pow(1.0-NoV,5.0);
  float surface=sheet*mix(0.55,1.0,smoothstep(0.03,0.5,thick));
  vec3 color=mix(water,reflected,fresnel*surface);
  if(onSand>0.5)color=mix(water,reflected,fresnel*0.6*covered);

  vec3 H=normalize(V+L);
  float NoH=max(dot(N,H),0.0),LoH=max(dot(L,H),0.05),NoL=max(dot(N,L),0.0);
  float a2=0.0011+variance*1.6+dist*0.000002;
  float denom=NoH*NoH*(a2-1.0)+1.0;
  float D=a2/(3.14159*denom*denom);
  float Fh=0.02+0.98*pow(1.0-clamp(dot(V,H),0.0,1.0),5.0);
  vec3 tint=swSeaSunLight/max(max(swSeaSunLight.r,swSeaSunLight.g),max(swSeaSunLight.b,1e-3));
  vec3 spec=swSeaSunLight*mix(vec3(1.0),tint,0.7)*min(D*Fh*0.25/(LoH*LoH),5.0)*NoL*lit*smoothstep(-0.02,0.05,L.y);
  // Far off, the facets are smaller than a pixel and their flashes would melt into one white sheet. There the path is
  // told as single flashes over a glow in the colour of the sun: few at its rim, crowded at its heart.
  float power=max(spec.r,max(spec.g,spec.b)),melt=smoothstep(0.03,0.3,footprint)*(1.0-onSand);
  if(power>0.004&&melt>0.0){
    float grain=footprint*sqrt(clamp(V.y,0.02,1.0)),level=log2(max(grain,0.02)*2.2),whole=floor(level);
    float flick=0.0;
    for(int i=0;i<2;i++){
      vec2 q=P.xz/exp2(whole+float(i));
      float n=swSeaValue(q+swSeaClock*vec2(0.55,-0.38))*0.5+swSeaValue(q.yx*1.31-swSeaClock*vec2(0.47,0.62)+float(i)*19.0)*0.5;
      flick=i==0?n:mix(flick,n,smoothstep(0.3,0.7,level-whole));
    }
    float crowd=power/(power+0.55),edge=mix(0.82,0.45,crowd);
    float flash=smoothstep(edge-0.05,edge+0.07,flick);
    vec3 glowing=spec/power*(tint*0.40*crowd+flash*(0.3+2.3*crowd));
    spec=mix(spec,glowing*min(1.0,max(swSeaSunLight.r,swSeaSunLight.b)),melt);
  }
  color+=spec*surface*(onSand>0.5?0.25:1.0);

  // ---- the boat's search light: a long field that widens with the distance and breaks up in the waves ----
  vec3 beam=vec3(0.0);
#ifndef SW_WAKE_PLAIN
  if(swWakeLamp>0.0&&onSand<0.5){
    vec2 f=swWakeHull.zw;
    vec3 way=P-vec3(swWakeHull.x+f.x*2.2,swWakeHullY.x+1.13,swWakeHull.y+f.y*2.2);
    float reach=max(length(way),0.5);way/=reach;
    vec2 off=vec2(dot(way.xz,vec2(-f.y,f.x))/0.17,(way.y+0.045)/0.062);
    beam=vec3(1.0,0.84,0.58)*swWakeLamp*exp(-dot(off,off))*smoothstep(0.0,0.4,dot(way.xz,f))/(1.0+reach*reach/900.0);
    // the sides of the waves that face the lamp catch it, the water between them hardly
    float caught=smoothstep(0.03,0.32,dot(N,-way));
    color+=beam*(vec3(0.035,0.075,0.085)+caught*(0.28+0.5*caught));
  }
  // ---- the lighthouse: its beams sweep over the waves, which throw the lamp back like they do the sun ----
  if(swWakeTower.z>0.0&&onSand<0.5){
    vec3 way=P-swWakeTowerAt;float reach=max(length(way.xz),1.0);
    float side=(way.x*swWakeTower.y-way.z*swWakeTower.x)/(reach*0.085);
    float fan=swWakeTower.z*exp(-side*side)*smoothstep(12.0,40.0,reach)*(1.0-smoothstep(150.0,330.0,reach))/(1.0+reach*reach/12000.0);
    if(fan>0.003){
      way=normalize(way);
      vec3 half_=normalize(V-way);
      float nh=max(dot(N,half_),0.0),wide=0.006+variance*1.6+dist*0.00002,q=nh*nh*(wide-1.0)+1.0;
      float gleam=min(wide/(3.14159*q*q),18.0)*(0.02+0.98*pow(1.0-clamp(dot(V,half_),0.0,1.0),5.0))*max(dot(N,-way),0.0);
      // the water itself only takes on a little green; the flanks turned to the tower carry the light
      float flank=max(dot(N,-way)+way.y-0.02,0.0);
      color+=fan*surface*(vec3(0.002,0.012,0.013)+vec3(1.0,0.83,0.56)*(flank*flank/(0.12+flank)*0.36+gleam*2.2));
    }
  }
#endif

  // ---- foam ----
  if(foam>0.015){
    float alpha=swSeaLace(shoreAt,inland*carried,clamp(foam,0.0,1.0));
    vec3 white=vec3(0.82,0.85,0.86)*(swSeaSunLight*lit*(0.27+0.08*max(L.y,0.0))+skyUp*0.9+swSeaSunLight*0.04);
    if(drips>0.02){
      vec2 q=shoreAt+inland*carried*-1.4;
      float dots=smoothstep(0.55,0.85,texture(swSeaPattern,q/1.25).g)*smoothstep(0.46,0.66,texture(swSeaPattern,q/4.7).b);
      alpha=max(alpha,dots*min(drips*2.2,0.75)*(1.0-smoothstep(0.02,0.12,footprint)*0.7));
    }
    color=mix(color,white,alpha);
  }
  // ---- the boat's foam: the same lace as at the shore, churned solid where it is fresh ----
  if((wake.x>0.012||wake.z>0.08)&&onSand<0.5){
    float density=clamp(wake.x,0.0,1.0),fresh=clamp(wake.y,0.0,1.0);
    float froth=texture(swSeaPattern,P.xz/1.45+swSeaClock*vec2(0.017,0.011)).g;
    float grain=texture(swSeaPattern,P.xz/0.53-swSeaClock*vec2(0.031,0.009)).g;
    float clots=texture(swSeaPattern,mat2(0.6,0.8,-0.8,0.6)*P.xz/4.3).b;
    float alpha=swSeaLace(P.xz,vec2(0.0),density*0.86);
    // the noise only tears what is there: without fresh churn it must not sprinkle any white of its own
    float core=smoothstep(0.3,0.95,fresh*(0.3+0.85*density)+(froth-0.5)*0.75+(clots-0.5)*0.85)*smoothstep(0.04,0.35,fresh);
    alpha=max(alpha,core*(0.62+0.33*grain));
    // far off the lace is below a pixel: what is left is its mean
    alpha=max(alpha,smoothstep(0.25,1.4,footprint)*smoothstep(0.02,0.7,density)*0.62);
    // the bow waves break in torn feathers along their crests
    // (a threshold, not a faint mix: a few percent of sunlit white on dark water already reads as a drawn line)
    alpha=max(alpha,smoothstep(0.16,0.62,wake.z*(0.2+1.6*smoothstep(0.38,0.72,froth*0.55+clots*0.65)))*(0.6+0.3*grain));
    // lit like the shore foam; its heaps turn towards and away from the sun
    // and every clot has a side towards the sun: the same pattern read a little further that way
    vec2 sunward=normalize(L.xz+vec2(1e-4))*0.055;
    float heap=froth*0.6+grain*0.4-texture(swSeaPattern,(P.xz+sunward*2.2)/1.45+swSeaClock*vec2(0.017,0.011)).g*0.6-texture(swSeaPattern,(P.xz+sunward)/0.53-swSeaClock*vec2(0.031,0.009)).g*0.4;
    float form=clamp(0.5+heap*1.5,0.0,1.0)*(1.0-smoothstep(0.05,0.3,footprint))+0.5*smoothstep(0.05,0.3,footprint);
    float relief=clamp(1.0+(dot(N,L)-L.y)*0.9,0.62,1.35)*(0.84+0.3*froth*fresh+0.16*(1.0-fresh));
    vec3 white=vec3(0.82,0.85,0.86)*(swSeaSunLight*lit*(0.27+0.08*max(L.y,0.0))*(0.3+1.1*form)+skyUp*(0.55+0.4*form)+swSeaSunLight*0.03)*relief;
    white*=mix(vec3(0.84,0.95,0.98),vec3(1.0),max(fresh,wake.z));
    color=mix(color,white+beam*0.7,clamp(alpha,0.0,0.95));
  }
  gl_FragColor=vec4(color,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function seaFragmentShader({ waves, ssr, layers, skyGlsl, plainWake = false }) {
  return `${plainWake ? '#define SW_WAKE_PLAIN\n' : ''}#define SW_SSR ${ssr}
#define SW_SSR_GROW ${ssr > 24 ? '1.14' : '1.22'}
#define SW_LAYERS ${layers}
${waveDefines(waves)}
${SHORE_GLSL}
${WAKE_GLSL}
${CUT_GLSL}
${FRAGMENT_PARS}
${skyGlsl}
${REFLECT}
${FRAGMENT_MAIN}`;
}
