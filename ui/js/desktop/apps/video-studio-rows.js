(function () {
    'use strict';

    // Property rows: sections with folds, and values that are dragged, typed, stepped with keys and reset.
    // - A value is the <output> beside a slider, or a number or time input. The slider and the input stay the owners of the
    //   edit: this file sets them and sends `input` and `change`, so undo steps, automatic keyframes, limits and read-only
    //   stay where they are. The box, crop and mask fields change the picture live through P.gesture.
    // - Typing happens in an own field over the value, so the control below never holds half a number.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const T = () => window.VideoStudioTimeline;
    const Time = () => window.VideoStudioTime;
    const Fx = () => window.VideoStudioEffects;
    const KE = () => window.VideoStudioKeyframeEdit;
    const tr = (s, key, fallback) => P.tr(s, key, fallback);
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

    const SLOP = 3, TYPE_DELAY = 230, DOUBLE = 500, BIG = 5, FINE = 0.2;
    const RANGE = 'input[type="range"]', FIELD = 'input[type="number"],input[type="text"][inputmode="decimal"]';
    const COLOUR = '.vs-color input[type="color"]';
    const ROW = '.vs-kf-line,.vs-kf-field,.vs-row', LONE = 'label.vs-slider,label.vs-field';
    const BOX = ['x', 'y', 'width', 'height'];
    // Defaults of the fields whose markup names none.
    const DEFAULTS = { field: { x: 0, y: 0, width: 100, height: 100, speed: 1 }, crop: { l: 0, t: 0, r: 0, b: 0 }, maskField: { x: 0, y: 0, rotation: 0, feather: 0 } };
    // These sliders fill from their left end although their default lies inside the range: they show an amount.
    const AMOUNTS = ['volume', 'size', 'opacity', 'font_size', 'fade_in', 'fade_out'];
    const states = new WeakMap();
    function stateOf(s) {
        let st = states.get(s);
        if (!st) states.set(s, st = { edit: null, drag: null, hold: null, timer: 0, clickAt: 0, moved: false, second: false, want: null, observer: null });
        return st;
    }

    /* ---- numbers (no DOM) */
    function decimals(step) { const text = String(step), at = text.indexOf('.'); return at < 0 ? 0 : text.length - at - 1; }
    // The nearest value on the step grid of a control, inside its limits.
    function snap(value, spec) {
        const step = spec.step > 0 ? spec.step : 1, base = Number.isFinite(spec.min) ? spec.min : 0;
        let out = base + Math.round((clamp(value, spec.min, spec.max) - base) / step) * step;
        if (out > spec.max) out -= step;
        return Number(out.toFixed(Math.min(8, Math.max(decimals(step), decimals(base)))));
    }
    // One pixel is one step; Shift makes it five, Alt a fifth. `travel` is the exact distance from the start value, so slow
    // fine drags add up; it stops at the limits, so that the way back answers at once.
    function travel(sofar, pixels, start, spec, mods) {
        const step = spec.step > 0 ? spec.step : 1, factor = mods && mods.shiftKey ? BIG : mods && mods.altKey ? FINE : 1;
        return clamp(sofar + pixels * step * factor, spec.min - start, spec.max - start);
    }
    function decimalSign(locale) { const part = new Intl.NumberFormat(locale || 'en').formatToParts(1.5).find(item => item.type === 'decimal'); return part ? part.value : '.'; }
    // A typed number: point or comma, any minus sign, a unit behind it. In "5.600" the sign separates thousands when the page
    // writes decimals with the other one and the control reaches that high. NaN when it is no number.
    function parseNumber(text, locale, max) {
        let raw = String(text == null ? '' : text).replace(/[−–]/g, '-').replace(/[\s'’]/g, '').replace(/[^\d.,]+$/, '');
        if (!/^[+-]?[\d.,]*\d[\d.,]*$/.test(raw)) return NaN;
        const sign = decimalSign(locale), other = sign === ',' ? '.' : ',';
        const grouped = new RegExp('^[+-]?\\d{1,3}(\\' + other + '\\d{3})+$').test(raw);
        if (raw.includes('.') && raw.includes(',')) { const last = raw.lastIndexOf('.') > raw.lastIndexOf(',') ? '.' : ','; raw = raw.split(last === '.' ? ',' : '.').join(''); }
        else if (grouped && Number(max) >= 1000) raw = raw.split(other).join('');
        raw = raw.replace(',', '.');
        return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(raw) ? Number(raw) : NaN;
    }
    function formatNumber(value, locale, digits) { return Number(value).toLocaleString(locale || 'en', { useGrouping: false, maximumFractionDigits: digits }).replace('−', '-'); }
    // The filled part of a slider in percent: from the default to the value when the default lies inside the range, else from
    // the left end.
    function stretch(value, min, max, def, amount) {
        const at = v => (max > min ? clamp((v - min) / (max - min) * 100, 0, 100) : 0), pos = at(value);
        if (amount || !Number.isFinite(def) || def <= min || def >= max) return [0, pos];
        const from = at(def);
        return [Math.min(from, pos), Math.max(from, pos)];
    }

    /* ---- one control and its value */
    const isTime = control => control.type === 'text';
    const isRange = control => control.type === 'range';
    function defaultOf(control) {
        if (control.dataset.default != null && control.dataset.default !== '') return Number(control.dataset.default);
        for (const name of Object.keys(DEFAULTS)) if (control.dataset[name] != null && DEFAULTS[name][control.dataset[name]] != null) return DEFAULTS[name][control.dataset[name]];
        return NaN;
    }
    // Sliders in frames show seconds.
    const inFrames = control => isRange(control) && (/^fade_/.test(control.dataset.field || '') || control.dataset.transitionDuration != null || control.dataset.animDuration != null);
    // Shown number = stored number × scale.
    function scaleOf(control) {
        if (control.dataset.scale) return Number(control.dataset.scale) || 1;
        if (control.dataset.textStyle === 'background_opacity') return 100;
        if (control.dataset.fxParam && Fx()) for (const spec of Fx().effects()) {
            const param = (spec.params || []).find(item => item.id === control.dataset.fxParam && String(item.max) === control.max);
            if (param) return param.unit === 'height' ? 100 : 1;
        }
        return 1;
    }
    function specOf(s, control) {
        if (isTime(control)) return { min: 0, max: s.project && P.maxFrames ? P.maxFrames(s) : Infinity, step: 1 };
        const number = (name, other) => (control[name] === '' ? other : Number(control[name]));
        return { min: number('min', -Infinity), max: number('max', Infinity), step: Number(control.step) || 1 };
    }
    function readControl(s, control) {
        if (isTime(control)) return Time().parseTime(control.value, s.project);
        return control.value === '' ? NaN : Number(control.value);
    }
    function writeControl(s, control, value) { control.value = isTime(control) ? Time().formatTime(Math.round(value), s.project) : String(value); }
    function valueOf(control) { return control && isRange(control) ? control.parentElement && control.parentElement.querySelector('output') : control; }
    function controlOf(value) { return value && value.matches('output') ? value.parentElement && value.parentElement.querySelector(RANGE) : value; }
    function nameOf(control) {
        const own = control.getAttribute('aria-label'), label = control.closest('label'), text = label && label.querySelector('span');
        return own || (text ? text.textContent.trim() : '');
    }
    // The text in the typing field: the stored number in the shown unit, without the unit.
    function typedText(s, control) {
        if (isTime(control)) return control.value;
        const value = readControl(s, control), locale = P.uiLocale ? P.uiLocale() : 'en';
        if (!Number.isFinite(value)) return '';
        if (inFrames(control)) return formatNumber(Time().framesToSeconds(value, s.project), locale, 2);
        const scale = scaleOf(control);
        return formatNumber(value * scale, locale, isRange(control) ? Math.max(0, decimals(control.step || 1) - Math.round(Math.log10(scale))) : 2);
    }
    // The stored number for a typed text; NaN when it says nothing.
    function readTyped(s, control, text) {
        if (isTime(control)) { const frames = Time().parseTime(text, s.project); return frames == null ? NaN : frames; }
        const spec = specOf(s, control), number = parseNumber(text, P.uiLocale ? P.uiLocale() : 'en', spec.max * scaleOf(control));
        if (inFrames(control)) { const frames = Time().parseTime(text, s.project); return frames != null ? clamp(frames, spec.min, spec.max) : NaN; }
        return Number.isFinite(number) ? clamp(number / scaleOf(control), spec.min, spec.max) : NaN;
    }
    // Finds a control again after its row was rebuilt.
    function selectorOf(control) {
        const attrs = Array.from(control.attributes).filter(attr => attr.name.startsWith('data-') && !/^data-(default|scale|tip|keys)$/.test(attr.name)).map(attr => `[${attr.name}="${CSS.escape(attr.value)}"]`).join('');
        const entry = control.closest('[data-fx-entry]');
        return attrs ? (entry ? `[data-fx-entry="${CSS.escape(entry.dataset.fxEntry)}"] ` : '') + 'input' + attrs : '';
    }

    function find(host, selector) { return selector ? host.querySelector(selector) : null; }

    /* ---- drawing */
    function fill(input) {
        const min = Number(input.min || 0), max = Number(input.max === '' ? 100 : input.max), amount = AMOUNTS.includes(input.dataset.field || input.dataset.textStyle) || input.dataset.fill === 'amount';
        const [a, b] = stretch(Number(input.value), min, max, defaultOf(input), amount);
        // The middle of the 8 px knob runs from 4 px to 4 px before the end.
        const inset = p => `calc(${p.toFixed(2)}% + ${(4 - p * 0.08).toFixed(2)}px)`;
        input.style.setProperty('--a', a === 0 ? '0%' : inset(a));
        input.style.setProperty('--b', inset(b));
    }
    // "50 %" keeps its text; the unit gets its own element, so that it can stay quiet.
    function dress(output) {
        const text = output.textContent, hit = /^([+\-−]?\d[\d.,\s'’]*?)(\s*[^\d\s.,][^\d]*)$/.exec(text);
        if (!hit || output.lastElementChild && output.lastElementChild.tagName === 'SMALL' && output.lastElementChild.textContent === hit[2]) return;
        output.replaceChildren(hit[1], Object.assign(document.createElement('small'), { textContent: hit[2] }));
    }
    function refresh(s, control) {
        const value = valueOf(control), number = readControl(s, control), def = defaultOf(control);
        if (isRange(control)) fill(control);
        if (!value) return;
        value.classList.toggle('is-set', !Number.isFinite(def) || Math.abs(number - def) > 1e-6);
        if (value === control) return;
        dress(value);
        const spec = specOf(s, control), scale = inFrames(control) ? 1 / (P.rateOf && s.project ? P.rateOf(s) : 30) : scaleOf(control), shown = n => String(Math.round(n * scale * 1e4) / 1e4);
        value.setAttribute('aria-valuenow', shown(number));
        value.setAttribute('aria-valuemin', shown(spec.min));
        value.setAttribute('aria-valuemax', shown(spec.max));
        value.setAttribute('aria-valuetext', value.textContent);
        if (control.disabled) value.setAttribute('aria-disabled', 'true'); else value.removeAttribute('aria-disabled');
        value.tabIndex = control.disabled ? -1 : 0;
        if (control.title) value.title = control.title; else value.removeAttribute('title');
    }
    // The diamonds of one row: an empty one starts the animation; an animated value shows a mark with a core, or a solid one
    // on a keyframe.
    function dressKeys(tools) {
        const watch = tools.querySelector('[data-kf-action="stopwatch"]'), key = tools.querySelector('[data-kf-action="key"]'), draw = window.VideoStudioIcons && window.VideoStudioIcons.diamond;
        if (!watch || !key) return;
        tools.classList.toggle('is-animated', watch.getAttribute('aria-pressed') === 'true');
        if (!draw) return;
        const put = (button, state) => { if (button.dataset.kfMark === state && button.querySelector('.vs-kf-mark')) return; button.dataset.kfMark = state; button.innerHTML = draw(state, 14); };
        put(watch, 'none');
        put(key, key.getAttribute('aria-pressed') === 'true' ? 'key' : 'animated');
    }
    // The code of a colour beside its swatch. The name of the field stays the first text of the label.
    function code(input) { const text = input.nextElementSibling; if (text && text.classList.contains('vs-hex') && text.textContent !== input.value) text.textContent = input.value; }
    function observerOf(s, st) {
        if (st.observer || !window.MutationObserver) return st.observer;
        // The app writes values and keyframe states while the playhead moves; the look follows them here.
        st.observer = new MutationObserver(records => {
            const seen = new Set();
            records.forEach(record => {
                const el = record.target, tools = el.closest('.vs-kf-tools');
                if (tools) { if (!seen.has(tools)) { seen.add(tools); dressKeys(tools); } return; }
                const control = controlOf(el);
                if (control && !seen.has(control)) { seen.add(control); refresh(s, control); }
            });
        });
        if (s.abort) s.abort.signal.addEventListener('abort', () => st.observer.disconnect(), { once: true });
        return st.observer;
    }
    function arm(s, host) {
        if (!host) return;
        const st = stateOf(s), observer = observerOf(s, st);
        host.querySelectorAll(RANGE).forEach(range => {
            const output = valueOf(range);
            if (output && !output.classList.contains('vs-value')) {
                output.classList.add('vs-value');
                output.setAttribute('role', 'spinbutton');
                output.setAttribute('aria-label', nameOf(range));
                output.setAttribute('aria-live', 'off');
                if (observer) { observer.observe(output, { childList: true }); observer.observe(range, { attributes: true, attributeFilter: ['disabled', 'title'] }); }
            }
            refresh(s, range);
        });
        host.querySelectorAll(FIELD).forEach(input => {
            if (input.classList.contains('vs-value-input')) return;
            input.classList.add('vs-value');
            input.autocomplete = 'off';
            refresh(s, input);
        });
        host.querySelectorAll(COLOUR).forEach(input => {
            if (!input.nextElementSibling) input.after(Object.assign(document.createElement('span'), { className: 'vs-hex' }));
            code(input);
        });
        host.querySelectorAll('.vs-kf-tools').forEach(tools => {
            if (observer) tools.querySelectorAll('[data-kf-action="stopwatch"],[data-kf-action="key"]').forEach(button => observer.observe(button, { attributes: true, attributeFilter: ['aria-pressed'] }));
            dressKeys(tools);
        });
        settle(s, st);
    }

    /* ---- sections */
    // Without v.folds (Node checks, a first render) every section is open.
    function section(v, spec, body) {
        const id = v.esc(spec.id), folds = v.folds, open = !folds ? true : spec.id in folds ? !!folds[spec.id] : !spec.closed;
        const name = v.esc(spec.title), reset = v.esc(v.tr('sectionReset', 'Reset {{name}}').split('{{name}}').join(spec.title));
        const lead = v.icon('chevronRight', 16) + (spec.icon ? v.icon(spec.icon, 16) : '');
        return `<section class="vs-insp-section${spec.cls ? ' ' + spec.cls : ''}" data-sec="${id}"${spec.itab ? ` data-itab="${v.esc(spec.itab)}"` : ''}${spec.attrs ? ' ' + spec.attrs : ''}>`
            + `<h3><button type="button" class="vs-section-toggle" data-fold="${id}" aria-expanded="${open}">${lead}<span>${name}</span></button>${spec.note || ''}`
            + `${spec.reset ? `<button type="button" class="vs-icon-button vs-section-reset" data-reset="${id}" aria-label="${reset}" title="${reset}">${v.icon('reset', 16)}</button>` : ''}</h3>`
            + `<div class="vs-section-body"${open ? '' : ' hidden'}>${body}</div></section>`;
    }
    // Folding only changes what this viewer sees: no render, no undo step.
    function fold(s, button) {
        const open = button.getAttribute('aria-expanded') !== 'true', body = button.closest('section,.vs-insp-section').querySelector('.vs-section-body');
        button.setAttribute('aria-expanded', String(open));
        if (body) body.hidden = !open;
        const view = s.view || (s.view = {});
        (view.folds || (view.folds = {}))[button.dataset.fold] = open;
        if (P.saveView) P.saveView(s);
    }

    /* ---- edits */
    const send = (control, type) => control.dispatchEvent(new Event(type, { bubbles: true }));
    // The live edit of a box, crop or mask field: a function for P.gesture().live, or null when the field is edited on release.
    function liveEdit(s, control) {
        const found = s.project && s.selectedClipId ? T().clipFor(s.project, s.selectedClipId) : null, data = control.dataset;
        if (!found || !P.gesture || !KE()) return null;
        const id = found.clip.id, frame = s.frame;
        if (BOX.includes(data.field)) {
            const at = Fx().clipState(found.clip, frame, s.project), from = { x: at.x, y: at.y, width: at.width, height: at.height }, touched = new Set([data.field]);
            return value => project => {
                const next = window.VideoStudioInspector.clampBox(Object.assign({}, from, { [data.field]: value / 100 })), values = {};
                BOX.forEach(name => { if (Math.abs(next[name] - from[name]) > 1e-6) touched.add(name); if (touched.has(name)) values[name] = next[name]; });
                return KE().setValues(project, id, values, frame);
            };
        }
        if (data.crop) return value => project => KE().setCrop(project, id, { [data.crop]: clamp(value / 100, 0, 0.95) }, frame);
        const field = data.maskField && window.VideoStudioInspector.MASK_FIELDS.find(item => item[0] === data.maskField);
        return field ? value => project => KE().setMask(project, id, { [field[0]]: clamp(value, field[2], field[3]) / field[4] }, frame) : null;
    }
    // One change of a value from its first step to its end: exactly one undo step.
    function session(s, control) {
        const value = valueOf(control), start = control.value, live = isRange(control) || control.dataset.textStyle != null, edit = live ? null : liveEdit(s, control);
        let gesture = null, touched = false;
        // An unrelated render of the inspector leaves the row alone while the focused element carries _vsBefore.
        if (value) value._vsBefore = value._vsBefore || true;
        const free = () => { if (value && value._vsBefore === true) delete value._vsBefore; };
        return {
            set(next) {
                const before = control.value;
                writeControl(s, control, next);
                if (control.value === before) return;
                touched = true;
                if (live) send(control, 'input');
                else if (edit) { gesture = gesture || P.gesture(s); gesture.live(edit(Number(control.value))); }
                refresh(s, control);
            },
            commit() {
                free();
                if (gesture) gesture.commit();
                else if (touched && (live || control.value !== start)) send(control, 'change');
            },
            cancel() {
                free();
                if (gesture) { control.value = start; gesture.cancel(); return; }
                if (!touched) return;
                control.value = start;
                if (live) { send(control, 'input'); send(control, 'change'); }
                refresh(s, control);
            }
        };
    }
    // After an edit the row may be new: the value gets the focus back, or opens for typing (Tab).
    function want(s, host, selector, type) {
        const st = stateOf(s);
        st.want = selector ? { host, selector, type: !!type, until: Date.now() + 400 } : null;
        settle(s, st);
    }
    function settle(s, st) {
        const goal = st.want;
        if (!goal || st.edit) return;
        const active = document.activeElement, lost = !active || active === document.body || active === s.app || !active.isConnected || goal.host.contains(active);
        if (Date.now() > goal.until || !lost) { st.want = null; return; }
        const control = find(goal.host, goal.selector), value = valueOf(control);
        if (!value || !value.classList.contains('vs-value') || control.disabled) return;
        if (goal.type) { st.want = null; type(s, goal.host, value); return; }
        if (active !== value) value.focus({ preventScroll: true });
    }
    // An edit that is over in one moment: a typed number, a reset.
    function apply(s, host, control, number, focus) {
        const run = session(s, control), selector = selectorOf(control);
        run.set(number);
        run.commit();
        if (focus !== false) want(s, host, selector);
    }
    function reset(s, host, value) {
        const control = controlOf(value), def = control ? defaultOf(control) : NaN;
        if (!usable(s, control) || !Number.isFinite(def) || Math.abs(readControl(s, control) - def) < 1e-9) return false;
        apply(s, host, control, def);
        return true;
    }
    function usable(s, control) { return !!control && !control.disabled && !s.readonly; }

    /* ---- typing */
    function type(s, host, value, seed) {
        const st = stateOf(s), control = controlOf(value);
        clearTimeout(st.timer); st.timer = 0;
        if (st.edit) finish(s, true);
        if (!usable(s, control) || !value.isConnected) return;
        const input = document.createElement('input'), text = typedText(s, control);
        Object.assign(input, { type: 'text', inputMode: isTime(control) ? 'text' : 'decimal', className: 'vs-value-input', autocomplete: 'off', spellcheck: false, value: seed == null ? text : seed });
        input.setAttribute('aria-label', nameOf(control));
        input._vsBefore = true;
        st.edit = { host, value, control, input, text, presses: 0, clickAt: st.clickAt };
        value.classList.add('is-editing');
        value.after(input);
        if (P.tips) P.tips.hide(s);
        input.focus({ preventScroll: true });
        if (seed == null) input.select(); else input.setSelectionRange(seed.length, seed.length);
        ['input', 'change'].forEach(name => input.addEventListener(name, event => event.stopPropagation()));
        input.addEventListener('blur', () => { if (st.edit && st.edit.input === input && document.hasFocus()) finish(s, true, true); });
    }
    // keep: take the number. blurred: the focus is already somewhere else and stays there.
    function finish(s, keep, blurred) {
        const st = stateOf(s), edit = st.edit;
        if (!edit) return;
        st.edit = null;
        const { host, control, value, input } = edit, text = input.value.trim(), selector = selectorOf(control);
        const inside = document.activeElement === input;
        value.classList.remove('is-editing');
        input.remove();
        const number = keep && text !== edit.text && text !== '' ? readTyped(s, control, text) : null;
        if (number !== null && Number.isFinite(number)) apply(s, host, control, number, !blurred);
        else if (number !== null && isTime(control)) { control.value = text; send(control, 'change'); if (!blurred) want(s, host, selector); } // the app explains the format
        else if (!blurred || inside) { if (value.isConnected) value.focus({ preventScroll: true }); else want(s, host, selector); }
    }
    // Tab takes the number and opens the next value of the panel.
    function next(s, back) {
        const st = stateOf(s), edit = st.edit, list = Array.from(edit.host.querySelectorAll('.vs-value')).filter(el => el === edit.value || el.getClientRects().length && !controlOf(el).disabled);
        const target = list[list.indexOf(edit.value) + (back ? -1 : 1)], host = edit.host, selector = target ? selectorOf(controlOf(target)) : '';
        finish(s, true);
        if (!target) return false;
        if (target.isConnected && !selector) type(s, host, target); else want(s, host, selector, true);
        return true;
    }

    /* ---- pointer */
    function press(s, host, event) {
        const st = stateOf(s);
        if (st.edit && event.target === st.edit.input) { st.edit.presses++; return; }
        let value = event.target.closest ? event.target.closest('.vs-value') : null, fresh = false;
        if (st.edit) {
            const selector = value ? selectorOf(controlOf(value)) : '';
            if (value) event.preventDefault();
            else return; // the blur takes the number
            finish(s, true);
            st.want = null; // the focus goes to the value that was pressed
            if (!value.isConnected) {
                value = selector ? valueOf(find(host, selector)) : null;
                if (value && !value.classList.contains('vs-value')) arm(s, host);
                fresh = !!value;
            }
        }
        st.moved = st.tapped = false;
        if (!value || event.button !== 0 || !event.isPrimary) return;
        const control = controlOf(value);
        if (!control) return;
        event.preventDefault();
        if (!usable(s, control)) { if (s.readonly && P.refuse) P.refuse(s); return; }
        st.second = !!st.timer;
        clearTimeout(st.timer); st.timer = 0;
        value.focus({ preventScroll: true });
        const abort = new AbortController(), signal = abort.signal, spec = specOf(s, control), first = readControl(s, control);
        const start = Number.isFinite(first) ? clamp(first, spec.min, spec.max) : Number.isFinite(defaultOf(control)) ? defaultOf(control) : Math.max(0, spec.min);
        let last = event.clientX, moved = 0, run = null;
        const end = keep => {
            if (st.drag !== drag) return;
            st.drag = null;
            abort.abort();
            s.app.classList.remove('is-scrubbing');
            value.classList.remove('is-dragging');
            if (!run) return;
            const selector = selectorOf(control);
            if (keep) run.commit(); else run.cancel();
            want(s, host, selector);
        };
        const drag = st.drag = { cancel: () => end(false) };
        try { value.setPointerCapture(event.pointerId); } catch (_) { /* a synthetic pointer */ }
        value.addEventListener('pointermove', move => {
            if (!run) {
                if (Math.abs(move.clientX - event.clientX) < SLOP) return;
                run = session(s, control);
                st.moved = true;
                value.classList.add('is-dragging');
                s.app.classList.add('is-scrubbing');
                if (P.tips) P.tips.hide(s);
            }
            moved = travel(moved, move.clientX - last, start, spec, move);
            last = move.clientX;
            run.set(snap(start + moved, spec));
        }, { signal });
        value.addEventListener('pointerup', up => {
            const still = !run;
            end(true);
            // The render between press and release took the pressed element away: the browser sends no click for the new one.
            if (still && fresh) { tap(s, host, value, up); st.tapped = true; }
        }, { signal });
        value.addEventListener('pointercancel', () => end(false), { signal });
        value.addEventListener('lostpointercapture', () => end(true), { signal });
    }
    function click(s, host, event) {
        const st = stateOf(s), foldButton = event.target.closest('[data-fold]');
        if (foldButton && host.contains(foldButton)) { fold(s, foldButton); return; }
        const key = event.target.closest('.vs-kf-tools [data-kf-action]');
        if (key) { followKey(s, host, key); return; }
        const value = event.target.closest('.vs-value');
        if (!value) return;
        event.preventDefault(); // the label around the value would hand the click to its slider
        if (!st.moved && !st.tapped) tap(s, host, value, event);
    }
    // A press without a drag: opens the value for typing, or resets it when it is the second one.
    function tap(s, host, value, event) {
        const st = stateOf(s);
        if (!usable(s, controlOf(value))) return;
        if (st.second) { st.second = false; reset(s, host, value); return; }
        st.clickAt = performance.now();
        const selector = selectorOf(controlOf(value)), open = () => { st.timer = 0; const now = value.isConnected ? value : selector && valueOf(find(host, selector)); if (now) type(s, host, now); };
        if (event.pointerType === 'touch') open(); else st.timer = setTimeout(open, TYPE_DELAY);
    }
    // A double-click whose first click already opened the field still resets, unless the field was used in between.
    function doubleClick(s, host, event) {
        const edit = stateOf(s).edit;
        if (!edit || event.target !== edit.input || edit.presses !== 1 || performance.now() - edit.clickAt > DOUBLE) return;
        const value = edit.value;
        finish(s, false);
        reset(s, host, value);
    }
    // The button that was pressed may be hidden or grey after the edit (the empty diamond becomes three buttons, there is no
    // further keyframe): the focus moves to the mark of the same row.
    function followKey(s, host, button) {
        const path = button.dataset.kfPath, action = button.dataset.kfAction;
        setTimeout(() => {
            const active = document.activeElement;
            if (s.disposed || active && active !== document.body && active !== s.app && active.getClientRects().length && !active.disabled) return;
            const own = name => host.querySelector(`[data-kf-path="${CSS.escape(path)}"][data-kf-action="${name}"]`);
            const next = [action, 'key', 'stopwatch'].map(own).find(el => el && !el.disabled && el.getClientRects().length);
            if (next) next.focus({ preventScroll: true });
        }, 0);
    }

    /* ---- keys */
    const ARROWS = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 };
    // A held arrow key is one undo step: the edit ends when the key comes up or the focus leaves.
    function nudge(s, host, value, steps) {
        const st = stateOf(s), control = controlOf(value), spec = specOf(s, control);
        if (st.hold && st.hold.value !== value) release(s);
        if (!st.hold) st.hold = { host, value, control, run: session(s, control) };
        const at = readControl(s, control);
        st.hold.run.set(snap((Number.isFinite(at) ? at : Math.max(0, spec.min)) + steps * spec.step, spec));
    }
    function release(s, focus) {
        const st = stateOf(s), hold = st.hold;
        if (!hold) return;
        st.hold = null;
        const selector = selectorOf(hold.control);
        hold.run.commit();
        if (focus) want(s, hold.host, selector);
    }
    // Runs before the shortcuts of the editor, so that Delete resets a value and never removes the clip.
    function onKey(s, event) {
        const target = event.target, st = stateOf(s), key = event.key;
        if (!target || !target.closest || event.isComposing) return false;
        const done = () => { event.preventDefault(); event.stopPropagation(); return true; };
        if (st.drag && key === 'Escape') { st.drag.cancel(); return done(); }
        if (st.edit && target === st.edit.input) {
            if (key === 'Enter') { finish(s, true); return done(); }
            if (key === 'Escape') { finish(s, false); return done(); }
            if (key === 'Tab') { if (next(s, event.shiftKey)) return done(); return false; }
            if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 's') finish(s, true);
            return false;
        }
        const value = target.closest('.vs-value'), host = value && st.hosts && st.hosts.find(item => item.contains(value));
        if (!host || event.ctrlKey || event.metaKey || event.altKey) return false;
        const control = controlOf(value), free = usable(s, control), field = value === control;
        if (ARROWS[key]) { if (free) nudge(s, host, value, ARROWS[key] * (event.shiftKey ? BIG : 1)); else if (s.readonly && P.refuse) P.refuse(s); return done(); }
        if (key === 'Delete' || key === 'Backspace') { if (free) reset(s, host, value); else if (s.readonly && P.refuse) P.refuse(s); return done(); }
        if (key === 'Enter') { if (free) type(s, host, value); return done(); }
        if (/^\d$/.test(key) || (key === '-' && specOf(s, control).min < 0)) { if (free) type(s, host, value, key); return done(); }
        if (field && key === ' ' && P.togglePlay && s.preview) { P.togglePlay(s); return done(); }
        // A letter would land in the field without its typing state.
        if (field && key.length === 1) return done();
        return false;
    }
    (P.onKeyFirst = P.onKeyFirst || []).push(onKey);

    /* ---- the menu of a row */
    function rowOf(target) { const row = target.closest(ROW) || target.closest(LONE); return row && row.querySelector('.vs-value') ? row : null; }
    // Keyframes of the row's values at the playhead, for the easing list.
    function keysHere(s, path) {
        const found = s.project && T().clipFor(s.project, s.selectedClipId);
        if (!found || !path || !KE() || !KE().keysOf || !Fx().timelineAt) return [];
        return path.split(' ').flatMap(item => (KE().keysOf(found.clip, item) || []).filter(entry => Math.round(Fx().timelineAt(found.clip, entry.f)) === s.frame).map(entry => ({ path: item, f: entry.f, e: entry.e })));
    }
    function openRowMenu(s, host, row, x, y, anchored) {
        const value = row.querySelector('.vs-value'), control = controlOf(value), selector = selectorOf(control), free = usable(s, control), def = defaultOf(control);
        const button = action => row.querySelector(`.vs-kf-tools [data-kf-action="${action}"]`), press = action => { const el = find(host, selector) && rowOf(find(host, selector)); const now = el && el.querySelector(`.vs-kf-tools [data-kf-action="${action}"]`); if (now) now.click(); };
        const names = keys => (P.tips ? P.tips.keyNames(s, keys).join(' ') : keys), why = s.readonly ? tr(s, 'readonly', 'Read-only mode prevents editing.') : control.title;
        const current = () => valueOf(find(host, selector)) || value;
        const items = [
            { title: nameOf(control) },
            { label: tr(s, 'valueType', 'Enter a value'), icon: 'edit', shortcut: names('Enter'), disabled: !free, reason: why, run: () => type(s, host, current()) },
            { label: tr(s, 'valueReset', 'Reset'), icon: 'reset', shortcut: tr(s, 'valueResetKey', 'Double-click'), disabled: !free || !Number.isFinite(def) || Math.abs(readControl(s, control) - def) < 1e-9, reason: free ? tr(s, 'valueIsDefault', 'This is the default already') : why, run: () => reset(s, host, current()) }
        ];
        if (button('key')) {
            const watch = button('stopwatch'), key = button('key'), animated = watch.getAttribute('aria-pressed') === 'true', on = animated && key.getAttribute('aria-pressed') === 'true';
            const outside = row.querySelector('.vs-kf-tools').title || watch.title && watch.disabled && tr(s, 'keyframeOutside', 'Move the playhead into the clip to set keyframes.') || '';
            const step = (action, label, fallback, keys, none) => ({ label: tr(s, label, fallback), icon: action === 'prev' ? 'chevronLeft' : 'chevronRight', shortcut: names(keys), disabled: !animated || button(action).disabled, reason: none, run: () => press(action) });
            const none = animated ? tr(s, 'keyframeNoMore', 'No further keyframe') : tr(s, 'keyframeNotAnimated', 'This value is not animated');
            items.push({ separator: true },
                { label: on ? tr(s, 'keyframeRemoveHere', 'Remove keyframe') : tr(s, 'keyframeSetHere', 'Set keyframe at the playhead'), icon: on ? 'diamondFilled' : 'diamond', disabled: (animated ? key : watch).disabled, reason: s.readonly ? why : outside, run: () => press(animated ? 'key' : 'stopwatch') },
                step('prev', 'keyframePrevShort', 'Previous keyframe', 'Alt ↑', none), step('next', 'keyframeNextShort', 'Next keyframe', 'Alt ↓', none));
            const here = on && free ? keysHere(s, key.dataset.kfPath) : [];
            if (here.length) items.push({ separator: true }, { title: tr(s, 'keyframeEasingFrom', 'Curve from this keyframe on') }, ...Fx().EASINGS.map(easing => ({
                label: tr(s, 'easing_' + easing, easing), radio: true, checked: here.every(entry => entry.e === easing),
                run: () => { P.applyEdit(s, 'keyframe easing', project => KE().setEasing(project, s.selectedClipId, here.map(({ path, f }) => ({ path, f })), easing)); want(s, host, selector); }
            })));
            if (animated) items.push({ separator: true }, { label: tr(s, 'keyframeStopKeep', 'End the animation, keep the value'), icon: 'power', disabled: watch.disabled, reason: s.readonly ? why : outside, run: () => press('stopwatch') });
        }
        const rect = value.getBoundingClientRect();
        return P.openMenu(s, anchored ? rect.left : x, anchored ? rect.bottom + 4 : y, items, nameOf(control), current);
    }

    /* ---- once per host */
    function wire(s, host) {
        const st = stateOf(s), signal = s.abort && s.abort.signal;
        if (!host || (st.hosts || (st.hosts = [])).includes(host)) return;
        st.hosts.push(host);
        host.addEventListener('pointerdown', event => press(s, host, event), { signal });
        host.addEventListener('click', event => click(s, host, event), { signal });
        host.addEventListener('dblclick', event => doubleClick(s, host, event), { signal });
        host.addEventListener('input', event => { if (event.target.matches && event.target.matches(RANGE)) fill(event.target); else if (event.target.matches && event.target.matches(COLOUR)) code(event.target); }, { signal });
        host.addEventListener('change', event => { if (event.target.matches && event.target.matches(`${RANGE},${FIELD}`) && event.target.isConnected) refresh(s, event.target); }, { signal });
        host.addEventListener('contextmenu', event => {
            const row = st.edit && event.target === st.edit.input || !event.target.closest ? null : rowOf(event.target);
            if (!row || !host.contains(row)) return;
            event.preventDefault();
            event.stopPropagation();
            clearTimeout(st.timer); st.timer = 0;
            openRowMenu(s, host, row, event.clientX, event.clientY, event.button !== 2);
        }, { signal });
        host.addEventListener('keyup', event => { if (ARROWS[event.key]) release(s, true); }, { signal });
        host.addEventListener('focusout', event => {
            if (st.hold && st.hold.value === event.target) release(s);
            // A turning wheel would step a focused number; it scrolls the panel instead.
            if (event.target._vsWheel) { event.target.removeEventListener('wheel', event.target._vsWheel); delete event.target._vsWheel; }
        }, { signal });
        host.addEventListener('focusin', event => {
            const input = event.target;
            if (!input.matches('input[type="number"].vs-value') || input._vsWheel) return;
            input._vsWheel = wheel => {
                wheel.preventDefault();
                let box = host;
                while (box && box !== s.app && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
                if (box) box.scrollTop += wheel.deltaMode === 1 ? wheel.deltaY * 32 : wheel.deltaY;
            };
            input.addEventListener('wheel', input._vsWheel, { passive: false });
        }, { signal });
    }
    // True while a value is typed, dragged or stepped: a render of its row waits until this is over.
    function busy(s) { const st = states.get(s); return !!st && !!(st.edit || st.drag || st.hold); }

    P.rows = { section, arm, wire, fill, busy, openRowMenu, snap, travel, parseNumber, formatNumber, stretch };
})();
