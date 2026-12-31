(function () {
    'use strict';

    // Orbit theme effects: the live space scene behind the shell (orbit-scene.js) and its connection to the desktop. This file
    // owns the lifecycle, tells the scene how much of it the windows cover and answers clicks on the bare desktop. It never
    // writes styles while the pointer moves or a window is dragged: that was what made the old theme stutter.
    // Commands for tests: orbit.freeze {t}, orbit.quality {level}, orbit.ping {x, y}, orbit.capture {type, quality}, orbit.finish.

    // A click on the bare desktop (.vd-workspace) signals, unless it lands on any of these.
    const BLOCKERS = '.vd-window, .vd-icon, .vd-widget, .vd-taskbar, .vd-dock, .vd-start-menu, .vd-context-menu, .vd-modal-backdrop, .vd-toast-container, .vd-global-menu, .vd-radial-menu, .vd-sip-phone-gadget, button, a, input, textarea, select';
    const PING_INTERVAL_MS = 350, TAP_MAX_MS = 500, TAP_SLOP_PX = 8, SETTLE_MS = 450;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    function start({ layer, signal, options }) {
        const motion = !!(options && options.motion), withScene = !!(options && options.wallpaper === 'orbit');
        let width = 1, height = 1, usable = 1, coverage = 0, stopped = false, paused = false, software = false, lastError = '', scene = null, observer = null, tap = null, lastPing = 0, pings = 0, settle = 0;

        function noteError(stage, error) {
            lastError = String(stage) + ': ' + String(error && error.message ? error.message : error || 'unknown failure').slice(0, 240);
            if (window.console && typeof window.console.warn === 'function') console.warn('[orbit FX] ' + lastError);
        }
        function measure() {
            width = Math.max(1, layer.clientWidth || window.innerWidth || 1);
            height = Math.max(1, layer.clientHeight || window.innerHeight || 1);
            const bar = document.querySelector('.vd-taskbar, .vd-dock'), r = bar && bar.getBoundingClientRect();
            usable = r && r.height > 0 && r.top > height * .5 ? Math.max(1, r.top - Math.max(0, height - r.bottom)) : height;
        }
        // Share of the desktop above the taskbar that the largest window covers; a covered scene rests.
        function refresh() {
            const api = window.AuraDesktopWindowEffects;
            if (stopped || !scene || !api || typeof api.snapshot !== 'function') return;
            let largest = 0;
            try {
                for (const record of api.snapshot() || []) {
                    if (!record || record.visible === false || record.minimized) continue;
                    const r = record.element && record.element.getBoundingClientRect ? record.element.getBoundingClientRect() : record.rect;
                    if (!r) continue;
                    const x = Number(r.x ?? r.left), y = Number(r.y ?? r.top), w = Math.min(x + r.width, width) - Math.max(x, 0), h = Math.min(y + r.height, usable) - Math.max(y, 0);
                    if (w > 0 && h > 0) largest = Math.max(largest, w * h);
                }
            } catch (_) { /* the shell can dispose while a snapshot is being read */ }
            coverage = Math.min(1, largest / (width * usable));
        }
        // Only states that can cover the scene are measured, and only once the window has come to rest.
        function onWindowEvent(event) {
            const phase = event && event.detail && event.detail.phase;
            if (stopped || phase === 'drag' || phase === 'resize') return;
            if (settle) clearTimeout(settle);
            settle = window.setTimeout(() => { settle = 0; refresh(); }, SETTLE_MS);
            if (phase === 'close' || phase === 'minimize' || phase === 'drag-start') coverage = 0;
        }
        function onResize() { if (stopped) return; measure(); refresh(); if (scene) scene.resize(); }

        const bare = target => !!(target && target.closest && target.closest('.vd-workspace') && !target.closest(BLOCKERS));
        function ping(x, y, force) {
            const now = performance.now();
            if (!motion || paused || (!force && now - lastPing < PING_INTERVAL_MS)) return null;
            lastPing = now;
            const kind = scene ? scene.ping(x, y) : null;
            if (!kind) return null;
            pings++;
            if (!document.hidden && window.DesktopSounds && typeof window.DesktopSounds.play === 'function') {
                try { window.DesktopSounds.play('orbit.ping', { variant: kind === 'planet' ? 'large' : kind === 'rings' ? 'medium' : 'small', strength: .8, pan: clamp(x / width * 2 - 1, -1, 1) }); } catch (_) { /* sound support is optional */ }
            }
            return kind;
        }
        function onPointerDown(event) {                                 // a touch signals only as a short tap, else it was a pan
            tap = null;
            if (event.button || !bare(event.target)) return;
            if (event.pointerType !== 'touch') ping(event.clientX, event.clientY);
            else if (event.isPrimary) tap = { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now() };
        }
        function onPointerEnd(event) {
            if (tap && event.type === 'pointerup' && event.pointerId === tap.id && performance.now() - tap.at < TAP_MAX_MS && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < TAP_SLOP_PX) ping(event.clientX, event.clientY);
            tap = null;
        }

        function pause() { if (paused) return; paused = true; if (scene) scene.pause(); }
        function resume() { if (!paused || stopped) return; paused = false; if (scene) scene.resume(); }
        function command(name, payload) {
            const number = key => (payload && payload[key] != null && Number.isFinite(Number(payload[key])) ? Number(payload[key]) : null);
            if (!scene) return null;
            if (name === 'orbit.freeze') scene.setFreeze(number('t'));
            else if (name === 'orbit.quality') scene.setQuality(number('level'));
            else if (name === 'orbit.ping') return ping(number('x') || 0, number('y') || 0, true);
            else if (name === 'orbit.capture') return scene.capture(payload && payload.type, number('quality') || undefined);
            else if (name === 'orbit.finish') scene.finish();
            return scene.inspect();
        }
        function inspect() {
            const state = scene ? scene.inspect() : null;
            return { ready: !scene || state.ready, motion, paused, wallpaper: withScene ? 'orbit' : 'other', renderer: scene ? 'webgl2' : withScene ? 'poster' : 'none', software, scene: state, coverage: Math.round(coverage * 1000) / 1000, pings, error: lastError };
        }
        function stop() {
            if (stopped) return;
            stopped = true;
            if (observer) observer.disconnect();
            if (settle) clearTimeout(settle);
            if (scene) scene.dispose();
            scene = null;
        }

        measure();
        if (withScene) {
            try {
                scene = window.AuraOrbitScene.create({ motion, noteError, readState: () => ({ width, height, coverage }) });
                software = !scene;                                      // no graphics card: the poster is the wallpaper
            } catch (error) { scene = null; noteError('orbit scene', error); }
        }
        refresh();
        if (typeof ResizeObserver === 'function') { observer = new ResizeObserver(onResize); observer.observe(layer); }
        window.addEventListener('resize', onResize, { passive: true, signal });
        window.addEventListener('aurago:desktop-window', onWindowEvent, { passive: true, signal });
        window.addEventListener('aurago:desktop-windows-refresh', refresh, { passive: true, signal });
        if (motion && scene) {
            document.addEventListener('pointerdown', onPointerDown, { passive: true, signal });
            document.addEventListener('pointerup', onPointerEnd, { passive: true, signal });
            document.addEventListener('pointercancel', onPointerEnd, { passive: true, signal });
        }
        if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', stop, { once: true });
        return { pause, resume, stop, inspect, command };
    }

    window.AuraDesktopThemeFx.register('orbit', { start });
}());
