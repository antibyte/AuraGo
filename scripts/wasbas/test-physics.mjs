// Exercise both bundled WASM solvers. Model-mode command goldens alone cannot test motion.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, loadVendorNode, RUNTIME_DIR } from './node-host.mjs';

const R = loadRuntime();
const flat = R.scriptsFor(['wb_phys2'],true);
assert.deepEqual(flat.map(f => f.file), ['rapier2d.iife.js','physics-tools.js','physics2d.js']);
const scripts = R.scriptsFor(['wb_phys','wb_phys2'],true);
assert.equal(scripts.filter(f => f.file === 'physics-tools.js').length,1);
for (const {file,dir} of scripts) {
  if (dir === 'vendor') loadVendorNode([file]);
  else vm.runInThisContext(readFileSync(path.join(RUNTIME_DIR,file),'utf8'),{filename:file});
}
await R.initVendor();
const close = (x,y,tol = 0.1) => assert.ok(Math.abs(x-y)<tol, x + ' should be near ' + y);
const bad = (fn,n=5) => assert.throws(fn, e => e.number === n);
const host = R.createHost({g3dModel:false});
const memory = new WebAssembly.Memory({initial:1});
host.bind({memory});
const api = host.imports.wb_phys2;
const ball = (x,y,m=1) => api.ball(x,y,10,m,0,1);
const step = () => api.step(1/60,1);
let floor = api.floor(100,200,300,20,0,1);
let marble = ball(100,20);
api.ccd(marble,-1,1);
let hit = 0;
for (let i=0;i<180;i++) {
  step();
  if (api.collided(marble,floor,1)) {
    assert.ok(api.count(1)>0);
    hit = Math.max(hit,api.speed(0,1));
  }
}
assert.ok(hit>450);
close(api.y(marble,1),180,1);
assert.ok(api.touching(floor,marble,1));
assert.equal(api.pick(100,180,1),marble);
assert.equal(api.ray(100,0,100,300,marble,1),floor);
close(api.hit_y(1),190);
close(api.normal_y(1),-1);
api.impulse_at(marble,80,-200,110,180,1);
step();
assert.ok(api.angle(marble,1) !== 0 && api.vy(marble,1)<0);
api.clear(1);
bad(()=>api.x(marble,1));
bad(()=>api.a(0,1),9);
bad(()=>ball(1,1,-2));
bad(()=>ball(NaN,0));
bad(()=>api.polygon(1,2,3,33,1,1,1));
const pin = ball(50,50,0);
const arm = api.box(100,50,120,8,2,1,1);
const hinge = api.hinge(pin,arm,50,50,1);
api.motor(hinge,180,4000,1);
api.limits(hinge,-70,70,1);
for(let f=0;f<60;f++) step();
assert.ok(api.angle(arm,1)>10 && api.angle(arm,1)<75);
api.remove(arm,1);
bad(()=>api.free_joint(hinge,1));
const body = api.capsule(90,60,8,15,1,1,1);
for (const j of [api.slider(pin,body,50,50,1,0,1),api.weld(pin,body,1),
  api.spring(pin,body,50,5,0.2,1),api.rope(pin,body,60,1)]) api.free_joint(j,1);
api.clear(1);
floor = api.floor(0,70,200,10,1,1);
api.sensor(floor,-1,1);
marble = ball(0,0);
let sensed = false;
for (let i=0;i<40;i++) {
  step();
  if (api.touching(floor,marble,1)) sensed = true;
}
assert.ok(sensed && api.y(marble,1)>120);
api.groups(floor,1,1,1);
api.groups(marble,2,2,1);
api.position(marble,0,70,1);
api.velocity(marble,0,0,1);
step();
assert.equal(api.touching(floor,marble,1),0);
api.clear(1);
const platform = api.polygon(50,100,12,6,-1,0,1);
api.position(platform,55,110,1);
step();
close(host.phys2.bodies.get(platform).rb.translation().x,55);
marble = ball(200,40);
api.gravity(0,0,1);
api.force(marble,120,0,1);
step();
close(api.vx(marble,1),2);
api.clear_forces(marble,1);
step();
close(api.vx(marble,1),2);

const phys = host.imports.wb_phys, scene = host.imports.wb_g3d;
function cube(x,y,kind) {
  const h = scene.create_cube(1);
  scene.position_entity(h,x,y,0,1);
  new Uint16Array(memory.buffer,128).set([...kind+'box'].map(c=>c.charCodeAt(0)));
  phys.add_body(h,128,kind.length,128+kind.length*2,3,1,1);
  return h;
}
const fixed = cube(0,0,'static'), block = cube(0,4,'dynamic');
phys.ccd(block,-1,1);
let collided = false;
for (let i=0;i<120;i++) {
  phys.step(1/60);
  if (phys.collided(block,fixed,1)) collided = true;
}
assert.ok(collided && phys.touching(block,fixed,1));
close(scene.entity_y(block,1),1);
assert.equal(phys.ray(0,4,0,-5,0,0,0,1),0);
assert.equal(phys.ray(0,4,0,0,-1,0,0,1),block);
close(phys.hit_y(1),1.5);
for (const j of [phys.hinge(fixed,block,0,1,0,0,0,1,1),
  phys.ball_joint(fixed,block,0,1,0,1),phys.weld(fixed,block,1),
  phys.slider(fixed,block,0,1,0,0,1,0,1)]) phys.free_joint(j,1);
const rope = phys.rope(fixed,block,2,1);
phys.force(block,0,80,0,1);
for (let i=0;i<30;i++) phys.step(1/60);
close(scene.entity_y(block,1),2,0.15);
scene.free_entity(block,1);
bad(()=>phys.free_joint(rope,1));
bad(()=>phys.sensor(block,1,1));
assert.ok(api.x(marble,1)>200, '3D operations must leave the 2D world intact');
host.phys.sim.dispose();
host.phys2.sim.dispose();
console.log('WasBas real 2D and 3D WASM physics OK');
