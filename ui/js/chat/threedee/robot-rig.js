// ThreeDee robots: takes the loaded GLB, finds the bones of the rig contract, prepares the materials and
// offers muzzles, jets, lamps and per-bone hit boxes. Model space: front +Z, up +Y, left = +X.
//
// The animator never relies on the local axes of a bone. For every bone the rest orientation in model space is
// stored here, and a pose is a rotation A in model axes, carried along by the parent:
//     local = inverse(parentRest) * A * boneRest

import * as THREE from 'three';

const LAMP_HDR = 1.1;

export const RIG_BONES = {
    white: ['root', 'torso', 'head', 'antenna1', 'antenna2', 'upper_arm_l', 'forearm_l', 'hand_l',
        'upper_arm_r', 'forearm_r', 'hand_r'],
    red: ['root', 'pelvis', 'torso', 'head', 'antenna1', 'shoulder_l', 'upper_arm_l', 'forearm_l', 'hand_l',
        'shoulder_r', 'upper_arm_r', 'forearm_r', 'hand_r', 'thigh_l', 'shin_l', 'foot_l', 'thigh_r', 'shin_r', 'foot_r']
};

const DISSOLVE_PARS = `
uniform float uDissolve;
uniform vec3 uDissolveColor;
varying vec3 vDissolvePos;
float tdDissolveNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n = dot(i, vec3(1.0, 57.0, 113.0));
    vec4 a = fract(sin(vec4(n, n + 1.0, n + 57.0, n + 58.0)) * 43758.5453);
    vec4 b = fract(sin(vec4(n + 113.0, n + 114.0, n + 170.0, n + 171.0)) * 43758.5453);
    vec4 m = mix(a, b, f.z);
    vec2 k = mix(m.xz, m.yw, f.x);
    return mix(k.x, k.y, f.y);
}
`;

// adds a noise dissolve with a glowing edge (blink) to a standard or physical material
export function patchDissolve(material, uniforms) {
    const previous = material.onBeforeCompile;
    const previousKey = material.customProgramCacheKey;
    material.onBeforeCompile = function (shader, renderer) {
        if (previous) previous.call(this, shader, renderer);
        shader.uniforms.uDissolve = uniforms.uDissolve;
        shader.uniforms.uDissolveColor = uniforms.uDissolveColor;
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vDissolvePos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDissolvePos = position;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\n' + DISSOLVE_PARS)
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (uDissolve > 0.001) {
    float tdN = tdDissolveNoise(vDissolvePos * 21.0) * 0.72 + tdDissolveNoise(vDissolvePos * 67.0) * 0.28;
    float tdEdge = tdN - uDissolve * 1.08 + 0.04;
    if (tdEdge < 0.0) discard;
    totalEmissiveRadiance += uDissolveColor * (1.0 - smoothstep(0.0, 0.09, tdEdge)) * 4.0;
}`);
    };
    material.customProgramCacheKey = function () {
        return (previousKey ? previousKey.call(this) : '') + '|tdDissolve';
    };
}

function armourMaterial(source) {
    const m = new THREE.MeshPhysicalMaterial();
    THREE.MeshStandardMaterial.prototype.copy.call(m, source);
    m.defines = { STANDARD: '', PHYSICAL: '' };
    m.clearcoat = 0.7;
    m.clearcoatRoughness = 0.14;
    m.envMapIntensity = 1.0;
    return m;
}

function isLamp(material) {
    return !!(material.emissiveMap || (material.emissive && (material.emissive.r + material.emissive.g + material.emissive.b) > 0.01));
}

export function createRig(gltf, options = {}) {
    const id = options.id || 'white';
    const kind = id === 'red' ? 'red' : 'white';
    const size = options.size || 1;
    const model = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]));
    if (!model) throw new Error('[ThreeDee robots] ' + id + ': the GLB holds no scene');

    const nodes = new Map();
    const skinned = [];
    let visor = null;
    model.traverse((node) => {
        const known = nodes.get(node.name);
        if (node.name && (!known || (node.isBone && !known.isBone))) nodes.set(node.name, node);
        if (node.isSkinnedMesh) skinned.push(node);
    });
    visor = nodes.get('visor') || null;
    if (visor && !visor.isMesh) {
        const group = visor;
        visor = null;
        group.traverse((node) => { if (!visor && node.isMesh) visor = node; });
    }

    const missing = [];
    for (const name of RIG_BONES[kind]) if (!nodes.has(name)) missing.push('bone ' + name);
    for (const name of ['muzzle_l', 'muzzle_r', 'chest_lamp']) if (!nodes.has(name)) missing.push('empty ' + name);
    const jets = [];
    for (const [name, node] of nodes) if (name.startsWith('jet_') && !node.isMesh) jets.push(node);
    if (!jets.length) missing.push('empty jet_*');
    if (!visor) missing.push('mesh visor');
    const meshes = skinned.filter((m) => m !== visor);
    if (!meshes.length) missing.push('a skinned mesh');
    if (missing.length) {
        throw new Error('[ThreeDee robots] ' + id + ': the model does not meet the rig contract, missing: ' + missing.join(', '));
    }
    let mesh = meshes[0];
    for (const m of meshes) if (m.geometry.attributes.position.count > mesh.geometry.attributes.position.count) mesh = m;

    model.updateWorldMatrix(true, true);
    const modelInverse = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const modelQ = new THREE.Quaternion();
    const tmpPos = new THREE.Vector3();
    const tmpScale = new THREE.Vector3();
    const tmpMatrix = new THREE.Matrix4();
    model.matrixWorld.decompose(tmpPos, modelQ, tmpScale);
    const modelQInverse = modelQ.clone().invert();

    function restOf(node, outPos, outQ) {
        tmpMatrix.multiplyMatrices(modelInverse, node.matrixWorld);
        outPos.setFromMatrixPosition(tmpMatrix);
        node.getWorldQuaternion(outQ).premultiply(modelQInverse);
    }

    // bone records, parents first
    const records = [];
    const byName = new Map();
    const boneSet = new Set(RIG_BONES[kind].map((name) => nodes.get(name)));
    model.traverse((node) => {
        if (!boneSet.has(node)) return;
        let parent = node.parent;
        while (parent && parent !== model && !boneSet.has(parent)) parent = parent.parent;
        const rest = new THREE.Vector3();
        const restQ = new THREE.Quaternion();
        restOf(node, rest, restQ);
        const parentRest = new THREE.Quaternion();
        const parentPos = new THREE.Vector3();
        restOf(node.parent, parentPos, parentRest);
        const record = {
            name: node.name, bone: node, index: records.length,
            parent: boneSet.has(parent) ? byName.get(parent.name).index : -1,
            rest, restQ, invParentRest: parentRest.invert(),
            restLocalQ: node.quaternion.clone(), restLocalPos: node.position.clone(),
            points: null, normals: null, sources: null, box: new THREE.Box3(), modelBox: new THREE.Box3()
        };
        records.push(record);
        byName.set(node.name, record);
    });
    const rootRecord = byName.get('root');
    const rootParentInverse = new THREE.Matrix4().multiplyMatrices(modelInverse, rootRecord.bone.parent.matrixWorld).invert();

    // per bone: vertices in bone space (dominant skin weight), their box and their box in model space at rest
    const boneData = records.map(() => ({ p: [], n: [], s: [] }));
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    const toBone = new THREE.Matrix4();
    for (let mi = 0; mi < meshes.length; mi++) {
        const m = meshes[mi];
        const geometry = m.geometry;
        const position = geometry.attributes.position;
        const normal = geometry.attributes.normal;
        const skinIndex = geometry.attributes.skinIndex;
        const skinWeight = geometry.attributes.skinWeight;
        const skeletonBones = m.skeleton.bones;
        const matrices = skeletonBones.map((bone, i) => new THREE.Matrix4().multiplyMatrices(m.skeleton.boneInverses[i], m.bindMatrix));
        const recordOfSkin = skeletonBones.map((bone) => {
            let node = bone;
            while (node && !byName.has(node.name)) node = node.parent;
            return node ? byName.get(node.name).index : rootRecord.index;
        });
        const dominant = new Uint16Array(position.count);
        for (let i = 0; i < position.count; i++) {
            let best = skinIndex.getX(i);
            let weight = skinWeight.getX(i);
            if (skinWeight.getY(i) > weight) { best = skinIndex.getY(i); weight = skinWeight.getY(i); }
            if (skinWeight.getZ(i) > weight) { best = skinIndex.getZ(i); weight = skinWeight.getZ(i); }
            if (skinWeight.getW(i) > weight) { best = skinIndex.getW(i); }
            dominant[i] = best;
            const ri = recordOfSkin[best];
            const record = records[ri];
            toBone.copy(matrices[best]);
            v.fromBufferAttribute(position, i).applyMatrix4(toBone);
            boneData[ri].p.push(v.x, v.y, v.z);
            record.box.expandByPoint(v);
            if (normal) {
                n.fromBufferAttribute(normal, i).transformDirection(toBone);
                boneData[ri].n.push(n.x, n.y, n.z);
            }
            boneData[ri].s.push(mi, i);
            tmpMatrix.multiplyMatrices(modelInverse, record.bone.matrixWorld);
            v.applyMatrix4(tmpMatrix);
            record.modelBox.expandByPoint(v);
        }
        m.userData.dominantBone = dominant;
        m.frustumCulled = false;
        m.castShadow = true;
        m.receiveShadow = true;
    }
    for (let i = 0; i < records.length; i++) {
        records[i].points = new Float32Array(boneData[i].p);
        records[i].normals = new Float32Array(boneData[i].n);
        records[i].sources = new Uint32Array(boneData[i].s);
    }

    // materials
    const dissolve = { uDissolve: { value: 0 }, uDissolveColor: { value: new THREE.Color(kind === 'red' ? 0xff3b4d : 0x37e6ff) } };
    const materials = [];
    const lamps = [];
    const replaced = new Map();
    const replace = (source) => {
        let material = replaced.get(source);
        if (material) return material;
        material = armourMaterial(source);
        if (isLamp(material)) {
            if (material.emissiveMap) material.emissive.setRGB(1, 1, 1);
            const base = LAMP_HDR * (source.emissiveIntensity > 0 ? source.emissiveIntensity : 1);
            material.emissiveIntensity = base;
            lamps.push({ material, base });
        }
        patchDissolve(material, dissolve);
        replaced.set(source, material);
        materials.push(material);
        source.dispose();
        return material;
    };
    for (const m of meshes) m.material = Array.isArray(m.material) ? m.material.map(replace) : replace(m.material);
    visor.frustumCulled = false;
    // lets the visor find out which way its UVs run
    const visorQ = new THREE.Quaternion();
    restOf(visor, tmpPos, visorQ);
    visor.userData.toModel = visorQ;
    visor.userData.dissolve = dissolve;

    const muzzles = { l: nodes.get('muzzle_l'), r: nodes.get('muzzle_r') };
    // The line of fire is the +Z axis of the muzzle empty. A fist that was modelled askew would force a broken
    // wrist onto every shot, so an axis more than 12 degrees off the forearm is replaced by the forearm line.
    const muzzleAxis = { l: new THREE.Vector3(), r: new THREE.Vector3() };
    const muzzleRest = { l: new THREE.Vector3(), r: new THREE.Vector3() };
    const muzzleDirRest = { l: new THREE.Vector3(), r: new THREE.Vector3() };
    const muzzleSkew = { l: 0, r: 0 };
    for (const side of ['l', 'r']) {
        const q = new THREE.Quaternion();
        restOf(muzzles[side], muzzleRest[side], q);
        const reference = muzzleRest[side].clone().sub(byName.get('forearm_' + side).rest).normalize();
        muzzleDirRest[side].set(0, 0, 1).applyQuaternion(q);
        muzzleSkew[side] = muzzleDirRest[side].angleTo(reference) * 180 / Math.PI;
        if (muzzleSkew[side] > 12) muzzleDirRest[side].copy(reference);
        muzzleAxis[side].copy(muzzleDirRest[side]).applyQuaternion(q.invert());
    }

    const lampNode = nodes.get('chest_lamp');
    const bones = {};
    for (const record of records) bones[record.name] = record.bone;

    const hitInverse = new THREE.Matrix4();
    const hitOrigin = new THREE.Vector3();
    const hitDir = new THREE.Vector3();
    const invHit = new THREE.Matrix4();

    function slab(box, origin, dir) {
        let near = -Infinity;
        let far = Infinity;
        for (let axis = 0; axis < 3; axis++) {
            const o = origin.getComponent(axis);
            const d = dir.getComponent(axis);
            const min = box.min.getComponent(axis);
            const max = box.max.getComponent(axis);
            if (Math.abs(d) < 1e-9) {
                if (o < min || o > max) return -1;
                continue;
            }
            let a = (min - o) / d;
            let b = (max - o) / d;
            if (a > b) { const t = a; a = b; b = t; }
            if (a > near) near = a;
            if (b < far) far = b;
        }
        if (near > far || far < 0) return -1;
        return Math.max(near, 0);
    }

    // Shot ray against the bone boxes, then the nearest real vertex of that bone. Returns null for a miss.
    function hitTest(origin, dir) {
        model.updateWorldMatrix(true, true);
        let bestT = Infinity;
        let best = null;
        for (let i = 0; i < records.length; i++) {
            const record = records[i];
            if (!record.points.length || record.name.startsWith('antenna')) continue;
            hitInverse.copy(record.bone.matrixWorld).invert();
            hitOrigin.copy(origin).applyMatrix4(hitInverse);
            hitDir.copy(origin).add(dir).applyMatrix4(hitInverse).sub(hitOrigin);
            const t = slab(record.box, hitOrigin, hitDir);
            if (t >= 0 && t < bestT) { bestT = t; best = record; }
        }
        if (!best) return null;
        invHit.copy(best.bone.matrixWorld).invert();
        hitOrigin.copy(origin).applyMatrix4(invHit);
        hitDir.copy(origin).add(dir).applyMatrix4(invHit).sub(hitOrigin);
        const length = hitDir.length();
        hitDir.divideScalar(length);
        const points = best.points;
        const normals = best.normals;
        const near = 0.035 * 0.035;
        let pick = -1;
        let pickAlong = Infinity;
        let closest = -1;
        let closestScore = Infinity;
        for (let i = 0; i < points.length; i += 3) {
            const x = points[i] - hitOrigin.x;
            const y = points[i + 1] - hitOrigin.y;
            const z = points[i + 2] - hitOrigin.z;
            const facing = normals.length ? normals[i] * hitDir.x + normals[i + 1] * hitDir.y + normals[i + 2] * hitDir.z : -1;
            if (facing > -0.05) continue;
            const along = x * hitDir.x + y * hitDir.y + z * hitDir.z;
            const off = x * x + y * y + z * z - along * along;
            if (off < near && along < pickAlong) { pickAlong = along; pick = i; }
            if (off < closestScore) { closestScore = off; closest = i; }
        }
        if (pick < 0) pick = closest;
        const result = { position: new THREE.Vector3(), normal: new THREE.Vector3(), bone: best.bone, bindPoint: new THREE.Vector3(), mesh: null };
        if (pick < 0) {
            result.position.copy(dir).multiplyScalar(bestT).add(origin);
            result.normal.copy(dir).normalize().negate();
            result.mesh = mesh;
            result.bindPoint.copy(result.position).applyMatrix4(invHit);
            const skinIndex = mesh.skeleton.bones.indexOf(best.bone);
            if (skinIndex >= 0) {
                tmpMatrix.multiplyMatrices(mesh.skeleton.boneInverses[skinIndex], mesh.bindMatrix).invert();
                result.bindPoint.applyMatrix4(tmpMatrix);
            }
            return result;
        }
        result.position.set(points[pick], points[pick + 1], points[pick + 2]).applyMatrix4(best.bone.matrixWorld);
        if (normals.length) result.normal.set(normals[pick], normals[pick + 1], normals[pick + 2]).transformDirection(best.bone.matrixWorld);
        else result.normal.copy(dir).normalize().negate();
        const source = (pick / 3) * 2;
        result.mesh = meshes[best.sources[source]];
        result.bindPoint.fromBufferAttribute(result.mesh.geometry.attributes.position, best.sources[source + 1]);
        return result;
    }

    function muzzle(side, outPos, outDir) {
        const s = side === 'l' ? 'l' : 'r';
        const node = muzzles[s];
        node.updateWorldMatrix(true, false);
        if (outPos) outPos.setFromMatrixPosition(node.matrixWorld);
        if (outDir) outDir.copy(muzzleAxis[s]).transformDirection(node.matrixWorld);
        return outPos;
    }

    let lampLevel = 1;
    function setLamp(factor) {
        lampLevel = factor;
        for (let i = 0; i < lamps.length; i++) lamps[i].material.emissiveIntensity = lamps[i].base * factor;
    }

    let disposed = false;
    function dispose() {
        if (disposed) return;
        disposed = true;
        if (visor.userData.visorController) visor.userData.visorController.dispose();
        const textures = new Set();
        const all = materials.slice();
        all.push(...(Array.isArray(visor.material) ? visor.material : [visor.material]));
        for (const material of all) {
            for (const key in material) {
                const value = material[key];
                if (value && value.isTexture) textures.add(value);
            }
            material.dispose();
        }
        for (const texture of textures) texture.dispose();
        for (const m of meshes) {
            m.geometry.dispose();
            m.skeleton.dispose();
        }
        visor.geometry.dispose();
        if (visor.isSkinnedMesh) visor.skeleton.dispose();
    }

    return {
        id, kind, size, model, mesh, meshes, visor, bones, muzzle, jets,
        lamp: lampNode, setLamp,
        get lampLevel() { return lampLevel; },
        setDissolve(value) { dissolve.uDissolve.value = value; },
        dissolve,
        hitTest, dispose,
        // skeleton data for the animator, damage and ghosts
        skeleton: { records, byName, rootParentInverse, muzzleRest, muzzleDirRest, muzzleSkew }
    };
}
