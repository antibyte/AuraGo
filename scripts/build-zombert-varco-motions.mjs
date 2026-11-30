// Zombert: seven VARCO Animate zombie clips on the 53-joint pet skeleton.
//   node scripts/build-zombert-varco-motions.mjs --import <dir>  raw VARCO GLBs -> compact committed sources
//   node scripts/build-zombert-varco-motions.mjs                 retarget; merge into motions.json/manifest, write the game pack
//   node scripts/build-zombert-varco-motions.mjs --check         same, but only compare with the committed files
// `build-punk-pet-motions.mjs --pet=zombert` calls mergeVarco() too, so a rebuild keeps the clips.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { loadSkeleton, reset } from './pet-skeleton.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sourceDir = path.join(root, 'assets/desktop-pets/zombert/varco-motions');
export const petDir = path.join(root, 'ui/3d/pets/zombert');
export const gameFile = path.join(root, 'ui/3d/aura-drift/zombie/zombert.json');
export const FPS = 24;
export const PET_HEIGHT = 1.75;
export const CLIPS = [
    { key: 'zombie_stiff_idle_looping', id: 'zombie-idle', name: 'Zombie_Idle', loop: true },
    { key: 'zombie_walk_looping', id: 'zombie-walk', name: 'Zombie_Walk', loop: true },
    { key: 'zombie_slow_walk_looping', id: 'zombie-slow-walk', name: 'Zombie_Slow_Walk', loop: true },
    { key: 'zombie_twitch_walk_looping', id: 'zombie-twitch-walk', name: 'Zombie_Twitch_Walk', loop: true },
    { key: 'zombie_drag_run_1', id: 'zombie-drag-run', name: 'Zombie_Drag_Run', loop: true },
    { key: 'falling_motion', id: 'zombie-fall', name: 'Zombie_Fall', loop: false, heading: 'first' },
    { key: 'supine_get_up', id: 'zombie-get-up', name: 'Zombie_Get_Up', loop: false, heading: 'last' }
];
// Repetition is weight (pet-3d.js picks uniformly from the list).
const walkPool = ['zombie-walk', 'zombie-walk', 'zombie-walk', 'zombie-slow-walk', 'zombie-slow-walk', 'zombie-twitch-walk', 'zombie-twitch-walk', 'zombie-drag-run', 'walk-happy'];
const idleClips = ['idle-a', 'idle-talking', 'idle-foldarms', 'idle-listening', 'idle-subtle'];
export const POOLS = {
    'running-left': walkPool, 'running-right': walkPool,
    idle: ['zombie-idle', 'zombie-idle', 'zombie-idle', ...idleClips],
    idleRest: ['zombie-idle', 'zombie-idle', 'zombie-idle', ...idleClips],
    falling: ['zombie-fall']
};
const NOTES = { loopBlendFrames: 8, tier: 'PLUS', points: 0, license: 'PRIVATE' };

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const r5 = v => Math.round(v * 1e5) / 1e5;
const round5 = (k, v) => typeof v === 'number' ? r5(v) : v;

// ---- import: raw VARCO GLB -> compact source ------------------------------------------------------------------
async function importOne(dir, spec, run) {
    const file = path.join(dir, 'zombert-anim-' + spec.key + '.glb');
    const raw = await readFile(file);
    const record = run.animations[spec.key];
    assert.ok(record, 'Run record lacks ' + spec.key);
    assert.equal(sha(raw), record.sha256, spec.key + ' differs from the VARCO run record');
    const s = await loadSkeleton(file);
    assert.equal(s.gltf.animations.length, 1);
    const anim = s.gltf.animations[0];
    const bones = s.skeleton.bones;
    for (const b of bones) assert.ok(b.scale.distanceTo(new THREE.Vector3(1, 1, 1)) < 1e-4, 'Unexpected bone scale');
    let mesh; s.gltf.scene.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
    const pos = mesh.geometry.attributes.position;
    let height = 0; for (let i = 0; i < pos.count; i++) height = Math.max(height, pos.getY(i));
    const t0 = Math.min(...anim.tracks.map(t => t.times[0])), t1 = Math.max(...anim.tracks.map(t => t.times[t.times.length - 1]));
    const intervals = Math.round((t1 - t0) * FPS), frames = intervals + 1;
    const quat = {}; let rootPos = null;
    for (const track of anim.tracks) {
        const [bone, prop] = track.name.split('.');
        const interpolant = track.createInterpolant(); const out = [];
        for (let f = 0; f < frames; f++) {
            const v = interpolant.evaluate(Math.min(t1, t0 + f / FPS));
            if (prop === 'quaternion') {
                let q = new THREE.Quaternion(v[0], v[1], v[2], v[3]).normalize();
                if (q.w < 0) q = new THREE.Quaternion(-q.x, -q.y, -q.z, -q.w);
                out.push(Math.round(q.x * 1e5), Math.round(q.y * 1e5), Math.round(q.z * 1e5));
            } else { assert.equal(prop, 'position'); out.push(Math.round(v[0] * 1e5), Math.round(v[1] * 1e5), Math.round(v[2] * 1e5)); }
        }
        if (prop === 'quaternion') quat[bone] = out; else { assert.equal(bone, 'Root'); rootPos = out; }
    }
    assert.ok(rootPos && Object.keys(quat).length === 20, 'Expected 20 rotation tracks and the Root position');
    const body = JSON.stringify({
        version: 1, key: spec.key, fps: FPS, frames, source_start: r5(t0), source_end: r5(t1), height: r5(height),
        units: 'Quaternions are stored as x,y,z * 1e5 (w >= 0 is rebuilt); Root position in 1e-5 m. Frame i is source time source_start + i / fps.',
        bones: bones.map((b, i) => [b.name, b.parent?.isBone ? bones.indexOf(b.parent) : -1, r5(b.quaternion.x), r5(b.quaternion.y), r5(b.quaternion.z), r5(b.quaternion.w), r5(b.position.x), r5(b.position.y), r5(b.position.z)]),
        quat, rootPos
    }) + '\n';
    assert.ok(Buffer.byteLength(body) < 200 * 1024, spec.key + ' source too large');
    await writeFile(path.join(sourceDir, spec.key + '.json'), body);
    const gen = JSON.parse(await readFile(path.join(root, 'assets/desktop-pets/zombert/generation.json'), 'utf8'));
    return { key: spec.key, clip_id: spec.id, raw_sha256: sha(raw), raw_bytes: raw.length, varco_node_id: record.nodeId, varco_task_id: record.taskId, source_json_sha256: sha(body), source_json_bytes: Buffer.byteLength(body), flow: run.flowId, rig_node_id: run.rigNodeId, rig_task_id: gen.varco.rig_task_id };
}
export async function importSources(dir) {
    const run = JSON.parse(await readFile(path.join(dir, 'zombert-anim-zombie.json'), 'utf8'));
    await mkdir(sourceDir, { recursive: true });
    const files = [];
    for (const spec of CLIPS) files.push(await importOne(dir, spec, run));
    const body = JSON.stringify({ version: 1, character: 'Zombert', service: 'VARCO Animate', flow_id: run.flowId, rig_node_id: run.rigNodeId, rig_task_id: files[0].rig_task_id, tier: NOTES.tier, points: NOTES.points, license: NOTES.license, raw_files_committed: false, animations: Object.fromEntries(files.map(f => [f.key, { clip_id: f.clip_id, node_id: f.varco_node_id, task_id: f.varco_task_id, raw_sha256: f.raw_sha256, raw_bytes: f.raw_bytes, source_json_sha256: f.source_json_sha256, source_json_bytes: f.source_json_bytes }])) }, null, 2) + '\n';
    await writeFile(path.join(sourceDir, 'provenance.json'), body);
    return files;
}

// ---- retarget --------------------------------------------------------------------------------------------------
const names = { Hips: 'DEF-spine', Spine: 'DEF-spine001', Spine1: 'DEF-spine002', Spine2: 'DEF-spine003', Neck: 'DEF-spine004', Head: 'DEF-spine006' };
for (const [side, suffix] of [['Left', 'L'], ['Right', 'R']]) {
    for (const [s, t] of [['Shoulder', 'shoulder'], ['Arm', 'upper_arm'], ['ForeArm', 'forearm'], ['Hand', 'hand'], ['UpLeg', 'thigh'], ['Leg', 'shin'], ['Foot', 'foot'], ['ToeBase', 'toe']]) names[side + s] = 'DEF-' + t + suffix;
    ['thumb', 'f_index', 'f_middle', 'f_ring', 'f_pinky'].forEach((t, finger) => { for (let seg = 0; seg < 3; seg++) names[`HandLoRA_Bip01_${suffix}_Finger${finger}${seg ? seg : ''}`] = `DEF-${t}0${seg + 1}${suffix}`; });
}
export const BONE_MAP = names;

export async function loadSource(key) {
    const file = path.join(sourceDir, key + '.json');
    const raw = await readFile(file);
    return { ...JSON.parse(raw), sha256: sha(raw) };
}
export function quatAt(src, bone, f, out = new THREE.Quaternion()) {
    const a = src.quat[bone], x = a[f * 3] / 1e5, y = a[f * 3 + 1] / 1e5, z = a[f * 3 + 2] / 1e5;
    return out.set(x, y, z, Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z))).normalize();
}
// Source skeleton as plain Object3Ds (the Root bone is the hierarchy top).
export function sourceRig(src) {
    const nodes = src.bones.map(b => { const o = new THREE.Object3D(); o.name = b[0]; o.quaternion.set(b[2], b[3], b[4], b[5]); o.position.set(b[6], b[7], b[8]); return o; });
    const group = new THREE.Group();
    src.bones.forEach((b, i) => (b[1] < 0 ? group : nodes[b[1]]).add(nodes[i]));
    group.updateMatrixWorld(true);
    return { group, nodes, byName: new Map(nodes.map(n => [n.name, n])), rest: nodes.map(n => n.getWorldQuaternion(new THREE.Quaternion())) };
}
export function poseSource(rig, src, f) {
    for (const [bone, _] of Object.entries(src.quat)) quatAt(src, bone, f, rig.byName.get(bone).quaternion);
    rig.byName.get('Root').position.set(src.rootPos[f * 3] / 1e5, src.rootPos[f * 3 + 1] / 1e5, src.rootPos[f * 3 + 2] / 1e5);
    rig.group.updateMatrixWorld(true);
}
export function resetSource(rig, src) { src.bones.forEach((b, i) => { rig.nodes[i].quaternion.set(b[2], b[3], b[4], b[5]); rig.nodes[i].position.set(b[6], b[7], b[8]); }); rig.group.updateMatrixWorld(true); }

const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))) * 180 / Math.PI;

// The VARCO clips come with an arbitrary yaw (idle -40, slow walk +70 degrees ...). The heading is the facing direction of the
// hip line (right hip -> left hip, turned a quarter), averaged over a loop, or taken from the standing end of a fall / get-up.
export function heading(src, mode) {
    const rig = sourceRig(src), L = rig.byName.get('LeftUpLeg'), R = rig.byName.get('RightUpLeg'), a = new THREE.Vector3(), b = new THREE.Vector3();
    const at = f => { poseSource(rig, src, f); const l = L.getWorldPosition(a).sub(R.getWorldPosition(b)); return [-l.z, l.x]; };
    const picks = mode === 'first' ? [0] : mode === 'last' ? [src.frames - 1] : Array.from({ length: src.frames }, (_, f) => f);
    let x = 0, z = 0; for (const f of picks) { const [fx, fz] = at(f); const n = Math.hypot(fx, fz) || 1; x += fx / n; z += fz / n; }
    return Math.atan2(x, z);
}

// Retargets one source onto the loaded pet skeleton. Returns per-frame local rotations and hips positions.
export function retarget(src, target, mode = 'mean') {
    const turn = heading(src, mode), yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -turn);
    const rig = sourceRig(src);
    const ratio = PET_HEIGHT / src.height;
    reset(target);
    const bones = target.skeleton.bones, byName = new Map(bones.map(b => [b.name, b]));
    const targetRest = bones.map(b => b.getWorldQuaternion(new THREE.Quaternion()));
    const restIndex = new Map(bones.map((b, i) => [b, i]));
    const mapped = new Map(); // target bone -> source node
    for (const b of src.bones) { if (b[0] === 'Root') continue; const t = byName.get(BONE_MAP[b[0]]); assert.ok(t, 'No pet bone for ' + b[0]); mapped.set(t, rig.byName.get(b[0])); }
    assert.equal(mapped.size, bones.length - 1, 'Every pet bone except Root must be mapped');
    const sourceRestWorld = new Map([...mapped.values()].map(n => [n, rig.rest[rig.nodes.indexOf(n)]]));
    const restLocal = bones.map(b => ({ q: b.quaternion.clone(), p: b.position.clone() }));
    const hipsBone = byName.get('DEF-spine'), hipsSource = rig.byName.get('Hips');
    const hipsRest = hipsBone.getWorldPosition(new THREE.Vector3());
    const animated = new Set(Object.keys(src.quat).map(n => byName.get(BONE_MAP[n])));
    const frames = [], hipsY = [], feet = [];
    const inv = new THREE.Quaternion(), tmp = new THREE.Quaternion(), tmpP = new THREE.Vector3();
    for (let f = 0; f < src.frames; f++) {
        poseSource(rig, src, f);
        const locals = [];
        bones.forEach((b, i) => {
            const s = mapped.get(b);
            if (s && animated.has(b)) {
                const world = s.getWorldQuaternion(new THREE.Quaternion()).premultiply(yaw).multiply(sourceRestWorld.get(s).clone().invert()).multiply(targetRest[i]);
                b.parent.updateWorldMatrix(true, false);
                b.quaternion.copy(b.parent.getWorldQuaternion(inv).invert().multiply(world)).normalize();
            } else b.quaternion.copy(restLocal[i].q);
            if (b === hipsBone) {
                b.parent.updateWorldMatrix(true, false);
                const y = hipsSource.getWorldPosition(tmpP).y * ratio;
                b.position.set(hipsRest.x, y, hipsRest.z).applyMatrix4(new THREE.Matrix4().copy(b.parent.matrixWorld).invert());
                hipsY.push(y);
            }
            b.updateWorldMatrix(false, false);
            locals.push(b.quaternion.clone());
        });
        frames.push({ q: locals, hips: hipsBone.position.clone() });
        target.gltf.scene.updateMatrixWorld(true);
        feet.push(['DEF-footL', 'DEF-toeL', 'DEF-footR', 'DEF-toeR'].map(n => byName.get(n).getWorldPosition(new THREE.Vector3())));
    }
    // hemisphere continuity for runtime slerp
    for (let i = 0; i < bones.length; i++) for (let f = 1; f < frames.length; f++) if (frames[f].q[i].dot(frames[f - 1].q[i]) < 0) frames[f].q[i].set(-frames[f].q[i].x, -frames[f].q[i].y, -frames[f].q[i].z, -frames[f].q[i].w);
    reset(target);
    return { frames, feet, ratio, animated: bones.map(b => animated.has(b)), hipsY, headingDeg: r5(turn * 180 / Math.PI) };
}

// Loop seam: pose difference between the last and the first frame, against the largest step between neighbours.
export function seam(frames, animated) {
    const n = frames.length, step = (a, b) => Math.max(...frames[a].q.map((q, i) => animated[i] ? angle(q, frames[b].q[i]) : 0));
    const steps = []; for (let f = 1; f < n; f++) steps.push(step(f - 1, f));
    const hip = (a, b) => frames[a].hips.distanceTo(frames[b].hips) * 100;
    return { seamDeg: step(n - 1, 0), seamHipsCm: hip(n - 1, 0), stepMaxDeg: Math.max(...steps), stepMedianDeg: steps.sort((a, b) => a - b)[steps.length >> 1] };
}

// Cuts a seamless loop: the tail eases into the first pose, then the (now duplicate) last frame goes.
function closeLoop(frames, animated, blend) {
    const n = frames.length, out = frames.map(fr => ({ q: fr.q.map(q => q.clone()), hips: fr.hips.clone() }));
    for (let k = 1; k <= blend; k++) {
        const f = n - 1 - blend + k, t = k / blend, e = t * t * (3 - 2 * t);
        out[f].q = out[f].q.map((q, i) => animated[i] ? q.clone().slerp(frames[0].q[i].dot(q) < 0 ? frames[0].q[i].clone().multiplyScalar(-1) : frames[0].q[i], e) : q);
        out[f].hips.lerp(frames[0].hips, e);
    }
    out.pop();
    return out;
}

// In-place ground speed (m/s at the pet's size): median backward speed of the planted foot.
export function groundSpeed(feet) {
    const n = feet.length, floor = Math.min(...feet.flatMap(f => f.map(p => p.y))), samples = [];
    const low = (f, side) => Math.min(feet[f][side * 2].y, feet[f][side * 2 + 1].y);
    for (let f = 0; f < n - 1; f++) for (const side of [0, 1]) {
        const other = 1 - side;
        if (low(f, side) > floor + .06 || low(f + 1, side) > floor + .06 || low(f, side) > low(f, other) + .01) continue;
        const z = i => (feet[i][side * 2].z + feet[i][side * 2 + 1].z) / 2;
        samples.push(-(z(f + 1) - z(f)) * FPS);
    }
    if (samples.length < n / 4) return 0;
    samples.sort((a, b) => a - b);
    return samples[samples.length >> 1];
}

const uuid = id => { const h = sha('zombert-varco:' + id); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
function toClip(spec, bones, frames, animated, hipsName) {
    const n = frames.length, duration = n / FPS, tracks = [];
    const times = frames.map((_, f) => f / FPS);
    bones.forEach((b, i) => {
        if (animated[i]) tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, frames.flatMap(fr => fr.q[i].toArray())));
        else tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', [0, duration], [...frames[0].q[i].toArray(), ...frames[0].q[i].toArray()]));
        if (b.name === hipsName) tracks.push(new THREE.VectorKeyframeTrack(b.name + '.position', times, frames.flatMap(fr => fr.hips.toArray())));
    });
    const json = THREE.AnimationClip.toJSON(new THREE.AnimationClip(spec.id, duration, tracks));
    json.uuid = uuid(spec.id);
    return json;
}

export async function buildVarco(target) {
    const clips = [], report = {};
    const modelHash = target.hash;
    for (const spec of CLIPS) {
        const src = await loadSource(spec.key);
        const r = retarget(src, target, spec.heading);
        let frames = r.frames;
        const before = seam(frames, r.animated);
        if (spec.loop) frames = closeLoop(frames, r.animated, NOTES.loopBlendFrames);
        const after = spec.loop ? seam(frames, r.animated) : before;
        const speed = /walk|run/.test(spec.id) ? groundSpeed(r.feet) : 0;
        const clip = toClip(spec, target.skeleton.bones, frames, r.animated, 'DEF-spine');
        clips.push({ id: spec.id, name: spec.name, loop: spec.loop, source_sha256: src.sha256, groundSpeed: r5(speed), clip });
        report[spec.id] = { sourceHeadingDeg: r.headingDeg, duration: clip.duration, loop: spec.loop, groundSpeed: r5(speed), ratio: r5(r.ratio), seamBefore: before, seamAfter: after };
    }
    const prov = JSON.parse(await readFile(path.join(sourceDir, 'provenance.json'), 'utf8'));
    const varco = { service: prov.service, flow_id: prov.flow_id, rig_node_id: prov.rig_node_id, rig_task_id: prov.rig_task_id, tier: prov.tier, points: prov.points, license: prov.license, provenance_sha256: sha(await readFile(path.join(sourceDir, 'provenance.json'))), clips: CLIPS.map(c => c.id) };
    return { clips, pools: POOLS, varco, report, modelHash };
}

const ids = new Set(CLIPS.map(c => c.id));
// Appends the zombie clips and pools to a punk-builder pack (replacing earlier copies).
export function mergePack(pack, built) {
    const clips = [...pack.clips.filter(c => !ids.has(c.id)), ...built.clips];
    return { ...pack, clips, pools: built.pools, varco_motions: built.varco };
}
export const serialize = value => JSON.stringify(value, round5) + '\n';
export function mergeManifest(manifest, pack, body) {
    return { ...manifest, clips: pack.clips.map(({ id, name, loop, source_sha256, clip, groundSpeed }) => ({ id, name, loop, source_sha256, duration: clip.duration, ...(groundSpeed !== undefined ? { groundSpeed } : {}) })), pools: pack.pools, bytes: Buffer.byteLength(body), sha256: sha(body) };
}
export function gamePack(pack, built) {
    const body = {
        version: 1, folder: 'zombert', pet_id: 'aurago-zombie-3d', model_url: '/3d/pets/zombert/model.glb', model_sha256: pack.model_sha256,
        model_height: PET_HEIGHT, fps: FPS, license: 'PRIVATE', provenance: built.varco,
        sources: Object.fromEntries(built.clips.map(c => [c.id, c.source_sha256])),
        clips: built.clips.map(c => ({ id: c.id, name: c.name, loop: c.loop, duration: c.clip.duration, groundSpeed: c.groundSpeed, clip: c.clip }))
    };
    return serialize(body);
}

export async function mergeVarco(pack, manifest, target) {
    const built = await buildVarco(target);
    assert.equal(pack.model_sha256, target.hash);
    const merged = mergePack(pack, built), body = serialize(merged);
    assert.ok(Buffer.byteLength(body) < 10 * 1024 * 1024);
    return { pack: merged, body, manifest: JSON.stringify(mergeManifest(manifest, merged, body), null, 2) + '\n', game: gamePack(merged, built), report: built.report };
}

async function main() {
    const args = process.argv.slice(2);
    if (args[0] === '--import') { assert.ok(args[1], '--import needs the directory with the raw VARCO GLBs'); const files = await importSources(path.resolve(args[1])); console.log(files.map(f => `${f.clip_id}: ${f.source_json_bytes} bytes`).join('\n')); return; }
    const check = args[0] === '--check';
    assert.ok(args.length === 0 || (check && args.length === 1), 'Usage: [--import <dir> | --check]');
    const target = await loadSkeleton(path.join(petDir, 'model.glb'));
    const pack = JSON.parse(await readFile(path.join(petDir, 'motions.json'), 'utf8'));
    const manifest = JSON.parse(await readFile(path.join(petDir, 'motions-manifest.json'), 'utf8'));
    const result = await mergeVarco(pack, manifest, target);
    const files = [[path.join(petDir, 'motions.json'), result.body], [path.join(petDir, 'motions-manifest.json'), result.manifest], [gameFile, result.game]];
    for (const [file, body] of files) {
        if (check) assert.equal(await readFile(file, 'utf8').catch(() => ''), body, path.relative(root, file) + ' is stale; run node scripts/build-zombert-varco-motions.mjs');
        else { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, body); }
    }
    console.log(JSON.stringify(result.report, null, 1));
    console.log(`${check ? 'Checked' : 'Built'} zombert VARCO motions: ${result.pack.clips.length} clips, motions.json ${Buffer.byteLength(result.body)} bytes, game pack ${Buffer.byteLength(result.game)} bytes`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
