import * as THREE from 'three';
import { createNavigator } from './sysworld-navigation.js';
import {bodyShape} from './sysworld-traffic.js';
import {groundHeight} from './sysworld-exploration.js';

// Five robots who walk the long streets. Their routes are streets, not claimed data flows. The inner north-south
// streets are canals now, so the circuits run along the outer streets and cross the water on the bridges.
export const routes = [
  [[-67,-77],[67,-77],[67,-32],[-67,-32]],
  [[-67,-32],[67,-32],[67,13],[-67,13]],
  [[-67,13],[67,13],[67,59],[-67,59]],
  [[-67,-77],[67,-77],[67,13],[-67,13]],
  [[-67,-32],[67,-32],[67,59],[-67,59]],
];
const ROLES=['courier','technician','archivist'];
export function createCityLife(scene, districts, options) {
  let disposed=false, time=0, robotsLoaded=false, robotError=false, latestEvent=0, canAnimate=false;
  const group=new THREE.Group();group.name='city-life';scene.add(group);
  // Residents steer around street furniture and each other instead of following fixed clocks.
  const traffic=options.traffic,bodies=[];
  const navigator=createNavigator({routes,obstacles:options.obstacles||[],blocked:(a,x,z)=>{
    const body=bodies[a.route],point=body?{...body,x,z}:null;return body?!traffic.clear(body,point,point):false;
  }});
  const geometry=new Set(), materials=new Set(), signalMaterials=[];
  const residents=[], signals=[];
  const residentShape=model=>{const box=new THREE.Box3().setFromObject(model),half=Math.min(.35,(box.max.x-box.min.x)/2);
    const shape=bodyShape({min:[-half,box.min.y,-half],max:[half,box.max.y,half]});shape.circles=[{x:0,z:0,r:shape.reach}];return shape;};
  const ownGeometry=g=>(geometry.add(g),g), ownMaterial=m=>(materials.add(m),m);
  const ringGeometry=ownGeometry(new THREE.TorusGeometry(1,.013,5,64));
  for(const d of districts) {
    const material=ownMaterial(new THREE.MeshBasicMaterial({color:0x71b8ce,transparent:true,opacity:.08,depthWrite:false,toneMapped:false}));
    const ring=new THREE.Mesh(ringGeometry,material);ring.rotation.x=Math.PI/2;
    ring.position.set(d.x,.6,d.z);ring.scale.setScalar(d.radius*1.12);group.add(ring);
    signals.push({id:d.id,ring,material,state:'unknown',eventUntil:0,color:new THREE.Color(0x71818d)});
  }
  // One bounded packet pool, driven by confirmed action metadata on the existing RAF.
  const links=new Map(), packets=[], lastPacket=new Map(), createdAt=Date.now(), duration=3000;
  const core=districts.find(d=>d.id==='agent'), normal=new THREE.Vector3(0,0,1), tangent=new THREE.Vector3();
  const colors={memory:0xc1a3ff,graph:0xffd394,infra:0x79bdff,integrations:0x75ebd6,missions:0x9caeff,operations:0xffb883};
  if(core) for(const d of districts) if(d!==core) {
    const start=new THREE.Vector3(core.x,core.height+3,core.z), end=new THREE.Vector3(d.x,d.height+4,d.z);
    const middle=start.clone().lerp(end,.5);middle.y=Math.max(start.y,end.y)+12;
    const curve=new THREE.QuadraticBezierCurve3(start,middle,end);
    const material=ownMaterial(new THREE.LineBasicMaterial({color:colors[d.id],transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
    const line=new THREE.Line(ownGeometry(new THREE.BufferGeometry().setFromPoints(curve.getPoints(48))),material);
    line.visible=false;group.add(line);links.set(d.id,{curve,line});
  }
  const waveGeometry=ownGeometry(new THREE.TorusGeometry(1,.06,5,40,Math.PI*.95));
  for(let i=0;i<12;i++) {
    const waves=[];
    for(let j=0;j<4;j++) {
      const material=ownMaterial(new THREE.MeshBasicMaterial({color:0x9dddff,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
      const mesh=new THREE.Mesh(j===3?ringGeometry:waveGeometry,material);mesh.visible=false;group.add(mesh);waves.push(mesh);
    }
    packets.push({at:-Infinity,waves,link:null});
  }
  function transmit(e, now) {
    if(!canAnimate || options.active?.()===false || e.at<createdAt || now-e.at>duration || e.at>now ||
        !['started','succeeded','failed','sanitized','progress'].includes(e.state)) return;
    const incoming=e.to==='agent', district=incoming?e.from:e.to;
    if((!incoming&&e.from!=='agent') || !links.has(district))return;
    const key=district+':'+incoming;
    if(e.at-(lastPacket.get(key)??-Infinity)<450)return;
    lastPacket.set(key,e.at);
    const packet=packets.reduce((a,b)=>a.at<b.at?a:b);
    Object.assign(packet,{at:e.at,link:links.get(district),incoming,from:e.from,to:e.to,state:e.state});
    packet.waves.forEach(m=>m.material.color.setHex(e.state==='failed'?0xff6659:colors[district]));
  }
  function updatePackets(animated) {
    const now=Date.now();links.forEach(l=>{l.line.visible=false;});
    for(const p of packets) {
      if(!animated || options.active?.()===false)p.at=-Infinity;
      const age=(now-p.at)/duration, live=age>=0&&age<1;
      p.waves.forEach(m=>{m.visible=false;});if(!live||!p.link)continue;
      p.link.line.visible=true;p.link.line.material.opacity=.12*Math.sin(age*Math.PI);
      for(let j=0;j<3;j++) {
        const travel=(age-j*.075)/.75;if(travel<0||travel>1)continue;
        const t=p.incoming?1-travel:travel, mesh=p.waves[j];
        p.link.curve.getPoint(t,mesh.position);p.link.curve.getTangent(t,tangent);
        if(p.incoming)tangent.negate();mesh.quaternion.setFromUnitVectors(normal,tangent);
        mesh.rotateZ(Math.PI*.525);mesh.scale.setScalar(1.2+Math.sin(travel*Math.PI)*3.5);
        mesh.material.opacity=Math.sin(travel*Math.PI)*.8;mesh.visible=true;
      }
      const arrival=(age-.74)/.26;
      if(arrival>0) {
        const receiver=p.waves[3];p.link.curve.getPoint(p.incoming?0:1,receiver.position);
        receiver.rotation.set(-Math.PI/2,0,0);receiver.scale.setScalar(1+arrival*8);
        receiver.material.opacity=(1-arrival)*.6;receiver.visible=true;
      }
    }
  }
  routes.forEach((corners,i)=>{
    const root=new THREE.Group();root.name='city-robot-'+(i+1);group.add(root);
    root.visible=false;
    residents.push({shadow:options.shadows?.claim()||null,root,agent:navigator.agents[i],lastX:0,lastZ:0,gait:0,mixer:null,clip:null});
  });
  async function loadRobots() {
    try {
      await options.island.ready;
      for(const [i,r] of residents.entries()) {
        const model=await options.island.model('robot-'+ROLES[i%3],1);if(disposed)return;
        r.root.add(model.root);r.root.visible=true;
        r.mixer=new THREE.AnimationMixer(model.root);
        r.walk=r.mixer.clipAction(model.animations.find(c=>c.name==='walk'));r.idle=r.mixer.clipAction(model.animations.find(c=>c.name==='idle'));
        r.walk.play();r.idle.play();
        if(traffic){
          const a=r.agent,shape=residentShape(model.root);let body=null;
          for(let tries=0;tries<600&&!body;tries++){body=traffic.register('patrol-'+i,shape,{x:a.x,y:groundHeight(a.x,a.z),z:a.z,heading:a.heading},1);if(!body)navigator.seek(a,a.s+1);}
          if(body){bodies[i]=body;options.society?.patrol(body.id,body,r.root,(held,position)=>{
            a.held=held;
            // A traffic body that was moved to a free spot (a patrol boxed in beside a tram) must not snap the robot there.
            if(position&&r.placed&&Math.hypot(r.root.position.x-position.x,r.root.position.z-position.z)>1.5)r.glide={t:0,x:r.root.position.x,z:r.root.position.z};
            if(position)navigator.adopt(a,position);
          });}
          else{r.root.visible=false;a.held=true;}
        }
      }
      robotsLoaded=true;update(0,false);
    } catch(error) {if(!disposed){robotError=true;options.onError?.(error);if(!options.onError)console.error(error);}}
  }
  function attachLandmarks(landmarks) {
    signalMaterials.forEach(m=>{m.dispose();materials.delete(m);});signalMaterials.length=0;
    const ops=landmarks.children.find(n=>n.userData.district==='operations');
    ops?.getObjectByName('signal')?.traverse(n=>{
      if(!n.isMesh)return;
      const clone=m=>{const copy=ownMaterial(m.clone());signalMaterials.push(copy);return copy;};
      n.material=Array.isArray(n.material)?n.material.map(clone):clone(n.material);
    });
  }
  function setData(entities, events=[]) {
    for(const s of signals) {
      const e=entities.find(e=>e.id===s.id);
      s.state=!e||e.stale?'unknown':e.state;
      s.color.setHex(s.state==='error'?0xff493e:s.state==='running'?0x70ebd3:s.state==='unknown'?0x71818d:0x71b8ce);
      s.material.color.copy(s.color);
    }
    const now=Date.now();
    for(const e of [...events].reverse())if(e.id>latestEvent) {
      transmit(e,now);
      if(canAnimate&&e.at>=createdAt&&options.active?.()!==false)options.society?.event(e);
      if(now-e.at<6000){const s=signals.find(s=>s.id===e.district);if(s)s.eventUntil=e.at+5000;}
    }
    latestEvent=Math.max(latestEvent,...events.map(e=>e.id));
  }
  function update(dt, animated) {
    if(disposed)return;canAnimate=animated;updatePackets(animated);
    const step=animated?Math.min(.1,Math.max(0,dt)):0;
    const before=traffic?navigator.agents.map(a=>({...a})):null;
    if(animated&&step>0){time+=step;navigator.step(step);}
    for(const [i,r]of residents.entries()) {
      const a=r.agent, moving=Math.hypot(a.vx,a.vz);
      const position=(!animated||a.held)&&bodies[i]?bodies[i]:a;
      // The walk clip belongs to the distance a robot covers; one that stands, stands.
      const distance=Math.hypot(position.x-r.lastX,position.z-r.lastZ);
      const moved=distance>.5?0:distance;
      r.lastX=position.x;r.lastZ=position.z;
      r.gait=THREE.MathUtils.damp(r.gait,Math.min(1,moved/Math.max(step,1e-4)/1.2),6,step);
      if(r.mixer&&step>0){
        r.walk.setEffectiveWeight(r.gait);r.idle.setEffectiveWeight(1-r.gait);
        r.walk.timeScale=Math.max(.4,moved/step/1.65);r.mixer.update(step);
      }
      let shownX=position.x,shownZ=position.z;
      if(r.glide){
        // Ease the shown robot from its old place to the body (smoothstep), with a short rise in the middle.
        r.glide.t+=step/1;const k=Math.min(1,r.glide.t),e=k*k*(3-2*k);
        shownX=r.glide.x+(position.x-r.glide.x)*e;shownZ=r.glide.z+(position.z-r.glide.z)*e;
        if(k>=1)r.glide=null;
      }
      r.placed=true;
      const floor=groundHeight(shownX,shownZ);
      r.root.position.set(shownX,floor,shownZ);
      r.root.rotation.y=position.heading;
      if(r.shadow){if(r.root.visible)r.shadow.set(shownX,floor,shownZ,.62,.5);else r.shadow.hide();}
      if(animated&&bodies[i]&&!a.held){
        const b=bodies[i],next={x:a.x,y:groundHeight(a.x,a.z),z:a.z,heading:a.heading};
        if(r.escape&&time<r.escape.until){next.x=b.x+r.escape.x*step*1.8;next.z=b.z+r.escape.z*step*1.8;next.heading=b.heading;}
        else r.escape=null;
        if(!traffic.clear(b,b,next,false)&&traffic.clear(b,b,{...next,heading:b.heading},false))next.heading=b.heading;
        const distance=Math.hypot(next.x-b.x,next.z-b.z);
        traffic.propose(b,next,(accepted,b)=>{
        r.wait=accepted&&distance>.002?0:(r.wait||0)+step;
        if(r.escape&&accepted)navigator.adopt(a,b);
        if(r.wait>2.5){
          const fx=Math.sin(b.heading),fz=Math.cos(b.heading);
          for(const [x,z]of [[fz,-fx],[-fz,fx],[fx,fz],[-fx,-fz]])if(traffic.clear(b,b,{...b,x:b.x+x*2.5,z:b.z+z*2.5})){
            r.escape={x,z,until:time+2};break;
          }
          r.wait=0;
        }
        if(!accepted){const blocked=(a.trafficWait||0)+step;Object.assign(a,before[i]);a.speed=0;a.vx=a.vz=0;a.trafficWait=blocked;
          if(blocked>2.5){if(a.state!=='turn'){a.dir=-a.dir;a.lane=-a.lane;a.laneTarget=2.2;a.state='turn';a.turns++;}else a.state='cruise';a.trafficWait=0;}}
        else{a.trafficWait=0;a.heading=b.heading;}
        if(!r.glide)r.root.position.set(b.x,b.y,b.z);r.root.rotation.y=b.heading;
        });
      }
    }
    for(const s of signals) {
      const pulse=animated ? .5+.5*Math.sin(time*(s.state==='error'?3.2:1.8)) : .5;
      const active=s.state==='error'||s.state==='running'||s.eventUntil>Date.now();
      s.material.opacity=s.state==='unknown'?.03:active?.2+pulse*.46:.065;
      s.ring.scale.setScalar(districts.find(d=>d.id===s.id).radius*1.12*(1+(active&&animated?pulse*.035:0)));
      if(s.id==='operations')for(const m of signalMaterials) {
        m.color.copy(s.color);m.emissive?.copy(s.color);
        m.emissiveIntensity=s.state==='error'?1.1+pulse*2.2:s.state==='unknown'?.08:.55;
      }
    }
  }
  function dispose() {
    if(disposed)return;disposed=true;options.signal?.removeEventListener('abort',dispose);
    group.removeFromParent();geometry.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());residents.length=0;signalMaterials.length=0;
    bodies.forEach(b=>traffic.remove(b.id));
  }
  options.signal?.addEventListener('abort',dispose,{once:true});
  if(options.signal?.aborted)dispose();else if(options.island)void loadRobots();
  return {update,setData,attachLandmarks,dispose,
    stats:()=>({robots:robotsLoaded?residents.filter(r=>r.root.visible).length:0,robotError,time,navigation:{...navigator.stats(),gaits:residents.map(r=>+(r.gait||0).toFixed(2)),held:residents.map(r=>!!r.agent.held),enabled:residents.map(r=>!!bodies[residents.indexOf(r)]?.enabled)},
      positions:residents.map(r=>r.root.position.toArray()),
      transmissions:packets.filter(p=>p.waves.some(m=>m.visible)).map(p=>({from:p.from,to:p.to,state:p.state,age:Date.now()-p.at})),
      signals:signals.map(s=>({id:s.id,state:s.state,intensity:s.material.opacity})),
    })};
}
