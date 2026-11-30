import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';
import { loadSkeleton, reset } from './pet-skeleton.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const pet=process.argv[2]?.replace(/^--pet=/,'')||'punk';
const catalog=JSON.parse(await readFile(path.join(root,'assets/desktop-pets/catalog.json'),'utf8'));
assert.ok(process.argv.length<=3&&Object.hasOwn(catalog,pet)&&catalog[pet].kind==='humanoid','Unknown humanoid pet build argument');
const source=path.join(root,'assets/desktop-pets/mesh2motion');
const out=path.join(root,'ui/3d/pets',pet);
const scratch=path.join(root,'disposable/_'+pet+'-pet');
await mkdir(scratch,{recursive:true});
const vendor=path.join(source,'retarget');
await build({stdin:{contents:`export { Rig } from './Rig.ts'; export { HumanClipRetargeter } from './HumanClipRetargeter.ts'; export { RigifyMapper } from './RigifyMapper.ts';`,resolveDir:vendor},outfile:path.join(scratch,'retarget.mjs'),bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const {Rig,HumanClipRetargeter,RigifyMapper}=await import(pathToFileURL(path.join(scratch,'retarget.mjs')));

const input=JSON.parse(await readFile(path.join(source,'source.json'),'utf8'));
const src=await loadSkeleton(path.join(source,'skeleton.glb'));
const target=await loadSkeleton(path.join(out,'model.glb'));
assert.equal(target.skeleton.bones.length,catalog[pet].joints);
assert.equal(target.skeleton.bones.filter(b=>!b.parent?.isBone).length,1,'The deform skeleton must be connected');
const hand=target.skeleton.bones.find(b=>b.name==='DEF-handL');
const shoulder=target.skeleton.bones.find(b=>b.name==='DEF-upper_armL');
assert.ok(Math.abs(hand.getWorldPosition(new THREE.Vector3()).y-shoulder.getWorldPosition(new THREE.Vector3()).y)<.03,'Retargeting requires the baked T-pose');
const mapping=RigifyMapper.map_rigify_bones(src.skeleton.bones,target.skeleton.bones);
assert.ok(mapping.size>=50);
const reverse=new Map([...mapping].map(([t,s])=>[s,t]));
const config={pelvis:['pelvis'],spine:['spine_01','spine_02','spine_03'],head:['neck_01','head'],armL:['upperarm_l','lowerarm_l','hand_l'],armR:['upperarm_r','lowerarm_r','hand_r'],legL:['thigh_l','calf_l','foot_l'],legR:['thigh_r','calf_r','foot_r']};
for(const [side,suffix] of [['L','l'],['R','r']])for(const f of ['Thumb','Index','Middle','Ring','Pinky'])config['fingers'+f+side]=[1,2,3].map(i=>`${f.toLowerCase()}_0${i}_${suffix}`);
const targetConfig=Object.fromEntries(Object.entries(config).map(([k,v])=>[k,v.map(n=>reverse.get(n)||'')]));
const clips=[];
const tentacleRig=pet==='vampire'?JSON.parse(await readFile(path.join(root,'assets/desktop-pets/vampire/rig.json'),'utf8')):null;
const tentacleLayer=tentacleRig?await import('./vampire-pet-motions.mjs'):null;
for(const motion of input.animations){
    reset(src);reset(target);
    const file=await loadSkeleton(path.join(source,'animations',motion.id+'.glb'));
    assert.equal(file.gltf.animations.length,1);
    const baked=HumanClipRetargeter.retarget(file.gltf.animations[0],new Rig(src.skeleton).fromConfig(config),new Rig(target.skeleton).fromConfig(targetConfig),{clip_name:motion.id,fps:24});
    baked.optimize();
    if(tentacleLayer){reset(target);baked.tracks=baked.tracks.filter(t=>!t.name.startsWith('Tentacle'));tentacleLayer.addVampireTentacles(baked,target,motion.id,tentacleRig.rest_curl);}
    assert.ok(baked.tracks.length>=target.skeleton.bones.length);
    assert.ok(baked.tracks.every(t=>[...t.values].every(Number.isFinite)));
    assert.ok(baked.tracks.some(t=>t.values.some((v,i)=>i>=t.getValueSize()&&Math.abs(v-t.values[i%t.getValueSize()])>.01)));
    clips.push({id:motion.id,name:motion.name,loop:motion.loop,source_sha256:file.hash,clip:THREE.AnimationClip.toJSON(baked)});
}
const tentacleSource=tentacleRig?createHash('sha256').update(await readFile(path.join(root,'scripts/vampire-pet-motions.mjs'))).update(await readFile(path.join(root,'assets/desktop-pets/vampire/rig.json'))).digest('hex'):null;
let pack={version:1,repository:input.repository,revision:input.revision,license:tentacleRig?'CC0-1.0 AND GPL-3.0-only':'CC0-1.0',skeleton_sha256:src.hash,model_sha256:target.hash,...(tentacleRig?{tentacle_layer:{license:'GPL-3.0-only',source_sha256:tentacleSource}}:{}),clips};
let body=JSON.stringify(pack,(k,v)=>typeof v==='number'?Math.round(v*1e5)/1e5:v)+'\n';
let manifest=JSON.stringify({revision:input.revision,skeleton_sha256:src.hash,clips:clips.map(({id,name,loop,source_sha256,clip})=>({id,name,loop,source_sha256,duration:clip.duration})),bytes:Buffer.byteLength(body),sha256:createHash('sha256').update(body).digest('hex')},null,2)+'\n';
if(pet==='zombert'){
    // Seven VARCO zombie clips and the behaviour pools ride along; their retarget lives in build-zombert-varco-motions.mjs.
    const varco=await import('./build-zombert-varco-motions.mjs');
    const merged=await varco.mergeVarco(JSON.parse(body),JSON.parse(manifest),target);
    body=merged.body;manifest=merged.manifest;
    await mkdir(path.dirname(varco.gameFile),{recursive:true});await writeFile(varco.gameFile,merged.game);
}
assert.ok(Buffer.byteLength(body)<10*1024*1024);
await writeFile(path.join(out,'motions.json'),body);
await writeFile(path.join(out,'motions-manifest.json'),manifest);
console.log(`${pet} pet: ${clips.length} retargeted Mesh2Motion clips${pet==='zombert'?' + 7 VARCO zombie clips':''}, ${Buffer.byteLength(body)} bytes`);
