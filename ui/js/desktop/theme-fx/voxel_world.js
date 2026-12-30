(function () {
    'use strict';

    // Voxel World theme effects: the live harbour behind the shell (voxel-harbour-scene.js) and the building blocks of the
    // windows (voxel-harbour-blocks.js). This file connects both with the window events, the pointer and the sounds.

    // A click on the bare desktop throws up a few crumbs and petals, unless it lands on any of these.
    const BURST_BLOCKERS = '.vd-window, .vd-icon, .vd-widget, .vd-taskbar, .vd-dock, .vd-start-menu, .vd-context-menu, .vd-modal-backdrop, .vd-toast-container, .vd-global-menu, .vd-radial-menu, .vd-sip-phone-gadget, button, a, input, textarea, select, [contenteditable]';
    const BURST_INTERVAL_MS = 350, SOUND_INTERVAL_MS = 250, SHED_INTERVAL_MS = 70;
    // A touch counts as a tap only when it ends soon and has hardly moved; otherwise it started a pan.
    const DUSK = '--vd-theme-voxel-dusk', DUSK_INTERVAL_MS = 30000;
    const TAP_MAX_MS = 500, TAP_SLOP_PX = 8;

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    function rectFor(record) {
        const measured = record && record.element && typeof record.element.getBoundingClientRect === 'function' ? record.element.getBoundingClientRect() : record && record.rect;
        if (!measured) return null;
        const x = Number(measured.x ?? measured.left), y = Number(measured.y ?? measured.top), width = Number(measured.width), height = Number(measured.height);
        return Number.isFinite(x) && Number.isFinite(y) && width > 0 && height > 0 ? { x, y, width, height } : null;
    }
    const usable = record => !!record && record.visible !== false && !record.minimized;

    function start({ layer, signal, options }) {
        const motion = !!(options && options.motion), withScene = !!(options && options.wallpaper === 'voxel_world');
        let width = 1, height = 1, stopped = false, paused = false, lastError = '', scene = null, blocks = null, observer = null;
        let records = new Map(), lastSoundAt = 0, lastBurstAt = 0, lastShedAt = 0, tap = null, coverage = 0, floor = 0, lanternTimer = 0, software = false;

        function noteError(stage, error) {
            lastError = String(stage) + ': ' + String(error && error.message ? error.message : error || 'unknown failure').slice(0, 240);
            if (window.console && typeof window.console.warn === 'function') console.warn('[voxel_world FX] ' + lastError);
        }

        function measure() {
            width = Math.max(1, layer.clientWidth || window.innerWidth || 1);
            height = Math.max(1, layer.clientHeight || window.innerHeight || 1);
            const shelf = document.querySelector('.vd-taskbar, .vd-dock'), rect = shelf && shelf.getBoundingClientRect();
            floor = rect && rect.height > 0 && rect.top > height * .5 ? rect.top + 3 : height;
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

        function sound(eventName, strength, x, material) {
            if (!motion || document.hidden || !window.DesktopSounds || typeof window.DesktopSounds.play !== 'function') return;
            const now = performance.now();
            if (now - lastSoundAt < SOUND_INTERVAL_MS) return;                  // a falling group has one audible texture
            lastSoundAt = now;
            try {
                window.DesktopSounds.play(eventName, { material, strength: clamp(strength, 0, 1), pan: clamp(x / Math.max(1, width) * 2 - 1, -1, 1) });
            } catch (_) { /* sound support is optional */ }
        }

        function onWindowEvent(event) {
            const record = event && event.detail;
            if (stopped || !record || record.id == null) return;
            const id = String(record.id), rect = rectFor(record) || records.get(id), loud = motion && blocks && !paused && !record.silent && !!rect;
            const velocity = record.velocity || {};
            if (loud && record.phase === 'open' && usable(record)) blocks.assemble(rect);
            else if (loud && record.phase === 'close') {
                blocks.crumble(rect, velocity, 1);
                sound('window.fracture', .7, rect.x + rect.width / 2, 'stone');
            } else if (loud && record.phase === 'minimize') blocks.crumble(rect, velocity, .55);
            else if (loud && (record.phase === 'maximize' || record.phase === 'snap' || record.phase === 'restore')) {
                window.setTimeout(() => { if (!stopped && blocks) { const now = rectFor(record) || rect; blocks.pulse(now); } }, 230);
            } else if (loud && record.phase === 'drag') {
                const speed = Math.hypot(Number(velocity.x) || 0, Number(velocity.y) || 0), now = performance.now();
                if (speed > 700 && now - lastShedAt > SHED_INTERVAL_MS) {
                    lastShedAt = now;
                    const trail = (Number(velocity.x) || 0) > 0 ? rect.x : rect.x + rect.width;
                    blocks.crumbs([[trail, rect.y + Math.random() * rect.height], [rect.x + Math.random() * rect.width, rect.y + rect.height]], { x: Number(velocity.x) || 0, y: 0 });
                }
            } else if (loud && record.phase === 'drag-end' && Math.abs(rect.y + rect.height - floor) < 14) {
                blocks.crumbs(Array.from({ length: 9 }, (_, i) => [rect.x + (i + Math.random()) / 9 * rect.width, floor - 4]), null);
                sound('window.impact', .5, rect.x + rect.width / 2, 'stone');
            }
            refresh();
        }

        function burstAt(x, y) {
            const now = performance.now();
            if (!motion || !blocks || paused || now - lastBurstAt < BURST_INTERVAL_MS) return;
            lastBurstAt = now;
            blocks.crumbs(Array.from({ length: 14 }, () => [x + (Math.random() - .5) * 16, y + (Math.random() - .5) * 10]), null, ['stone', 'ivory', 'leaf', 'blossom', 'brass']);
            sound('window.impact', .35, x, 'earth');
        }
        const bare = target => !!(target && target.closest && target.closest('.vd-workspace') && !target.closest(BURST_BLOCKERS));
        function onPointerDown(event) {
            if (event.button || !bare(event.target)) { tap = null; return; }
            if (event.pointerType === 'touch') tap = { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now() };
            else burstAt(event.clientX, event.clientY);
        }
        function onPointerEnd(event) {
            if (tap && event.type === 'pointerup' && event.pointerId === tap.id && performance.now() - tap.at < TAP_MAX_MS && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < TAP_SLOP_PX) burstAt(tap.x, tap.y);
            tap = null;
        }
        function onPointerMove(event) { if (scene && event.pointerType !== 'touch') scene.look(event.clientX / width, event.clientY / height); }
        function onResize() { if (stopped) return; measure(); refresh(); if (scene) scene.resize(); }

        function pause() { if (paused) return; paused = true; if (scene) scene.pause(); if (blocks) blocks.pause(); }
        function resume() { if (!paused || stopped) return; paused = false; if (scene) scene.resume(); if (blocks) blocks.resume(); }

        // Test and debug hooks (AuraDesktopThemeFx.command): hour of the day, frozen clock, quality lock.
        function command(name, payload) {
            const number = key => (payload && payload[key] != null && Number.isFinite(Number(payload[key])) ? Number(payload[key]) : null);
            if (scene) {
                if (name === 'voxel.time') { scene.setHour(number('hour')); lightLanterns(); }
                else if (name === 'voxel.freeze') scene.setFreeze(number('t'));
                else if (name === 'voxel.quality') scene.setQuality(number('level'));
            }
            return scene ? scene.inspect() : null;
        }
        function inspect() {
            const world = scene ? scene.inspect() : null, cubes = blocks ? blocks.inspect() : { count: 0, spawned: 0, landed: 0, running: false, samples: [], tones: [] };
            return {
                activeId: 'voxel_world', motion, paused, wallpaper: withScene, renderer: scene ? 'webgl2' : withScene ? 'poster' : 'none', software, rendererReady: !!(world && world.ready), scene: world,
                blockCount: cubes.count, blocksSpawned: cubes.spawned, blocksLanded: cubes.landed, blockSamples: cubes.samples, blockTones: cubes.tones, maxBlocks: window.AuraVoxelHarbourBlocks.max,
                rafPending: !!(world && world.running) || cubes.running, windowCount: records.size, coverage: Math.round(coverage * 100) / 100, error: lastError
            };
        }
        function stop() {
            if (stopped) return;
            stopped = true;
            if (observer) observer.disconnect();
            if (scene) scene.dispose();
            if (blocks) blocks.dispose();
            window.clearInterval(lanternTimer); document.body.style.removeProperty(DUSK);
            scene = blocks = null; records.clear();
        }

        // The lanterns of the taskbar follow the hour of the scene (or the clock when another wallpaper is shown).
        function lightLanterns() {
            const now = new Date(), hour = scene ? scene.inspect().hour : now.getHours() + now.getMinutes() / 60;
            document.body.style.setProperty(DUSK, window.AuraVoxelHarbour.moodAt(hour).dusk.toFixed(2));
        }

        measure(); refresh();
        if (withScene) {
            try {
                scene = window.AuraVoxelHarbour.create({ motion, noteError, readState: () => ({ width, height, coverage }) });
                software = !scene;                                      // no graphics card: the poster is the wallpaper
            } catch (error) { scene = null; noteError('harbour scene', error); }
        }
        if (motion) blocks = window.AuraVoxelHarbourBlocks.create({ layer, noteError, size: () => ({ width, height }), floorAt: () => floor, onLand: (power, x) => sound('window.impact', power * .8, x, 'stone') });
        lightLanterns(); lanternTimer = window.setInterval(lightLanterns, DUSK_INTERVAL_MS);
        if (typeof ResizeObserver === 'function') { observer = new ResizeObserver(onResize); observer.observe(layer); }
        window.addEventListener('resize', onResize, { passive: true, signal });
        window.addEventListener('aurago:desktop-window', onWindowEvent, { signal });
        window.addEventListener('aurago:desktop-windows-refresh', refresh, { signal });
        if (motion) {
            document.addEventListener('pointermove', onPointerMove, { passive: true, signal });
            document.addEventListener('pointerdown', onPointerDown, { passive: true, signal });
            document.addEventListener('pointerup', onPointerEnd, { passive: true, signal });
            document.addEventListener('pointercancel', onPointerEnd, { passive: true, signal });
        }
        if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', stop, { once: true });
        return { pause, resume, stop, inspect, command };
    }

    window.AuraDesktopThemeFx.register('voxel_world', { start });
})();
