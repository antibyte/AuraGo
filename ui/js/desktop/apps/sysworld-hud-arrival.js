// Arrival and failure screen of System World: a render of the first shot of the opening flight, with real loading
// progress, so the screen dissolves into the live picture.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const STEPS = ['terrain', 'sea', 'city', 'gardens', 'residents'];
    NS.createArrival = function (inst, shell) {
        const L = inst.L, { el } = NS.hudKit;
        const screen = el('div', 'sw-arrival');
        let time = 'local';
        try { time = JSON.parse(localStorage.getItem('aurago.desktop.sysworld.environment') || '{}').time || 'local'; } catch (_) {}
        if (!['day', 'evening', 'night'].includes(time)) {
            const h = new Date().getHours();
            time = h >= 9 && h < 17 ? 'day' : (h >= 6 && h < 21) ? 'evening' : 'night';
        }
        screen.dataset.time = time;
        // Framed like the live camera (same height, centred), over a gradient in the picture's own sky and sea.
        const view = el('div', 'sw-arrival-view'), picture = el('img', 'sw-arrival-picture'), water = el('i', 'sw-arrival-water');
        view.setAttribute('aria-hidden', 'true'); picture.alt = ''; picture.width = NS.views.arrival.width; picture.height = NS.views.arrival.height;
        picture.src = NS.views.url('arrival-' + time);
        picture.decode().then(() => view.classList.add('sw-decoded'), () => {});
        water.append(el('b'), el('b')); view.append(picture, water);
        // Windows wider than the picture continue it with a soft, blurred copy of itself.
        const wide = el('img', 'sw-arrival-wide'); wide.alt = ''; wide.setAttribute('aria-hidden', 'true'); wide.src = picture.src;
        const heading = el('div', 'sw-arrival-title'); heading.append(el('span', '', 'AURA'), el('i', '', '/'), el('strong', '', L('sysworld.city.island')));
        // The progressbar holds only the progress line: its children are presentational for screen readers.
        const loading = el('div', 'sw-loading'), line = el('span', 'sw-loading-line', L('sysworld.hud.arrival_terrain'));
        const track = el('b', 'sw-loading-track'), bar = el('i', 'sw-loading-bar');
        loading.setAttribute('role', 'progressbar'); loading.setAttribute('aria-label', L('sysworld.loading'));
        for (const [name, value] of [['aria-valuemin', '0'], ['aria-valuemax', '100'], ['aria-valuenow', '0'], ['aria-valuetext', line.textContent]]) loading.setAttribute(name, value);
        track.append(bar); loading.append(line, track);
        const failure = el('div', 'sw-failure sw-glass'), reason = el('p', ''), actions = el('div', 'sw-failure-actions');
        failure.hidden = true; failure.setAttribute('role', 'alert');
        const retry = el('button', 'sw-btn sw-primary', L('sysworld.hud.retry')), plan = el('button', 'sw-btn', L('sysworld.hud.show_map'));
        retry.type = plan.type = 'button'; retry.dataset.swAction = 'retry'; plan.dataset.swAction = 'arrival-map';
        retry.addEventListener('click', () => inst.retry?.()); plan.addEventListener('click', () => { dissolve(); inst.setMode('map'); });
        actions.append(retry, plan); failure.append(el('h2', '', L('sysworld.hud.arrival_failed')), reason, actions);
        screen.append(wide, view, heading, loading, failure); shell.append(screen);
        inst.root.classList.add('sw-arriving');
        let percent = 0, named = false, gone = false, timer = 0;
        const say = step => {
            const text = L('sysworld.hud.arrival_' + step);
            if (line.textContent !== text) { line.textContent = text; loading.setAttribute('aria-valuetext', text); }
        };
        function dissolve() {
            if (gone) return; gone = true;
            inst.root.classList.remove('sw-arriving');
            loading.classList.add('sw-done'); screen.classList.add('sw-done');
            // The shimmer and the settling keep running until the screen is removed from rendering.
            timer = setTimeout(() => { screen.hidden = true; }, 1400);
        }
        return {
            step(name) { if (STEPS.includes(name)) { named = true; say(name); } },
            progress(loaded, expected) {
                const next = expected > 0 ? Math.min(99, Math.floor(loaded / expected * 100)) : 0;
                if (next <= percent) return;
                percent = next; loading.setAttribute('aria-valuenow', String(next)); bar.style.transform = 'scaleX(' + next / 100 + ')';
                if (!named) say(STEPS[Math.min(STEPS.length - 1, Math.floor(next * STEPS.length / 100))]);
            },
            ready() { percent = 100; loading.setAttribute('aria-valuenow', '100'); bar.style.transform = 'scaleX(1)'; dissolve(); },
            // Returns true when this screen shows the failure (nothing has been revealed yet).
            fail(text) {
                if (gone) return false;
                reason.textContent = text; failure.hidden = false; screen.classList.add('sw-failed'); loading.classList.add('sw-done');
                return true;
            },
            dismiss: dissolve,
            dispose() { clearTimeout(timer); inst.root.classList.remove('sw-arriving'); screen.remove(); },
        };
    };
})();
