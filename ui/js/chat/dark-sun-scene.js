/* Scene of the Dark Sun chat theme: an observatory on the shore of a lava sea under a sun that never comes out.
   Owns start and stop, the framing, the hour, what the chat sets off, and how much the graphics card may do. */
(function () {
    'use strict';

    const root = document.documentElement, THEME = 'dark-sun', PATH = '/img/dark-sun/';
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = { x: 0, y: 0, at: -99 };
    const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), between = (a, b) => a + Math.random() * (b - a);
    const clockOf = date => date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
    // Resolution goes down first, comfort afterwards.
    const LADDER = [
        { dpr: 1.5, msaa: 4, bloomStep: 2, bloom: 6, mirror: 0.5, shadow: 1, fps: 60 },
        { dpr: 1, msaa: 4, bloomStep: 2, bloom: 6, mirror: 0.5, shadow: 1, fps: 60 },
        { dpr: 1, msaa: 2, bloomStep: 4, bloom: 5, mirror: 0.36, shadow: 2, fps: 60 },
        { dpr: 0.85, msaa: 2, bloomStep: 4, bloom: 5, mirror: 0.3, shadow: 3, fps: 30 },
        { dpr: 0.6, msaa: 0, bloomStep: 4, bloom: 4, mirror: 0.25, shadow: 4, fps: 30 }
    ];
    // Bowls that burn while nothing happens, and the order in which the work of the agent lights the others.
    const REST = [0, 1, 3], NEXT = [5, 6, 2, 4];
    const COMPOSITE = `
        uniform sampler2D uBloom; uniform vec3 uLane; uniform float uAspect, uStrength, uExposure, uAlarm, uFlash; uniform vec2 uSunAt;
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        float curve(float x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        vec3 tone(vec3 c) {
            float peak = max(c.r, max(c.g, c.b));
            vec3 film = vec3(curve(c.r), curve(c.g), curve(c.b)), hue = c / max(peak, 1e-5) * curve(peak);
            return mix(film, mix(hue, vec3(curve(peak)), smoothstep(1.2, 12.0, peak) * 0.8), 0.55);
        }
        void main() {
            vec3 c = textureLod(uMap, vUv, 0.0).rgb + texture(uBloom, vUv).rgb * uStrength;
            // The flash of the diamond ring draws a line of light through the lens.
            vec2 s = (vUv - uSunAt) * vec2(uAspect, 1.0);
            c += vec3(0.95, 0.72, 0.52) * uFlash * (exp(-abs(s.y) * 95.0) * exp(-abs(s.x) * 2.3) * 0.75 + 0.05 * exp(-length(s) * 1.8));
            vec2 v = (vUv - 0.5) * vec2(0.92, 1.0); c *= 1.0 - 0.34 * smoothstep(0.36, 0.86, length(v));
            c = tone(max(c, 0.0) * uExposure);
            // The text lane is calmer; what shines most gives way most.
            float lane = smoothstep(uLane.x - 0.10, uLane.x + 0.06, vUv.x) * (1.0 - smoothstep(uLane.y - 0.06, uLane.y + 0.10, vUv.x)), peak = max(c.r, max(c.g, c.b));
            c = srgb(clamp(c, 0.0, 1.0));
            c = mix(c, vec3(0.052, 0.034, 0.050), uLane.z * lane * mix(0.82, 1.0, smoothstep(0.1, 0.8, peak)));
            color = vec4(c + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 71.7) - 1.0) / 255.0, 1.0);
        }`;
    let runtime = null, failed = false;

    const asset = path => path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');

    /* The window onto the wide picture: its middle in picture heights, the magnification, and where the sun has room.
       On a phone the sphere fills the picture and the sun stands behind its rings. */
    function layout(aspect) {
        const tall = clamp((1.45 - aspect) / 0.75, 0, 1), k = tall * tall * (3 - 2 * tall), zoom = Math.max(1.0, aspect / 2.34);
        const wide = Math.min(0.62, 0.29 * aspect / zoom);
        return { shift: -0.52 * k, zoom, sun: [wide + (0.095 - wide) * k, 0], radius: 0.112 - 0.034 * k, tall: k };
    }

    /* GPU time of a picture, where the browser tells it. */
    function timer(gl) {
        const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), free = ext ? [0, 1, 2, 3].map(() => gl.createQuery()) : [], waiting = [];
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
        if (rt.still) compose(rt);
    }

    /* The coast gives way behind the chat. The lane follows the real text column. */
    function lane(rt, now, dt) {
        if (now >= rt.laneAt) {
            rt.laneAt = now + 0.5;
            const content = document.getElementById('chat-content') || document.getElementById('chat-box'), box = content && content.getBoundingClientRect(), w = Math.max(1, window.innerWidth);
            const filled = !!(content && content.querySelector('.msg-row')), narrow = w < 768;
            rt.laneGoal = box && box.width ? [box.left / w, box.right / w, filled ? (narrow ? 0.60 : 0.46) : (narrow ? 0.18 : 0.10)] : [0.25, 0.75, 0.16];
        }
        const value = rt.post.uniforms.uLane.value, ease = Math.min(1, dt * 2.5);
        value.x += (rt.laneGoal[0] - value.x) * ease; value.y += (rt.laneGoal[1] - value.y) * ease; value.z += (rt.laneGoal[2] - value.z) * ease;
    }

    function sound(name, x) {
        const bus = window.AuraChatActivity, half = window.innerWidth / Math.max(1, window.innerHeight) / 2;
        if (bus && runtime && !runtime.still) bus.emit('scene:' + name, { pan: clamp((x || 0) / half, -0.8, 0.8) });
    }
    const hear = (rt, name, point) => sound(name, rt.world.project(point).x);

    /* ── What the chat sets off ──────────────────────────────────────────────── */
    function rest(rt) { rt.world.fires.forEach((f, i) => { f.goal = REST.includes(i) ? 0.85 : 0; }); }
    function light(rt) {
        const { world } = rt, next = NEXT.find(i => world.fires[i].goal === 0 && !world.flights.some(f => f.fire === i));
        if (next === undefined) { rt.joy = Math.max(rt.joy, 0.5); return; }
        world.fly(next, rt.sphere.core.getWorldPosition(rt.spot), world.flights.length * 0.22);
        hear(rt, 'ember', rt.spot);
    }
    function activity(event) {
        const rt = runtime, detail = event.detail || {}, type = detail.type;
        if (!rt || !rt.ready || !type || rt.still) return;
        if (type !== 'idle') rt.quiet = 0;
        if (type === 'sent') {
            rest(rt); rt.cheer = 0; rt.pulse = 1;
            rt.world.beam(rt.sphere.tip()); rt.world.rouse(6, rt.sphere.root.position);
            hear(rt, 'lens', rt.sphere.root.position); hear(rt, 'ravens', rt.sphere.root.position);
        } else if (type === 'busy' || type === 'start') { rt.busy = true; rt.alarmGoal = 0; if (type === 'start') hear(rt, 'rings', rt.sphere.root.position); }
        else if (type === 'received' || (type === 'done' && rt.now - rt.flashed > 6)) diamond(rt, type === 'received' ? 1 : 0.7);
        else if (type === 'error') erupt(rt);
        else if (type === 'idle') rt.busy = false;
    }
    function diamond(rt, power) {
        rt.flashAge = 0; rt.flashed = rt.now; rt.flashPower = power; rt.cheer = 4.2; rt.joy = power; rt.alarmGoal = 0;
        const pool = rt.world.fires[5].at; rt.world.ripple(pool.x + 2, pool.z, power);
        sound('diamond', rt.view.sun[0]);
    }
    function erupt(rt) {
        rt.busy = false; rt.cheer = 0; rt.burst = 0; rt.alarmGoal = 1; rt.calmAt = rt.now + 9; rt.jolt = 1.5; rt.gustGoal = 1;
        rt.world.ripple(8, -40, 0.9);
        sound('eruption', rt.view.sun[0]);
    }
    /* Every tool the agent takes up lights a bowl; one that fails blows it out again. */
    function tool(payload) {
        const rt = runtime;
        if (!rt || !rt.ready || rt.still) return;
        const state = String(payload && payload.state || '').toLowerCase();
        if (typeof isCurrentSession === 'function' && !isCurrentSession(payload)) return;
        rt.quiet = 0;
        if (state === 'started') light(rt);
        else if (state === 'failed' || state === 'blocked') {
            const { fires, flights } = rt.world, lit = [...NEXT].reverse().find(i => fires[i].goal > 0);
            if (flights.length) flights.pop();
            else if (lit !== undefined) { fires[lit].goal = 0; hear(rt, 'hiss', fires[lit].at); }
            rt.jolt = 0.5; rt.gust = Math.max(rt.gust, 0.5);
        }
    }

    /* ── One moment later ────────────────────────────────────────────────────── */
    const ease = (from, to, rate, dt) => from + (to - from) * Math.min(1, dt * rate);
    function step(rt, dt) {
        const now = rt.now += dt, { world, sphere } = rt;
        if (now > rt.lightAt) { rt.lightAt = now + 1; rt.light = AuraDarkSunSky.hour(rt.clock !== null ? rt.clock : clockOf(new Date())); }
        const hour = rt.light;
        rt.quiet = rt.busy ? 0 : rt.quiet + dt;
        if (now > rt.calmAt) { rt.alarmGoal = 0; rt.gustGoal = 0; rt.calmAt = Infinity; }
        rt.alarm = ease(rt.alarm, rt.alarmGoal, rt.alarmGoal > rt.alarm ? 1.5 : 0.35, dt);
        rt.gust = ease(rt.gust, rt.gustGoal + rt.busyShare * 0.12, 0.7, dt);
        rt.burst = Math.min(1, rt.burst + dt / 6.5);
        rt.flashAge += dt;
        rt.flash = rt.flashAge < 0.22 ? rt.flashPower * Math.pow(rt.flashAge / 0.22, 2) : rt.flashPower * Math.exp(-(rt.flashAge - 0.22) * 1.35) * clamp((4.5 - rt.flashAge) / 1.5, 0, 1);
        rt.cheer = Math.max(0, rt.cheer - dt); rt.joy = ease(rt.joy, 0, 0.45, dt); rt.pulse = ease(rt.pulse, 0, 0.6, dt);
        rt.busyShare = ease(rt.busyShare, rt.busy ? 1 : 0, rt.busy ? 0.9 : 0.6, dt);
        rt.align = ease(rt.align, rt.cheer > 0 ? 1 : 0, rt.cheer > 0 ? 2.6 : 0.7, dt);
        rt.typing = ease(rt.typing, now - rt.typedAt < 1.6 ? 1 : 0, 2.5, dt);
        if (rt.quiet > 45 && !rt.rested) { rest(rt); rt.rested = true; } else if (rt.quiet < 1) rt.rested = false;
        rt.px = ease(rt.px, pointer.x, 1.4, dt); rt.py = ease(rt.py, pointer.y, 1.4, dt);
        const sway = 1 - rt.view.tall * 0.6;
        world.look((Math.sin(now * 0.067) * 0.16 + rt.px * 0.30) * sway, Math.sin(now * 0.051) * 0.05 + rt.py * 0.10);

        // The tube looks at the sun, or at the pointer while it moves.
        const span = 2 * world.book.half, aspect = window.innerWidth / Math.max(1, window.innerHeight), hand = rt.clocked() - pointer.at < 2.6;
        if (hand) rt.target.set((rt.px * aspect / 2 / rt.view.zoom + rt.view.shift) * span, (rt.py / 2 / rt.view.zoom + 0.5 - world.book.horizon) * span, -1).multiplyScalar(26).add(rt.lens).sub(sphere.root.position);
        // Aimed as the viewer sees it: turned into the picture, the tube would vanish behind the rings.
        // On a phone the sun stands right behind them: there it points to where the sun is seen.
        else {
            const sun = world.sun(), at = sphere.root.position, deep = (at.z - 2) / sun.z;
            rt.target.set(sun.x, sun.y, sun.z * 0.36).normalize().lerp(rt.spot.copy(sun).multiplyScalar(deep).add(rt.lens).sub(at).normalize(), rt.view.tall);
        }
        sphere.update(dt, now, { target: rt.target, busy: rt.busyShare, align: rt.align, warmth: Math.max(rt.typing, rt.pulse * 0.6), jolt: rt.jolt }); rt.jolt = 0;

        world.update(dt, now, { ...hour, high: Math.min(hour.high, 0.5 + 0.5 / rt.view.zoom - 0.15) + 0.012 * rt.view.tall }, { alarm: rt.alarm, burst: rt.burst, flash: rt.flash, joy: rt.joy, gust: rt.gust, ash: clamp(rt.alarm * 1.3, 0, 1), pulse: rt.pulse, sphere: sphere.heat.value, onLit: rt.onLit });
        lamps(rt, hour);
        quietHours(rt, hour);
        const at = world.project(world.bead().multiplyScalar(500)), u = rt.post.uniforms;
        u.uAlarm.value = rt.alarm; u.uFlash.value = rt.flash; u.uSunAt.value.set(0.5 + at.x / aspect, 0.5 + at.y);
        u.uExposure.value = 1 + 0.10 * (hour.aurora || 0);
        lane(rt, now, dt);
    }
    /* Light on the bronze. */
    function lamps(rt, hour) {
        const { key, warm } = rt, boost = (1 + rt.flash * 5) * (1 - rt.alarm * 0.3);
        key.position.copy(rt.world.sun()).multiplyScalar(14).add(rt.sphere.root.position); key.target.position.copy(rt.sphere.root.position);
        key.color.setRGB(...hour.key).lerp(rt.red, rt.alarm * 0.75); key.intensity = 3.4 * boost;
        warm.forEach((lamp, i) => { const f = rt.world.fires[i]; lamp.position.copy(f.at).setY(f.at.y + 0.9); lamp.color.setRGB(1, 0.42, 0.13); lamp.intensity = 5 * f.light.x; });
        rt.sphere.metal.envMapIntensity = 1.15 * (1 + rt.flash * 1.4);
    }
    /* Small things that happen while nobody writes. */
    function quietHours(rt, hour) {
        const c = rt.world.comet;
        if (rt.comet >= 0) {
            rt.comet += rt.dt / 7; const k = rt.comet; c.x = rt.cometAt[0] - 0.34 * k; c.y = rt.cometAt[1] - 0.147 * k; c.w = Math.sin(Math.PI * clamp(k, 0, 1)) * 0.9;
            if (k >= 1) { rt.comet = -1; c.w = 0; }
        }
        if (rt.now < rt.nextGuest) return;
        rt.nextGuest = rt.now + between(26, 60);
        if (rt.quiet < 12) return;
        const pick = Math.random();
        if (pick < 0.36 && hour.stars > 0.25) comet(rt);
        else if (pick < 0.75) { rt.world.pass(3 + Math.floor(Math.random() * 3)); sound('ravens', 0.5); }
        else { rt.world.ripple(between(0, 14), -between(30, 60), 0.6); sound('lava', 0.2); }
    }
    function comet(rt) { rt.comet = 0; rt.cometAt = [(rt.view.shift + between(0.05, 0.35) * (1 - rt.view.tall)) * 2 * rt.world.book.half, between(0.23, 0.33)]; sound('comet', 0.2); }

    function draw(rt, to) {
        const { renderer } = rt;
        renderer.autoClear = false; renderer.info.reset();
        renderer.shadowMap.needsUpdate = rt.frames++ % LADDER[rt.level].shadow === 0;
        // The bronze mirrors the sky of this hour.
        const mood = [Math.round((rt.light.at) * 6), Math.round(rt.alarm * 5)].join();
        if (mood !== rt.mood) { rt.mood = mood; const old = rt.environment; rt.environment = rt.world.environment(); rt.sphere.metal.envMap = rt.environment.texture; if (old) old.dispose(); }
        renderer.setClearColor(0x000000, 1);
        rt.world.draw(rt.post.target);
        rt.post.render(to);
    }
    /* Without motion: one composed picture, painted again when the window, the chat column or the hour changes. */
    function compose(rt) {
        rt.lightAt = 0; rt.laneAt = 0; rt.now = 40; step(rt, 0.0001);
        rt.post.uniforms.uLane.value.fromArray(rt.laneGoal);
        rt.world.fires.forEach(f => { f.lit = f.goal; }); step(rt, 0.0001);
        rt.frames = 0; draw(rt);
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
        const slow = ms === null ? average > budget * 1.35 : ms > budget * 0.85, easy = ms !== null && ms < budget * 0.36;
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
        rt.last = time; rt.dt = Math.min(0.05, since / 1000);
        step(rt, rt.dt);
        rt.timer.begin(); draw(rt); rt.timer.end();
        regulate(rt, rt.timer.read(), since);
    }
    function pause() {
        if (!runtime) return;
        if (runtime.raf) cancelAnimationFrame(runtime.raf);
        clearInterval(runtime.watch);
        runtime.raf = runtime.watch = 0;
    }

    function release(rt) {
        [rt.world, rt.post, rt.environment, rt.key && rt.key.shadow, ...rt.textures].forEach(one => { if (one) one.dispose(); });
        rt.renderer.dispose(); rt.renderer.forceContextLoss(); rt.canvas.remove();
    }
    function stop() {
        const rt = runtime;
        if (!rt) return;
        pause();
        runtime = null;
        if (window.AuraSSE && window.AuraSSE.off) window.AuraSSE.off('agent_action', tool);
        rt.canvas.removeEventListener('webglcontextlost', rt.onLost);
        rt.canvas.removeEventListener('webglcontextrestored', rt.onRestored);
        // While parts are still being built, build() clears up after the running step.
        if (rt.ready || rt.settled) release(rt);
        else rt.canvas.remove();
    }

    async function file(path, kind) {
        const answer = await fetch(asset(PATH + path));
        if (!answer.ok) throw new Error(path + ' ' + answer.status);
        return answer[kind]();
    }
    /* Decoded away from the page's own thread. */
    async function picture(rt, blob, options) {
        const bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), map = new THREE.Texture(bitmap);
        Object.assign(map, { flipY: false, needsUpdate: true }, options);
        rt.textures.push(map);
        map.addEventListener('dispose', () => bitmap.close());
        return map;
    }
    const MIP = () => ({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });

    /* Nothing is shown before every picture and shader is ready: until then the still picture stays. */
    async function build(rt) {
        const alive = () => { if (runtime !== rt || rt.lost) throw rt; }, breath = () => new Promise(done => setTimeout(done, 0)).then(alive), { renderer } = rt;
        const size = window.innerHeight * Math.min(window.devicePixelRatio || 1, 1.5) > 1300 ? 'l' : 'm', T = THREE, around = { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, anisotropy: 16, ...MIP() };
        const load = async (name, options) => picture(rt, await file(name + '.webp', 'blob'), options);
        const [book, relief, lights, corona, lines, clouds, crust, crustRelief, base, bronzeRelief, surface, glow] = await Promise.all([
            file('coast.json', 'json'), file('relief.bin', 'arrayBuffer'), file('lights-' + size + '.bin', 'arrayBuffer'),
            load('corona', { wrapS: T.RepeatWrapping, anisotropy: 4, ...MIP() }), load('corona-lines', { wrapS: T.RepeatWrapping, ...MIP() }), load('clouds', { ...around, anisotropy: 4 }), load('crust', around), load('crust-relief', around),
            load('bronze', { ...around, anisotropy: 8, colorSpace: T.SRGBColorSpace }), load('bronze-relief', { ...around, anisotropy: 8 }), load('bronze-surface', { ...around, anisotropy: 8 }), load('bronze-glow', { ...around, anisotropy: 8 })
        ]);
        alive();
        const parts = {};
        await Promise.all(Object.entries(book.files[size]).flatMap(([layer, channels]) => Object.entries(channels).map(async ([name, [at, length]]) => {
            (parts[layer] || (parts[layer] = {}))[name] = await picture(rt, new Blob([new Uint8Array(lights, at, length)], { type: 'image/webp' }), name === 'tint' ? MIP() : { generateMipmaps: false, minFilter: T.LinearFilter });
        })));
        alive();
        for (const map of [corona, crust, crustRelief, base, bronzeRelief, surface]) { renderer.initTexture(map); await breath(); }
        const world = rt.world = AuraDarkSunWorld.create(renderer, { book, relief, lights: parts, maps: { corona, lines, clouds, crust, crustRelief } });
        await breath();
        const s = book.sphere, sphere = rt.sphere = AuraDarkSunSphere.create({ maps: { base, relief: bronzeRelief, surface, glow }, environment: null, sky: world.sky, time: world.time, at: [s.x, s.z - 0.2, -s.y], radius: s.r });
        world.host(sphere);
        const key = rt.key = new T.DirectionalLight(0xffffff, 1), cam = key.shadow.camera;
        key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.radius = 3; Object.assign(cam, { left: -4, right: 4, top: 4, bottom: -4, near: 2, far: 30 }); cam.updateProjectionMatrix();
        rt.warm = [0, 1].map(() => new T.PointLight(0xffffff, 1, 30, 2));
        world.scene.add(key, key.target, ...rt.warm);
        rt.post = AuraGalaxyPost.create(renderer, { composite: COMPOSITE, uniforms: { uAlarm: { value: 0 }, uFlash: { value: 0 }, uSunAt: { value: new T.Vector2(0.8, 0.8) } }, knee: [0.95, 3.2], glow: 0.30 });
        rt.view = layout(window.innerWidth / Math.max(1, window.innerHeight));
        rt.light = AuraDarkSunSky.hour(clockOf(new Date()));
        rest(rt); world.fires.forEach(f => { f.lit = f.goal; });
        rt.onLit = i => { hear(rt, 'ignite', world.fires[i].at); rt.joy = Math.max(rt.joy, 0.18); };
        world.view.radius = rt.view.radius; world.view.sun = rt.view.sun; world.update(0, 0, rt.light, { alarm: 0, burst: 1, flash: 0, joy: 0, gust: 0, ash: 0, pulse: 0, sphere: 0.1 });
        rt.environment = world.environment(); sphere.metal.envMap = rt.environment.texture;
        await breath();
        await Promise.all([world.compile(rt.post.target), rt.post.compile()]);
        alive();
        rt.ready = true;
        const still = rt.still; rt.still = false; resize(); rt.still = still;
        lane(rt, 0, 1); rt.post.uniforms.uLane.value.fromArray(rt.laneGoal);
        step(rt, 0.016); renderer.setClearColor(0x000000, 1);
        await breath();
        rt.world.draw(rt.post.target);
        await breath();
        if (rt.still) compose(rt); else draw(rt);
        if (window.AuraSSE && window.AuraSSE.on) window.AuraSSE.on('agent_action', tool);
        rt.canvas.classList.add('is-ready');
        sync();
    }

    function start() {
        if (runtime || failed || !window.THREE || root.dataset.theme !== THEME || document.hidden) return;
        const canvas = document.createElement('canvas');
        canvas.id = 'dark-sun-scene';
        canvas.setAttribute('aria-hidden', 'true');
        let renderer;
        try { renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: motion.matches }); } catch (_) { failed = true; return; }
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace;     // the composite writes sRGB itself
        renderer.info.autoReset = false;
        renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
        const best = window.innerWidth < 768 ? 1 : 0, begun = performance.now();
        const rt = {
            canvas, renderer, textures: [], best, level: best + 1, ready: false, lost: false, raf: 0, watch: 0, last: 0, frames: 0, dt: 0.016, still: motion.matches,
            now: 0, clock: null, light: null, lightAt: 0, laneAt: 0, laneGoal: [0.25, 0.75, 0.16], seen: clockOf(new Date()), clocked: () => (performance.now() - begun) / 1000,
            busy: false, busyShare: 0, alarm: 0, alarmGoal: 0, calmAt: Infinity, burst: 1, flash: 0, flashAge: 99, flashPower: 1, flashed: -99, cheer: 0, joy: 0, align: 0, pulse: 0, gust: 0, gustGoal: 0, jolt: 0, typing: 0, typedAt: -9,
            quiet: 0, rested: true, nextGuest: 14, comet: -1, cometAt: [0, 0], px: 0, py: 0, mood: '', target: new THREE.Vector3(0.4, 0.4, -1), lens: new THREE.Vector3(0, 4.6, 0), spot: new THREE.Vector3(), red: new THREE.Color(1.2, 0.2, 0.07),
            stats: { time: -1500, frames: 0, gpu: 0, gpuFrames: 0, good: 0 }, timer: timer(renderer.getContext())
        };
        pointer.at = -99;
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
            console.warn('[AuraGo] Dark Sun scene unavailable, showing the still picture', error);
            stop();
            failed = true;
        });
    }

    function sync() {
        if (root.dataset.theme !== THEME) { stop(); failed = false; return; }
        if (runtime && runtime.still !== motion.matches) stop();
        if (document.hidden) { pause(); return; }
        if (!runtime) { start(); return; }
        const rt = runtime;
        if (!rt.ready || rt.lost) return;
        if (rt.still) {
            if (!rt.watch) rt.watch = setInterval(() => { const before = rt.laneGoal.join(); rt.laneAt = 0; lane(rt, rt.now, 0); if (before !== rt.laneGoal.join() || Math.abs(clockOf(new Date()) - rt.seen) > 0.15) { rt.seen = clockOf(new Date()); compose(rt); } }, 1500);
        } else if (!rt.raf) { rt.last = performance.now(); rt.raf = requestAnimationFrame(frame); }
    }

    function updatePoster() {
        const size = window.innerWidth < window.innerHeight ? 'tall' : 'wide', now = clockOf(new Date());
        root.style.setProperty('--umbra-poster', 'url("' + asset(PATH + 'poster-' + (now > 20.5 || now < 5 ? 'night' : 'day') + '-' + size + '.webp') + '")');
    }

    /* For tests and for making the still pictures: advances the scene by hand and tells its state. */
    function debug(options) {
        const rt = runtime;
        if (!rt || !rt.ready) return null;
        if (options) {
            pause();
            if (options.level !== undefined) { rt.level = options.level; resize(); }
            if (options.clock !== undefined) { rt.clock = options.clock; rt.lightAt = 0; }
            if (options.chat) activity({ detail: { type: options.chat } });
            if (options.tool) tool({ state: options.tool });
            if (options.typing) rt.typedAt = rt.now;
            if (options.guest === 'comet') comet(rt);
            if (options.guest === 'ravens') rt.world.pass(5);
            if (options.lane !== undefined) { rt.laneAt = Infinity; rt.laneGoal[2] = rt.post.uniforms.uLane.value.z = options.lane; }
            for (let left = options.seconds || 0; left > 0; left -= 0.033) { rt.dt = Math.min(left, 0.033); step(rt, rt.dt); }
            rt.frames = 0;
            draw(rt);
        }
        return { level: rt.level, gpuMs: rt.gpuMs, still: rt.still, hour: rt.light && rt.light.at, busy: rt.busy, alarm: rt.alarm, flash: rt.flash, align: rt.align, speed: rt.sphere.state.speed, lit: rt.world.fires.map(f => +f.goal.toFixed(2)), sparks: rt.world.flights.length,
            ravens: rt.world.birds(), calls: rt.renderer.info.render.calls, triangles: rt.renderer.info.render.triangles };
    }

    window.AuraGoDarkSun = { start, stop, sync, debug };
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
        if (root.dataset.theme !== THEME || motion.matches) return;
        pointer.x = (event.clientX / Math.max(1, window.innerWidth) - 0.5) * 2; pointer.y = (0.5 - event.clientY / Math.max(1, window.innerHeight)) * 2;
        if (runtime) pointer.at = runtime.clocked();
    }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.x = 0; pointer.y = 0; }, { passive: true });
    if (motion.addEventListener) motion.addEventListener('change', sync);
    else if (motion.addListener) motion.addListener(sync);
    sync();
})();
