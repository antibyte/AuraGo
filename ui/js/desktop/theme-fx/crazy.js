(function () {
    'use strict';

    // Crazy theme effects, "the paper theatre": the living stage behind the shell (paper-theatre-scene.js) and what happens to the
    // windows (paper-theatre-acts.js). This file connects both with the window events, the pointer, the notices and the sounds,
    // and turns the eye in the taskbar.

    const BLOCKERS = '.vd-window, .vd-icon, .vd-widget, .vd-taskbar, .vd-dock, .vd-start-menu, .vd-context-menu, .vd-modal-backdrop, .vd-toast-container, .vd-global-menu, .vd-radial-menu, .vd-sip-phone-gadget, button, a, input, textarea, select, [contenteditable]';
    const TAP_MAX_MS = 500, TAP_SLOP_PX = 8, CLICK_INTERVAL_MS = 160, MAX_COLUMNS = 3, SETTLE_MS = 260, LIP = 13;   // LIP: the upper lip of the taskbar (css/desktop-theme-crazy.css) stands above its box
    const SOUNDS = { professor: 'menu.open', sky: 'ui.toggle.on', foot: 'window.close', cow: 'notify.info', giraffe: 'notify.info', octopus: 'notify.message', moustache: 'ui.select', eye: 'ui.tick', walker: 'ui.select' };

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    function rectFor(record) {
        const measured = record && record.element && typeof record.element.getBoundingClientRect === 'function' ? record.element.getBoundingClientRect() : record && record.rect;
        if (!measured) return null;
        const x = Number(measured.x ?? measured.left), y = Number(measured.y ?? measured.top), width = Number(measured.width), height = Number(measured.height);
        return Number.isFinite(x) && Number.isFinite(y) && width > 0 && height > 0 ? { x, y, width, height } : null;
    }
    const usable = record => !!record && record.visible !== false && !record.minimized;

    function start({ layer, signal, options }) {
        const motion = !!(options && options.motion), withScene = !!(options && options.wallpaper === 'crazy');
        let width = 1, height = 1, floor = 1, left = 0, stopped = false, paused = false, lastError = '', scene = null, acts = null, observer = null, watcher = null;
        let records = new Map(), coverage = 0, software = false, tap = null, lastClickAt = 0, unread = 0, hoverRaf = 0, pointer = null, eye = null, socket = null;

        function noteError(stage, error) {
            lastError = String(stage) + ': ' + String(error && error.message ? error.message : error || 'unknown failure').slice(0, 240);
            if (window.console && typeof window.console.warn === 'function') console.warn('[crazy FX] ' + lastError);
        }
        function measure() {
            width = Math.max(1, layer.clientWidth || window.innerWidth || 1);
            height = Math.max(1, layer.clientHeight || window.innerHeight || 1);
            const shelf = document.querySelector('.vd-taskbar, .vd-dock'), rect = shelf && shelf.getBoundingClientRect();
            floor = rect && rect.height > 0 && rect.top > height * .5 ? rect.top - LIP : height;
            left = 0;                                                   // the soloists stand to the right of the icon columns
            for (const icon of document.querySelectorAll('#vd-icons .vd-icon, .vd-icons .vd-icon')) {
                const r = icon.getBoundingClientRect();
                if (r.width && r.left < r.width * MAX_COLUMNS && r.right < width * .3) left = Math.max(left, r.right);
            }
            eye = document.querySelector('.vd-taskbar .vd-start-button');
            const at = eye && eye.getBoundingClientRect(); socket = at && at.width ? [at.x + at.width / 2, at.y + at.height / 2] : null;
        }
        function refresh() {
            const api = window.AuraDesktopWindowEffects;
            if (!api || typeof api.snapshot !== 'function') return;
            try {
                const source = api.snapshot(), next = new Map();
                if (!Array.isArray(source)) return;
                coverage = 0;
                for (const record of source) {
                    if (!usable(record) || record.id == null) continue;
                    const rect = rectFor(record);
                    if (!rect) continue;
                    next.set(String(record.id), rect);
                    const w = Math.min(rect.x + rect.width, width) - Math.max(rect.x, 0), h = Math.min(rect.y + rect.height, floor) - Math.max(rect.y, 0);
                    if (w > 0 && h > 0) coverage = Math.max(coverage, w * h / Math.max(1, width * floor));
                }
                records = next;
            } catch (_) { /* the shell can dispose while a snapshot is being read */ }
        }
        function sound(eventName, strength, x) {
            if (!motion || document.hidden || !eventName || !window.DesktopSounds || typeof window.DesktopSounds.play !== 'function') return;
            try { window.DesktopSounds.play(eventName, { strength, pan: clamp(x / Math.max(1, width) * 2 - 1, -1, 1) }); } catch (_) { /* sound support is optional */ }
        }
        function taskButton(id) {
            const button = Array.from(document.querySelectorAll('.vd-taskbar [data-window-id], .vd-taskbar [data-id]')).find(b => (b.dataset.windowId || b.dataset.id) === id), r = button && button.getBoundingClientRect();
            return r && r.width ? [r.x + r.width / 2, floor + 14] : [width / 2, floor + 14];
        }

        function onWindowEvent(event) {
            const record = event && event.detail;
            if (stopped || !record || record.id == null) return;
            const id = String(record.id), known = records.get(id), rect = rectFor(record) || known, live = motion && acts && !paused && !record.silent && !!rect;
            if (live) {
                const { phase } = record;
                if (phase === 'open' && usable(record)) acts.open(rect);
                else if (phase === 'close') { if (known && acts.close(record.element, known) === 'stomp' && scene) scene.lendFoot(); }
                else if (phase === 'minimize') acts.tongue(known || rect, taskButton(id), false);
                else if (phase === 'restore') acts.tongue(rect, taskButton(id), true);
                else if (phase === 'maximize' || phase === 'snap') window.setTimeout(() => { if (!stopped && acts) { const now = rectFor(record); if (now) acts.settleDown(now); } }, SETTLE_MS);
                else if (phase === 'drag') acts.run(rect);
                else if (phase === 'drag-end') acts.halt();
            }
            refresh();
        }

        const bare = target => !!(target && target.closest && target.closest('.vd-workspace') && !target.closest(BLOCKERS));
        function press(x, y) {                                          // a figure answers, the bare paper goes off with a bang
            const now = performance.now();
            if (!motion || paused || now - lastClickAt < CLICK_INTERVAL_MS) return '';
            lastClickAt = now;
            const answer = scene ? scene.touch(x, y) : '';
            if (answer) sound(SOUNDS[answer.replace(/\d+$/, '')], .7, x);
            else if (acts) { acts.burst(x, y, 150); sound('ui.tick', .5, x); }
            return answer;
        }
        function onPointerDown(event) {
            if (event.button || !bare(event.target)) { tap = null; return; }
            if (event.pointerType === 'touch') tap = { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now() };
            else press(event.clientX, event.clientY);
        }
        function onPointerEnd(event) {
            if (tap && event.type === 'pointerup' && event.pointerId === tap.id && performance.now() - tap.at < TAP_MAX_MS && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < TAP_SLOP_PX) press(tap.x, tap.y);
            tap = null;
        }
        function onPointerMove(event) {                                 // every eye follows, also the one in the taskbar
            if (event.pointerType === 'touch') return;
            pointer = [event.clientX, event.clientY];
            if (!hoverRaf) hoverRaf = requestAnimationFrame(() => {
                hoverRaf = 0;
                if (stopped || !pointer) return;
                if (scene) scene.look(pointer[0], pointer[1]);
                if (eye && socket) {
                    const dx = pointer[0] - socket[0], dy = pointer[1] - socket[1], d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260);
                    eye.style.setProperty('--vd-theme-crazy-eye-x', (dx / d * k).toFixed(2)); eye.style.setProperty('--vd-theme-crazy-eye-y', (dy / d * k).toFixed(2));
                }
            });
        }
        function onPointerLeave() { pointer = null; if (scene) scene.leave(); }
        function onResize() { if (stopped) return; measure(); refresh(); if (scene) scene.resize(); }

        function status() {                                             // unread notices open the professor's head
            const badge = document.getElementById('vd-notification-badge'), dot = document.getElementById('vd-ws-state');
            unread = badge && !badge.hidden ? parseInt(badge.textContent, 10) || 0 : 0;
            if (scene) scene.setStatus({ unread, online: !dot || dot.dataset.state !== 'offline' });
        }
        function pause() { if (paused) return; paused = true; if (scene) scene.pause(); if (acts) acts.pause(); }
        function resume() { if (!paused || stopped) return; paused = false; if (scene) scene.resume(); if (acts) acts.resume(); }

        // Test and debug hooks (AuraDesktopThemeFx.command): hour of the day, frozen clock, opening, backdrop, incident, quality lock, a pressed figure.
        function command(name, payload) {
            const number = key => (payload && payload[key] != null && Number.isFinite(Number(payload[key])) ? Number(payload[key]) : null);
            if (name === 'crazy.exit' && acts) acts.next(String(payload && payload.kind));
            if (scene) {
                if (name === 'crazy.time') scene.setHour(number('hour'));
                else if (name === 'crazy.freeze') scene.setFreeze(number('t'));
                else if (name === 'crazy.opening') scene.setOpening(number('k') || 0);
                else if (name === 'crazy.backdrop') scene.setBackdrop(number('n') || 0);
                else if (name === 'crazy.gag') scene.setGag(String(payload && payload.name));
                else if (name === 'crazy.quality') scene.setQuality(number('level'));
                else if (name === 'crazy.press') return press(number('x') || 0, number('y') || 0);
            }
            return scene ? scene.inspect() : null;
        }
        function inspect() {
            const stage = scene ? scene.inspect() : null, act = acts ? acts.inspect() : { live: 0, legs: false, played: [], loaded: 0 };
            return {
                activeId: 'crazy', motion, paused, wallpaper: withScene, renderer: scene ? 'webgl2' : withScene ? 'poster' : 'none', software, ready: !scene || !!(stage && stage.ready), rendererReady: !!(stage && stage.ready), frameCount: stage ? stage.frames : 0, scene: stage,
                acts: act, rafPending: !!(stage && stage.running), windowCount: records.size, coverage: Math.round(coverage * 100) / 100, error: lastError
            };
        }
        function stop() {
            if (stopped) return;
            stopped = true;
            if (observer) observer.disconnect();
            if (watcher) watcher.disconnect();
            if (scene) scene.dispose();
            if (acts) acts.dispose();
            if (hoverRaf) cancelAnimationFrame(hoverRaf);
            if (eye) { eye.style.removeProperty('--vd-theme-crazy-eye-x'); eye.style.removeProperty('--vd-theme-crazy-eye-y'); }
            scene = acts = eye = null; records.clear();
        }

        measure(); refresh();
        if (withScene) {
            try {
                scene = window.AuraPaperTheatre.create({ motion, noteError, readState: () => ({ width, height, floor, left, coverage, windows: records.size }), onThump: x => sound('window.close', .5, x) });
                software = !scene;                                      // no graphics card: the poster is the wallpaper
            } catch (error) { scene = null; noteError('paper theatre', error); }
        }
        if (motion && typeof Element.prototype.animate === 'function') acts = window.AuraPaperTheatreActs.create({ layer, size: () => ({ width, height }), floorAt: () => floor, thump: () => { if (scene) scene.thump(); } });
        status();
        if (typeof ResizeObserver === 'function') { observer = new ResizeObserver(onResize); observer.observe(layer); const icons = document.getElementById('vd-icons'); if (icons) observer.observe(icons); }
        if (typeof MutationObserver === 'function') {
            watcher = new MutationObserver(status);
            for (const id of ['vd-notification-badge', 'vd-ws-state']) { const node = document.getElementById(id); if (node) watcher.observe(node, { attributes: true, childList: true, characterData: true, subtree: true }); }
        }
        window.addEventListener('resize', onResize, { passive: true, signal });
        window.addEventListener('aurago:desktop-window', onWindowEvent, { signal });
        window.addEventListener('aurago:desktop-windows-refresh', refresh, { signal });
        window.addEventListener('aurago:desktop-apps', onResize, { signal });
        if (motion) {
            document.addEventListener('pointermove', onPointerMove, { passive: true, signal });
            document.documentElement.addEventListener('pointerleave', onPointerLeave, { passive: true, signal });
            document.addEventListener('pointerdown', onPointerDown, { passive: true, signal });
            document.addEventListener('pointerup', onPointerEnd, { passive: true, signal });
            document.addEventListener('pointercancel', onPointerEnd, { passive: true, signal });
        }
        if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', stop, { once: true });
        return { pause, resume, stop, inspect, command };
    }

    window.AuraDesktopThemeFx.register('crazy', { start });
})();
