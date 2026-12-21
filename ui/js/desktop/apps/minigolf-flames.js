import * as THREE from 'three';
import { placementMatrix } from './minigolf-looks.js';
import { createNoiseTexture } from './minigolf-noise.js';

// Soft animated fire for the torches and braziers of a hole: one instanced draw with a
// camera-facing flame and a warm pool of light on the ground per prop. The solid flame
// cone of the kit prop is hidden while these burn; the low tier keeps the cones.
const FIRE_PROPS = ['torch', 'brazier'];
// Prop models without a flame mesh of their own: [flame foot, height, width] in prop units.
const BOWL_FLAME = [0.8, 0.85, 0.66];

const VERTEX = `attribute vec3 aFoot; attribute vec4 aShape;
uniform float golfTime; uniform float golfMotion;
varying vec2 vLocal; varying float vPhase; varying float vPool; varying float vFlicker;
#include <fog_pars_vertex>
void main() {
    float t = golfTime * golfMotion, phase = aShape.z;
    vPhase = phase; vPool = aShape.w;
    vFlicker = 1.0 + golfMotion * (.1 * sin(t * 11.3 + phase * 7.0) + .07 * sin(t * 23.1 + phase * 3.0));
    vec3 world;
    if (aShape.w > .5) {
        // The pool of light, flat on the ground around the foot of the prop.
        vLocal = position.xy * 2.0;
        world = aFoot + vec3(vLocal.x, 0.0, -vLocal.y) * aShape.x * vFlicker;
    } else {
        // Upright and turned towards the camera about its own axis.
        vLocal = vec2(position.x * 2.0, position.y + .5);
        vec3 toEye = cameraPosition - aFoot;
        vec3 right = normalize(vec3(toEye.z, 0.0, -toEye.x) + vec3(1e-5, 0.0, 0.0));
        world = aFoot + right * vLocal.x * aShape.x + vec3(0.0, (vLocal.y * 1.3 - .12) * aShape.y * (.96 + .04 * vFlicker), 0.0);
        // A little ahead of the prop, so the bowl rim never slices the flame.
        world += normalize(toEye) * aShape.x * .45;
    }
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}`;
const FRAGMENT = `uniform float golfTime; uniform float golfMotion; uniform sampler2D uNoise;
varying vec2 vLocal; varying float vPhase; varying float vPool; varying float vFlicker;
#include <fog_pars_fragment>
void main() {
    float t = golfTime * golfMotion;
    vec4 color;
    if (vPool > .5) {
        float r = length(vLocal);
        float light = max(0.0, 1.0 - r);
        color = vec4(vec3(1.0, .42, .1) * light * light * .5 * vFlicker, 0.0);
    } else {
        float y = vLocal.y * 1.3 - .12;
        float rise = texture2D(uNoise, vec2(vLocal.x * .22 + vPhase, y * .34 - t * .62)).b;
        float lick = texture2D(uNoise, vec2(vLocal.x * .5 - vPhase, y * .7 - t * 1.15)).b;
        float x = vLocal.x + (rise - .5) * (.25 + 1.5 * max(0.0, y));
        // A drop shape: round at the foot, drawn to tongues that tear off at the tip.
        float width = .62 * sqrt(clamp(y * 3.2 + .22, 0.0, 1.0)) * pow(clamp(1.0 - y, 0.0, 1.0), .85);
        float body = 1.0 - smoothstep(width * .45, width * 1.12 + .02, abs(x));
        body *= smoothstep(-.1, .06, y) * (1.0 - smoothstep(.55, .98, y + (.5 - lick) * 1.1));
        float heat = clamp(body * (1.25 - y * 1.25) - abs(x) * .45 + (lick - .5) * .35, 0.0, 1.0);
        vec3 fire = mix(vec3(.85, .08, .01), vec3(1.35, .36, .02), smoothstep(.04, .42, heat));
        fire = mix(fire, vec3(1.9, 1.08, .27), smoothstep(.4, .85, heat));
        float cover = clamp(body * 1.15, 0.0, 1.0);
        float halo = max(0.0, 1.0 - length(vec2(vLocal.x, (y - .28) * 1.5)));
        color = vec4(fire * cover * vFlicker + vec3(1.0, .34, .05) * halo * halo * .28 * vFlicker, cover * .88);
    }
#ifdef USE_FOG
    float haze = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    color *= 1.0 - haze;
#endif
    gl_FragColor = color;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

// Where the flame of a kit prop burns, read from its flickering mesh.
function flameOf(node) {
    const box = new THREE.Box3(), part = new THREE.Box3();
    node.updateWorldMatrix(true, true);
    node.traverse(mesh => {
        if (!mesh.isMesh || !(mesh.material?.userData?.aurago_flicker > 0)) return;
        mesh.geometry.computeBoundingBox();
        box.union(part.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld));
    });
    if (box.isEmpty()) return { foot: new THREE.Vector3(0, BOWL_FLAME[0], 0), height: BOWL_FLAME[1], width: BOWL_FLAME[2] };
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    return { foot: new THREE.Vector3(centre.x, box.min.y, centre.z), height: size.y * 1.02, width: Math.max(Math.max(size.x, size.z) * 1.12, size.y * .46) };
}

export function createFlames(scene, state) {
    let mesh = null, noise = null, on = false, placed = [], seen = null, parts = [];
    function clear() {
        if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); noise.dispose(); }
        mesh = null; noise = null; placed = []; seen = null; parts = [];
    }
    return {
        // Places the flames of a loaded hole; `kit` is the prop kit of its world (or null).
        build(course, kit) {
            clear();
            const feet = [], shapes = [], counts = {}, shapeOf = new Map(), matrix = new THREE.Matrix4(), point = new THREE.Vector3();
            for (const entry of kit ? course?.props || [] : []) {
                const name = entry[0];
                if (!FIRE_PROPS.includes(name)) continue;
                const index = counts[name] = (counts[name] ?? -1) + 1;
                if (!shapeOf.has(name)) {
                    const node = kit.getObjectByName(`prop-${course.world}-${name}`);
                    shapeOf.set(name, node ? flameOf(node) : null);
                }
                const flame = shapeOf.get(name);
                if (!flame) continue;
                const scale = entry[5] || 1;
                point.copy(flame.foot).applyMatrix4(matrix.fromArray(placementMatrix(entry)));
                const phase = (entry[1] * .37 + entry[3] * .71) % 1;
                placed.push({ name, index, slot: placed.length * 2 });
                feet.push(point.x, point.y, point.z, entry[1], entry[2] + .045, entry[3]);
                shapes.push(flame.width * scale, flame.height * scale, phase, 0, 1.35 * scale, 0, phase, 1);
            }
            if (!placed.length) return;
            const quad = new THREE.PlaneGeometry(1, 1), geometry = new THREE.InstancedBufferGeometry();
            geometry.index = quad.index;
            geometry.setAttribute('position', quad.getAttribute('position'));
            geometry.setAttribute('aFoot', new THREE.InstancedBufferAttribute(new Float32Array(feet), 3));
            geometry.setAttribute('aShape', new THREE.InstancedBufferAttribute(new Float32Array(shapes), 4).setUsage(THREE.DynamicDrawUsage));
            geometry.instanceCount = placed.length * 2;
            noise = createNoiseTexture();
            const material = new THREE.ShaderMaterial({
                uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), golfTime: state.golfTime, golfMotion: state.golfMotion, uNoise: { value: noise } },
                vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, transparent: true, depthWrite: false,
                // Premultiplied: the flame covers what is behind it, halo and ground light only add.
                blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
            });
            // The sizes to return to when a hidden prop shows again.
            geometry.userData.sizes = geometry.getAttribute('aShape').array.slice();
            mesh = new THREE.Mesh(geometry, material);
            mesh.name = 'aurago-flames';
            mesh.frustumCulled = false;
            mesh.renderOrder = 3;
            mesh.visible = on;
            scene.add(mesh);
        },
        setTier(level) { on = level !== 'low'; if (mesh) mesh.visible = on; seen = null; },
        // Once per frame: hides the kit's solid flame, and a flame whose prop the camera has faded out.
        update(props) {
            if (!mesh || !props) return;
            if (props !== seen) {
                seen = props;
                parts = [];
                const holders = new Map();
                for (const child of props.group.children) {
                    const name = child.name.slice('props-'.length);
                    if (!FIRE_PROPS.includes(name)) continue;
                    if (child.material?.userData?.aurago_flicker > 0) child.visible = !on;
                    else if (!holders.has(name)) holders.set(name, child);
                }
                parts = placed.map(flame => holders.get(flame.name) || null);
            }
            const attribute = mesh.geometry.getAttribute('aShape'), sizes = mesh.geometry.userData.sizes;
            let changed = false;
            for (let i = 0; i < placed.length; i++) {
                const holder = parts[i];
                const shown = !holder || holder.instanceMatrix.array[placed[i].index * 16 + 5] !== 0;
                const at = placed[i].slot * 4, width = shown ? sizes[at] : 0;
                if (attribute.array[at] === width) continue;
                attribute.array[at] = width;
                attribute.array[at + 4] = shown ? sizes[at + 4] : 0;
                changed = true;
            }
            if (changed) attribute.needsUpdate = true;
        },
        dispose: clear
    };
}
