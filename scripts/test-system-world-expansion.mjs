import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import validator from 'gltf-validator';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {interiors,canWalk,groundHeight,daylight} from '../ui/js/desktop/apps/sysworld-exploration.js';
import {stepFree} from '../ui/js/desktop/apps/sysworld-lobbies.js';
import {districts} from '../ui/js/desktop/apps/sysworld-scene.js';
import {createMachinery} from '../ui/js/desktop/apps/sysworld-machinery.js';

const lfBytes=b=>Buffer.from(b.toString('latin1').replaceAll('\r\n','\n'),'latin1');
const base='ui/3d/system-world/v2',manifest=JSON.parse(await fs.readFile(base+'/manifest.json'));
assert.equal(manifest.assets.length,42);
const lantern=manifest.assets.find(a=>a.id==='quay-lantern');
assert.ok(lantern&&lantern.lods.length===3&&lantern.components.includes('glow'),'Quay lantern keeps its glowing glass at every LOD');
for(const [name,hash]of Object.entries(manifest.sources))assert.equal(createHash('sha256').update(lfBytes(await fs.readFile('assets/system-world/'+name))).digest('hex'),hash,'Authoring provenance drift: '+name);
let models=0,bytes=0,warnings=0;
for(const asset of manifest.assets){
  assert.deepEqual(asset.lods.map(l=>l.level),[0,1,2]);
  assert.ok(asset.navigation);
  let triangles=Infinity;
  for(const lod of asset.lods){
    const data=await fs.readFile(base+'/'+lod.file);models++;bytes+=data.length;
    assert.equal(data.length,lod.bytes);assert.equal(createHash('sha256').update(data).digest('hex'),lod.sha256);
    assert.ok(lod.triangles<=triangles);triangles=lod.triangles;
    const checked=await validator.validateBytes(new Uint8Array(data),{uri:lod.file,maxIssues:100});
    assert.equal(checked.issues.numErrors,0,JSON.stringify({file:lod.file,issues:checked.issues}));warnings+=checked.issues.numWarnings;
    const size=data.readUInt32LE(12),doc=JSON.parse(data.subarray(20,20+size));
    assert.ok(doc.buffers.every(b=>!b.uri));assert.ok(!doc.images?.length);
    assert.deepEqual((doc.animations||[]).map(a=>a.name).sort(),asset.animations);
    if(asset.id.startsWith('robot-')){
      assert.ok(asset.motion_bounds,'Animated residents need exported motion bounds');
      const model=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
      const mixer=new THREE.AnimationMixer(model.scene),envelope=new THREE.Box3(new THREE.Vector3(...asset.motion_bounds.min),new THREE.Vector3(...asset.motion_bounds.max));
      for(const clip of model.animations){
        mixer.stopAllAction();mixer.clipAction(clip).play();
        for(let frame=0;frame<=48;frame++){mixer.setTime(clip.duration*frame/48);model.scene.updateMatrixWorld(true);assert.ok(envelope.containsBox(new THREE.Box3().setFromObject(model.scene)),asset.id+':'+clip.name+' exceeds its motion envelope');}
      }
      mixer.stopAllAction();mixer.uncacheRoot(model.scene);
      model.scene.traverse(n=>{if(n.isMesh){n.geometry.dispose();for(const m of Array.isArray(n.material)?n.material:[n.material])m.dispose();}});
    }
    const binary=data.subarray(28+size);
    for(const clip of doc.animations||[]){
      // Each promised clip must deform articulated parts, not only the whole root.
      assert.ok(clip.channels.some(c=>c.target.node!==doc.scenes[0].nodes[0]));
      const changes=clip.samplers.some(s=>{
        const a=doc.accessors[s.output],v=doc.bufferViews[a.bufferView];if(a.componentType!==5126)return false;
        const width={SCALAR:1,VEC3:3,VEC4:4}[a.type],values=[];
        for(let i=0;i<a.count;i++){const frame=[];for(let j=0;j<width;j++)frame.push(binary.readFloatLE((v.byteOffset||0)+(a.byteOffset||0)+i*(v.byteStride||width*4)+j*4).toFixed(4));values.push(frame.join(','));}
        return new Set(values).size>1;
      });assert.ok(changes,asset.id+':'+clip.name+' has no movement');
    }
  }
}
for(const room of interiors){
  const outside={x:room.x,z:room.doorZ+room.front*2},inside={x:room.x,z:room.doorZ-room.front*.2};
  assert.ok(canWalk(outside.x,outside.z,{x:outside.x,z:outside.z+room.front},()=>false,districts),'Door approach must be outside unrelated building collisions: '+room.id);
  assert.equal(canWalk(inside.x,inside.z,outside,()=>false,districts),false);
  assert.equal(canWalk(inside.x,inside.z,{x:room.x,z:room.doorZ+room.front*.2},()=>true,districts),true);
  assert.equal(canWalk(room.x+5.9,room.z,{x:room.x+5,z:room.z},()=>true,districts),false);
}
assert.equal(groundHeight(-80,52),0);assert.equal(groundHeight(-80,46),2);assert.equal(daylight('day').amount,1);assert.equal(daylight('night').amount,0);
assert.ok(canWalk(43,-10,{x:43,z:-9},()=>false,districts),'Integration passage must stay open');
assert.ok(canWalk(0,-2,{x:0,z:0},()=>false,districts),'Spire plaza outside ground-floor solid must be usable');
// Phase 3: the spire is entered through its lobby door, up real steps; podium edges are walls.
assert.equal(canWalk(5,-4.7,{x:5,z:-3.9},()=>true,districts),false,'The spire lobby wall stands beside its door');
assert.equal(canWalk(0,-5.4,{x:0,z:-4.3},()=>false,districts),false,'A closed lobby door cannot be crossed');
assert.ok(canWalk(0,-5.4,{x:0,z:-4.3},()=>true,districts),'An open lobby door lets the visitor in');
assert.ok(canWalk(0,-1.9,{x:0,z:.9},()=>true,districts),'The spire stairs climb in steps');
assert.equal(canWalk(10,-.7,{x:10,z:-.3},()=>true,districts),false,'The podium edge beside the stairs is a wall');
assert.equal(groundHeight(0,-12),.88);assert.ok(Math.abs(groundHeight(0,.9)-.88/6)<1e-9,'lowest tread');
assert.ok(stepFree({x:-45,z:-36},{x:-45,z:-34},groundHeight),'A kerb is passable');
assert.ok(stepFree({x:-74,z:-50},{x:-74,z:-53},groundHeight),'A tram platform is passable');
assert.ok(canWalk(-33,36,{x:-33,z:37},()=>false,districts),'The atrium podium ring outside the rotunda is walkable');
assert.ok(canWalk(20,-55,{x:20,z:-54},()=>false,districts),'Space between towers must stay open');
async function size(dir){let total=0;for(const f of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,f.name);total+=f.isDirectory()?await size(p):(await fs.stat(p)).size;}return total;}
// Count the renderer, classic app modules, CSS and all sixteen translated sections,
// not only the model files. Authoring sources and browser review code are excluded.
let runtime=await size('ui/3d/system-world')+await size('ui/js/vendor/system-world');
assert.ok(await size('ui/3d/system-world')<200*1024*1024,'Complete model directory exceeds 200 MiB');
for(const name of ['sysworld.js','sysworld-data.js','sysworld-hud.js','sysworld-controls.js'])runtime+=(await fs.stat('ui/js/desktop/apps/'+name)).size;
runtime+=(await fs.stat('ui/css/desktop-app-sysworld.css')).size;
for(const name of await fs.readdir('ui/lang/desktop')){if(!name.endsWith('.json'))continue;const locale=JSON.parse(await fs.readFile('ui/lang/desktop/'+name));runtime+=Buffer.byteLength(JSON.stringify(Object.fromEntries(Object.entries(locale).filter(([key])=>key.startsWith('sysworld.')))));}
assert.ok(runtime<80*1024*1024);
{
  const scene=new THREE.Scene(),fx=createMachinery(scene);
  fx.attach('repair-bay',{play(){}});fx.demonstrate('repair-bay',2,'failed');
  const bay=scene.getObjectByName('repair-bay'),glow=bay.children.find(n=>n.geometry?.type==='CircleGeometry');
  fx.update(0,true);assert.equal(glow.material.opacity,0,'Demonstrations start without a flash');
  fx.update(.15,true);const rising=glow.material.opacity;assert.ok(rising>0);
  fx.update(.2,true);const peak=glow.material.opacity;assert.ok(peak>rising);
  fx.update(1.5,true);assert.ok(glow.material.opacity<peak,'Effects fade before ending');
  const time=fx.stats().time;fx.update(10,false);assert.equal(fx.stats().time,time,'Reduced motion freezes the effect envelope');
  fx.update(.2,true);assert.equal(glow.material.opacity,0);assert.equal(fx.stats().places[0].source,'ambient','Expired live status must return to neutral');
  fx.demonstrate('repair-bay',2,'failed');fx.clear();fx.update(0,true);assert.equal(glow.material.opacity,0);
  fx.dispose();assert.equal(scene.children.length,0);
}
console.log(JSON.stringify({assets:manifest.assets.length,models,bytes,runtimeBytes:runtime,validatorWarnings:warnings,checks:'LOD, hashes, articulated clips, doors, navigation, time, budget passed'},null,2));
