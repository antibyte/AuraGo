(function () {
    'use strict';

    // Ocean chat theme: a live aquarium that fills the window behind the chat. The renderer lives in
    // /js/vendor/chat-ocean-aquarium/ocean-aquarium.esm.js and is imported on demand; this file only owns
    // the life cycle: theme, canvas, loop, quality and the chat events.
    const THEME = 'ocean';
    const BUNDLE = '/js/vendor/chat-ocean-aquarium/ocean-aquarium.esm.js';
    const KIT = '/3d/chat-ocean-aquarium/v1/';
    const FADE_MS = 900;
    const MAX_DT = 0.05;
    const NARROW = 520;
    // quality ladder, best first: pixel ratio steps come before effects
    const LADDER = [
        { tier: 'high', dpr: 1.5 }, { tier: 'high', dpr: 1.25 }, { tier: 'high', dpr: 1 },
        { tier: 'medium', dpr: 1 }, { tier: 'medium', dpr: 0.8 }, { tier: 'low', dpr: 0.8 }
    ];
    const MAX_PIXELS = { high: 5200000, medium: 2600000, low: 1300000 };
    const STEP_MS = 4000;

    let canvas = null;
    let scene = null;
    let loading = null;
    // generation the chain in `loading` was started for; stop() bumps `generation`, which supersedes that chain
    let loadingGeneration = 0;
    let abort = null;
    // The last load failed (no WebGL2, software renderer, missing file): resizes must not retry it over and
    // over. Cleared by a real theme change away from Ocean.
    let failed = false;
    let supported = null;
    let restoreTried = false;
    let lost = false;
    let generation = 0;
    let active = false;
    let animated = true;
    let animationId = null;
    let lastFrame = 0;
    let sceneTime = 0;
    let busy = false;
    let width = 0;
    let height = 0;
    let listenersAttached = false;
    const pointer = { x: 0.5, y: 0.5, active: false };
    const quality = { level: 0, best: 0, fixed: null, since: 0, frames: 0, interval: 0, lockedUp: false, lastUp: false };

    function versioned(path) {
        return path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
    }

    function debugOptions() {
        return window.__auraOceanAquariumDebug || {};
    }

    function prefersReducedMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    function shouldRun() {
        return document.documentElement.getAttribute('data-theme') === THEME;
    }

    function webgl2Available() {
        if (supported !== null) return supported;
        const probe = document.createElement('canvas');
        let gl = null;
        try {
            gl = probe.getContext('webgl2', { failIfMajorPerformanceCaveat: !debugOptions().allowSoftware });
        } catch (_) { gl = null; }
        supported = !!gl;
        if (gl) {
            const lose = gl.getExtension('WEBGL_lose_context');
            if (lose) lose.loseContext();
        }
        return supported;
    }

    function startingLevel() {
        const phone = window.innerWidth < NARROW || window.innerHeight < NARROW
            || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 900);
        if (phone) return LADDER.length - 1;
        const cores = navigator.hardwareConcurrency || 8;
        return cores <= 4 ? 3 : 0;
    }

    function currentTier() {
        return quality.fixed || LADDER[quality.level].tier;
    }

    function pixelRatio() {
        const tier = currentTier();
        // phones have dense screens and few pixels: the low tier may stay sharp there
        const wanted = tier === 'low' && width < NARROW ? 1.5 : quality.fixed ? (tier === 'high' ? 1.5 : tier === 'medium' ? 1.25 : 1)
            : LADDER[quality.level].dpr;
        return Math.min(window.devicePixelRatio || 1, wanted, Math.sqrt(MAX_PIXELS[tier] / Math.max(1, width * height)));
    }

    function measureWindow() {
        width = Math.max(1, document.documentElement.clientWidth || window.innerWidth);
        height = Math.max(1, window.innerHeight);
    }

    function ensureCanvas() {
        if (canvas && canvas.isConnected) return;
        canvas = document.createElement('canvas');
        canvas.id = 'ocean-aquarium-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        Object.assign(canvas.style, {
            position: 'fixed', top: '0', left: '0', width: '100%', height: '100%',
            pointerEvents: 'none', zIndex: '0', opacity: '0',
            transition: 'opacity ' + FADE_MS + 'ms ease'
        });
        const mine = canvas;
        mine.addEventListener('webglcontextlost', function (event) {
            // our own forceContextLoss() on dispose ends up here too: the canvas is no longer current then
            if (mine !== canvas) return;
            event.preventDefault();
            lost = true;
            stopLoop();
            hide();
            // free everything now: deleting objects of a lost context is silent, after the restore it is not
            if (scene) {
                scene.dispose(true);
                scene = null;
            }
        });
        mine.addEventListener('webglcontextrestored', function () {
            if (mine !== canvas) return;
            stop();
            // the restored context of the old canvas is not used again
            const gl = mine.getContext('webgl2');
            const lose = gl && gl.getExtension('WEBGL_lose_context');
            if (lose) lose.loseContext();
            if (restoreTried) {
                failed = true;
                return;
            }
            restoreTried = true;
            sync();
        });
        document.body.insertBefore(canvas, document.body.firstChild);
    }

    function show() {
        if (!canvas) return;
        canvas.style.opacity = '1';
        document.documentElement.dataset.oceanAquarium = 'on';
    }

    function hide() {
        if (canvas) canvas.style.opacity = '0';
        delete document.documentElement.dataset.oceanAquarium;
    }

    function resetMeter(now) {
        quality.since = now;
        quality.frames = 0;
        quality.interval = 0;
    }

    function step(direction, now) {
        const next = quality.level + direction;
        if (next < quality.best || next >= LADDER.length) return;
        // a step up that has to be taken back is never tried again
        if (direction > 0 && quality.lastUp) quality.lockedUp = true;
        quality.lastUp = direction < 0;
        quality.level = next;
        scene.setTier(currentTier());
        scene.resize(width, height, pixelRatio());
        resetMeter(now + 500);
    }

    function govern(now, interval) {
        if (quality.fixed || now < quality.since) return;
        quality.frames += 1;
        quality.interval += interval;
        if (now - quality.since < STEP_MS || quality.frames < 20) return;
        const average = quality.interval / quality.frames;
        const gpu = scene.stats().gpuMs;
        const budget = currentTier() === 'low' ? 33.4 : 16.7;
        // Slow pictures with an idle GPU are not ours to fix (power saving, a busy page): lowering the quality
        // would not help. A GPU that barely keeps up counts even while the pictures are still on time.
        const slow = average > budget * 1.3 && !(gpu !== undefined && gpu < budget * 0.3);
        if (slow || (gpu !== undefined && gpu > budget * 0.95)) step(1, now);
        else if (!quality.lockedUp && gpu !== undefined && gpu < budget * 0.3 && average < budget * 1.1) step(-1, now);
        resetMeter(Math.max(quality.since, now));
    }

    function frame(now) {
        animationId = null;
        if (!active || !scene || !animated || lost) return;
        animationId = window.requestAnimationFrame(frame);
        const elapsed = now - lastFrame;
        // A backdrop must not burn power: at most about 72 pictures a second on fast screens, 30 on the low
        // tier and while the user works in another window.
        const background = !document.hasFocus();
        if (elapsed < (background || currentTier() === 'low' ? 30 : 13)) return;
        const dt = Math.min(Math.max(elapsed, 0) / 1000, MAX_DT);
        lastFrame = now;
        sceneTime += dt;
        scene.frame(sceneTime, dt, { pointer: pointer, busy: busy });
        if (canvas.style.opacity !== '1') show();
        // the reduced rate of a background window says nothing about the speed of the machine
        if (background) resetMeter(now);
        else govern(now, elapsed);
    }

    function startLoop() {
        if (animationId || !animated || !scene || document.hidden || lost) return;
        lastFrame = performance.now();
        resetMeter(lastFrame + 1500);
        animationId = window.requestAnimationFrame(frame);
    }

    function stopLoop() {
        if (animationId) {
            window.cancelAnimationFrame(animationId);
            animationId = null;
        }
    }

    // Keeps only the chain started last: a superseded one must not clear the pointer of the live one.
    function settle(pending, myGeneration) {
        if (loading === pending) loading = null;
        return myGeneration === generation;
    }

    function start() {
        if (active || failed || !shouldRun() || !document.body) return;
        // a load that stop() already superseded must not block a restart
        if (loading && loadingGeneration === generation) return;
        if (!webgl2Available()) {
            failed = true;
            console.warn('[OceanAquarium] WebGL2 is not available, the still picture stays.');
            return;
        }
        const options = debugOptions();
        measureWindow();
        ensureCanvas();
        lost = false;
        const activity = window.AuraChatActivity;
        busy = !!(activity && typeof activity.snapshot === 'function' && activity.snapshot().busy);
        quality.best = startingLevel();
        quality.level = quality.best;
        quality.fixed = options.tier || null;
        quality.lockedUp = false;
        quality.lastUp = false;

        const myGeneration = ++generation;
        const myCanvas = canvas;
        animated = !prefersReducedMotion();
        abort = window.AbortController ? new AbortController() : null;
        const signal = abort ? abort.signal : undefined;
        const pending = import(versioned(BUNDLE)).then(function (module) {
            if (myGeneration !== generation || !shouldRun()) return null;
            return module.createOceanAquarium({
                canvas: myCanvas, width: width, height: height, dpr: pixelRatio(), tier: currentTier(),
                seed: options.seed || ((Math.floor(Math.random() * 0xffffffff) >>> 0) || 1),
                base: KIT, versionedURL: versioned, reducedMotion: !animated, signal: signal,
                firstWhaleDelay: options.firstWhaleDelay, freezeTime: options.freezeTime,
                allowSoftware: options.allowSoftware,
                onEvent: function (name) {
                    const bus = window.AuraChatActivity;
                    if (bus && typeof bus.emit === 'function') bus.emit('scene:' + name);
                }
            });
        }).then(function (created) {
            const current = settle(pending, myGeneration);
            if (created && current && shouldRun() && !lost) {
                scene = created;
                active = true;
                sceneTime = 0;
                scene.debug.profile(true);
                // the window may have changed while loading
                measureWindow();
                scene.resize(width, height, pixelRatio());
                if (animated) {
                    startLoop();
                } else {
                    scene.stillFrame();
                    show();
                }
                return;
            }
            if (created) created.dispose();
            // superseded while loading: look at the state as it is now
            if (!current) sync();
        }).catch(function (err) {
            const current = settle(pending, myGeneration);
            if (current) {
                console.warn('[OceanAquarium] aquarium unavailable:', err);
                stop();
                failed = true;
            } else {
                sync();
            }
        });
        loading = pending;
        loadingGeneration = myGeneration;
    }

    function stop() {
        generation += 1;
        active = false;
        stopLoop();
        if (abort) {
            abort.abort();
            abort = null;
        }
        hide();
        const old = canvas;
        canvas = null;
        if (scene) {
            scene.dispose();
            scene = null;
        }
        if (old && old.parentNode) old.parentNode.removeChild(old);
    }

    function refresh() {
        if (!active) return;
        measureWindow();
        if (!scene || lost) return;
        scene.resize(width, height, pixelRatio());
        if (!animated) scene.stillFrame();
        // a paused loop (hidden tab) keeps the old picture stretched until it resumes
    }

    function sync() {
        // a real theme change away from Ocean lifts the failure latch, so picking Ocean again retries once
        if (!shouldRun()) {
            failed = false;
            restoreTried = false;
            if (active || loading || canvas) stop();
            return;
        }
        if (!active) start();
        else refresh();
    }

    function onActivity(event) {
        const type = event && event.detail && event.detail.type;
        if (!type) return;
        if (type === 'busy') busy = true;
        else if (type === 'idle') busy = false;
        if (scene && animated) scene.activity(type);
    }

    function attachObservers() {
        if (listenersAttached) return;
        listenersAttached = true;

        window.addEventListener('resize', refresh);
        window.addEventListener('aurago:themechange', sync);
        window.addEventListener('aurago:chat-activity', onActivity);

        document.addEventListener('visibilitychange', function () {
            if (!active) return;
            if (document.hidden) stopLoop();
            else {
                refresh();
                startLoop();
            }
        });

        const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
        if (motionQuery && typeof motionQuery.addEventListener === 'function') {
            motionQuery.addEventListener('change', function () {
                // also drops a load in flight: it would start with the old `animated` value
                if (active || loading) stop();
                sync();
            });
        }

        new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

        window.addEventListener('pointermove', function (event) {
            if (!width || !height) return;
            pointer.x = Math.min(1, Math.max(0, event.clientX / width));
            pointer.y = Math.min(1, Math.max(0, event.clientY / height));
            pointer.active = event.pointerType !== 'touch';
        }, { passive: true });
        document.addEventListener('mouseleave', function () { pointer.active = false; });
    }

    function stats() {
        const base = scene ? scene.stats() : {};
        return Object.assign({ running: active, reducedMotion: !animated, ready: false }, base);
    }

    window.AuraGoOceanAquarium = { start: start, stop: stop, sync: sync };
    window.__auraOceanAquarium = {
        stats: stats,
        // test seam: the scene's measuring functions
        debug: function () { return scene ? scene.debug : null; }
    };

    attachObservers();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync, { once: true });
    else sync();
})();
