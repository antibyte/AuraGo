(function (rootScope) {
    'use strict';

    // Runs the music visualizer: picks the scene, paces frames, keeps the GPU
    // cost inside a budget and fades between scenes. The WebGL2 core is
    // audio-player-viz-gl.js, the scenes are audio-player-viz-*.js. Without a
    // hardware WebGL2 context it hands the canvas to the 2D renderer.

    const MODES = Object.freeze(['singularity', 'ferro', 'fluid', 'nebula', 'bars', 'tunnel', 'horizon', 'aurora', 'mandala', 'cover']);
    const LEGACY_MODES = Object.freeze({ radial: 'singularity', wave: 'aurora' });
    const FLAT_MODES = Object.freeze({
        singularity: 'radial', ferro: 'radial', fluid: 'nebula', nebula: 'nebula', bars: 'bars',
        tunnel: 'horizon', horizon: 'horizon', aurora: 'wave', mandala: 'radial', cover: 'wave'
    });
    const FALLBACK_SCRIPT = '/js/desktop/apps/audio-player-visualizer-2d.js';

    // Fast screens skip frames down to 60-75 fps, a window in the background
    // gets 30, and a paused one settles and then costs nothing.
    const MIN_FRAME_MS = 13;
    const IDLE_FRAME_MS = 33;
    const SETTLE_SECONDS = 1.7;
    const FADE_SECONDS = 1.15;
    const STATIC_STEP = 1 / 60;

    const QUALITY = Object.freeze({
        auto: { pixels: 2100000, detail: 0.86 },
        low: { pixels: 420000, detail: 0.25 },
        medium: { pixels: 950000, detail: 0.5 },
        high: { pixels: 2100000, detail: 0.8 },
        ultra: { pixels: 3700000, detail: 1 }
    });
    const STEPS = [1, 0.86, 0.72, 0.6, 0.5, 0.42];
    const GPU_HIGH_MS = 10.5;
    const GPU_LOW_MS = 5;

    const DEFAULT_PALETTE = [[88, 166, 255], [139, 92, 246], [236, 72, 153], [251, 146, 60], [45, 212, 191]];

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function normalizeMode(mode) {
        const id = LEGACY_MODES[mode] || mode;
        return MODES.indexOf(id) >= 0 ? id : '';
    }

    // Display colours to linear light. Every entry is lifted to a usable
    // brightness, because a near-black cover must still light a scene.
    function toLinear(palette) {
        return Array.from({ length: 5 }, (_, i) => {
            const source = palette[i % palette.length] || DEFAULT_PALETTE[i];
            const linear = [0, 1, 2].map(c => Math.pow(clamp(Number(source[c]) || 0, 0, 255) / 255, 2.2));
            const top = Math.max(linear[0], linear[1], linear[2], 0.02);
            const lift = clamp(0.72 / top, 0.6, 14);
            return linear.map(value => Math.min(1.1, value * lift));
        });
    }

    function motionAllowed() {
        if (typeof document !== 'undefined' && document.body && document.body.dataset.animations === 'false') return false;
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
        return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function create(canvas, options) {
        const opts = options || {};
        const quality = QUALITY[opts.quality] ? opts.quality : 'auto';
        const kit = window.AudioPlayerGL && canvas ? window.AudioPlayerGL.createKit(canvas, quality !== 'auto') : null;
        const settings = Object.assign({}, opts, { mode: normalizeMode(opts.mode) || MODES[0], quality });
        return kit ? createScene(canvas, settings, kit) : createFlat(canvas, settings);
    }

    function createScene(canvas, opts, firstKit) {
        const surface = opts.surface || canvas;
        const playerWindow = canvas.closest('.vd-window');
        const signal = window.AudioPlayerSignal.create();
        const active = new Map();
        const stepOf = new Map();
        const view = {
            width: 1, height: 1, detail: 1, seed: Math.random() * 100, intensity: opts.intensity || 1,
            orbitX: 0, orbitY: 0, zoom: 0, press: 0, palette: toLinear(opts.palette || DEFAULT_PALETTE),
            pointer: { x: 0.5, y: 0.5, dx: 0, dy: 0, inside: false, down: false }
        };
        const goal = { x: 0, y: 0, zoom: 0, turnX: 0, turnY: 0 };
        const state = {
            mode: opts.mode, shown: '', playing: false, force: !!opts.forceMotion, quality: opts.quality,
            visible: true, stopped: false, destroyed: false, lost: false,
            handle: 0, poll: 0, last: 0, settle: 0, fade: 1, sceneTime: 0, autoSeconds: opts.autoSeconds || 0,
            gpu: 0, gpuFrames: 0, tuned: 0, gap: 0, dirty: true, cover: null
        };
        let kit = firstKit;
        let scene = null;
        let previous = null;

        function reduced() {
            return !state.force && !motionAllowed();
        }

        function animating() {
            return !reduced() && (state.playing || state.settle > 0);
        }

        function canPaint() {
            return !state.destroyed && !state.stopped && !state.lost && state.visible && !document.hidden;
        }

        function instance(id) {
            if (active.has(id)) return active.get(id);
            const factory = window.AudioPlayerGL.scenes.get(id);
            if (!factory) return null;
            const item = factory(kit);
            item.id = id;
            item.isReady = wait => item.programs.map(program => program.ready(wait)).every(Boolean);
            item.isBroken = () => item.programs.some(program => program.failed);
            if (item.cover && state.cover) item.cover(state.cover);
            active.set(id, item);
            return item;
        }

        // Scenes keep their programs; their large buffers go when they leave.
        function rest(item) {
            if (item && item.dispose) item.dispose();
        }

        function stepIndex() {
            return state.quality === 'auto' ? stepOf.get(state.shown || state.mode) || 0 : 0;
        }

        function layout() {
            const rect = canvas.getBoundingClientRect();
            if (rect.width < 2 || rect.height < 2) return false;
            const tier = QUALITY[state.quality];
            const step = STEPS[stepIndex()];
            let ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
            const area = rect.width * rect.height * ratio * ratio;
            if (area > tier.pixels) ratio *= Math.sqrt(tier.pixels / area);
            const width = Math.max(2, Math.round(rect.width * ratio));
            const height = Math.max(2, Math.round(rect.height * ratio));
            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
                freePrevious();
            }
            const scale = (scene ? scene.scale : 1) * step;
            const renderWidth = Math.max(2, Math.round(width * scale));
            const renderHeight = Math.max(2, Math.round(height * scale));
            view.detail = state.quality === 'auto' ? clamp(tier.detail * (0.55 + 0.45 * step), 0.3, 1) : tier.detail;
            if (!state.target || state.target.width !== renderWidth || state.target.height !== renderHeight) {
                if (state.target) state.target.free();
                state.target = kit.target(renderWidth, renderHeight);
                kit.resizeBloom(renderWidth, renderHeight);
            }
            view.width = renderWidth;
            view.height = renderHeight;
            return true;
        }

        function freePrevious() {
            if (previous) kit.gl.deleteTexture(previous);
            previous = null;
        }

        // Keeps the last finished picture, so the next scene can grow out of it.
        function keepPrevious() {
            const gl = kit.gl;
            freePrevious();
            if (!scene || !state.target) return;
            draw(0, false);
            previous = kit.texture(canvas.width, canvas.height, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, gl.LINEAR, gl.CLAMP_TO_EDGE);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, canvas.width, canvas.height);
        }

        function draw(dt, timed) {
            const analyser = typeof opts.getAnalyser === 'function' ? opts.getAnalyser() : null;
            const frame = signal.update(analyser, dt || 0.001, state.playing);
            kit.upload(frame, view);
            if (timed) kit.beginTimer();
            scene.render(state.target, frame, view);
            kit.present(state.target, scene.look, state.fade, previous);
            if (timed) {
                const ms = kit.endTimer();
                if (ms > 0) { state.gpu = state.gpu ? state.gpu * 0.88 + ms * 0.12 : ms; state.gpuFrames += 1; }
            }
            return frame;
        }

        // Moves the resolution of this scene toward the GPU budget. Without a
        // GPU timer it falls back to late frames, and then only goes down.
        function tune(now) {
            if (state.quality !== 'auto' || now - state.tuned < 900 || state.fade < 1) return;
            const index = stepIndex();
            const slow = kit.hasTimer ? state.gpuFrames > 20 && state.gpu > GPU_HIGH_MS : state.gap > 26;
            const spare = kit.hasTimer && state.gpuFrames > 90 && state.gpu < GPU_LOW_MS;
            if (slow && index < STEPS.length - 1) stepOf.set(state.shown, index + 1);
            else if (spare && index > 0 && !state.capped) stepOf.set(state.shown, index - 1);
            else return;
            // One step down after a step up means the budget sits between both.
            if (slow && state.raised === state.shown) state.capped = true;
            state.raised = spare ? state.shown : '';
            state.tuned = now;
            state.gpu = 0;
            state.gpuFrames = 0;
            state.gap = 0;
            layout();
        }

        function moveView(dt) {
            const follow = 1 - Math.exp(-dt / 0.35);
            view.orbitX += (goal.turnX + goal.x * 0.10 - view.orbitX) * follow;
            view.orbitY += (goal.turnY + goal.y * 0.08 - view.orbitY) * follow;
            view.zoom += (goal.zoom - view.zoom) * follow;
            view.press += ((view.pointer.down ? 1 : 0) - view.press) * follow;
        }

        function swapScene() {
            const next = instance(state.mode);
            if (!next) return false;
            if (next.isBroken()) {
                // One driver refusing one shader must not blank the stage.
                const usable = MODES.find(id => id !== state.mode && !(active.has(id) && active.get(id).isBroken()));
                if (!usable) return false;
                changeMode(usable);
                return false;
            }
            if (!kit.ready() || !next.isReady(false)) return false;
            const old = scene;
            if (old) keepPrevious();
            scene = next;
            state.shown = state.mode;
            state.fade = old && !reduced() ? 0 : 1;
            state.sceneTime = 0;
            state.gpu = 0;
            state.gpuFrames = 0;
            state.capped = false;
            state.raised = '';
            kit.freeGeometry();
            rest(old);
            layout();
            // Simulated scenes need a few steps before their first still picture.
            if (!animating()) warmUp();
            if (typeof opts.onReady === 'function') opts.onReady(state.shown);
            return true;
        }

        function warmUp() {
            for (let i = 0; i < (scene.warm || 24); i++) {
                const frame = signal.update(null, STATIC_STEP, false);
                kit.upload(frame, view);
                scene.render(state.target, frame, view);
            }
        }

        function interval() {
            if (playerWindow && (!playerWindow.classList.contains('active') ||
                playerWindow.classList.contains('dragging') || playerWindow.classList.contains('resizing'))) return IDLE_FRAME_MS;
            return MIN_FRAME_MS;
        }

        function requestFrame() {
            if (!state.handle && canPaint()) state.handle = window.requestAnimationFrame(tick);
        }

        function invalidate() {
            state.dirty = true;
            requestFrame();
        }

        function waitForScene() {
            if (state.poll) return;
            state.poll = window.setTimeout(() => { state.poll = 0; invalidate(); }, 50);
        }

        function tick(now) {
            state.handle = 0;
            if (!canPaint()) return;
            const moving = animating();
            const gap = state.last ? now - state.last : 16;
            if (moving && state.last && gap < interval() - 1) return requestFrame();
            if (state.shown !== state.mode && !swapScene() && !scene) return waitForScene();
            if (state.resized) { state.resized = false; if (!layout()) return; }
            if (!state.target && !layout()) return;
            const dt = moving ? clamp(gap / 1000, 0.004, 0.1) : 0.001;
            state.last = now;
            if (!moving && !state.dirty) return;
            state.dirty = false;
            if (moving && gap < 200) state.gap = state.gap ? state.gap * 0.93 + gap * 0.07 : gap;
            if (!state.playing && state.settle > 0) state.settle = Math.max(0, state.settle - dt);
            state.fade = moving ? Math.min(1, state.fade + dt / FADE_SECONDS) : 1;
            moveView(moving ? dt : 1);
            const frame = draw(dt, moving);
            if (state.fade >= 1) freePrevious();
            if (typeof opts.onEnergy === 'function') opts.onEnergy(moving ? frame.bass : 0, moving ? frame.energy : 0, moving ? frame.kick : 0);
            if (moving) {
                state.sceneTime += dt;
                direct(frame);
                tune(now);
                requestFrame();
            }
            if (state.shown !== state.mode) waitForScene();
        }

        // The director cuts on a drop once a scene has had its time.
        function direct(frame) {
            if (!state.autoSeconds || !state.playing || state.fade < 1 || state.shown !== state.mode) return;
            const due = state.sceneTime > state.autoSeconds && frame.onKick;
            const drop = state.sceneTime > state.autoSeconds * 0.5 && frame.onDrop;
            if (!due && !drop && state.sceneTime < state.autoSeconds * 1.5) return;
            changeMode(MODES[(MODES.indexOf(state.mode) + 1) % MODES.length]);
        }

        function changeMode(mode) {
            const next = normalizeMode(mode);
            if (!next || next === state.mode) return;
            state.mode = next;
            instance(next);
            if (typeof opts.onMode === 'function') opts.onMode(next);
            invalidate();
        }

        function cancel() {
            if (state.handle) window.cancelAnimationFrame(state.handle);
            state.handle = 0;
            if (state.poll) window.clearTimeout(state.poll);
            state.poll = 0;
        }

        function onResize() {
            state.resized = true;
            invalidate();
        }

        function onVisibility() {
            if (!canPaint()) return cancel();
            state.last = 0;
            onResize();
        }

        function onMotion() {
            state.last = 0;
            invalidate();
            if (typeof opts.onMotion === 'function') opts.onMotion(reduced());
        }

        // Pointer: moving looks around, dragging turns the camera, the wheel
        // comes closer, and a press stirs simulated scenes.
        function place(event) {
            const rect = canvas.getBoundingClientRect();
            const x = (event.clientX - rect.left) / Math.max(1, rect.width);
            const y = 1 - (event.clientY - rect.top) / Math.max(1, rect.height);
            const pointer = view.pointer;
            pointer.dx += x - pointer.x;
            pointer.dy += y - pointer.y;
            if (pointer.down) {
                goal.turnX -= (x - pointer.x) * 1.5;
                goal.turnY = clamp(goal.turnY - (y - pointer.y) * 1.1, -0.65, 0.8);
            }
            pointer.x = x;
            pointer.y = y;
            pointer.inside = true;
            goal.x = x * 2 - 1;
            goal.y = y * 2 - 1;
            if (!animating()) invalidate();
        }
        function onDown(event) {
            if (event.button !== 0 || event.target !== canvas) return;
            place(event);
            view.pointer.down = true;
            if (canvas.setPointerCapture) { try { canvas.setPointerCapture(event.pointerId); } catch (_) { /* pointer already gone */ } }
        }
        function onUp() { view.pointer.down = false; if (!animating()) invalidate(); }
        function onLeave() { view.pointer.inside = false; goal.x = 0; goal.y = 0; }
        function onWheel(event) {
            if (event.target !== canvas) return;
            event.preventDefault();
            goal.zoom = clamp(goal.zoom - event.deltaY * 0.0011, -0.6, 1);
            if (!animating()) invalidate();
        }
        surface.addEventListener('pointermove', place);
        canvas.addEventListener('pointerdown', onDown);
        canvas.addEventListener('pointerup', onUp);
        canvas.addEventListener('pointercancel', onUp);
        surface.addEventListener('pointerleave', onLeave);
        canvas.addEventListener('wheel', onWheel, { passive: false });

        function onLost(event) {
            event.preventDefault();
            state.lost = true;
            cancel();
        }
        function onRestored() {
            active.clear();
            stepOf.clear();
            scene = null;
            previous = null;
            state.target = null;
            state.shown = '';
            state.lost = false;
            kit = window.AudioPlayerGL.createKit(canvas, true);
            if (kit) onVisibility();
        }
        canvas.addEventListener('webglcontextlost', onLost);
        canvas.addEventListener('webglcontextrestored', onRestored);

        const sizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
        if (sizeObserver) sizeObserver.observe(canvas);
        const viewObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
            state.visible = entries[entries.length - 1].isIntersecting;
            onVisibility();
        }, { threshold: 0.02 }) : null;
        if (viewObserver) viewObserver.observe(canvas);
        const motionObserver = typeof MutationObserver === 'function' && document.body ? new MutationObserver(onMotion) : null;
        if (motionObserver) motionObserver.observe(document.body, { attributes: true, attributeFilter: ['data-animations'] });
        const motionQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
        if (motionQuery) motionQuery.addEventListener('change', onMotion);
        document.addEventListener('visibilitychange', onVisibility);

        instance(state.mode);
        onVisibility();

        return {
            kind: 'webgl',
            mode: () => state.mode,
            setMode: changeMode,
            cycleMode() {
                changeMode(MODES[(MODES.indexOf(state.mode) + 1) % MODES.length]);
                return state.mode;
            },
            setPlaying(playing) {
                if (state.playing === !!playing) return;
                state.playing = !!playing;
                if (!playing) state.settle = SETTLE_SECONDS;
                state.last = 0;
                invalidate();
            },
            setPalette(palette) {
                view.palette = toLinear(palette && palette.length ? palette : DEFAULT_PALETTE);
                invalidate();
            },
            setCover(source) {
                state.cover = source;
                active.forEach(item => { if (item.cover) item.cover(source); });
                invalidate();
            },
            setIntensity(value) { view.intensity = clamp(Number(value) || 1, 0.3, 1.8); invalidate(); },
            setAuto(seconds) { state.autoSeconds = Math.max(0, Number(seconds) || 0); state.sceneTime = 0; },
            setQuality(next) {
                if (!QUALITY[next] || next === state.quality) return;
                state.quality = next;
                stepOf.clear();
                onResize();
            },
            setForceMotion(force) { state.force = !!force; onMotion(); },
            motionReduced: reduced,
            resetView() { goal.turnX = goal.turnY = goal.zoom = 0; invalidate(); },
            stats: () => ({ mode: state.shown, gpu: state.gpu, step: STEPS[stepIndex()], width: view.width, height: view.height, gap: state.gap, fade: state.fade }),
            resize: onResize,
            stop() { state.stopped = true; cancel(); },
            start() { state.stopped = false; onVisibility(); },
            destroy() {
                state.destroyed = true;
                cancel();
                surface.removeEventListener('pointermove', place);
                surface.removeEventListener('pointerleave', onLeave);
                canvas.removeEventListener('webglcontextlost', onLost);
                canvas.removeEventListener('webglcontextrestored', onRestored);
                document.removeEventListener('visibilitychange', onVisibility);
                if (motionQuery) motionQuery.removeEventListener('change', onMotion);
                [sizeObserver, viewObserver, motionObserver].forEach(observer => { if (observer) observer.disconnect(); });
                active.forEach(rest);
                if (kit) kit.dispose();
            }
        };
    }

    // Canvas 2D: loaded only when it is needed, driven through the same calls.
    function createFlat(canvas, opts) {
        const state = { mode: opts.mode, playing: false, palette: opts.palette || null, force: !!opts.forceMotion, destroyed: false };
        let flat = null;
        const load = window.AudioPlayerVisualizer2D ? Promise.resolve() : window.AuraLazyAssets.loadScript(FALLBACK_SCRIPT);
        load.then(() => {
            if (state.destroyed || !window.AudioPlayerVisualizer2D) return;
            flat = window.AudioPlayerVisualizer2D.create(canvas, Object.assign({}, opts, { mode: FLAT_MODES[state.mode] }));
            if (state.force) flat.setForceMotion(true);
            if (state.palette) flat.setCoverColor(...state.palette[0]);
            flat.setPlaying(state.playing);
            if (typeof opts.onReady === 'function') opts.onReady(state.mode);
        }).catch(() => { /* the stage keeps its cover backdrop */ });
        const setMode = mode => {
            const next = normalizeMode(mode);
            if (!next || next === state.mode) return;
            state.mode = next;
            if (flat) flat.setMode(FLAT_MODES[next]);
            if (typeof opts.onMode === 'function') opts.onMode(next);
        };
        const nothing = () => {};
        return {
            kind: 'canvas',
            mode: () => state.mode,
            setMode,
            cycleMode() { setMode(MODES[(MODES.indexOf(state.mode) + 1) % MODES.length]); return state.mode; },
            setPlaying(playing) { state.playing = !!playing; if (flat) flat.setPlaying(state.playing); },
            setPalette(palette) { state.palette = palette; if (flat && palette && palette[0]) flat.setCoverColor(...palette[0]); },
            setForceMotion(force) { state.force = !!force; if (flat) flat.setForceMotion(state.force); if (typeof opts.onMotion === 'function') opts.onMotion(!state.force && !motionAllowed()); },
            motionReduced: () => !state.force && !motionAllowed(),
            setCover: nothing, setIntensity: nothing, setAuto: nothing, setQuality: nothing, resetView: nothing,
            stats: () => ({ mode: state.mode, gpu: 0, step: 1, width: canvas.width, height: canvas.height, gap: 0, fade: 1 }),
            resize() { if (flat) flat.resize(); },
            stop() { if (flat) flat.stop(); },
            start() { if (flat) flat.start(); },
            destroy() { state.destroyed = true; if (flat) flat.destroy(); }
        };
    }

    const api = Object.freeze({ create, MODES, FLAT_MODES, normalizeMode, motionAllowed, DEFAULT_PALETTE });
    rootScope.AudioPlayerVisualizer = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
