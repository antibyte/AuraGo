// Exercise the real relaxed pose and joint hierarchy of every Desktop model offline.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import * as T from 'three';
import { loadSkeleton } from './pet-skeleton.mjs';

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const json = path => JSON.parse(readFileSync(file(path), 'utf8'));
const window = {};
vm.runInNewContext(readFileSync(file('ui/js/desktop/core/pet-gestures.js'), 'utf8'), { window });
const catalog = json('assets/desktop-pets/catalog.json');
const names = ['pet-bow', 'pet-stretch', 'pet-spin', 'pet-peek', 'pet-high-five', 'pet-shimmy', 'pet-skip'];

for (const pet of Object.keys(catalog)) {
    const path = 'ui/3d/pets/' + pet + '/';
    const { gltf: { scene }, skeleton, rest } = await loadSkeleton(file(path + 'model.glb'));
    const bones = new Map(skeleton.bones.map(b => [b.name.replace(/[^a-z0-9]/gi, '').toLowerCase(), b]));
    let mesh;
    scene.traverse(object => { if (object.isSkinnedMesh) mesh = object; });
    const neutral = T.AnimationClip.parse(json(path + 'motions.json').clips.find(c => c.id === 'idle-subtle').clip);
    const gestures = window.AuraPetGestures.build(T, scene, bones, mesh, neutral, pet);
    assert.deepEqual(Array.from(gestures, g => g.id), names, pet);
    skeleton.bones.forEach((bone, i) => {
        assert.ok(bone.position.equals(rest[i].p) && bone.quaternion.equals(rest[i].q), pet + ' must leave the bind pose intact');
    });

    const mixer = new T.AnimationMixer(scene);
    const point = new T.Vector3(), vertices = mesh.geometry.attributes.position;
    for (const { id, loop, clip } of gestures) {
        const label = pet + '/' + id;
        assert.equal(loop, id === 'pet-skip' || id === 'pet-shimmy', label);
        assert.equal(clip.tracks.length, bones.size + 1, label);
        assert.ok(clip.validate(), label);
        const moving = new Set();
        for (const track of clip.tracks) {
            assert.ok(track.values.every(Number.isFinite), label);
            if (track.getValueSize() !== 4) continue;
            const start = new T.Quaternion().fromArray(track.values).normalize(), q = new T.Quaternion();
            for (let i = 0; i < track.values.length; i += 4) {
                q.fromArray(track.values, i);
                assert.ok(Math.abs(1 - q.length()) < .0001, label + ' normalized rotations');
                const angle = q.normalize().angleTo(start);
                if (angle > .05) moving.add(track.name);
                if (pet.startsWith('chess-') && track.name.startsWith('DEF-thigh')) {
                    assert.ok(angle < .34, label + ' keep steps inside the robe');
                }
            }
            // A full turn can end at the negated quaternion of the same rotation.
            assert.ok(q.angleTo(start) < .002, label + ' continuous endpoints');
        }
        assert.ok(moving.size >= 2, label + ' needs articulated movement');
        if (id === 'pet-high-five') {
            const limb = bones.get('tentacle01l') || bones.get('defupperarml') || bones.get('defspine003');
            assert.ok(moving.has(limb.name + '.quaternion'), label + ' must reach out');
        }
        const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
        action.clampWhenFinished = true;
        scene.rotation.y = id === 'pet-skip' ? 1.35 : .12;
        const heights = [];
        for (let frame = 0; frame <= 8; frame++) {
            mixer.setTime(clip.duration * frame / 8);
            scene.updateMatrixWorld(true);
            let floor = Infinity;
            // Sample the actual skin, including tails and feet that extend beyond their joints.
            for (let i = 0; i < vertices.count; i += 19) {
                point.fromBufferAttribute(vertices, i);
                mesh.applyBoneTransform(i, point).applyMatrix4(mesh.matrixWorld);
                floor = Math.min(floor, point.y);
                assert.ok(point.y < 2.2 && Number.isFinite(point.x + point.z), label + ' within the camera');
            }
            heights.push(floor);
        }
        const low = Math.min(...heights), high = Math.max(...heights);
        assert.ok(low > -.055, label + ' floor ' + low);
        if (id === 'pet-spin' || id === 'pet-skip') {
            assert.ok(high - low > .075 && heights.at(-1) < .055, label + ' must leave the ground and land');
        } else {
            assert.ok(high < .075, label + ' must stay grounded ' + high);
        }
        action.stop();
    }
    mixer.uncacheRoot(scene);
}

for (const locale of ['cs','da','de','el','en','es','fr','hi','it','ja','nl','no','pl','pt','sv','zh']) {
    const labels = json('ui/lang/desktop/' + locale + '.json');
    for (const action of ['bow', 'stretch', 'spin']) assert.ok(labels['desktop.pet_action_' + action]?.trim(), locale + '/' + action);
}
console.log(Object.keys(catalog).length + ' models, ' + names.length + ' gestures each, ground contact, loops and 16 locales passed.');
