import * as THREE from 'three';
import {seaHeight as planSea} from './sysworld-atmosphere.js';
import {createPartInstances} from './sysworld-parts.js';
import {landActive} from './sysworld-land-view.js';
import {toPlan} from './sysworld-land.js';

// Harbour traffic (phase 4): a launch loops off the south quay, a barge crawls a long stadium 100-150 m out, three
// skiffs circle east of the island with the rig swinging to leeward, six buoys mark the channel and blink at night.
// Positions are closed-form functions of the atmosphere clock (craftPoses), so reduced motion freezes them and a test
// can replay ten minutes. The sea is flat geometry with shaded waves: hulls heave HEAVE x the shader height and tilt
// with its full slope. Boats keep KEEP_OUT from the island, the tidal turbine and each other. Low tier: LOD 2, travel stops.
export const SEA_LEVEL=-3.2,HEAVE=.25,KEEP_OUT=12;
export const CRAFT=Object.freeze([
  {id:'launch',asset:'harbour-launch',length:9,beam:2.9,speed:4.5,route:{kind:'ellipse',x:-45,z:100,rx:28,rz:6}},
  {id:'barge',asset:'harbour-barge',length:22,beam:6.2,speed:2.6,route:{kind:'stadium',x:0,z:205,half:200,radius:25}},
  {id:'skiff-0',asset:'sail-skiff',length:5.4,beam:1.9,speed:2.2,route:{kind:'circle',x:112,z:-40,r:9}},
  {id:'skiff-1',asset:'sail-skiff',length:5.4,beam:1.9,speed:-2.6,route:{kind:'circle',x:125,z:5,r:11}},
  {id:'skiff-2',asset:'sail-skiff',length:5.4,beam:1.9,speed:2,route:{kind:'circle',x:110,z:50,r:9}},
].map(c=>Object.freeze(c)));
export const BUOYS=Object.freeze([[25,100],[39,100],[25,122],[39,122],[25,144],[39,144]]);
// On the island the craft are world-space objects on the sea at y = 0: the same speeds on routes in the water of
// the baked height field (the harbour basin, south of the mole and the eastern bay). CRAFT/BUOYS above stay the
// plan-space contract of the tests; with the land installed the sound layer hears the island routes (craftPoses).
export const ISLAND_ROUTES=Object.freeze({launch:{kind:'ellipse',x:-26,z:126,rx:22,rz:8},barge:{kind:'stadium',x:28,z:164,half:56,radius:14},
  'skiff-0':{kind:'circle',x:32,z:128,r:9},'skiff-1':{kind:'circle',x:128,z:148,r:11},'skiff-2':{kind:'circle',x:186,z:42,r:6}});
export const ISLAND_BUOYS=Object.freeze([[0,106],[13,106],[0,120],[13,120],[0,136],[13,136]]);
const TAU=Math.PI*2,SLOT=CRAFT.map((c,i)=>CRAFT.slice(0,i).filter(o=>o.asset===c.asset).length);
const routeLength=r=>r.kind==='circle'?TAU*r.r:r.kind==='ellipse'?Math.PI*(3*(r.rx+r.rz)-Math.sqrt((3*r.rx+r.rz)*(r.rx+3*r.rz))):4*r.half+TAU*r.radius;
// Pose at arc length s on a closed route: x, z and heading (bow +X; heading h points the bow to (cos h, -sin h)).
export function routePose(r,s,out){
  const L=routeLength(r);let u=((s%L)+L)%L,a;
  if(r.kind!=='stadium'){
    const rx=r.kind==='circle'?r.r:r.rx,rz=r.kind==='circle'?r.r:r.rz;a=u/L*TAU;
    out.x=r.x+rx*Math.cos(a);out.z=r.z+rz*Math.sin(a);out.heading=Math.atan2(-rz*Math.cos(a),-rx*Math.sin(a));return out;
  }
  const leg=2*r.half,turn=Math.PI*r.radius;
  if(u<leg){out.x=r.x-r.half+u;out.z=r.z-r.radius;out.heading=0;return out;}
  u-=leg;
  if(u<turn){a=-Math.PI/2+u/r.radius;out.x=r.x+r.half+r.radius*Math.cos(a);}
  else{u-=turn;if(u<leg){out.x=r.x+r.half-u;out.z=r.z+r.radius;out.heading=Math.PI;return out;}u-=leg;a=Math.PI/2+u/r.radius;out.x=r.x-r.half+r.radius*Math.cos(a);}
  out.z=r.z+r.radius*Math.sin(a);out.heading=Math.atan2(-Math.cos(a),-Math.sin(a));return out;
}
// Plan-space poses for the sound layer (and the plan harbour). On the island they are the visible world routes taken
// back to plan space, so an engine is heard where its boat is seen.
export function craftPoses(t,out=CRAFT.map(()=>({x:0,z:0,heading:0}))){
  const island=landActive();
  for(let i=0;i<CRAFT.length;i++){const c=CRAFT[i],pose=out[i];routePose(island?ISLAND_ROUTES[c.id]:c.route,c.speed*t,pose);if(c.speed<0)pose.heading+=Math.PI;
    if(island)toPlan(pose.x,pose.z,pose);}
  return out;
}
const e=new THREE.Euler(),q=new THREE.Quaternion(),v=new THREE.Vector3(),one=new THREE.Vector3(1,1,1),ws=new THREE.Vector3(1,1,1);
const WAKE_VERTEX=`varying vec2 vUv;void main(){vUv=uv;vec4 p=vec4(position,1.0);
#ifdef USE_INSTANCING
p=instanceMatrix*p;
#endif
gl_Position=projectionMatrix*modelViewMatrix*p;}`;
const WAKE_FRAGMENT=`uniform float time,day;varying vec2 vUv;
float wh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float wn(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);return mix(mix(wh(i),wh(i+vec2(1.0,0.0)),u.x),mix(wh(i+vec2(0.0,1.0)),wh(i+vec2(1.0,1.0)),u.x),u.y);}
void main(){
float s=clamp(1.0-vUv.x,0.0,1.0),y=vUv.y-0.5,w=abs(y)*2.0;
float f1=wn(vec2(s*9.0-time*1.6,y*14.0+3.1)),f2=wn(vec2(s*21.0-time*2.9,y*26.0-1.7));
float foam=0.58*f1+0.42*f2,ww=w+(f1-0.5)*0.22*s;
float spread=0.07+0.68*pow(max(s,1e-4),0.85),armW=5.8-3.4*s,armD=(ww-spread)*armW;
float arm=exp(-armD*armD)*(0.45+0.85*smoothstep(0.32,0.78,foam));
float chev=0.5+0.5*sin(s*32.0-ww*14.0-time*4.2);
float wash=exp(-ww*ww/(0.025+0.22*s))*smoothstep(0.1,0.26,s)*smoothstep(0.3,0.76,foam)*(1.0-0.45*s);
float env=smoothstep(0.02,0.13,s)*(1.0-smoothstep(0.46,0.98,s))*(1.0-smoothstep(0.76,0.98,w));
float a=clamp((arm*(0.65+0.35*chev)+wash*0.85)*env,0.0,1.0)*(0.15+0.28*day);
if(a<0.004)discard;
vec3 col=mix(vec3(0.16,0.35,0.46),vec3(0.76,0.9,0.96),day)*(0.86+0.24*foam);
gl_FragColor=vec4(col,a);}`;
// Hull matrix on the sea: heave from the height, pitch along the keel, roll across the beam (all from seaHeight).
function ride(m,x,z,heading,length,beam,t,level=SEA_LEVEL,seaHeight=planSea,heave=HEAVE){
  const c=Math.cos(heading),s=Math.sin(heading),fx=c*length*.4,fz=-s*length*.4,sx=s*beam*.5,sz=c*beam*.5;
  const pitch=Math.atan2(seaHeight(x+fx,z+fz,t)-seaHeight(x-fx,z-fz,t),length*.8),roll=-Math.atan2(seaHeight(x+sx,z+sz,t)-seaHeight(x-sx,z-sz,t),beam);
  e.set(roll,heading,pitch,'YZX');q.setFromEuler(e);v.set(x,level+heave*seaHeight(x,z,t),z);return m.compose(v,q,one);
}
// seaHeight(x,z,t): the surface the hulls float on. On the island hulls follow it in full.
export function createHarbour({group,load,seaHeight=planSea}){
  const holder=new THREE.Group();holder.name='harbour';group.add(holder);
  const island=landActive(),level=island?0:SEA_LEVEL,heave=island?1:HEAVE,buoyAt=island?ISLAND_BUOYS:BUOYS;
  if(island)holder.userData.world=true;
  const poses=craftPoses(0),m=new THREE.Matrix4(),turn=new THREE.Matrix4(),zero=new THREE.Matrix4().makeScale(0,0,0);
  const wakeTime={value:0},wakeDay={value:1};
  const wakeGeo=new THREE.PlaneGeometry(1,1);wakeGeo.rotateX(-Math.PI/2);wakeGeo.translate(-.38,0,0);
  const wakeMat=new THREE.ShaderMaterial({uniforms:{time:wakeTime,day:wakeDay},vertexShader:WAKE_VERTEX,fragmentShader:WAKE_FRAGMENT,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  if(island)wakeMat.defines={SW_WORLD:''};
  const wakes=new THREE.InstancedMesh(wakeGeo,wakeMat,CRAFT.length);wakes.name='harbour-wakes';wakes.renderOrder=11;wakes.frustumCulled=false;wakes.castShadow=false;holder.add(wakes);
  let tier='high',lod=null,parts=new Map(),travel=0,started=false,disposed=false,rigAngle=0,lampOn=false;
  const rigTurn=name=>name==='rig'?turn.makeRotationY(rigAngle):null,lampTurn=name=>name==='lamp'&&!lampOn?zero:null;
  // What the race boat must not sail through, reused from call to call: craft() is every moving craft with its pose
  // (world), circles() the same as {x, z, r} with the long barge as three of them, and the channel buoys.
  const craft=CRAFT.map((c,i)=>({id:c.id,pose:poses[i],length:c.length,beam:c.beam}));
  const rings=[];
  function circles(){
    let n=0;const add=(x,z,r)=>{const o=rings[n]||(rings[n]={x:0,z:0,r:0});o.x=x;o.z=z;o.r=r;n++;};
    for(const c of craft){const {x,z,heading}=c.pose;
      if(c.length>3*c.beam){const step=c.length/3,dx=Math.cos(heading),dz=-Math.sin(heading);for(let k=-1;k<=1;k++)add(x+dx*step*k,z+dz*step*k,Math.max(c.beam,step)/2);}
      else add(x,z,(c.length+c.beam)/4);}
    for(const [x,z]of buoyAt)add(x,z,.8);
    rings.length=n;return rings;
  }
  async function build(level){
    lod=level;const ids=[...new Set([...CRAFT.map(c=>c.asset),'harbour-buoy'])],loaded=await Promise.allSettled(ids.map(id=>load(id,level)));
    if(disposed||lod!==level)return;
    for(const p of parts.values())p.dispose();holder.clear();holder.add(wakes);parts=new Map();
    ids.forEach((id,i)=>{if(loaded[i].status!=='fulfilled')return;
      const p=createPartInstances(loaded[i].value,id==='sail-skiff'?3:id==='harbour-buoy'?BUOYS.length:1,{movable:['rig','lamp']});
      p.meshes.forEach(x=>{x.castShadow=false;x.userData.world=island;holder.add(x);});parts.set(id,p);});
  }
  return {
    start(){if(started)return;started=true;void build(tier==='low'?2:1);},
    setTier(value){tier=value;wakes.visible=tier!=='low';const level=tier==='low'?2:1;if(started&&level!==lod)void build(level);},
    // time: the atmosphere clock (frozen under reduced motion); day: 1 day .. 0 night; wind: atmosphere.wind().
    update(time,day,wind,animated=true){
      if(tier!=='low')travel=time;
      if(island)for(let i=0;i<CRAFT.length;i++){const c=CRAFT[i];routePose(ISLAND_ROUTES[c.id],c.speed*travel,poses[i]);if(c.speed<0)poses[i].heading+=Math.PI;}
      else craftPoses(travel,poses);
      wakeDay.value=day;if(animated&&tier!=='low')wakeTime.value=time;wakes.visible=tier!=='low';
      for(let i=0;i<CRAFT.length;i++){const c=CRAFT[i],pose=poses[i];
        if(wakes.visible){e.set(0,pose.heading,0,'YZX');q.setFromEuler(e);v.set(pose.x,level+seaHeight(pose.x,pose.z,time)*(island?1:HEAVE*.35)+(island?.06:.03),pose.z);ws.set(c.length*1.85,1,c.beam*2.3);wakes.setMatrixAt(i,m.compose(v,q,ws));}
        const p=parts.get(c.asset);if(!p)continue;
        // The boom swings to leeward: towards the side the wind blows to, further in gusts.
        const across=wind.x*Math.sin(pose.heading)+wind.z*Math.cos(pose.heading);rigAngle=(across>=0?1:-1)*(.35+.4*wind.strength)+.06*Math.sin(time*1.3+i);
        p.set(SLOT[i],ride(m,pose.x,pose.z,pose.heading,c.length,c.beam,time,level,seaHeight,heave),rigTurn);}
      if(wakes.visible)wakes.instanceMatrix.needsUpdate=true;
      const buoys=parts.get('harbour-buoy');
      if(buoys)for(let i=0;i<BUOYS.length;i++){lampOn=day<.5&&(!animated||(time+i*.5)%3<.45);buoys.set(i,ride(m,buoyAt[i][0],buoyAt[i][1],i*.9,1.6,1.6,time,level,seaHeight,heave),lampTurn);}
      for(const p of parts.values())p.commit();
    },
    barge:()=>poses[1],
    craft:()=>craft,
    circles:()=>circles(),
    meshes:id=>parts.get(id)?.meshes||[],
    stats:()=>({craft:CRAFT.filter(c=>parts.has(c.asset)).length,buoys:parts.has('harbour-buoy')?BUOYS.length:0,wakes:wakes.visible?CRAFT.length:0,lod,travel:+travel.toFixed(1)}),
    dispose(){disposed=true;for(const p of parts.values())p.dispose();parts.clear();wakes.dispose();wakeGeo.dispose();wakeMat.dispose();holder.removeFromParent();},
  };
}
