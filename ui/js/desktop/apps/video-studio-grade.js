(function () {
    'use strict';

    // The instruments of the colour workspace: the deck below the picture and the scopes beside it.
    // - Deck: three wheels with their master dials, exposure and colour, and a part with the effect stack, the mask and the
    //   key. A wide window shows the stack and the mask or key side by side.
    // - The wheels and sliders edit the first colour effect of the graded clip (P.colour.target). A clip without one gets it
    //   with the first movement, and loses it again when that movement ends where it began.
    // - One movement, from the press to the release or for as long as an arrow key is held, is one undo step (P.gesture).
    // - The markup stands still: values, keyframe marks and states are written into it, so that focus, a pressed pointer and
    //   an open value survive every render. Only the stack and the rows are built again, when their list changes.
    // - Numbers behave as in the inspector (P.rows); P.gradeRows offers these rows to the looks panel too.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const T = () => window.VideoStudioTimeline;
    const Fx = () => window.VideoStudioEffects;
    const K = () => window.VideoStudioKeyframeEdit;
    const I = () => window.VideoStudioInspector;
    const Panel = () => window.VideoStudioInspectorEffects;
    const Wheel = () => window.VideoStudioColorWheel;
    const SM = () => window.VideoStudioScopeMath;
    const nothing = () => window.VideoStudioEdit.REASON.nothing;
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

    const WHEELS = [['lift', 'wheelShadows', 'Shadows'], ['gamma', 'wheelMids', 'Midtones'], ['gain', 'wheelLights', 'Highlights']];
    const TONE = ['exposure', 'contrast', 'saturation', 'temperature', 'tint'];
    const PACE = { lift: 0.0025, gamma: 0.01, gain: 0.01 }; // master value per pixel
    const NUDGE = { lift: 0.005, gamma: 0.01, gain: 0.01 }; // and per arrow key
    const KEYS = ['similarity', 'smoothness', 'spill'];
    const MASK = [['w', 'h', 'feather'], ['x', 'y', 'rotation']];
    const MASK_NAMES = { w: ['width', 'Width'], h: ['height', 'Height'], feather: ['mask_feather', 'Soft edge'], x: ['maskPosX', 'Position X'], y: ['maskPosY', 'Position Y'], rotation: ['rotation', 'Rotation'] };
    const WIDE = 1700, ROW = 34;
    const KEY_COLOR = '#00b140';

    const states = new WeakMap();
    function stateOf(s) {
        let st = states.get(s);
        if (!st) states.set(s, st = { tab: 'fx', run: null, keys: false, sort: null, dial: null, maskOff: '', maskOwn: false, reading: null, scopeRaf: 0 });
        return st;
    }
    const C = () => P.colour;
    const words = s => (key, fallback) => P.tr(s, key, fallback);
    const escaped = s => (key, fallback) => P.esc(s, P.tr(s, key, fallback));
    const named = (text, name) => text.split('{{name}}').join(name);
    const firstOf = (clip, id) => ((clip && clip.effects) || []).findIndex(entry => entry.id === id);
    const paramOf = (id, name) => Fx().effect(id).params.find(param => param.id === name);
    const isTwoSided = param => param.max === 3 && (param.id === 'contrast' || param.id === 'saturation');
    // A colour effect that changes nothing.
    function isNeutral(entry) {
        return !!entry && !Object.keys(entry.keyframes || {}).length && Fx().effect(entry.id).params.every(param => { const value = entry.params && entry.params[param.id]; return value == null || (param.type === 'number' ? Math.abs(value - param.default) < 1e-6 : value === param.default); });
    }

    /* ---------------------------------------------------------------- edits */
    // Writes values into an effect of the clip (its index, or 'color' and 'lut' for the first one, added when it is missing)
    // or into its mask. An effect that is switched off comes on: whoever moves a control wants to see it work.
    function write(project, id, key, values, frame) {
        if (key === 'mask') { const result = K().setMask(project, id, values, frame); return result === nothing() ? true : result; }
        const at = Panel().ensureEntry(project, id, String(key));
        if (typeof at !== 'number') return at;
        const entry = T().clipFor(project, id).clip.effects[at];
        if (!entry) return nothing();
        if (!entry.on) K().setEffectOn(project, id, at, true);
        const result = K().setEffectParams(project, id, at, values, frame);
        return result === nothing() ? true : result;
    }
    // One movement of one control (owner). The clip and the frame stay those of its beginning, also while the film runs on.
    function move(s, owner, key, values) {
        const st = stateOf(s);
        if (st.run && st.run.owner !== owner) finish(s);
        if (!st.run) {
            const found = C().claim(s);
            if (!C().canGrade(s, found)) { C().refuse(s, found); return false; }
            st.run = { owner, id: found.clip.id, frame: s.frame, key, gesture: P.gesture(s), had: key === 'mask' || /^\d+$/.test(key) || firstOf(found.clip, key) >= 0 };
        }
        const run = st.run, ok = run.gesture.live(project => write(project, run.id, key, values, run.frame));
        follow(s);
        return ok;
    }
    function finish(s, owner, cancelled) {
        const st = stateOf(s), run = st.run;
        if (!run || owner && run.owner !== owner) return;
        st.run = null;
        const found = s.project ? T().clipFor(s.project, run.id) : null, at = found ? firstOf(found.clip, run.key) : -1;
        if (cancelled || !run.had && at >= 0 && isNeutral(found.clip.effects[at])) run.gesture.cancel(); else run.gesture.commit();
        C().refresh(s);
    }
    // An edit that is over in one moment.
    function once(s, label, op) {
        finish(s);
        const found = C().claim(s);
        return C().refuse(s, found) ? false : P.applyEdit(s, label, project => op(project, found.clip.id));
    }
    // Everything that shows values, while one of them moves.
    function follow(s) {
        const found = C().target(s);
        if (!s.q('[data-deck-wheels]')) return;
        if (s.workspace === 'colour') { syncValues(s, found); C().syncAmount(s, found); }
    }
    // Back to neutral, keyframes included: one undo step.
    function reset(s, names) {
        once(s, 'reset', (project, id) => {
            const clip = T().clipFor(project, id).clip, at = firstOf(clip, 'color');
            if (at < 0) return nothing();
            names.forEach(name => { const path = `effects.${at}.${name}`; if (K().keysOf(clip, path).length) K().setAnimated(project, id, path, false, s.frame); });
            const result = K().setEffectParams(project, id, at, Object.fromEntries(names.map(name => [name, paramOf('color', name).default])), s.frame);
            return result === nothing() ? true : result;
        });
    }

    /* ---------------------------------------------------------------- rows of a slider, its value and its keyframe marks */
    function viewOf(s, found) {
        return { tr: words(s), esc: value => P.esc(s, value), icon: P.icon, keyframes: found ? P.keyframeView({ project: s.project, selectedClipId: found.clip.id, frame: s.frame, readonly: s.readonly }) : null };
    }
    const count = (value, locale, digits) => { const number = Math.abs(value) < 0.5 / 10 ** digits ? 0 : value; return number.toLocaleString(locale, { useGrouping: false, maximumFractionDigits: digits }); };
    // row: { mask: name } or { at: index | '+color', key, param }. Everything one line shows.
    function describe(s, v, found, row) {
        const clip = found ? found.clip : null, locale = P.uiLocale();
        if (row.mask) {
            const [id, , min, max, factor] = I().MASK_FIELDS.find(item => item[0] === row.mask), path = 'mask.' + id, control = v.keyframes && v.keyframes.controls[path], value = Math.round((control ? control.value : 0) * factor * 100) / 100;
            return { id: path, path, control, label: v.tr(...MASK_NAMES[id]), attrs: `data-mask-param="${id}" min="${min}" max="${max}" step="${id === 'feather' ? 0.5 : 1}" data-default="${id === 'w' || id === 'h' ? 100 : 0}"${['w', 'h', 'feather'].includes(id) ? ' data-fill="amount"' : ''}`, value, text: count(value, locale, 1) + (id === 'rotation' ? '°' : ' %') };
        }
        const entry = typeof row.at === 'number' && clip ? clip.effects[row.at] : null, param = paramOf(entry ? entry.id : row.key, row.param), path = `effects.${row.at}.${param.id}`, two = isTwoSided(param);
        const stored = entry ? Number(Fx().valueAt(clip, path, s.frame, s.project)) : param.default, value = two ? Panel().toBipolar(stored) : stored;
        const limits = two ? 'min="-100" max="100" step="1" data-default="0" data-scale="bipolar"' : `min="${param.min}" max="${param.max}" step="${param.step || 0.01}" data-default="${param.default}"`;
        const share = !entry || entry.id === 'color' ? '' : ' data-fill="amount"', hundred = !two && !param.unit && param.min >= 0 && param.max === 1 || param.id === 'tint' ? ' data-scale="100"' : '';
        return { id: `${row.key}.${param.id}`, path, control: v.keyframes && v.keyframes.controls[path], label: param.id === 'spill' ? v.tr('keySpill', 'Color fringe') : v.tr(param.label_key, param.id), cls: ' vs-fx-p-' + param.id, attrs: `data-fx-param="${param.id}" ${limits}${share}${hundred}`, value, text: Panel().showParam(param, stored, locale), keyed: param.keyframable };
    }
    const lineMarkup = (v, item) => `<div class="vs-kf-line vs-fx-line" data-row="${v.esc(item.path)}"><label class="vs-slider vs-fx-slider${item.cls || ''}"><span>${v.esc(item.label)}</span><input type="range" ${item.attrs} value="${item.value}"><output></output></label></div>`;
    function syncLine(s, v, line, item, off, reason) {
        if (line.dataset.row !== item.path) line.dataset.row = item.path;
        const range = line.querySelector('input[type="range"]'), output = line.querySelector('output'), kf = v.keyframes, frozen = !!kf && !kf.inside && !!item.control && item.control.animated, lock = off || frozen;
        const title = frozen ? v.tr('keyframeOutside', 'Move the playhead into the clip to set keyframes.') : lock ? reason : '';
        if (range.disabled !== lock) range.disabled = lock;
        if (range.title !== title) range.title = title;
        const run = stateOf(s).run;
        if (!(run && run.owner === range) && Math.abs(Number(range.value) - item.value) > 1e-9) { range.value = String(item.value); P.rows.fill(range); }
        if (output.textContent !== item.text) output.textContent = item.text;
        syncTools(v, line, line, item.path, item.label);
    }
    // The keyframe marks of a value; they keep the keyboard focus when their state changes.
    function syncTools(v, host, holder, path, name) {
        const html = I().keyframeTools(v, path, name);
        if (holder._tools === html) return;
        const old = host.querySelector('.vs-kf-tools'), active = old && old.contains(document.activeElement) ? document.activeElement.dataset.kfAction : '', next = document.createElement('div');
        holder._tools = html;
        next.innerHTML = html;
        const fresh = next.firstElementChild;
        if (old && fresh) old.replaceWith(fresh); else if (old) old.remove(); else if (fresh) host.append(fresh);
        holder._armed = false;
        if (!active || !fresh) return;
        const again = [active, 'key', 'stopwatch'].map(action => fresh.querySelector(`[data-kf-action="${action}"]`)).find(button => button && !button.disabled);
        if (again) requestAnimationFrame(() => { if (again.isConnected && again.getClientRects().length) again.focus({ preventScroll: true }); });
    }
    function reasonOf(s, found) { return !found ? (window.VideoStudioColour.filmsOf(s.project, '').length ? P.tr(s, 'deckNoClip', 'Move the playhead to a picture clip or choose one in the strip.') : P.tr(s, 'deckNoFilm', 'There is no picture clip yet. Put one on the timeline in the Edit workspace first.')) : s.readonly ? P.tr(s, 'readonly', 'Read-only mode prevents editing.') : found.track.locked ? P.tr(s, 'trackLocked', 'This track is locked. Unlock it in the timeline to edit.') : ''; }
    function syncRows(s, host, found, rows, view) {
        // A row is known by its value, not by the place of its effect: the first movement adds the effect under the pointer.
        const v = view || viewOf(s, found), list = rows.map(row => describe(s, v, found, row)), signature = JSON.stringify(list.map(item => [item.id, item.label, item.attrs]));
        if (host._rows !== signature) {
            host._rows = signature;
            host._text = '';
            host.innerHTML = list.map(item => lineMarkup(v, item)).join('');
        }
        const lines = host.querySelectorAll(':scope > [data-row]'), off = !C().canGrade(s, found), reason = reasonOf(s, found);
        list.forEach((item, index) => syncLine(s, v, lines[index], item, off, reason));
        armRows(s, host);
    }
    // P.rows gives new values and marks their behaviour; it only has to look when something is new.
    function armRows(s, host) {
        const fresh = Array.from(host.querySelectorAll('output:not(.vs-value)')).length || Array.from(host.querySelectorAll('[data-row],[data-wheel-block]')).some(line => line._armed !== true);
        if (!fresh) return;
        host.querySelectorAll('[data-row],[data-wheel-block]').forEach(line => { line._armed = true; });
        P.rows.arm(s, host);
    }
    const keyOf = range => (range.dataset.maskParam ? 'mask' : range.closest('[data-fx-entry]').dataset.fxEntry);
    function valuesOf(range) {
        const value = Number(range.value);
        if (range.dataset.maskParam) return { [range.dataset.maskParam]: value / I().MASK_FIELDS.find(item => item[0] === range.dataset.maskParam)[4] };
        return { [range.dataset.fxParam]: range.dataset.scale === 'bipolar' ? Panel().fromBipolar(value) : value };
    }
    const SLIDER = 'input[type="range"][data-fx-param],input[type="range"][data-mask-param]';
    // Once per panel that holds such rows. The clip on display becomes the selected one before anything else hears the press.
    function wireRows(s, host) {
        const signal = s.abort.signal, claim = event => { if (event.type === 'pointerdown' || !/^(Tab|Shift|Control|Alt|Meta)$/.test(event.key)) C().claim(s); };
        host.addEventListener('pointerdown', claim, { signal, capture: true });
        host.addEventListener('keydown', claim, { signal, capture: true });
        P.rows.wire(s, host);
        host.addEventListener('input', event => { if (event.target.matches(SLIDER)) move(s, event.target, keyOf(event.target), valuesOf(event.target)); }, { signal });
        host.addEventListener('change', event => { if (event.target.matches(SLIDER)) finish(s, event.target); }, { signal });
        host.addEventListener('dblclick', event => {
            const range = event.target;
            if (!range.matches(SLIDER) || range.disabled || range.value === range.dataset.default) return;
            range.value = range.dataset.default;
            ['input', 'change'].forEach(type => range.dispatchEvent(new Event(type, { bubbles: true })));
        }, { signal });
    }
    P.gradeRows = { wire: wireRows, sync: syncRows };
    window.VideoStudioGrade = { write, isNeutral, valuesOf, move, finish };

    /* ---------------------------------------------------------------- wheels */
    const wheelMarkup = (s, [id, key, name]) => {
        const text = escaped(s), label = P.esc(s, P.tr(s, paramOf('color', id).label_key, id)), undo = named(text('sectionReset', 'Reset {{name}}'), label), param = paramOf('color', id);
        return `<div class="vs-grade-wheel vs-row" data-wheel-block="${id}"><header><strong>${label}</strong><small>${text(key, name)}</small><button type="button" class="vs-icon-button is-dense is-quiet" data-grade-reset="${id}" aria-label="${undo}" title="${undo}">${P.icon('reset', 16)}</button></header>`
            + `<div class="vs-grade-face"><canvas data-wheel-face aria-hidden="true"></canvas>${Wheel().markup({ name: id, label: P.tr(s, 'colorWheel' + id[0].toUpperCase() + id.slice(1), id), x: 0, y: 0, tr: words(s), esc: value => P.esc(s, value) })}</div>`
            + `<div class="vs-dial-row"><span class="vs-dial" data-dial="${id}" role="slider" tabindex="0" aria-label="${named(text('dialLabel', '{{name}}, all colors'), label)}" aria-valuemin="${param.min}" aria-valuemax="${param.max}" title="${text('dialHint', 'Drag to turn, Shift for fine steps, double-click to reset')}"><canvas aria-hidden="true"></canvas></span>`
            + `<label class="vs-dial-value"><input type="range" hidden data-fx-param="${id}" min="${param.min}" max="${param.max}" step="${param.step}" data-default="${param.default}" aria-label="${named(text('dialLabel', '{{name}}, all colors'), label)}"><output></output></label></div>`
            + `<div class="vs-channels" aria-hidden="true"><span></span><span></span><span></span></div></div>`;
    };
    function surface(canvas, w, h) {
        const k = window.devicePixelRatio || 1, W = Math.round(w * k), H = Math.round(h * k), ctx = canvas.getContext('2d');
        if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.clearRect(0, 0, w, h);
        return ctx;
    }
    const circle = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); };
    // The still part of a wheel: the hue ring, the dark disc, its cross and the marks. The colours of a wheel are the same
    // in every theme, because the eye judges the push against them.
    const discs = new Map();
    function disc(size) {
        const k = window.devicePixelRatio || 1, key = size + '@' + k;
        if (discs.has(key)) return discs.get(key);
        const canvas = document.createElement('canvas'), ctx = surface(canvas, size, size), r = size / 2, ring = ctx.createConicGradient(0, r, r), middle = Math.round(r) - 0.5;
        for (let i = 0; i <= 36; i++) ring.addColorStop(i / 36, Wheel().ringColor(-i / 36 * Math.PI * 2, 0.78));
        circle(ctx, r, r, r - 1.75); ctx.strokeStyle = ring; ctx.lineWidth = 2.5; ctx.stroke();
        circle(ctx, r, r, r - 6); ctx.fillStyle = '#15161a'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.13)';
        ctx.beginPath(); ctx.moveTo(middle, 7); ctx.lineTo(middle, size - 7); ctx.moveTo(7, middle); ctx.lineTo(size - 7, middle); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.08)';
        [0.5, 1].forEach(share => { circle(ctx, r, r, r / 1.2 * share); ctx.stroke(); });
        ctx.strokeStyle = 'rgba(255,255,255,.34)';
        ctx.beginPath();
        for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, tick = i % 6 ? i % 2 ? 2 : 3.5 : 5; ctx.moveTo(r + (r - 6.5) * Math.cos(a), r + (r - 6.5) * Math.sin(a)); ctx.lineTo(r + (r - 6.5 - tick) * Math.cos(a), r + (r - 6.5 - tick) * Math.sin(a)); }
        ctx.stroke();
        if (discs.size > 12) discs.clear();
        discs.set(key, canvas);
        return canvas;
    }
    function drawWheel(canvas, x, y) {
        const size = canvas.clientWidth, key = [size, window.devicePixelRatio, x, y].join();
        if (!size || canvas._key === key) return;
        canvas._key = key;
        const ctx = surface(canvas, size, size), r = size / 2, R = r / 1.2, px = r + x * R, py = r - y * R, push = Math.hypot(x, y) > 0.004;
        ctx.drawImage(disc(size), 0, 0, size, size);
        if (push) {
            ctx.strokeStyle = Wheel().ringColor(Math.atan2(y, x), 0.85); ctx.lineWidth = 2; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(r, r); ctx.lineTo(px, py); ctx.stroke();
            circle(ctx, r, r, 1.5); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
        }
        circle(ctx, px, py, 5);
        ctx.fillStyle = push ? '#fff' : '#15161a'; ctx.fill();
        ctx.strokeStyle = push ? 'rgba(0,0,0,.7)' : 'rgba(255,255,255,.86)'; ctx.lineWidth = push ? 1 : 1.5; ctx.stroke();
    }
    // A knurled wheel seen from the front: ridges on a cylinder in the text colour of the theme.
    function drawDial(canvas, turn) {
        const w = canvas.clientWidth, h = canvas.clientHeight, ink = w ? getComputedStyle(canvas).color : '', key = [w, h, ink, window.devicePixelRatio, turn.toFixed(4)].join();
        if (!w || canvas._key === key) return;
        canvas._key = key;
        const ctx = surface(canvas, w, h), R = w / 2 - 3, step = Math.PI / 30, off = ((turn % 1) + 1) % 1 * step;
        ctx.fillStyle = ink;
        for (let a = -Math.PI / 2 + off; a < Math.PI / 2; a += step) { const near = Math.cos(a), width = 0.5 + near; ctx.globalAlpha = 0.1 + 0.46 * near * near; ctx.fillRect(w / 2 + R * Math.sin(a) - width / 2, 4, width, h - 8); }
        ctx.globalAlpha = 1;
        ctx.fillRect(w / 2 - 0.75, 0, 1.5, h);
    }
    // What the wheels do to red, green and blue, as numbers.
    function channelsOf(clip, at, s) {
        const values = {};
        Fx().effect('color').params.forEach(param => { values[param.id] = clip && at >= 0 ? Fx().valueAt(clip, `effects.${at}.${param.id}`, s.frame, s.project) : param.default; });
        const c = window.VideoStudioPicture.colorCoefficients(values);
        return { values, lift: c.lift, gamma: c.invGamma.map(value => 1 / value), gain: c.gain };
    }
    function syncWheels(s, v, found) {
        const st = stateOf(s), clip = found ? found.clip : null, at = firstOf(clip, 'color'), key = at < 0 ? '+color' : at, entry = at < 0 ? null : clip.effects[at], channels = channelsOf(clip, at, s), off = !C().canGrade(s, found), locale = P.uiLocale(), reason = reasonOf(s, found);
        WHEELS.forEach(([id]) => {
            const block = s.q(`[data-wheel-block="${id}"]`), wheel = block.querySelector('[data-wheel]'), dial = block.querySelector('[data-dial]'), range = block.querySelector('input'), output = block.querySelector('output'), names = [id, id + '_x', id + '_y'], param = paramOf('color', id);
            const { values } = channels, x = values[id + '_x'], y = values[id + '_y'], value = values[id], held = st.run && st.run.owner === wheel;
            if (Number(wheel.dataset.wheelX) !== Math.round(x * 1000) / 1000 || Number(wheel.dataset.wheelY) !== Math.round(y * 1000) / 1000) { if (!held) Wheel().update(wheel, x, y, words(s)); }
            drawWheel(block.querySelector('[data-wheel-face]'), held ? Number(wheel.dataset.wheelX) : x, held ? Number(wheel.dataset.wheelY) : y);
            drawDial(dial.firstElementChild, (value - param.default) / PACE[id] / 9);
            [wheel, dial].forEach(el => { el.setAttribute('aria-disabled', String(off)); el.tabIndex = off ? -1 : 0; });
            const text = Panel().showParam(param, value, locale);
            dial.setAttribute('aria-valuenow', String(Math.round(value * 1000) / 1000));
            dial.setAttribute('aria-valuetext', text);
            if (range.disabled !== off) range.disabled = off;
            if (range.title !== (off ? reason : '')) range.title = off ? reason : '';
            if (Number(range.value) !== value) range.value = String(value);
            if (output.textContent !== text) output.textContent = text;
            Array.from(block.querySelector('.vs-channels').children).forEach((el, index) => {
                const number = channels[id][index], shown = number.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/^-(0[.,]00)$/, '$1');
                if (el.textContent !== shown) el.textContent = shown;
                el.classList.toggle('is-set', Math.abs(number - param.default) > 0.004);
            });
            const still = off || !changed(entry, names);
            block.querySelector('[data-grade-reset]').disabled = still;
            block.classList.toggle('is-changed', !still);
            syncTools(v, block.querySelector('header'), block, names.slice(1).concat(id).map(name => `effects.${key}.${name}`).join(' '), P.tr(s, param.label_key, id));
        });
    }
    // Whether an effect holds one of these values away from its default, or animated.
    function changed(entry, names) { return !!entry && names.some(name => (entry.keyframes && entry.keyframes[name]) || entry.params && entry.params[name] != null && Math.abs(entry.params[name] - paramOf(entry.id, name).default) > 1e-6); }
    function syncValues(s, found) {
        const v = viewOf(s, found), clip = found ? found.clip : null, at = firstOf(clip, 'color'), key = at < 0 ? '+color' : at, tone = s.q('[data-deck-tone]');
        syncWheels(s, v, found);
        armRows(s, s.q('[data-deck-wheels]'));
        syncRows(s, tone.querySelector('[data-rows]'), found, TONE.map(param => ({ at: key, key: 'color', param })), v);
        tone.querySelector('[data-grade-reset]').disabled = !C().canGrade(s, found) || !changed(at < 0 ? null : clip.effects[at], TONE);
        syncPart(s, found, v);
    }

    /* ---- the wheels and dials under the pointer and the keys */
    function wireWheels(s, host) {
        const st = stateOf(s), signal = s.abort.signal, usable = el => !!el && el.getAttribute('aria-disabled') !== 'true', dialOf = event => (event.target.closest ? event.target.closest('[data-dial]') : null);
        const push = (el, x, y) => { if (move(s, el, 'color', { [el.dataset.wheel + '_x']: x, [el.dataset.wheel + '_y']: y })) { Wheel().update(el, x, y, words(s)); drawWheel(el.parentElement.querySelector('[data-wheel-face]'), Number(el.dataset.wheelX), Number(el.dataset.wheelY)); } };
        const turn = (el, value) => { const name = el.dataset.dial, param = paramOf('color', name); return move(s, el, 'color', { [name]: P.rows.snap(value, { min: param.min, max: param.max, step: param.step }) }); };
        const valueOf = el => Number(el.getAttribute('aria-valuenow'));
        // The focus ring belongs to the keyboard; a wheel held with the mouse has the focus too, for the arrow keys afterwards.
        host.addEventListener('keydown', event => { st.keys = /^Arrow/.test(event.key); host.classList.remove('is-pointer'); }, { signal, capture: true });
        host.addEventListener('pointerdown', () => { st.keys = false; host.classList.add('is-pointer'); }, { signal, capture: true });
        host.addEventListener('focusout', event => { if (!host.contains(event.relatedTarget)) host.classList.remove('is-pointer'); }, { signal });
        Wheel().wire(host, {
            live: (el, x, y) => { el.classList.add('is-dragging'); s.app.classList.add('is-scrubbing'); push(el, x, y); },
            commit: (el, cancelled) => { el.classList.remove('is-dragging'); s.app.classList.remove('is-scrubbing'); finish(s, el, cancelled); },
            // A held arrow key is one movement; Delete and a double-click are done at once.
            change: (el, x, y) => { if (!st.keys && !Number(el.dataset.wheelX) && !Number(el.dataset.wheelY)) return; push(el, x, y); if (!st.keys) finish(s, el); }
        }, signal);
        host.addEventListener('pointerdown', event => {
            const el = dialOf(event);
            if (!usable(el) || event.button !== 0) return;
            event.preventDefault();
            el.focus({ preventScroll: true });
            st.dial = { el, id: event.pointerId, x: event.clientX, from: event.clientX, value: valueOf(el), on: false };
            try { el.setPointerCapture(event.pointerId); } catch (_) { /* a synthetic pointer */ }
        }, { signal });
        host.addEventListener('pointermove', event => {
            const dial = st.dial;
            if (!dial || event.pointerId !== dial.id) return;
            if (!dial.on) { if (Math.abs(event.clientX - dial.from) < 2) return; dial.on = true; dial.el.classList.add('is-dragging'); s.app.classList.add('is-scrubbing'); if (P.tips) P.tips.hide(s); }
            const param = paramOf('color', dial.el.dataset.dial);
            dial.value = clamp(dial.value + (event.clientX - dial.x) * PACE[dial.el.dataset.dial] * (event.shiftKey ? 0.2 : 1), param.min, param.max);
            dial.x = event.clientX;
            turn(dial.el, dial.value);
        }, { signal });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => host.addEventListener(name, event => {
            const dial = st.dial;
            if (!dial || event.pointerId !== dial.id) return;
            st.dial = null;
            dial.el.classList.remove('is-dragging');
            s.app.classList.remove('is-scrubbing');
            finish(s, dial.el, name === 'pointercancel');
        }, { signal }));
        host.addEventListener('dblclick', event => { const el = dialOf(event); if (usable(el)) neutral(el); }, { signal });
        const neutral = el => { const def = paramOf('color', el.dataset.dial).default; if (Math.abs(valueOf(el) - def) > 1e-6) { turn(el, def); finish(s, el); } };
        host.addEventListener('keydown', event => {
            const el = dialOf(event), by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
            if (!usable(el) || event.altKey || event.ctrlKey || event.metaKey) return;
            if (by) turn(el, valueOf(el) + by * NUDGE[el.dataset.dial] * (event.shiftKey ? 10 : 1));
            else if (event.key === 'Delete' || event.key === 'Backspace') neutral(el); else return;
            event.preventDefault();
            event.stopPropagation();
        }, { signal });
        const held = target => target.closest && target.closest('[data-wheel],[data-dial]');
        host.addEventListener('keyup', event => { if (/^Arrow/.test(event.key) && held(event.target)) finish(s, held(event.target)); }, { signal });
        host.addEventListener('focusout', event => { if (st.keys && held(event.target)) finish(s, held(event.target)); }, { signal });
    }

    /* ---------------------------------------------------------------- effect stack, mask, key */
    // Which entries are open is shared with the inspector.
    const foldKey = (clip, index) => { const { id } = clip.effects[index]; return `${clip.id}:${id}:${clip.effects.slice(0, index).filter(entry => entry.id === id).length}`; };
    const openSet = s => s.fxOpen || (s.fxOpen = new Set());
    // The rows of an entry in the stack. The first colour effect has the wheels, the key its own tab.
    function entryRows(clip, index) {
        const entry = clip.effects[index], spec = Fx().effect(entry.id);
        if (!spec || entry.id === 'chroma_key' || entry.id === 'color' && firstOf(clip, 'color') === index) return [];
        const numbers = spec.params.filter(param => param.type === 'number' && !/_[xy]$/.test(param.id));
        if (entry.id === 'lut' && !(entry.params && entry.params.lut)) return [];
        return (entry.id === 'color' ? numbers.sort((a, b) => TONE.includes(b.id) - TONE.includes(a.id)) : numbers).map(param => ({ at: index, key: entry.id, param: param.id }));
    }
    const lutName = (s, ref) => { const look = Fx().looks().find(item => 'builtin:' + item.id === ref), asset = (s.project.assets || []).find(item => item.id === ref && item.kind === 'lut'); return look ? P.tr(s, look.label_key, look.id) : asset ? String(P.assetDisplayName(s, asset)).replace(/\.cube$/i, '') : ''; };
    function entryName(s, clip, index) {
        const entry = clip.effects[index], ref = entry.id === 'lut' ? String((entry.params && entry.params.lut) || '') : '';
        return ref && lutName(s, ref) ? `${P.tr(s, 'effect.lut.lut', 'Look')}: ${lutName(s, ref)}` : Panel().entryName(clip, index, words(s));
    }
    function stackMarkup(s, clip) {
        const e = value => P.esc(s, value), text = escaped(s), failed = Panel() && P.effectView ? P.effectView(s).failed : new Set();
        return clip.effects.map((entry, index) => {
            const name = e(entryName(s, clip, index)), foldable = entryRows(clip, index).length > 0, key = entry.id === 'chroma_key', ref = entry.id === 'lut' ? String((entry.params && entry.params.lut) || '') : '';
            const badge = (id, short, long) => `<span class="vs-fx-badge is-warn" data-stack-badge="${id}" role="img" aria-label="${named(short, name)}" title="${named(long, name)}">${P.icon('warn', 16)}</span>`;
            const badges = (ref && !lutName(s, ref) ? badge('missing', text('lookMissingShort', 'File missing'), text('lookMissing', 'The LUT file of this clip is missing in the project. Choose another look or load the file again.')) : '')
                + (!Fx().effectAvailable(entry.id) ? badge('unavailable', text('effectBadgeUnavailable', 'No export'), text('effectUnavailable', 'Not available: this server’s FFmpeg lacks this effect. The preview shows it, but the export refuses it.')) : '')
                + (failed.has(entry.id) ? badge('failed', text('effectBadgeFailed', 'Not in preview'), text('effectPreviewFailed', 'The preview cannot draw {{name}} and shows the picture without it. The export is not affected.')) : '');
            return `<div class="vs-stack-item" role="listitem" data-fx-entry="${index}" data-fx-id="${e(entry.id)}"><div class="vs-stack-row"><span class="vs-grip" data-stack-grip title="${text('effectDrag', 'Drag to change the order')}">${P.icon('grip', 16)}</span>`
                + `<button type="button" class="vs-stack-name" data-stack-head${foldable ? ` aria-expanded="false" title="${named(text('effectHeadHint', '{{name}}: show or hide the settings. Alt+Up / Alt+Down moves the effect in the stack.'), name)}"` : ` title="${name}"`}><span>${name}</span>${foldable ? P.icon('chevronDown', 14) : key ? P.icon('chevronRight', 14) : ''}</button>${badges}`
                + `<button type="button" class="vs-switch" role="switch" data-stack-on aria-checked="true" aria-label="${named(text('effectOn', '{{name}} on'), name)}"><span></span></button>`
                + `<button type="button" class="vs-icon-button is-dense is-quiet" data-stack-remove aria-label="${named(text('effectRemove', 'Remove {{name}}'), name)}" title="${named(text('effectRemove', 'Remove {{name}}'), name)}">${P.icon('close', 14)}</button></div>${foldable ? '<div class="vs-stack-rows" data-rows hidden></div>' : ''}</div>`;
        }).join('');
    }
    // Replaces the markup of a list only when it changed; the control with the focus gets it back.
    function put(host, markup) {
        if (host._markup === markup) return false;
        const active = host.contains(document.activeElement) ? document.activeElement : null, item = active && active.closest('[data-fx-entry]'), mark = active && Object.keys(active.dataset).find(name => /^(stack|key|mask)/.test(name));
        host._markup = markup;
        host.innerHTML = markup;
        if (mark) { const again = host.querySelector(`${item ? `[data-fx-entry="${item.dataset.fxEntry}"] ` : ''}[data-${mark.replace(/[A-Z]/g, char => '-' + char.toLowerCase())}${active.dataset[mark] ? `="${CSS.escape(active.dataset[mark])}"` : ''}]`); if (again) again.focus({ preventScroll: true }); }
        return true;
    }
    function syncStack(s, body, found, v) {
        const st = stateOf(s), clip = found ? found.clip : null, off = !C().canGrade(s, found), text = escaped(s), reason = reasonOf(s, found), note = reason ? `<p class="vs-hint" data-stack-note>${P.esc(s, reason)}</p>` : '';
        if (!clip || !(clip.effects || []).length) { put(body, note || `<p class="vs-hint">${text('stackEmpty', 'No effects yet. As soon as a wheel or a slider moves, the color correction is added by itself.')}</p>`); return; }
        put(body, note + `<div class="vs-stack" role="list">${stackMarkup(s, clip)}</div>`);
        body.querySelectorAll('.vs-stack-item').forEach((item, index) => {
            const entry = clip.effects[index], rows = item.querySelector('[data-rows]'), head = item.querySelector('[data-stack-head]'), open = !!rows && !st.sort && openSet(s).has(foldKey(clip, index)), on = item.querySelector('[data-stack-on]');
            item.classList.toggle('is-off', !entry.on);
            item.classList.toggle('is-open', open);
            item.classList.toggle('is-sorting', !!st.sort && st.sort.at === index);
            on.setAttribute('aria-checked', String(!!entry.on));
            on.disabled = item.querySelector('[data-stack-remove]').disabled = off;
            if (!rows) return;
            head.setAttribute('aria-expanded', String(open));
            rows.hidden = !open;
            if (open) syncRows(s, rows, found, entryRows(clip, index), v);
        });
    }
    function syncMask(s, body, found, v) {
        const text = escaped(s), mask = found ? found.clip.mask : null, off = !C().canGrade(s, found), shapes = [['none', 'maskNone'], ['rect', 'maskRect'], ['ellipse', 'maskEllipse']], reason = reasonOf(s, found);
        // Two parts, so that the choice of the shape stays under the pointer while the rows come and go.
        if (!body.querySelector(':scope > [data-mask-form]')) { body.innerHTML = '<div data-mask-form></div><div data-mask-values></div>'; body._markup = ''; }
        const rest = body.lastElementChild;
        put(body.firstElementChild, `${reason ? `<p class="vs-hint" data-stack-note>${P.esc(s, reason)}</p>` : ''}<div class="vs-wide-row"><span>${text('maskShape', 'Shape')}</span><div class="vs-segmented vs-icon-segmented" role="group" aria-label="${text('mask_shape', 'Mask shape')}">${shapes.map(([id, icon]) => `<button type="button" data-mask-kind="${id}" aria-label="${text('mask_' + id, id)}" title="${text('mask_' + id, id)}">${P.icon(icon, 18)}</button>`).join('')}</div></div>`);
        put(rest, mask ? `<div data-rows></div><div class="vs-switch-row"><span>${text('maskInvert', 'Invert')}</span><button type="button" class="vs-switch" role="switch" data-mask-invert aria-label="${text('mask_invert', 'Invert mask')}"><span></span></button></div><div data-rows></div>` : `<p class="vs-hint">${text('maskHint', 'A mask shows only a part of the clip. Outside of it, the track below appears.')}</p>`);
        body.querySelectorAll('[data-mask-kind]').forEach(button => { button.disabled = off; button.setAttribute('aria-pressed', String(button.dataset.maskKind === (mask ? mask.shape : 'none'))); });
        if (!mask) return;
        const invert = rest.querySelector('[data-mask-invert]'), lists = rest.querySelectorAll('[data-rows]');
        invert.disabled = off;
        invert.setAttribute('aria-checked', String(!!mask.invert));
        MASK.forEach((ids, at) => syncRows(s, lists[at], found, ids.map(id => ({ mask: id })), v));
    }
    function syncKey(s, body, found, v) {
        const text = escaped(s), clip = found ? found.clip : null, at = firstOf(clip, 'chroma_key'), off = !C().canGrade(s, found), reason = reasonOf(s, found), note = reason ? `<p class="vs-hint" data-stack-note>${P.esc(s, reason)}</p>` : '';
        if (at < 0) {
            const full = !!clip && (clip.effects || []).length >= Fx().LIMITS.effectsPerClip, why = full ? text('effectsFull', 'A clip can have at most 8 effects.') : '';
            put(body, `${note}<p class="vs-hint">${text('keyHint', 'The key makes one color transparent, for example a green background. The next track appears below it.')}</p><div class="vs-choices"><button type="button" class="vs-button is-dense" data-key-add title="${why}">${P.icon('plus', 16)}<span>${text('keyAdd', 'Add a key')}</span></button></div>`);
            body.querySelector('[data-key-add]').disabled = off || full;
            return;
        }
        const colour = String((clip.effects[at].params && clip.effects[at].params.color) || KEY_COLOR).toLowerCase(), presets = Object.entries(Panel().KEY_PRESETS);
        put(body, `${note}<div data-fx-entry="${at}"><div class="vs-wide-row vs-key-row"><span>${text('effect.chroma_key.color', 'Key color')}</span><span class="vs-key-tools"><label class="vs-color"><input type="color" data-key-colour aria-label="${text('effect.chroma_key.color', 'Key color')}"></label>`
            + `${presets.map(([id, value]) => { const label = text(id === 'green' ? 'keyPresetGreen' : 'keyPresetBlue', id === 'green' ? 'Green screen' : 'Blue screen'); return `<button type="button" class="vs-icon-button is-dense vs-key-preset" data-fx-key-preset="${id}" data-key-preset="${value}" aria-label="${label}" title="${label}"><span class="vs-key-swatch"></span></button>`; }).join('')}`
            + `<button type="button" class="vs-button is-dense" data-key-pick aria-pressed="false">${P.icon('pipette', 16)}<span>${text('keyPick', 'Pick in the picture')}</span></button></span></div><div data-rows></div></div>`);
        const input = body.querySelector('[data-key-colour]'), pick = body.querySelector('[data-key-pick]');
        if (input.value !== colour && !(stateOf(s).run && stateOf(s).run.owner === input)) { input.value = colour; }
        const hex = input.nextElementSibling;
        if (hex && hex.textContent !== input.value) hex.textContent = input.value;
        input.disabled = pick.disabled = off;
        pick.setAttribute('aria-pressed', String(C().picking(s)));
        body.querySelectorAll('[data-key-preset]').forEach(button => { button.disabled = off; button.setAttribute('aria-pressed', String(button.dataset.keyPreset === colour)); });
        syncRows(s, body.querySelector('[data-rows]'), found, KEYS.map(param => ({ at, key: 'chroma_key', param })), v);
        if (!hex) P.rows.arm(s, body);
    }

    /* ---- the right part of the deck: one panel with three tabs, or two panels in a wide window */
    const isWide = s => s.q('[data-deck]').clientWidth >= WIDE;
    function partMarkup(s, wide) {
        const text = escaped(s), tab = (id, name) => `<button type="button" role="tab" data-deck-tab="${id}" aria-selected="false" tabindex="-1">${name}<small></small><span class="vs-tab-dot" hidden></span></button>`;
        const tabs = list => `<div class="vs-text-tabs" role="tablist" aria-label="${text('effects', 'Effects')}">${list.join('')}</div>`, extra = [tab('mask', text('mask', 'Mask')), tab('key', text('keyTab', 'Key'))], body = id => `<div class="vs-deck-body" data-deck-body="${id}"></div>`;
        const add = `<button type="button" class="vs-icon-button is-dense is-quiet" data-stack-add aria-haspopup="menu" aria-expanded="false" aria-label="${text('effectAdd', 'Add effect')}" title="${text('effectAdd', 'Add effect')}">${P.icon('plus', 18)}</button>`;
        return wide ? `<section class="vs-deck-stack"><header><strong>${text('effects', 'Effects')} <small data-stack-count></small></strong>${add}</header>${body('fx')}</section><section class="vs-deck-stack"><header>${tabs(extra)}</header>${body('mask')}${body('key')}</section>`
            : `<section class="vs-deck-stack"><header>${tabs([tab('fx', text('effects', 'Effects'))].concat(extra))}${add}</header>${body('fx')}${body('mask')}${body('key')}</section>`;
    }
    const shownTabs = (st, wide) => (wide ? ['fx', st.tab === 'key' ? 'key' : 'mask'] : [st.tab]);
    function syncPart(s, found, v) {
        const st = stateOf(s), grid = s.q('.vs-deck-grid'), wide = isWide(s), part = s.q('[data-deck-part]'), shown = shownTabs(st, wide), clip = found ? found.clip : null, count = clip ? (clip.effects || []).length : 0, marked = { mask: !!clip && !!clip.mask, key: firstOf(clip, 'chroma_key') >= 0 };
        const signature = wide + P.uiLocale();
        if (part._part !== signature) { part._part = signature; part.innerHTML = partMarkup(s, wide); grid.classList.toggle('is-wide', wide); }
        part.querySelectorAll('[data-deck-tab]').forEach(tab => {
            const id = tab.dataset.deckTab, on = shown.includes(id);
            tab.setAttribute('aria-selected', String(on));
            tab.tabIndex = on ? 0 : -1;
            tab.querySelector('small').textContent = id === 'fx' && count ? ' ' + count : '';
            tab.querySelector('.vs-tab-dot').hidden = !marked[id];
        });
        const total = part.querySelector('[data-stack-count]'), add = part.querySelector('[data-stack-add]'), full = count >= Fx().LIMITS.effectsPerClip;
        if (total) total.textContent = count ? String(count) : '';
        add.hidden = !wide && st.tab !== 'fx';
        add.disabled = !C().canGrade(s, found) || full;
        add.title = full ? P.tr(s, 'effectsFull', 'A clip can have at most 8 effects.') : P.tr(s, 'effectAdd', 'Add effect');
        part.querySelectorAll('[data-deck-body]').forEach(body => {
            const id = body.dataset.deckBody;
            body.hidden = !shown.includes(id);
            if (!body.hidden) (id === 'fx' ? syncStack : id === 'mask' ? syncMask : syncKey)(s, body, found, v);
        });
        syncMaskMode(s, found, shown.includes('mask') && (!wide || st.tab === 'mask'));
    }
    // The mask tab shows the handles of the mask in the picture; Escape in the picture takes them away until the next visit.
    function syncMaskMode(s, found, open) {
        const st = stateOf(s), wanted = open && C().canGrade(s, found) && !!found.clip.mask && s.selectedClipId === found.clip.id && !(s.preview && s.preview.isPlaying());
        if (wanted && !s.maskMode && !st.maskOwn && !st.maskBusy) {
            const active = document.activeElement;
            st.maskBusy = true;
            try { st.maskOwn = !!P.setMaskMode(s, true); } finally { st.maskBusy = false; }
            if (active && active !== document.activeElement && active.isConnected) active.focus({ preventScroll: true });
        } else if (!wanted && st.maskOwn) { st.maskOwn = false; if (s.maskMode) { const active = document.activeElement; P.setMaskMode(s, false); if (active && active.isConnected && active !== document.activeElement) active.focus({ preventScroll: true }); } }
    }
    function setTab(s, id, focus) {
        const st = stateOf(s);
        C().setPick(s, null);
        st.tab = id;
        st.maskOwn = !!s.maskMode && st.maskOwn;
        syncPart(s, C().target(s), viewOf(s, C().target(s)));
        if (focus) { const tab = s.q(`[data-deck-tab="${id}"]`); if (tab) tab.focus({ preventScroll: true }); }
    }

    /* ---- the stack under the pointer and the keys */
    const headAt = (s, index) => s.q(`[data-deck] [data-fx-entry="${index}"] [data-stack-head]`);
    function removeAt(s, index) {
        if (!once(s, 'effect', (project, id) => K().removeEffect(project, id, index))) return;
        const next = headAt(s, index) || headAt(s, index - 1) || s.q('[data-stack-add]');
        if (next) next.focus({ preventScroll: true });
    }
    function moveAt(s, from, to) { if (once(s, 'effect order', (project, id) => K().moveEffect(project, id, from, to))) { const head = headAt(s, to); if (head) head.focus({ preventScroll: true }); } }
    function openMenuOf(s, index, x, y, anchor) {
        const found = C().claim(s), clip = found.clip, off = !C().canGrade(s, found), reason = reasonOf(s, found), name = entryName(s, clip, index);
        const run = {
            reset: () => once(s, 'effect', (project, id) => K().resetEffect(project, id, index)), up: () => moveAt(s, index, index - 1), down: () => moveAt(s, index, index + 1),
            'lut-upload': () => C().loadLUT(s, clip.id, String(index)), remove: () => removeAt(s, index)
        };
        P.openMenu(s, x, y, [{ title: name }].concat(Panel().entryMenu(clip, index).map(item => ({ label: named(P.tr(s, item.key, item.text), name), icon: item.icon, shortcut: item.keys && P.tips ? P.tips.keyNames(s, item.keys).join(' ') : '', disabled: off || item.disabled, reason: off ? reason : '', run: run[item.id] }))), name, () => headAt(s, index) || s.app, anchor ? { anchor } : undefined);
    }
    function openAdd(s, button) {
        const found = C().claim(s);
        if (C().refuse(s, found)) return;
        const items = Panel().menuModel(found.clip).flatMap(group => [{ title: P.tr(s, group.label_key, group.category) }].concat(group.items.map(item => ({ label: P.tr(s, item.label_key, item.id), disabled: item.disabled && item.reason !== 'effectUnavailable', reason: item.reason ? P.tr(s, item.reason, '') : '', run: () => addEffect(s, item.id) }))));
        const rect = button.getBoundingClientRect();
        P.openMenu(s, rect.right, rect.bottom, items, P.tr(s, 'effectAdd', 'Add effect'), () => s.q('[data-stack-add]'), { anchor: button, side: 'end' });
    }
    function addEffect(s, id) {
        const found = C().claim(s);
        if (C().refuse(s, found) || P.addEffect(s, found.clip.id, id) === false) return;
        const clip = T().clipFor(s.project, found.clip.id).clip, index = id === 'chroma_key' ? 0 : clip.effects.length - 1;
        if (id === 'chroma_key') setTab(s, 'key'); else { openSet(s).add(foldKey(clip, index)); follow(s); }
        const head = headAt(s, index);
        if (head) { head.focus({ preventScroll: true }); head.scrollIntoView({ block: 'nearest' }); }
    }
    // The row follows the grip; the picture shows the new order at once. The whole way is one undo step.
    function wireSort(s, host) {
        const st = stateOf(s), signal = s.abort.signal;
        host.addEventListener('pointerdown', event => {
            const grip = event.target.closest('[data-stack-grip]'), found = grip && C().target(s);
            if (!grip || event.button !== 0) return;
            event.preventDefault();
            if (C().refuse(s, found)) return;
            const at = Number(grip.closest('[data-fx-entry]').dataset.fxEntry);
            st.sort = { id: event.pointerId, clip: found.clip.id, from: at, at, y: event.clientY, gesture: null };
            try { host.setPointerCapture(event.pointerId); } catch (_) { /* a synthetic pointer */ }
        }, { signal });
        host.addEventListener('pointermove', event => {
            const sort = st.sort;
            if (!sort || event.pointerId !== sort.id || !sort.gesture && Math.abs(event.clientY - sort.y) < 4) return;
            sort.gesture = sort.gesture || P.gesture(s);
            const found = T().clipFor(s.project, sort.clip), to = clamp(sort.from + Math.round((event.clientY - sort.y) / ROW), 0, found.clip.effects.length - 1);
            if (to !== sort.at && sort.gesture.live(project => K().moveEffect(project, sort.clip, sort.at, to))) sort.at = to;
            follow(s);
        }, { signal });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => host.addEventListener(name, event => {
            const sort = st.sort;
            if (!sort || event.pointerId !== sort.id) return;
            st.sort = null;
            if (!sort.gesture) return;
            if (name === 'pointercancel') sort.gesture.cancel(); else sort.gesture.commit();
            C().refresh(s);
        }, { signal }));
    }
    function onClick(s, event) {
        const hit = event.target.closest ? event.target.closest('[data-deck] button,[data-scope-panel] button') : null;
        if (!hit) return false;
        if (hit.closest('[data-scope-panel]')) return scopeClick(s, hit);
        const data = hit.dataset, item = hit.closest('[data-fx-entry]'), index = item ? Number(item.dataset.fxEntry) : -1, found = C().target(s);
        if (hit.disabled || data.kfPath) return false;
        if (data.gradeReset) reset(s, data.gradeReset === 'tone' ? TONE : [data.gradeReset, data.gradeReset + '_x', data.gradeReset + '_y']);
        else if (data.deckTab) setTab(s, data.deckTab);
        else if (data.stackAdd != null) openAdd(s, hit);
        else if (data.stackHead != null) toggleEntry(s, found, index);
        else if (data.stackOn != null) once(s, 'effect', (project, id) => K().setEffectOn(project, id, index, hit.getAttribute('aria-checked') !== 'true'));
        else if (data.stackRemove != null) removeAt(s, index);
        else if (data.maskKind) { if (data.maskKind !== 'none') stateOf(s).maskOwn = false; once(s, 'mask', (project, id) => (data.maskKind === 'none' ? K().removeMask(project, id) : K().setMask(project, id, { shape: data.maskKind }, s.frame))); }
        else if (data.maskInvert != null) once(s, 'mask', (project, id) => K().setMask(project, id, { invert: hit.getAttribute('aria-checked') !== 'true' }, s.frame));
        else if (data.keyAdd != null) addEffect(s, 'chroma_key');
        else if (data.keyPreset) setKeyColour(s, index, data.keyPreset);
        else if (data.keyPick != null) { C().setPick(s, C().picking(s) ? null : colour => setKeyColour(s, firstOf((C().target(s) || {}).clip, 'chroma_key'), colour)); follow(s); }
        else return false;
        return true;
    }
    function toggleEntry(s, found, index) {
        if (!found) return;
        const { clip } = found;
        if (clip.effects[index].id === 'chroma_key') { setTab(s, 'key', true); return; }
        if (!entryRows(clip, index).length) return;
        const open = openSet(s), key = foldKey(clip, index);
        if (!open.delete(key)) open.add(key);
        follow(s);
    }
    const setKeyColour = (s, index, colour) => { if (index >= 0) once(s, 'key color', (project, id) => K().setEffectParams(project, id, index, { color: colour }, s.frame)); follow(s); };
    function onKeyFirst(s, event) {
        const target = event.target, key = event.key, plain = !event.ctrlKey && !event.metaKey && !event.altKey;
        if (!target.closest || !target.closest('[data-deck]')) return false;
        const done = () => { event.preventDefault(); event.stopPropagation(); return true; }, tab = target.closest('[data-deck-tab]'), head = target.closest('[data-stack-head]');
        if (tab && plain && /^(ArrowLeft|ArrowRight|Home|End)$/.test(key)) {
            const list = Array.from(tab.parentElement.querySelectorAll('[data-deck-tab]')), at = list.indexOf(tab);
            setTab(s, list[key === 'Home' ? 0 : key === 'End' ? list.length - 1 : (at + (key === 'ArrowRight' ? 1 : -1) + list.length) % list.length].dataset.deckTab, true);
            return done();
        }
        if (!head) return false;
        const found = C().target(s), index = Number(head.closest('[data-fx-entry]').dataset.fxEntry);
        if (event.altKey && !event.ctrlKey && !event.metaKey && (key === 'ArrowUp' || key === 'ArrowDown')) { const to = index + (key === 'ArrowUp' ? -1 : 1); if (to >= 0 && to < found.clip.effects.length) moveAt(s, index, to); return done(); }
        if (plain && (key === 'Delete' || key === 'Backspace')) { removeAt(s, index); return done(); }
        if (plain && (key === 'ArrowUp' || key === 'ArrowDown')) { const next = headAt(s, index + (key === 'ArrowUp' ? -1 : 1)); if (next) next.focus({ preventScroll: true }); return done(); }
        return false;
    }
    (P.onClick = P.onClick || []).push(onClick);
    (P.onKeyFirst = P.onKeyFirst || []).push(onKeyFirst);

    P.regions = P.regions || {};
    P.regions.deck = {
        ws: 'colour',
        markup: (s, label) => `<div class="vs-deck-grid"><div class="vs-deck-wheels" data-deck-wheels data-fx-entry="color" role="group" aria-label="${label('sectionWheels', 'Color wheels')}">${WHEELS.map(item => wheelMarkup(s, item)).join('')}</div>`
            + `<section class="vs-deck-tone" data-deck-tone data-fx-entry="color" aria-label="${label('sectionTone', 'Exposure and color')}"><header><strong>${label('sectionTone', 'Exposure and color')}</strong><button type="button" class="vs-icon-button is-dense is-quiet" data-grade-reset="tone" aria-label="${label('toneReset', 'Reset exposure and color')}" title="${label('toneReset', 'Reset exposure and color')}">${P.icon('reset', 16)}</button></header><div data-rows></div></section>`
            + `<div class="vs-deck-part" data-deck-part></div></div>`,
        mount(s) {
            const host = s.q('[data-deck]');
            wireRows(s, host);
            wireWheels(s, host);
            wireSort(s, host);
            host.addEventListener('contextmenu', event => {
                const row = event.target.closest('.vs-stack-row');
                if (!row) return;
                event.preventDefault();
                const index = Number(row.closest('[data-fx-entry]').dataset.fxEntry), rect = row.getBoundingClientRect(), key = event.button !== 2;
                openMenuOf(s, index, key ? rect.left + 28 : event.clientX, key ? rect.bottom : event.clientY);
            }, { signal: s.abort.signal });
            // The colour field of the browser reports every colour on the way; the last one is the edit.
            const colour = event => { const input = event.target; if (!input.matches('[data-key-colour]')) return; if (event.type === 'input') move(s, input, input.closest('[data-fx-entry]').dataset.fxEntry, { color: input.value }); else finish(s, input); };
            ['input', 'change'].forEach(type => host.addEventListener(type, colour, { signal: s.abort.signal }));
        },
        render(s) {
            const host = s.q('[data-deck]'), found = C().target(s);
            host.classList.toggle('is-empty', !found);
            host.classList.toggle('is-quiet', !!found && !C().canGrade(s, found));
            syncValues(s, found);
        }
    };
    const isAnimated = clip => (clip.effects || []).some(entry => Object.keys(entry.keyframes || {}).length) || Object.keys(clip.keyframes || {}).some(path => /^mask\./.test(path));
    // The playhead moved within the same clip: only animated values change, and the marks beside the values.
    P.gradeFrame = function (s, found) {
        const st = stateOf(s), playing = !!s.preview && s.preview.isPlaying();
        if (!s.q('[data-deck-wheels]') || playing && (!found || !isAnimated(found.clip) || (st.skip = !st.skip))) return;
        syncValues(s, found);
        if (!playing || found && isAnimated(found.clip)) C().syncAmount(s, found);
    };
    (P.onLayout = P.onLayout || []).push(s => { if (s.workspace === 'colour' && s.project && s.q('[data-deck-wheels]')) { syncValues(s, C().target(s)); P.regions.scopePanel.render(s); } });
    (P.onWorkspace = P.onWorkspace || []).push((s, next) => { const st = stateOf(s); st.maskOwn = false; if (next !== 'colour') { finish(s); cancelAnimationFrame(st.scopeRaf); } });
    (P.onPlay = P.onPlay || []).push((s, playing) => { if (s.workspace !== 'colour' || !s.project || !s.q('[data-deck-wheels]')) return; if (!playing) stateOf(s).maskOwn = false; syncPart(s, C().target(s), viewOf(s, C().target(s))); });

    /* ---------------------------------------------------------------- the scopes beside the picture */
    // Waveform, RGB parade and vectorscope of the picture the scopes read (256 x 144), drawn at the resolution of the screen.
    // The formulas are those of video-studio-scope-math.js (BT.709, display-referred).
    const SCOPES = [['waveform', 'scopeWaveform', 'Waveform', 'scopeWaveHint', 'Brightness from left to right'], ['parade', 'scopeParade', 'RGB parade', 'scopeParadeHint', 'Red, green and blue side by side'], ['vector', 'scopeVectorscope', 'Vectorscope', 'scopeVectorHint', 'Hue and saturation, with the line of skin tones']];
    const GROUND = [9, 10, 12], INK = '#a4a8b0', RIM = 0.46; // share of the colour difference at the rim: the 75 % bars sit well inside
    const TARGETS = [['R', 191, 0, 0], ['Yl', 191, 191, 0], ['G', 0, 191, 0], ['Cy', 0, 191, 191], ['B', 0, 0, 191], ['Mg', 191, 0, 191]];
    const shownScopes = s => (s.view && s.view.colourScopes) || SCOPES.map(item => item[0]);
    P.regions.scopePanel = {
        ws: 'colour',
        markup: (s, label) => `<header><h2>${label('scopes', 'Scopes')}</h2><button type="button" class="vs-icon-button is-dense" data-scope-menu aria-haspopup="menu" aria-expanded="false" aria-label="${label('scopesShow', 'Scopes to show')}" title="${label('scopesShow', 'Scopes to show')}">${P.icon('view', 18)}</button></header><div class="vs-scope-list" data-scope-list></div>`,
        render(s) {
            const host = s.q('[data-scope-list]'), shown = SCOPES.filter(item => shownScopes(s).includes(item[0])), text = (key, fallback) => P.esc(s, P.tr(s, key, fallback)), close = text('close', 'Close');
            const markup = shown.map(([id, key, name, hintKey, hint]) => `<figure class="is-${id}"><figcaption><span title="${text(hintKey, hint)}">${text(key, name)}</span><button type="button" class="vs-icon-button is-dense" data-scope-close="${id}" aria-label="${text(key, name)}: ${close}" title="${close}">${P.icon('close', 14)}</button></figcaption><div><canvas data-scope-face="${id}" role="img" aria-label="${text(hintKey, hint)}"></canvas></div></figure>`).join('') || `<p>${text('scopesClosed', 'All scopes are closed.')}</p>`;
            if (host._markup !== markup) { host._markup = markup; host.innerHTML = markup; }
            drawScopes(s, stateOf(s).reading, true);
        }
    };
    function setScope(s, id, on) {
        const view = s.view || (s.view = {}), next = SCOPES.map(item => item[0]).filter(name => (name === id ? on : shownScopes(s).includes(name)));
        view.colourScopes = next;
        if (P.saveView) P.saveView(s);
        P.regions.scopePanel.render(s);
    }
    function scopeClick(s, hit) {
        if (hit.dataset.scopeClose == null && hit.dataset.scopeMenu == null) return false;
        if (hit.dataset.scopeClose) { setScope(s, hit.dataset.scopeClose, false); s.q('[data-scope-menu]').focus({ preventScroll: true }); return true; }
        const rect = hit.getBoundingClientRect();
        P.openMenu(s, rect.right, rect.bottom, SCOPES.map(([id, key, name]) => ({ label: P.tr(s, key, name), checked: () => shownScopes(s).includes(id), stay: true, run: () => setScope(s, id, !shownScopes(s).includes(id)) })), P.tr(s, 'scopesShow', 'Scopes to show'), () => s.q('[data-scope-menu]'), { anchor: hit, side: 'end' });
        return true;
    }
    // Dragging a wheel redraws every scope with every reading; while the project plays they take turns, one per picture.
    function drawScopes(s, frame, all) {
        const st = stateOf(s), faces = frame && s.workspace === 'colour' ? Array.from(s.app.querySelectorAll('[data-scope-face]')).filter(face => face.parentElement.clientWidth > 40 && face.parentElement.clientHeight > 40) : [];
        st.reading = frame;
        cancelAnimationFrame(st.scopeRaf);
        const draw = face => { const box = face.parentElement, id = face.dataset.scopeFace; (id === 'vector' ? drawVector : drawLevels)(face, frame, box.clientWidth, box.clientHeight, id === 'parade'); };
        if (all || !(s.preview && s.preview.isPlaying())) { faces.forEach(draw); return; }
        const next = () => { const face = faces.shift(); if (!face || s.disposed) return; draw(face); if (faces.length) st.scopeRaf = requestAnimationFrame(next); };
        next();
    }
    (P.onScopeFrame = P.onScopeFrame || []).push((s, frame) => drawScopes(s, frame));
    const scopeFont = ctx => { ctx.font = `400 11.5px ${getComputedStyle(ctx.canvas).fontFamily}`; ctx.textBaseline = 'middle'; };
    const buffers = new Map();
    // A cleared buffer per use and size: three scopes at ten readings a second would otherwise leave megabytes behind.
    function buffer(name, size) { let list = buffers.get(name); if (!list || list.length < size) buffers.set(name, list = new Float32Array(size)); list.fill(0, 0, size); return list; }
    function drawLevels(canvas, frame, w, h, parade) {
        const { data, width: sw, height: sh } = frame, k = window.devicePixelRatio || 1, ctx = surface(canvas, w, h), left = 28, top = 7, pw = Math.round((w - left) * k), ph = Math.round((h - 14) * k);
        ctx.fillStyle = `rgb(${GROUND})`;
        ctx.fillRect(left, 0, w - left, h);
        const parts = parade ? [[0, [255, 96, 88]], [1, [104, 222, 128]], [2, [104, 150, 255]]] : [[-1, [206, 232, 220]]], gap = parade ? Math.round(6 * k) : 0, cw = Math.floor((pw - gap * (parts.length - 1)) / parts.length);
        if (cw < 8 || ph < 8) return;
        // One hit is visible, many saturate softly. The strength follows the number of samples behind one pixel.
        const gain = 0.16 * ph / 120 * Math.max(1, cw / sw * 0.8) * (216 / sh) * Math.max(1, Math.min(1.5, 384 / sw));
        parts.forEach(([channel, color], n) => {
            const count = buffer('levels', cw * ph), image = ctx.createImageData(cw, ph), out = new Uint32Array(image.data.buffer);
            for (let i = 0; i < sw; i++) {
                const from = Math.floor(i * cw / sw), to = Math.max(from + 1, Math.floor((i + 1) * cw / sw));
                for (let j = 0, q = i * 4; j < sh; j++, q += sw * 4) {
                    const value = channel < 0 ? 0.2126 * data[q] + 0.7152 * data[q + 1] + 0.0722 * data[q + 2] : data[q + channel], y = (1 - value / 255) * (ph - 1), row = Math.floor(y), share = y - row;
                    for (let x = from; x < to; x++) { count[row * cw + x] += 1 - share; if (row + 1 < ph) count[(row + 1) * cw + x] += share; }
                }
            }
            for (let o = 0; o < out.length; o++) {
                const hit = count[o], v = hit ? 1 - Math.exp(-hit * gain) : 0;
                out[o] = 0xff000000 | (GROUND[2] + (color[2] - GROUND[2]) * v) << 16 | (GROUND[1] + (color[1] - GROUND[1]) * v) << 8 | (GROUND[0] + (color[0] - GROUND[0]) * v);
            }
            ctx.putImageData(image, Math.round(left * k) + n * (cw + gap), Math.round(top * k));
        });
        scopeFont(ctx);
        ctx.textAlign = 'right';
        const step = h < 110 ? 50 : 25;
        for (let level = 0; level <= 100; level += 25) {
            const y = Math.round((top + (h - 14) * (1 - level / 100)) * k) / k;
            ctx.fillStyle = level % 100 ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.24)';
            ctx.fillRect(left, y, w - left, 1 / k);
            if (level % step === 0) { ctx.fillStyle = INK; ctx.fillText(String(level), left - 6, clamp(y + 0.5, 7, h - 7)); }
        }
        ctx.fillStyle = `rgb(${GROUND})`;
        for (let n = 1; n < parts.length; n++) ctx.fillRect(left + (n * cw + (n - 1) * gap) / k, 0, gap / k, h);
    }
    function drawVector(canvas, frame, w, h) {
        const { data, width: sw, height: sh } = frame, k = window.devicePixelRatio || 1, size = Math.min(w, h), ctx = surface(canvas, w, h), n = Math.round(size * k), r = size / 2, R = r - 1, X = Math.round((w - size) / 2), Y = Math.round((h - size) / 2), cx = X + r, cy = Y + r;
        const sum = buffer('hues', n * n * 3), hit = buffer('hits', n * n), more = 384 * 216 / (sw * sh);
        for (let i = 0, end = sw * sh * 4; i < end; i += 4) {
            const a = data[i], b = data[i + 1], c = data[i + 2], tone = SM().chroma(a, b, c), x = Math.round((r + tone.cb / RIM * R) * k), y = Math.round((r - tone.cr / RIM * R) * k);
            if (x < 0 || y < 0 || x >= n || y >= n) continue;
            const o = y * n + x, low = Math.min(a, b, c), f = 150 / Math.max(40, Math.max(a, b, c) - low);
            hit[o]++; sum[o * 3] += 105 + (a - low) * f; sum[o * 3 + 1] += 105 + (b - low) * f; sum[o * 3 + 2] += 105 + (c - low) * f;
        }
        const image = ctx.createImageData(n, n), out = image.data, gain = 0.42 * Math.max(1, (n / 220) ** 1.4) * more;
        for (let o = 0, end = n * n; o < end; o++) {
            const q = hit[o], v = q ? 1 - Math.exp(-(q + 0.8) * gain) : 0;
            for (let c = 0; c < 3; c++) out[o * 4 + c] = GROUND[c] + ((q ? sum[o * 3 + c] / q : 0) - GROUND[c]) * v;
            out[o * 4 + 3] = 255;
        }
        ctx.putImageData(image, Math.round(X * k), Math.round(Y * k));
        ctx.globalCompositeOperation = 'destination-in';
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.lineWidth = 1;
        const stroke = (style, path) => { ctx.strokeStyle = style; ctx.beginPath(); path(); ctx.stroke(); };
        stroke('rgba(255,255,255,.26)', () => ctx.arc(cx, cy, R - 0.5, 0, 7));
        stroke('rgba(255,255,255,.11)', () => { ctx.arc(cx, cy, R / 2, 0, 7); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); });
        const skin = SM().skinAngle();
        stroke('rgba(255,196,150,.8)', () => { ctx.moveTo(cx, cy); ctx.lineTo(cx + R * Math.cos(skin), cy - R * Math.sin(skin)); });
        scopeFont(ctx);
        ctx.textAlign = 'center';
        TARGETS.forEach(([name, a, b, c]) => {
            const tone = SM().chroma(a, b, c), x = tone.cb / RIM * R, y = -tone.cr / RIM * R, length = Math.hypot(x, y);
            ctx.strokeStyle = 'rgba(255,255,255,.5)';
            ctx.strokeRect(Math.round(cx + x) - 3.5, Math.round(cy + y) - 3.5, 7, 7);
            ctx.fillStyle = INK;
            ctx.fillText(name, cx + x * (length - 13) / length, cy + y * (length - 13) / length);
        });
    }
})();
