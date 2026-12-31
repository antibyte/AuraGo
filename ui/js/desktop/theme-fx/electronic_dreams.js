(function () {
    'use strict';

    // Electronic Dreams theme effects, "the night sketchbook": the living drawing board behind the shell
    // (night-sketchbook-scene.js) and the pencil work around the windows (night-sketchbook-marks.js). This file connects both
    // with the window events, the pointer, the notices and the sounds.

    const BLOCKERS = '.vd-window, .vd-icon, .vd-widget, .vd-taskbar, .vd-dock, .vd-start-menu, .vd-context-menu, .vd-modal-backdrop, .vd-toast-container, .vd-global-menu, .vd-radial-menu, .vd-sip-phone-gadget, button, a, input, textarea, select, [contenteditable]';
    const NOTES = ['moon', 'valve', 'on', 'off', 'whale', 'flower', 'sheep', 'battery', 'clock', 'bells', 'counter'];
    const TAP_MAX_MS = 500, TAP_SLOP_PX = 8, CLICK_INTERVAL_MS = 180, MAX_COLUMNS = 3, NIGHT = '--vd-theme-dreams-night', NIGHT_INTERVAL_MS = 30000;
    const SOUNDS = { switch: 'ui.toggle.on', bulb: 'ui.toggle.on', bells: 'notify.info', horn: 'notify.message', whale: 'menu.open', counter: 'ui.select', cat: 'ui.tick', clock: 'ui.tick', wheel: 'ui.select', morse: 'ui.tick', moon: 'ui.select', gopher: 'ui.select' };

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    function rectFor(record) {
        const measured = record && record.element && typeof record.element.getBoundingClientRect === 'function' ? record.element.getBoundingClientRect() : record && record.rect;
        if (!measured) return null;
        const x = Number(measured.x ?? measured.left), y = Number(measured.y ?? measured.top), width = Number(measured.width), height = Number(measured.height);
        return Number.isFinite(x) && Number.isFinite(y) && width > 0 && height > 0 ? { x, y, width, height } : null;
    }
    const usable = record => !!record && record.visible !== false && !record.minimized;

    function start({ layer, signal, options }) {
        const motion = !!(options && options.motion), withScene = !!(options && options.wallpaper === 'electronic_dreams');
        let width = 1, height = 1, floor = 1, left = 0, stopped = false, paused = false, lastError = '', scene = null, marks = null, observer = null, watcher = null;
        let records = new Map(), coverage = 0, software = false, tap = null, lastClickAt = 0, nightTimer = 0, unread = 0, marker = null, hoverRaf = 0, pointer = null;

        function noteError(stage, error) {
            lastError = String(stage) + ': ' + String(error && error.message ? error.message : error || 'unknown failure').slice(0, 240);
            if (window.console && typeof window.console.warn === 'function') console.warn('[electronic_dreams FX] ' + lastError);
        }
        function readWords() {
            const out = {};
            for (const key of NOTES) { const id = 'desktop.dreams_note_' + key, value = typeof window.t === 'function' ? window.t(id) : ''; out[key] = value && value !== id ? value : ''; }
            return out;
        }

        function measure() {
            width = Math.max(1, layer.clientWidth || window.innerWidth || 1);
            height = Math.max(1, layer.clientHeight || window.innerHeight || 1);
            const shelf = document.querySelector('.vd-taskbar, .vd-dock'), rect = shelf && shelf.getBoundingClientRect();
            floor = rect && rect.height > 0 && rect.top > height * .5 ? rect.top : height;
            left = 0;                                                   // the machine starts to the right of the icon columns
            for (const icon of document.querySelectorAll('#vd-icons .vd-icon, .vd-icons .vd-icon')) {
                const r = icon.getBoundingClientRect();
                if (r.width && r.left < r.width * MAX_COLUMNS && r.right < width * .3) left = Math.max(left, r.right);
            }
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
        // Rectangles of this very frame: windows glide while they open, snap and maximise.
        function windowsNow() {
            const out = [];
            for (const element of document.querySelectorAll('.vd-window')) {
                if (element.classList.contains('minimized') || element.hidden) continue;
                const r = element.getBoundingClientRect(); if (r.width > 0 && r.height > 0) out.push({ x: r.x, y: r.y, width: r.width, height: r.height });
            }
            return out;
        }
        function sound(eventName, strength, x) {
            if (!motion || document.hidden || !eventName || !window.DesktopSounds || typeof window.DesktopSounds.play !== 'function') return;
            try { window.DesktopSounds.play(eventName, { strength, pan: clamp(x / Math.max(1, width) * 2 - 1, -1, 1) }); } catch (_) { /* sound support is optional */ }
        }
        function taskButton(id) {
            const button = Array.from(document.querySelectorAll('.vd-taskbar [data-window-id], .vd-taskbar [data-id]')).find(b => (b.dataset.windowId || b.dataset.id) === id), r = button && button.getBoundingClientRect();
            return r && r.width ? [r.x + r.width / 2, floor] : [width / 2, floor];
        }

        function onWindowEvent(event) {
            const record = event && event.detail;
            if (stopped || !record || record.id == null) return;
            const id = String(record.id), rect = rectFor(record) || records.get(id), live = motion && marks && !paused && !record.silent && !!rect;
            if (live) {
                const { phase } = record;
                if (phase === 'open' && usable(record)) marks.open(rect);
                else if (phase === 'close') marks.close(records.get(id) || rect);
                else if (phase === 'minimize') marks.send(records.get(id) || rect, taskButton(id), false);
                else if (phase === 'restore' || phase === 'maximize' || phase === 'snap') window.setTimeout(() => { if (!stopped && marks) { const now = rectFor(record); if (now) marks.open(now); } }, 230);
                else if (phase === 'drag' || phase === 'resize') marks.hold(rect);
                else if (phase === 'drag-end' || phase === 'resize-end') marks.release(rect);
            }
            refresh();
        }

        const bare = target => !!(target && target.closest && target.closest('.vd-workspace') && !target.closest(BLOCKERS));
        function press(x, y) {                                          // a part of the machine answers, the bare sheet gets a doodle
            const now = performance.now();
            if (!motion || paused || now - lastClickAt < CLICK_INTERVAL_MS) return;
            lastClickAt = now;
            const answer = scene ? scene.touch(x, y) : null;
            if (answer) sound(!answer.on && (answer.id === 'switch' || answer.id === 'bulb') ? 'ui.toggle.off' : SOUNDS[answer.id], .7, x);
            else if (marks) { marks.scribble(x, y); sound('ui.tick', .35, x); }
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
        function onPointerMove(event) {                                 // light pool, raised part and the marker on the ruler
            if (event.pointerType === 'touch') return;
            pointer = { x: event.clientX, y: event.clientY, free: bare(event.target) };
            if (!hoverRaf) hoverRaf = requestAnimationFrame(() => {
                hoverRaf = 0;
                if (stopped || !pointer) return;
                if (scene) { if (pointer.free) scene.look(pointer.x, pointer.y); else scene.leave(); }
                if (marker) { marker.style.transform = `translate3d(${pointer.x.toFixed(1)}px,${floor.toFixed(1)}px,0)`; marker.style.opacity = floor < height ? '1' : '0'; }
            });
        }
        function onPointerLeave() { pointer = null; if (scene) scene.leave(); if (marker) marker.style.opacity = '0'; }
        function onResize() { if (stopped) return; measure(); refresh(); if (scene) scene.resize(); }

        function status() {                                             // unread notices light the lamp, a new one rings the bells
            const badge = document.getElementById('vd-notification-badge'), dot = document.getElementById('vd-ws-state');
            const count = badge && !badge.hidden ? parseInt(badge.textContent, 10) || 0 : 0;
            if (scene) { if (motion && count > unread) scene.ring(); scene.setStatus({ unread: count, online: !dot || dot.dataset.state !== 'offline' }); }
            unread = count;
        }

        function pause() { if (paused) return; paused = true; if (scene) scene.pause(); if (marks) marks.pause(); }
        function resume() { if (!paused || stopped) return; paused = false; if (scene) scene.resume(); if (marks) marks.resume(); }

        // Test and debug hooks (AuraDesktopThemeFx.command): hour of the day, frozen clock, opening, quality lock, a pressed part.
        function command(name, payload) {
            const number = key => (payload && payload[key] != null && Number.isFinite(Number(payload[key])) ? Number(payload[key]) : null);
            if (scene) {
                if (name === 'dreams.time') { scene.setHour(number('hour')); darken(); }
                else if (name === 'dreams.freeze') scene.setFreeze(number('t'));
                else if (name === 'dreams.opening') scene.setOpening(number('k') || 0);
                else if (name === 'dreams.quality') scene.setQuality(number('level'));
                else if (name === 'dreams.press') press(number('x') || 0, number('y') || 0);
            }
            return scene ? scene.inspect() : null;
        }
        function inspect() {
            const board = scene ? scene.inspect() : null, pencil = marks ? marks.inspect() : { marks: [], measuring: false, drawn: 0, running: false };
            return {
                activeId: 'electronic_dreams', motion, paused, wallpaper: withScene, renderer: scene ? 'webgl2' : withScene ? 'poster' : 'none', software, ready: !scene || !!(board && board.ready), rendererReady: !!(board && board.ready), frameCount: (board ? board.frames : 0) + pencil.drawn, scene: board,
                marks: pencil.marks, measuring: pencil.measuring, marksDrawn: pencil.drawn, rafPending: !!(board && board.running) || pencil.running, windowCount: records.size, coverage: Math.round(coverage * 100) / 100, error: lastError
            };
        }
        function stop() {
            if (stopped) return;
            stopped = true;
            if (observer) observer.disconnect();
            if (watcher) watcher.disconnect();
            if (scene) scene.dispose();
            if (marks) marks.dispose();
            if (marker) marker.remove();
            if (hoverRaf) cancelAnimationFrame(hoverRaf);
            window.clearInterval(nightTimer); document.body.style.removeProperty(NIGHT);
            scene = marks = marker = null; records.clear();
        }

        // The shell follows the hour of the board (or the clock when another wallpaper is shown).
        function darken() {
            const now = new Date(), hour = scene ? scene.inspect().hour : now.getHours() + now.getMinutes() / 60;
            document.body.style.setProperty(NIGHT, window.AuraNightSketchbook.moodAt(hour).night.toFixed(2));
        }

        measure(); refresh();
        if (withScene) {
            try {
                scene = window.AuraNightSketchbook.create({ motion, noteError, readWords, readState: () => ({ width, height, floor, left, coverage }) });
                software = !scene;                                      // no graphics card: the poster is the wallpaper
            } catch (error) { scene = null; noteError('sketchbook scene', error); }
        }
        if (motion) {
            marks = window.AuraNightSketchbookMarks.create({ layer, noteError, size: () => ({ width, height }), floorAt: () => floor, windows: windowsNow });
            marker = document.createElement('div'); marker.className = 'vd-fx-dreams-marker'; marker.setAttribute('aria-hidden', 'true'); layer.appendChild(marker);
        }
        status(); darken(); nightTimer = window.setInterval(darken, NIGHT_INTERVAL_MS);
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

    window.AuraDesktopThemeFx.register('electronic_dreams', { start });
})();
