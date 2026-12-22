// Ocean aquarium: the scene behind the chat. Loaded as a bundle by ../ocean-aquarium.js.
import * as THREE from 'three';
import { createFauna } from 'ocean-aquarium-fauna';
import { createWaterUniforms } from './water-common.js';
import { createWaveMaps, createBackdrop } from './water.js';
import { createPlates } from './plates.js';
import { createParticles } from './bubbles.js';
import { createPost } from './post.js';

// pointer window effect: camera shift in metres for a full pointer deflection
const SHIFT_X = 0.0112;
const SHIFT_Y = 0.0060;

function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Camera and everything that depends on the window shape. */
function createView(manifest) {
    const camera = new THREE.PerspectiveCamera(manifest.camera.fovY, 1, 0.3, 200);
    camera.rotation.x = THREE.MathUtils.degToRad(manifest.camera.pitchDeg);
    camera.updateMatrixWorld();
    const tan = Math.tan(THREE.MathUtils.degToRad(manifest.camera.fovY) / 2);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const forward = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).negate();
    const uniforms = {
        uCamRight: { value: right },
        uCamUp: { value: up },
        uCamForward: { value: forward },
        uCamPos: { value: camera.position },
        uTan: { value: tan },
        uAspect: { value: 1 },
        uPixel: { value: 0.001 },      // metres per device pixel at 1 m distance
        uDepthA: { value: 0 },
        uDepthB: { value: 0 },
        uParallax: { value: new THREE.Vector2() }
    };
    const view = {
        aspect: 1,
        width: 1,
        height: 1,
        camera,
        reefScale: 1,
        anchors: {},
        uniforms,
        /** Image plane (u: -aspect..aspect, v: -1..1) and metres along the camera axis to world space. */
        imageToWorld(u, v, depth, target) {
            const out = target || new THREE.Vector3();
            return out.copy(forward).addScaledVector(right, u * tan).addScaledVector(up, v * tan).multiplyScalar(depth);
        },
        /** A point given in the image coordinates of a plate to the image coordinates of the window. */
        plateToImage(id, u, v) {
            const a = view.anchors[id];
            return a ? [u * a.scale + a.offsetU, v * a.scale + a.offsetV] : [u, v];
        }
    };
    view.set = function (width, height, dpr) {
        view.width = width;
        view.height = height;
        view.aspect = width / height;
        view.reefScale = width < 560 ? 0.62 : width < 900 ? 0.78 : 1;
        // upright windows: shrink further, so that most of each reef stays inside instead of being pushed out
        if (view.aspect < 1) view.reefScale = Math.min(view.reefScale, (view.aspect + 0.1) / (1.7 * 0.74));
        camera.aspect = view.aspect;
        camera.updateProjectionMatrix();
        uniforms.uAspect.value = view.aspect;
        uniforms.uPixel.value = 2 * tan / Math.max(1, Math.round(height * dpr));
        uniforms.uDepthA.value = camera.projectionMatrix.elements[10];
        uniforms.uDepthB.value = camera.projectionMatrix.elements[14];
    };
    return view;
}

/** GPU time per pass, only while somebody asks for it. */
function createTimer(gl) {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const pending = [];
    const results = {};
    let current = null;
    return {
        supported: !!ext,
        enabled: false,
        begin(name) {
            if (!ext || !this.enabled || current) return;
            current = { name, query: gl.createQuery() };
            gl.beginQuery(ext.TIME_ELAPSED_EXT, current.query);
        },
        end() {
            if (!current) return;
            gl.endQuery(ext.TIME_ELAPSED_EXT);
            pending.push(current);
            current = null;
        },
        poll() {
            while (pending.length && gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
                const item = pending.shift();
                if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
                    const ms = gl.getQueryParameter(item.query, gl.QUERY_RESULT) / 1e6;
                    results[item.name] = results[item.name] === undefined ? ms : results[item.name] * 0.92 + ms * 0.08;
                }
                gl.deleteQuery(item.query);
            }
        },
        passes() {
            const out = {};
            for (const key of Object.keys(results)) out[key] = +results[key].toFixed(3);
            return out;
        },
        total() {
            const values = Object.values(results);
            return values.length ? +values.reduce((a, b) => a + b, 0).toFixed(3) : undefined;
        },
        dispose() {
            for (const item of pending) gl.deleteQuery(item.query);
            pending.length = 0;
        }
    };
}

export async function createOceanAquarium(options) {
    const { canvas, base, versionedURL, reducedMotion, onEvent, signal } = options;
    let width = Math.max(1, options.width), height = Math.max(1, options.height);
    let dpr = options.dpr || 1;
    let tier = options.tier || 'high';
    const rng = mulberry(options.seed || 1);
    const freeze = typeof options.freezeTime === 'number' ? options.freezeTime : null;

    const response = await fetch(versionedURL(base + 'manifest.json'), { signal });
    if (!response.ok) throw new Error('aquarium kit manifest: HTTP ' + response.status);
    const manifest = await response.json();

    const context = canvas.getContext('webgl2', {
        alpha: false, antialias: false, depth: false, stencil: false,
        powerPreference: 'high-performance', preserveDrawingBuffer: false,
        failIfMajorPerformanceCaveat: !options.allowSoftware
    });
    if (!context) throw new Error('WebGL2 is not available');
    const renderer = new THREE.WebGLRenderer({ canvas, context });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.sortObjects = true;

    let keepContext = false;
    const disposers = [() => { renderer.dispose(); if (!keepContext) renderer.forceContextLoss(); }];
    function dispose(contextAlreadyLost) {
        keepContext = !!contextAlreadyLost;
        while (disposers.length) {
            try { disposers.pop()(); } catch (err) { console.warn('[OceanAquarium] dispose:', err); }
        }
    }

    try {
        const water = createWaterUniforms(THREE, manifest);
        disposers.push(() => water.uCaustics.value && water.uCaustics.value.dispose());
        const view = createView(manifest);
        view.set(width, height, dpr);
        const timer = createTimer(context);
        disposers.push(() => timer.dispose());

        const neutralCaustics = water.uCaustics.value;
        const maps = createWaveMaps(renderer, water, tier);
        disposers.push(() => { maps.dispose(); neutralCaustics.dispose(); });
        const backdrop = createBackdrop(water, maps, view);
        disposers.push(() => backdrop.dispose());
        const plates = await createPlates({ renderer, manifest, base, versionedURL, water, view, signal });
        disposers.push(() => plates.dispose());
        const particles = createParticles({ water, view, rng, tier });
        disposers.push(() => particles.dispose());
        const post = createPost(renderer, water, view, tier);
        disposers.push(() => post.dispose());

        plates.layout(view);
        particles.layout(view);

        let fauna = null;
        try {
            fauna = await createFauna({
                THREE, renderer, manifest, base, versionedURL, water, rng, tier, view,
                firstWhaleDelay: options.firstWhaleDelay,
                emit: (name) => onEvent && onEvent(name)
            });
            disposers.push(() => fauna.dispose());
        } catch (err) {
            // the aquarium without animals is still better than no aquarium
            console.warn('[OceanAquarium] animals unavailable:', err);
        }

        const scene = new THREE.Scene();
        scene.matrixWorldAutoUpdate = true;
        const back = new THREE.Scene();
        back.add(backdrop.mesh);
        // three sorts by renderOrder inside one list, so the order between the groups is made explicit
        const animals = new THREE.Scene();
        if (fauna) animals.add(fauna.group);
        const reef = new THREE.Scene();
        reef.add(plates.group);
        const drops = new THREE.Scene();
        drops.add(particles.group);

        let time = 0;
        let frames = 0;
        let energy = 0;
        let busy = false;
        let sweepStart = -1;
        const pointer = { x: 0, y: 0 };
        const pendingEvents = [];
        let scriptMs = 0;
        let faunaMs = 0;

        function setSize() {
            view.set(width, height, dpr);
            const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
            renderer.setPixelRatio(1);
            renderer.setSize(w, h, false);
            plates.layout(view);
            particles.layout(view);
            post.setSize(w, h, width, height);
            if (fauna) fauna.resize(view);
        }
        setSize();

        function render(force) {
            timer.poll();
            renderer.autoClear = true;
            timer.begin('waves');
            maps.update(force || frames < 2);
            timer.end();

            const target = post.sceneTarget;
            timer.begin('backdrop');
            renderer.setRenderTarget(target);
            renderer.setClearColor(0x02101f, 1);
            renderer.clear();
            renderer.autoClear = false;
            renderer.render(back, view.camera);
            timer.end();
            timer.begin('animals');
            if (fauna) renderer.render(animals, view.camera);
            timer.end();
            timer.begin('reef');
            renderer.render(reef, view.camera);
            timer.end();
            timer.begin('particles');
            renderer.render(drops, view.camera);
            timer.end();
            renderer.autoClear = true;

            timer.begin('shafts');
            post.shafts(reducedMotion || freeze !== null ? 0 : frames);
            timer.end();
            timer.begin('bloom');
            post.bloom();
            timer.end();
            timer.begin('composite');
            post.composite();
            timer.end();
            frames += 1;
        }

        function advance(timeS, dt, input) {
            time = freeze !== null ? freeze : timeS;
            const ease = (tau) => 1 - Math.exp(-dt / tau);
            const p = input && input.pointer;
            const px = p && p.active && !reducedMotion ? p.x * 2 - 1 : 0;
            const py = p && p.active && !reducedMotion ? 1 - p.y * 2 : 0;
            pointer.x += (px - pointer.x) * ease(0.6);
            pointer.y += (py - pointer.y) * ease(0.6);
            busy = !!(input && input.busy);
            energy += ((busy ? 1 : 0) - energy) * ease(busy ? 1.4 : 3.5);

            view.camera.position.set(pointer.x * SHIFT_X, pointer.y * SHIFT_Y, 0);
            view.camera.updateMatrixWorld();
            view.uniforms.uParallax.value.set(view.camera.position.x, view.camera.position.y);
            water.uTime.value = time;
            water.uEnergy.value = energy;

            while (pendingEvents.length) {
                const type = pendingEvents.shift();
                if (type === 'sent') particles.burst(time, view);
                if (type === 'done') sweepStart = time;
            }
            const sweepAge = sweepStart < 0 ? -1 : (time - sweepStart) / 3.2;
            if (sweepAge >= 0 && sweepAge <= 1) {
                water.uSweep.value.set((sweepAge * 2.6 - 1.3) * view.aspect, Math.sin(sweepAge * Math.PI));
            } else {
                water.uSweep.value.set(-10, 0);
            }
            if (fauna) {
                const started = performance.now();
                fauna.update(time, freeze !== null ? 0 : dt, { pointer: p, energy, view });
                faunaMs = faunaMs * 0.95 + (performance.now() - started) * 0.05;
            }
        }

        return {
            frame(timeS, dt, input) {
                const started = performance.now();
                advance(timeS, dt, input);
                render(false);
                const spent = performance.now() - started;
                // the first frames compile shaders and upload textures
                if (frames > 10) scriptMs = scriptMs ? scriptMs * 0.95 + spent * 0.05 : spent;
            },
            stillFrame() {
                advance(freeze !== null ? freeze : 7.5, 0, null);
                render(true);
            },
            resize(w, h, ratio) {
                width = Math.max(1, w);
                height = Math.max(1, h);
                dpr = ratio || dpr;
                setSize();
            },
            activity(type) {
                if (type === 'sent' || type === 'done') pendingEvents.push(type);
                if (fauna && fauna.activity) fauna.activity(type);
            },
            setTier(next) {
                if (next === tier) return;
                tier = next;
                maps.setTier(tier);
                particles.setTier(tier);
                post.setTier(tier);
                if (fauna) fauna.setTier(tier);
            },
            stats() {
                const animal = fauna ? fauna.stats() : {};
                return Object.assign({ creatures: 0, species: 0, whaleVisible: false }, animal, {
                    tier, frames, dpr, ready: frames > 0, time: +time.toFixed(2),
                    size: [renderer.domElement.width, renderer.domElement.height],
                    scriptMs: +scriptMs.toFixed(3),
                    faunaMs: +faunaMs.toFixed(3),
                    gpuMs: timer.total(),
                    passes: timer.passes(),
                    geometries: renderer.info.memory.geometries,
                    textures: renderer.info.memory.textures,
                    programs: renderer.info.programs ? renderer.info.programs.length : 0
                });
            },
            /** Debug and harness only. */
            debug: {
                /** Sets one scalar water uniform, e.g. uCausticGain. */
                set(name, value) { if (water[name]) water[name].value = value; },
                /** Hides the animals, to measure the water and reef alone. */
                animals(on) { animals.visible = !!on; },
                profile(on) { timer.enabled = !!on; return timer.supported; },
                caustics() { return maps.statistics(); },
                causticPicture: (focus) => maps.picture(focus),
                renderer: () => {
                    const info = context.getExtension('WEBGL_debug_renderer_info');
                    return info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : context.getParameter(context.RENDERER);
                },
                /** One frame followed by a read back, so the call lasts as long as the GPU works. */
                finishFrame() {
                    const started = performance.now();
                    advance(time + 1 / 60, 1 / 60, null);
                    render(false);
                    const pixel = new Uint8Array(4);
                    context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
                    return performance.now() - started;
                },
                memory: () => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures })
            },
            dispose
        };
    } catch (err) {
        dispose();
        throw err;
    }
}
