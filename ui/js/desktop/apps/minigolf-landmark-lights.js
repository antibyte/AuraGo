import * as THREE from 'three';
import { placementMatrix } from './minigolf-looks.js';

// One batch of depth-tested light halos. Keep all movement on the same clock
// and reduced-motion switch as the kit, without adding shadow-casting lights.
const VERTEX = `
uniform float golfTime, golfMotion;
attribute vec2 corner;
attribute vec3 tint;
attribute vec4 lamp;
varying vec2 vCorner;
varying vec3 vTint;
void main() {
    float size = lamp.x, intensity = lamp.y, phase = lamp.z, rise = lamp.w;
    float t = golfTime * golfMotion;
    vec3 center = position;
    if (rise > 0.0) {
        float age = fract(phase + t * (size < .15 ? .54 : .24));
        center.y += age * rise;
        center.x += age * (.53 + .22 * sin(phase * 41.0 + age * 5.0));
        size *= .77 + age;
        intensity *= golfMotion * sin(3.14159 * age);
    } else {
        intensity *= 1.0 + golfMotion * .34 * cos(t * 3.2 + phase);
    }
    vec4 p = modelViewMatrix * vec4(center, 1.0);
    p.xy += corner * size;
    gl_Position = projectionMatrix * p;
    vCorner = corner;
    vTint = tint * intensity;
}`;
const FRAGMENT = `
varying vec2 vCorner;
varying vec3 vTint;
void main() {
    float f = max(0.0, 1.0 - length(vCorner));
    gl_FragColor = vec4(vTint, f * f);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

// Anchor to the actual model, including the optional compact volcanic cone.
// Coordinates below use the generator's X/Y ground plane and Z up.
export function landmarkLights(course, kit, state) {
    const positions = [], corners = [], colors = [], params = [], indices = [];
    const matrix = new THREE.Matrix4(), point = new THREE.Vector3(), tint = new THREE.Color();
    const fire = 0xff761c, lamp = 0xffb44b, ice = 0x58ecff;
    for (const entry of course.props || []) {
        const [name, , , , , scale = 1] = entry;
        if (!['pagoda', 'torii', 'cone', 'chalet', 'beacon', 'rocket', 'hab'].includes(name)) continue;
        const node = kit.getObjectByName(`prop-${course.world}-${name}`);
        if (!node) continue;
        matrix.fromArray(placementMatrix(entry));
        function halo(x, y, z, color, size, brightness, phase = 0, rise = 0) {
            point.set(x, z, -y).applyMatrix4(matrix);
            tint.setHex(color);
            const base = positions.length / 3;
            for (let k = 0; k < 4; k++) {
                positions.push(point.x, point.y, point.z);
                colors.push(tint.r, tint.g, tint.b);
                corners.push(k === 0 || k === 3 ? -1 : 1, k < 2 ? -1 : 1);
                params.push(size * scale, brightness, phase, rise * scale);
            }
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
        if (name === 'cone') {
            const h = new THREE.Box3().setFromObject(node).max.y;
            halo(0, 0, h, fire, 1.85, .91);
            for (let i = 0; i < 17; i++) halo(.41 * Math.cos(i * 5), .41 * Math.sin(i * 5), h - .1, lamp, .096, 2.4, i / 17, 1.8 + (i % 5) * .28);
        } else if (name === 'pagoda') {
            for (let j = 0; j < 3; j++) {
                const r = .98 * (1 - .13 * j);
                for (const sign of [-1, 1]) {
                    halo(0, sign * r, 1.03 + j * 1.48, fire, 1.23, .36, j);
                    halo(sign * r, 0, 1.03 + j * 1.48, fire, 1.23, .36, j);
                }
            }
        } else if (name === 'torii') {
            for (const x of [-1, 1]) halo(x, -.4, 1.78, lamp, .69, .65);
        } else if (name === 'beacon') {
            halo(0, 0, 4.65, lamp, 2.2, 1.25);
        } else if (name === 'chalet') {
            for (const sign of [-1, 1]) {
                for (const x of [-.81, .81]) halo(x, 1.23 * sign, .96, lamp, .88, .43, x);
                halo(0, 1.23 * sign, 2.06, lamp, .74, .44);
            }
            for (let i = 0; i < 7; i++) halo(.76, .42, 3.22, 0xd6e8ff, .43, .32, i / 7, 2.45);
        } else if (name === 'rocket') {
            for (let i = 0; i < 12; i++) {
                const a = i * Math.PI / 6;
                halo(1.48 * Math.cos(a), 1.48 * Math.sin(a), .33, ice, .43, .65, a);
            }
        } else if (name === 'hab') {
            halo(0, -1.88, .78, ice, .92, .57);
        }
    }
    if (!indices.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('corner', new THREE.Float32BufferAttribute(corners, 2));
    geo.setAttribute('tint', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('lamp', new THREE.Float32BufferAttribute(params, 4));
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { golfTime: state.golfTime, golfMotion: state.golfMotion },
        vertexShader: VERTEX, fragmentShader: FRAGMENT,
        depthWrite: false, transparent: true, blending: THREE.AdditiveBlending
    }));
    mesh.name = 'landmark-lights';
    mesh.frustumCulled = false;
    return mesh;
}
