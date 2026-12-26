// Quiet mode (the interface fades while the visitor only looks) and the large place names.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const KEY = 'aurago.desktop.sysworld.quiet', IDLE = 6000, PLACE = 4000;

    NS.createQuiet = function (inst, menuOpen) {
        const root = inst.root;
        let enabled = true, timer = 0, mode = 'orbit', flying = false, scoping = false, arrival = false, quiet = false, disposed = false;
        try { enabled = localStorage.getItem(KEY) !== 'off'; } catch (_) {}
        const wanted = () => enabled && (arrival || flying || scoping || mode === 'street' || mode === 'tour');
        // Keyboard focus inside the interface keeps it: the canvas and the root are not panels.
        const busy = () => {
            const a = document.activeElement;
            return menuOpen() || (a && a !== root && root.contains(a) && !a.classList.contains('sysworld-gl') && a.matches(':focus-visible'));
        };
        const set = value => { if (quiet !== value) { quiet = value; root.classList.toggle('sw-quiet', value); } };
        const arm = () => {
            clearTimeout(timer);
            if (disposed || !wanted()) return;
            timer = setTimeout(() => { if (busy()) arm(); else set(true); }, IDLE);
        };
        let lastMove = 0;
        const wake = e => {
            if (e?.type === 'pointermove') {
                const now = performance.now(); if (!quiet && now - lastMove < 250) return; lastMove = now;
            }
            if (e && e.type !== 'focusin' && e.type !== 'pointermove') arrival = false;
            set(false); arm();
        };
        const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focusin'];
        for (const type of events) root.addEventListener(type, wake, { capture: true, passive: true });
        return {
            enabled: () => enabled,
            enable(on) { enabled = !!on; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (_) {} set(false); arm(); },
            mode(value) { if (mode !== value) { mode = value; if (value === 'map') arrival = false; set(false); arm(); } },
            flying(on) { if (flying !== on) { flying = on; set(false); arm(); } },
            scoping(on) { if (scoping !== on) { scoping = on; set(false); arm(); } },
            // The opening shot starts quiet: the interface stays back until the shot ends or the visitor does something.
            arrival(on) {
                arrival = !!on && mode === 'orbit';
                clearTimeout(timer);
                if (arrival && enabled && !busy()) set(true); else { set(false); arm(); }
            },
            wake,
            dispose() { disposed = true; clearTimeout(timer); for (const type of events) root.removeEventListener(type, wake, { capture: true }); root.classList.remove('sw-quiet'); },
        };
    };

    NS.createPlaces = function (inst, shell) {
        const { el } = NS.hudKit;
        const card = el('div', 'sw-place'), name = el('strong'), line = el('span'), spoken = el('div', 'sw-sr');
        card.append(name, line); card.hidden = true; card.setAttribute('aria-hidden', 'true'); spoken.setAttribute('aria-live', 'polite'); shell.append(card, spoken);
        let current = '', timer = 0, held = false;
        const hide = () => { clearTimeout(timer); card.hidden = true; };
        return {
            // {id, name, line, hold?}: announced once per arrival; null when the visitor is in no named place. A text to
            // read brings its own time in ms and goes when it is taken back.
            show(place) {
                if (!place) { if (held) hide(); current = ''; held = false; return; }
                if (place.id === current) return;
                current = place.id; held = !!place.hold;
                card.hidden = true; card.style.animationDuration = place.hold ? place.hold + 'ms' : ''; void card.offsetWidth;
                name.textContent = place.name; line.textContent = place.line || '';
                card.hidden = false; spoken.textContent = [place.name, place.line].filter(Boolean).join(', ');
                clearTimeout(timer); timer = setTimeout(hide, place.hold || PLACE);
            },
            reset() { current = ''; hide(); },
            hide,
            dispose() { clearTimeout(timer); card.remove(); spoken.remove(); },
        };
    };
})();
