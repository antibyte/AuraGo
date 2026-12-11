/* Aura Drift - the rigged animal pack: the built files (ui/3d/aura-drift/animals-v1/) and the runtime
 * module aura-drift-animals.js against a stubbed three.js.
 * Run: node scripts/test-aura-drift-animals.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSim } from './aura-drift-sim-loader.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' - ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}

console.log('Aura Drift rigged animals');

const MIB = 1024 * 1024;
const PACK = path.join(root, 'ui/3d/aura-drift/animals-v1');
const AUTHORING = path.join(root, 'assets/aura-drift/animals');
const KINDS = ['cow', 'sheep', 'llama', 'penguin', 'crab'];
const CLIPS = 'flail,idle,trot,walk';
const MAX_TRIANGLES = 8000, MAX_BYTES = 0.45 * MIB, MAX_PACK = 2.5 * MIB;

function glbJson(file) {
    const buf = readFileSync(file);
    if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
    const length = buf.readUInt32LE(12);
    return JSON.parse(buf.subarray(20, 20 + length).toString('utf8'));
}
function glbTriangles(json) {
    let n = 0;
    for (const mesh of json.meshes || []) for (const prim of mesh.primitives) {
        n += (prim.indices !== undefined ? json.accessors[prim.indices].count : json.accessors[prim.attributes.POSITION].count) / 3;
    }
    return n;
}

/* ---- pack contract ---------------------------------------------------------------------- */
const manifestPath = path.join(PACK, 'manifest.json');
if (!existsSync(manifestPath)) {
    check('animal pack exists (' + path.relative(root, manifestPath) + ')', false, 'the pack has not been built yet');
} else {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    check('manifest version 1 and generator', manifest.version === 1 && manifest.generator === 'assets/aura-drift/animals/build.py');
    check('NOTICE.txt present', existsSync(path.join(PACK, 'NOTICE.txt')));
    check('manifest lists exactly the five animals', Object.keys(manifest.animals || {}).sort().join(',') === KINDS.slice().sort().join(','));
    let total = 0;
    for (const kind of KINDS) {
        const e = (manifest.animals || {})[kind];
        if (!e) { check(kind + ' has a manifest entry', false); continue; }
        const file = path.join(PACK, e.file);
        if (!existsSync(file)) { check(kind + ' file exists', false, e.file); continue; }
        const data = readFileSync(file);
        total += data.length;
        check(kind + ' bytes and sha256 match the manifest', data.length === e.bytes && createHash('sha256').update(data).digest('hex') === e.sha256);
        check(kind + ' within budget (' + e.triangles + ' triangles, ' + (data.length / MIB).toFixed(2) + ' MiB)', e.triangles <= MAX_TRIANGLES && data.length <= MAX_BYTES);
        const json = glbJson(file);
        check(kind + ' triangle count matches the GLB', Math.round(glbTriangles(json)) === e.triangles, glbTriangles(json) + ' vs ' + e.triangles);
        check(kind + ' is one skinned mesh with one material', !!json.skins && json.skins.length === 1 && json.meshes.length === 1 && (json.materials || []).length === 1);
        check(kind + ' has at most 4 influences per vertex', json.meshes.every(m => m.primitives.every(p => p.attributes.JOINTS_0 !== undefined && p.attributes.JOINTS_1 === undefined)));
        const clips = (json.animations || []).map(a => a.name).sort().join(',');
        check(kind + ' has exactly the clips ' + CLIPS, clips === CLIPS && Object.keys(e.clips || {}).sort().join(',') === CLIPS, clips);
        check(kind + ' declares its clip durations and the gait speeds',
            ['idle', 'walk', 'trot', 'flail'].every(n => e.clips[n] && e.clips[n].duration > 0) && e.clips.walk.speed > 0 && e.clips.trot.speed > 0,
            JSON.stringify(e.clips));
        check(kind + ' has its game size', e.height > 0.5 && e.height < 4 && e.length > 0.5 && e.width > 0.5, JSON.stringify([e.height, e.length, e.width]));

        const genPath = path.join(AUTHORING, kind, 'generation.json');
        let ok = false, detail = 'missing';
        if (existsSync(genPath)) {
            const raw = readFileSync(genPath, 'utf8');
            const g = JSON.parse(raw).tripo || {};
            ok = g.tool === 'tripo_text_to_model' && typeof g.task_id === 'string' && typeof g.model_id === 'string' &&
                !!g.rig && typeof g.rig.task_id === 'string' && typeof g.rig.model_id === 'string' && typeof g.rig.topology === 'string' &&
                !!g.export && typeof g.export.export_id === 'string' && /^[0-9a-f]{64}$/.test(String(g.raw_mesh_sha256 || '')) && g.raw_mesh_bytes > 0 &&
                typeof g.prompt_text === 'string' && g.prompt_text.length > 80;
            /* Provenance carries no link that could expire or leak an account. */
            if (ok && /https?:|signature|token|amazonaws/i.test(raw)) { ok = false; detail = 'a URL or a credential in the provenance'; }
            else detail = '';
        }
        check(kind + ' has generation.json with its Tripo provenance', ok, detail);
    }
    check('pack totals at most ' + (MAX_PACK / MIB).toFixed(1) + ' MiB', total <= MAX_PACK && manifest.totalBytes === total,
        (total / MIB).toFixed(2) + ' MiB, manifest ' + manifest.totalBytes);
    check('no URL or credential in the pack folder', ['NOTICE.txt', 'manifest.json'].concat(KINDS.map(k => k + '.glb'))
        .every(f => !/https?:\/\/|\bsignature=|amazonaws/i.test(readFileSync(path.join(PACK, f), 'utf8'))));
}

/* ---- the roster ------------------------------------------------------------------------- */
{
    const roster = JSON.parse(readFileSync(path.join(AUTHORING, 'animals.json'), 'utf8'));
    check('the roster holds the five animals with a gait and leg chains', KINDS.every(k => roster[k] && roster[k].gait && Object.keys(roster[k].legs || {}).length >= 2));
}

/* ---- the runtime module, against a stub --------------------------------------------------- */
const AD = loadSim(['animals']);
check('the clip rate stays 1 without a usable speed', AD.animalClipRate(0, 3.7) === 1 && AD.animalClipRate(3.7, 0) === 1 && AD.animalClipRate(NaN, 3.7) === 1);
check('the clip rate matches the ground speed', Math.abs(AD.animalClipRate(3.7, 3.7) - 1) < 1e-9 && Math.abs(AD.animalClipRate(6.65, 3.7) - 6.65 / 3.7) < 1e-9);
check('the clip rate stays inside its bounds', AD.animalClipRate(0.1, 3.7) === 0.6 && AD.animalClipRate(100, 3.7) === 2.4);

/* Every track crosses with an animal the pack holds, so every biome gets the rigged models. */
{
    const tracks = AD.TRACKS.map(m => AD.buildTrack(m)).concat([20261106, 777].map(seed => AD.buildTrack(AD.dailyTrack(seed))));
    const kinds = new Set();
    for (const track of tracks) for (const a of AD.createFeatures(track, 1, {}).animals) kinds.add(a.kind);
    check('every track crosses with animals of the pack', kinds.size === KINDS.length && [...kinds].every(k => KINDS.includes(k)), [...kinds].join(','));
}

function stubThree() {
    class Obj {
        constructor() { this.children = []; this.position = { y: 0 }; this.isMesh = false; this.isSkinnedMesh = false; this.frustumCulled = true; this.receiveShadow = true; }
        add(c) { this.children.push(c); return this; }
        traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
    }
    class Action {
        constructor(clip) { this.clip = clip; this.name = clip.name; this.timeScale = 1; this.played = 0; this.fadedIn = 0; this.fadedOut = 0; }
        reset() { return this; }
        fadeIn() { this.fadedIn++; return this; }
        fadeOut() { this.fadedOut++; return this; }
        play() { this.played++; return this; }
    }
    class Mixer {
        constructor(root) { this.root = root; this.actions = []; this.updates = 0; this.stopped = 0; this.uncached = 0; }
        clipAction(clip) { const a = new Action(clip); this.actions.push(a); return a; }
        update() { this.updates++; }
        stopAllAction() { this.stopped++; }
        uncacheRoot() { this.uncached++; }
    }
    return {
        Group: Obj, AnimationMixer: Mixer,
        cloneSkeleton() {
            const model = new Obj(), mesh = new Obj();
            mesh.isMesh = true; mesh.isSkinnedMesh = true;
            mesh.skeleton = { disposed: 0, dispose() { this.disposed++; } };
            model.add(mesh);
            return model;
        }
    };
}
{
    const T = stubThree();
    check('without a pack the module returns no rig', AD.createAnimalRig(T, 'cow', 1) === null);
    const tpl = {
        scene: new T.Group(), clips: ['idle', 'walk', 'trot', 'flail'].map(name => ({ name })),
        meta: { height: 1.72, clips: { walk: { speed: 3.74 }, trot: { speed: 6.65 } } }
    };
    AD.assets = { animalRig: kind => (kind === 'cow' ? tpl : null) };
    check('a kind the pack does not hold returns no rig', AD.createAnimalRig(T, 'llama', 1) === null);
    const rig = AD.createAnimalRig(T, 'cow', 3);
    check('the rig is shaped like the node models', !!rig && rig.tumble.position.y === 0.86 && rig.model.position.y === -0.86 && rig.meta.height === 1.72 &&
        rig.kind === 'cow' && rig.seed === 3 && !!rig.mixer && rig.tumble.children[0] === rig.model);
    let mesh = null;
    rig.model.traverse(o => { if (o.isMesh) mesh = o; });
    check('the skinned mesh is never culled by its rest box', !!mesh && mesh.frustumCulled === false);

    const mixer = rig.mixer, byName = Object.fromEntries(mixer.actions.map(a => [a.name, a]));
    rig.pose('walk', 1 / 60, 3.74);
    check('the first pose plays the walk clip', rig.mode === 'walk' && byName.walk.played === 1 && byName.idle.played === 0 && mixer.updates === 1);
    for (let i = 0; i < 120; i++) rig.pose('walk', 1 / 60, 3.74);
    check('the gait rate follows the measured ground speed', Math.abs(byName.walk.timeScale - 1) < 0.02, byName.walk.timeScale.toFixed(3));
    for (let i = 0; i < 120; i++) rig.pose('walk', 1 / 60, 7.48);
    check('a faster animal plays its clip faster', Math.abs(byName.walk.timeScale - 2) < 0.05, byName.walk.timeScale.toFixed(3));
    for (let i = 0; i < 120; i++) rig.pose('walk', 1 / 60, 100);
    check('the rate stops at its upper bound', byName.walk.timeScale === 2.4, String(byName.walk.timeScale));
    rig.pose('trot', 1 / 60, 6.65);
    check('a mode change cross-fades to the next clip', rig.mode === 'trot' && byName.walk.fadedOut === 1 && byName.trot.fadedIn === 1 && byName.trot.played === 1);
    rig.pose('fly', 1 / 60, 30);
    /* rig.mode names the clip that plays, not the actor mode. */
    check('a hit animal plays the flail clip at its own rate', rig.mode === 'flail' && byName.flail.played === 1 && byName.flail.timeScale === 1 && byName.trot.fadedOut === 1, rig.mode);
    for (let i = 0; i < 120; i++) rig.pose('trot', 1 / 60, 6.65);
    check('the speed of a flight does not set the rate of the next gait', Math.abs(byName.trot.timeScale - 1) < 0.03, byName.trot.timeScale.toFixed(3));
    const before = mixer.updates;
    rig.pose('trot', 0, 0);
    check('a paused frame does not advance the mixer', mixer.updates === before && rig.mode === 'trot');
    rig.pose('unknown', 1 / 60, 0);
    check('an unknown mode falls back to idle', rig.mode === 'idle' && byName.idle.played === 1);
    rig.dispose();
    check('dispose stops the mixer and frees the skeleton', mixer.stopped === 1 && mixer.uncached === 1 && mesh.skeleton.disposed === 1);
    check('a three.js runtime without skeleton cloning returns no rig', AD.createAnimalRig({ Group: T.Group }, 'cow', 1) === null);
}

if (failures.length) {
    console.log('\n' + failures.length + ' check(s) failed');
    process.exit(1);
}
console.log('\nAll rigged animal checks passed');
