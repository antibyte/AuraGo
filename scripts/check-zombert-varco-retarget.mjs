// Offline visual proof for the Zombert VARCO clips: poses the pet model with the shipped clips and compares key joints with the
// raw source animation (turned to face +z and scaled to the pet's height). Run: node scripts/check-zombert-varco-retarget.mjs [--max-cm=N]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { loadSkeleton } from './pet-skeleton.mjs';
import * as V from './build-zombert-varco-motions.mjs';

const limit = Number((process.argv.find(a => a.startsWith('--max-cm=')) || '--max-cm=40').slice(9));
const target = await loadSkeleton(path.join(V.petDir, 'model.glb'));
const pack = JSON.parse(await readFile(path.join(V.petDir, 'motions.json'), 'utf8'));
const mixer = new THREE.AnimationMixer(target.gltf.scene);
const bones = new Map(target.skeleton.bones.map(b => [b.name, b]));
const probes = { head: ['Head', 'DEF-spine006'], handL: ['LeftHand', 'DEF-handL'], handR: ['RightHand', 'DEF-handR'], elbowL: ['LeftForeArm', 'DEF-forearmL'], elbowR: ['RightForeArm', 'DEF-forearmR'], kneeL: ['LeftLeg', 'DEF-shinL'], kneeR: ['RightLeg', 'DEF-shinR'], footL: ['LeftFoot', 'DEF-footL'], footR: ['RightFoot', 'DEF-footR'], toeL: ['LeftToeBase', 'DEF-toeL'], toeR: ['RightToeBase', 'DEF-toeR'] };
const out = {}; let worst = 0;
for (const spec of V.CLIPS.filter(c => ['zombie-walk', 'zombie-fall', 'zombie-get-up'].includes(c.id))) {
    const src = await V.loadSource(spec.key), rig = V.sourceRig(src), item = pack.clips.find(c => c.id === spec.id);
    const clip = THREE.AnimationClip.parse(item.clip), ratio = V.PET_HEIGHT / src.height, yaw = -V.heading(src, spec.heading);
    const action = mixer.clipAction(clip); action.play();
    const rows = {};
    for (const frac of [0, .25, .5, .75, 1]) {
        const f = Math.min(Math.round(frac * (src.frames - 1)), src.frames - 1), time = Math.min(f / V.FPS, clip.duration - 1e-4);
        mixer.setTime(time); target.gltf.scene.updateMatrixWorld(true);
        V.poseSource(rig, src, f);
        const hipsT = bones.get('DEF-spine').getWorldPosition(new THREE.Vector3()), hipsS = rig.byName.get('Hips').getWorldPosition(new THREE.Vector3());
        for (const [name, [s, t]] of Object.entries(probes)) {
            const a = rig.byName.get(s).getWorldPosition(new THREE.Vector3()), b = bones.get(t).getWorldPosition(new THREE.Vector3());
            const expect = new THREE.Vector3(a.x - hipsS.x, 0, a.z - hipsS.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiplyScalar(ratio);
            expect.x += hipsT.x; expect.z += hipsT.z; expect.y = a.y * ratio;
            const cm = expect.distanceTo(b) * 100;
            (rows[name] ||= []).push(cm);
        }
    }
    mixer.stopAllAction(); mixer.uncacheClip(clip);
    out[spec.id] = Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, Math.round(Math.max(...v) * 10) / 10]));
    out[spec.id].max = Math.max(...Object.values(out[spec.id])); worst = Math.max(worst, out[spec.id].max);
}
console.log('Max joint deviation from the scaled, re-aimed VARCO source (cm, 5 frames per clip, body 1.75 m):');
for (const [id, row] of Object.entries(out)) console.log(id.padEnd(14), Object.entries(row).map(([k, v]) => `${k} ${v}`).join('  '));
assert.ok(worst <= limit, `Retarget deviation ${worst} cm exceeds ${limit} cm`);
console.log(`Retarget deviation check passed (worst ${worst} cm).`);
