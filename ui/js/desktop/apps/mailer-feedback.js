// Mailer feedback: the undo toast, notices and the small moments. Nothing moves under reduced motion.
(function () {
    'use strict';

    const EASE = 'cubic-bezier(.2,.8,.2,1)';
    const reduced = () => document.body?.dataset.animations === 'false' || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const once = fn => { let done = false; return () => { if (!done) { done = true; fn?.(); } }; };
    const appRoot = node => node.closest('.vd-mailer, .vd-mailer-compose') || node.parentElement || document.body;

    // The position of an element inside a positioned ancestor, independent of window scaling.
    function offsetIn(node, root) {
        const box = node.getBoundingClientRect(), base = root.getBoundingClientRect();
        const scale = root.offsetWidth ? base.width / root.offsetWidth : 1;
        return {
            x: (box.left - base.left) / scale + root.scrollLeft, y: (box.top - base.top) / scale + root.scrollTop,
            width: box.width / scale, height: box.height / scale
        };
    }

    function createToast(root, options) {
        root.innerHTML = `<p class="vd-mailer-sr" role="status"></p><div class="vd-mailer-toast" hidden>
            <svg class="vd-mailer-toast-ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9" pathLength="1"/></svg>
            <span aria-hidden="true"></span>
            <button type="button" class="vd-mailer-toast-undo" data-toast-undo><span></span><kbd class="vd-mailer-key">Z</kbd></button></div>`;
        const live = root.firstElementChild, card = root.lastElementChild;
        const text = card.querySelector('span'), ring = card.querySelectorAll('circle')[1], undo = card.querySelector('[data-toast-undo]');
        undo.firstElementChild.textContent = options.undoLabel;
        undo.addEventListener('click', options.onUndo);
        card.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') options.onPause('pointer'); });
        card.addEventListener('pointerleave', () => options.onResume('pointer'));
        card.addEventListener('focusin', () => options.onPause('focus'));
        card.addEventListener('focusout', event => { if (!card.contains(event.relatedTarget)) options.onResume('focus'); });
        return {
            show(view) {
                if (live.textContent !== view.text) live.textContent = text.textContent = view.text;
                card.hidden = false;
                card.classList.toggle('is-paused', view.paused);
                ring.style.setProperty('--ring-from', String(1 - view.left / view.total));
                ring.style.setProperty('--ring-ms', view.left + 'ms');
                ring.style.animation = 'none';
                ring.getBoundingClientRect();          // restart from the new value; a paused ring stands still there
                ring.style.animation = '';
            },
            hide() {
                const held = !card.hidden && (card.matches(':hover') || card.contains(document.activeElement));
                card.hidden = true;
                live.textContent = '';
                // A hidden card sends no leave events, so a pause it caused would outlive it.
                if (held) queueMicrotask(() => { options.onResume('pointer'); options.onResume('focus'); });
            },
            contains: node => card.contains(node)
        };
    }

    const notices = new WeakMap();
    // One line for results without undo. `keep` holds it until the next call, '' clears it.
    function notice(node, text, { error = false, label = '', action = null, keep = false } = {}) {
        clearTimeout(notices.get(node));
        node.textContent = '';
        node.classList.toggle('is-error', !!error);
        node.setAttribute('role', error ? 'alert' : 'status');
        node.hidden = !text;
        if (!text) return;
        const line = document.createElement('span');
        line.textContent = text;
        node.append(line);
        if (label && action) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'vd-mailer-status-action';
            button.textContent = label;
            button.addEventListener('click', () => { notice(node, ''); action(); });
            node.append(button);
        }
        if (keep || error) return;
        const clear = () => {
            if (node.matches(':hover') || node.contains(document.activeElement)) notices.set(node, setTimeout(clear, 2000));
            else notice(node, '');
        };
        notices.set(node, setTimeout(clear, 5000));
    }

    // The row height closes in 180 ms so the rows below move up instead of jumping.
    function collapse(node, done) {
        const finish = once(done);
        if (reduced() || !node.isConnected || !node.animate) { finish(); return () => {}; }
        const style = getComputedStyle(node), overflow = node.style.overflow;
        node.style.overflow = 'hidden';
        const animation = node.animate([
            { height: node.offsetHeight + 'px', marginTop: style.marginTop, marginBottom: style.marginBottom, paddingTop: style.paddingTop, paddingBottom: style.paddingBottom, opacity: 1 },
            { height: '0px', marginTop: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 }
        ], { duration: 180, easing: EASE, fill: 'forwards' });
        animation.onfinish = finish;
        animation.oncancel = () => { node.style.overflow = overflow; finish(); };
        setTimeout(finish, 400);                       // hidden tabs do not run animations
        return () => animation.cancel();
    }

    const folding = new WeakMap();
    // Opens or closes a part of a message card. A second call turns around from the current height.
    function fold(node, open, done) {
        const running = folding.get(node);
        const from = node.hidden ? 0 : node.getBoundingClientRect().height;
        running?.cancel();
        const finish = () => {
            folding.delete(node);
            node.style.overflow = '';
            node.hidden = !open;
            done?.();
        };
        node.hidden = false;
        if (reduced() || !node.isConnected || !node.animate) { finish(); return; }
        const to = open ? node.getBoundingClientRect().height : 0;
        node.style.overflow = 'hidden';
        const animation = node.animate([
            { height: from + 'px', opacity: open ? 0.3 : 1 },
            { height: to + 'px', opacity: open ? 1 : 0 }
        ], { duration: 220, easing: EASE });
        folding.set(node, animation);
        animation.onfinish = finish;
    }

    function sparks(anchor) {
        if (reduced() || !anchor?.isConnected) return;
        const root = appRoot(anchor), at = offsetIn(anchor, root);
        root.querySelectorAll(':scope > .vd-mailer-sparks').forEach(node => node.remove());
        const burst = document.createElement('span');
        burst.className = 'vd-mailer-sparks';
        burst.setAttribute('aria-hidden', 'true');
        burst.style.left = at.x + at.width / 2 + 'px';
        burst.style.top = at.y + at.height / 2 + 'px';
        root.append(burst);
        for (let index = 0; index < 6; index++) {
            const spark = document.createElement('i');
            burst.append(spark);
            const turn = index * 60 - 90;
            const reach = index % 2 ? 23 : 28;
            spark.animate([
                { transform: `rotate(${turn}deg) translateX(8px) scale(.4, .8)`, opacity: 0 },
                { transform: `rotate(${turn}deg) translateX(${reach * 0.66}px) scale(1.15, 1)`, opacity: 1, offset: 0.35 },
                { transform: `rotate(${turn}deg) translateX(${reach * 0.92}px) scale(.85, 1)`, opacity: 1, offset: 0.65 },
                { transform: `rotate(${turn}deg) translateX(${reach}px) scale(.3, .6)`, opacity: 0 }
            ], { duration: 480, easing: 'cubic-bezier(.25,.6,.4,1)', fill: 'both' });
        }
        setTimeout(() => burst.remove(), 530);
    }

    // --- The letter that folds into a paper plane -------------------------------------------

    // Half a sheet, 48 x 124, with its top corner as a flap of its own that folds along the diagonal.
    function half(side) {
        const mirror = side === 'right' ? ' transform="matrix(-1 0 0 1 48 0)"' : '';
        return `<div class="vd-mailer-sheet-half is-${side}">
            <svg viewBox="0 0 48 124" width="48" height="124"><g${mirror}><path class="vd-mailer-paper" d="M48 0V124H0V48z"/><path class="vd-mailer-ink" d="M10 66h38M10 78h38M10 90h38M10 102h24"/></g></svg>
            <svg class="vd-mailer-sheet-flap" viewBox="0 0 48 48" width="48" height="48"><g${mirror}><path class="vd-mailer-paper" d="M0 0h48L0 48z"/></g></svg>
        </div>`;
    }

    const DART = `<svg class="vd-mailer-dart" viewBox="-3 -3 94 82" width="94" height="82"><path class="vd-mailer-paper" d="M0 31 88 0 57 75 40 48z"/><path class="vd-mailer-wing" d="M40 48 88 0 43 68z"/><path class="vd-mailer-crease" d="M88 0 40 48l3 20 9-11"/></svg>`;

    // Flight path as keyframes: a slight dip to the right, then up and away.
    function flight(dx, dy) {
        const control = { x: dx * 0.55, y: 36 }, frames = [];
        for (let step = 0; step <= 10; step++) {
            const p = step / 10, q = 1 - p;
            const x = 2 * q * p * control.x + p * p * dx, y = 2 * q * p * control.y + p * p * dy;
            const slope = Math.atan2(2 * q * control.y + 2 * p * (dy - control.y), 2 * q * control.x + 2 * p * (dx - control.x)) * 180 / Math.PI;
            const turn = Math.max(-22, Math.min(30, slope + 38));      // the dart itself points up right at 38 degrees
            frames.push({
                transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${turn.toFixed(1)}deg) scale(${(1 - p * 0.45).toFixed(3)})`,
                opacity: p < 0.75 ? 1 : (1 - p) * 4, offset: p
            });
        }
        return frames;
    }

    // 700 ms: the corners fold in, the sheet closes along its middle, the dart flies to the upper right.
    function plane(host, done) {
        const finish = once(done);
        if (reduced() || !host?.isConnected || !host.animate) { finish(); return () => {}; }
        const stage = document.createElement('div');
        stage.className = 'vd-mailer-plane';
        stage.setAttribute('aria-hidden', 'true');
        stage.innerHTML = `<div class="vd-mailer-sheet">${half('left')}${half('right')}</div>${DART}`;
        host.append(stage);
        const animations = [];
        const run = (node, frames, timing) => animations.push(node.animate(frames, Object.assign({ fill: 'both', easing: EASE }, timing)));
        const sheet = stage.querySelector('.vd-mailer-sheet'), dart = stage.querySelector('.vd-mailer-dart');
        run(sheet, [{ transform: 'scale(.86) translateY(8px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 90 });
        const flaps = stage.querySelectorAll('.vd-mailer-sheet-flap');
        run(flaps[0], [{ transform: 'rotate3d(1,-1,0,0deg)' }, { transform: 'rotate3d(1,-1,0,180deg)' }], { delay: 70, duration: 180, easing: 'cubic-bezier(.45,0,.35,1)' });
        run(flaps[1], [{ transform: 'rotate3d(1,1,0,0deg)' }, { transform: 'rotate3d(1,1,0,-180deg)' }], { delay: 110, duration: 180, easing: 'cubic-bezier(.45,0,.35,1)' });
        const halves = stage.querySelectorAll('.vd-mailer-sheet-half');
        run(halves[0], [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(64deg)' }], { delay: 270, duration: 140, easing: 'cubic-bezier(.5,0,.6,1)' });
        run(halves[1], [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-64deg)' }], { delay: 270, duration: 140, easing: 'cubic-bezier(.5,0,.6,1)' });
        animations.push(sheet.animate([{ transform: 'none', opacity: 1 }, { transform: 'rotate(38deg) scale(.7)', opacity: 0 }], { delay: 340, duration: 100, fill: 'forwards', easing: 'ease-in' }));
        run(dart, [{ opacity: 0 }, { opacity: 1 }], { delay: 350, duration: 80, fill: 'backwards', easing: 'linear' });
        const box = stage.getBoundingClientRect();
        run(dart, flight(Math.max(150, box.width * 0.44), -Math.max(110, box.height * 0.46)), { delay: 390, duration: 310, fill: 'forwards', easing: 'cubic-bezier(.4,0,.8,.6)' });
        const end = once(() => { stage.remove(); finish(); });
        animations[animations.length - 1].onfinish = end;
        setTimeout(() => { if (stage.isConnected && animations.every(a => a.playState !== 'paused')) end(); }, 1100);
        return () => { animations.forEach(animation => animation.cancel()); end(); };
    }

    // The drag picture: the gap to the pointer is transparent room inside it.
    function letterStack(host, { count = 1, item = {} } = {}) {
        const views = window.MailerViews;
        const from = item.name || views.displayName((item.participants || [])[0] || item.from || '');
        const subject = item.subject || item.title || from;
        const node = document.createElement('div');
        node.className = 'vd-mailer-drag-stack';
        node.setAttribute('aria-hidden', 'true');
        node.innerHTML = `<div class="vd-mailer-drag-letters">${count > 2 ? '<i></i>' : ''}${count > 1 ? '<i></i>' : ''}<div><span class="vd-mailer-drag-avatar"></span><b></b></div>${count > 1 ? '<em></em>' : ''}</div>`;
        const avatar = node.querySelector('.vd-mailer-drag-avatar');
        let hash = 0;
        for (let index = 0; index < from.length; index++) hash = (hash * 31 + from.charCodeAt(index)) >>> 0;
        avatar.style.setProperty('--c', `var(--mail-tone-${hash % 8})`);
        avatar.textContent = views.initials(from);
        node.querySelector('b').textContent = subject;
        const badge = node.querySelector('em');
        if (badge) badge.textContent = String(count);
        host.append(node);
        return node;
    }

    function drawCheck(node) {
        node.innerHTML = '<svg class="vd-mailer-drawn-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.300 4.300L19 7.500" pathLength="1"/></svg>';
        return node.firstElementChild;
    }

    // The compact countdown line for discarding a draft. It waits while somebody points at it.
    function ringCard(host, { text, seconds = 6, label, onUndo, onClose, finishOnDetach = false }) {
        const node = document.createElement('div');
        node.className = 'vd-mailer-ringcard';
        node.innerHTML = `<span class="vd-mailer-ringcard-count" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="10" pathLength="1"/></svg><b></b></span>
            <span class="vd-mailer-ringcard-text" role="status"></span><button type="button" class="vd-mailer-button" data-ring-undo></button>`;
        const line = node.querySelector('.vd-mailer-ringcard-text'), button = node.querySelector('button');
        const number = node.querySelector('b'), ring = node.querySelectorAll('circle')[1];
        line.textContent = text;
        button.textContent = label;
        host.append(node);
        let total = seconds * 1000, left = total, last = Date.now(), timer = 0, ended = false;
        const held = new Set();
        const paint = () => {
            number.textContent = String(Math.max(0, Math.ceil(left / 1000)));
            ring.style.strokeDashoffset = String(1 - Math.max(0, left / total));
        };
        const remove = () => { ended = true; clearInterval(timer); node.remove(); };
        const tick = () => {
            const now = Date.now();
            if (!held.size) left -= now - last;
            last = now;
            if (!node.isConnected) { remove(); if (finishOnDetach) onClose?.(); return; }
            paint();
            if (left <= 0) { remove(); onClose?.(); }
        };
        const hold = (reason, on) => { if (!ended) { tick(); held[on ? 'add' : 'delete'](reason); } };
        node.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') hold('pointer', true); });
        node.addEventListener('pointerleave', () => hold('pointer', false));
        node.addEventListener('focusin', () => hold('focus', true));
        node.addEventListener('focusout', event => { if (!node.contains(event.relatedTarget)) hold('focus', false); });
        button.addEventListener('click', () => { if (ended) return; remove(); onUndo?.(); });
        paint();
        timer = setInterval(tick, 100);
        return {
            update(next = {}) {
                if (ended) return;
                if (next.text !== undefined) line.textContent = next.text;
                if (next.label !== undefined) button.textContent = next.label;
                if (next.seconds !== undefined) { total = left = next.seconds * 1000; last = Date.now(); }
                paint();
            },
            remove
        };
    }

    // --- The sky of the empty inbox and of the sending scene --------------------------------

    let skies = 0;
    const TRAIL = 'M30 104c30 6 52-8 62-26s34-22 40-6-14 26-22 14 16-34 44-42';
    // Placed clear of the plane, the loop and the moon.
    const STARS = [[32, 30, 1.4], [112, 22, 1], [206, 30, 1.3], [134, 42, .9], [222, 64, 1], [118, 48, 1.1], [36, 84, .8], [202, 56, .9], [172, 92, .8]];
    const SUNS = { morning: [58, 100], day: [70, 52], evening: [198, 102], night: [70, 52] };
    const CLOUDS = { morning: [172, 80], day: [172, 80], evening: [40, 36] };

    // Sky, sun or moon, stars and hills follow the hour. `loop` flies the loop once, then floats.
    function skyArt({ hour = new Date().getHours(), loop = false } = {}) {
        const n = ++skies, sky = `vd-mailer-sky-${n}`, clip = `vd-mailer-sky-clip-${n}`;
        const phase = hour >= 5 && hour < 10 ? 'morning' : hour >= 10 && hour < 17 ? 'day' : hour >= 17 && hour < 21 ? 'evening' : 'night';
        const [cx, cy] = SUNS[phase];
        const light = phase === 'night'
            ? `<circle class="vd-mailer-moon-halo" cx="${cx}" cy="${cy}" r="25"/><path class="vd-mailer-moon" d="M${cx + 3} ${cy - 15}a15.500 15.500 0 1 0 12.500 22 12.500 12.500 0 0 1-12.500-22z"/>`
            : `<g class="vd-mailer-sun"><circle cx="${cx}" cy="${cy}" r="17"/><circle cx="${cx}" cy="${cy}" r="25" opacity=".18"/><circle cx="${cx}" cy="${cy}" r="32" opacity=".09"/></g>`;
        const stars = phase === 'night' || phase === 'evening'
            ? `<g class="vd-mailer-stars">${STARS.slice(0, phase === 'night' ? STARS.length : 4).map(([x, y, r], index) => `<circle cx="${x}" cy="${y}" r="${r}" style="--i:${index}"/>`).join('')}</g>` : '';
        const cloud = CLOUDS[phase] ? `<g class="vd-mailer-cloud" transform="translate(${CLOUDS[phase]})"><rect y="7" width="32" height="10" rx="5"/><rect x="8" width="18" height="12" rx="6"/></g>` : '';
        // The trail ends at (154, 44); the outer group carries the flight, the middle one the float.
        const dart = '<g class="vd-mailer-sky-flight"><g class="vd-mailer-sky-dart"><g transform="translate(-6 -20) rotate(6)"><path d="M0 14 40 0 26 34 18 21z"/><path d="M40 0 18 21"/></g></g></g>';
        return `<svg class="vd-mailer-sky is-${phase}${loop ? ' is-looping' : ''}" viewBox="0 0 250 168" aria-hidden="true" focusable="false">
            <defs><linearGradient id="${sky}" x1="0" y1="0" x2="0" y2="1"><stop class="vd-mailer-sky-top"/><stop class="vd-mailer-sky-low" offset="1"/></linearGradient><clipPath id="${clip}"><rect x="13" y="8" width="224" height="140" rx="30"/></clipPath></defs>
            <g clip-path="url(#${clip})"><rect x="13" y="8" width="224" height="140" fill="url(#${sky})"/>${stars}${light}
            <path class="vd-mailer-hill-back" d="M13 112c34-26 62-24 92-6s70 16 132-14v56H13z"/><path class="vd-mailer-hill-front" d="M13 128c40-18 78-12 112-2s76 6 112-10v32H13z"/>${cloud}</g>
            <path class="vd-mailer-trail" d="${TRAIL}"/>${dart}</svg>`;
    }

    window.MailerFeedback = { reduced, createToast, notice, collapse, fold, sparks, plane, letterStack, drawCheck, ringCard, skyArt };
})();
