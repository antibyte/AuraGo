// Zombert's seven VARCO zombie clips: committed sources, retargeted pack, pools, game pack and the unchanged other pets.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(path.join(root, ...p));
const sha = b => createHash('sha256').update(b).digest('hex');
const pets = path.join(root, 'ui/3d/pets');
const ids = ['zombie-idle', 'zombie-walk', 'zombie-slow-walk', 'zombie-twitch-walk', 'zombie-drag-run', 'zombie-fall', 'zombie-get-up'];
const keys = ['zombie_stiff_idle_looping', 'zombie_walk_looping', 'zombie_slow_walk_looping', 'zombie_twitch_walk_looping', 'zombie_drag_run_1', 'falling_motion', 'supine_get_up'];

// Sources and provenance: small, no raw GLB, VARCO ids recorded.
const prov = JSON.parse(read('assets/desktop-pets/zombert/varco-motions/provenance.json'));
assert.deepEqual([prov.tier, prov.points, prov.license, prov.raw_files_committed], ['PLUS', 0, 'PRIVATE', false]);
for (const key of keys) {
    const file = path.join(root, 'assets/desktop-pets/zombert/varco-motions', key + '.json');
    assert.ok(statSync(file).size < 200 * 1024, key + ' source must stay compact');
    const record = prov.animations[key];
    assert.ok(/^[0-9a-f-]{36}$/.test(record.node_id) && /^[0-9a-f-]{36}$/.test(record.task_id) && /^[0-9a-f]{64}$/.test(record.raw_sha256) && record.raw_bytes > 1e6, key + ' provenance');
    assert.equal(record.source_json_sha256, sha(readFileSync(file)), key + ' source differs from its provenance');
}

// Retargeted pack.
const pack = JSON.parse(read('ui/3d/pets/zombert/motions.json'));
const manifest = JSON.parse(read('ui/3d/pets/zombert/motions-manifest.json'));
const model = read('ui/3d/pets/zombert/model.glb');
assert.equal(pack.model_sha256, sha(model));
assert.equal(pack.clips.length, 37);
assert.deepEqual(manifest.clips.map(c => c.id), pack.clips.map(c => c.id));
const glbJson = JSON.parse(model.subarray(20, 20 + model.readUInt32LE(12)));
const boneNames = glbJson.nodes.filter(n => n.name && /^(Root|DEF-)/.test(n.name)).map(n => n.name.replace(/[.]/g, ''));
assert.equal(boneNames.length, 53);
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))) * 180 / Math.PI;
const q = new THREE.Quaternion(), p = new THREE.Quaternion();
for (const id of ids) {
    const item = pack.clips.find(c => c.id === id), clip = item.clip;
    assert.ok(item, id);
    assert.equal(item.loop, ['zombie-fall', 'zombie-get-up'].includes(id) ? false : true, id + ' loop flag');
    assert.ok(clip.duration > 3 && clip.duration < 13, id + ' duration');
    const tracks = new Map(clip.tracks.map(t => [t.name, t]));
    for (const bone of boneNames) assert.ok(tracks.has(bone + '.quaternion'), id + ' lacks ' + bone);
    assert.ok(tracks.has('DEF-spine.position'), id + ' lacks the hips position');
    let moving = 0;
    for (const t of clip.tracks) {
        assert.ok(t.values.every(Number.isFinite) && t.times.every(Number.isFinite), id + ' ' + t.name + ' finite');
        if (t.type === 'quaternion') {
            for (let i = 0; i < t.values.length; i += 4) assert.ok(Math.abs(Math.hypot(...t.values.slice(i, i + 4)) - 1) < 2e-4, id + ' ' + t.name + ' unit length');
            if (t.times.length > 2) {
                moving++;
                if (item.loop) { const n = t.values.length - 4; q.fromArray(t.values, n); p.fromArray(t.values, 0); assert.ok(angle(q, p) < 5, `${id} ${t.name} loop seam ${angle(q, p).toFixed(1)} deg (one frame ahead of the first)`); }
            }
        }
    }
    assert.ok(moving >= 20, id + ' must animate the body');
    const hips = tracks.get('DEF-spine.position');
    for (let i = 3; i < hips.values.length; i += 3) { assert.ok(Math.abs(hips.values[i] - hips.values[0]) < 1e-3 && Math.abs(hips.values[i + 2] - hips.values[2]) < 1e-3, id + ' must stay in place (no horizontal hips drift)'); }
    if (/walk|run/.test(id)) assert.ok(item.groundSpeed > .1 && item.groundSpeed < 3, id + ' ground speed');
    else assert.ok(!item.groundSpeed, id + ' is no gait');
    assert.equal(manifest.clips.find(c => c.id === id).groundSpeed, item.groundSpeed);
}
const loopSeam = pack.clips.filter(c => ids.includes(c.id) && c.loop).map(c => c.id);
assert.equal(loopSeam.length, 5);

// Pools: every id exists, repetition is weight, waving stays in the shared beats.
assert.deepEqual(manifest.pools, pack.pools);
const have = new Set(pack.clips.map(c => c.id));
for (const [key, list] of Object.entries(pack.pools)) { assert.ok(list.length && list.every(id => have.has(id)), 'pool ' + key); }
assert.deepEqual(pack.pools.falling, ['zombie-fall']);
assert.equal(pack.pools['running-left'].filter(id => id === 'zombie-walk').length, 3);
assert.ok(pack.pools['running-left'].includes('walk-happy') && pack.pools.idle.includes('zombie-idle') && pack.pools.idleRest.includes('idle-a'));
assert.ok(have.has('greeting'), 'The greeting wave stays available');
const behaviour = read('ui/js/desktop/core/pet-3d.js').toString('utf8');
assert.ok(/const activeIdleBeats = \[[^\]]*'greeting'/.test(behaviour) && /waving: \['greeting'\]/.test(behaviour), 'Beats keep waving');

// Game pack.
const game = JSON.parse(read('ui/3d/aura-drift/zombie/zombert.json'));
assert.deepEqual([game.version, game.folder, game.model_url, game.model_height], [1, 'zombert', '/3d/pets/zombert/model.glb', 1.75]);
assert.equal(game.model_sha256, sha(model));
assert.deepEqual(game.clips.map(c => c.id), ids);
for (const c of game.clips) {
    const item = pack.clips.find(x => x.id === c.id);
    assert.deepEqual([c.loop, c.duration, c.groundSpeed], [item.loop, item.clip.duration, item.groundSpeed]);
    assert.deepEqual(c.clip, item.clip);
    assert.equal(game.sources[c.id], item.source_sha256);
}
assert.equal(game.provenance.license, 'PRIVATE');

// Other pets keep their pack: no pools anywhere else.
let others = 0;
for (const folder of readdirSync(pets)) {
    const file = path.join(pets, folder, 'motions.json');
    if (folder === 'zombert' || !statSync(path.join(pets, folder)).isDirectory()) continue;
    try { statSync(file); } catch { continue; }
    assert.ok(!('pools' in JSON.parse(readFileSync(file, 'utf8'))), folder + ' must not ship pools'); others++;
}
assert.ok(others > 10);

// A rebuild reproduces the committed files.
const check = spawnSync(process.execPath, [path.join(root, 'scripts/build-zombert-varco-motions.mjs'), '--check'], { encoding: 'utf8' });
assert.equal(check.status, 0, check.stdout + check.stderr);
console.log('Zombert VARCO motions: sources, retarget, loops, pools, game pack and --check passed.');
