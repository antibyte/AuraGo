// Dev script: measures the walk of the 3D Storymaker characters for the catalog field `walk: {stride_px, contacts}`.
// It poses each model with the real player rig (SM.modelRig.apply, the v3 path that samples walk-happy at frac(walkCycles)
// of the clip) and reads the skinned sole vertices and the toe bones, so the numbers are what the renderer draws.
//   stride_px  design px per cycle at depth 1 and scale 1: the ground speed under a stance foot, times the clip length
//   contacts   the clip phases (0..1) at which each foot first reaches the ground of the frame (the lowest point of the
//              other foot, which the renderer pins to the floor), sorted
// Run: node scripts/measure-storymaker-walk.mjs [hoodie professor punk]   (DEBUG=1 prints sole and toe heights)
import path from 'node:path';
import * as THREE from 'three';
import { loadSkeleton } from './pet-skeleton.mjs';
import { loadPlayer, readJSON, root } from './storymaker-test-support.mjs';

const median = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const quantile = (a, q) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * q)];
const STEPS = 480, CONTACT_EPS = 0.012;   // model units: the model is 1.75 tall
const core = loadPlayer({ StorymakerVendor: { THREE }, TextDecoder }).StorymakerCore;
const catalog = readJSON('ui/img/storymaker/catalog.json'), idx = core.scene.indexCatalog(catalog);
const humanRig = readJSON('ui/img/storymaker/' + catalog.rig.file.replace(/^\//, ''));

async function measure(id) {
    const { gltf } = await loadSkeleton(path.join(root, 'assets/storymaker/models/' + id + '.glb'));
    const rig = core.modelRig.create(gltf.scene, readJSON('assets/storymaker/models/' + id + '-motions.json'));
    const state = extra => Object.assign({ pose: { a: 'stand', b: 'stand', u: 1 }, walkTime: null, phase: 0, expression: 'neutral', facing: 1 }, extra);
    const pres = { view: 'profile', mouth: 'rest' }, v = new THREE.Vector3(), at = new THREE.Vector3();
    const world = p => { const m = p.mesh; v.fromBufferAttribute(m.geometry.attributes.position, p.index); m.applyBoneTransform(p.index, v).applyMatrix4(m.matrixWorld); return [v.x, v.y, v.z]; };
    core.modelRig.apply(rig, state({}), 0, pres);
    // rig.sole holds the lowest vertices of every skinned mesh; keep those that touch the floor in the standing pose (the shoes)
    const stand = rig.sole.map(world), lowest = Math.min(...stand.map(q => q[1]));
    const feetIdx = rig.sole.map((p, i) => i).filter(i => stand[i][1] < lowest + 0.03), side = stand.map(q => (q[0] > 0 ? 1 : 0));   // 1: the left foot
    const toe = ['DEF-toeR', 'DEF-toeL'].map(n => rig.bones.get(n));
    const frames = [];
    for (let k = 0; k < STEPS; k++) {
        core.modelRig.apply(rig, state({ walkCycles: k / STEPS, walkWeight: 1 }), 0, pres);
        const ys = [[], []];
        feetIdx.forEach(i => ys[side[i]].push(world(rig.sole[i])[1]));
        frames.push({ floor: Math.min(...ys[0], ...ys[1]), sole: ys.map(a => Math.min(...a)), toe: toe.map(o => { o.getWorldPosition(at); return [at.y, at.z]; }) });
    }
    if (process.env.DEBUG) frames.forEach((f, k) => k % 20 === 0 && console.log(k / STEPS, f.sole.map(h => (h - f.floor).toFixed(3)).join(' '), f.toe.map(t => t[0].toFixed(3)).join(' ')));
    // Stance speed: while a foot's sole lies on the ground of the frame and its ball (the toe bone) still moves back, the ground
    // moves under that foot at the toe's backward speed (the toe moves forward again in the push-off, which is left out). The
    // median over both feet is the stride; the quartile spread says how much the clip's feet slide.
    const rates = [], contacts = [];
    for (let foot = 0; foot < 2; foot++) {
        const gap = i => frames[(i + STEPS) % STEPS].sole[foot] - frames[(i + STEPS) % STEPS].floor;
        for (let k = 0; k < STEPS; k++) {
            if (gap(k - 1) >= CONTACT_EPS && gap(k) < CONTACT_EPS) contacts.push(k / STEPS);   // a touchdown
            const vz = (frames[(k + 1) % STEPS].toe[foot][1] - frames[(k + STEPS - 1) % STEPS].toe[foot][1]) / 2 * STEPS;
            if (gap(k) < CONTACT_EPS && vz < 0) rates.push(vz);
        }
    }
    const back = median(rates), spread = (quantile(rates, 0.75) - quantile(rates, 0.25)) / Math.abs(back);
    const body = core.rig.bodyOf(humanRig, (idx.byId['char.' + id].params || {}).body);
    // model units -> design px: the group scale 2/1.75, the 2.2-unit camera over 768 px, the 880/768 sprite matrix, the rig scale
    const px = Math.abs(back) * (2 / 1.75) * (768 / 2.2) * (880 / 768) * core.rig.scaleFor(humanRig, core.stage.DESIGN_H, 1, 1, body);
    return {
        id, stride_px: Math.round(px), contacts: contacts.sort((x, y) => x - y).map(c => Math.round(c * 100) / 100),
        modelStride: Math.round(-back * 1000) / 1000, spread: Math.round(spread * 100) / 100, stanceShare: Math.round(rates.length / STEPS / 2 * 100) / 100
    };
}

for (const id of process.argv.slice(2).length ? process.argv.slice(2) : ['hoodie', 'professor', 'punk']) console.log(JSON.stringify(await measure(id)));
