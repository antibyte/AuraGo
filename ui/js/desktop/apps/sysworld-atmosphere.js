import * as THREE from 'three';
import { createCinema } from './sysworld-cinema.js';
import { surfaces } from './sysworld-layout.js';
import { LAND_MV, mapPoint } from './sysworld-land.js';

// Warm lamp cones drift a little towards amber at dusk. Both colours are
// allocated once: setLighting runs on mood changes and every 30 seconds.
const LAMP_WARM = new THREE.Color(0xffd9a0), LAMP_DUSK = new THREE.Color(0xffb877);

// Scene atmosphere: sky dome with dusk, clouds, Milky Way and meteors, stars, moon, animated sea
// with shore foam and city-light reflections, sea mist, drifting dust, the spire beacon, lamp
// light cones, sweeping searchlights and blinking aviation lights on the skyline. Every animation is driven by one shared time uniform, so
// reduced motion and hidden windows freeze the whole layer by not advancing it.
// Every pow() base is clamped: multisampled edges extrapolate UVs slightly past [0,1], and a
// negative base yields NaN on ANGLE/Direct3D, which bloom would smear over the entire frame.
// Hash whole lattice points independently of the adjacent cell. Large sine
// arguments otherwise produce visible seams on ANGLE from fused arithmetic.
const NOISE = `float hash2(vec2 p){
vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);
return mix(mix(hash2(i),hash2(i+vec2(1.0,0.0)),u.x),mix(hash2(i+vec2(0.0,1.0)),hash2(i+vec2(1.0,1.0)),u.x),u.y);}`;
const WORLD_VERTEX = 'varying vec3 vWorld;varying vec2 vUv;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.0);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}';
const FBM = `float fbm(vec2 p){float v=0.0,a=0.5;for(int i=0;i<5;i++){if(float(i)>=octaves)break;v+=a*vnoise(p);p=p*2.03+vec2(1.7,9.2);a*=0.5;}return v;}`;
const SKY = `uniform float time,day,dusk,cloud,flash,octaves;uniform vec3 zenith,horizon,haze,warm,sunDir,glow;varying vec3 vWorld;${NOISE}${FBM}
void main(){vec3 d=normalize(vWorld);float h=clamp(d.y,-0.08,1.0),hp=max(h,0.0),night=1.0-day;
vec3 col=mix(horizon,zenith,pow(smoothstep(0.0,0.62,hp),0.55));
vec3 s=normalize(sunDir);
vec3 level=normalize(vec3(d.x,0.0,d.z)+vec3(0.0,0.0,1e-4));
float az=max(0.0,dot(level,normalize(vec3(s.x,0.0,s.z)+vec3(0.0,0.0,1e-4))));
col+=warm*pow(az,4.0)*exp(-hp*7.0)*(0.55+dusk*1.5);
col+=vec3(0.42,0.13,0.3)*dusk*pow(az,1.2)*exp(-hp*2.4)*0.45;
col+=glow*exp(-hp*11.0)*night*(1.0-dusk*0.5);
float bend=atan(d.x,d.z);
float b1=(h-0.2+0.05*sin(bend*3.0+time*0.07))*13.0,b2=(h-0.33+0.04*sin(bend*2.5-time*0.05+1.7))*17.0;
float a1=exp(-b1*b1),a2=exp(-b2*b2);
float ripple=0.5+0.5*sin(bend*7.0+time*0.16+sin(bend*3.0)*1.3);
col+=(vec3(0.08,0.32,0.34)*a1*ripple*0.5+vec3(0.26,0.12,0.4)*a2*(1.0-ripple)*0.42)*night*(1.0-cloud*0.8);
vec3 bn=normalize(vec3(0.42,0.3,-0.86));float band=dot(d,bn);
float mw=exp(-band*band*22.0)*(0.35+0.65*fbm(vec2(bend*4.0,hp*9.0)+3.1))*smoothstep(0.04,0.3,hp);
col+=vec3(0.13,0.15,0.24)*mw*night*(1.0-cloud)*0.9;
float period=9.0,idx=floor(time/period),lt=time-idx*period;
float r1=hash2(vec2(idx,1.3)),r2=hash2(vec2(idx,7.1)),r3=hash2(vec2(idx,3.7));
if(night>0.5&&r3>0.35&&lt<1.1){vec2 q=d.xz/(hp+0.35);vec2 st=vec2(r1*2.4-1.2,-r2*1.4-0.2),dir=normalize(vec2(r3-0.65,0.55));
float prog=lt/1.1,len=prog*0.9;vec2 pa=q-st;float t=clamp(dot(pa,dir),0.0,len),dist=length(pa-dir*t);
col+=vec3(0.75,0.85,1.0)*exp(-dist*dist*40000.0)*smoothstep(len-0.4,len,t)*sin(prog*3.14159)*night*(1.0-cloud)*1.6*smoothstep(0.08,0.2,hp);}
float mu=max(0.0,dot(d,s));
float disc=smoothstep(0.99955,0.99982,mu);
float crater=1.0-0.22*night*(1.0-dusk)*vnoise(d.xy*180.0+d.z*97.0);
vec3 discCol=mix(vec3(0.92,0.95,1.06),vec3(1.9,0.85,0.4),dusk);
vec3 haloCol=mix(vec3(0.45,0.62,1.0),vec3(1.0,0.55,0.25),dusk);
float halo=pow(mu,220.0)*0.55+pow(mu,48.0)*0.12+pow(mu,6.0)*dusk*0.22;
vec2 cp=d.xz/(hp+0.066)*1.12+vec2(time*0.004,time*0.0025);
float n=fbm(cp)+0.28*vnoise(cp*5.0-vec2(time*0.01,0.0))-0.15;
float th=mix(.59,.23,cloud);
float dens=smoothstep(th,th+.21,n)*smoothstep(.0,.11,hp)*(.69+.31*cloud);
float lit=pow(clamp(dot(d,s)*0.5+0.5,0.0,1.0),3.0);
vec3 cNight=vec3(0.035,0.045,0.07)+glow*0.55*exp(-hp*3.0);
vec3 cDay=mix(vec3(0.5,0.56,0.64),vec3(0.98,0.98,1.0),lit);
vec3 cDusk=mix(vec3(0.2,0.11,0.2),vec3(1.1,0.52,0.26),lit*az);
vec3 cc=mix(mix(cNight,cDay,day),cDusk,dusk*0.9)+haloCol*pow(mu,16.0)*(0.12+0.3*day+0.3*dusk)+vec3(0.55,0.6,0.85)*flash;
col+=discCol*disc*mix(.95,2.4,max(day,dusk))*crater*(1.0-dens*0.9)+haloCol*halo*(1.0-dens*0.6);
col=mix(col,cc,dens);
col+=vec3(0.35,0.38,0.55)*flash*0.35;
col=mix(haze,col,smoothstep(0.0,0.095,h));
col=mix(col,haze*0.6,smoothstep(0.0,0.08,-d.y));
gl_FragColor=vec4(col,1.0);}`;
const STARS = {
  vertex: `attribute float phase,speed,size;uniform float time,pointScale,cloud;varying float vAlpha;varying vec3 vTint;
void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mv;
float tw=0.65+0.35*sin(time*speed+phase);gl_PointSize=size*tw*pointScale;vAlpha=tw*smoothstep(0.02,0.16,position.y/1450.0)*(1.0-cloud*0.85);
float k=fract(phase*3.1);vTint=k>0.86?vec3(1.0,0.84,0.66):k>0.7?vec3(0.7,0.82,1.0):vec3(0.82,0.9,1.0);}`,
  fragment: `varying float vAlpha;varying vec3 vTint;void main(){float d=length(gl_PointCoord-0.5)*2.0;if(d>1.0)discard;float a=pow(1.0-d,1.6)*vAlpha;gl_FragColor=vec4(vTint*a,1.0);}`,
};
const SEA = {
  vertex: `varying vec3 vWorld;
#include <fog_pars_vertex>
void main(){vec4 w=modelMatrix*vec4(position,1.0);vWorld=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
  // The swell is the shared `height` function (harbour hulls ride it, scripts/test-system-world-harbour.mjs
  // keeps the two in step). The shading adds a short chop on top: two crossed ripples, far too small to
  // move a hull, that give the surface its grain and break the reflection into glitter.
  fragment: `uniform float time,day;uniform vec3 deep,shallow,sky,skyTop,sunDir,sunColor,glow;uniform vec4 island;varying vec3 vWorld;
#include <fog_pars_fragment>
${NOISE}
float height(vec2 p){return 0.36*sin(p.x*0.09+time*0.9+sin(p.y*0.07)*1.5)+0.26*sin(p.y*0.11-time*0.7+p.x*0.03)
+0.12*sin((p.x+p.y)*0.21+time*1.4)+0.07*sin(p.x*0.52-p.y*0.37+time*2.2);}
void main(){vec2 p=vWorld.xz;
float dist=length(cameraPosition.xz-p);
// A ripple finer than a pixel would only sparkle, so the chop fades out with the distance.
float fine=1.0-smoothstep(35.0,170.0,dist);
float e=0.6;
vec3 n=normalize(vec3(height(p-vec2(e,0.0))-height(p+vec2(e,0.0)),2.0*e*0.9,height(p-vec2(0.0,e))-height(p+vec2(0.0,e))));
float c1=sin(p.x*1.9+p.y*0.7+time*2.6),c2=sin(p.x*-0.6+p.y*2.3-time*3.1);
// Wind wrinkles are advected in two directions over the long-period hull swell.
// The distant band still breaks specular highlights, avoiding a sine-wave grid.
vec2 drift=vec2(time*.31,-time*.17);
vec2 grain=vec2(vnoise(p*vec2(.45,1.31)+drift),vnoise(p*vec2(1.67,.67)-drift))-.5;
vec2 chop=vec2(1.9*c1-0.6*c2,0.7*c1+2.3*c2)*.011*fine+grain*(.075+.095*fine);
n=normalize(n+vec3(-chop.x,0.0,-chop.y));
vec3 view=normalize(cameraPosition-vWorld);
float facing=clamp(dot(n,view),0.0,1.0);
float fresnel=0.02+0.98*pow(1.0-facing,5.0);
// The body of the water: a crest catches the light, the trough keeps the deep colour, and the band
// along the island is shallower and lighter.
float crest=clamp(n.y*1.5-0.42,0.0,1.0);
vec2 q=max(abs(p-island.xy)-island.zw,0.0);float edge=length(q);
float bank=1.0-smoothstep(0.0,14.0,edge);
// Wide, slow areas of calmer and rougher water keep the open sea from reading as one flat tone.
float swell=0.93+0.14*vnoise(p*0.02+vec2(time*0.02,-time*0.013));
float shelf=.23*vnoise(p*.048+vec2(1.2,3.8))+.43*bank;
vec3 body=mix(deep,shallow,clamp(crest*.31+shelf,0.0,1.0))*swell;
// The reflected sky: the horizon low, the dome high.
vec3 refl=reflect(-view,n);
vec3 skyCol=mix(sky,skyTop,pow(clamp(refl.y,0.0,1.0),0.6));
// Intersect the reflected ray with the distant quay and the four sea walls.
// Broken ribbons of warm and cool light stay on the water side of each wall.
vec2 side=sign(p-island.xy);
vec2 wall=side*island.zw+island.xy;
vec2 ray=(wall-p)*sign(refl.xz)/max(abs(refl.xz),vec2(.001));
float contact=9999.;
if(ray.x>0. && abs(p.y+ray.x*refl.z-island.y)<island.w && side.x*refl.x<0.)contact=ray.x;
if(ray.y>0. && abs(p.x+ray.y*refl.x-island.x)<island.z && side.y*refl.z<0.)contact=min(contact,ray.y);
float harbour=(-124.-p.y)/min(-.001,refl.z);
if(refl.z<0. && harbour>0. && abs(p.x+harbour*refl.x)<142.)contact=min(contact,harbour);
vec2 shore=p+contact*refl.xz;
float stripe=shore.x+shore.y+grain.x*2.7;
float high=contact*max(.02,refl.y);
float shimmer=vnoise(vec2(stripe*1.6,p.y*.84+time*.72));
float column=vnoise(vec2(stripe*.15,5.));
float reflected=1.-smoothstep(6.,16.+column*48.,high);
vec3 windows=mix(vec3(.065,.64,1.),vec3(1.,.51,.115),step(.46,column));
vec3 col=mix(body,skyCol,fresnel*(1.-.75*reflected));
col*=1.-.36*reflected;
col+=windows*(.068+.58*(1.-day))*reflected*smoothstep(.33,.86,shimmer)*smoothstep(.18,.84,column)*exp(-.058*high);
// The bridge deck runs diagonally across the west channel. Reflect its lit
// rails at the height of the deck and break them up with the same wave normal.
if(p.x < -90. && refl.y > .012){
  float span=(11.75-vWorld.y)/refl.y;
  vec2 hit=p+refl.xz*span-vec2(-144.,-169.);
  float along=dot(hit,vec2(-.88,.475)), across=dot(hit,vec2(-.475,-.88));
  float cut=smoothstep(.0,7.,along)*(1.-smoothstep(317.,324.,along))*step(span,contact);
  float trail=1.-smoothstep(.6,4.2+span*.033,abs(abs(across)-4.98));
  col+=vec3(1.,.51,.18)*cut*trail*(.15+.54*(1.-day))*smoothstep(.19,.83,shimmer);
}
// The sun: a sharp highlight, a soft sheen and a broken glitter path.
float s=max(dot(refl,sunDir),0.0);
float glint=smoothstep(0.82,1.0,vnoise(p*9.0+vec2(time*0.8,-time*0.5)))*smoothstep(0.3,0.9,vnoise(p*3.1-time*0.3));
col+=sunColor*(pow(s,260.)*(.25+1.6*day)+pow(s,26.)*.081+pow(s,90.)*glint*1.7+pow(s,40.)*fine*glint*1.1)*(1.-reflected*.84);
// Foam along the island: a lacy band that follows the swell.
float wobble=(vnoise(p*0.35+vec2(time*0.4,time*0.23))-0.5)*2.6;
float lace=0.45+0.55*smoothstep(0.35,0.8,vnoise(p*1.5-time*0.4));
float foam=(1.0-smoothstep(0.0,3.6,edge+wobble))*lace*(0.55+0.45*sin(edge*2.2-time*2.4));
col=mix(col,vec3(0.66,0.78,0.84)*(0.3+0.7*day),clamp(foam,0.0,1.0)*0.75);
float night=1.0-day;
col+=glow*exp(-edge*0.05)*night*(0.3+0.7*smoothstep(0.3,0.85,vnoise(p*0.45+vec2(time*0.35,-time*0.2))*vnoise(p*0.17-vec2(time*0.12,0.0))*1.8))*(0.25+fresnel*0.9);
gl_FragColor=vec4(col,1.0);
#include <fog_fragment>
}`,
};
// Sea mist: a band that hugs the island and thins out over the open water, so the sea keeps its
// colour instead of sitting under a flat veil.
const MIST = `uniform float time,strength;uniform vec3 color;uniform vec4 island;varying vec3 vWorld;${NOISE}
void main(){vec2 p=vWorld.xz;float n=vnoise(p*0.012+vec2(time*0.017,-time*0.011))*0.6+vnoise(p*0.031-vec2(time*0.02,time*0.013))*0.4;
float mist=smoothstep(0.32,0.82,n);vec2 d2=max(abs(p-island.xy)-island.zw,0.0);float off=length(d2);
float band=smoothstep(0.0,16.0,off)*(1.0-smoothstep(55.0,210.0,off));float far=1.0-smoothstep(500.0,850.0,length(p));
gl_FragColor=vec4(color,mist*band*far*strength);}`;
const DUST = {
  vertex: LAND_MV + `attribute vec3 seed;uniform float time,pointScale;varying float vAlpha;
void main(){vec3 p=position;p.x+=sin(time*0.11*seed.x+seed.y*6.28)*9.0+time*0.35*(seed.z-0.5);p.y+=sin(time*0.13+seed.z*6.28)*3.0;
p.z+=cos(time*0.09*seed.y+seed.x*6.28)*9.0;p.x=mod(p.x+90.0,180.0)-90.0;vec4 mv=landMv(vec4(p,1.0));gl_Position=projectionMatrix*mv;
gl_PointSize=(0.06+0.11*seed.x)*pointScale/max(1.0,-mv.z);vAlpha=0.55+0.45*sin(time*(1.0+seed.y)+seed.z*6.28);}`,
  fragment: `uniform vec3 color;uniform float strength;varying float vAlpha;
void main(){float d=length(gl_PointCoord-0.5)*2.0;if(d>1.0)discard;gl_FragColor=vec4(color*pow(1.0-d,2.2)*vAlpha*strength,1.0);}`,
};
const BEAM = `uniform float strength;uniform vec3 color;varying vec2 vUv;
void main(){float along=pow(clamp(1.0-vUv.x,0.0,1.0),2.4);float across=pow(clamp(1.0-abs(vUv.y-0.5)*2.0,0.0,1.0),1.7);gl_FragColor=vec4(color*along*across*strength,1.0);}`;
const LAMP = `uniform vec3 color;uniform float strength;varying float vFade;varying vec2 vUv;varying vec3 vNormal,vView;
void main(){float facing=clamp(abs(dot(normalize(vNormal),normalize(vView))),0.0,1.0);float h=clamp(vUv.y,0.0,1.0);
float a=pow(h,2.4)*pow(facing,1.5)*strength*vFade;gl_FragColor=vec4(color*a,1.0);}`;
// Soft pool of light on the pavement under each lamp: bright centre, smooth falloff to nothing at the rim.
const LAMP_POOL = `uniform vec3 color;uniform float strength;varying vec2 vUv;
void main(){float d=clamp(length(vUv-0.5)*2.0,0.0,1.0);float f=1.0-smoothstep(0.0,1.0,d);f=f*(0.35+0.65*f);gl_FragColor=vec4(color*f*strength,1.0);}`;
// Distant coastline: a fixed aerial-perspective tint of the haze, darker towards the ridge.
const COAST = {
  vertex: 'attribute float lift;varying float vLift;void main(){vLift=lift;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragment: 'uniform vec3 haze;uniform float shade;varying float vLift;void main(){gl_FragColor=vec4(haze*mix(1.0,shade,smoothstep(0.0,0.6,vLift)),1.0);}',
};
const SHORE_LIGHTS = {
  vertex: `attribute float phase;uniform float time,pointScale,strength;varying float vA;void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mv;
vA=strength*(0.75+0.25*sin(time*(0.7+fract(phase)*1.3)+phase));gl_PointSize=clamp(2.2*pointScale/max(1.0,-mv.z),1.5,4.0);}`,
  fragment: 'varying float vA;void main(){float d=length(gl_PointCoord-0.5)*2.0;if(d>1.0)discard;gl_FragColor=vec4(vec3(1.4,0.95,0.55)*pow(1.0-d,1.5)*vA,1.0);}',
};
const SEARCH = {
  vertex: 'varying vec2 vUv;varying float vRim,vNear;void main(){vUv=uv;vec3 n=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.0);vRim=abs(dot(n,normalize(-mv.xyz)));vNear=smoothstep(40.0,160.0,-mv.z);gl_Position=projectionMatrix*mv;}',
  fragment: 'uniform vec3 color;uniform float strength;varying vec2 vUv;varying float vRim,vNear;void main(){float along=pow(clamp(1.0-vUv.y,0.0,1.0),1.6)*smoothstep(0.0,0.03,vUv.y);gl_FragColor=vec4(color*along*pow(clamp(vRim,0.0,1.0),2.5)*vNear*strength,1.0);}',
};
const AVIATION = {
  vertex: LAND_MV + `attribute float phase;uniform float time,pointScale;varying float vA;void main(){vec4 mv=landMv(vec4(position,1.0));gl_Position=projectionMatrix*mv;
vA=0.22+0.78*pow(max(0.0,sin(time*1.9+phase)),10.0);gl_PointSize=clamp(1.5*pointScale/max(1.0,-mv.z),2.0,14.0);}`,
  fragment: 'varying float vA;void main(){float d=length(gl_PointCoord-0.5)*2.0;if(d>1.0)discard;gl_FragColor=vec4(vec3(3.2,0.35,0.25)*pow(1.0-d,2.0)*vA,1.0);}',
};
// The sea shader's own height function (SEA.fragment `height`), in JS: harbour hulls ride it. Keep both in step;
// scripts/test-system-world-harbour.mjs evaluates the GLSL text against this function.
export function seaHeight(x, z, t) { return .36 * Math.sin(x * .09 + t * .9 + Math.sin(z * .07) * 1.5) + .26 * Math.sin(z * .11 - t * .7 + x * .03) + .12 * Math.sin((x + z) * .21 + t * 1.4) + .07 * Math.sin(x * .52 - z * .37 + t * 2.2); }
// Wind (phase 4): one slowly turning direction with gusts, written into `out` (no allocation). Rain blows harder,
// fog calms it. Leaves (sysworld-surfaces.js), banners, skiff rigs and steam read it; the leaf sound will (phase 5).
export function windAt(t, weather = 'clear', out = {}) {
  const angle = .6 + .5 * Math.sin(t * .013), base = .32 + .12 * Math.sin(t * .021 + 1.1), g = Math.max(0, Math.sin(t * .37) * Math.sin(t * .113 + 1.3));
  out.x = Math.cos(angle); out.z = Math.sin(angle);
  out.strength = Math.min(1, (base + .45 * g * g) * (weather === 'rain' ? 1.5 : weather === 'fog' ? .6 : 1));
  return out;
}
// Phase 6: a lamp's cone fades out when the camera is inside it or within CONE_FADE.outer metres (it would veil the frame).
export const CONE_FADE = Object.freeze({ inner: .5, outer: 3 });
export function coneFade(x, y, z, cone, inner = CONE_FADE.inner, outer = CONE_FADE.outer) {
  const h = Math.min(cone.top, Math.max(cone.bottom, y)), r = cone.radius * (cone.top - h) / Math.max(1e-6, cone.top - cone.bottom);
  const radial = Math.max(0, Math.hypot(x - cone.x, z - cone.z) - r), vertical = y < cone.bottom ? cone.bottom - y : y > cone.top ? y - cone.top : 0;
  const t = Math.min(1, Math.max(0, (Math.hypot(radial, vertical) - inner) / (outer - inner)));
  return t * t * (3 - 2 * t);
}
// Phase 6: the top centre of a model in its own frame, the mean x/z of the vertices within `band` metres of its highest
// point; and the aviation lights of the tall or skyline towers on it, turned and scaled with each placement.
export function roofTop(object, band = .5) {
  object.updateMatrixWorld(true);
  const v = new THREE.Vector3(), pts = []; let top = -Infinity;
  object.traverse(n => { const p = n.isMesh && n.geometry.getAttribute('position'); if (!p) return;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld); pts.push(v.x, v.y, v.z); if (v.y > top) top = v.y; } });
  let x = 0, z = 0, n = 0;
  for (let i = 0; i < pts.length; i += 3) if (pts[i + 1] >= top - band) { x += pts[i]; z += pts[i + 2]; n++; }
  return n ? { x: x / n, y: top, z: z / n } : { x: 0, y: 0, z: 0 };
}
export function aviationPoints(placements, roofs, lift = .6) {
  return placements.filter(p => roofs.has(p.asset) && (p.z < -100 || p.scale[1] > 1.1)).map(p => {
    const r = roofs.get(p.asset), c = Math.cos(p.angle || 0), s = Math.sin(p.angle || 0), lx = r.x * p.scale[0], lz = r.z * p.scale[2];
    return { x: p.x + lx * c + lz * s, y: p.y + r.y * p.scale[1] + lift, z: p.z - lx * s + lz * c };
  });
}
export function createAtmosphere(scene, options = {}) {
  const geometries = [], materials = [], group = new THREE.Group(); group.name = 'city-atmosphere'; scene.add(group);
  const own = (g, m) => { geometries.push(g); materials.push(m); return new THREE.Mesh(g, m); };
  const time = { value: 0 }, pointScale = { value: 900 };
  const day = { value: 0 }, dusk = { value: 0 }, cloud = { value: .25 }, flash = { value: 0 }, octaves = { value: 5 };
  const glow = new THREE.Color(0x4a2a18);
  const sunDir = (options.sunDirection || new THREE.Vector3(-70, 145, 85)).clone().normalize();
  const zenith = new THREE.Color(0x05091a), horizon = new THREE.Color(0x14324c), warm = new THREE.Color(0x7a3d2a);
  const haze = new THREE.Color(scene.fog?.color || 0x08121e);
  const shader = (vertex, fragment, uniforms, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: fragment, ...extra });
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  // Sky dome and stars are unlit backdrops outside the fog.
  const sky = own(new THREE.SphereGeometry(1500, 48, 24), shader(WORLD_VERTEX, SKY, { time, day, dusk, cloud, flash, octaves, glow: { value: glow }, zenith: { value: zenith }, horizon: { value: horizon }, haze: { value: haze }, warm: { value: warm }, sunDir: { value: sunDir } }, { side: THREE.BackSide, depthWrite: false, fog: false }));
  // Draw sea and dome after opaque buildings. Depth rejection saves their
  // procedural shading behind walls, especially when looking through glass.
  sky.frustumCulled = false; sky.renderOrder = 12; group.add(sky);
  const starCount = 1400, starPositions = new Float32Array(starCount * 3), phase = new Float32Array(starCount), speed = new Float32Array(starCount), size = new Float32Array(starCount);
  let seed = 12345; const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < starCount; i++) {
    const u = random() * Math.PI * 2, v = .03 + random() * .97, r = Math.sqrt(1 - v * v);
    starPositions.set([Math.cos(u) * r * 1450, v * 1450, Math.sin(u) * r * 1450], i * 3);
    phase[i] = random() * Math.PI * 2; speed[i] = .4 + random() * 1.6; size[i] = .0008 + random() * random() * .0022;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeometry.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  starGeometry.setAttribute('speed', new THREE.BufferAttribute(speed, 1));
  starGeometry.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const starMaterial = shader(STARS.vertex, STARS.fragment, { time, pointScale, cloud }, { ...additive, fog: false });
  const stars = new THREE.Points(starGeometry, starMaterial); stars.frustumCulled = false; stars.renderOrder = -9; group.add(stars);
  geometries.push(starGeometry); materials.push(starMaterial);
  // backdrop: false leaves out the flat-city scenery (sea, mist, coastline, skyline searchlights): the island has its own.
  const backdrop = options.backdrop !== false, scenery = object => { if (backdrop) group.add(object); };
  // Animated water replaces the flat standard sea; fog still fades it to the horizon. It reaches
  // past the distant coastline, so high views never see the sky dome through a gap.
  const sea = own(new THREE.PlaneGeometry(2800, 2800), shader(SEA.vertex, SEA.fragment, {
    time, day, glow: { value: glow }, island: { value: new THREE.Vector4(0, -7, 85, 87) }, deep: { value: new THREE.Color(0x061420) }, shallow: { value: new THREE.Color(0x0e3350) }, sky: { value: horizon.clone().multiplyScalar(.7) }, skyTop: { value: horizon.clone().multiplyScalar(.85) },
    sunDir: { value: sunDir }, sunColor: { value: new THREE.Color(0xdff0ff) }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 1000 },
  }, { fog: true }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -3.2; sea.renderOrder = 11; scenery(sea);
  const mist = own(new THREE.PlaneGeometry(1900, 1900), shader(WORLD_VERTEX, MIST, { time, strength: { value: .55 }, color: { value: new THREE.Color(0x1a3448) }, island: { value: new THREE.Vector4(0, -7, 85, 87) } }, { transparent: true, depthWrite: false, fog: false }));
  mist.rotation.x = -Math.PI / 2; mist.position.y = -2.4; scenery(mist);
  // Slow data dust over the city, positions animated on the GPU.
  const dustCount = 500, dustPositions = new Float32Array(dustCount * 3), dustSeeds = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions.set([(random() - .5) * 180, 2 + random() * random() * 75, -95 + random() * 170], i * 3);
    dustSeeds.set([random(), random(), random()], i * 3);
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute('seed', new THREE.BufferAttribute(dustSeeds, 3));
  const dustMaterial = shader(DUST.vertex, DUST.fragment, { time, pointScale, color: { value: new THREE.Color(0x9fd8ff) }, strength: { value: .32 } }, additive);
  const dust = new THREE.Points(dustGeometry, dustMaterial); dust.frustumCulled = false; group.add(dust);
  geometries.push(dustGeometry); materials.push(dustMaterial);
  // Rotating spire beacon: two crossed additive blades plus a pulsing crown light.
  const beacon = new THREE.Group(); beacon.position.set(0, 86.5, -12); group.add(beacon);
  if (options.backdrop === false) mapPoint(beacon.position);   // the beams are straight in world space
  const beamMaterial = shader(WORLD_VERTEX, BEAM, { strength: { value: .45 }, color: { value: new THREE.Color(0x8fe6ff) } }, { ...additive, side: THREE.DoubleSide });
  const beamGeometry = new THREE.PlaneGeometry(100, 5.2); beamGeometry.translate(50, 0, 0); geometries.push(beamGeometry); materials.push(beamMaterial);
  const bladeA = new THREE.Mesh(beamGeometry, beamMaterial), bladeB = new THREE.Mesh(beamGeometry, beamMaterial);
  bladeB.rotation.x = Math.PI / 2; const blades = new THREE.Group(); blades.add(bladeA, bladeB); blades.rotation.z = -.07; beacon.add(blades);
  const crownMaterial = new THREE.MeshBasicMaterial({ color: 0xbff2ff, toneMapped: false });
  const crown = own(new THREE.SphereGeometry(.9, 16, 12), crownMaterial); beacon.add(crown);
  if (options.backdrop === false) { crown.userData.world = true; crownMaterial.defines = { SW_WORLD: '' }; }
  // Warm lamp cones from the kit's cantilever lamps.
  const lamps = (options.lamps || []).slice(0, 64);
  const lampMaterial = shader(LAND_MV + `attribute float fade;varying float vFade;varying vec2 vUv;varying vec3 vNormal,vView;void main(){vFade=fade;vUv=uv;vNormal=normalize(normalMatrix*normal);vec4 p=vec4(position,1.0);
#ifdef USE_INSTANCING
p=instanceMatrix*p;
#endif
vec4 mv=landMv(p);vView=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
    LAMP, { color: { value: new THREE.Color(0xffd9a0) }, strength: { value: .3 } }, { ...additive, side: THREE.DoubleSide });
  const lampGeometry = new THREE.ConeGeometry(2.7, 6.5, 18, 1, true);
  const lampCones = new THREE.InstancedMesh(lampGeometry, lampMaterial, Math.max(1, lamps.length));
  geometries.push(lampGeometry); materials.push(lampMaterial);
  const scratch = new THREE.Object3D();
  lamps.forEach((lamp, i) => {
    // kit v3 street-lamp: luminaire 1.55 m along local +X, underside 6.5 m up; apex touches it, base circle on the ground
    { const top = (lamp.y || 0) + 6.5, h = top - surfaces.pavement; scratch.position.set(lamp.x + 1.55 * Math.cos(lamp.angle || 0), surfaces.pavement + h / 2, lamp.z - 1.55 * Math.sin(lamp.angle || 0)); scratch.scale.set(1, h / 6.5, 1); scratch.updateMatrix(); scratch.scale.set(1, 1, 1); } lampCones.setMatrixAt(i, scratch.matrix);
  });
  lampCones.count = lamps.length; lampCones.instanceMatrix.needsUpdate = true; group.add(lampCones);
  // Per-lamp cone volumes for the near-camera fade (same placement as the matrices above).
  const cones = lamps.map(lamp => ({ x: lamp.x + 1.55 * Math.cos(lamp.angle || 0), z: lamp.z - 1.55 * Math.sin(lamp.angle || 0), bottom: surfaces.pavement, top: (lamp.y || 0) + 6.5, radius: 2.7 }));
  const lampFade = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, lamps.length)).fill(1), 1);
  lampGeometry.setAttribute('fade', lampFade);
  // One additive disc per lamp on the ground below the luminaire (radius 3.4 m), a single draw call. It lies 2 cm above the pavement top (surfaces.pavement); the lamps themselves stand 5 cm sunk.
  const poolMaterial = shader(LAND_MV + `varying vec2 vUv;void main(){vUv=uv;vec4 p=vec4(position,1.0);
#ifdef USE_INSTANCING
p=instanceMatrix*p;
#endif
gl_Position=projectionMatrix*landMv(p);}`,
    LAMP_POOL, { color: { value: new THREE.Color(0xffd9a0) }, strength: { value: .3 } },
    { ...additive, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const poolGeometry = new THREE.PlaneGeometry(1, 1, 8, 8); poolGeometry.rotateX(-Math.PI / 2);
  const lampPools = new THREE.InstancedMesh(poolGeometry, poolMaterial, Math.max(1, lamps.length));
  lampPools.name = 'lamp-pools'; lampPools.renderOrder = 1; lampPools.frustumCulled = false;
  geometries.push(poolGeometry); materials.push(poolMaterial);
  lamps.forEach((lamp, i) => {
    scratch.position.set(lamp.x + 1.55 * Math.cos(lamp.angle || 0), surfaces.pavement + .02, lamp.z - 1.55 * Math.sin(lamp.angle || 0)); scratch.scale.set(6.8, 1, 6.8);
    scratch.updateMatrix(); lampPools.setMatrixAt(i, scratch.matrix);
  });
  scratch.scale.set(1, 1, 1);
  lampPools.count = lamps.length; lampPools.instanceMatrix.needsUpdate = true; group.add(lampPools);
  // A faint coastline behind and beside the city gives the horizon depth; settlement lights
  // twinkle along it at night. The camera side stays open sea.
  const coastPositions = [], coastLift = [], coastIndex = [], shorePositions = [], shorePhase = [], segments = 360;
  const ridge = a => Math.max(0, .45 + .3 * Math.sin(a * 5 + 1.3) + .2 * Math.sin(a * 13 + .4) + .12 * Math.sin(a * 31 + 2.1)) * (.35 + .65 * Math.max(0, Math.sin(a * 2 + .6)));
  for (let i = 0; i <= segments; i++) {
    const a = Math.PI * .8 + Math.PI * 1.45 * i / segments, r = 1180 + 40 * Math.sin(a * 7), h = 6 + 74 * ridge(a);
    coastPositions.push(Math.cos(a) * r, -3.5, Math.sin(a) * r, Math.cos(a) * r, h, Math.sin(a) * r); coastLift.push(0, h / 80);
    if (i < segments) { const n = i * 2; coastIndex.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
  }
  for (let i = 0; i < 90; i++) {
    const a = Math.PI * .82 + Math.PI * 1.41 * random(), r = 1170 + 40 * Math.sin(a * 7);
    if (ridge(a) < .08) continue;
    shorePositions.push(Math.cos(a) * r, 1 + random() * random() * 28, Math.sin(a) * r); shorePhase.push(random() * 20);
  }
  const coastGeometry = new THREE.BufferGeometry();
  coastGeometry.setAttribute('position', new THREE.Float32BufferAttribute(coastPositions, 3));
  coastGeometry.setAttribute('lift', new THREE.Float32BufferAttribute(coastLift, 1)); coastGeometry.setIndex(coastIndex);
  const coastShade = { value: .8 };
  const coast = own(coastGeometry, shader(COAST.vertex, COAST.fragment, { haze: { value: haze }, shade: coastShade }, { fog: false, side: THREE.DoubleSide }));
  coast.frustumCulled = false; coast.renderOrder = -8; scenery(coast);
  const shoreGeometry = new THREE.BufferGeometry();
  shoreGeometry.setAttribute('position', new THREE.Float32BufferAttribute(shorePositions, 3));
  shoreGeometry.setAttribute('phase', new THREE.Float32BufferAttribute(shorePhase, 1));
  const shoreStrength = { value: 0 };
  const shoreMaterial = shader(SHORE_LIGHTS.vertex, SHORE_LIGHTS.fragment, { time, pointScale, strength: shoreStrength }, { ...additive, fog: false });
  const shore = new THREE.Points(shoreGeometry, shoreMaterial); shore.frustumCulled = false; shore.renderOrder = -7; scenery(shore);
  geometries.push(shoreGeometry); materials.push(shoreMaterial);
  // Searchlights sweep the night sky from the skyline behind the city.
  const searchMaterial = shader(SEARCH.vertex, SEARCH.fragment, { color: { value: new THREE.Color(0xa9ccff) }, strength: { value: 0 } }, { ...additive, side: THREE.DoubleSide, fog: false });
  const searchGeometry = new THREE.CylinderGeometry(11, .7, 280, 20, 1, true); searchGeometry.translate(0, 140, 0);
  geometries.push(searchGeometry); materials.push(searchMaterial);
  const searchlights = [[-72, -168, 0], [64, -186, 2.1], [4, -232, 4.2]].map(([x, z, offset]) => {
    const beam = new THREE.Mesh(searchGeometry, searchMaterial); beam.position.set(x, -3, z); beam.rotation.order = 'YXZ';
    beam.userData.offset = offset; beam.frustumCulled = false; scenery(beam); return beam;
  });
  // Blinking red aviation lights on skyline tower roofs; positions arrive after the kit loads.
  const aviationMax = 96, aviationPositions = new Float32Array(aviationMax * 3), aviationPhase = new Float32Array(aviationMax);
  for (let i = 0; i < aviationMax; i++) aviationPhase[i] = random() * Math.PI * 2;
  const aviationGeometry = new THREE.BufferGeometry();
  aviationGeometry.setAttribute('position', new THREE.BufferAttribute(aviationPositions, 3));
  aviationGeometry.setAttribute('phase', new THREE.BufferAttribute(aviationPhase, 1));
  aviationGeometry.setDrawRange(0, 0);
  const aviationMaterial = shader(AVIATION.vertex, AVIATION.fragment, { time, pointScale }, { ...additive, fog: false });
  const aviation = new THREE.Points(aviationGeometry, aviationMaterial); aviation.frustumCulled = false; group.add(aviation);
  geometries.push(aviationGeometry); materials.push(aviationMaterial);
  // Cinematic grade after the output pass (high/ultra only).
  const cinema = createCinema(time), post = cinema.pass;
  let busy = false, tier = 'high', sweep = 0, lampLevel = 1, weatherKind = 'clear';
  const wind = { x: 1, z: 0, strength: 0, time: 0 };
  // Lamp cones only read at night: invisible by day, fading in towards dusk (never on low).
  const showLamps = () => { lampCones.visible = lampPools.visible = tier !== 'low' && lampLevel > .01; };
  return {
    post, sea,
    setLighting(daylight, evening, direction) {
      sunDir.copy(direction).normalize();
      day.value = daylight; dusk.value = Math.min(1, evening) * (1 - daylight);
      zenith.set(0x05091a).lerp(new THREE.Color(0x125ba4),daylight).lerp(new THREE.Color(0x342555),dusk.value*.8);
      horizon.set(0x27426b).lerp(new THREE.Color(0x92d6f1),daylight).lerp(new THREE.Color(0xe46c43),dusk.value*.85);
      warm.set(evening>.1?0xff8a45:0x7a3d2a);
      lampMaterial.uniforms.color.value.copy(LAMP_WARM).lerp(LAMP_DUSK,dusk.value); poolMaterial.uniforms.color.value.copy(lampMaterial.uniforms.color.value);
      glow.set(0x4a2a18).lerp(new THREE.Color(0x6b3a22),dusk.value);
      haze.copy(scene.fog.color);stars.visible=daylight<.35;
      sea.material.uniforms.sky.value.copy(horizon).lerp(zenith,dusk.value*.65).multiplyScalar(.7);
      sea.material.uniforms.skyTop.value.copy(horizon).lerp(zenith,.5).multiplyScalar(.85);
      sea.material.uniforms.deep.value.set(0x051228).lerp(new THREE.Color(0x042a42),daylight);
      sea.material.uniforms.shallow.value.set(0x0e3557).lerp(new THREE.Color(0x0c8b93),daylight);
      mist.material.uniforms.strength.value=.55*(1-daylight*.85);
      coastShade.value=.82-.22*(1-daylight)-.2*dusk.value;shoreStrength.value=Math.max(0,1-daylight*1.6)*(1-dusk.value*.5);
      sea.material.uniforms.sunColor.value.set(0x82aada).lerp(new THREE.Color(0xffead6),daylight).lerp(new THREE.Color(0xff9745),dusk.value);
      lampLevel = 1 - THREE.MathUtils.smoothstep(daylight, .12, .55); showLamps();
    },
    setWeather(value) { weatherKind = value; cloud.value = value === 'rain' ? .95 : value === 'fog' ? .7 : .25; },
    setFlash(value) { flash.value = Math.max(0, Math.min(1, value)); },
    setCinematic(value) { cinema.setCinematic(value); },
    // Roof-top points for the aviation lights; bounded to the preallocated buffer.
    setAviation(points) {
      const count = Math.min(aviationMax, points.length);
      for (let i = 0; i < count; i++) aviationPositions.set([points[i].x, points[i].y, points[i].z], i * 3);
      aviationGeometry.attributes.position.needsUpdate = true; aviationGeometry.setDrawRange(0, count);
    },
    setTier(value) {
      tier = value;
      const rich = tier !== 'low';
      mist.visible = rich; dust.visible = rich; showLamps();
      searchlights.forEach(beam => { beam.visible = rich; });
      octaves.value = tier === 'low' ? 3 : tier === 'medium' ? 4 : 5;
      post.enabled = tier === 'high' || tier === 'ultra';
    },
    setBusy(value) { busy = !!value; },
    setPointScale(value) { pointScale.value = value; },
    wind: () => wind,
    seaTime: () => time.value,
    // The sea's own live uniforms for things that sit in the water (sea life): daylight, dusk, sun, shallow and sky colours.
    water: () => ({ day, dusk, sunDir: sea.material.uniforms.sunDir, sunColor: sea.material.uniforms.sunColor, shallow: sea.material.uniforms.shallow, sky: sea.material.uniforms.sky }),
    // camera is the plan camera (lamp fading); view the rendered one (light shafts).
    update(dt, elapsed, camera, animated, view = camera) {
      const step = animated ? Math.min(.1, Math.max(0, dt)) : 0;
      time.value += step;
      if (scene.fog) {
        sea.material.uniforms.fogColor.value.copy(scene.fog.color);
        if (scene.fog.isFogExp2) sea.material.uniforms.fogDensity.value = scene.fog.density;
      }
      sea.position.x = camera.position.x; sea.position.z = camera.position.z;
      const target = busy ? 1.15 : .32, rate = beacon.userData.rate ?? target;
      beacon.userData.rate = rate + (target - rate) * Math.min(1, step * 1.5);
      blades.rotation.y += step * beacon.userData.rate;
      beamMaterial.uniforms.strength.value = busy ? .85 : .45;
      crown.scale.setScalar(1 + Math.sin(time.value * (busy ? 6 : 2.2)) * .18);
      // A barely visible warm flicker keeps the quay lamps from looking painted
      // on. The shared time uniform freezes it under reduced motion.
      const lampFlicker = lampLevel * (1 + .035 * Math.sin(time.value * 1.6) + .015 * Math.sin(time.value * 4.1 + 1.2));
      lampMaterial.uniforms.strength.value = .3 * lampFlicker; poolMaterial.uniforms.strength.value = .6 * lampFlicker;
      if (lampCones.visible) { let dirty = false; const p = camera.position;
        for (let i = 0; i < cones.length; i++) { const f = coneFade(p.x, p.y, p.z, cones[i]); if (Math.abs(f - lampFade.array[i]) > .01 || (f === 0) !== (lampFade.array[i] === 0)) { lampFade.array[i] = f; dirty = true; } }
        if (dirty) lampFade.needsUpdate = true; }
      sweep += step;
      const night = 1 - day.value;
      searchMaterial.uniforms.strength.value = night * night * .075 * (1 - dusk.value * .7) * (1 - cloud.value * .45);
      searchlights.forEach((beam, i) => {
        const o = beam.userData.offset;
        // Lean away from the city (-z) and search side to side, never across the island.
        beam.rotation.y = Math.PI + Math.sin(sweep * (.11 + i * .025) + o) * .95;
        beam.rotation.x = .22 + .14 * Math.sin(sweep * .13 + o * 1.7);
      });
      if (post.enabled) cinema.update(step, view, sunDir, { day: day.value, dusk: dusk.value, cloud: cloud.value, animated });
      windAt(time.value, weatherKind, wind); if (tier === 'low' || !animated) wind.strength = 0; wind.time = time.value;
    },
    stats: () => ({ tier, busy, stars: starCount, dust: dustCount, lamps: lamps.length, lampLevel: +lampLevel.toFixed(2), post: post.enabled, coast: coastIndex.length / 6, shoreLights: shorePhase.length,
      clouds: +cloud.value.toFixed(2), wind: +wind.strength.toFixed(2),searchlights: searchlights.length, aviation: aviationGeometry.drawRange.count, cinema: cinema.stats() }),
    dispose() {
      group.removeFromParent(); lampCones.dispose(); lampPools.dispose();
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); cinema.dispose();
    },
  };
}

