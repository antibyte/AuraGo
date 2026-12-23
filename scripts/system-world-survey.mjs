#!/usr/bin/env node
/*
 * System World visual survey harness.
 *
 * Renders the real city (ui/js/desktop/apps/sysworld-scene.js, three.js) in headless Chrome with a
 * freely placed camera and writes one PNG per scene, so models/ground/robots can be judged before
 * and after a change.
 *
 *   node scripts/system-world-survey.mjs --out <dir> [--scenes <file>] [--only a,b] [--tier low|medium|high|ultra]
 *        [--width 1600] [--height 900] [--timeout 300] [--keep-open] [--timing] [--inventory] [--still] [--overlay <dir>] [--profile]
 *   --profile: of the loading (loading.cpuprofile) and, per scene, a CPU profile of 120 frames through the DevTools protocol (<name>.cpuprofile, top self times printed).
 *   --inventory: per scene, draw calls and triangles per owner and pass (main, each cascade), averaged over 24 frames
 *        (shot.inventoryDraws; system-world-survey-perf.js). --timing also writes shot.cost: CPU submission per frame
 *        (mean/median/p95), shadow share and draw calls over 120 frames. A scene with glide {position,target,seconds} is
 *        also timed while the camera flies there (shot.glide).
 *   --still: for before/after pictures: reduced motion (nothing moves, clocks held at 0) and a seeded Math.random.
 *   --overlay <dir>: modules of ui/js/desktop/apps are taken from <dir> where it has a file of that name (A/B runs).
 *   --timing: after each scene's picture, runs 100 frames in one synchronous loop outside requestAnimationFrame (no yielding, so vsync
 *        and presentation cannot pace it): city.update(1/60) + near sync + render, then gl.finish() so GPU work counts, one timing per
 *        iteration. The first 10 are warm-up and dropped; frameMs {median, p95} (milliseconds, 90 samples) goes into that scene's report.json entry.
 *        What the number is: the uncapped cost of update + render submission per frame at the scene's own pose, not a vsync frame time.
 *        The GPU is pinned (--force_high_performance_gpu); report info.renderer names it, and budget-check refuses a different one. The camera
 *        is compared before and after the loop: a move over 0.05 m is a scene error and no frameMs. The old flat ~10 ms figures of
 *        2026-11-10 measured the overview (the visitor body pulled the camera up), not each scene.
 *   --without-furniture: measuring aid for A/B runs. Patches the in-memory copy of sysworld-scene.js so kitPlacements holds only the
 *        street pieces (no furnishing() pieces); report.json gets withoutFurniture: true. Nothing on disk changes.
 *
 * How it works: a DEBUG bundle of sysworld-scene.js is built in memory with esbuild. An onLoad plugin
 * patches the source text (every patch asserted to match exactly once; nothing under ui/ is modified):
 *   - sysworld-scene.js: exposes globalThis.__sw = {THREE, camera, controls, scene, renderer, nature,
 *     experience, traffic, surfaces, windows, drones, lobbies, staticCity, nearHeight, harbour, gulls, sealife, particles, furniture(), cancelFlight(), mode()}
 *   - sysworld-society.js: adds `actors` to the society object, so residents are reached through
 *     __sw.experience.society.actors (each has .id "resident-N", .body {x,y,z,heading,enabled}, .node).
 * ui/ is served as the web root; the harness page drives the city with its own animation loop.
 *
 * Near furniture: sysworld-scene.js hides meshes with userData.near above NEAR_HEIGHT by ITS camera logic. The harness
 * poses its own camera, so it sets that visibility itself from the survey camera's height (syncNear: before every
 * capture and after every frame of the city's update) and reports the applied state as stats.nearHidden.
 *
 * Scene format (JSON array; see system-world-survey.scenes.json):
 *   name           file name (sanitised to [a-z0-9-])
 *   position,target  free VIEW camera in world metres (the island), Y up (the city is put in orbit mode,
 *                  OrbitControls limits are relaxed, damping off; the camera is re-applied right before capture)
 *   space          "plan": position, target, path keyframes and followResident are in the flat plan space of the
 *                  simulation and are mapped onto the island (sysworld-land.js). Used by all pre-island scenes.
 *   fov            vertical field of view, default 43
 *   environment    time of day, passed as setEnvironment({time}): "day" | "evening" | "night" | "local"
 *                  (local = real clock). Default "day".
 *   weather        passed as setEnvironment({weather}): "clear" | "rain" | "fog". Default "clear".
 *   frames, waitMs animation frames and extra milliseconds to let LOD/streaming/lighting settle
 *                  (defaults 40 / 400)
 *   followResident N  camera relative to resident-N (society actor N), instead of position/target:
 *                  camera = resident + offset [dx,dy,dz] (world axes; with "offsetRelative": true the
 *                  x/z offset is rotated by the resident's heading), looking at resident + lookHeight
 *                  (default 0.9). Needs tier medium+ for N>=3 and high+ for N>=10 (resident limit).
 *   sequence N, intervalMs  capture N frames named <name>-00, -01 ... every intervalMs (default 350)
 *   stepDt, sequenceFrames, stepsPerFrame  sequence mode (phase 6): the animation loop is held and sequenceFrames pictures <name>-NN are taken with
 *                  stepsPerFrame (default 1) fixed simulation steps of stepDt seconds between them. Optional: waitUntil (expression over city and __sw, 0.1 s steps
 *                  until true, at most waitSteps = 1200), aimAt (traffic body id fixed as the camera target after the wait), path (keyframes [x,y,z,tx,ty,tz],
 *                  linear in time; relative to anchor {asset,index} when given), mode "street" (street mode; the eye spring owns y; the visitor body is carried
 *                  along), settleMs (wait per frame). The furniture-set sync is not forced per frame, so a walk shows what the app itself does. After the run each
 *                  sequence is composed into <name>-sheet.png (at most 16 frames per sheet), and report.json shots carry sequence and lobbiesShown.
 *   eval           JS source run in the page before the final camera is applied; has `city`, `__sw`,
 *                  `scene` (the scene object). If the scene has no position/followResident the camera
 *                  is left as eval set it.
 *   freeze         true: the city's update stops (no resident, tram or weather motion) before the toggles apply and the pictures are taken.
 *   toggles        array of switches applied while frozen and undone after the scene: "bloom-off", "env-off", "window-env-off",
 *                  "windows-dark", "surface-day", "emissive-all-off", "emissive-off:<material name>", "light-off:<index>"
 *                  (index = order in the light inventory).
 *   building       district id; the picture's glare rectangle is that building's screen box (whole frame if a corner is behind the camera).
 *   glare          {rect:[x0,y0,x1,y1]} fractions of the frame to measure blown-out (clipped) pixels in; overrides building's rectangle.
 *   masks          {"<material name>":"#rrggbb"}: a second picture <name>-mask.png with those materials as flat colours and all else black;
 *                  gives metrics.panes (pixels, p99, litShare, tones) and metrics.ceramic when window=red and ceramic=green.
 *   feet           resident index: report.json shot.feet = height of each sole above the ground (metres, one number per leg).
 *   inventory      true: shot.inventory lists lights and emissive materials near the centre (bloom threshold, environment intensity).
 *   checks         {glareMax, paneOverCeramicMax, tonesMin, feetMax}: measured after the run; failures are printed as CHECK FAILED and
 *                  fail the exit code only with --strict.
 *   allowInside    true: the camera-inside check is not reported for this scene.
 *   tiers          optional array of tier names ("low", "medium", "high", "ultra"; default all): the scene is skipped on other tiers and listed
 *                  in report.json skipped.scenes (not an error).
 *   checkTiers     optional array of tier names for `checks`: on other tiers the scene is captured and measured, but its checks do not count
 *                  (shot.checksSkippedOnTier names the tier).
 * --strict: the exit code is 1 when any check failed (default: failures are only listed).
 * viewTriangles (stats): triangles of the captured frame alone; a pending shadow pass is rendered first (stats.shadowFlushed).
 * Camera checks (shot.camera): inside = instanced pieces (canopies, kiosks) the camera lies in (insideAt: mesh, instance position, box, camera in
 *   piece space); a failed check "camera" unless allowInside is set. blocked = the visitor body at the camera overlaps a traffic solid; it is
 *   information only (a moving traffic body near the camera, not a bad camera position) and never a failed check.
 * The visitor body (traffic body "visitor") follows the survey camera, so the camera is judged like a walking visitor.
 */
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decodePNG, clipped, maskOf, maskLumas, percentile, litShare, toneCount, writeSheet } from './system-world-picture-checks.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const uiRoot = path.join(root, 'ui');

// ---------- CLI ----------
function parseArgs(argv) {
  const o = { out: 'reports/system-world-survey/latest', scenes: path.join(here, 'system-world-survey.scenes.json'),
    only: null, tier: 'high', width: 1600, height: 900, timeout: 300, keepOpen: false, timing: false, withoutFurniture: false, strict: false, inventory: false, still: false, overlay: null, profile: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => { if (i + 1 >= argv.length) throw Error('Missing value for ' + a); return argv[++i]; };
    if (a === '--out') o.out = next();
    else if (a === '--scenes') o.scenes = next();
    else if (a === '--only') o.only = next().split(',').map(s => s.trim()).filter(Boolean);
    else if (a === '--tier') o.tier = next();
    else if (a === '--width') o.width = Number(next());
    else if (a === '--height') o.height = Number(next());
    else if (a === '--timeout') o.timeout = Number(next());
    else if (a === '--keep-open') o.keepOpen = true;
    else if (a === '--timing') o.timing = true;
    else if (a === '--without-furniture') o.withoutFurniture = true;
    else if (a === '--strict') o.strict = true;
    else if (a === '--inventory') o.inventory = true;
    else if (a === '--still') o.still = true;
    else if (a === '--profile') o.profile = true;
    else if (a === '--overlay') o.overlay = path.resolve(next());
    else throw Error('Unknown argument ' + a);
  }
  if (!['low', 'medium', 'high', 'ultra'].includes(o.tier)) throw Error('--tier must be low|medium|high|ultra');
  for (const k of ['width', 'height', 'timeout']) if (!Number.isFinite(o[k]) || o[k] <= 0) throw Error('--' + k + ' must be a positive number');
  return o;
}

// ---------- debug bundle ----------
function replaceOnce(text, find, replacement, label) {
  const parts = text.split(find);
  if (parts.length !== 2) throw Error('Survey patch "' + label + '" matched ' + (parts.length - 1) + ' times (expected exactly 1); the source changed, update scripts/system-world-survey.mjs');
  return parts[0] + replacement + parts[1];
}

const EXPOSE = 'globalThis.__sw = { THREE, camera, viewCamera: view, rig, mapPoint, unmapPoint, controls, scene, renderer, nature, experience, traffic, drones, '
  + 'model, catalogV3: () => catalog3, lobbies: lobbyRender, island: () => city, harbour, gulls, sealife, companion: () => companion, '
  + 'cancelFlight: () => { flight = null; }, mode: () => mode, draws };\n  ';

async function buildBundle(withoutFurniture, overlay) {
  const sceneFile = path.join(uiRoot, 'js/desktop/apps/sysworld-scene.js');
  const societyFile = path.join(uiRoot, 'js/desktop/apps/sysworld-society.js');
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  const plugin = {
    name: 'survey-expose',
    setup(b) {
      b.onLoad({ filter: /sysworld-[a-z0-9-]*\.js$/ }, async args => {
        const isScene = same(args.path, sceneFile), isSociety = same(args.path, societyFile);
        const other = overlay && path.join(overlay, path.basename(args.path)), replaced = !!other && existsSync(other);
        if (!isScene && !isSociety && !replaced) return null;
        let text = (await fs.readFile(replaced ? other : args.path, 'utf8')).replace(/\r\n/g, '\n');
        if (isScene) {
          text = replaceOnce(text, '  return {\n    districts, canvas, update, focus(id)', '  ' + EXPOSE + 'return {\n    districts, canvas, update, focus(id)', 'expose internals before createCity return');
          text += "\nexport { SOLE as surveySole } from './sysworld-footing.js';\nexport { groundHeight as surveyGroundHeight } from './sysworld-exploration.js';\nexport { gullPose as surveyGullPose } from './sysworld-gulls.js';\n";
        } else if (isSociety) {
          text = replaceOnce(text, '    add,patrol,update,suspend,\n', '    add,patrol,update,suspend,actors,\n', 'expose society actors');
        }
        return { contents: text, loader: 'js', resolveDir: path.dirname(args.path) };
      });
    },
  };
  const pkg = JSON.parse(await fs.readFile(path.join(root, 'node_modules/three/package.json'), 'utf8'));
  if (pkg.version !== '0.187.0') throw Error('System World requires Three.js 0.187.0, found ' + pkg.version);
  const result = await build({ entryPoints: [sceneFile], bundle: true, format: 'esm', target: 'es2022', minify: false, write: false,
    absWorkingDir: root, plugins: [plugin], logLevel: 'warning', outdir: path.join(root, '.survey-unused') });
  const worker = await build({ entryPoints: [path.join(uiRoot, 'js/desktop/apps/sysworld-nature-worker.js')], bundle: true, format: 'iife', target: 'es2022', write: false, absWorkingDir: root, logLevel: 'warning' });
  return { scene: Buffer.from(result.outputFiles.find(f => f.path.endsWith('.js')).contents), worker: Buffer.from(worker.outputFiles[0].contents) };
}

// ---------- harness page ----------
const PAGE_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>System World survey</title>
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#host{position:fixed;inset:0}#host canvas{width:100%;height:100%;display:block}</style>
</head><body><div id="host"></div><script type="module" src="/__survey/page.js"></script></body></html>`;

const PAGE_JS = `
const post = (url, body, type) => fetch(url, { method: 'POST', headers: { 'Content-Type': type || 'text/plain' }, body });
const log = text => post('/__survey/log', String(text)).catch(() => {});
const errors = [], shots = [];
const addError = (where, message) => { errors.push({ where, message: String(message).slice(0, 600) }); log('ERROR [' + where + '] ' + String(message).slice(0, 300)); };
window.addEventListener('error', e => addError('window.error', e.message + (e.filename ? ' @ ' + e.filename + ':' + e.lineno : '')));
window.addEventListener('unhandledrejection', e => addError('unhandledrejection', e.reason && e.reason.stack || e.reason));
const origError = console.error.bind(console);
console.error = (...args) => { const t = args.map(a => (a && a.message) || String(a)).join(' '); if (/THREE|WebGL|shader/i.test(t)) addError('console.error', t); origError(...args); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let tickCount = 0, timingLoop = false, frozen = false;
const nextFrames = n => new Promise((resolve, reject) => {
  const target = tickCount + n, started = performance.now();
  const poll = () => { if (tickCount >= target) resolve(); else if (performance.now() - started > 30000) reject(Error('animation frames stopped (page hidden?)')); else setTimeout(poll, 10); };
  poll();
});
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const round = (n, d) => Number(n.toFixed(d || 3));

async function main() {
  const config = await (await fetch('/__survey/config.json')).json();
  if (config.still) { let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
  const module = await import('/__survey/bundle.js');
  const host = document.getElementById('host');
  if (config.profile) await post('/__survey/profile?start', '');
  const opened = performance.now(), steps = [], waited = config.profile ? (await import('/__survey/perf.js')).watchPrograms() : null;
  const city = await module.createCity(host, {
    onStep: step => steps.push(step + ' ' + Math.round(performance.now() - opened)),
    onProgress: part => Math.round(part * 100) % 4 === 0 && steps.push(Math.round(part * 100) + '% ' + Math.round(performance.now() - opened)),
    onReady: () => steps.push('ready ' + Math.round(performance.now() - opened)),
    label: 'survey', memoryLabel: 'memory', quality: config.tier, reducedMotion: !!config.still, signal: undefined,
    assetURL: file => '/3d/system-world/v1/' + file, resourceURL: url => url,
    busy: () => false, replaying: () => false,
    onError: e => addError('city.onError', e && e.message || e), onRobotError: () => addError('city.onRobotError', 'robot model failed'),
    onCompanionError: e => addError('city.onCompanionError', e && e.message || e),
  });
  log('city ready after ' + Math.round(performance.now() - opened) + ' ms (' + steps.join(', ') + ')');
  const sw = globalThis.__sw;
  if (!sw) throw Error('__sw was not exposed');
  const compiled = new Set(sw.renderer.info.programs.map(p => p.cacheKey));
  const probe = config.inventory || config.timing || config.profile ? (await import('/__survey/perf.js')).createProbe(sw) : null;
  city.setData([], []); city.setWorld(undefined, false); city.setMode('orbit'); sw.cancelFlight();
  // Own animation loop, like the app's tick().
  // Near furniture follows the SURVEY camera's height, like the scene's own rule (camera.y > NEAR_HEIGHT hides it).
  // The island city shows and hides its small pieces by the rendered camera itself.
  let nearApplied = null, surveying = false;
  const syncNear = () => {};
  let last = 0, elapsed = 0;
  const tick = time => { const dt = last ? Math.min(0.2, (time - last) / 1000) : 1 / 60; last = time; elapsed += dt; if (!timingLoop && !frozen) { city.update(dt, elapsed); if (surveying) syncNear(); }
    tickCount++; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  // Loading settled: createCity resolved (kit loaded); the experience (v2 models, residents) streams on.
  const signature = () => { const s = city.stats(); return [s.loadedBytes, s.experience.loading, s.experience.society.residents.length, s.experience.loaded.length, s.cachedModels].join('|'); };
  let sig = signature(), since = performance.now();
  const loadStart = performance.now();
  while (performance.now() - since < 1500) {
    await sleep(250);
    if (performance.now() - loadStart > 90000) { addError('load', 'loading did not settle within 90 s'); break; }
    const now = signature();
    if (now !== sig) { sig = now; since = performance.now(); }
  }
  // The gardens and the running water arrive after the first picture; wait for them.
  while (!city.stats().nature?.plants) {
    if (performance.now() - loadStart > 150000) { addError('load', 'the gardens did not arrive within 150 s'); break; }
    await sleep(250);
  }
  const loadMs = Math.round(performance.now() - loadStart);
  log('city loaded in ' + loadMs + ' ms, signature ' + sig + ', programs ' + sw.renderer.info.programs.length);
  if (config.profile) {
    await post('/__survey/profile?name=loading', '');
    const { links, waits, total, builds } = waited(sw.renderer.getContext());
    log(links + ' programs linked, waited ' + total + ' ms for ' + waits.length + ' of them on their first draw\\n' + waits.map(w => '  at ' + Math.round(w.at - opened) + ' ms, waited ' + w.ms + ' ms, linked ' + w.after + ' ms before: ' + w.what + ' ' + w.from).join('\\n'));
    log('programs compiled beside the page (start, duration):\\n' + builds.slice(0, 60).map(b => '  ' + Math.round(b.from - opened) + ' ms + ' + b.ms + ' ms: ' + b.what).join('\\n'));
    log('programs not compiled ahead:\\n  ' + (await import('/__survey/perf.js')).latePrograms(sw.renderer, compiled).join('\\n  '));
  }
  // Relax the orbit limits so any free camera is honoured.
  const c = sw.controls;
  c.minDistance = 0; c.maxDistance = Infinity; c.minPolarAngle = 0; c.maxPolarAngle = Math.PI;
  c.enableDamping = false; c.minAzimuthAngle = -Infinity; c.maxAzimuthAngle = Infinity;

  const actors = () => sw.experience.society.actors || [];
  const findResident = index => actors().find(a => a.id === 'resident-' + index && a.body && a.body.enabled);
  const mapped = p => sw.mapPoint(new sw.THREE.Vector3(p[0], p[1], p[2])).toArray();
  // Poses the rendered camera in world space; the plan camera follows by the inverse mapping.
  function pose(pos, tgt) {
    sw.viewCamera.position.set(pos[0], pos[1], pos[2]);
    c.target.set(tgt[0], tgt[1], tgt[2]);
    c.update(); sw.rig.toPlan();
  }
  // For scene evals: pose by plan points; sea=true for things on the water (world sea 0, plan sea -3.2).
  sw.posePlan = (p, t, sea) => {
    const at = q => { const w = mapped(q); if (sea) w[1] = q[1] + 3.2; return w; };
    pose(at(p), at(t));
  };
  function applyCamera(scene) {
    sw.cancelFlight();
    for (const cam of [sw.camera, sw.viewCamera]) { cam.fov = scene.fov || 43; cam.updateProjectionMatrix(); }
    let pos, tgt, plan = scene.space === 'plan';
    if (scene.followResident !== undefined) {
      const a = findResident(scene.followResident);
      if (!a) throw Error('resident-' + scene.followResident + ' not available (disabled by tier or not spawned)');
      const o = scene.offset || [2, 1, 2], h = a.body.heading || 0;
      let dx = o[0], dz = o[2];
      if (scene.offsetRelative) { const s = Math.sin(h), k = Math.cos(h); dx = o[0] * k + o[2] * s; dz = -o[0] * s + o[2] * k; }
      plan = true;
      pos = [a.body.x + dx, a.body.y + o[1], a.body.z + dz];
      tgt = [a.body.x, a.body.y + (scene.lookHeight === undefined ? 0.9 : scene.lookHeight), a.body.z];
    } else if (scene.position && scene.target) { pos = scene.position; tgt = scene.target; }
    else return null;
    if (plan) { pos = mapped(pos); tgt = mapped(tgt); }
    pose(pos, tgt);
    const body = sw.traffic.body('visitor');
    if (body) { body.x = sw.camera.position.x; body.y = sw.camera.position.y; body.z = sw.camera.position.z; }
    return { position: pos, target: tgt };
  }
  const sub = s => ({ tier: s.tier, mode: s.mode, calls: s.calls, triangles: s.triangles, geometries: s.geometries, loadedBytes: s.loadedBytes, frames: s.frames,
    weather: s.weather && { time: s.weather.time, weather: s.weather.weather, daylight: round(s.weather.daylight) },
    furniture: s.furniture, furnitureLod: s.furnitureLod, nearHidden: nearApplied });
  // ---- phase 6 instruments: building rectangle, camera check, inventory, toggles, masks, feet ----
  const T = sw.THREE;
  function districtObject(id) { let target = null; sw.scene.traverse(n => { if (!target && n.userData && n.userData.district === id) target = n; }); if (!target) throw Error('no district ' + id); return target; }
  function buildingCentre(id) { return new T.Box3().setFromObject(districtObject(id)).getCenter(new T.Vector3()); }
  // Screen rectangle [x0,y0,x1,y1] (fractions) of a district building; the whole frame when a corner lies behind the camera.
  function buildingRect(id) {
    const box = new T.Box3().setFromObject(districtObject(id)), v = new T.Vector3(), view = new T.Vector3(), eye = sw.viewCamera;
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    eye.updateMatrixWorld();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z); sw.mapPoint(v);
      if (view.copy(v).applyMatrix4(eye.matrixWorldInverse).z > -eye.near) return [0, 0, 1, 1];
      v.project(eye);
      x0 = Math.min(x0, (v.x + 1) / 2); x1 = Math.max(x1, (v.x + 1) / 2); y0 = Math.min(y0, (1 - v.y) / 2); y1 = Math.max(y1, (1 - v.y) / 2);
    }
    return [Math.max(0, x0), Math.max(0, y0), Math.min(1, x1), Math.min(1, y1)].map(n => round(n, 4));
  }
  // The camera inside an instanced piece (upper 70 % of its box, horizontally 15 % inset: canopies and kiosks, not the
  // space under a tree) or overlapping a traffic solid at eye height.
  function cameraCheck() {
    const p = sw.camera.position, m = new T.Matrix4(), local = new T.Vector3(), inside = [], insideAt = [];
    sw.island().group.traverse(n => {
      if (!n.isInstancedMesh || !n.visible || !n.count) return;
      const g = n.geometry; if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox, sx = (b.max.x - b.min.x) * .15, sz = (b.max.z - b.min.z) * .15, y0 = b.min.y + .3 * (b.max.y - b.min.y);
      for (let i = 0; i < n.count; i++) {
        n.getMatrixAt(i, m); local.copy(p).applyMatrix4(m.invert());
        if (local.x > b.min.x + sx && local.x < b.max.x - sx && local.y > y0 && local.y < b.max.y && local.z > b.min.z + sz && local.z < b.max.z - sz) { inside.push((n.material && n.material.name || 'mesh') + '#' + i); m.invert(); insideAt.push({ mesh: n.name || '', data: JSON.stringify(n.userData || {}).slice(0, 120), centre: new T.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2).applyMatrix4(m).toArray().map(v => round(v, 2)), at: [m.elements[12], m.elements[13], m.elements[14]].map(v => round(v, 2)), box: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map(v => round(v, 2)), local: local.toArray().map(v => round(v, 2)) }); break; }
      }
    });
    const body = sw.traffic.body('visitor'), pose = { x: p.x, y: p.y, z: p.z, heading: 0 };
    return { inside, insideAt, blocked: !!body && !sw.traffic.clear(body, pose, pose) };
  }
  const lights = () => { const out = []; sw.scene.traverse(n => { if (n.isLight) out.push(n); }); return out; };
  const materialsOf = () => { const set = new Set(); sw.scene.traverse(n => { if (n.isMesh) for (const m of Array.isArray(n.material) ? n.material : [n.material]) if (m) set.add(m); }); return [...set]; };
  // Lights (index = order of traversal, the index the light-off toggle takes) and emissive materials within 40 m.
  function inventory(centre) {
    const lightRows = lights().map((n, index) => ({ index, type: n.type, name: n.name, color: '#' + n.color.getHexString(), intensity: round(n.intensity, 3),
      distance: n.distance === undefined ? null : n.distance, position: n.getWorldPosition(new T.Vector3()).toArray().map(v => round(v, 1)) }));
    const emissive = new Map(), box = new T.Box3();
    sw.scene.traverse(n => {
      if (!n.isMesh || !n.visible) return;
      if (n.isInstancedMesh) { if (!n.boundingBox) n.computeBoundingBox(); box.copy(n.boundingBox).applyMatrix4(n.matrixWorld); } else box.setFromObject(n);
      if (box.isEmpty() || box.distanceToPoint(centre) > 40) return;
      for (const m of Array.isArray(n.material) ? n.material : [n.material]) {
        if (!m || !m.emissive) continue;
        const value = Math.max(m.emissive.r, m.emissive.g, m.emissive.b) * (m.emissiveIntensity === undefined ? 1 : m.emissiveIntensity);
        if (value <= 0) continue;
        const e = emissive.get(m.name) || { name: m.name, value: 0, meshes: 0 }; e.value = Math.max(e.value, round(value, 3)); e.meshes++; emissive.set(m.name, e);
      }
    });
    return { lights: lightRows, emissive: [...emissive.values()].sort((a, b) => b.value - a.value), environment: round(sw.scene.environmentIntensity, 3) };
  }
  // Toggles switch one suspect off while the city is frozen; each returns its undo.
  function applyToggle(spec) {
    const parts = spec.split(':'), kind = parts[0], arg = parts[1];
    if (kind === 'bloom-off') { const o = sw.nature.post.options, was = o.bloom; o.bloom = false; return () => { o.bloom = was; }; }
    if (kind === 'env-off') { const o = sw.scene.environmentIntensity; sw.scene.environmentIntensity = 0; return () => { sw.scene.environmentIntensity = o; }; }
    if (kind === 'emissive-all-off' || kind === 'emissive-off') { const hits = materialsOf().filter(m => m.emissive && (kind === 'emissive-all-off' || m.name === arg)).map(m => [m, m.emissiveIntensity]); hits.forEach(h => { h[0].emissiveIntensity = 0; }); return () => hits.forEach(h => { h[0].emissiveIntensity = h[1]; }); }
    if (kind === 'light-off') { const l = lights()[Number(arg)]; if (!l) throw Error('no light ' + arg); const o = l.intensity; l.intensity = 0; return () => { l.intensity = o; }; }
    throw Error('unknown toggle ' + spec);
  }
  // Mask picture: named materials as flat colours, everything else black, no sky, sea or points.
  async function captureMask(name, masks) {
    const saved = [], basics = new Map(Object.keys(masks).map(k => [k, new T.MeshBasicMaterial({ color: new T.Color(masks[k]), toneMapped: false })]));
    const black = new T.MeshBasicMaterial({ color: 0x000000, toneMapped: false }), swap = m => basics.get(m && m.name) || black;
    const skipped = [sw.nature.sky.mesh, sw.nature.sea.mesh];
    for (const n of skipped) { saved.push([n, 'visible', n.visible]); n.visible = false; }
    sw.scene.traverse(n => {
      if (skipped.includes(n)) return;
      if (n.isMesh) { saved.push([n, 'material', n.material]); n.material = Array.isArray(n.material) ? n.material.map(swap) : swap(n.material); }
      else if ((n.isPoints || n.isLine || n.isSprite) && n.visible) { saved.push([n, 'visible', true]); n.visible = false; }
    });
    const background = sw.scene.background;
    sw.scene.background = new T.Color(0);
    let blob = null;
    const wasFrozen = frozen;
    frozen = true; // the page loop must not run city.update while the override materials are on (it reads uniforms of its own materials)
    try {
      sw.renderer.setRenderTarget(null); sw.renderer.render(sw.scene, sw.viewCamera);
      blob = await new Promise(r => sw.renderer.domElement.toBlob(r, 'image/png'));
    } finally {
      frozen = wasFrozen;
      for (const s of saved) s[0][s[1]] = s[2];
      sw.scene.background = background;
      basics.forEach(m => m.dispose()); black.dispose();
    }
    if (!blob) throw Error('mask capture returned no image');
    const res = await post('/__survey/shot?name=' + encodeURIComponent(name + '-mask'), blob, 'image/png');
    if (!res.ok) throw Error('mask upload failed ' + res.status);
  }
  // Height of each sole's lower contact above the ground under the sole centre (metres), for resident-N.
  function feetGaps(index) {
    const a = actors().find(r => r.id === 'resident-' + index);
    if (!a || !a.rig) return null;
    a.node.updateMatrixWorld(true);
    const v = new T.Vector3(), w = new T.Vector3(), sole = module.surveySole, ground = module.surveyGroundHeight;
    return a.rig.legs.map(l => { v.fromArray(sole[0]).applyMatrix4(l.foot.matrixWorld); w.fromArray(sole[1]).applyMatrix4(l.foot.matrixWorld);
      return round(Math.min(v.y, w.y) - ground((v.x + w.x) / 2, (v.z + w.z) / 2), 4); });
  }
  // One picture: flush a pending shadow pass first (so triangles counts the view only), then PNG, camera check, extras.
  async function captureFrame(scene, name, wanted) {
    wanted = applyCamera(scene) || wanted;
    syncNear();
    sw.renderer.info.reset();
    const pending = city.capture();
    const stats = sub(city.stats());
    stats.viewTriangles = stats.triangles;
    const actual = sw.viewCamera.position.toArray().map(v => round(v));
    const blob = await pending;
    if (!blob) throw Error('capture returned no image');
    const res = await post('/__survey/shot?name=' + encodeURIComponent(name), blob, 'image/png');
    if (!res.ok) throw Error('shot upload failed ' + res.status);
    const drift = wanted ? Math.hypot(actual[0] - wanted.position[0], actual[1] - wanted.position[1], actual[2] - wanted.position[2]) : 0;
    const shot = { name, scene: scene.name, requestedPosition: wanted && wanted.position, actualPosition: actual, target: wanted && wanted.target,
      cameraMovedByCollision: drift > 0.05 ? round(drift) : 0, stats, camera: cameraCheck(), checks: scene.checks || null, allowInside: !!scene.allowInside };
    if (scene.building) shot.glareRect = buildingRect(scene.building);
    if (scene.glare && scene.glare.rect) shot.glareRect = scene.glare.rect;
    if (scene.feet !== undefined) shot.feet = feetGaps(scene.feet);
    if (scene.inventory) shot.inventory = inventory(scene.building ? buildingCentre(scene.building) : sw.controls.target);
    if (scene.masks) { await captureMask(name, scene.masks); shot.mask = true; }
    if (scene.sequenceOf) { shot.sequence = scene.sequenceOf; shot.lobbiesShown = sw.lobbies.stats().shown; }
    shots.push(shot);
    return wanted;
  }
  // Sequence mode (phase 6): sequenceFrames pictures with stepsPerFrame fixed simulation steps of stepDt seconds between
  // them; the animation loop is held. Optional: waitUntil (expression; 0.1 s steps until true, at most waitSteps),
  // aimAt (traffic body id: the target is fixed on it after the wait), path (keyframes [x,y,z,tx,ty,tz], linear in
  // time; relative to anchor {asset,index} when given), mode "street" (the eye spring owns y), settleMs per frame.
  async function runSequence(scene) {
    const n = scene.sequenceFrames, steps = scene.stepsPerFrame || 1, dt = scene.stepDt, total = Math.max(1, (n - 1) * steps), street = scene.mode === 'street';
    let path = scene.path || null;
    const inPlan = scene.space === 'plan';
    if (path && scene.anchor) { const p = module.kitPlacements.filter(q => q.asset === scene.anchor.asset)[scene.anchor.index || 0]; if (!p) throw Error('no anchor ' + scene.anchor.asset);
      path = path.map(k => [k[0] + p.x, k[1] + p.y, k[2] + p.z, k[3] + p.x, k[4] + p.y, k[5] + p.z]); }
    frozen = true;
    // hideCompanion: the companion's root group (an unnamed scene child standing where companion.stats().position says) is hidden for the run.
    let hidden = null;
    if (scene.hideCompanion) {
      const c = sw.companion && sw.companion(), at = c && c.stats().position;
      const hasMesh = o => { let m = false; o.traverse(n => { if (n.isMesh) m = true; }); return m; };
      if (at) hidden = sw.scene.children.find(o => o.isGroup && !o.name && hasMesh(o) && Math.abs(o.position.x - at[0]) < 0.02 && Math.abs(o.position.z - at[1]) < 0.02) || null;
      log('hideCompanion: stats position ' + JSON.stringify(at) + ', group ' + (hidden ? 'found, children ' + hidden.children.length + ', visible ' + hidden.visible : 'not found'));
      if (!hidden) throw Error('hideCompanion: the companion group was not found');
    }
    const hiddenWas = hidden && hidden.visible;
    // hideNames: every scene node whose name starts with one of these (e.g. city-robot, the hovering life robots) is hidden for the run.
    const hideList = [];
    if (scene.hideNames) sw.scene.traverse(n => { if (n.name && scene.hideNames.some(h => n.name.indexOf(h) === 0)) hideList.push([n, n.visible]); });
    // followGull N: the target is the world position of flock gull N, read from the module's own gullPose at the sea clock, before every picture.
    const pose = { x: 0, y: 0, z: 0, heading: 0, bank: 0, flap: 0 };
    const aimGull = () => { if (scene.followGull === undefined) return; module.surveyGullPose(scene.followGull, sw.nature.time, sw.harbour.barge(), pose); sw.controls.target.set(pose.x, pose.y + 3.2, pose.z + (scene.followGull % 2 === 0 ? 8 : 0)); sw.controls.update(); };
    if (street) { city.setMode('street'); sw.cancelFlight(); }
    const place = k => {
      if (!path) return;
      const t = Math.min(1, k / total) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(t)), f = t - i, a = path[i], b = path[i + 1], at = j => a[j] + (b[j] - a[j]) * f;
      if (street) { sw.camera.position.set(at(0), k > 0 ? sw.camera.position.y : at(1), at(2)); sw.camera.lookAt(at(3), at(4), at(5)); }
      else pose(inPlan ? mapped([at(0), at(1), at(2)]) : [at(0), at(1), at(2)], inPlan ? mapped([at(3), at(4), at(5)]) : [at(3), at(4), at(5)]);
      const body = sw.traffic.body('visitor');
      // The visitor body is carried along with the path (the walk is the harness's, not the user's), so the app's own
      // propose/solve step does not pull the camera back; in street mode only y is left to the eye spring.
      if (body) { body.x = sw.camera.position.x; body.z = sw.camera.position.z; if (!street || k === 0) body.y = sw.camera.position.y; }
    };
    try {
      place(0);
      if (scene.waitUntil) {
        const until = new AsyncFunction('city', '__sw', 'return (' + scene.waitUntil + ');'), limit = scene.waitSteps || 1200; let k = 0;
        for (; k < limit && !(await until(city, sw)); k++) { elapsed += .1; city.update(.1, elapsed); syncNear(); }
        if (k >= limit) {
          const note = scene.waitReport ? ' [' + JSON.stringify(await new AsyncFunction('city', '__sw', 'return (' + scene.waitReport + ');')(city, sw)) + ']' : '';
          throw Error('waitUntil never held: ' + scene.waitUntil + note);
        }
      }
      if (scene.aimAt) { const b = sw.traffic.body(scene.aimAt); if (!b) throw Error('no body ' + scene.aimAt); sw.controls.target.fromArray(mapped([b.x, b.y + 1.5, b.z])); sw.controls.update(); }
      for (let f = 0, k = 0; f < n; f++) {
        if (f > 0) for (let s = 0; s < steps; s++) { k++; place(k); elapsed += dt; city.update(dt, elapsed); syncNear(); }
        if (hidden) hidden.visible = false;
        for (const h of hideList) h[0].visible = false;
        aimGull();
        if (scene.settleMs) await sleep(scene.settleMs);
        await captureFrame(Object.assign({}, scene, { position: undefined, followResident: undefined, masks: undefined, sequenceOf: scene.name, checks: f === 0 ? scene.checks : null }), scene.name + '-' + String(f).padStart(2, '0'), null);
      }
    } finally {
      if (hidden) hidden.visible = hiddenWas;
      for (const h of hideList) h[0].visible = h[1];
      frozen = false;
      if (street) city.setMode('orbit');
    }
  }

  for (const scene of config.scenes) {
    const restore = [];
    try {
      city.setEnvironment({ time: scene.environment || 'day', weather: scene.weather || 'clear' });
      let wanted = applyCamera(scene);
      surveying = true; syncNear();
      await nextFrames(scene.frames === undefined ? 40 : scene.frames);
      await sleep(scene.waitMs === undefined ? 400 : scene.waitMs);
      if (scene.eval) await new AsyncFunction('city', '__sw', 'scene', scene.eval)(city, sw, scene);
      if (scene.freeze) { frozen = true; for (const t of scene.toggles || []) restore.push(applyToggle(t)); }
      if (scene.stepDt) await runSequence(scene);
      else {
        const count = scene.sequence > 0 ? scene.sequence : 1;
        for (let i = 0; i < count; i++) {
          if (i > 0) await sleep(scene.intervalMs === undefined ? 350 : scene.intervalMs);
          wanted = await captureFrame(scene, count > 1 ? scene.name + '-' + String(i).padStart(2, '0') : scene.name, wanted);
        }
      }
      const step = () => { elapsed += 1 / 60; city.update(1 / 60, elapsed); syncNear(); };
      if (config.inventory) {
        applyCamera(scene); await nextFrames(2); timingLoop = true;
        shots[shots.length - 1].inventoryDraws = probe.inventory(step);
        timingLoop = false;
      }
      if (config.profile) {
        applyCamera(scene); await nextFrames(2); timingLoop = true;
        for (let i = 0; i < 30; i++) probe.frame(step);
        await post('/__survey/profile?start', '');
        for (let i = 0; i < 120; i++) probe.frame(step);
        await post('/__survey/profile?name=' + encodeURIComponent(scene.name), '');
        timingLoop = false;
      }
      if (config.timing) {
        applyCamera(scene); syncNear();
        await nextFrames(2); timingLoop = true; const gl = sw.renderer.getContext(), ms = [], p0 = sw.viewCamera.position.clone();
        for (let i = 0; i < 100; i++) { const t0 = performance.now(); elapsed += 1 / 60; city.update(1 / 60, elapsed); syncNear(); gl.finish(); if (i >= 10) ms.push(performance.now() - t0); }
        timingLoop = false; ms.sort((a, b) => a - b);
        const moved = sw.viewCamera.position.distanceTo(p0);
        if (moved > 0.05) throw Error('timing: the camera moved during the timed loop (' + round(moved, 3) + ' m)');
        shots[shots.length - 1].frameMs = { median: round(ms[Math.floor(ms.length / 2)], 2), p95: round(ms[Math.min(ms.length - 1, Math.ceil(ms.length * 0.95) - 1)], 2) };
        log('frameMs ' + scene.name + ' median ' + shots[shots.length - 1].frameMs.median + ' p95 ' + shots[shots.length - 1].frameMs.p95);
        const shot = shots[shots.length - 1];
        timingLoop = true;
        shot.cost = probe.summary(Array.from({ length: 120 }, () => probe.frame(step)));
        log('cost ' + scene.name + ' ' + JSON.stringify(shot.cost));
        if (scene.glide) {
          const from = [sw.viewCamera.position.toArray(), sw.controls.target.toArray()], g = scene.glide, count = Math.round((g.seconds || 6) * 60);
          const to = [g.position, g.target].map(p => g.space === 'plan' ? mapped(p) : p);
          const rows = [];
          for (let i = 1; i <= count; i++) {
            const t = i / count, e = t * t * (3 - 2 * t), at = (a, b) => a.map((v, k) => v + (b[k] - v) * e);
            rows.push(probe.frame(() => { pose(at(from[0], to[0]), at(from[1], to[1])); step(); }));
          }
          shot.glide = probe.summary(rows);
          log('glide ' + scene.name + ' ' + JSON.stringify(shot.glide));
        }
        timingLoop = false;
      }
      // the driver drops a draw it refuses without a word: whatever it was is missing from the picture
      const refused = sw.renderer.getContext().getError();
      if (refused) addError('scene ' + scene.name, 'WebGL error ' + refused);
    } catch (e) { addError('scene ' + scene.name, e && e.stack || e); }
    finally { for (const undo of restore.reverse()) { try { undo(); } catch (_) {} } frozen = false; }
  }
  const info = { batches: sw.draws.stats?.(), programs: sw.renderer.info.programs.length, geometries: sw.renderer.info.memory.geometries, textures: sw.renderer.info.memory.textures, nature: city.stats().nature, tier: config.tier, withoutFurniture: !!config.withoutFurniture, canvas: [sw.renderer.domElement.width, sw.renderer.domElement.height], loadMs, renderer: city.stats().renderer };
  await post('/__survey/report', JSON.stringify({ info, shots, errors }), 'application/json');
}
main().catch(e => addError('main', e && e.stack || e)).finally(async () => {
  try { await post('/__survey/report', JSON.stringify({ info: { failed: true }, shots, errors }), 'application/json'); } catch (_) {}
  await post('/__survey/done', 'done').catch(() => {});
});
`;

// A minimal DevTools protocol client for the page Chrome opened.
async function connect(profileDir) {
  const [port] = (await fs.readFile(path.join(profileDir, 'DevToolsActivePort'), 'utf8')).split('\n');
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const socket = new WebSocket(pages.find(p => p.type === 'page' && p.url.includes('__survey')).webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const waiting = new Map();
  let id = 0;
  socket.onmessage = e => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result); waiting.delete(m.id); };
  return (method, params) => new Promise(resolve => { waiting.set(++id, resolve); socket.send(JSON.stringify({ id, method, params })); });
}

// ---------- server ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
  '.ktx2': 'image/ktx2', '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };

function readBody(req, limit = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { reject(Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function findChrome() {
  const candidates = [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'];
  const found = candidates.find(p => p && existsSync(p));
  if (!found) throw Error('No Chrome/Edge found; set CHROME_PATH');
  return found;
}

// Measurements on the saved PNGs and the scene checks; returns the failed checks (they fail the run with --strict).
async function measure(report, outDir) {
  const failures = [], load = async n => decodePNG(await fs.readFile(path.join(outDir, n + '.png')));
  for (const shot of report.shots || []) {
    const metrics = {}, result = {}, want = shot.checks || {};
    const check = (key, value, limit, ok) => { result[key] = { value, limit, ok }; if (!ok) failures.push(shot.name + ': ' + key + ' ' + JSON.stringify(value) + ' (limit ' + limit + ')'); };
    if (shot.glareRect) { const g = clipped(await load(shot.name), shot.glareRect); metrics.glare = { share: +g.share.toFixed(5), largest: g.largest, area: g.area }; }
    if (shot.mask) {
      const img = await load(shot.name), m = await load(shot.name + '-mask'), win = maskOf(m, [255, 0, 0]), cer = maskOf(m, [0, 255, 0]);
      const wl = maskLumas(img, win), cl = maskLumas(img, cer);
      metrics.panes = { pixels: wl.length, p99: +percentile(wl, .99).toFixed(1), litShare: +litShare(img, win).toFixed(3), tones: toneCount(img, win).tones };
      metrics.ceramic = { pixels: cl.length, p95: +percentile(cl, .95).toFixed(1) };
      metrics.paneOverCeramic = wl.length && cl.length ? +(metrics.panes.p99 / Math.max(1, metrics.ceramic.p95)).toFixed(3) : null;
    }
    if (want.glareMax !== undefined && metrics.glare) check('glare', metrics.glare.share, want.glareMax, metrics.glare.share <= want.glareMax);
    if (want.paneOverCeramicMax !== undefined && metrics.paneOverCeramic !== null && metrics.paneOverCeramic !== undefined) check('paneOverCeramic', metrics.paneOverCeramic, want.paneOverCeramicMax, metrics.paneOverCeramic <= want.paneOverCeramicMax);
    if (want.tonesMin !== undefined && metrics.panes) check('tones', metrics.panes.tones, want.tonesMin, metrics.panes.tones >= want.tonesMin);
    if (want.feetMax !== undefined) { const worst = shot.feet ? Math.max(...shot.feet.map(Math.abs)) : Infinity; check('feet', shot.feet, want.feetMax, worst <= want.feetMax); }
    if (!shot.allowInside && shot.camera && shot.camera.inside.length) check('camera', shot.camera, 'outside geometry', false);
    shot.metrics = metrics; shot.result = result;
  }
  return failures;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const outDir = path.resolve(root, opts.out);
  let scenes = JSON.parse(await fs.readFile(path.resolve(root, opts.scenes), 'utf8'));
  if (!Array.isArray(scenes)) throw Error('Scenes file must be a JSON array');
  if (opts.only) {
    const missing = opts.only.filter(n => !scenes.some(s => s.name === n));
    if (missing.length) throw Error('Unknown scene(s) in --only: ' + missing.join(', '));
    scenes = scenes.filter(s => opts.only.includes(s.name));
  }
  // Tier-aware scenes: tiers = run only there; checkTiers = checks count only there (the scene is still captured and measured).
  const skipped = scenes.filter(s => Array.isArray(s.tiers) && !s.tiers.includes(opts.tier)).map(s => s.name);
  scenes = scenes.filter(s => !skipped.includes(s.name)).map(s => Array.isArray(s.checkTiers) && !s.checkTiers.includes(opts.tier) && s.checks
    ? Object.assign({}, s, { checks: null, checksSkippedOnTier: opts.tier }) : s);
  if (skipped.length) console.log('skipped on tier ' + opts.tier + ': ' + skipped.join(', '));
  if (!scenes.length) throw Error('No scenes to run');
  await fs.mkdir(outDir, { recursive: true });

  console.log('building debug bundle ...');
  const bundles = await buildBundle(opts.withoutFurniture, opts.overlay);
  const perf = await fs.readFile(path.join(here, 'system-world-survey-perf.js'));
  const config = Buffer.from(JSON.stringify({ tier: opts.tier, scenes, timing: opts.timing, withoutFurniture: opts.withoutFurniture, inventory: opts.inventory, still: opts.still, profile: opts.profile }));

  const notFound = new Set();
  let devtools = null;
  // CPU profiles of the page through Chrome's debugging port.
  async function profiler(query) {
    if (!devtools) devtools = await connect(profileDir);
    if (query.has('start')) {
      await devtools('Profiler.enable'); await devtools('Profiler.setSamplingInterval', { interval: 200 });
      await devtools('Profiler.start');
      return;
    }
    const { profile } = await devtools('Profiler.stop'), name = query.get('name').replace(/[^a-z0-9-]/g, '-');
    await fs.writeFile(path.join(outDir, name + '.cpuprofile'), JSON.stringify(profile));
    const self = new Map(), byId = new Map(profile.nodes.map(n => [n.id, n]));
    profile.samples.forEach((id, i) => {
      const f = byId.get(id).callFrame, key = f.functionName + ' ' + f.url.split('/').pop() + ':' + f.lineNumber;
      self.set(key, (self.get(key) || 0) + (profile.timeDeltas[i] || 0));
    });
    console.log('profile ' + name + ' (self ms)');
    for (const [key, us] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 35)) console.log('  ' + Math.round(us / 1000) + '  ' + key);
  }
  let saved = 0, report = null, finish, profileDir = null;
  const done = new Promise(r => { finish = r; });
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
      if (req.method === 'POST') {
        const body = await readBody(req);
        if (url.pathname === '/__survey/shot') {
          const name = (url.searchParams.get('name') || '').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 80);
          if (!name) return send(400, 'text/plain', 'bad name');
          await fs.writeFile(path.join(outDir, name + '.png'), body); saved++;
          console.log('saved ' + path.relative(root, path.join(outDir, name + '.png')) + ' (' + Math.round(body.length / 1024) + ' KB)');
          return send(200, 'text/plain', 'ok');
        }
        if (url.pathname === '/__survey/profile') {
          await profiler(url.searchParams);
          return send(200, 'text/plain', 'ok');
        }
        if (url.pathname === '/__survey/report') {
          const data = JSON.parse(body.toString('utf8'));
          // A later (failure-path) report must not clobber a complete one.
          if (!report || !data.info?.failed) report = { ...data, generatedAt: new Date().toISOString(), http404: [...notFound] };
          else report.http404 = [...notFound];
          await fs.writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
          return send(200, 'text/plain', 'ok');
        }
        if (url.pathname === '/__survey/log') { console.log('[page] ' + body.toString('utf8')); return send(200, 'text/plain', 'ok'); }
        if (url.pathname === '/__survey/done') { send(200, 'text/plain', 'ok'); finish('done'); return; }
        return send(404, 'text/plain', 'not found');
      }
      if (url.pathname === '/__survey/index.html') return send(200, MIME['.html'], PAGE_HTML);
      if (url.pathname === '/__survey/page.js') return send(200, MIME['.js'], PAGE_JS);
      if (url.pathname === '/__survey/perf.js') return send(200, MIME['.js'], perf);
      if (url.pathname === '/__survey/bundle.js') return send(200, MIME['.js'], bundles.scene);
      if (url.pathname === '/js/vendor/system-world/nature-worker.js') return send(200, MIME['.js'], bundles.worker);
      if (url.pathname === '/__survey/config.json') return send(200, MIME['.json'], config);
      const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const file = path.resolve(uiRoot, rel);
      if (file !== uiRoot && !file.startsWith(uiRoot + path.sep)) return send(403, 'text/plain', 'forbidden');
      let stat = null; try { stat = await fs.stat(file); } catch (_) { /* missing */ }
      if (!stat || !stat.isFile()) { if (!/favicon/.test(url.pathname)) notFound.add(url.pathname); return send(404, 'text/plain', 'not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'no-store' });
      (await import('node:fs')).createReadStream(file).pipe(res);
    } catch (e) { console.error('server error: ' + e.message); try { res.writeHead(500); res.end(); } catch (_) { /* gone */ } }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const pageUrl = 'http://127.0.0.1:' + port + '/__survey/index.html';

  const chromePath = findChrome();
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'sw-survey-'));
  profileDir = profile;
  const args = ['--headless=new', '--user-data-dir=' + profile, '--window-size=' + opts.width + ',' + opts.height, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--enable-unsafe-swiftshader', '--force_high_performance_gpu', ...(opts.profile ? ['--remote-debugging-port=0'] : []), pageUrl];
  console.log('server ' + pageUrl + '\nlaunching ' + chromePath);
  const chrome = spawn(chromePath, args, { stdio: 'ignore', windowsHide: true });
  let spawnError = null;
  chrome.on('error', e => { spawnError = e; finish('spawn-error'); });
  chrome.on('exit', code => { if (!report) { console.error('Chrome exited early with code ' + code); finish('chrome-exit'); } });

  const timer = setTimeout(() => finish('timeout'), opts.timeout * 1000);
  const reason = await done;
  clearTimeout(timer);

  const stopChrome = () => {
    if (!chrome.pid || chrome.exitCode !== null) return;
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
    else try { process.kill(-chrome.pid, 'SIGKILL'); } catch (_) { try { chrome.kill('SIGKILL'); } catch (__) { /* gone */ } }
  };
  const cleanup = async () => {
    stopChrome();
    server.closeAllConnections?.(); server.close();
    for (let i = 0; i < 10; i++) { try { await fs.rm(profile, { recursive: true, force: true }); break; } catch (_) { await new Promise(r => setTimeout(r, 300)); } }
  };

  if (opts.keepOpen && reason === 'done') {
    console.log('--keep-open: server and Chrome stay up at ' + pageUrl + ' (Ctrl+C to stop)');
    process.on('SIGINT', async () => { await cleanup(); process.exit(0); });
    await new Promise(() => {});
  }
  await cleanup();

  if (spawnError) { console.error('Could not start Chrome: ' + spawnError.message); process.exit(1); }
  let failures = [];
  if (report && report.shots && report.shots.length) {
    failures = await measure(report, outDir);
    report.skipped = { tier: opts.tier, scenes: skipped };
    await fs.writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
    for (const name of new Set(report.shots.filter(s => s.sequence).map(s => s.sequence))) console.log('sheet ' + writeSheet(outDir, name));
  }
  const errorCount = report?.errors?.length || 0;
  console.log('--- summary ---');
  console.log('result: ' + reason + ', shots saved: ' + saved + ', page errors: ' + errorCount + (report?.http404?.length ? ', 404s: ' + report.http404.join(' ') : ''));
  if (report?.info?.canvas) console.log('canvas ' + report.info.canvas.join('x') + ', tier ' + report.info.tier + ', ' + report.info.renderer);
  if (opts.timing) console.log('frameMs (median/p95): ' + (report?.shots || []).filter(x => x.frameMs).map(x => x.scene + ' ' + x.frameMs.median + '/' + x.frameMs.p95).join(', '));
  for (const e of report?.errors || []) console.log('  error [' + e.where + '] ' + String(e.message).split('\n')[0]);
  for (const s of report?.shots || []) if (s.metrics && Object.keys(s.metrics).length) console.log('  ' + s.name + ' ' + JSON.stringify(s.metrics) + (s.feet ? ' feet ' + JSON.stringify(s.feet) : ''));
  for (const f of failures) console.log('  CHECK FAILED ' + f);
  console.log('report: ' + path.relative(root, path.join(outDir, 'report.json')));
  process.exit(reason === 'done' && report && !report.info?.failed && errorCount === 0 && !(opts.strict && failures.length) ? 0 : 1);
}

main().catch(e => { console.error(e.message || e); process.exit(1); });
