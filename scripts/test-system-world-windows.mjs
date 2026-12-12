// System World window interiors: lit-share curve, levels, material flags, shader injection
// against the pinned Three.js standard material, uniform plumbing, NaN guards, and routing of
// the real kit v3 panes. Needs no GPU.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createStudios, studioCells, STUDIO_LIMIT } from '../ui/js/desktop/apps/sysworld-studios.js';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {WINDOW_MATERIAL, WINDOW_SHADER, WINDOW_TONES, WINDOW_ENV, windowLighting, windowLevel, createWindows, addPaneAxes} from '../ui/js/desktop/apps/sysworld-windows.js';
import {createSurfaces} from '../ui/js/desktop/apps/sysworld-surfaces.js';

const near = (a, b, e = .005) => Math.abs(a - b) <= e;

// 1. Lit share by time of day (daylight(): day 1/0, evening 0/1, night 0/0).
const day = windowLighting(1, 0), evening = windowLighting(0, 1), night = windowLighting(0, 0);
assert.ok(near(day.share, .12) && near(evening.share, .6) && near(night.share, .5), 'lit share ' + JSON.stringify([day.share, evening.share, night.share]));
assert.ok(windowLighting(1, 0, 1).share > day.share, 'overcast days light more rooms');
for (let d = 0, last = Infinity; d <= 1.0001; d += .05) { const s = windowLighting(d, 0).share; assert.ok(s <= last + 1e-9, 'share must fall as daylight grows'); last = s; }
assert.ok(day.lobby === 0 && night.lobby === 1 && evening.lobby === 1, 'lobbies are lit from dusk to dawn');
assert.ok(day.ambient > night.ambient * 5 && night.ambient < .02, 'unlit rooms: dim by day, near black at night');
assert.ok(night.glow > day.glow, 'lit rooms glow brighter at night');
for (const v of Object.values(windowLighting(NaN, -3, 7))) assert.ok(Number.isFinite(v), 'lighting stays finite on bad input');

// 2. Levels follow the scene tiers.
assert.deepEqual(['low', 'medium', 'high', 'ultra', 'bogus'].map(windowLevel), [0, 1, 2, 2, 2]);

// 3. One shared material: glossy, reflective, vertex colours on, opaque.
const windows = createWindows(), m = windows.material;
assert.ok(m.isMeshStandardMaterial && m.name === WINDOW_MATERIAL && m.vertexColors === true && m.transparent === false, 'material flags');
assert.ok(near(m.roughness, .08) && m.metalness === 0 && m.envMap === null, 'glass reflects the scene environment');

// 4. Injection: every hook matched once per tier, defines first, uniforms shared by reference.
const compile = tier => {
  windows.setTier(tier);
  const shader = {uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader};
  m.onBeforeCompile(shader);
  return shader;
};
const keys = new Set();
for (const [tier, level] of [['low', 0], ['medium', 1], ['high', 2], ['ultra', 2]]) {
  const s = compile(tier);
  assert.ok(s.vertexShader.startsWith('#define WIN_LEVEL ' + level) && s.fragmentShader.startsWith('#define WIN_LEVEL ' + level), tier + ': level define');
  for (const part of [WINDOW_SHADER.vertexPars, WINDOW_SHADER.vertexMain]) assert.equal(s.vertexShader.split(part).length, 2, tier + ': vertex hook');
  for (const part of [WINDOW_SHADER.fragmentPars, WINDOW_SHADER.fragmentMain, WINDOW_SHADER.roughness, WINDOW_SHADER.emissive, WINDOW_SHADER.daylight])
    assert.equal(s.fragmentShader.split(part).length, 2, tier + ': fragment hook');
  assert.ok(s.fragmentShader.indexOf(WINDOW_SHADER.fragmentMain) > s.fragmentShader.indexOf('#include <color_fragment>'), 'interior after the colour chunk');
  assert.ok(s.fragmentShader.indexOf(WINDOW_SHADER.emissive) > s.fragmentShader.indexOf('#include <emissivemap_fragment>'), 'glow after the emissive chunk');
  for (const name of ['winTime', 'winState', 'winSky', 'winCount', 'winPorts']) assert.equal(s.uniforms[name], windows.uniforms[name], name + ' shared by reference');
  keys.add(m.customProgramCacheKey());
}
assert.equal(keys.size, 3, 'one program per level');
assert.ok(WINDOW_SHADER.vertexMain.includes('#ifdef USE_INSTANCING') && WINDOW_SHADER.vertexMain.includes('modelMatrix*instanceMatrix'), 'instancing-safe world position and seed');

// 5. Tier switches recompile only when the level changes.
windows.setTier('high'); const version = m.version;
windows.setTier('ultra'); assert.equal(m.version, version, 'high and ultra share a program');
windows.setTier('medium'); assert.ok(m.version > version, 'a level change recompiles');

// 6. Lighting and time plumbing; reduced motion freezes the life layer.
windows.setLighting(0, 1, 0, new THREE.Color(0x2a2638));
assert.ok(near(windows.uniforms.winState.value.x, .6) && windows.uniforms.winState.value.z === 1, 'evening state');
assert.equal(windows.uniforms.winSky.value.getHex(), 0x2a2638, 'sky sheen follows the fog colour');
// Own environment: without a texture envMap stays null; with one the glass uses it, with its own intensity by day and night.
assert.equal(m.envMap, null, 'no texture, no envMap');
windows.setLighting(0, 1, 0); assert.ok(near(m.envMapIntensity, WINDOW_ENV.night), 'night env intensity');
windows.setLighting(1, 0, 0); assert.ok(near(m.envMapIntensity, WINDOW_ENV.day), 'day env intensity');
const stubTexture = new THREE.Texture(); windows.setEnvironment(stubTexture); assert.equal(m.envMap, stubTexture, 'glass gets the scene texture');
windows.setLighting(0, 1, 0, new THREE.Color(0x2a2638)); assert.ok(near(m.envMapIntensity, WINDOW_ENV.night));
windows.setEnvironment(null); assert.equal(m.envMap, null, 'texture removed');
windows.setLighting(0, 1, 0, new THREE.Color(0x2a2638));
const t0 = windows.uniforms.winTime.value;
windows.update(.05, true); assert.ok(near(windows.uniforms.winTime.value - t0, .05, 1e-9), 'time advances');
windows.update(5, true); assert.ok(near(windows.uniforms.winTime.value - t0, .15, 1e-9), 'dt is clamped to 0.1 s');
windows.update(.05, false); windows.setReducedMotion(true); windows.update(.05, true); windows.update(NaN, true);
assert.ok(near(windows.uniforms.winTime.value - t0, .15, 1e-9), 'no motion: time frozen');
windows.setReducedMotion(false);
assert.deepEqual(Object.keys(windows.stats()).sort(), ['glow', 'level', 'lobby', 'meshes', 'offices', 'reduced', 'share', 'tier', 'time']);

// 7. NaN guards: no normalize() at all, every pow() base clamped, every division guarded,
// balanced preprocessor blocks and parentheses.
const glsl = Object.values(WINDOW_SHADER).join('\n'), code = glsl.replace(/\/\/[^\n]*/g, '');
assert.ok(!code.includes('normalize('), 'use x/max(length(x),eps) instead of normalize()');
for (const hit of code.matchAll(/pow\(/g)) assert.ok(code.startsWith('pow(clamp(', hit.index), 'unclamped pow() base');
for (const [, token] of code.matchAll(/\/\s*([A-Za-z_][\w.]*|\()/g))
  assert.ok(['max', 'winDiv', 'winSize', 'winS', 'winD.z', '('].includes(token), 'unguarded division by ' + token);
for (const [name, part] of Object.entries(WINDOW_SHADER)) {
  const strip = part.replace(/\/\/[^\n]*/g, '');
  assert.equal((strip.match(/^#if/gm) || []).length, (strip.match(/^#endif/gm) || []).length, name + ': #if/#endif');
  assert.equal((strip.match(/\(/g) || []).length, (strip.match(/\)/g) || []).length, name + ': parentheses');
}
assert.ok(code.includes('max(-dot(winV,winN),0.02)') && code.includes('max(abs(winD),vec3(1e-4))') && code.includes('max(winLu,1e-4)'), 'guards present');
assert.ok(!/dFdx\(vWinPos\)|dFdx\(vWinRoom\)|winTrust/.test(code), 'frame and size no longer come from screen-space derivatives');

// Phase 6: at least five wall tones, cumulative shares ending at 1, tones distinct and spread in brightness; generated once
// into the shader; darker furniture; daylight falls to 12 % at the back of a room.
assert.ok(WINDOW_TONES.length>=5,'five or more wall tones');
WINDOW_TONES.forEach((t,i)=>{assert.ok(t.upTo>(i?WINDOW_TONES[i-1].upTo:0)&&t.upTo<=1,'ascending shares');assert.equal(t.color.length,3);});
assert.equal(WINDOW_TONES.at(-1).upTo,1,'the last tone closes the range');
for(let i=0;i<WINDOW_TONES.length;i++)for(let j=i+1;j<WINDOW_TONES.length;j++)assert.ok(Math.hypot(...WINDOW_TONES[i].color.map((c,k)=>c-WINDOW_TONES[j].color[k]))>=.1,'tones '+i+' and '+j+' too close');
const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2],l=WINDOW_TONES.map(t=>lum(t.color));assert.ok(Math.max(...l)-Math.min(...l)>=.25,'tones spread in brightness');
assert.equal(WINDOW_SHADER.fragmentPars.split('vec3 winTone(float h)').length,2);assert.equal(WINDOW_SHADER.fragmentMain.split('winTone(winH3)').length,2);
assert.ok(WINDOW_SHADER.fragmentPars.includes('fill*(0.12+0.88*(1.0-z)*(1.0-z))'),'daylight falls off with depth');
assert.ok(!WINDOW_SHADER.fragmentMain.includes('winFurn=') && !WINDOW_SHADER.fragmentMain.includes('vec3(0.07,0.065,0.06)') && !/winFurn\b/.test(WINDOW_SHADER.fragmentMain), 'no legacy furniture box');
// Class B: lit rooms are capped before the Fresnel term so they cannot clip on their own.
assert.ok(compile('high').fragmentShader.includes('#define WIN_CAP')&&WINDOW_SHADER.fragmentMain.includes('min(winRoomCol,vec3(WIN_CAP))'),'room radiance cap');

// Apertures use the same pane axes as the placement solver, far rooms have no figure atlas.
assert.ok(!/winSprite|winLife|winPose|winFigure|sampler2D/.test(glsl));
assert.equal(windows.uniforms.winCount.value, 0);
assert.equal(windows.uniforms.winPorts.value.length, STUDIO_LIMIT);
assert.ok(glsl.includes('winPu*(.5-winF.x)+winPv*(.5-winF.y)') && glsl.includes('winPorts[i]'));
assert.ok(glsl.includes('winS=mix(winS,vec2(winLu,winLv),winOk)'));
for (const tier of ['low', 'medium', 'high']) {
  windows.setTier(tier);
  assert.equal(m.customProgramCacheKey(), 'sw-windows|' + windowLevel(tier));
}
windows.setTier('high');

// Exact pane axes: a 3.8 m x 3 m pane (u 0..1, uv.y 1..0 for rows upwards) gives axU (3.8,0,0) and axV (0,3,0), once per geometry.
{
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 3.8, 0, 0, 3.8, 3, 0, 0, 3, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  assert.equal(addPaneAxes(g), true); assert.equal(addPaneAxes(g), false, 'once per geometry');
  const u = g.getAttribute('winAxU'), v = g.getAttribute('winAxV');
  for (let i = 0; i < 4; i++) { assert.ok(near(u.getX(i), 3.8, 1e-5) && near(u.getY(i), 0) && near(v.getY(i), 3, 1e-5) && near(v.getX(i), 0), 'axes of vertex ' + i); }
  assert.equal(addPaneAxes(new THREE.BufferGeometry()), false, 'no attributes, nothing to do');
  const shared = new THREE.BufferGeometry(); shared.copy(g); shared.deleteAttribute('winAxU'); shared.deleteAttribute('winAxV');
  const a = new THREE.Mesh(g, new THREE.MeshStandardMaterial({name: WINDOW_MATERIAL})), b = new THREE.Mesh(g, new THREE.MeshStandardMaterial({name: WINDOW_MATERIAL}));
  windows.adopt(a); const attr = g.getAttribute('winAxU'); windows.adopt(b); assert.equal(g.getAttribute('winAxU'), attr, 'a shared geometry gets its axes exactly once');
}

// The same plane is submitted twice, once in each triangle. A rotated instance
// must have exactly one room per selected cell, and all figures must be inside.
{
  const wall = new THREE.BufferGeometry();
  wall.setAttribute('position', new THREE.Float32BufferAttribute([-6,0,0, 6,0,0, 6,12,0, -6,12,0], 3));
  wall.setAttribute('uv', new THREE.Float32BufferAttribute([0,1, 6,1, 6,-3, 0,-3], 2));
  wall.setIndex([0,1,2, 0,2,3]);
  assert.ok(addPaneAxes(wall));
  const matrix = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(7, 5, 0);
  const cells = studioCells(wall, matrix);
  assert.equal(cells.length, 8);
  assert.equal(new Set(cells.map(c => c.center.toArray().join(','))).size, 8);
  for (const cell of cells) {
    assert.ok(near(cell.center.x, 7) && Math.abs(cell.center.z) < 4 && near(cell.normal.x, 1));
    assert.ok(new THREE.Vector3().setFromMatrixPosition(cell.bot).x < 6.5);
  }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(82, 2, .1, 100);
  const mesh = new THREE.InstancedMesh(wall, m, 1);
  mesh.setMatrixAt(0, matrix);
  scene.add(mesh);
  const set = createStudios(scene, windows);
  const examine = x => {
    camera.position.set(x, 11, 0);
    camera.lookAt(7, 11, 0);
    set.update(camera, .7);
    return set.stats().active;
  };
  set.setTier('high');
  set.install(2, { geometry: wall }, [null, null, null]);
  assert.equal(examine(16), 0, 'no hole on failed figure load');
  set.install(2, { geometry: wall }, [null, { geometry: wall, map: stubTexture }, null]);
  assert.equal(examine(16), 8);
  const figures = scene.getObjectByName('studio-engineer');
  assert.equal(figures.count, 8, 'one available figure can serve every office');
  assert.equal(figures.material.uniforms.clock, windows.uniforms.winTime);
  assert.equal(scene.getObjectByName('studio-glass').count, figures.count);
  assert.equal(scene.getObjectByName('studio-office').count, figures.count);
  const version = figures.instanceMatrix.version;
  set.update(camera, .25);
  assert.equal(figures.instanceMatrix.version, version, 'reuse fixed studio placements');
  assert.equal(figures.material.uniforms.daylight.value, .25, 'lighting still changes at rest');
  camera.fov = 8; camera.updateProjectionMatrix();
  assert.ok(examine(16) < 8, 'zoom refreshes the selected rooms');
  camera.fov = 82; camera.updateProjectionMatrix();
  assert.equal(examine(16), 8);
  for (const port of windows.uniforms.winPorts.value.slice(0, 8))
    assert.ok(cells.some(c => c.center.distanceTo(port) < 1e-4));
  assert.equal(examine(2), 0, 'behind facade');
  assert.equal(examine(52), 0, 'out of range');
  set.setTier('medium');
  assert.equal(examine(16), 5);
  assert.equal(examine(32), 0);
  set.setTier('low');
  assert.equal(examine(16), 0);
  assert.equal(figures.visible, false);
  set.setTier('ultra');
  assert.equal(examine(16), 8);
  scene.remove(mesh);
  assert.equal(examine(16), 0, 'removed building no longer opens panes');
  set.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(windows.uniforms.winCount.value, 0);
  wall.dispose();
  mesh.dispose();
}

// 8. Routing: adopt() swaps city.window for the shared material; surfaces never patch it.
const original = new THREE.MeshStandardMaterial({name: WINDOW_MATERIAL, vertexColors: true});
let disposals = 0; original.addEventListener('dispose', () => disposals++);
const pane = new THREE.Mesh(new THREE.PlaneGeometry(), original);
assert.equal(windows.adopt(pane), true); assert.equal(pane.material, m); assert.equal(disposals, 1);
assert.equal(windows.adopt(pane), false, 'adopting twice is a no-op');
const other = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({name: 'city.graphite'}));
assert.equal(windows.adopt(other), false); assert.notEqual(other.material, m);
const multi = new THREE.Mesh(new THREE.PlaneGeometry(), [new THREE.MeshStandardMaterial({name: 'city.titanium'}), new THREE.MeshStandardMaterial({name: WINDOW_MATERIAL})]);
assert.equal(windows.adopt(multi), true); assert.equal(multi.material[1], m); assert.notEqual(multi.material[0], m);
assert.ok(windows.owns(m) && !windows.owns(original));
const surfaces = createSurfaces({capabilities: {getMaxAnisotropy: () => 8}}, {});
const hook = m.onBeforeCompile; surfaces.apply(m); surfaces.prepare(pane);
assert.equal(m.onBeforeCompile, hook, 'sysworld-surfaces.js must leave city.window alone');
assert.equal(pane.geometry.getAttribute('swSeed'), undefined, 'no pane seeds on window panes');
surfaces.dispose();

// 9. Real kit v3 buildings: every pane at every LOD routes and carries room coordinates and AO.
await MeshoptDecoder.ready;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const kit = JSON.parse(await fs.readFile('ui/3d/system-world/v3/manifest.json', 'utf8'));
let routed = 0;
for (const id of ['data-tower-a', 'agent-spire', 'knowledge-atrium', 'operations-beacon']) {
  const entry = kit.assets.find(a => a.id === id); assert.ok(entry, 'kit v3 lacks ' + id);
  for (const lod of entry.lods) {
    const data = await fs.readFile('ui/3d/system-world/v3/' + lod.file);
    const gltf = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
    let panes = 0, eligible = 0;
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(n => {
      if (!n.isMesh || !windows.adopt(n)) return;
      panes++;
      assert.ok(n.geometry.getAttribute('uv') && n.geometry.getAttribute('color'), lod.file + ': pane lacks uv or colour');
      const au = n.geometry.getAttribute('winAxU'), av = n.geometry.getAttribute('winAxV');
      assert.ok(au && av, lod.file + ': pane lacks its room axes');
      eligible += studioCells(n.geometry, n.matrixWorld).length;
      for (let i = 0; i < au.count; i++) { const lu = Math.hypot(au.getX(i), au.getY(i), au.getZ(i)), lv = Math.hypot(av.getX(i), av.getY(i), av.getZ(i)); assert.ok(Number.isFinite(lu + lv) && (lu > 0) === (lv > 0), lod.file + ': degenerate axes'); }
    });
    gltf.scene.traverse(n => { if (n.isMesh) assert.ok(n.material === m || n.material.name !== WINDOW_MATERIAL, lod.file + ': unrouted pane'); });
    assert.ok(panes > 0, lod.file + ': no window panes'); routed += panes;
    if (id === 'agent-spire' || id === 'data-tower-a') assert.ok(eligible > 0, lod.file + ': no studios');
  }
}
assert.equal(windows.stats().meshes, routed + 4, 'stats count every routed mesh');
windows.dispose();
console.log(`System World windows: share day/evening/night ${day.share.toFixed(2)}/${evening.share.toFixed(2)}/${night.share.toFixed(2)}, 3 programs, guards verified, ${routed} kit v3 pane meshes routed.`);
