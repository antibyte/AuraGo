/* StarTrader ship-viewer: the shipyard turntable, a small renderer of its own that shows one hull under studio light. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const DEG = Math.PI / 180;
    const FRAME_MS = 33;
    const SPIN_SPEED = 0.35;
    const RESUME_MS = 2000;
    const HERO = { yaw: -35 * DEG, pitch: 22 * DEG };
    let current = null;

    function T3() { return root.AuraDriftThree || null; }

    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function readSettings(s) {
        try { return (typeof s === 'function' ? s() : s) || {}; } catch (_) { return {}; }
    }
    function nowMs() { return root.performance && root.performance.now ? root.performance.now() : 0; }

    function buildStudio(T) {
        const scene = new T.Scene();
        const room = new T.Mesh(new T.BoxGeometry(20, 20, 20), new T.MeshBasicMaterial({ color: '#1a1c22', side: T.BackSide }));
        scene.add(room);
        const boxes = [
            { color: [4, 4, 4], pos: [0, 9.6, 0], rot: [Math.PI / 2, 0, 0], size: [10, 6] },
            { color: [4, 4, 4], pos: [-9.6, 1.5, 3], rot: [0, Math.PI / 2, 0], size: [6, 7] },
            { color: [2.4, 2.1, 1.6], pos: [9.6, 2, -4], rot: [0, -Math.PI / 2, 0], size: [6, 5] },
            { color: [1.6, 1.9, 2.4], pos: [0, 3, -9.6], rot: [0, 0, 0], size: [9, 4] }
        ];
        for (const b of boxes) {
            const m = new T.Mesh(new T.PlaneGeometry(b.size[0], b.size[1]), new T.MeshBasicMaterial({ color: new T.Color().setRGB(b.color[0], b.color[1], b.color[2]), side: T.DoubleSide, toneMapped: false }));
            m.position.set(b.pos[0], b.pos[1], b.pos[2]);
            m.rotation.set(b.rot[0], b.rot[1], b.rot[2]);
            scene.add(m);
        }
        return scene;
    }
    function disposeScene(scene) {
        scene.traverse((o) => {
            if (o.geometry) o.geometry.dispose();
            if (o.material) o.material.dispose();
        });
    }

    function create(opts) {
        opts = opts || {};
        const T = T3();
        if (!T || typeof T.WebGLRenderer !== 'function' || !root.document) return null;
        const settings = readSettings(opts.settings);
        if (settings.view === '2d') return null;
        const quality = settings.quality || 'auto';
        const canvas = root.document.createElement('canvas');
        canvas.className = 'stt-ship-viewer';
        let renderer;
        try {
            renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
        } catch (_) { return null; }
        const gl = renderer.getContext ? renderer.getContext() : null;
        if (!gl) { try { renderer.dispose(); } catch (_) { /* nothing to free */ } return null; }
        if (quality === 'auto') {
            let name = '';
            try {
                const ext = gl.getExtension('WEBGL_debug_renderer_info');
                name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
            } catch (_) { name = ''; }
            if (/swiftshader|llvmpipe|software/i.test(name)) {
                try { renderer.dispose(); renderer.forceContextLoss(); } catch (_) { /* already gone */ }
                return null;
            }
        }

        const dprCap = () => Math.min(root.devicePixelRatio || 1, 1.5);
        renderer.setPixelRatio(dprCap());
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.toneMapping = T.NeutralToneMapping;
        renderer.toneMappingExposure = 1.0;
        renderer.shadowMap.enabled = false;
        renderer.setClearColor(0x000000, 0);

        const scene = new T.Scene();
        const camera = new T.PerspectiveCamera(30, 1, 0.1, 5000);
        const key = new T.DirectionalLight('#fff1e0', 2.6);
        key.position.set(-6, 8, 5);
        const rim = new T.DirectionalLight('#9fc4ff', 1.8);
        rim.position.set(7, 3, -8);
        const hemi = new T.HemisphereLight('#cfd8ff', '#2a2018', 0.6);
        scene.add(key, rim, hemi);

        const host = opts.parent || opts.host || null;
        let hull = opts.hull || opts.hullId || 'sparrow';
        let livery = opts.livery || null;
        let view = opts.view || 'hero';
        let autoRotate = true;
        let inst = null;
        let envRT = null;
        let pmrem = null;
        let studio = null;
        let disposed = false;
        let lost = false;
        let dirty = true;
        let raf = 0;
        let lastDraw = 0;
        let lastInput = -1e9;
        let dragId = null;
        let lastX = 0, lastY = 0;
        let spin = 0;
        let pitch = HERO.pitch;
        let camYaw = HERO.yaw;
        let dist = 10;
        let sizeW = 0, sizeH = 0;
        const abort = typeof AbortController === 'function' ? new AbortController() : null;
        const sopt = abort ? { signal: abort.signal } : undefined;

        if (host && host.appendChild) host.appendChild(canvas);
        if (ST.models && ST.models.acquire) { ST.models.acquire(); if (ST.models.load) ST.models.load(opts.signal); }
        if (current) { current.dispose(); current = null; }

        function reduced() { return !!readSettings(opts.settings).reducedMotion || !!opts.reducedMotion; }
        function animating() { return autoRotate && view === 'hero' && !reduced() && dragId === null; }

        function buildEnv() {
            try {
                if (envRT) envRT.dispose();
                if (!pmrem) pmrem = new T.PMREMGenerator(renderer);
                if (!studio) studio = buildStudio(T);
                envRT = pmrem.fromScene(studio, 0.04);
                scene.environment = envRT.texture;
                if ('environmentIntensity' in scene) scene.environmentIntensity = 1;
            } catch (_) { scene.environment = null; }
        }
        buildEnv();

        function frameCamera() {
            const info = ST.models && ST.models.shipInfo ? ST.models.shipInfo(hull) : null;
            /* The model keeps its own proportions (manifest length, width, height): frame its bounding sphere, not just its length. */
            const reach = info ? 0.5 * Math.hypot(info.length, info.width || 0, info.height || 0) * info.scale : 13.2;
            /* the bounding sphere is larger than the silhouette: fit 85 percent of it, tangent to the narrower of the two view angles */
            const R = Math.max(0.85 * reach, 0.5 * (info ? info.length * info.scale : 24));
            const half = Math.min(15 * DEG, Math.atan(Math.tan(15 * DEG) * Math.max(0.5, camera.aspect || 1)));
            dist = (R / Math.sin(half)) * 0.9;
            placeCamera();
        }
        function placeCamera() {
            const cp = Math.cos(pitch), sp = Math.sin(pitch);
            camera.position.set(Math.sin(camYaw) * cp * dist, sp * dist, Math.cos(camYaw) * cp * dist);
            if (view === 'top') camera.up.set(0, 0, 1); else camera.up.set(0, 1, 0);
            camera.lookAt(0, 0, 0);
            dirty = true;
        }
        function applyView(v) {
            view = v === 'top' || v === 'side' ? v : 'hero';
            spin = 0;
            if (view === 'top') { pitch = 89.5 * DEG; camYaw = 0; }
            else if (view === 'side') { pitch = 0; camYaw = -90 * DEG; }
            else { pitch = HERO.pitch; camYaw = HERO.yaw; }
            if (inst) inst.root.rotation.y = 0;
            placeCamera();
        }
        function buildInstance() {
            if (inst) { inst.dispose(); inst = null; }
            if (!ST.models || !ST.models.instance) return;
            inst = ST.models.instance(hull, livery);
            if (inst) { scene.add(inst.root); inst.root.rotation.y = spin; }
            frameCamera();
            request();
        }
        const unsub = ST.models && ST.models.onChange ? ST.models.onChange((name) => {
            if (name === 'ship:' + hull || name === '*manifest') buildInstance();
        }) : null;

        function syncSize() {
            const w = canvas.clientWidth, h = canvas.clientHeight;
            if (w > 0 && h > 0 && (w !== sizeW || h !== sizeH)) resize(w, h, root.devicePixelRatio || 1);
        }
        function resize(w, h, dpr) {
            if (disposed || !(w > 0) || !(h > 0)) return;
            sizeW = w; sizeH = h;
            renderer.setPixelRatio(Math.min(dpr > 0 ? dpr : dprCap(), 1.5));
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            frameCamera();
            dirty = true;
            request();
        }

        function draw() {
            if (inst) inst.root.rotation.y = spin;
            renderer.render(scene, camera);
            dirty = false;
        }
        function tick(now) {
            raf = 0;
            if (disposed) return;
            if (now - lastDraw >= FRAME_MS) {
                const dt = Math.min(0.1, (now - lastDraw) / 1000);
                if (root.document.hidden || !canvas.isConnected || lost) {
                    lastDraw = now;
                } else {
                    syncSize();
                    if (sizeW > 0 && sizeH > 0) {
                        if (animating() && now - lastInput > RESUME_MS) { spin += SPIN_SPEED * dt; dirty = true; }
                        if (dirty) draw();
                    }
                    lastDraw = now;
                }
            }
            if (animating() || dirty) request();
        }
        function request() {
            if (disposed || raf || typeof root.requestAnimationFrame !== 'function') return;
            raf = root.requestAnimationFrame(tick);
        }

        function set(spec) {
            if (disposed || !spec) return;
            if (spec.autoRotate !== undefined) autoRotate = !!spec.autoRotate;
            const nextHull = spec.hull || spec.hullId;
            let rebuild = false;
            if (nextHull && nextHull !== hull) { hull = nextHull; rebuild = true; }
            if (spec.livery !== undefined) {
                livery = spec.livery || null;
                if (inst && !rebuild) inst.setLivery(livery);
            }
            if (spec.view && spec.view !== view) applyView(spec.view);
            if (rebuild) buildInstance();
            dirty = true;
            request();
        }

        canvas.addEventListener('pointerdown', (ev) => {
            if (view !== 'hero' || ev.button > 0) return;
            dragId = ev.pointerId; lastX = ev.clientX; lastY = ev.clientY; lastInput = nowMs();
            try { canvas.setPointerCapture(ev.pointerId); } catch (_) { /* synthetic pointers have no capture */ }
        }, sopt);
        canvas.addEventListener('pointermove', (ev) => {
            if (dragId === null || ev.pointerId !== dragId) return;
            spin += (ev.clientX - lastX) * 0.008;
            pitch = clamp(pitch + (ev.clientY - lastY) * 0.008, -10 * DEG, 60 * DEG);
            lastX = ev.clientX; lastY = ev.clientY; lastInput = nowMs();
            placeCamera();
            request();
        }, sopt);
        const end = (ev) => {
            if (dragId === null || ev.pointerId !== dragId) return;
            dragId = null; lastInput = nowMs();
            try { canvas.releasePointerCapture(ev.pointerId); } catch (_) { /* already released */ }
            request();
        };
        canvas.addEventListener('pointerup', end, sopt);
        canvas.addEventListener('pointercancel', end, sopt);
        canvas.addEventListener('webglcontextlost', (ev) => {
            ev.preventDefault();
            if (disposed) return;
            lost = true;
            if (typeof opts.onLost === 'function') { try { opts.onLost(); } catch (_) { /* callback only */ } }
        }, sopt);
        canvas.addEventListener('webglcontextrestored', () => {
            if (disposed) return;
            lost = false;
            buildEnv();
            dirty = true;
            request();
        }, sopt);

        function dispose() {
            if (disposed) return;
            disposed = true;
            if (current === api) current = null;
            if (raf && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(raf);
            raf = 0;
            if (abort) abort.abort();
            if (unsub) unsub();
            if (opts.signal && opts.signal.removeEventListener) opts.signal.removeEventListener('abort', onAbort);
            if (inst) { inst.dispose(); inst = null; }
            try {
                if (envRT) envRT.dispose();
                if (pmrem) pmrem.dispose();
                if (studio) disposeScene(studio);
                renderer.dispose();
                renderer.forceContextLoss();
            } catch (_) { /* context already lost */ }
            canvas.remove();
            if (ST.models && ST.models.release) ST.models.release();
        }
        function onAbort() { dispose(); }
        if (opts.signal && opts.signal.addEventListener) {
            if (opts.signal.aborted) Promise.resolve().then(dispose);
            else opts.signal.addEventListener('abort', onAbort, { once: true });
        }

        const api = { canvas, set, resize, dispose };
        current = api;
        applyView(view);
        buildInstance();
        return api;
    }

    ST.shipViewer = { create };
})(typeof window !== 'undefined' ? window : globalThis);
