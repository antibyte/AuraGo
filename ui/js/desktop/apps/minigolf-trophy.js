/* AuraGolf - the live 3D trophy of the end-of-round view.
 *
 * models-v1/trophy.glb (assets/minigolf/models/trophy.py) ships geometry only: gold, walnut and
 * flag emblem parts plus the sphere of the ball in the node extras. The materials, the studio that the
 * gold mirrors and the dimpled ball are made here. The view has its own small renderer, created
 * when the panel opens and thrown away with its context when the panel changes; the SVG cup in the
 * same container stays until the first frame and remains when anything fails.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const TROPHY_MODEL = '/3d/minigolf/models-v1/trophy.glb';

const DIMPLES = 312, DIMPLE_ANGLE = .132, DIMPLE_DEPTH = .024;
const DROP_SECONDS = .95, SWEEP_EVERY = 4.2, SWEEP_SECONDS = 1.1, TURN_SPEED = .5;
// Three-quarter view: the pennant and one handle in sight.
const REST_YAW = -.52;

/* A golf ball of `radius`: an icosphere pressed in at points of a Fibonacci spiral. The normals are
 * the analytic ones of that surface, so the dimples stay smooth and sharp-rimmed, and their floors
 * are a touch darker so they read on white under soft light. */
export function dimpledBall(radius, detail = 24) {
    const geometry = new THREE.IcosahedronGeometry(1, detail);
    const centres = [], golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < DIMPLES; i++) {
        const y = 1 - 2 * (i + .5) / DIMPLES, ring = Math.sqrt(1 - y * y);
        centres.push(Math.cos(golden * i) * ring, y, Math.sin(golden * i) * ring);
    }
    const position = geometry.attributes.position, normal = geometry.attributes.normal;
    const colors = new Float32Array(position.count * 3), rim = Math.cos(DIMPLE_ANGLE);
    const n = new THREE.Vector3(), tangent = new THREE.Vector3();
    for (let vertex = 0; vertex < position.count; vertex++) {
        n.fromBufferAttribute(position, vertex).normalize();
        let best = rim, at = -1;
        for (let i = 0; i < centres.length; i += 3) {
            const dot = n.x * centres[i] + n.y * centres[i + 1] + n.z * centres[i + 2];
            if (dot > best) { best = dot; at = i; }
        }
        let depth = 0, slope = 0;
        if (at >= 0) {
            const part = Math.acos(Math.min(1, best)) / DIMPLE_ANGLE, bowl = 1 - part * part;
            depth = DIMPLE_DEPTH * bowl;
            slope = 2 * DIMPLE_DEPTH * part / DIMPLE_ANGLE;
            // Unit tangent pointing away from the dimple centre.
            tangent.set(centres[at], centres[at + 1], centres[at + 2]).multiplyScalar(-1).addScaledVector(n, best);
            if (tangent.lengthSq() > 1e-12) tangent.normalize(); else slope = 0;
        }
        const r = radius * (1 - depth), shade = 1 - depth / DIMPLE_DEPTH * .13;
        position.setXYZ(vertex, n.x * r, n.y * r, n.z * r);
        // The surface rises outwards from the dimple's floor, so the normal leans back to its centre.
        if (slope) n.addScaledVector(tangent, -slope / (1 - depth)).normalize();
        normal.setXYZ(vertex, n.x, n.y, n.z);
        colors.set([shade, shade, shade], vertex * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeBoundingSphere();
    return geometry;
}

// A small photo studio for the reflections: a graded room with soft boxes and warm and cool strips.
function studio(renderer) {
    const room = new THREE.Scene(), disposables = [];
    const track = item => (disposables.push(item), item);
    const sphere = track(new THREE.SphereGeometry(10, 32, 24));
    const colors = new Float32Array(sphere.attributes.position.count * 3), color = new THREE.Color();
    const floor = new THREE.Color(0x3a2410), horizon = new THREE.Color(0x8a6a52), sky = new THREE.Color(0x1d2846);
    for (let i = 0; i < sphere.attributes.position.count; i++) {
        const y = sphere.attributes.position.getY(i) / 10;
        if (y < 0) color.copy(horizon).lerp(floor, Math.min(1, -y * 2.2));
        else color.copy(horizon).lerp(sky, Math.min(1, y * 2.4));
        colors.set([color.r, color.g, color.b], i * 3);
    }
    sphere.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    room.add(new THREE.Mesh(sphere, track(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }))));
    const plane = track(new THREE.PlaneGeometry(1, 1));
    const panel = (hex, power, width, height, azimuth, elevation) => {
        const mesh = new THREE.Mesh(plane, track(new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power), side: THREE.DoubleSide })));
        const a = azimuth * Math.PI / 180, e = elevation * Math.PI / 180;
        mesh.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(8);
        mesh.scale.set(width, height, 1);
        mesh.lookAt(0, 0, 0);
        room.add(mesh);
    };
    // Azimuth 0 is the camera's side.
    panel(0xfff1d6, 5.5, 2.2, 8, -48, 14);      // warm key strip
    panel(0xbcd6ff, 4.2, 1.2, 8, 72, 8);        // cool edge strip
    panel(0xffffff, 3.2, 7, 4, 10, 68);         // ceiling soft box
    panel(0xffd9a0, 2.2, 7, 1.1, 22, -12);      // low warm bounce
    panel(0xffb46a, 3, .8, 6, -128, 10);
    panel(0x8fb8ff, 3, .8, 6, 142, 22);
    panel(0xfff6e8, 1.6, 3.2, 2.6, 30, 24);     // front fill, so the face of the cup is never black
    panel(0xffd58a, 1.1, 10, 2.4, 0, -30);       // lifts the belly of the bowl out of the floor's brown
    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = pmrem.fromScene(room, .03);
    pmrem.dispose();
    for (const item of disposables) item.dispose();
    return target;
}

// Polished gold with one bright band that crosses it now and then.
function goldMaterial(sweep) {
    const material = new THREE.MeshPhysicalMaterial({ color: 0xffcc5c, metalness: 1, roughness: .17, clearcoat: .5, clearcoatRoughness: .06, envMapIntensity: 1.25 });
    material.onBeforeCompile = shader => {
        shader.uniforms.golfSweep = sweep;
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float golfSweep;')
            .replace('#include <opaque_fragment>', `float golfBand = (vViewPosition.x * -0.86 - vViewPosition.y * 0.5) - golfSweep;
// Multiplied, so the band brightens the gold it crosses and never washes it to a pale patch.
outgoingLight *= 1.0 + vec3(0.75, 0.62, 0.3) * exp(-golfBand * golfBand * 260.0);
#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => 'golf-trophy-gold';
    return material;
}

// Satin walnut: grain from the object position, so the turned plinth needs no UVs and has no seam.
function woodMaterial() {
    const material = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .46, clearcoat: .55, clearcoatRoughness: .28, envMapIntensity: .75 });
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 golfGrain;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\ngolfGrain = position;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
varying vec3 golfGrain;
float golfHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float golfNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(golfHash(i), golfHash(i + vec3(1, 0, 0)), f.x), mix(golfHash(i + vec3(0, 1, 0)), golfHash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(golfHash(i + vec3(0, 0, 1)), golfHash(i + vec3(1, 0, 1)), f.x), mix(golfHash(i + vec3(0, 1, 1)), golfHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
            .replace('#include <color_fragment>', `#include <color_fragment>
float golfWarp = golfNoise(golfGrain * vec3(5.0, 9.0, 5.0));
float golfRings = golfNoise(vec3(golfGrain.x * 3.0, golfGrain.y * 55.0 + golfWarp * 7.0, golfGrain.z * 3.0));
float golfFibre = golfNoise(golfGrain * vec3(26.0, 150.0, 26.0));
diffuseColor.rgb = mix(vec3(0.036, 0.012, 0.005), vec3(0.19, 0.068, 0.024), smoothstep(0.25, 0.8, golfRings)) * (0.82 + 0.36 * golfFibre);`);
    };
    material.customProgramCacheKey = () => 'golf-trophy-wood';
    return material;
}

// Soft contact shadow so the plinth stands on something.
function shadowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d'), gradient = context.createRadialGradient(64, 64, 8, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(0,0,0,.62)'); gradient.addColorStop(.55, 'rgba(0,0,0,.3)'); gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
}

// Height above rest while the cup drops in: a fall, one bounce and a small second one. `t` in 0..1.
export function dropHeight(t) {
    if (t >= 1) return 0;
    if (t < .5) return .5 * (1 - (t / .5) ** 2);
    if (t < .8) { const u = (t - .5) / .3; return .085 * 4 * u * (1 - u); }
    const u = (t - .8) / .2; return .022 * 4 * u * (1 - u);
}

/* One trophy slot of a view. mount() puts a live cup into `host`, release() removes it again with
 * every GPU object and the context. Calling mount() again releases the previous one first. */
export function createTrophy({ assetURL = path => path, loadBytes } = {}) {
    let current = null, bytes = null, last = null;
    const read = () => {
        bytes ||= (loadBytes || (async url => { const response = await fetch(url); if (!response.ok) throw Error('minigolf_asset'); return response.arrayBuffer(); }))(assetURL(TROPHY_MODEL))
            .catch(error => { bytes = null; throw error; });
        return bytes;
    };
    function release() { current?.(); current = null; last = null; }
    function mount(host, { reduced = false, animate = true, tier } = {}) {
        release();
        if (!host || tier === 'low' || typeof globalThis.WebGL2RenderingContext !== 'function') return;
        last = { host, options: { reduced, animate, tier } };
        let disposed = false, renderer = null, frame = 0;
        const cleanups = [];
        const dispose = () => {
            if (disposed) return;
            disposed = true;
            cancelAnimationFrame(frame);
            for (const cleanup of cleanups.splice(0).reverse()) cleanup();
            delete host.dataset.live;
            delete host.dataset.stage;
        };
        current = dispose;
        // Reserves the taller stage before the model arrives, so the panel does not jump.
        host.dataset.stage = '3d';
        read().then(data => new GLTFLoader().parseAsync(data.slice(0), '')).then(gltf => {
            const model = gltf.scene.getObjectByName('trophy');
            const meshes = [];
            gltf.scene.traverse(object => { if (object.isMesh) meshes.push(object); });
            const dropModel = () => { for (const mesh of meshes) { mesh.geometry.dispose(); mesh.material.dispose(); } };
            if (disposed || !host.isConnected || !model) { dropModel(); if (!disposed) dispose(); return; }
            build(model, meshes, dropModel);
        }).catch(() => dispose());

        function build(model, meshes, dropModel) {
            const canvas = document.createElement('canvas');
            canvas.setAttribute('aria-hidden', 'true');
            renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
            cleanups.push(() => { renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); });
            // A context the browser takes away leaves the SVG cup.
            const lost = event => { event.preventDefault(); dispose(); };
            canvas.addEventListener('webglcontextlost', lost);
            cleanups.push(() => canvas.removeEventListener('webglcontextlost', lost));
            cleanups.push(dropModel);
            renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
            renderer.toneMapping = THREE.NeutralToneMapping;

            const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, .1, 30);
            const environment = studio(renderer);
            cleanups.push(() => environment.dispose());
            scene.environment = environment.texture;
            const key = new THREE.DirectionalLight(0xfff0d8, 1.1), rimLight = new THREE.DirectionalLight(0x9cc0ff, .9);
            key.position.set(-2, 3, 2.5); rimLight.position.set(2.5, 1.5, -2);
            scene.add(key, rimLight);

            const sweep = { value: -3 };
            const materials = {
                'trophy-gold': goldMaterial(sweep),
                'trophy-wood': woodMaterial(),
                // Satin against the mirror finish of the bowl, so the emblem reads as worked metal.
                'trophy-flag': new THREE.MeshPhysicalMaterial({ color: 0xfff4d2, metalness: 1, roughness: .5, envMapIntensity: 2.1 }),
                'trophy-line': new THREE.MeshPhysicalMaterial({ color: 0x4a2c08, metalness: .9, roughness: .5, envMapIntensity: .6 })
            };
            const ballMaterial = new THREE.MeshPhysicalMaterial({ color: 0xf1f2ee, vertexColors: true, roughness: .58, clearcoat: .15, clearcoatRoughness: .4, envMapIntensity: .7 });
            for (const mesh of meshes) {
                const replacement = materials[mesh.material.name];
                if (replacement) { mesh.material.dispose(); mesh.material = replacement; }
            }
            const [bx, by, bz, br] = model.userData.ball || [0, .8, 0, .2];
            const ball = new THREE.Mesh(dimpledBall(br * 1.008), ballMaterial);
            ball.position.set(bx, by, bz);
            const cup = new THREE.Group();
            cup.add(model, ball);
            const stage = new THREE.Group();
            stage.add(cup);
            const texture = shadowTexture();
            const shadow = new THREE.Mesh(new THREE.PlaneGeometry(.95, .95), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
            shadow.rotation.x = -Math.PI / 2; shadow.position.y = .002;
            stage.add(shadow);
            scene.add(stage);
            cleanups.push(() => {
                for (const material of Object.values(materials)) material.dispose();
                ball.geometry.dispose(); ballMaterial.dispose();
                shadow.geometry.dispose(); shadow.material.dispose(); texture.dispose();
            });
            // Slightly from above, the cup filling the stage.
            camera.position.set(0, 1.16, 3.34);
            camera.lookAt(0, .5, 0);

            host.append(canvas);
            const resize = () => {
                const width = host.clientWidth, height = host.clientHeight;
                if (!width || !height) return false;
                renderer.setSize(width, height, false);
                camera.aspect = width / height;
                camera.updateProjectionMatrix();
                return true;
            };
            let time = 0, last = 0, pointerX = 0, pointerY = 0, tiltX = 0, tiltY = 0, onScreen = true;
            const dropIn = animate && !reduced;
            const draw = () => {
                const t = dropIn ? time / DROP_SECONDS : 1;
                cup.position.y = dropHeight(t) * .6;
                // It fades in while still high, so the edge of the stage never cuts it.
                canvas.style.opacity = dropIn ? Math.min(1, time / .22) : 1;
                // Squash on each landing.
                const squash = dropIn ? Math.max(0, 1 - Math.abs(time - DROP_SECONDS * .52) / .08) * .05 : 0;
                cup.scale.set(1 + squash * .6, 1 - squash, 1 + squash * .6);
                shadow.material.opacity = 1 - Math.min(.7, cup.position.y * 1.6);
                if (!reduced) {
                    tiltX += (pointerX - tiltX) * .08; tiltY += (pointerY - tiltY) * .08;
                    const spin = dropIn ? (1 - Math.min(1, t)) ** 2 * -2.4 : 0;
                    cup.rotation.y = REST_YAW + spin + Math.max(0, time - DROP_SECONDS) * TURN_SPEED + tiltX * .22;
                    stage.rotation.set(tiltY * .09, 0, -tiltX * .03);
                    const phase = (time + SWEEP_EVERY - DROP_SECONDS - .25) % SWEEP_EVERY;
                    sweep.value = phase < SWEEP_SECONDS ? -.75 + 1.5 * phase / SWEEP_SECONDS : -3;
                } else cup.rotation.y = REST_YAW;
                renderer.render(scene, camera);
            };
            const running = () => !disposed && !reduced && onScreen && !document.hidden && !win?.classList.contains('vd-space-hidden');
            const tick = now => {
                frame = 0;
                if (!running()) return;
                // The panel was replaced without a release(): nothing is left to draw into.
                if (!canvas.isConnected) { dispose(); return; }
                time += last ? Math.min(.05, (now - last) / 1000) : 0;
                last = now;
                draw();
                frame = requestAnimationFrame(tick);
            };
            const win = host.closest('.vd-window');
            const sync = () => {
                if (running()) { if (!frame) { last = 0; frame = requestAnimationFrame(tick); } }
                else { cancelAnimationFrame(frame); frame = 0; }
            };
            resize();
            draw();
            host.dataset.live = 'true';

            const resizer = new ResizeObserver(() => { if (!disposed && resize()) draw(); });
            resizer.observe(host);
            cleanups.push(() => resizer.disconnect());
            if (reduced) return;
            const move = event => {
                const box = host.getBoundingClientRect();
                pointerX = Math.max(-1, Math.min(1, (event.clientX - box.left - box.width / 2) / 320));
                pointerY = Math.max(-1, Math.min(1, (event.clientY - box.top - box.height / 2) / 320));
            };
            const intersection = new IntersectionObserver(entries => { onScreen = entries.at(-1).isIntersecting; sync(); });
            intersection.observe(host);
            const hidden = new MutationObserver(sync);
            if (win) hidden.observe(win, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
            window.addEventListener('pointermove', move, { passive: true });
            document.addEventListener('visibilitychange', sync);
            cleanups.push(() => {
                intersection.disconnect(); hidden.disconnect();
                window.removeEventListener('pointermove', move);
                document.removeEventListener('visibilitychange', sync);
            });
            sync();
        }
    }
    // Reduced motion switched while a cup is on show: build it again, without the drop.
    function setReduced(on) {
        if (!current || !last || !!last.options.reduced === !!on) return;
        mount(last.host, { ...last.options, reduced: !!on, animate: false });
    }
    return { mount, release, setReduced };
}
