/* Scene of the Lollipop chat theme: a candy valley with a chocolate river, gummy bears and a biscuit train.
   Owns start and stop, the framing, what the chat sets off, and how much the graphics card may do. */
(function () {
    'use strict';

    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = { x: 0, y: 0, at: -99 };
    const PATH = '/3d/chat-lollipop/v1/';
    // Resolution goes down first, comfort afterwards.
    const LADDER = [
        { dpr: 1.5, msaa: 4, bloomStep: 2, bloom: 5, mirror: 0.5, shade: 1, fps: 60 },
        { dpr: 1, msaa: 4, bloomStep: 2, bloom: 5, mirror: 0.5, shade: 1, fps: 60 },
        { dpr: 1, msaa: 2, bloomStep: 4, bloom: 4, mirror: 0.35, shade: 2, fps: 60 },
        { dpr: 0.85, msaa: 2, bloomStep: 4, bloom: 4, mirror: 0.3, shade: 3, fps: 30 },
        { dpr: 0.6, msaa: 0, bloomStep: 4, bloom: 4, mirror: 0.25, shade: 4, fps: 30 }
    ];
    const COMPOSITE = `
        uniform sampler2D uBloom; uniform vec3 uLane; uniform float uAspect, uStrength, uExposure, uGloom;
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        // Candy keeps its colour: only what is brighter than paper is pressed together, slowly fading to white.
        vec3 tone(vec3 c) {
            const float start = 0.70, room = 1.0 - start;
            float peak = max(c.r, max(c.g, c.b));
            if (peak < start) return c;
            float pressed = 1.0 - room * room / (peak + room - start);
            c *= pressed / peak;
            return mix(vec3(pressed), c, 1.0 / (0.13 * (peak - pressed) + 1.0));
        }
        void main() {
            vec3 c = (textureLod(uMap, vUv, 0.0).rgb + texture(uBloom, vUv).rgb * uStrength) * uExposure;
            float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
            c = max(mix(vec3(grey), c, 1.10 - uGloom * 0.25), 0.0);
            c *= mix(vec3(1.0), vec3(0.86, 0.85, 0.96), uGloom);
            c = tone(c);
            float lane = smoothstep(uLane.x - 0.10, uLane.x + 0.06, vUv.x) * (1.0 - smoothstep(uLane.y - 0.06, uLane.y + 0.10, vUv.x));
            vec2 v = (vUv - 0.5) * vec2(0.9, 1.0);
            c *= 1.0 - vec3(0.10, 0.16, 0.12) * smoothstep(0.42, 0.85, length(v));
            c = srgb(clamp(c, 0.0, 1.0));
            c = mix(c, c * c * (3.0 - 2.0 * c), 0.30);
            // Behind the chat the valley fades into cream. Mixed as the eye sees it, so that dark chocolate stays chocolate.
            c = mix(c, vec3(1.0, 0.961, 0.953), uLane.z * lane);
            color = vec4(c + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 71.7) - 1.0) / 255.0, 1.0);
        }`;
    let runtime = null;
    let failed = false;

    function asset(path) {
        return path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
    }

    /* The window onto the wide picture: its middle, in picture heights, and the magnification. */
    function layout(aspect) {
        const tall = Math.min(1, Math.max(0, (1.5 - aspect) / 0.7));
        return { shift: 0.63 * tall * tall * (3 - 2 * tall), zoom: Math.max(1.03, aspect / 2.36) };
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
        rt.view = layout(w / h);
        rt.post.resize(w, h, level);
        rt.world.resize(w, h, rt.view, level.mirror);
        rt.laneAt = 0;
    }

    /* The valley gives way behind the chat. The lane follows the real text column. */
    function lane(rt, now, dt) {
        if (now >= rt.laneAt) {
            rt.laneAt = now + 0.5;
            const content = document.getElementById('chat-content') || document.getElementById('chat-box');
            const box = content && content.getBoundingClientRect(), w = Math.max(1, window.innerWidth);
            const filled = !!(content && content.querySelector('.msg-row')), narrow = w < 768;
            rt.laneGoal = box && box.width ? [box.left / w, box.right / w, filled ? (narrow ? 0.34 : 0.26) : (narrow ? 0.16 : 0.08)] : [0.25, 0.75, 0.16];
        }
        const value = rt.post.uniforms.uLane.value, ease = Math.min(1, dt * 2.5);
        value.x += (rt.laneGoal[0] - value.x) * ease; value.y += (rt.laneGoal[1] - value.y) * ease; value.z += (rt.laneGoal[2] - value.z) * ease;
    }

    function sound(name, x) {
        const bus = window.AuraChatActivity, half = window.innerWidth / Math.max(1, window.innerHeight) / 2;
        if (bus) bus.emit('scene:' + name, { pan: Math.max(-0.8, Math.min(0.8, x / half)) });
    }

    function depart(rt) {
        const x = rt.folk.engineAt();
        if (!rt.folk.depart()) return;
        sound('whistle', x); sound('train', x);
    }
    function rain(rt, power) {
        rt.world.pour(power);
        rt.lastRain = rt.now;
        sound('sprinkles', 0);
    }

    function activity(event) {
        const rt = runtime, type = event.detail && event.detail.type;
        if (!rt || !rt.ready || !type) return;
        const state = rt.state;
        if (type === 'sent') { state.quiet = 0; depart(rt); }
        else if (type === 'busy' || type === 'start') { state.busy = true; state.quiet = 0; rt.alarm = 0; }
        else if (type === 'received' || type === 'done') {
            state.quiet = 0;
            rt.folk.call();
            if (type === 'received' || rt.now - rt.lastRain > 6) { state.cheer = 3.4; rain(rt, type === 'received' ? 1 : 0.5); }
        } else if (type === 'error') { state.busy = false; state.cheer = 0; state.shock = 4.2; rt.alarm = 1; rt.folk.slip(); }
        else if (type === 'idle') { state.busy = false; rt.folk.call(); }
    }

    function step(rt, dt) {
        const now = rt.now += dt, state = rt.state, ease = (from, to, rate) => from + (to - from) * Math.min(1, dt * rate);
        state.cheer = Math.max(0, state.cheer - dt); state.shock = Math.max(0, state.shock - dt);
        rt.alarm = Math.max(0, rt.alarm - dt / 10);
        state.gloom = ease(state.gloom, rt.alarm > 0.25 ? 0.8 : 0, 1.1);
        state.lively = ease(state.lively, state.busy || state.cheer > 0 ? 1 : 0, 0.9);
        state.typing = now - rt.typedAt < 2.2;
        state.touched = rt.clock() - pointer.at < 1.5;
        state.quiet = state.busy || state.typing ? 0 : state.quiet + dt;
        rt.px = ease(rt.px, pointer.x, 1.6); rt.py = ease(rt.py, pointer.y, 1.6);
        const aspect = window.innerWidth / Math.max(1, window.innerHeight), sway = Math.min(1, Math.max(0, (2.4 - aspect) / 0.4));
        rt.world.look((Math.sin(now * 0.071) * 0.11 + rt.px * 0.13) * sway, Math.sin(now * 0.053) * 0.022 + rt.py * 0.035);
        // What the bears look at: the pointer on its ray a few steps away, or the input field.
        const half = rt.world.book.half * 2, reach = 3.6;
        state.look.set((rt.px * aspect / 2 + rt.view.shift) * half * reach * 0.8, rt.world.book.eye + rt.py * 0.5 * half * reach * 0.8, -reach);
        state.input.set(rt.view.shift * half * 3, rt.world.book.eye - 0.42 * half * 3, -3);
        // When nobody writes for a long time the train goes for a ride.
        if (state.quiet > rt.nextRide) { state.quiet = 0; rt.nextRide = 80 + Math.random() * 90; depart(rt); rt.folk.call(); }
        rt.folk.update(dt, now, state);
        rt.world.update(dt, now, state);
        rt.post.uniforms.uGloom.value = state.gloom;
        lane(rt, now, dt);
    }

    function draw(rt, to) {
        const renderer = rt.renderer;
        renderer.autoClear = false;
        renderer.info.reset();
        if (rt.frames++ % LADDER[rt.level].shade === 0) rt.world.shadow(rt.folk.root, rt.folk.cast);
        renderer.setClearColor(0x000000, 1);
        rt.world.draw(rt.post.target);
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
        [rt.folk, rt.world, rt.post, rt.environment, ...rt.textures].forEach(one => { if (one) one.dispose(); });
        rt.renderer.dispose();
        rt.renderer.forceContextLoss();
        rt.canvas.remove();
    }

    function stop() {
        const rt = runtime;
        root.style.removeProperty('--lollipop-mx');
        root.style.removeProperty('--lollipop-my');
        if (!rt) return;
        pause();
        runtime = null;
        rt.canvas.removeEventListener('webglcontextlost', rt.onLost);
        rt.canvas.removeEventListener('webglcontextrestored', rt.onRestored);
        // While parts are still being built, build() clears up after the running step.
        if (rt.ready || rt.settled) release(rt);
        else rt.canvas.remove();
    }

    /* Decoded away from the page's own thread: the big plates would hold up typing for a second otherwise. */
    async function texture(rt, path) {
        const picture = await createImageBitmap(await file(path, 'blob'), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        const map = new THREE.Texture(picture);
        Object.assign(map, { flipY: false, anisotropy: 4, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, needsUpdate: true });
        rt.textures.push(map);
        map.addEventListener('dispose', () => picture.close());
        return map;
    }
    function model(path) {
        const draco = new THREE.DRACOLoader();
        draco.setDecoderPath('/js/vendor/draco/');
        const loader = new THREE.GLTFLoader();
        loader.setDRACOLoader(draco);
        return new Promise((resolve, reject) => loader.load(asset(path), resolve, undefined, reject)).finally(() => draco.dispose());
    }
    async function file(path, kind) {
        const answer = await fetch(asset(path));
        if (!answer.ok) throw new Error(path + ' ' + answer.status);
        return answer[kind]();
    }

    /* Nothing is shown before every picture, model and shader is ready: until then the still picture stays. */
    async function build(rt) {
        const alive = () => { if (runtime !== rt || rt.lost) throw rt; };
        const breath = () => new Promise(done => setTimeout(done, 0)).then(alive);      // the page may work in between
        const { PLATES } = AuraLollipopWorld, size = window.innerWidth < 768 ? 'm' : 'l';
        const [book, relief, cloud, puff, bear, train, ...maps] = await Promise.all([
            file(PATH + 'valley.json', 'json'), file(PATH + 'relief.bin', 'arrayBuffer'), texture(rt, PATH + 'cloud.webp'), texture(rt, PATH + 'puff.webp'),
            model(PATH + 'gummy-bear.glb'), model(PATH + 'biscuit-train.glb'), ...PLATES.map(name => texture(rt, PATH + 'valley-' + name + '-' + size + '.webp'))
        ]);
        alive();
        const { renderer } = rt, plates = Object.fromEntries(PLATES.map((name, i) => [name, maps[i]]));
        rt.world = AuraLollipopWorld.create(renderer, { book, relief, cloud, puff, plates });
        await breath();
        rt.environment = rt.world.environment();
        await breath();
        rt.folk = AuraLollipopFolk.create(rt.world, { bear, train }, rt.environment.texture);
        rt.post = AuraGalaxyPost.create(renderer, { composite: COMPOSITE, uniforms: { uGloom: { value: 0 } }, knee: [1.05, 3.4], glow: 0.34 });
        rt.view = layout(window.innerWidth / Math.max(1, window.innerHeight));
        await Promise.all([rt.world.compile(rt.post.target, rt.folk), rt.post.compile()]);
        alive();
        const skins = new Set(rt.textures);
        train.scene.traverse(part => { if (part.material) Object.values(part.material).forEach(value => { if (value && value.isTexture && value !== rt.environment.texture) skins.add(value); }); });
        for (const map of skins) { renderer.initTexture(map); await breath(); }
        rt.ready = true;
        resize();
        const goal = rt.post.uniforms.uLane.value;
        lane(rt, 0, 1); goal.fromArray(rt.laneGoal);
        step(rt, 0.016);
        renderer.info.reset(); renderer.autoClear = false;
        rt.world.shadow(rt.folk.root, rt.folk.cast);
        await breath();
        renderer.setClearColor(0x000000, 1); rt.world.draw(rt.post.target);
        await breath();
        draw(rt);
        rt.canvas.classList.add('is-ready');
        sync();
    }

    function start() {
        if (runtime || failed || !window.THREE || root.dataset.theme !== 'lollipop' || motion.matches || document.hidden) return;
        const canvas = document.createElement('canvas');
        canvas.id = 'lollipop-scene';
        canvas.setAttribute('aria-hidden', 'true');
        let renderer;
        try {
            renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
        } catch (_) { failed = true; return; }
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace;     // the composite writes sRGB itself
        renderer.info.autoReset = false;     // count the whole picture, not only its last pass
        const best = window.innerWidth < 768 ? 1 : 0, begun = performance.now();
        const rt = {
            canvas, renderer, textures: [], best, level: best + 1, ready: false, lost: false, raf: 0, last: 0, frames: 0,
            now: 0, alarm: 0, px: 0, py: 0, nextRide: 60, lastRain: -9, typedAt: -9, laneAt: 0, laneGoal: [0.25, 0.75, 0.16], clock: () => (performance.now() - begun) / 1000,
            state: { busy: false, cheer: 0, shock: 0, gloom: 0, lively: 0, quiet: 0, typing: false, touched: false, look: new THREE.Vector3(), input: new THREE.Vector3(),
                sound: (name, bear, x) => sound(name, bear ? rt.folk.place(bear) : x || 0) },
            stats: { time: -1500, frames: 0, gpu: 0, gpuFrames: 0, good: 0 }, timer: timer(renderer.getContext())
        };
        pointer.at = -99;
        runtime = rt;
        const bus = window.AuraChatActivity;
        rt.state.busy = !!(bus && bus.snapshot && bus.snapshot().busy);
        rt.onLost = event => { event.preventDefault(); pause(); canvas.classList.remove('is-ready'); rt.lost = true; };
        rt.onRestored = () => { if (runtime === rt) { stop(); failed = false; sync(); } };
        canvas.addEventListener('webglcontextlost', rt.onLost);
        canvas.addEventListener('webglcontextrestored', rt.onRestored);
        document.body.prepend(canvas);
        build(rt).catch(error => {
            rt.settled = true;
            if (runtime !== rt) { release(rt); return; }
            if (rt.lost) return;        // the restored context starts again
            console.warn('[AuraGo] Lollipop scene unavailable, showing the still picture', error);
            stop();
            failed = true;
        });
    }

    function sync() {
        if (root.dataset.theme !== 'lollipop' || motion.matches) { stop(); failed = false; return; }
        if (document.hidden) { pause(); return; }
        if (!runtime) { start(); return; }
        if (runtime.ready && !runtime.lost && !runtime.raf) { runtime.last = performance.now(); runtime.raf = requestAnimationFrame(frame); }
    }

    function updatePoster() {
        const size = window.innerWidth < 768 ? 'mobile' : window.innerWidth >= 1600 ? '4k' : '2k';
        root.style.setProperty('--lollipop-poster', 'url("' + asset('/img/lollipop/poster-' + size + '.webp') + '")');
    }

    /* For tests and for making the still pictures: advances the scene by hand and tells its state. */
    function debug(options) {
        const rt = runtime;
        if (!rt || !rt.ready) return null;
        if (options) {
            pause();
            if (options.level !== undefined) { rt.level = options.level; resize(); }
            if (options.chat) activity({ detail: { type: options.chat } });
            if (options.typing) rt.typedAt = rt.now;
            if (options.act) rt.folk.bears.forEach((b, i) => { b.next = i === options.act[0] ? 0 : 1e9; });
            if (options.lane !== undefined) { rt.laneAt = Infinity; rt.laneGoal[2] = rt.post.uniforms.uLane.value.z = options.lane; }
            for (let left = options.seconds || 0; left > 0; left -= 0.033) step(rt, Math.min(left, 0.033));
            rt.frames = 0;
            draw(rt);
        }
        const { folk, state } = rt;
        return { level: rt.level, gpuMs: rt.gpuMs, busy: state.busy, gloom: state.gloom, lively: state.lively, train: folk.train.mode, plunge: folk.bears[2].plunge >= 0, moods: folk.bears.map(b => b.mood),
            raining: rt.world.raining(), calls: rt.renderer.info.render.calls, triangles: rt.renderer.info.render.triangles };
    }

    window.AuraGoLollipop = { start, stop, sync, debug };
    updatePoster();
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('aurago:themechange', sync);
    window.addEventListener('aurago:chat-activity', activity);
    window.addEventListener('resize', () => { updatePoster(); resize(); });
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('input', event => { if (runtime && event.target && event.target.id === 'user-input') runtime.typedAt = runtime.now; }, { passive: true });
    window.addEventListener('pointermove', event => {
        if (root.dataset.theme !== 'lollipop' || motion.matches) return;
        const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
        pointer.x = (event.clientX / w - 0.5) * 2;
        pointer.y = (0.5 - event.clientY / h) * 2;
        if (runtime) pointer.at = runtime.clock();
        root.style.setProperty('--lollipop-mx', (event.clientX / w * 100).toFixed(1) + '%');
        root.style.setProperty('--lollipop-my', (event.clientY / h * 100).toFixed(1) + '%');
    }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.x = 0; pointer.y = 0; }, { passive: true });
    if (motion.addEventListener) motion.addEventListener('change', sync);
    else if (motion.addListener) motion.addListener(sync);
    sync();
})();
