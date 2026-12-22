(function () {
    'use strict';
    // The on-screen piano of Synth Studio: rendered keys, the letters of the computer keyboard, mouse and touch glide,
    // velocity by the height of the strike, hold, and lamps for notes that play elsewhere. Reusable: the host decides
    // what a key sounds like.
    //   create({ host, low, high, onDown(midi, velocity), onUp(midi), labels }) ->
    //     { light(midi, on), octave(n), hold(on), release(), dispose() }
    // `labels` = { group, key(name), letters } gives the screen-reader texts; `letters: false` hides the computer keys.
    const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const BLACK = [1, 3, 6, 8, 10];
    // Semitones above the A key, which plays C4. The first thirteen are the shortcuts of the app since its first release.
    const LETTERS = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15 };
    // By position too, so the row stays in place on layouts that move Y and Z (German) or have letters next to L.
    const CODES = { KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16 };
    const BASE = 60;
    const noteName = midi => NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
    // Semitones above the A key for a keyboard event, or null.
    function offset(event) {
        // The printed letter counts only where the browser names no position; else Y and Z would share a note on German keys.
        if (event.code) return Object.prototype.hasOwnProperty.call(CODES, event.code) ? CODES[event.code] : null;
        const key = String(event.key || '').toLowerCase();
        return Object.prototype.hasOwnProperty.call(LETTERS, key) ? LETTERS[key] : null;
    }

    function create(options) {
        const { host, onDown, onUp, labels = {} } = options;
        const low = options.low ?? 48, high = options.high ?? 84;
        const life = new AbortController(), signal = life.signal;
        const pointers = new Map(), held = new Set(), lit = new Set(), keys = new Map();
        let shift = 0, holding = false, layout = null;

        const element = document.createElement('div');
        element.className = 'ss-piano';
        element.setAttribute('role', 'group');
        if (labels.group) element.setAttribute('aria-label', labels.group);
        element.innerHTML = '<i class="ss-piano-felt" aria-hidden="true"></i><div class="ss-piano-keys"></div>';
        const bed = element.lastElementChild;

        // The character printed on the key at a position of the letter row, in the user's layout when the browser tells.
        function letter(semitones) {
            const code = Object.keys(CODES).find(name => CODES[name] === semitones);
            if (!code) return '';
            const printed = layout?.get(code);
            if (printed) return printed.toUpperCase();
            const own = Object.keys(LETTERS).find(name => LETTERS[name] === semitones);
            return own ? own.toUpperCase() : '';
        }
        function build() {
            const focused = bed.contains(document.activeElement) ? document.activeElement.dataset.index : null;
            const first = low + shift * 12, last = high + shift * 12, anchor = BASE + shift * 12;
            let whites = 0;
            for (let midi = first; midi <= last; midi++) if (!BLACK.includes(midi % 12)) whites++;
            const width = 100 / whites;
            let white = 0, html = '';
            for (let midi = first, index = 0; midi <= last; midi++, index++) {
                const pc = midi % 12, black = BLACK.includes(pc);
                const name = noteName(midi), key = labels.letters === false ? '' : letter(midi - anchor);
                const place = black ? 'left:' + (white * width - width * 0.31).toFixed(3) + '%;width:' + (width * 0.62).toFixed(3) + '%'
                    : 'left:' + (white * width).toFixed(3) + '%;width:' + width.toFixed(3) + '%';
                html += '<button type="button" class="ss-piano-key ' + (black ? 'ss-bkey is-black' : 'ss-wkey') + '" data-pc="' + pc + '" data-index="' + index + '" data-audition="' + midi +
                    '" tabindex="-1" style="' + place + '" aria-label="' + (labels.key ? labels.key(name) : name) + '"><b>' + key + '</b>' +
                    (black ? '' : '<em>' + (pc === 0 ? name : '') + '</em>') + '</button>';
                if (!black) white++;
            }
            bed.innerHTML = html;
            keys.clear();
            for (const key of bed.children) keys.set(Number(key.dataset.audition), key);
            const entry = bed.querySelector('[data-index="' + (focused ?? 12) + '"]') || bed.firstElementChild;
            if (entry) { entry.tabIndex = 0; if (focused != null) entry.focus({ preventScroll: true }); }
            for (const midi of keys.keys()) show(midi);
        }
        function show(midi) {
            keys.get(midi)?.classList.toggle('is-down', held.has(midi) || lit.has(midi));
        }
        function down(midi, velocity) {
            if (held.has(midi)) return;
            held.add(midi);
            show(midi);
            onDown?.(midi, velocity);
        }
        function up(midi) {
            if (!held.delete(midi)) return;
            show(midi);
            onUp?.(midi);
        }
        // With hold on, a second strike of the same key lets it go.
        function strike(midi, velocity) {
            if (holding && held.has(midi)) { up(midi); return false; }
            down(midi, velocity);
            return true;
        }
        const release = () => { pointers.clear(); for (const midi of [...held]) up(midi); };

        const keyAt = (x, y) => {
            const hit = document.elementFromPoint(x, y)?.closest('.ss-piano-key');
            return hit && bed.contains(hit) ? hit : null;
        };
        // Deeper on the key is louder, as on a real keybed.
        const velocityAt = (key, y) => {
            const box = key.getBoundingClientRect();
            return Math.round((0.45 + 0.5 * Math.max(0, Math.min(1, (y - box.top) / (box.height || 1)))) * 100) / 100;
        };
        bed.addEventListener('pointerdown', event => {
            const key = event.target.closest('.ss-piano-key');
            if (!key || key.disabled || event.button !== 0) return;
            event.preventDefault();
            const midi = Number(key.dataset.audition);
            if (!strike(midi, velocityAt(key, event.clientY))) return;
            pointers.set(event.pointerId, midi);
            try { bed.setPointerCapture(event.pointerId); } catch (_) { /* synthetic pointer ids */ }
        }, { signal });
        bed.addEventListener('pointermove', event => {
            if (!pointers.has(event.pointerId)) return;
            const key = keyAt(event.clientX, event.clientY), from = pointers.get(event.pointerId);
            const to = key ? Number(key.dataset.audition) : null;
            if (to === from) return;
            if (!holding && from != null) up(from);
            pointers.set(event.pointerId, to);
            if (to != null) down(to, velocityAt(key, event.clientY));
        }, { signal });
        const lift = event => {
            if (!pointers.has(event.pointerId)) return;
            const midi = pointers.get(event.pointerId);
            pointers.delete(event.pointerId);
            if (!holding && midi != null) up(midi);
        };
        bed.addEventListener('pointerup', lift, { signal });
        bed.addEventListener('pointercancel', lift, { signal });
        bed.addEventListener('lostpointercapture', lift, { signal });
        // Keyboard: one tab stop, arrows move along the keys, Enter and Space play.
        bed.addEventListener('keydown', event => {
            const key = event.target.closest('.ss-piano-key');
            if (!key) return;
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                if (!event.repeat) strike(Number(key.dataset.audition), 0.75);
                return;
            }
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            const next = event.key === 'Home' ? bed.firstElementChild : event.key === 'End' ? bed.lastElementChild
                : event.key === 'ArrowLeft' ? key.previousElementSibling : key.nextElementSibling;
            if (!next) return;
            key.tabIndex = -1;
            next.tabIndex = 0;
            next.focus();
        }, { signal });
        bed.addEventListener('keyup', event => {
            const key = event.target.closest('.ss-piano-key');
            if (!key || (event.key !== 'Enter' && event.key !== ' ')) return;
            event.preventDefault();
            if (!holding) up(Number(key.dataset.audition));
        }, { signal });
        bed.addEventListener('focusout', () => { if (!holding && !pointers.size) for (const midi of [...held]) up(midi); }, { signal });
        // A click without a pointer (assistive technology, scripts) taps the key.
        bed.addEventListener('click', event => {
            const key = event.target.closest('.ss-piano-key');
            if (!key || event.detail !== 0) return;
            const midi = Number(key.dataset.audition);
            if (held.has(midi)) return;
            if (strike(midi, 0.75) && !holding) setTimeout(() => up(midi), 220);
        }, { signal });
        window.addEventListener('blur', release, { signal });

        build();
        host.append(element);
        navigator.keyboard?.getLayoutMap?.().then(map => { if (!signal.aborted) { layout = map; build(); } }).catch(() => {});

        return {
            element,
            light(midi, on) {
                if (on) lit.add(midi); else lit.delete(midi);
                show(midi);
            },
            // Shifts the keys and the computer letters by whole octaves against the range given at creation.
            octave(value) {
                const next = Math.round(Number(value)) || 0;
                if (next === shift) return;
                release();
                shift = next;
                build();
            },
            hold(on) {
                holding = !!on;
                if (!holding) release();
            },
            release,
            dispose() { release(); life.abort(); element.remove(); }
        };
    }

    window.SynthStudioKeyboard = { create, offset, noteName };
})();
