/* Scene of the Galaxy chat theme: a research ship at the event horizon of a black hole.
   Owns start and stop, the slow camera, what the chat sets off, and how much the graphics card may do. */
(function () {
    'use strict';

    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = { x: 0, y: 0 };
    const DEG = Math.PI / 180;
    // Resolution goes down first, comfort afterwards.
    const LADDER = [
        { dpr: 1.5, sky: 1, msaa: 4, bloomStep: 2, bloom: 5, shadow: 1, fps: 60 },
        { dpr: 1, sky: 1, msaa: 4, bloomStep: 2, bloom: 5, shadow: 1, fps: 60 },
        { dpr: 1, sky: 0.75, msaa: 2, bloomStep: 2, bloom: 5, shadow: 2, fps: 60 },
        { dpr: 1, sky: 0.55, msaa: 2, bloomStep: 4, bloom: 4, shadow: 4, fps: 30 },
        { dpr: 0.8, sky: 0.5, msaa: 0, bloomStep: 4, bloom: 4, shadow: 8, fps: 30 }
    ];
    const ARRIVE = 8.2;         // disk radius at which a probe dives into the gas
    let runtime = null;
    let failed = false;

    function asset(path) {
        return path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
    }

    /* Where things stand in the picture, in window heights from the centre. */
    function layout(aspect) {
        if (aspect < 0.8) return {
            focal: 0.86, hole: [0.08, 0.25], roll: -20, height: 9, galaxy: [-0.10, 0.12, 1.15], cloud: [0, -0.1, 2.0],
            ship: [-0.17, -0.27, 15.5], bow: [0.62, 0.42, -0.62], lean: 0.25
        };
        const wide = Math.min(aspect, 2.4);
        return {
            focal: 1.5, hole: [0.355 * wide, 0.06], roll: -13, height: 8, galaxy: [-0.36, 0.25, 1.75], cloud: [-0.62, 0, 2.6],
            ship: [-0.285 * wide, -0.13, 13.6], bow: [0.52, 0.20, -0.83], lean: 0.2
        };
    }

    /* GPU time of a picture, where the browser tells it. */
    function timer(gl) {
        const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        const free = ext ? [0, 1, 2, 3].map(() => gl.createQuery()) : [], waiting = [];
        let active = null;
        return {
            begin() { if (free.length) { active = free.pop(); gl.beginQuery(ext.TIME_ELAPSED_EXT, active); } },
            end() { if (active) { gl.endQuery(ext.TIME_ELAPSED_EXT); waiting.push(active); active = null; } },
            read() {
                let ms = null;
                while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
                    const query = waiting.shift();
                    if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
                    free.push(query);
                }
                return ms;
            }
        };
    }

    function resize() {
        const rt = runtime;
        if (!rt || !rt.ready) return;
        const width = Math.max(1, window.innerWidth), height = Math.max(1, window.innerHeight), level = LADDER[rt.level];
        rt.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, level.dpr));
        rt.renderer.setSize(width, height, false);
        const w = rt.canvas.width, h = rt.canvas.height;
        rt.sky.setSize(Math.max(1, Math.round(w * level.sky)), Math.max(1, Math.round(h * level.sky)));
        rt.post.resize(w, h, level);
        rt.ship.resize(w, h);
        const aspect = w / h, view = rt.view = layout(aspect), u = rt.hole.uniforms;
        u.uResolution.value.set(rt.sky.width, rt.sky.height);
        u.uShift.value.set(view.hole[0], view.hole[1]);
        u.uFocal.value = view.focal;
        u.uStars.value = Math.max(0.6, Math.min(1.6, 1000 / rt.sky.height));
        // The pictures of the sky are fixed once, as seen from the first camera position.
        rt.hole.look(0.4, view.height * DEG, view.roll * DEG);
        rt.hole.place('Galaxy', ...view.galaxy, 0);
        rt.hole.place('Cloud', ...view.cloud, 0);
        rt.ship.place(view.ship[0], view.ship[1], view.ship[2], view.bow, view.lean);
        rt.ship.lightFrom(0.90, 0.34, 0.05);
        rt.post.uniforms.uCenter.value.set(0.5 + view.hole[0] / aspect, 0.5 + view.hole[1]);
        rt.laneAt = 0;
    }

    /* The picture gives way behind the chat. The lane follows the real text column. */
    function lane(rt, now, dt) {
        if (now >= rt.laneAt) {
            rt.laneAt = now + 0.5;
            const content = document.getElementById('chat-content') || document.getElementById('chat-box');
            const box = content && content.getBoundingClientRect(), w = Math.max(1, window.innerWidth);
            const filled = !!(content && content.querySelector('.msg-row'));
            const narrow = w < 768;
            rt.laneGoal = box && box.width ? [box.left / w, box.right / w, filled ? (narrow ? 0.62 : 0.52) : (narrow ? 0.40 : 0.30)] : [0.25, 0.75, 0.3];
        }
        const value = rt.post.uniforms.uLane.value, ease = Math.min(1, dt * 2.5);
        value.x += (rt.laneGoal[0] - value.x) * ease; value.y += (rt.laneGoal[1] - value.y) * ease; value.z += (rt.laneGoal[2] - value.z) * ease;
    }

    function sound(name, x) {
        const bus = window.AuraChatActivity, half = window.innerWidth / Math.max(1, window.innerHeight) / 2;
        if (bus) bus.emit('scene:' + name, { pan: Math.max(-0.8, Math.min(0.8, x / half)) });
    }

    /* A hot clump in the gas. It falls inwards on a spiral, and its end lights the disk from the inside. */
    function clump(rt, radius, angle, power, loud, delay = 0) {
        const spot = rt.spots.find(one => !one.on);
        if (!spot) return;
        Object.assign(spot, { on: true, r: radius, a: angle, power, age: -delay, loud });
    }
    function wave(rt, power) {
        const one = rt.waves.find(w => w.t < 0) || rt.waves[0];
        one.t = 0; one.power = power;
    }
    function launch(rt) {
        const a = rt.angle + (110 + Math.random() * 40) * DEG;
        rt.hole.project(Math.cos(a) * ARRIVE, 0, Math.sin(a) * ARRIVE, rt.at);
        const target = rt.at.clone();
        const from = rt.ship.launch(target.x, target.y, () => { clump(rt, ARRIVE, a, 1, true); rt.flash = 1; sound('flare', target.x); });
        if (from) sound('probe', from.x);
    }

    function activity(event) {
        const rt = runtime, type = event.detail && event.detail.type;
        if (!rt || !rt.ready || !type) return;
        if (type === 'sent') { rt.quiet = 0; launch(rt); }
        else if (type === 'busy' || type === 'start') { rt.busy = true; rt.alarm = 0; }
        else if (type === 'received' || type === 'done') {
            if (type === 'received' || rt.now - rt.lastWave > 3) { wave(rt, 1); rt.lastWave = rt.now; sound('wave', rt.view.hole[0]); }
        } else if (type === 'error') { rt.alarm = 1; rt.busy = false; }
        else if (type === 'idle') rt.busy = false;
    }

    function step(rt, dt) {
        const now = rt.now += dt, view = rt.view, u = rt.hole.uniforms, ease = (from, to, rate) => from + (to - from) * Math.min(1, dt * rate);
        rt.heat = ease(rt.heat, rt.busy ? 1 : 0, rt.busy ? 0.9 : 0.5);
        rt.alarm = Math.max(0, rt.alarm - dt / 9);
        rt.ember = ease(rt.ember, rt.alarm > 0.25 ? 1 : 0, 1.6);
        rt.flash = Math.max(0, rt.flash - dt * 1.4);
        rt.px = ease(rt.px, pointer.x, 1.8); rt.py = ease(rt.py, pointer.y, 1.8);

        // Over minutes the ship circles the hole, so that the galaxy drifts behind it and is bent into a ring.
        rt.angle = 0.4 + Math.sin(now * 0.017) * 0.13 + rt.px * 0.006;
        rt.hole.look(rt.angle, (view.height + Math.sin(now * 0.023) * 1.6 + rt.py * 0.5) * DEG, view.roll * DEG);
        rt.flow += dt * (1 + rt.heat * 0.9);
        u.uTime.value = now; u.uFlow.value = rt.flow;
        u.uHeat.value = rt.heat + rt.flash * 0.35; u.uEmber.value = rt.ember; u.uJet.value = rt.heat * 0.75;

        rt.spots.forEach((spot, i) => {
            const slot = u.uSpot.value[i];
            if (!spot.on) { slot.z = 0; return; }
            spot.age += dt;
            if (spot.age < 0) { slot.z = 0; return; }
            spot.a += dt * 6.4 * Math.pow(spot.r, -1.5);
            spot.r -= dt * (0.16 + 1.5 / spot.r);
            if (spot.r < 2.75) {
                spot.on = false; slot.z = 0;
                if (spot.loud) { rt.ring = 0; rt.ringPower = spot.power; }
                return;
            }
            slot.set(spot.r, spot.a, spot.power * Math.min(1, spot.age * 2.5), spot.age);
        });
        if (rt.ring >= 0) {
            rt.ring += dt;
            const grow = rt.ring / 3.2;
            u.uRing.value.set(3 + grow * 13, 0.35 + grow * 1.3, 2.6 * rt.ringPower * Math.pow(Math.max(0, 1 - grow), 1.6));
            if (grow >= 1) { rt.ring = -1; u.uRing.value.z = 0; }
        }
        rt.waves.forEach((one, i) => {
            const slot = rt.post.uniforms.uWave.value[i];
            if (one.t < 0) { slot.y = 0; return; }
            one.t += dt;
            const radius = 0.12 + one.t * 0.62;
            slot.set(radius, 0.036 * one.power / (0.55 + radius) * Math.min(1, one.t * 3));
            if (radius > 2.6) one.t = -1;
        });

        // Only when nothing else happens: a star comes too close and is drawn out into a stream of gas.
        rt.quiet = rt.busy ? 0 : rt.quiet + dt;
        if (rt.quiet > rt.nextStar) {
            rt.quiet = 0; rt.nextStar = 95 + Math.random() * 80;
            const a = rt.angle + (95 + Math.random() * 60) * DEG;
            for (let i = 0; i < 3; i++) clump(rt, 11.5 - i * 0.2, a, 0.75 - i * 0.15, i === 0, i * 0.7);
            rt.hole.project(Math.cos(a) * 11, 0, Math.sin(a) * 11, rt.at);
            sound('star', rt.at.x);
        }
        rt.ship.update(dt, now, { heat: rt.heat, ember: rt.ember, alarm: rt.alarm, px: rt.px, py: rt.py });
        lane(rt, now, dt);
    }

    function draw(rt, to) {
        const renderer = rt.renderer;
        renderer.autoClear = false;
        renderer.info.reset();
        rt.hole.render(rt.sky);
        rt.post.background(rt.sky.texture);
        renderer.shadowMap.needsUpdate = rt.frames++ % LADDER[rt.level].shadow === 0;
        renderer.setRenderTarget(rt.post.target);
        renderer.clear(false, true, false);
        renderer.render(rt.ship.scene, rt.ship.camera);
        rt.post.render(to);
    }

    /* One step down after a slow stretch, one up after several easy ones; a step up that failed is not tried again. */
    function regulate(rt, gpu, frame) {
        const s = rt.stats;
        if (frame > 250) return;
        s.time += frame;
        if (s.time < 0) return;
        s.frames++;
        if (gpu !== null) { s.gpu += gpu; s.gpuFrames++; }
        if (s.time < 3500 || s.frames < 20) return;
        const budget = 1000 / LADDER[rt.level].fps, average = s.time / s.frames, ms = s.gpuFrames > s.frames / 4 ? s.gpu / s.gpuFrames : null;
        const slow = ms === null ? average > budget * 1.35 : ms > budget * 0.85;
        const easy = ms !== null && ms < budget * 0.36;
        rt.gpuMs = ms;
        Object.assign(s, { time: 0, frames: 0, gpu: 0, gpuFrames: 0, good: easy ? s.good + 1 : 0 });
        let next = rt.level;
        if (slow && next < LADDER.length - 1) { next++; if (s.raised) s.locked = true; s.raised = false; }
        else if (!s.locked && s.good >= 3 && next > rt.best) { next--; s.raised = true; }
        if (next === rt.level) return;
        rt.level = next; s.time = -1200; s.good = 0;
        resize();
    }

    function frame(time) {
        const rt = runtime;
        if (!rt) return;
        rt.raf = requestAnimationFrame(frame);
        const since = time - rt.last;
        if (since < 1000 / LADDER[rt.level].fps - 4) return;
        rt.last = time;
        step(rt, Math.min(0.05, since / 1000));
        rt.timer.begin(); draw(rt); rt.timer.end();
        regulate(rt, rt.timer.read(), since);
    }

    function pause() {
        if (!runtime || !runtime.raf) return;
        cancelAnimationFrame(runtime.raf);
        runtime.raf = 0;
    }

    function release(rt) {
        [rt.ship, rt.post, rt.hole, rt.sky, rt.environment, ...rt.textures].forEach(one => { if (one) one.dispose(); });
        rt.renderer.dispose();
        rt.renderer.forceContextLoss();
        rt.canvas.remove();
    }

    function stop() {
        const rt = runtime;
        root.style.removeProperty('--galaxy-mx');
        root.style.removeProperty('--galaxy-my');
        if (!rt) return;
        pause();
        runtime = null;
        rt.canvas.removeEventListener('webglcontextlost', rt.onLost);
        rt.canvas.removeEventListener('webglcontextrestored', rt.onRestored);
        // While parts are still being built, build() clears up after the running step.
        if (rt.ready || rt.settled) release(rt);
        else rt.canvas.remove();
    }

    function texture(rt, path) {
        return new Promise((resolve, reject) => new THREE.TextureLoader().load(asset(path), map => {
            map.anisotropy = 8; rt.textures.push(map); resolve(map);
        }, undefined, reject));
    }
    function model(path) {
        const draco = new THREE.DRACOLoader();
        draco.setDecoderPath('/js/vendor/draco/');
        const loader = new THREE.GLTFLoader();
        loader.setDRACOLoader(draco);
        return new Promise((resolve, reject) => loader.load(asset(path), resolve, undefined, reject)).finally(() => draco.dispose());
    }

    /* Nothing is shown before every picture, model and shader is ready: until then the still picture stays. */
    async function build(rt) {
        const alive = () => { if (runtime !== rt || rt.lost) throw rt; };
        const [galaxy, clouds, gltf] = await Promise.all([texture(rt, '/img/galaxy/spiral.webp'), texture(rt, '/img/galaxy/clouds.webp'), model('/3d/chat-galaxy/v1/galaxy-ship.glb')]);
        alive();
        rt.hole = await AuraGalaxyHole.create(rt.renderer, { galaxy, clouds, mobile: window.innerWidth < 768 });
        alive();
        const view = layout(window.innerWidth / Math.max(1, window.innerHeight));
        rt.hole.look(0.4, view.height * DEG, view.roll * DEG);
        rt.hole.uniforms.uFocal.value = view.focal;
        rt.hole.place('Galaxy', ...view.galaxy, 0); rt.hole.place('Cloud', ...view.cloud, 0);
        const cube = rt.hole.environment(128), filter = new THREE.PMREMGenerator(rt.renderer);
        rt.environment = filter.fromCubemap(cube.texture);
        filter.dispose(); cube.dispose();
        rt.ship = AuraGalaxyShip.create(gltf, rt.environment.texture);
        // The cube was drawn in the axes of the hole; the ship lives in those of the camera.
        const u = rt.hole.uniforms;
        const m = new THREE.Matrix4().makeBasis(u.uRight.value, u.uUp.value, u.uForward.value.clone().negate());
        rt.ship.scene.environmentRotation.setFromRotationMatrix(m.transpose());
        rt.ship.scene.environmentIntensity = 0.4;
        rt.post = AuraGalaxyPost.create(rt.renderer);
        rt.sky = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
        rt.renderer.setRenderTarget(rt.post.target);
        const ship = rt.renderer.compileAsync(rt.ship.scene, rt.ship.camera);
        rt.renderer.setRenderTarget(null);
        await Promise.all([ship, rt.post.compile()]);
        alive();
        rt.ready = true;
        resize();
        const goal = rt.post.uniforms.uLane.value;
        lane(rt, 0, 1); goal.fromArray(rt.laneGoal);
        step(rt, 0.016); draw(rt);
        rt.canvas.classList.add('is-ready');
        sync();
    }

    function start() {
        if (runtime || failed || !window.THREE || root.dataset.theme !== 'galaxy' || motion.matches || document.hidden) return;
        const canvas = document.createElement('canvas');
        canvas.id = 'galaxy-scene';
        canvas.setAttribute('aria-hidden', 'true');
        let renderer;
        try {
            renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
        } catch (_) { failed = true; return; }
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace;     // the composite writes sRGB itself
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.shadowMap.autoUpdate = false;
        renderer.info.autoReset = false;     // count the whole picture, not only its last pass
        const best = window.innerWidth < 768 ? 1 : 0;
        const rt = {
            canvas, renderer, textures: [], best, level: best + 1, ready: false, lost: false, raf: 0, last: 0, frames: 0,
            now: 0, flow: 40, heat: 0, ember: 0, alarm: 0, flash: 0, busy: false, px: 0, py: 0, angle: 0.4, quiet: 0, nextStar: 35, lastWave: -9,
            ring: -1, ringPower: 1, laneAt: 0, laneGoal: [0.25, 0.75, 0.3], at: new THREE.Vector2(),
            spots: [0, 1, 2, 3].map(() => ({ on: false })), waves: [0, 1, 2].map(() => ({ t: -1, power: 1 })),
            stats: { time: -1500, frames: 0, gpu: 0, gpuFrames: 0, good: 0 }, timer: timer(renderer.getContext())
        };
        runtime = rt;
        const bus = window.AuraChatActivity;
        rt.busy = !!(bus && bus.snapshot && bus.snapshot().busy);
        rt.onLost = event => { event.preventDefault(); pause(); canvas.classList.remove('is-ready'); rt.lost = true; };
        rt.onRestored = () => { if (runtime === rt) { stop(); failed = false; sync(); } };
        canvas.addEventListener('webglcontextlost', rt.onLost);
        canvas.addEventListener('webglcontextrestored', rt.onRestored);
        document.body.prepend(canvas);
        build(rt).catch(error => {
            rt.settled = true;
            if (runtime !== rt) { release(rt); return; }
            if (rt.lost) return;        // the restored context starts again
            console.warn('[AuraGo] Galaxy scene unavailable, showing the still picture', error);
            stop();
            failed = true;
        });
    }

    function sync() {
        if (root.dataset.theme !== 'galaxy' || motion.matches) { stop(); failed = false; return; }
        if (document.hidden) { pause(); return; }
        if (!runtime) { start(); return; }
        if (runtime.ready && !runtime.lost && !runtime.raf) { runtime.last = performance.now(); runtime.raf = requestAnimationFrame(frame); }
    }

    function updatePoster() {
        const size = window.innerWidth < 768 ? 'mobile' : window.innerWidth >= 1600 ? '4k' : '2k';
        root.style.setProperty('--galaxy-poster', 'url("' + asset('/img/galaxy/poster-' + size + '.webp') + '")');
    }

    /* For tests and for making the still pictures: advances the scene by hand and tells its state. */
    function debug(options) {
        const rt = runtime;
        if (!rt || !rt.ready) return null;
        if (options) {
            pause();
            if (options.level !== undefined) { rt.level = options.level; resize(); }
            if (options.chat) activity({ detail: { type: options.chat } });
            if (options.lane !== undefined) { rt.laneAt = Infinity; rt.laneGoal[2] = rt.post.uniforms.uLane.value.z = options.lane; }
            if (options.star) rt.quiet = rt.nextStar + 1;
            for (let left = options.seconds || 0; left > 0; left -= 0.033) step(rt, Math.min(left, 0.033));
            rt.frames = 0;
            draw(rt);
        }
        return { level: rt.level, gpuMs: rt.gpuMs, heat: rt.heat, ember: rt.ember, clumps: rt.spots.filter(s => s.on).length, waves: rt.waves.filter(w => w.t >= 0).length, calls: rt.renderer.info.render.calls, triangles: rt.renderer.info.render.triangles };
    }

    window.AuraGoGalaxy = { start, stop, sync, debug };
    updatePoster();
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('aurago:themechange', sync);
    window.addEventListener('aurago:chat-activity', activity);
    window.addEventListener('resize', () => { updatePoster(); resize(); });
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pointermove', event => {
        if (root.dataset.theme !== 'galaxy' || motion.matches) return;
        const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
        pointer.x = (event.clientX / w - 0.5) * 2;
        pointer.y = (0.5 - event.clientY / h) * 2;
        root.style.setProperty('--galaxy-mx', (event.clientX / w * 100).toFixed(1) + '%');
        root.style.setProperty('--galaxy-my', (event.clientY / h * 100).toFixed(1) + '%');
    }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.x = 0; pointer.y = 0; }, { passive: true });
    if (motion.addEventListener) motion.addEventListener('change', sync);
    else if (motion.addListener) motion.addListener(sync);
    sync();
})();
