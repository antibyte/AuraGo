// Sounds of single things at a place: one-shots and loops by distance, side, late files, and the engine's hook-up.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createFakeAudio} from './system-world-audio-fake.mjs';
import {createPlaceSound,reachGain,SHOTS,LOOPS} from '../ui/js/desktop/apps/sysworld-place-sound.js';

const folder=new URL('../ui/3d/system-world/island/audio/',import.meta.url);
for(const id of [...Object.keys(SHOTS),...Object.keys(LOOPS)])assert.ok(existsSync(new URL(id+'.ogg',folder)),id);
assert.equal(reachGain(0,40),1);assert.equal(reachGain(40,40),0);assert.equal(reachGain(90,40),0);
for(let d=1;d<40;d++)assert.ok(reachGain(d+1,40)<=reachGain(d,40),'quieter with distance');

const fake=createFakeAudio(),asked=[],settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
fake.context.decodeAudioData=async()=>({duration:2});
const sound=createPlaceSound(fake.context,{out:fake.node('out'),send:fake.node('send'),load:async file=>{asked.push(file);return new ArrayBuffer(8);},random:()=>.5});
assert.equal(sound.play('door',0,0,0),false,'kinds of other layers pass through');
assert.equal(sound.play('coin',1,2,-2),true);await settle();assert.deepEqual(asked,[],'silent: nothing is fetched');
sound.setActive(true);sound.update({x:0,y:2,z:0,fx:0,fz:-1});
sound.play('coin',500,2,0);await settle();assert.deepEqual(asked,[],'out of reach: nothing is fetched');
sound.play('coin',1,2,-2);await settle();assert.deepEqual(asked,['coin.ogg']);assert.equal(sound.stats().shots,1);
sound.play('fire-loop',300,0,0,1);sound.update();await settle();assert.equal(asked.length,1,'a far fire is not fetched');
sound.update({x:297,y:2,z:0,fx:0,fz:-1});await settle();sound.update();assert.deepEqual(asked,['coin.ogg','fire.ogg']);assert.deepEqual(sound.stats().loops,['fire']);
sound.play('fire-loop',300,0,0,0);sound.update();assert.deepEqual(sound.stats().loops,[],'level 0 ends it');
sound.dispose();assert.equal(sound.stats().nodes,0);
console.log('System World place sound checks passed.');
