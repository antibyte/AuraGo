/* StarTrader view3d: the public 3D View: renderer, quality tiers and governor, resize, context loss, floating origin, pick and project. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TIER_NAMES = ['low', 'medium', 'high', 'ultra'];
    const STEP = 1 / 60;
    const PART_NAMES = ['sky', 'planets', 'wonders', 'ships', 'particles', 'fx', 'post', 'hyper', 'cameras'];
    const OPTIONAL = { wonders: () => ST.view3dWonders || null };   // the picture is complete without them
    const DEFAULT_PALETTE = { a: '#3a5a8a', b: '#c8742e', c: '#ffd9a0', sky: '#050814' };

    /* K.0 rule 11: one row per key, one column per tier (low, medium, high, ultra); every row is read by a part (draw-call and
       triangle budgets are not rows: the governor steers by measured frame time). msaa stays 0 in every tier: a multisampled
       half-float composer target showed black pictures on every third frame in the real browser; ultra gets its edges from
       SMAA at a pixel ratio of 2. */
    const ROWS = {
        dpr: [1, 1.25, 1.5, 2], post: [false, true, true, true], bloom: ['off', 'half', 'full', 'full'],
        aa: ['none', 'fxaa', 'smaa', 'smaa'], msaa: [0, 0, 0, 0], skyFace: [384, 512, 1024, 1024],
        env: [false, true, true, true], stars: [1500, 3000, 5000, 8000], twinkle: [false, false, true, true],
        planetTex: [512, 1024, 2048, 2048], planetSeg: [32, 48, 64, 96], clouds: ['nearest', 'all', 'all', 'all'], atmosphere: ['nearest', 'all', 'all', 'all'],
        flare: [false, true, true, true], particles: [600, 1500, 3000, 5000], fxScale: [0.4, 0.7, 1.0, 1.3],
        bolts: [128, 256, 512, 512], trailPoints: [0, 16, 24, 32], beltRocks: [150, 400, 800, 1200],
        beltDust: [1500, 3000, 5000, 8000], rockSpin: [false, true, true, true], flashLights: [0, 1, 2, 2],
        shipsFull: [8, 14, 24, 40], shields: [4, 8, 12, 16],
        planetOct: [0, 1, 2, 3], starOct: [0, 1, 2, 2], beltSheets: [1, 2, 3, 3]
    };
    const QUALITY = (function () {
        const table = {};
        TIER_NAMES.forEach((name, i) => {
            const row = {};
            Object.keys(ROWS).forEach((k) => { row[k] = ROWS[k][i]; });
            table[name] = Object.freeze(row);
        });
        return Object.freeze(table);
    })();

    const math = {
        toScene(x, y, ox, oy) { return [x - ox, 0, -(y - oy)]; },
        rotY(heading) { return heading + Math.PI / 2; },
        hullScale(radius, modelLength) { return modelLength > 0 ? (2 * radius) / modelLength : 1; },
        chase(radius, speed, cruise) {
            const dist = (3.3 * radius + 22) * (cruise ? 1.25 : 1);
            return { dist, height: 0.32 * dist + 6, ahead: 2 * radius + Math.min(220, 0.35 * speed) };
        },
        interp(x, vx, alpha) { return x - vx * STEP * (1 - alpha); }
    };

    function T3() { return root.AuraDriftThree || null; }

    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function validTier(q) { return TIER_NAMES.indexOf(q) >= 0; }
    function nowMs() { return root.performance && root.performance.now ? root.performance.now() : 0; }
    function readSettings(s) {
        try { return (typeof s === 'function' ? s() : s) || {}; } catch (_) { return {}; }
    }

    /* True when the context is a software rasteriser (SwiftShader, llvmpipe, the Windows basic driver). The names come from the debug
       extension when the browser offers it; the plain renderer and vendor strings are asked as well. */
    function softwareGl(gl) {
        const names = [];
        try {
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            if (ext) { names.push(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)); }
            names.push(gl.getParameter(gl.RENDERER), gl.getParameter(gl.VENDOR));
        } catch (_) { /* what was read is judged */ }
        const name = names.map((n) => String(n || '')).join(' ');
        return /swiftshader|llvmpipe|software/i.test(name) || /basic render/i.test(name);
    }

    /* What this browser can do for the 3D view, asked once with a canvas of its own: { webgl2, software, ok, reason }.
       reason is '' (3D is possible), 'webgl2' (no WebGL 2 context), 'software' (only a software rasteriser) or 'unsupported'
       (no three.js or no page). The settings screen reads it to say why 3D is not offered. */
    let probeCache = null;
    function probe() {
        if (probeCache) return probeCache;
        const out = { webgl2: false, software: false, ok: false, reason: 'unsupported' };
        try {
            if (T3() && root.document && typeof T3().WebGLRenderer === 'function') {
                const c = root.document.createElement('canvas');
                const gl = c.getContext('webgl2');
                out.reason = 'webgl2';
                if (gl) {
                    out.webgl2 = true;
                    out.software = softwareGl(gl);
                    out.reason = out.software ? 'software' : '';
                    out.ok = !out.software;
                    const lose = gl.getExtension ? gl.getExtension('WEBGL_lose_context') : null;
                    if (lose) lose.loseContext();
                }
            }
        } catch (_) { out.ok = false; }
        probeCache = Object.freeze(out);
        return probeCache;
    }
    /* WebGL 2 is needed (three.js has no WebGL 1 path); a software rasteriser is a separate reason. */
    function supported() { return probe().webgl2; }

    function fail(reason) { api.lastFailure = reason; return null; }

    /* Decision H1: a device that is too slow for 3D even at the lowest tier (a software renderer that hides its name). The meter is
       fed one frame gap in seconds at a time; it answers true exactly once, when the mean gap over a window of `window` seconds is
       above `limit`. The first `grace` seconds after reset() do not count, nor do frames at a higher tier, frames while set-up work is
       pending, or frames while the view is inactive (those also restart the window). */
    function slowMeter(o) {
        o = o || {};
        const limit = o.limit > 0 ? o.limit : 0.08;
        const span = o.window > 0 ? o.window : 4;
        const grace = o.grace >= 0 ? o.grace : 5;
        let age = 0, acc = 0, time = 0, n = 0, fired = false;
        function clear() { acc = 0; time = 0; n = 0; }
        return {
            reset() { age = 0; clear(); },
            tick(dt, st) {
                if (fired || !(dt > 0)) return false;
                if (!st || !st.active) { clear(); return false; }
                age += dt;
                if (age < grace || !st.lowest || st.busy) { clear(); return false; }
                acc += dt; time += dt; n++;
                if (time < span) return false;
                const slow = acc / n > limit;
                clear();
                if (slow) fired = true;
                return slow;
            }
        };
    }

    /* three.js warns when forceContextLoss finds no WEBGL_lose_context: ask the context first and skip a lost one. */
    function loseContext(r) {
        try {
            const g = r && typeof r.getContext === 'function' ? r.getContext() : null;
            if (!g || (typeof g.isContextLost === 'function' && g.isContextLost())) return;
            if (!(typeof g.getExtension === 'function' && g.getExtension('WEBGL_lose_context'))) return;
            r.forceContextLoss();
        } catch (_) { /* context already gone */ }
    }

    // Nearby dust is fixed in world space. The exposure streaks in the direction
    // of actual motion even while the ship is skidding across its own heading.
    function flightField(K) {
        const T = K.T, own = K.own;
        const root = new T.Group();
        K.near.scene.add(root);
        let gone = false, requested = false, template = null, lastHit = -10;
        own({ dispose() { gone = true; root.removeFromParent(); } });
        const wheels = [];
        const ring = own(new T.RingGeometry(81, 100, 64));
        const glow = own(new T.PlaneGeometry(320, 320));
        const screen = own(new T.PlaneGeometry(1000, 170));
        const basic = own(new T.MeshBasicMaterial({ color: 0xffaa52, side: T.DoubleSide }));
        const vertexShader = 'varying vec2 v; void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
        function light(geo, frag) {
            const mat = own(new T.ShaderMaterial({
                side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
                uniforms: { t: { value: 0 }, power: { value: 0 } }, vertexShader,
                fragmentShader: 'varying vec2 v; uniform float t; uniform float power; void main(){' + frag + '}'
            }));
            return new T.Mesh(geo, mat);
        }
        const wave = light(screen, `
            float y=v.y+0.07*sin(10.*v.x+t*2.)+.05*cos(21.*v.x-t);
            float ridge=exp(-abs(y)*16.);
            float a=sin(42.*v.x+sin(t+y*3.)*4.)+.4*sin(109.*v.x+y*11.+t);
            float veil=exp(-abs(y)*3.)*(.46+.28*a);
            float edge=(1.-smoothstep(.72,1.,abs(v.x)))*(1.-smoothstep(.65,1.,abs(v.y)));
            vec3 c=vec3(1.,.26,.045)*ridge+vec3(.76,.11,.34)*veil;
            gl_FragColor=vec4(c,edge*.84);
        `);
        root.add(wave);
        function addWheel() {
            const frame = new T.Group();
            const stand = new T.Mesh(ring, basic);
            const corona = light(glow, `
                float r=length(v);
                float phi=atan(v.y,v.x);
                float rim=exp(-abs(r-.506)*24.);
                float field=exp(-abs(r-.51)*8.);
                float rays=pow(max(0.,cos(phi*8.+t)),14.);
                float arc=step(.24,fract((phi/6.283185+.5)*32.-t*.8));
                float scan=(1.-smoothstep(.40,.49,r))*(.5+.5*cos(r*64.-t*3.));
                vec3 c=power<0.?vec3(.14,1.,.38):vec3(.08,.77,1.);
                gl_FragColor=vec4(.45*c*(rim*.96+field*(.12+rays*.38)+scan*max(0.,power)*.12+
                    exp(-abs(r-.438)*260.)*arc),.45+.50*abs(power));
            `);
            frame.add(stand, corona);
            root.add(frame);
            const wheel = { frame, stand, corona };
            wheels.push(wheel);
            if (template) attach(wheel);
        }
        function attach(wheel) {
            wheel.stand.visible = false;
            wheel.frame.add(template.clone(true)); // cached geometry/materials belong to ST.models
        }
        const n = 640, pos = new Float32Array(6 * n), seeds = new Float32Array(3 * n);
        const rng = ST.rng.stream('janus', 'exposure');
        for (let i = 0; i < seeds.length; i++) seeds[i] = rng.next() * 550;
        const buffer = own(new T.BufferGeometry());
        buffer.setAttribute('position', new T.BufferAttribute(pos, 3));
        const tint = own(new T.LineBasicMaterial({
            color: 0xbedfff, transparent: true, blending: T.AdditiveBlending, depthWrite: false
        }));
        const dust = new T.LineSegments(buffer, tint);
        dust.frustumCulled = false;
        root.add(dust);
        function wrap(x) { return x - Math.floor(x / 550) * 550 - 275; }
        function expose(p) {
            const speed = p && Math.hypot(p.vx, p.vy);
            dust.visible = !!p && !K.opts.reducedMotion && speed > 8;
            if (!dust.visible) return;
            const count = K.tier === 'low' ? 200 : n;
            const sec = Math.min(.035, 28 / speed);
            for (let i = 0; i < count; i++) {
                const j = i * 6, k = 3 * i;
                pos[j] = wrap(seeds[k] - K.origin.x);
                pos[j + 1] = pos[j + 4] = seeds[k + 1] - 275;
                pos[j + 2] = wrap(seeds[k + 2] + K.origin.y);
                pos[j + 3] = pos[j] - p.vx * sec;
                pos[j + 5] = pos[j + 2] + p.vy * sec;
            }
            tint.opacity = Math.min(.48, speed / 450);
            buffer.setDrawRange(0, count * 2);
            buffer.attributes.position.needsUpdate = true;
        }
        return function updateField(sim, p) {
            expose(p);
            const lane = sim && sim.janus;
            if (lane && !requested && ST.models && ST.models.relay) {
                requested = true;
                ST.models.relay().then((scene) => {
                    if (gone || !scene) return;
                    template = scene;
                    wheels.forEach(attach);
                });
            }
            const time = K.opts.reducedMotion ? 0 : K.time;
            const gates = lane ? lane.gates : [];
            while (wheels.length < gates.length) addWheel();
            wheels.forEach((w, i) => {
                const g = gates[i];
                w.frame.visible = !!g && Math.hypot(g.x - K.origin.x, g.y - K.origin.y) < 5000;
                if (!w.frame.visible) return;
                K.toScene(g.x, g.y, w.frame.position);
                w.frame.rotation.set(0, g.heading + Math.PI / 2, time * .055 + i * .3, 'YXZ');
                w.corona.material.uniforms.t.value = time;
                w.corona.material.uniforms.power.value = i < lane.next ? -1 : lane.active && i === lane.next ? 1 : .15;
            });
            wave.visible = !!(lane && lane.active);
            if (!wave.visible) return;
            K.toScene(lane.x + lane.ux * lane.front, lane.y + lane.uy * lane.front, wave.position);
            wave.rotation.y = Math.atan2(lane.uy, lane.ux) + Math.PI / 2;
            wave.material.uniforms.t.value = time;
            if (lastHit !== lane.impact && lane.impact > 0) { K.shake(.85); lastHit = lane.impact; }
        };
    }

    function create(opts) {
        opts = opts || {};
        const T = T3();
        api.lastFailure = '';
        if (!T || typeof T.WebGLRenderer !== 'function' || !root.document) return fail('unsupported');
        const P = ST.view3dParts || {};
        for (const n of PART_NAMES) if (!OPTIONAL[n] && (!P[n] || typeof P[n].create !== 'function')) return fail('parts');
        if (!P.fxShaders) return fail('parts');
        const host = opts.host || opts.parent || null;
        const settings = () => readSettings(opts.settings);
        const quality0 = settings().quality || 'auto';

        const canvas = root.document.createElement('canvas');
        canvas.className = 'stt-view-canvas stt-view3d';
        /* the marker overlay: target brackets, hostile ticks and edge arrows on a transparent 2D canvas above the picture (ST.viewMarks) */
        const marks = root.document.createElement('canvas');
        marks.className = 'stt-view-canvas stt-view-marks';
        if (typeof marks.setAttribute === 'function') marks.setAttribute('aria-hidden', 'true');
        let marksCtx = null;
        try { marksCtx = marks.getContext('2d'); } catch (_) { marksCtx = null; }
        let marksDirty = false;
        canvas.style.visibility = 'hidden';   // shown after the second drawn frame, so a half-compiled first picture is never seen
        let renderer = null;
        try {
            renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
        } catch (_) { return fail(probe().webgl2 ? 'renderer' : 'webgl2'); }
        const gl = renderer.getContext ? renderer.getContext() : null;
        if (!gl) { try { renderer.dispose(); } catch (_) { /* nothing to free */ } return fail('renderer'); }
        /* every quality setting is judged: an explicit tier on a software rasteriser would run at a few frames a second with the governor off */
        if (softwareGl(gl)) {
            try { renderer.dispose(); } catch (_) { /* already gone */ }
            loseContext(renderer);
            return fail('software');
        }
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.toneMapping = T.NeutralToneMapping;
        renderer.toneMappingExposure = 1.0;
        renderer.shadowMap.enabled = false;
        renderer.info.autoReset = false;
        renderer.autoClear = false;
        renderer.setClearColor('#05060a', 1);

        /* ---- state ---- */
        const owned = [];
        let tier = quality0 === 'auto' || !validTier(quality0) ? 'high' : quality0;
        let auto = quality0 === 'auto' || !validTier(quality0);
        let disposed = false;
        let lost = false;
        let sizeDirty = true;
        let token = 0;
        let spec = null;
        let sim = null;
        let alphaLast = 0;
        let damage = 0;
        let hyperActive = false;
        let hyperCancel = null;
        let sinceSet = 0;
        let drawn = 0;
        let fps = 60;
        let frameMs = 0;
        let calls = 0, triangles = 0, points = 0;
        const req = { w: 0, h: 0, dpr: 1 };
        const applied = { dpr: 1 };
        const gov = { acc: 0, samples: [], slow: 0, fast: 0, clock: 0, cool: 0, blocked: {}, back: {} };
        const meter = slowMeter();
        let lastRenderAt = 0;

        const far = { scene: new T.Scene(), camera: new T.PerspectiveCamera(55, 16 / 9, 50, 150000) };
        const near = { scene: new T.Scene(), camera: new T.PerspectiveCamera(55, 16 / 9, 0.3, 12000) };
        near.camera.position.set(0, 40, 90);
        far.camera.position.copy(near.camera.position);

        const parts = {};
        const turns = new Set();
        function turn() {
            if (disposed || typeof root.setTimeout !== 'function') return Promise.resolve();
            return new Promise((resolve) => {
                const rec = { id: 0, resolve };
                rec.id = root.setTimeout(() => { turns.delete(rec); resolve(); }, 0);
                turns.add(rec);
            });
        }
        const K = {
            T, renderer, canvas, far, near, q: QUALITY[tier], tier,
            opts: { grain: !!settings().grain, reducedMotion: false },
            seed: String(opts.seed || ''), system: null, galaxy: null, palette: Object.assign({}, DEFAULT_PALETTE),
            origin: { x: 0, y: 0 }, time: 0, dt: 0, size: { w: 0, h: 0, dpr: 1 }, sim: null, parts,
            own(obj) { owned.push(obj); return obj; },
            toScene(x, y, out, h) { return (out || new T.Vector3()).set(x - K.origin.x, h || 0, -(y - K.origin.y)); },
            entPos(id) { return parts.ships ? parts.ships.entPos(id) : null; },
            bodyPos(id) {
                const bodies = K.sim && K.sim.bodies ? K.sim.bodies : [];
                for (const b of bodies) if (b.id === id) return { x: b.x, y: b.y, r: b.r, kind: b.kind };
                return null;
            },
            spawn(kind, params) { if (parts.fx && parts.fx.spawn) parts.fx.spawn(kind, params); },
            /* 1 while the picture is drawn without the composer (a tier without post, or a composer that failed): shaders then encode sRGB themselves */
            srgb() {
                const p = parts.post;
                if (p && typeof p.enabled === 'boolean') return p.enabled ? 0 : 1;
                return K.q && K.q.post === false ? 1 : 0;
            },
            /* a turn of the event loop for long set-up work (resolved at once when the view is gone) */
            yieldNow() { return turn(); },
            shake(amount) { if (!K.opts.reducedMotion && parts.cameras && parts.cameras.shake) parts.cameras.shake(amount); }
        };
        function reducedNow() {
            let r = false;
            try { r = typeof opts.reduced === 'function' ? !!opts.reduced() : !!settings().reducedMotion; } catch (_) { r = false; }
            return r;
        }
        K.opts.reducedMotion = reducedNow();
        let field = null;

        /* A part the scene can do without: when it is missing or fails to start, the flight goes on in 3D without it. */
        function optionalPart(n) {
            const mod = OPTIONAL[n]();
            if (!mod || typeof mod.create !== 'function') return null;
            try { return mod.create(K) || null; } catch (err) {
                if (root.console) root.console.warn('StarTrader view3d: part failed', n, err);
                return null;
            }
        }

        function teardown() {
            turns.forEach((rec) => { if (typeof root.clearTimeout === 'function') root.clearTimeout(rec.id); rec.resolve(); });
            turns.clear();
            for (let i = PART_NAMES.length - 1; i >= 0; i--) {
                const part = parts[PART_NAMES[i]];
                if (part && part.dispose) { try { part.dispose(); } catch (_) { /* keep disposing */ } }
            }
            for (const o of owned) { try { if (o && o.dispose) o.dispose(); } catch (_) { /* keep disposing */ } }
            owned.length = 0;
            try { renderer.dispose(); } catch (_) { /* context already lost */ }
            if (!lost) loseContext(renderer);
            if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
            if (marks.parentNode) marks.parentNode.removeChild(marks);
        }

        if (host && host.appendChild) { host.appendChild(canvas); host.appendChild(marks); }
        if (ST.models && ST.models.acquire) { ST.models.acquire(); if (ST.models.load) ST.models.load(opts.signal); }
        try {
            for (const n of PART_NAMES) {
                if (OPTIONAL[n]) parts[n] = optionalPart(n);
                else parts[n] = n === 'hyper' ? P.hyper.create(K, parts.post) : P[n].create(K);
            }
        } catch (err) {
            if (root.console) root.console.warn('StarTrader view3d: part failed', err);
            teardown();
            if (ST.models && ST.models.release) ST.models.release();
            return fail('parts');
        }
        const post = parts.post;
        parts.cameras.attach(canvas);

        /* ---- size ---- */
        function effectiveDpr() { return Math.max(0.5, Math.min(req.dpr, K.q.dpr, 2)); }
        function resize(w, h, dpr) {
            if (disposed) return;
            req.w = Math.max(320, Math.floor(w) || 0);
            req.h = Math.max(240, Math.floor(h) || 0);
            if (!(w > 0) || !(h > 0)) { req.w = 0; req.h = 0; K.size.w = 0; K.size.h = 0; sizeDirty = true; return; }
            req.dpr = dpr > 0 ? dpr : 1;
            const eff = effectiveDpr();
            if (req.w !== K.size.w || req.h !== K.size.h || eff !== applied.dpr) sizeDirty = true;
            near.camera.aspect = far.camera.aspect = req.w / req.h;
            near.camera.updateProjectionMatrix();
            far.camera.updateProjectionMatrix();
            K.size.w = req.w; K.size.h = req.h;
        }
        function commitSize() {
            if (!sizeDirty) return;
            sizeDirty = false;
            applied.dpr = effectiveDpr();
            K.size.dpr = applied.dpr;
            post.resize(K.size.w, K.size.h, applied.dpr);
            renderer.setPixelRatio(applied.dpr);
            renderer.setSize(K.size.w, K.size.h, false);
            const md = Math.max(1, Math.min(req.dpr, 2));
            marks.width = Math.max(1, Math.round(K.size.w * md));
            marks.height = Math.max(1, Math.round(K.size.h * md));
            marksDirty = false;
        }

        /* ---- marks ---- */
        function clearMarks() {
            if (!marksCtx || marksDirty) return;
            marksCtx.setTransform(1, 0, 0, 1, 0, 0);
            marksCtx.clearRect(0, 0, marks.width, marks.height);
            marksDirty = true;
        }
        function drawMarks(frameSim) {
            const M = ST.viewMarks;
            const sm = frameSim;
            if (!marksCtx || !M || typeof M.drawAll !== 'function' || !sm || !sm.ents || hyperActive || drawn < 3 || lost || (sm.end && sm.end.kind === 'death')) { clearMarks(); return; }
            const W = K.size.w, H = K.size.h;
            marksCtx.setTransform(marks.width / W, 0, 0, marks.height / H, 0, 0);
            marksCtx.clearRect(0, 0, W, H);
            marksDirty = false;
            /* the player's own ship: edge markers never sit on it (a target behind the camera lands on the bottom edge) */
            try {
                let avoid = null;
                const me = parts.ships.entPos(sm.playerId);
                if (me) {
                    const q = project(me.x, me.y);
                    const pr = Math.max(me.r || 0, 1) * q.scale + 14;
                    if (q.visible) avoid = { x0: q.x - pr, x1: q.x + pr, y0: q.y - pr, y1: q.y + pr };
                }
                if (sm.janus && sm.janus.active && ST.propArt && ST.propArt.bearing) {
                    const gate = sm.janus.gates[sm.janus.next];
                    const q = project(gate.x, gate.y);
                    ST.propArt.bearing(marksCtx, sm, W, H, q.x, q.y, !q.visible);
                }
                const port = parts.cameras.port ? parts.cameras.port() : null;
                const pq = port ? project(port.x, port.y, bodyDepth(port)) : null;
                M.drawAll(marksCtx, {
                    avoid, still: K.opts.reducedMotion, deep: true,
                    land: port ? { id: port.id, x: port.x, y: port.y, r: port.r, sx: pq.x, sy: pq.y, rr: port.r * pq.scale, ahead: pq.visible } : null,
                    scaleAt: (x, y) => project(x, y).scale,
                    W, H, sim: sm, hud: M.hudZoom(settings()), t: opts.t, fmt: opts.fmt, from: [K.origin.x, K.origin.y],
                    pos: (e) => { const q = parts.ships.entPos(e.id); return q ? [q.x, q.y] : [e.x, e.y]; },
                    proj: (x, y, h) => {
                        const q = project(x, y, h || 0);
                        return { x: q.x, y: q.y, on: q.onScreen && q.x >= 8 && q.x <= W - 8 && q.y >= 8 && q.y <= H - 8 };
                    },
                    scale: (e) => { const q = parts.ships.entPos(e.id); const p = q ? project(q.x, q.y) : null; return p ? p.scale : 0; },
                    radius: (e) => { const q = parts.ships.entPos(e.id); if (q && q.r > 0) return q.r; const h = ST.hulls && ST.hulls.get ? ST.hulls.get(e.hull) : null; return h && h.radius > 0 ? h.radius : 20; }
                });
            } catch (err) { if (root.console) root.console.warn('StarTrader view3d: marks', err); }
        }

        /* ---- tiers ---- */
        function applyTier(name, explicit) {
            if (!validTier(name) || (name === tier && !explicit)) return;
            tier = name;
            K.tier = name;
            meter.reset();
            K.q = QUALITY[name];
            for (const n of PART_NAMES) {
                const part = parts[n];
                if (part && part.setTier) { try { part.setTier(K.q); } catch (err) { if (root.console) root.console.warn('StarTrader view3d: setTier', n, err); } }
            }
            if (K.size.w > 0 && !lost) { try { post.render(); } catch (_) { /* the real frame follows */ } }
            applied.dpr = effectiveDpr();
            sizeDirty = true;
            if (typeof opts.onTier === 'function') { try { opts.onTier(name); } catch (_) { /* callback only */ } }
        }
        function setQuality(q) {
            if (disposed) return;
            if (q === 'auto') {
                auto = true;
                gov.slow = 0; gov.fast = 0; gov.cool = 12;
                applyTier('high', true);
            } else if (validTier(q)) {
                auto = false;
                applyTier(q, true);
            } else return;
            if (spec) {
                const s = spec;
                const run = (part) => { try { return part && part.setSystem ? Promise.resolve(part.setSystem(s)) : null; } catch (_) { return null; } };
                run(parts.sky); run(parts.planets);
            }
        }
        function governor(dt) {
            if (!auto || dt <= 0) return;
            gov.clock += dt;
            gov.cool = Math.max(0, gov.cool - dt);
            gov.samples.push(dt);
            gov.acc += dt;
            if (gov.acc < 2) return;
            const list = gov.samples.slice().sort((a, b) => a - b);
            const avg = gov.acc / gov.samples.length;
            const p95 = list[Math.min(list.length - 1, Math.floor(list.length * 0.95))];
            gov.samples.length = 0; gov.acc = 0;
            const slow = avg > 0.022;
            const fast = avg < 0.0176 && p95 < 0.020;
            gov.slow = slow ? gov.slow + 1 : 0;
            gov.fast = fast ? gov.fast + 1 : 0;
            if (gov.cool > 0) return;
            const i = TIER_NAMES.indexOf(tier);
            if (gov.slow >= 2 && i > 0) {
                const left = tier;
                gov.back[left] = Math.min(960, (gov.back[left] || 30) * 2);
                gov.blocked[left] = gov.clock + gov.back[left];
                gov.slow = 0; gov.cool = 12;
                applyTier(TIER_NAMES[i - 1]);
            } else if (gov.fast >= 3 && i < TIER_NAMES.length - 1) {
                const up = TIER_NAMES[i + 1];
                gov.fast = 0;
                if ((gov.blocked[up] || 0) > gov.clock) return;
                gov.cool = 12;
                applyTier(up);
            }
        }

        /* ---- system ---- */
        function resolveGalaxy(world, s) {
            try {
                if (ST.world && ST.world.galaxy) return ST.world.galaxy(world);
                if (ST.galaxy && ST.galaxy.galaxy) return ST.galaxy.galaxy(world.seed, s.g);
            } catch (_) { /* palette falls back */ }
            return null;
        }
        function resolveSystem(world, s) {
            try {
                if (ST.galaxy && ST.galaxy.system) return ST.galaxy.system(world.seed, s.g, s.s);
                if (ST.world && ST.world.system) return ST.world.system(world);
            } catch (_) { /* systemless */ }
            return null;
        }
        /* The station model of a sim body by the one rule of every view (manifest.stations); the old three-way rule without it. */
        function stationPropOf(sb, system) {
            const list = system && system.bodies ? system.bodies : null;
            let body = null;
            if (list) for (let i = 0; i < list.length; i++) if (list[i].id === sb.id) { body = list[i]; break; }
            if (body && ST.propArt && typeof ST.propArt.stationProp === 'function') {
                try {
                    const id = ST.propArt.stationProp(body);
                    if (typeof id === 'string' && id) return id;
                } catch (_) { /* old rule below */ }
            }
            if (sb.kind === 'asteroid') return 'station-dock';
            return body && body.dock && body.dock.clan ? 'station-haven' : 'station-ring';
        }
        function propIds(s, system) {
            const ids = ['pod', 'missile', 'mine'];
            if (ST.propArt && typeof ST.propArt.buoys === 'function') ids.push('buoy');
            if ((s && s.ents ? s.ents : []).some((e) => e.flags && e.flags.derelict)) ids.push('derelict');
            for (const b of s && s.bodies ? s.bodies : []) {
                if (b.kind === 'gate') ids.push('gate');
                else if (b.kind === 'station' || b.kind === 'asteroid') {
                    const id = stationPropOf(b, system);
                    ids.push(id);
                    if (b.kind === 'asteroid' && id === 'station-dock') ids.push('asteroids');
                }
            }
            if (!(ST.propArt && typeof ST.propArt.stationProp === 'function') && s && s.info && s.info.haven) ids.push('station-haven');
            if (ids.indexOf('asteroids') < 0 && s && s.info && s.info.belt) ids.push('asteroids');
            return ids.filter((id, i) => ids.indexOf(id) === i);
        }
        function setSystem(next) {
            if (disposed || !next || !next.sim) return Promise.resolve();
            const my = ++token;
            const world = next.world || null;
            const s = next.sim;
            const galaxy = next.galaxy || (world ? resolveGalaxy(world, s) : null);
            const system = next.system || (world ? resolveSystem(world, s) : null);
            spec = { world, sim: s, galaxy, system, seed: world ? world.seed : K.seed };
            sim = s;
            K.sim = s;
            K.seed = String(opts.seed || (world && world.seed) || K.seed);
            K.system = system;
            K.galaxy = galaxy;
            K.palette = galaxy && galaxy.palette ? galaxy.palette : Object.assign({}, DEFAULT_PALETTE);
            sinceSet = 0;
            meter.reset();
            { const pe = (s.ents || []).find((e) => e.id === s.playerId); K.origin.x = pe ? pe.x : 0; K.origin.y = pe ? pe.y : 0; }
            parts.cameras.snap();
            const ids = [];
            for (const e of s.ents || []) { const k = 'ship:' + e.hull; if (ids.indexOf(k) < 0) ids.push(k); }
            propIds(s, system).forEach((id) => ids.push(id));
            if (ST.models && ST.models.preload) ST.models.preload(ids);
            /* the station rule needs the manifest: ask again for the station models once it is loaded */
            if (ST.models && ST.models.load && ST.models.preload && !(ST.models.manifest && ST.models.manifest())) {
                const again = ST.models.load();
                if (again && typeof again.then === 'function') again.then(() => { if (my === token && !disposed) ST.models.preload(propIds(s, system)); });
            }
            /* The parts are set up one after the other with a turn of the event loop between them, so that the loading card keeps moving
               (the nebula bake and the planet textures go on in slices of their own and are counted by pending()). */
            let held = false;
            if (drawn === 0) { gate++; held = true; gateUntil = nowMs() + GATE_MAX_MS; }
            const release = () => { if (held) { held = false; gate = Math.max(0, gate - 1); } };
            const fatal = { ships: 1, sky: 1, planets: 1 };
            const order = ['ships', 'fx', 'particles', 'sky', 'planets', 'wonders'];
            post.setGrade(K.palette, K.opts);
            const run = (i) => {
                if (my !== token || disposed) return Promise.resolve();
                if (i >= order.length) return Promise.resolve();
                const n = order[i];
                const part = parts[n];
                if (!part || !part.setSystem) return run(i + 1);
                const warn = (err) => { if (root.console) root.console.warn('StarTrader view3d: setSystem', n, err); if (fatal[n]) throw err; };
                let p;
                try { p = Promise.resolve(part.setSystem(spec)); } catch (err) {
                    if (fatal[n]) return Promise.reject(err);
                    warn(err);
                    p = Promise.resolve();
                }
                return p.catch(warn).then(() => turn()).then(() => run(i + 1));
            };
            return turn().then(() => run(0)).then(() => {
                if (my !== token || disposed) { release(); return; }
                post.setGrade(K.palette, K.opts);
                warmUp(my, release);
            }, (err) => { release(); throw err; });
        }

        /* Until the first picture the frames are not drawn while the set-up slices run and the programs of both scenes are linked in
           parallel with the page (compileAsync), for at most GATE_MAX_MS; pending() counts it. */
        const GATE_MAX_MS = 6000;
        let gate = 0;
        let gateUntil = 0;
        let warmed = false;
        function warmUp(my, release) {
            if (typeof renderer.compileAsync !== 'function' || typeof renderer.getRenderTarget !== 'function' || drawn > 0) { release(); return; }
            const link = (sc) => {
                if (my !== token || disposed || lost) return Promise.resolve();
                try {
                    const prev = renderer.getRenderTarget();
                    const target = post.target ? post.target() : null;
                    if (target) renderer.setRenderTarget(target);
                    let p = null;
                    try { p = renderer.compileAsync(sc.scene, sc.camera); } finally { renderer.setRenderTarget(prev); }
                    return Promise.resolve(p).catch(() => null);
                } catch (_) { return Promise.resolve(); }
            };
            const passes = (i) => {
                if (my !== token || disposed || lost || typeof post.warmPass !== 'function') return Promise.resolve();
                let more = false;
                try { more = post.warmPass(i); } catch (_) { more = false; }
                return more ? turn().then(() => passes(i + 1)) : Promise.resolve();
            };
            link(far).then(() => turn()).then(() => link(near)).then(() => turn()).then(() => passes(0)).catch(() => null).then(() => {
                warmed = true;
                release();
            });
        }

        /* ---- projection (h: height over the flight plane; planets and stars hang below it) ---- */
        const pv = new T.Vector3();
        const pc = new T.Vector4();
        function project(x, y, h) {
            const cam = near.camera;
            const vw = K.size.w || 1, vh = K.size.h || 1;
            pv.set(x - K.origin.x, h || 0, -(y - K.origin.y)).applyMatrix4(cam.matrixWorldInverse);
            const depth = -pv.z;
            pc.set(pv.x, pv.y, pv.z, 1).applyMatrix4(cam.projectionMatrix);
            const visible = pc.w > 0;
            let nx = pc.x / (pc.w || 1e-6), ny = pc.y / (pc.w || 1e-6);
            if (!visible) { nx = -nx; ny = -ny; }
            let px = (nx * 0.5 + 0.5) * vw, py = (0.5 - ny * 0.5) * vh;
            const onScreen = visible && Math.abs(nx) <= 1 && Math.abs(ny) <= 1;
            let dx = px - vw / 2, dy = py - vh / 2;
            const len = Math.hypot(dx, dy);
            if (len > 1e-3) { dx /= len; dy /= len; } else { dx = 0; dy = -1; }
            if (!visible) {
                const m = Math.max(Math.abs(nx), Math.abs(ny), 1e-3);
                px = (nx / m * 0.5 + 0.5) * vw; py = (0.5 - ny / m * 0.5) * vh;
            }
            const scale = (vh / 2) / (Math.tan(cam.fov * Math.PI / 360) * Math.max(1, Math.abs(depth)));
            return { x: px, y: py, visible, onScreen, dirX: dx, dirY: dy, scale };
        }
        /* How deep a body hangs under the flight plane: the picture and the pick must agree. */
        function bodyDepth(b) {
            if (b.kind === 'star') return -(b.r + 150);
            if (b.kind === 'station') return -0.3 * b.r;
            return b.kind === 'gate' || b.kind === 'asteroid' ? 0 : -(b.r + 60);
        }
        function projectEnt(id) {
            const p = parts.ships.entPos(id);
            return p ? project(p.x, p.y) : null;
        }
        function pick(x, y) {
            if (disposed || K.size.w === 0) return null;
            const playerId = sim ? sim.playerId : 0;
            let best = null, bestD = Infinity;
            for (const e of parts.ships.list()) {
                if (e.id === playerId) continue;
                const sp = project(e.x, e.y);
                if (!sp.visible) continue;
                const d = Math.hypot(sp.x - x, sp.y - y);
                if (d <= Math.max(16, e.r * sp.scale + 6) && d < bestD) { bestD = d; best = { kind: 'ent', id: e.id }; }
            }
            if (best) return best;
            const a = alphaLast;
            for (const pod of sim && sim.pods ? sim.pods : []) {
                const sp = project(pod.x - (pod.vx || 0) * STEP * (1 - a), pod.y - (pod.vy || 0) * STEP * (1 - a));
                if (!sp.visible) continue;
                const d = Math.hypot(sp.x - x, sp.y - y);
                if (d <= 12 && d < bestD) { bestD = d; best = { kind: 'pod', id: pod.id }; }
            }
            if (best) return best;
            const bodies = parts.planets.bodies().slice();
            for (const b of sim && sim.bodies ? sim.bodies : []) {
                if (b.kind !== 'star') continue;
                const r = b.r || (K.system && K.system.star ? K.system.star.radius : 200);
                bodies.push({ id: b.id, x: b.x, y: b.y, r, kind: 'star' });
            }
            /* a ball near by is not a circle on the screen: the ray through the pixel tells what lies under the pointer, the nearest body wins */
            const cam = near.camera, m = cam.matrixWorld.elements, c = cam.position;
            const tan = Math.tan(cam.fov * Math.PI / 360), u = (2 * x / K.size.w - 1) * tan * cam.aspect, v = (1 - 2 * y / K.size.h) * tan;
            const ray = [0, 1, 2].map((i) => m[i] * u + m[4 + i] * v - m[8 + i]);
            const len = Math.hypot(ray[0], ray[1], ray[2]);
            let near3 = Infinity;
            for (const b of bodies) {
                const dx = b.x - K.origin.x - c.x, dy = bodyDepth(b) - c.y, dz = -(b.y - K.origin.y) - c.z;
                const d = Math.hypot(dx, dy, dz) || 1;
                const ang = Math.acos(clamp((ray[0] * dx + ray[1] * dy + ray[2] * dz) / (len * d), -1, 1));
                const size = Math.max(Math.asin(Math.min(1, b.r / d)), 16 * tan / K.size.h);
                if (ang <= size && d < near3) { near3 = d; best = { kind: 'body', id: b.id }; }
            }
            return best;
        }

        /* ---- hyper and camera ---- */
        function hyper(o) {
            if (disposed || lost) return Promise.resolve();
            o = o || {};
            let midP = Promise.resolve();
            const wrapped = () => {
                try { midP = Promise.resolve(typeof o.mid === 'function' ? o.mid() : undefined); } catch (err) { midP = Promise.reject(err); }
            };
            hyperActive = true;
            return new Promise((resolve, reject) => {
                let done = false;
                const finish = (fn, v) => { if (done) return; done = true; hyperActive = false; hyperCancel = null; fn(v); };
                hyperCancel = () => finish(resolve);
                let p;
                try {
                    p = parts.hyper.start({ duration: o.duration, palette: o.palette || K.palette, mid: wrapped });
                } catch (err) { finish(reject, err); return; }
                Promise.resolve(p).then(() => midP).then(() => finish(resolve), (err) => finish(reject, err));
            });
        }
        function camera(cmd, o) {
            if (disposed) return Promise.resolve();
            const c = parts.cameras;
            if (cmd === 'zoom_in') { c.zoomBy(1 / 1.1); return Promise.resolve(); }
            if (cmd === 'zoom_out') { c.zoomBy(1.1); return Promise.resolve(); }
            if (cmd === 'reset') { c.resetOffsets(); return Promise.resolve(); }
            return c.set(cmd, o);
        }
        function setUniform(name, value) {
            let u = null;
            try { u = post.uniforms ? post.uniforms() : null; } catch (_) { u = null; }
            const slot = u ? u[name] : null;
            if (slot && typeof slot === 'object' && 'value' in slot) slot.value = value;
        }
        function setOptions(o) {
            if (disposed || !o) return;
            if (o.grain !== undefined) K.opts.grain = !!o.grain;
            if (o.reducedMotion !== undefined) K.opts.reducedMotion = !!o.reducedMotion;
            post.setGrade(K.palette, K.opts);
        }

        /* ---- frame ---- */
        function dispatch(events, playerEnt) {
            for (const ev of events) {
                if (!ev || !ev.type) continue;
                try {
                    parts.ships.onEvent(ev);
                    if (parts.fx.onEvent) parts.fx.onEvent(ev);
                    if (ev.type === 'travel' && ev.state === 'travel') parts.hyper.start({ light: true, palette: K.palette });
                    if (ev.type === 'death' && sim && ev.id === sim.playerId && parts.cameras.death) parts.cameras.death(ev);
                } catch (err) { if (root.console) root.console.warn('StarTrader view3d: event', ev.type, err); }
                if (ev.type === 'hit' && playerEnt && ev.target === playerEnt.id && !ev.shield) {
                    const add = 4 * (Number(ev.dmg) || 0) / Math.max(1, playerEnt.maxHp || 100);
                    damage = Math.min(1, damage + (K.opts.reducedMotion ? add / 2 : add));
                }
            }
        }
        function render(frame) {
            if (disposed || lost || K.size.w === 0 || !frame) return;
            if (gate > 0 && drawn === 0 && nowMs() < gateUntil) return;   // set-up slices run and the programs are still being linked off the main thread
            const t0 = nowMs();
            const rawDt = clamp(Number(frame.dt) || 0, 0, 0.1);
            const reduced = reducedNow();
            if (reduced !== K.opts.reducedMotion) { K.opts.reducedMotion = reduced; post.setGrade(K.palette, K.opts); }
            K.dt = frame.paused ? 0 : rawDt;
            K.time += K.dt;
            sim = frame.sim || null;
            K.sim = sim;
            alphaLast = clamp(Number(frame.alpha) || 0, 0, 1);
            let playerEnt = null;
            if (sim && sim.ents) { for (const e of sim.ents) if (e.id === sim.playerId) { playerEnt = e; break; } }
            if (playerEnt) {
                K.origin.x = math.interp(playerEnt.x, playerEnt.vx || 0, alphaLast);
                K.origin.y = math.interp(playerEnt.y, playerEnt.vy || 0, alphaLast);
            } /* no player: the origin stays the camera focus (cameras read it as focus) */
            const fr = { sim, world: frame.world, alpha: alphaLast, dt: K.dt, rawDt, time: K.time, paused: !!frame.paused, events: frame.events || [] };
            dispatch(fr.events, playerEnt);
            if (!field && sim && T.LineSegments && T.RingGeometry && T.ShaderMaterial) field = flightField(K);
            if (field) field(sim, playerEnt);
            parts.ships.update(fr);
            parts.planets.update(fr);
            if (parts.wonders) parts.wonders.update(fr);
            parts.cameras.update(fr);
            parts.sky.update(fr);
            parts.fx.update(fr);
            parts.particles.update(fr);
            parts.hyper.update(rawDt);
            hyperActive = !!parts.hyper.active;
            damage = Math.max(0, damage - 1.5 * rawDt);
            setUniform('uDamage', damage);
            sinceSet += rawDt;
            if (!frame.paused && !hyperActive && sinceSet > 1) governor(rawDt);
            commitSize();
            if (drawn === 0 && !warmed) {
                /* no parallel link possible: link the shaders of both scenes before the first picture that is shown */
                try { renderer.compile(far.scene, far.camera); renderer.compile(near.scene, near.camera); } catch (_) { /* compiled on first draw */ }
            }
            renderer.info.reset();
            post.render();
            if (drawn < 3 && ++drawn === 3) canvas.style.visibility = '';
            drawMarks(sim);
            const info = renderer.info.render;
            let fullscreen = 0;
            if (post.enabled) { try { fullscreen = Math.max(0, (post.stats().passes || []).length - 2); } catch (_) { fullscreen = 0; } }
            calls = Math.max(0, info.calls - fullscreen);
            triangles = Math.max(0, info.triangles - 2 * fullscreen);
            points = info.points;
            if (rawDt > 0) fps += (1 / rawDt - fps) * 0.1;
            frameMs = nowMs() - t0;
            /* decision H1: the gap since the previous drawn frame, not the clamped step; a long gap means the view was not running */
            const at = nowMs();
            const gap = lastRenderAt > 0 ? (at - lastRenderAt) / 1000 : 0;
            lastRenderAt = at;
            const live = !frame.paused && !hyperActive && gap > 0 && gap < 1;
            let busy = false;
            if (live && tier === 'low') { try { busy = pending() > 0; } catch (_) { busy = false; } }
            if (meter.tick(gap, { active: live, lowest: tier === 'low', busy }) && typeof opts.onSlow === 'function') {
                try { opts.onSlow(); } catch (_) { /* callback only */ }
            }
        }

        /* How many model loads are still outstanding for what the current scene shows (0: everything visible has its real model).
           Stand-ins that stay because a file failed for good are not counted. */
        function pending() {
            if (disposed) return 0;
            /* slices of the set-up that are still to run: the nebula bake, the first planet textures, the shader link */
            let busy = gate > 0 && nowMs() < gateUntil ? gate : 0;
            try { busy += parts.sky.busy() | 0; } catch (_) { /* no busy() */ }
            try { busy += parts.planets.busy() | 0; } catch (_) { /* no busy() */ }
            const m = ST.models && typeof ST.models.stats === 'function' ? ST.models.stats() : null;
            if (!m) return busy;
            /* only objects of this scene count (their stand-ins), not unrelated preloads that are in flight
               in the model cache; the manifest itself counts while it is missing */
            let n = m.manifest || m.failed ? 0 : 1;
            let stand = 0;
            try { stand += parts.ships.stats().standIns | 0; } catch (_) { /* no stats */ }
            try { stand += parts.planets.stats().standIns | 0; } catch (_) { /* no stats */ }
            try { stand += parts.wonders ? parts.wonders.stats().standIns | 0 : 0; } catch (_) { /* no stats */ }
            if (n > 0 || (m.pending | 0) > 0 || !m.failed) n += stand;
            return n + busy;
        }
        function stats() {
            let ships = 0, particles = 0, standIns = 0, wonders = 0;
            try { const s = parts.ships.stats(); ships = s.ships; standIns = s.standIns; } catch (_) { /* part has no stats */ }
            try { particles = parts.particles.stats().live; } catch (_) { /* part has no stats */ }
            try { wonders = parts.wonders ? parts.wonders.stats().shown | 0 : 0; } catch (_) { /* part has no stats */ }
            return {
                kind: '3d', calls, triangles, points, tier, fps, frameMs, lost, camera: parts.cameras.state().mode,
                ships, particles, standIns, wonders, hyper: hyperActive
            };
        }

        /* ---- context loss ---- */
        const ac = typeof AbortController === 'function' ? new AbortController() : null;
        const lopt = ac ? { signal: ac.signal } : undefined;
        canvas.addEventListener('webglcontextlost', (ev) => {
            ev.preventDefault();
            if (disposed) return;
            lost = true;
            clearMarks();
            if (hyperCancel) hyperCancel();
            try {
                parts.hyper.dispose();
                parts.hyper = P.hyper.create(K, post);
                post.swapScene(null, null);
            } catch (_) { /* hyper is rebuilt on restore */ }
            if (typeof opts.onFallback === 'function') { try { opts.onFallback('lost'); } catch (_) { /* callback only */ } }
            if (typeof opts.onContextLost === 'function') { try { opts.onContextLost(); } catch (_) { /* callback only */ } }
        }, lopt);
        canvas.addEventListener('webglcontextrestored', () => {
            if (disposed) return;
            try {
                post.restore();
                for (const n of ['sky', 'planets', 'wonders', 'ships', 'particles', 'fx', 'hyper']) { if (parts[n] && parts[n].restore) parts[n].restore(); }
                sizeDirty = true;
            } catch (err) { if (root.console) root.console.warn('StarTrader view3d: restore', err); }
            lost = false;
            if (typeof opts.onContextRestored === 'function') { try { opts.onContextRestored(); } catch (_) { /* callback only */ } }
        }, lopt);
        const onSignalAbort = () => dispose();
        if (opts.signal && typeof opts.signal.addEventListener === 'function') {
            if (opts.signal.aborted) Promise.resolve().then(dispose);
            else opts.signal.addEventListener('abort', onSignalAbort, { once: true });
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            token++;
            if (opts.signal && typeof opts.signal.removeEventListener === 'function') opts.signal.removeEventListener('abort', onSignalAbort);
            if (ac) ac.abort();
            if (hyperCancel) hyperCancel();
            try { parts.cameras.detach(); } catch (_) { /* nothing attached */ }
            teardown();
            if (ST.models && ST.models.release) ST.models.release();
        }

        return {
            kind: '3d', canvas, setSystem, render, resize, setQuality, hyper, camera, pick, project, projectEnt, setOptions, stats, pending, dispose
        };
    }

    const api = { create, QUALITY, supported, probe, math, slowMeter, lastFailure: '' };
    ST.view3d = api;
})(typeof window !== 'undefined' ? window : globalThis);
