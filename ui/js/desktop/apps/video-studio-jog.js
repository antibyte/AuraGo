(function () {
    'use strict';

    // The jog wheel of the two transports: a ridged wheel seen from the front that turns with the time. Dragging moves one
    // frame every 5 px (Shift: ten), the mouse wheel and the arrow keys one frame a step (Shift: ten). There is no run-on:
    // the picture stands where the pointer stands. Drawn on a canvas in the pixels of the screen.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const tr = (...args) => P.tr(...args);
    const PX_PER_FRAME = 5, FAST = 10;
    const RIDGES = 30; // on the half of the wheel that shows; one frame is half a ridge
    const TOUCHPAD_STEP = 30; // px of a touchpad that make one step; a notch of a mouse wheel is more
    // What a wheel moves: the project in the program monitor, the open item in the source monitor.
    const WHEELS = {
        timeline: { frame: s => s.frame, last: s => Math.max(P.projectDuration(s), s.frame), stop: s => s.preview.pause(), go: (s, frame) => P.seekTo(s, frame), playing: s => !!s.preview && s.preview.isPlaying() },
        source: { frame: s => s.sourceFrame || 0, last: s => P.sourceLast(s), stop: s => P.pauseSource(s), go: (s, frame) => P.seekSource(s, frame), playing: s => !!s.sourcePreview && s.sourcePreview.isPlaying() }
    };

    // name: 'timeline' or 'source'. label(key, English) gives escaped text.
    function jogMarkup(s, label, name) {
        const text = label('jogLabel', 'Move frame by frame');
        return `<div class="vs-jog" data-jog="${name || 'timeline'}" role="slider" tabindex="0" aria-label="${text}" title="${text}" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><canvas data-jog-face width="264" height="44" aria-hidden="true"></canvas></div>`;
    }

    // One picture of the wheel: ridges on a cylinder, wide and clear in the middle, thin and pale towards the sides.
    function drawWheel(ctx, width, height, turn, ink) {
        const radius = width / 2 - 3, step = Math.PI / RIDGES, from = ((turn % 1) + 1) % 1 * step;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = ink;
        for (let angle = -Math.PI / 2 + from; angle < Math.PI / 2; angle += step) {
            const near = Math.cos(angle), wide = 0.5 + near;
            ctx.globalAlpha = 0.1 + 0.46 * near * near;
            ctx.fillRect(width / 2 + radius * Math.sin(angle) - wide / 2, 4, wide, height - 8);
        }
        ctx.globalAlpha = 1;
    }
    function paint(s, jog) {
        const wheel = WHEELS[jog.name], ratio = Math.min(3, window.devicePixelRatio || 1);
        if (!jog.width || !s.project) return;
        const w = Math.round(jog.width * ratio), h = Math.round(jog.height * ratio), playing = wheel.playing(s);
        if (jog.face.width !== w || jog.face.height !== h) { jog.face.width = w; jog.face.height = h; }
        // The colour of the theme; while the film plays the known one is good enough.
        if (!jog.ink || !playing) jog.ink = getComputedStyle(jog.face).color;
        const ctx = jog.face.getContext('2d'), frame = Math.round(wheel.frame(s));
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        drawWheel(ctx, jog.width, jog.height, frame / 2, jog.ink);
        // Nobody listens to every frame of a running film.
        if (playing && document.activeElement !== jog.root) return;
        jog.root.setAttribute('aria-valuemax', String(Math.max(0, wheel.last(s))));
        jog.root.setAttribute('aria-valuenow', String(frame));
        jog.root.setAttribute('aria-valuetext', window.VideoStudioTime.formatTime(frame, s.project));
    }
    // Draws the wheel that shows, once per screen refresh.
    function paintJog(s) {
        if (!s.jogs || s.jogFrame) return;
        s.jogFrame = requestAnimationFrame(() => { s.jogFrame = 0; if (!s.disposed) s.jogs.forEach(jog => paint(s, jog)); });
    }

    function turnTo(s, jog, frame) {
        const wheel = WHEELS[jog.name], target = Math.max(0, Math.min(wheel.last(s), Math.round(frame)));
        if (target !== Math.round(wheel.frame(s))) wheel.go(s, target);
    }
    function turnBy(s, jog, frames) { WHEELS[jog.name].stop(s); turnTo(s, jog, WHEELS[jog.name].frame(s) + frames); }

    function wireJog(s, root) {
        const signal = s.abort.signal, jog = { name: root.dataset.jog, root, face: root.querySelector('[data-jog-face]'), width: 0, height: 0, ink: '' };
        let drag = null, rest = 0;
        root.addEventListener('pointerdown', event => {
            if (event.button !== 0 || !s.project) return;
            WHEELS[jog.name].stop(s);
            drag = { x: event.clientX, way: 0, from: Math.round(WHEELS[jog.name].frame(s)) };
            // Escape brings back the frame from which the wheel was turned.
            const from = drag.from;
            s.stageDrag = { cancel() { release(); turnTo(s, jog, from); } };
            if (P.tips) P.tips.hide(s);
            try { root.setPointerCapture(event.pointerId); } catch (_) { /* synthetic pointer */ }
            root.classList.add('is-dragging');
            // The keys stay with the editor, as after a click on the picture.
            s.app.focus({ preventScroll: true });
            event.preventDefault();
        }, { signal });
        root.addEventListener('pointermove', event => {
            if (!drag) return;
            // Shift counts for the way that is made while it is down.
            drag.way += (event.clientX - drag.x) * (event.shiftKey ? FAST : 1);
            drag.x = event.clientX;
            const wheel = WHEELS[jog.name], wish = drag.from + Math.round(drag.way / PX_PER_FRAME), last = wheel.last(s);
            // At either end the wheel stops with the picture; turning back works at once.
            if (wish < 0 || wish > last) drag.way = ((wish < 0 ? 0 : last) - drag.from) * PX_PER_FRAME;
            turnTo(s, jog, wish);
        }, { signal });
        const release = () => { if (!drag) return; drag = null; s.stageDrag = null; root.classList.remove('is-dragging'); };
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => root.addEventListener(name, release, { signal }));
        root.addEventListener('wheel', event => {
            if (!s.project || event.ctrlKey) return;
            event.preventDefault();
            const way = event.deltaY || event.deltaX;
            rest = Math.sign(way) === Math.sign(rest) ? rest + way : way;
            if (!event.deltaMode && Math.abs(rest) < TOUCHPAD_STEP) return;
            rest = 0;
            turnBy(s, jog, Math.sign(way) * (event.shiftKey ? FAST : 1));
        }, { signal, passive: false });
        const sizes = new ResizeObserver(() => { jog.width = jog.face.clientWidth; jog.height = jog.face.clientHeight; paintJog(s); });
        sizes.observe(jog.face);
        signal.addEventListener('abort', () => sizes.disconnect());
        return jog;
    }

    // The keys of a focused wheel. The other keys of the editor (space, J K L, I, O, M …) go on working there.
    function onKeyFirst(s, event) {
        const root = event.target.closest('[data-jog]'), jog = root && (s.jogs || []).find(item => item.root === root);
        if (!jog || !s.project || event.ctrlKey || event.metaKey || event.altKey) return false;
        const wheel = WHEELS[jog.name], second = Math.round(P.rateOf(s)), some = event.shiftKey ? FAST : 1;
        const by = { ArrowRight: some, ArrowUp: some, ArrowLeft: -some, ArrowDown: -some, PageUp: second, PageDown: -second }[event.key];
        if (by) turnBy(s, jog, by);
        else if (event.key === 'Home' || event.key === 'End') { wheel.stop(s); turnTo(s, jog, event.key === 'Home' ? 0 : wheel.last(s)); }
        else if (jog.name === 'source') return event.key !== 'Tab' && event.key !== 'Escape' && P.handleSourceKeys(s, event);
        else if (event.code === 'Space') P.togglePlay(s);
        else return P.handleNavKeys(s, event);
        event.preventDefault();
        return true;
    }

    function mount(s) {
        s.jogs = Array.from(s.host.querySelectorAll('[data-jog]'), root => wireJog(s, root));
        // Another theme has other colours, and another screen other pixels.
        const themes = new MutationObserver(() => paintJog(s));
        themes.observe(document.documentElement, { attributes: true });
        themes.observe(document.body, { attributes: true });
        window.addEventListener('resize', () => paintJog(s), { signal: s.abort.signal });
        s.abort.signal.addEventListener('abort', () => themes.disconnect());
    }

    (P.regions = P.regions || {}).jog = { ws: 'edit colour export', mount, render: paintJog };
    (P.onFrame = P.onFrame || []).push(paintJog);
    (P.onKeyFirst = P.onKeyFirst || []).push(onKeyFirst);
    Object.assign(P, { jogMarkup, paintJog });
})();
