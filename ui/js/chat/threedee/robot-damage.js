// ThreeDee robots: dents and scorch marks that ride the moving armour.
//
// A ring of 14 marks per robot holds centre, radius, direction, depth, bone, heat and strength in bind space,
// as uniforms. The vertex shader presses the surface in and tilts the normal before skinning, only for the
// vertices of the mark's bone; the fragment shader blackens, roughens and adds a cooling glow.

import * as THREE from 'three';

export const DAMAGE_MARKS = 14;
// world units, as in the shader file of the theme
const DENT_RADIUS = 0.13;
const DENT_DEPTH = 0.035;
const DENT_MAX = 0.075;
const SCORCH_REACH = 1.45;

const VERTEX_PARS = `
attribute float aDamageBone;
uniform vec4 uDmgMark[${DAMAGE_MARKS}];
uniform vec4 uDmgDir[${DAMAGE_MARKS}];
uniform vec4 uDmgState[${DAMAGE_MARKS}];
uniform float uDmgMaxDent;
varying vec3 vDmgPos;
varying float vDmgBone;
vec3 tdDmgOffset;
void tdDamage(vec3 p, inout vec3 n) {
    tdDmgOffset = vec3(0.0);
    vec3 tilt = vec3(0.0);
    for (int i = 0; i < ${DAMAGE_MARKS}; i++) {
        vec4 state = uDmgState[i];
        if (state.z <= 0.0 || abs(state.x - aDamageBone) > 0.5) continue;
        vec4 mark = uDmgMark[i];
        vec3 d = p - mark.xyz;
        float r2 = dot(d, d) / (mark.w * mark.w);
        if (r2 >= 1.0) continue;
        float fall = (1.0 - r2) * (1.0 - r2);
        float depth = uDmgDir[i].w * state.z;
        tdDmgOffset += uDmgDir[i].xyz * depth * fall;
        // slope of the pit: the normal leans towards its middle
        vec3 grad = -4.0 * (1.0 - r2) * d / (mark.w * mark.w);
        tilt += (grad - n * dot(grad, n)) * depth;
    }
    float len = length(tdDmgOffset);
    if (len > uDmgMaxDent) tdDmgOffset *= uDmgMaxDent / len;
    n = normalize(n + tilt);
}
`;

const FRAGMENT_PARS = `
uniform vec4 uDmgMark[${DAMAGE_MARKS}];
uniform vec4 uDmgState[${DAMAGE_MARKS}];
varying vec3 vDmgPos;
varying float vDmgBone;
float tdDmgScorch = 0.0;
float tdDmgScrape = 0.0;
float tdDmgGlow = 0.0;
float tdDmgNoise(vec3 p) {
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
void tdDamageSurface(float unit) {
    float rough = -1.0;
    for (int i = 0; i < ${DAMAGE_MARKS}; i++) {
        vec4 state = uDmgState[i];
        if (state.z <= 0.0 || abs(state.x - vDmgBone) > 0.5) continue;
        vec4 mark = uDmgMark[i];
        vec3 d = vDmgPos - mark.xyz;
        float r = length(d) / (mark.w * ${SCORCH_REACH.toFixed(2)});
        if (r >= 1.3) continue;
        if (rough < 0.0) rough = tdDmgNoise(vDmgPos * 34.0 / unit) * 0.65 + tdDmgNoise(vDmgPos * 97.0 / unit) * 0.35;
        float edge = r + (rough - 0.5) * 0.75;
        float soot = (1.0 - smoothstep(0.12, 1.0, edge)) * min(state.z, 1.0);
        tdDmgScorch = max(tdDmgScorch, soot);
        // bright torn metal in the middle of the pit
        tdDmgScrape = max(tdDmgScrape, (1.0 - smoothstep(0.08, 0.34, edge)) * smoothstep(0.52, 0.72, rough) * min(state.z, 1.0));
        float ring = exp(-pow((edge - 0.34) * 5.5, 2.0)) + (1.0 - smoothstep(0.0, 0.3, edge)) * 0.6;
        float cracks = smoothstep(0.5, 0.9, tdDmgNoise(vDmgPos * 61.0 / unit + float(i)));
        tdDmgGlow = max(tdDmgGlow, ring * (0.45 + cracks) * state.y * min(state.z, 1.0));
    }
}
`;

export function createDamage(rig, options = {}) {
    const random = options.random || Math.random;
    const marks = [];
    const uniforms = {
        uDmgMark: { value: [] }, uDmgDir: { value: [] }, uDmgState: { value: [] },
        uDmgMaxDent: { value: DENT_MAX }, uDmgUnit: { value: 1 }
    };
    for (let i = 0; i < DAMAGE_MARKS; i++) {
        uniforms.uDmgMark.value.push(new THREE.Vector4());
        uniforms.uDmgDir.value.push(new THREE.Vector4());
        uniforms.uDmgState.value.push(new THREE.Vector4(-1, 0, 0, 0));
        marks.push({ bone: -1, strength: 0, heat: 0, age: 0, world: 0.1 });
    }
    let next = 0;
    let rate = 0;
    let live = false;
    let disposed = false;

    // bone id per vertex: the dominant skin index, which is what the marks name
    const patched = [];
    const depthMaterials = [];

    function patch(shader, fragment) {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + VERTEX_PARS);
        if (shader.vertexShader.includes('#include <beginnormal_vertex>')) {
            shader.vertexShader = shader.vertexShader
                .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\ntdDamage(position, objectNormal);')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDmgPos = position;\nvDmgBone = aDamageBone;\ntransformed += tdDmgOffset;');
        } else {
            shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\nvec3 tdUnused = vec3(0.0, 0.0, 1.0);\ntdDamage(position, tdUnused);\nvDmgPos = position;\nvDmgBone = aDamageBone;\ntransformed += tdDmgOffset;');
        }
        if (!fragment) return;
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uDmgUnit;\n' + FRAGMENT_PARS)
            .replace('#include <map_fragment>', `#include <map_fragment>
tdDamageSurface(uDmgUnit);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.010, 0.009), tdDmgScorch * 0.94);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.40, 0.38), tdDmgScrape);`)
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(mix(roughnessFactor, 0.82, tdDmgScorch), 0.34, tdDmgScrape);`)
            .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.85, tdDmgScrape);`)
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance *= 1.0 - tdDmgScorch * 0.85;
totalEmissiveRadiance += mix(vec3(0.9, 0.08, 0.0), vec3(1.0, 0.62, 0.16), clamp(tdDmgGlow, 0.0, 1.0)) * tdDmgGlow * 3.2;`)
            .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= 1.0 - tdDmgScorch * 0.95;
#endif`);
    }

    for (const mesh of rig.meshes) {
        const geometry = mesh.geometry;
        const dominant = mesh.userData.dominantBone;
        // bone ids are shared by all meshes of the robot
        const ids = new Float32Array(dominant.length);
        for (let i = 0; i < dominant.length; i++) ids[i] = boneId(mesh.skeleton.bones[dominant[i]]);
        geometry.setAttribute('aDamageBone', new THREE.BufferAttribute(ids, 1));
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
            if (patched.includes(material)) continue;
            patched.push(material);
            const previous = material.onBeforeCompile;
            const previousKey = material.customProgramCacheKey;
            material.onBeforeCompile = function (shader, renderer) {
                patch(shader, true);
                if (previous) previous.call(this, shader, renderer);
            };
            material.customProgramCacheKey = function () {
                return (previousKey ? previousKey.call(this) : '') + '|tdDamage';
            };
            material.needsUpdate = true;
        }
        // shadows of the dented shape
        const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
        depth.onBeforeCompile = (shader) => patch(shader, false);
        depth.customProgramCacheKey = () => 'tdDamageDepth';
        mesh.customDepthMaterial = depth;
        depthMaterials.push(depth);
    }

    function boneId(bone) {
        let node = bone;
        while (node) {
            const record = rig.skeleton.byName.get(node.name);
            if (record) return record.index;
            node = node.parent;
        }
        return 0;
    }

    const world = new THREE.Vector3();
    const inward = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const matrix = new THREE.Matrix4();

    function nearestRecord(point) {
        let best = null;
        let distance = Infinity;
        for (const record of rig.skeleton.records) {
            if (!record.points.length || record.name.startsWith('antenna')) continue;
            world.copy(point).applyMatrix4(matrix.copy(record.bone.matrixWorld).invert());
            const d = record.box.distanceToPoint(world);
            if (d < distance) { distance = d; best = record; }
        }
        return best;
    }

    // hit: { position, normal, bone, bindPoint, mesh } as rig.hitTest returns it; position and normal are
    // enough (world space, normal pointing out of the surface)
    function add(hit, isSuper) {
        if (disposed || !hit) return false;
        rig.model.updateWorldMatrix(true, true);
        let record = null;
        if (hit.bone) record = rig.skeleton.byName.get(typeof hit.bone === 'string' ? hit.bone : hit.bone.name);
        if (!record && hit.position) record = nearestRecord(hit.position);
        if (!record) return false;
        const mesh = hit.mesh || rig.mesh;
        const skinIndex = mesh.skeleton.bones.indexOf(record.bone);
        if (skinIndex < 0) return false;
        // bind space -> world for this bone
        matrix.multiplyMatrices(record.bone.matrixWorld, mesh.skeleton.boneInverses[skinIndex]).multiply(mesh.bindMatrix);
        matrix.decompose(position, quaternion, scale);
        const unit = Math.abs(scale.x) || 1;
        matrix.invert();
        const centre = hit.bindPoint ? world.copy(hit.bindPoint) : world.copy(hit.position).applyMatrix4(matrix);
        if (!Number.isFinite(centre.x + centre.y + centre.z)) return false;
        if (hit.normal && hit.normal.lengthSq() > 1e-6) inward.copy(hit.normal).normalize().negate();
        else inward.set(0, 0, -1);
        inward.applyQuaternion(quaternion.invert()).normalize();
        const size = isSuper ? 1.75 : 1;
        const radius = DENT_RADIUS * size * (0.85 + random() * 0.3) / unit;
        const depth = DENT_DEPTH * (isSuper ? 2.1 : 1) * (0.8 + random() * 0.4) / unit;

        // another hit on the same spot deepens the mark instead of taking a new place
        let slot = -1;
        for (let i = 0; i < DAMAGE_MARKS; i++) {
            if (marks[i].bone !== record.index || marks[i].strength <= 0) continue;
            const m = uniforms.uDmgMark.value[i];
            const dx = m.x - centre.x;
            const dy = m.y - centre.y;
            const dz = m.z - centre.z;
            if (dx * dx + dy * dy + dz * dz < radius * radius * 0.16) { slot = i; break; }
        }
        if (slot >= 0) {
            const dir = uniforms.uDmgDir.value[slot];
            dir.w = Math.min(DENT_MAX / unit, dir.w + depth * 0.45);
            uniforms.uDmgMark.value[slot].w = Math.min(uniforms.uDmgMark.value[slot].w * 1.08, radius * 1.5);
        } else {
            for (let i = 0; i < DAMAGE_MARKS; i++) if (marks[i].strength <= 0) { slot = i; break; }
            if (slot < 0) {
                slot = next;
                next = (next + 1) % DAMAGE_MARKS;
            }
            uniforms.uDmgMark.value[slot].set(centre.x, centre.y, centre.z, radius);
            uniforms.uDmgDir.value[slot].set(inward.x, inward.y, inward.z, Math.min(depth, DENT_MAX / unit));
        }
        const mark = marks[slot];
        mark.bone = record.index;
        mark.strength = 1;
        mark.heat = isSuper ? 1.35 : 1;
        uniforms.uDmgState.value[slot].set(record.index, mark.heat, 1, 0);
        uniforms.uDmgMaxDent.value = DENT_MAX / unit;
        // noise scale in bind units
        uniforms.uDmgUnit.value = 1.45 / unit;
        live = true;
        return true;
    }

    // strength healed per second; 0 stops
    function repair(perSecond) {
        rate = Math.max(0, +perSecond || 0);
    }

    function update(dt) {
        if (disposed || !live) return;
        const step = Math.min(Math.max(+dt || 0, 0), 0.25);
        let any = false;
        for (let i = 0; i < DAMAGE_MARKS; i++) {
            const mark = marks[i];
            if (mark.strength <= 0) continue;
            mark.heat *= Math.exp(-step / 1.5);
            if (mark.heat < 0.004) mark.heat = 0;
            if (rate > 0) mark.strength = Math.max(0, mark.strength - rate * step);
            const state = uniforms.uDmgState.value[i];
            state.y = mark.heat;
            state.z = mark.strength;
            if (mark.strength > 0) any = true;
        }
        live = any;
    }

    return {
        add, repair, update,
        get count() {
            let n = 0;
            for (let i = 0; i < DAMAGE_MARKS; i++) if (marks[i].strength > 0) n++;
            return n;
        },
        // 0..1, how worn the armour is
        get wear() {
            let sum = 0;
            for (let i = 0; i < DAMAGE_MARKS; i++) sum += marks[i].strength;
            return sum / DAMAGE_MARKS;
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            for (const material of depthMaterials) material.dispose();
            for (const mesh of rig.meshes) mesh.customDepthMaterial = undefined;
            for (let i = 0; i < DAMAGE_MARKS; i++) uniforms.uDmgState.value[i].set(-1, 0, 0, 0);
        }
    };
}
