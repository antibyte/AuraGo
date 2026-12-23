import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import {createExperience} from '../ui/js/desktop/apps/sysworld-experience.js';
import {districts} from '../ui/js/desktop/apps/sysworld-scene.js';
import {streetCurve} from '../ui/js/desktop/apps/sysworld-navigation.js';
import {interiors,streets,stations,tramWaypoints,surfaces,streetAt,dronePad,skyDeck} from '../ui/js/desktop/apps/sysworld-layout.js';
import {installCityColliders,kitCatalog} from '../ui/js/desktop/apps/sysworld-colliders.js';
import {createTraffic} from '../ui/js/desktop/apps/sysworld-traffic.js';
import vm from 'node:vm';
import {walkFree} from '../ui/js/desktop/apps/sysworld-island-city-walk.js';
import {islandStub} from './system-world-island-stub.mjs';

// The stepped tower solids leave the lift shaft and the whole crown terrace free, but keep the crown solid.
{
  const v1=JSON.parse(await fs.readFile('ui/3d/system-world/v1/manifest.json','utf8')),city=createTraffic(),lift=skyDeck.lift;
  installCityColliders(city,kitCatalog(v1,JSON.parse(await fs.readFile('ui/3d/system-world/v3/manifest.json','utf8'))),districts,[]);
  const walker={id:'walker',circles:[{x:0,z:0,r:.24}],minY:-2.3,maxY:.4,reach:.24};
  for(let y=lift.base+lift.cab+2.4;y<skyDeck.floor+lift.cab+2.4;y+=.5)assert.ok(city.clear(walker,{x:lift.x,y,z:lift.z,heading:0},{x:lift.x,y:y+.5,z:lift.z,heading:0}),'Lift shaft blocked at '+y);
  for(let a=0;a<360;a+=10)for(const r of[skyDeck.inner,6,skyDeck.outer]){
    const p={x:Math.sin(a*Math.PI/180)*r,y:skyDeck.floor+2.4,z:skyDeck.z-Math.cos(a*Math.PI/180)*r,heading:0};
    assert.ok(city.clear(walker,p,p),`Sky deck blocked at ${a}°, r=${r}`);
  }
  assert.equal(city.clear(walker,{x:0,y:skyDeck.floor+2.4,z:skyDeck.z,heading:0},{x:0,y:skyDeck.floor+2.4,z:skyDeck.z,heading:0}),false,'Crown stays solid');
}

// The classic HUD draws its plan (map, compass) from mirrored constants; they must match the renderer layout.
{
  const context={window:{}};vm.runInNewContext(await fs.readFile('ui/js/desktop/apps/sysworld-hud.js','utf8'),context);
  const hud=JSON.parse(JSON.stringify({districts:context.window.SysWorld.districts,map:context.window.SysWorld.map}));
  assert.deepEqual(hud.districts.map(d=>[d[0],d[3],d[4],d[5]]),districts.map(d=>[d.id,d.x,d.z,d.radius]),'HUD district plan');
  assert.deepEqual(hud.map,{island:[streets.minX,streets.minZ,streets.maxX,streets.maxZ],xs:streets.xs,zs:streets.zs,halfWidth:streets.halfWidth,
    tram:tramWaypoints,stops:stations.map(s=>[s.platformX,s.platformZ]),pavilions:interiors.map(r=>[r.x,r.z]),pavilion:interiors[0].width,pad:[dronePad.x,dronePad.z]},'HUD street plan');
}

// Check the complete moving vehicle footprint, including its overhang at bends,
// against the road actually used by the renderer, not a second expected route.
const route=streetCurve(tramWaypoints),p=new THREE.Vector3(),tangent=new THREE.Vector3();
const island=await islandStub();
const tramBounds=island.manifest.assets.find(a=>a.id==='tram').lods[0].bounds;
// Passenger sight lines must stay clear through both side bays and closed doors at every LOD.
for(const lod of island.manifest.assets.find(a=>a.id==='tram').lods){
  const {root}=await island.model('tram',lod.level);
  root.updateMatrixWorld(true);
  const sight=new THREE.Raycaster();
  for(const z of[-1.5,0,1.5])for(const y of[2.1,2.4,2.7])for(const side of[-1,1]){
    for(const outside of[false,true]){
      sight.set(new THREE.Vector3(outside?side*2:0,y,z),new THREE.Vector3(outside?-side:side,0,0));
      assert.ok(!sight.intersectObject(root,true).some(h=>h.distance<2&&h.object.material.name!=='glass'),`Tram LOD${lod.level} side window blocked at ${[side,y,z]}, outside=${outside}`);
    }
  }
  sight.set(new THREE.Vector3(0,1.6,2.5),new THREE.Vector3(1,0,0));
  assert.ok(sight.intersectObject(root,true).length,'Retain the solid panel below the window');
}
for(let n=0;n<4096;n++){
  route.getPointAt(n/4096,p);route.getTangentAt(n/4096,tangent);
  for(const forward of[tramBounds.min[2],-2,0,2,tramBounds.max[2]])for(const side of[tramBounds.min[0],0,tramBounds.max[0]]){
    const x=p.x+tangent.x*forward-tangent.z*side,z=p.z+tangent.z*forward+tangent.x*side;
    assert.ok(streetAt(x,z,streets.laneHalfWidth),`Tram leaves carriageway at ${x}, ${z}`);
  }
}
for(const s of stations){
  let distance=Infinity;for(let n=0;n<4096;n++){route.getPointAt(n/4096,p);distance=Math.min(distance,Math.hypot(p.x-s.x,p.z-s.z));}
  assert.ok(distance<.15,'Station is on the driven route: '+s.id);
}
for(const r of interiors){
  for(let x=r.x-6.2;x<=r.x+6.2;x+=.2)for(let z=r.z-6.2;z<=r.z+6.2;z+=.2)
    assert.ok(!streetAt(x,z),'Pavilion intersects road/pavement: '+r.id);
}
assert.ok(surfaces.room-surfaces.quay>=.06&&surfaces.quay-surfaces.ground>=.06,'Separate exposed ground surfaces, no coplanar overlay');

const originalFetch=globalThis.fetch,originalStorage=globalThis.localStorage;
globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
globalThis.fetch=async name=>{
  const file=String(name).split('/').at(-1);assert.match(file,/^[\w.-]+$/);
  const bytes=await fs.readFile('ui/3d/system-world/v2/'+file);
  return {ok:true,json:async()=>JSON.parse(bytes),arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
};
// The island kit's models carry their design name, so the rays below can tell floors from furniture.
const loadModel=island.model;
island.model=async(id,level)=>{const loaded=await loadModel(id,level);loaded.root.traverse(n=>{if(n.isMesh)n.userData.worldAsset=id;});return loaded;};
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),errors=[];
camera.position.set(0,2.56,66);
const experience=createExperience(scene,{island,camera,districts,tier:'high',assetURL:x=>x,reduced:()=>false,active:()=>true,onError:e=>errors.push(e)});
const wait=async check=>{for(let n=0;n<400;n++){if(errors.length)throw errors[0];if(check())return;await new Promise(r=>setTimeout(r,10));}throw Error('World did not load');};
const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
function floorAt(x,z,height){
  scene.updateMatrixWorld(true);ray.set(new THREE.Vector3(x,height+.1,z),down);
  const hits=ray.intersectObjects(scene.children,true).filter(h=>['quay-pavilion','pavilion-lift'].includes(h.object.userData.worldAsset));
  return hits[0]?.point.y;
}
// The island city draws the pavilions (sysworld-island-city.js): one at every room, at plan height 0.
const pavilions=new THREE.Group();scene.add(pavilions);
async function showPavilions(level){
  pavilions.clear();
  for(const r of interiors){const {root}=await island.model('quay-pavilion',level);root.position.set(r.x,0,r.z);pavilions.add(root);}
}
await showPavilions(0);
try{
  await wait(()=>experience.stats().trams===2);
  // The island's quay is part of the city ground (sysworld-city-ground.js), no tile models lie on it any more: what
  // remains to hold is that the pavilions' forecourt is dry and walkable from end to end.
  for(let x=-60;x<75;x+=4)assert.ok(walkFree({x,z:77},{x:x+4,z:77}),'Quay walk blocked at '+x);
  // Actual exported meshes, including instance transforms, must leave the
  // carriageway free. Decorations and architecture cannot occupy a traffic lane.
  const roadObstacles=new Set(['station','garden','bench','arcade','landing-pad','charger','cooler','service-cart','quay-pavilion','pavilion-door','pavilion-lift']);
  scene.updateMatrixWorld(true);
  scene.traverse(node=>{
    if(!node.isMesh||!roadObstacles.has(node.userData.worldAsset))return;
    node.geometry.computeBoundingBox();
    const count=node.isInstancedMesh?node.count:1;
    for(let i=0;i<count;i++){
      const matrix=new THREE.Matrix4();if(node.isInstancedMesh)node.getMatrixAt(i,matrix);
      matrix.premultiply(node.matrixWorld);const box=node.geometry.boundingBox.clone().applyMatrix4(matrix);
      if(box.min.y>3.5)continue;
      for(let x=box.min.x;x<=box.max.x;x+=.2)for(let z=box.min.z;z<=box.max.z;z+=.2)
        assert.ok(!streetAt(x,z,streets.laneHalfWidth),`${node.userData.worldAsset} blocks traffic at ${x}, ${z}`);
    }
  });
  for(const r of interiors){
    camera.position.set(r.x,2.4+surfaces.room,r.doorZ+2);experience.update(0,false,'street');
    await wait(()=>experience.stats().rooms.includes(r.id));
    assert.ok(Math.abs(floorAt(r.x,r.z-3,surfaces.room)-surfaces.room)<.005,'Ground floor matches rendered GLB: '+floorAt(r.x,r.z-3,surfaces.room));
    camera.position.set(r.liftX,2.4+surfaces.room,r.liftZ);experience.update(0,false,'street');
    assert.equal(experience.interaction()?.kind,'lift');experience.interact();
    for(let i=0;i<200;i++)experience.update(.05,true,'street');
    assert.equal(experience.stats().ride,null);
    assert.ok(Math.abs(camera.position.y-(surfaces.gallery+2.4))<.001);
    assert.ok(Math.abs(floorAt(r.liftX,r.liftZ,surfaces.gallery)-surfaces.gallery)<.005,'Rendered lift meets landing height');
    // The raised lift leaves an open pit behind (quay-pavilion, pavilion.py).
    assert.ok(!(floorAt(r.liftX,r.liftZ,surfaces.room)>surfaces.room-.05),'No ground-floor mesh coplanar with the parked lift: '+floorAt(r.liftX,r.liftZ,surfaces.room));
    for(let x=r.liftX;x>=r.x-4;x-=.1){
      assert.ok(experience.move(x,r.liftZ,camera.position),'Can exit lift and traverse upper floor: '+r.id);
      camera.position.x=x;
      // A threshold on the gallery edge closes the joint to the deck; 2 cm of play remain.
      assert.ok([-.01,0,.01].some(d=>Math.abs(floorAt(x+d,r.liftZ,surfaces.gallery)-surfaces.gallery)<.03),`No invisible floor/unsupported gap: x=${x}, actual=${floorAt(x,r.liftZ,surfaces.gallery)}`);
      assert.equal(experience.floor(x,r.liftZ),surfaces.gallery);
    }
    assert.equal(experience.move(r.x,r.z-1,camera.position),false,'Atrium has no imaginary upper floor');
    camera.position.set(r.liftX,2.4+surfaces.gallery,r.liftZ);experience.update(0,false,'street');experience.interact();
    for(let i=0;i<200;i++)experience.update(.05,true,'street');
    assert.ok(Math.abs(camera.position.y-(surfaces.room+2.4))<.001);
    assert.ok(Math.abs(floorAt(r.liftX,r.liftZ,surfaces.room)-surfaces.room)<.005);
  }
  // Sky deck: rendered floor, cab alignment at both landings, walkable ring and bridge, viewers.
  const lift=skyDeck.lift,hitY=(asset,x,z,from)=>{scene.updateMatrixWorld(true);ray.set(new THREE.Vector3(x,from,z),down);return ray.intersectObjects(scene.children,true).find(h=>h.object.userData.worldAsset===asset)?.point.y;};
  assert.equal(experience.stats().sky.ready,true);assert.equal(experience.stats().telescopes,skyDeck.telescopes.length+interiors.length);
  for(const [x,z]of[[5,-12],[-6,-12],[0,-5],[0,-19.5],[4,-16]])assert.ok(Math.abs(hitY('sky-deck',x,z,90)-skyDeck.floor)<.015,'Rendered deck floor (bronze inlays lie up to 14 mm proud) at '+[x,z]);
  // An idle cab makes occasional trips while nobody is near; call it down first.
  camera.position.set(lift.x,lift.base+2.4,lift.z-2);experience.update(0,false,'street');
  if(experience.interaction()?.kind==='skycall'){experience.interact();for(let i=0;i<300&&experience.stats().sky.moving;i++)experience.update(.05,true,'street');experience.update(0,false,'street');}
  assert.ok(Math.abs(hitY('sky-lift',lift.x+.4,lift.z+.4,lift.base+1)-(lift.base+lift.cab))<.005,'Parked cab rests just above the podium');
  assert.equal(experience.interaction()?.kind,'skyup');experience.interact();
  for(let i=0;i<400&&experience.stats().ride;i++)experience.update(.05,true,'street');
  assert.equal(experience.stats().ride,null);assert.ok(Math.abs(camera.position.y-(skyDeck.floor+lift.cab+2.4))<.01,'Arrives at the deck');
  assert.ok(Math.abs(hitY('sky-lift',lift.x+.4,lift.z+.4,skyDeck.floor+1)-(skyDeck.floor+lift.cab))<.01,'Upper landing meets the deck');
  assert.ok(experience.move(lift.x-1.6,lift.z,camera.position),'Bridge joins cab and deck');
  for(let a=0;a<360;a+=15)assert.ok(experience.move(Math.sin(a*Math.PI/180)*6,skyDeck.z-Math.cos(a*Math.PI/180)*6,camera.position),'Deck ring walkable at '+a);
  assert.equal(experience.move(0,skyDeck.z+2,camera.position),false,'Crown is not walkable');
  assert.equal(experience.move(0,skyDeck.z+8.7,camera.position),false,'No walking past the balustrade');
  assert.equal(experience.floor(-6,skyDeck.z),skyDeck.floor);
  experience.update(0,false,'street');assert.equal(experience.interaction()?.kind,'skydown');experience.interact();
  for(let i=0;i<400&&experience.stats().ride;i++)experience.update(.05,true,'street');
  assert.ok(Math.abs(camera.position.y-(lift.base+lift.cab+2.4))<.01,'Returns to the podium');
  assert.equal(experience.move(lift.x-1.6,lift.z,{x:6.5,y:skyDeck.floor+2.4,z:lift.z}),false,'Bridge ends at the empty shaft');
  experience.visit('skydeck');experience.update(0,false,'street');assert.equal(experience.interaction()?.kind,'telescope');
  const fov=camera.fov,standing=camera.position.clone();experience.interact();
  for(let i=0;i<40;i++)experience.update(.05,true,'street');
  const view=experience.stats().scope;
  assert.ok(view&&view.target&&view.target!=='agent'&&districts.some(d=>d.id===view.target),'Deck viewer aims at a district: '+JSON.stringify(view));
  assert.ok(camera.fov<fov/2.5,'Viewer zooms in');assert.ok(experience.zoom(-900));for(let i=0;i<40;i++)experience.update(.05,true,'street');assert.ok(camera.fov<8);
  assert.equal(experience.scoping(),true);experience.endRide();
  assert.equal(camera.fov,fov);assert.ok(camera.position.distanceTo(standing)<.001);assert.equal(experience.stats().scope,null);
  const gallery=interiors[0];camera.position.set(gallery.x-2.2,surfaces.gallery+2.4,gallery.z+2.2);experience.update(0,false,'street');
  assert.equal(experience.interaction()?.kind,'telescope');experience.interact();experience.update(.05,true,'street');
  assert.ok(experience.stats().scope?.target,'Gallery viewer looks over a district');experience.endRide();
  for(const [quality,level] of [['medium',1],['low',2]]){
    await experience.setTier(quality);await showPavilions(level);
    for(const r of interiors)assert.ok(Math.abs(floorAt(r.x,r.liftZ,surfaces.gallery)-surfaces.gallery)<.005,'Gallery stays aligned after LOD change');
  }
  experience.visit('infra');experience.update(0,false,'street');experience.interact();
  experience.visit('infra');experience.update(0,false,'street');experience.interact();
  for(let i=0;i<2400&&experience.stats().ride!=='tram';i++)experience.update(.05,true,'street');
  assert.equal(experience.stats().ride,'tram','The station platform must allow boarding');
  scene.updateMatrixWorld(true);ray.set(camera.position,camera.getWorldDirection(new THREE.Vector3()));
  assert.ok(!ray.intersectObjects(scene.children,true).some(h=>h.distance<4.3&&h.object.userData.worldAsset==='tram'),'The passenger must see through the actual end window');
  experience.endRide();
  assert.equal(errors.length,0);
  console.log('World layout: 4096 swept tram poses, 7 stops, rendered object footprints, 3 galleries, GLB lift/floor alignment and the sky deck (shaft, landings, ring, viewers) passed.');
}finally{experience.dispose();globalThis.fetch=originalFetch;globalThis.localStorage=originalStorage;}
