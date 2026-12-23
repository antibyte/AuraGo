// ThreeDee robots: frozen afterimages for the blink. Each ghost shares the robot's geometry and owns a
// skeleton whose matrices are copied once and never updated again.

import * as THREE from 'three';

const VERTEX = `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vNormalView;
varying vec3 vView;
void main() {
    #include <skinbase_vertex>
    #include <beginnormal_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    vNormalView = transformedNormal;
    vView = -mvPosition.xyz;
}
`;

const FRAGMENT = `
uniform vec3 uColor;
uniform float uOpacity;
varying vec3 vNormalView;
varying vec3 vView;
void main() {
    float facing = abs(dot(normalize(vNormalView), normalize(vView)));
    float rim = 0.16 + 1.35 * pow(1.0 - facing, 2.2);
    gl_FragColor = vec4(uColor * rim * 1.6, uOpacity);
    #include <colorspace_fragment>
}
`;

export function createGhostPool(rig, max = 6) {
    const ghosts = [];
    let disposed = false;
    let sequence = 0;

    function create() {
        const material = new THREE.ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            uniforms: { uColor: { value: new THREE.Color() }, uOpacity: { value: 0 } },
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
        });
        // the caller fades material.opacity and material.color like on a plain material
        material.color = material.uniforms.uColor.value;
        const root = new THREE.Group();
        root.name = 'threedee-ghost-' + rig.id;
        const parts = [];
        for (const source of rig.meshes) {
            const live = source.skeleton;
            const skeleton = new THREE.Skeleton(live.bones.slice(), live.boneInverses);
            skeleton.update = function () {};
            skeleton.computeBoneTexture();
            const mesh = new THREE.SkinnedMesh(source.geometry, material);
            mesh.bind(skeleton, source.bindMatrix);
            mesh.frustumCulled = false;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            mesh.renderOrder = 4;
            mesh.onBeforeRender = () => { material.uniforms.uOpacity.value = material.opacity; };
            root.add(mesh);
            parts.push({ source, mesh, skeleton });
        }
        return { root, materials: [material], parts, bornAt: 0, life: 1, order: 0 };
    }

    for (let i = 0; i < max; i++) ghosts.push(create());

    // Freezes the robot as it stands. The caller adds `root` to the scene, fades materials[0].opacity and
    // removes (or hides) the root when done; it must not dispose the materials.
    function spawn(color, life = 0.9, now = 0) {
        if (disposed) return null;
        let ghost = null;
        for (let i = 0; i < ghosts.length; i++) {
            const g = ghosts[i];
            if (!g.order || !g.root.parent || !g.root.visible) { ghost = g; break; }
        }
        if (!ghost) {
            ghost = ghosts[0];
            for (let i = 1; i < ghosts.length; i++) if (ghosts[i].order < ghost.order) ghost = ghosts[i];
        }
        rig.model.updateWorldMatrix(true, true);
        for (let p = 0; p < ghost.parts.length; p++) {
            const part = ghost.parts[p];
            const live = part.source.skeleton;
            live.update();
            const from = live.boneMatrices;
            const to = part.skeleton.boneMatrices;
            for (let i = 0; i < live.bones.length * 16; i++) to[i] = from[i];
            part.skeleton.boneTexture.needsUpdate = true;
        }
        const material = ghost.materials[0];
        if (color !== undefined && color !== null) material.color.set(color);
        material.opacity = 0.34;
        material.uniforms.uOpacity.value = 0.34;
        ghost.bornAt = now;
        ghost.life = life;
        ghost.order = ++sequence;
        ghost.root.visible = true;
        return ghost;
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        for (const ghost of ghosts) {
            if (ghost.root.parent) ghost.root.parent.remove(ghost.root);
            for (const part of ghost.parts) part.skeleton.dispose();
            ghost.materials[0].dispose();
        }
        ghosts.length = 0;
    }

    return { spawn, dispose, ghosts };
}
