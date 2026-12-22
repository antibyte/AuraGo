// Arrival and failure screen of System World: a painted horizon (CSS and inline SVG) with real loading progress.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const STEPS = ['terrain', 'sea', 'city', 'residents'];
    // Far range, massif with waterfall, and the city on the headland (spire, dome, twin towers, lighthouse).
    const FAR = '<svg class="sw-arrival-far" viewBox="0 0 1600 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="M0 260V196L70 168L120 178L190 120L232 134L262 112L318 160L400 204L520 232L640 260ZM980 260L1100 226L1190 176L1236 188L1310 128L1368 148L1420 134L1500 190L1600 176V260Z"/></svg>';
    const ISLAND = '<svg class="sw-arrival-island" viewBox="0 0 1600 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">'
        + '<circle class="sw-arrival-sun" cx="420" cy="262" r="52"/>'
        + '<path class="sw-arrival-land" d="M250 420C300 396 330 372 372 366L392 330L420 322L436 262L470 232L486 180L516 172L534 128L566 140L590 108L622 134L640 196L676 214L700 268L742 282L760 318L826 322L850 304L1010 300L1030 318L1120 322L1150 344L1232 350L1262 372L1330 386L1390 420Z"/>'
        + '<g class="sw-arrival-city">'
        // spire: flame-shaped petals around a needle
        + '<path d="M906 304C884 252 894 200 926 162C914 210 918 236 930 252C930 190 940 120 954 44C966 120 978 190 976 252C990 232 994 208 984 162C1016 200 1024 252 1002 304Z"/><path d="M953 48h2V14h-2z"/>'
        // glass dome with ribs
        + '<path class="sw-arrival-glass" d="M770 320C772 262 800 236 832 236S892 262 894 320Z"/><path class="sw-arrival-rib" d="M770 320C772 262 800 236 832 236S892 262 894 320M832 236V320M800 244C786 262 786 290 790 320M864 244C878 262 878 290 874 320M776 284H888"/>'
        // twin towers with sky bridge
        + '<path d="M1048 318C1040 258 1044 204 1060 170C1076 210 1072 262 1078 318ZM1128 320C1134 252 1128 190 1150 146C1170 196 1160 264 1166 320ZM1064 204C1090 190 1116 188 1140 190V197C1116 197 1090 200 1066 213Z"/>'
        // knowledge sphere, lighthouse
        + '<path d="M700 268l16-2 6-26h4l6 28z"/><circle class="sw-arrival-orb" cx="724" cy="222" r="17"/><ellipse class="sw-arrival-rib" cx="724" cy="222" rx="28" ry="7"/>'
        + '<path d="M1296 380l6-78h14l6 80zM1298 296h22v7h-22zM1303 282h12v14h-12z"/><circle class="sw-arrival-lamp" cx="1309" cy="289" r="4"/>'
        // pines and palms
        + '<path d="M738 290c-6-12 6-20 16-16c8-10 24-4 22 6c12 0 12 14 0 14zM1012 302c-8-12 4-24 16-18c14-6 24 8 14 18zM1196 346c-4-22 2-36 8-44c-12-2-20 4-24 10c4-16 18-18 25-10c0-12 14-20 24-12c-10 0-16 4-19 11c10-4 22 0 24 12c-10-8-22-8-30-2c4 10 2 24-2 36zM1210 352c-2-16 0-26 6-32c-10-2-16 2-20 8c3-13 14-15 20-8c0-10 12-16 20-9c-9 0-13 3-15 8c8-3 18 1 20 10c-8-6-18-7-25-2c3 8 2 16-1 26z"/></g>'
        + '<path class="sw-arrival-light" d="M372 366L392 330L420 322L436 262L470 232L486 180L516 172L534 128L566 140L546 190L520 214L528 250L486 282L492 318L452 338L446 372L400 396L300 420C330 396 350 376 372 366ZM590 108L622 134L640 196L606 170ZM924 200C916 224 926 238 930 252C930 200 938 140 952 60C938 120 920 160 924 200ZM1060 170C1050 200 1044 240 1048 318H1056C1052 250 1056 205 1064 178ZM1150 146C1138 180 1132 240 1130 320H1138C1138 240 1142 190 1152 156Z"/>'
        + '<path class="sw-arrival-fall" d="M640 200C644 236 640 262 646 300L652 318h-12c-2-42-4-80 0-118z"/></svg>';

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
        screen.innerHTML = '<div class="sw-arrival-sky" aria-hidden="true"><i class="sw-arrival-stars"></i><i class="sw-arrival-cloud"></i><i class="sw-arrival-cloud"></i><i class="sw-arrival-cloud"></i>'
            + FAR + ISLAND + '<i class="sw-arrival-sea"></i>' + ISLAND.replace('sw-arrival-island', 'sw-arrival-mirror') + '<i class="sw-arrival-glitter"></i></div>';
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
        screen.append(heading, loading, failure); shell.append(screen);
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
            // The painted layers keep animating until removed from rendering.
            timer = setTimeout(() => { screen.hidden = true; }, 1400);
        }
        return {
            step(name) { if (STEPS.includes(name)) { named = true; say(name); } },
            progress(loaded, expected) {
                const next = expected > 0 ? Math.min(99, Math.floor(loaded / expected * 100)) : 0;
                if (next <= percent) return;
                percent = next; loading.setAttribute('aria-valuenow', String(next)); bar.style.transform = 'scaleX(' + next / 100 + ')';
                if (!named) say(STEPS[Math.min(3, Math.floor(next / 25))]);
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
