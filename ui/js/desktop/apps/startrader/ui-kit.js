/* StarTrader ui-kit: the el helper and the widget set (buttons, panels, tabs, steppers, lists, modals, toasts, tooltips). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const kit = ST.kit = ST.kit || {};

    const SHARED_CLASSES = [
        'stt-app', 'stt-screen', 'stt-overlay',
        'stt-panel', 'stt-panel__head', 'stt-panel__title', 'stt-panel__body', 'stt-panel--cream', 'stt-panel--amber', 'stt-stripe-top',
        'stt-btn', 'stt-btn--primary', 'stt-btn--secondary', 'stt-btn--ghost', 'stt-btn--danger', 'stt-btn--sm', 'stt-btn--lg', 'stt-icon-btn',
        'stt-card', 'stt-card__media', 'stt-card__title', 'stt-card__meta', 'stt-card__body', 'stt-card__foot',
        'stt-tabs', 'stt-tab', 'stt-seg', 'stt-stepper', 'stt-slider', 'stt-toggle', 'stt-select', 'stt-bar', 'stt-bar__fill',
        'stt-badge', 'stt-list', 'stt-grid', 'stt-modal', 'stt-modal__box', 'stt-toast', 'stt-tooltip', 'stt-hotkey',
        'stt-cr', 'stt-num', 'stt-h1', 'stt-h2', 'stt-label', 'stt-kv', 'stt-bubble', 'stt-trend', 'stt-backdrop', 'stt-backdrop__img',
        'stt-scroll', 'stt-empty', 'stt-sep', 'stt-stripe', 'stt-checker', 'stt-icon', 'stt-emblem',
        'stt-is-selected', 'stt-is-disabled', 'stt-is-hidden', 'stt-is-open',
        'stt-reduced', 'stt-grain', 'stt-w-narrow', 'stt-w-compact', 'stt-h-short'
    ];

    const doc = function () { return root.document; };

    // ---- el -------------------------------------------------------------------------------------------------------

    function classString(c) {
        if (Array.isArray(c)) return c.map(classString).filter(Boolean).join(' ');
        return typeof c === 'string' ? c : '';
    }

    // Functions a style value may use; url( and every other opening parenthesis is refused, and so is a backslash.
    const STYLE_FUNCTIONS = /^(?:rgba?|hsla?|calc|var|min|max|clamp|translate(?:[XYZ]|3d)?|rotate[XYZ]?|scale[XYZ]?|(?:linear|radial|conic)-gradient)$/;

    function safeStyleValue(s) {
        if (s.indexOf('\x5c') !== -1) return false;
        const re = /([A-Za-z0-9_-]*)\(/g;
        let m;
        while ((m = re.exec(s)) !== null) {
            if (m[1] !== '' && !STYLE_FUNCTIONS.test(m[1].toLowerCase())) return false;
        }
        return true;
    }

    // camelCase keys become kebab-case; custom properties and kebab-case keys stay as they are.
    function styleName(name) {
        if (name.indexOf('-') !== -1 || !/[A-Z]/.test(name)) return name;
        return name.replace(/[A-Z]/g, function (c) { return '-' + c.toLowerCase(); });
    }

    function applyProps(node, props) {
        const signal = props.signal || undefined;
        const cls = classString(props.className);
        if (cls) node.setAttribute('class', cls);
        if (props.text !== undefined && props.text !== null) node.textContent = String(props.text);
        if (props.attrs) {
            Object.keys(props.attrs).forEach(function (name) {
                const v = props.attrs[name];
                if (name === 'style' || name === 'class' || /^on/i.test(name)) return;
                if (v === false || v === null || v === undefined) return;
                node.setAttribute(name, v === true ? '' : String(v));
            });
        }
        if (props.data) {
            Object.keys(props.data).forEach(function (name) {
                const v = props.data[name];
                if (v !== null && v !== undefined) node.dataset[name] = String(v);
            });
        }
        if (props.style) {
            Object.keys(props.style).forEach(function (name) {
                const v = props.style[name];
                if (v === null || v === undefined) return;
                const s = String(v);
                if (!safeStyleValue(s)) {
                    if (root.console) root.console.warn('[StarTrader] el(' + node.localName + '): style value for ' + name + ' rejected');
                    return;
                }
                node.style.setProperty(styleName(name), s);
            });
        }
        if (props.on) {
            Object.keys(props.on).forEach(function (name) {
                const fn = props.on[name];
                if (typeof fn !== 'function') return;
                if (signal) {
                    if (!signal.aborted) node.addEventListener(name, fn, { signal: signal });
                } else node.addEventListener(name, fn);
            });
        }
    }

    function isNode(v) {
        const N = root.Node;
        if (typeof N === 'function') return v instanceof N;
        return !!v && typeof v === 'object' && typeof v.nodeType === 'number';
    }

    // A canvas element with the pixels of an OffscreenCanvas or an ImageBitmap (null when it cannot be copied).
    function canvasFrom(src) {
        try {
            const w = src.width | 0;
            const h = src.height | 0;
            if (w <= 0 || h <= 0) return null;
            const c = doc().createElement('canvas');
            c.width = w;
            c.height = h;
            const g = c.getContext('2d');
            if (!g) return null;
            g.drawImage(src, 0, 0);
            return c;
        } catch (e) {
            return null;
        }
    }

    function pixelSource(v) {
        if (!v || typeof v !== 'object') return false;
        if (typeof root.OffscreenCanvas === 'function' && v instanceof root.OffscreenCanvas) return true;
        return typeof root.ImageBitmap === 'function' && v instanceof root.ImageBitmap;
    }

    function appendChildren(node, children) {
        if (children === null || children === undefined || children === false || children === true) return;
        if (Array.isArray(children)) {
            for (let i = 0; i < children.length; i++) appendChildren(node, children[i]);
            return;
        }
        if (typeof children === 'string' || typeof children === 'number') {
            node.appendChild(doc().createTextNode(String(children)));
            return;
        }
        let child = children;
        if (!isNode(child) && pixelSource(child)) child = canvasFrom(child);
        if (child && isNode(child)) {
            try {
                node.appendChild(child);
            } catch (e) {
                if (root.console) root.console.warn('[StarTrader] el(' + node.localName + '): child could not be added');
            }
            return;
        }
        if (child !== null && root.console) root.console.warn('[StarTrader] el(' + node.localName + '): child skipped, not a node');
    }

    function el(tag, props, children) {
        const node = doc().createElement(tag);
        if (props) applyProps(node, props);
        appendChildren(node, children);
        if (props && typeof props.ref === 'function') props.ref(node);
        return node;
    }

    // ---- create ---------------------------------------------------------------------------------------------------

    function create(opts) {
        const o = opts || {};
        const signal = o.signal || null;
        const layers = o.layers || {};
        const t = o.t || function (k) { return k; };
        const text = o.text || function (r) { return typeof r === 'string' ? t(r) : ''; };
        const fill = o.fill || function (k) { return t(k); };
        const fmt = o.fmt || (kit.format ? kit.format.create(o.locale || 'en', fill) : {});
        const reduced = typeof o.reduced === 'function' ? o.reduced : function () { return false; };
        const timers = new Set();
        const kitObj = {};
        let uid = 0;
        kit.installGrain(layers.toast);

        function kel(tag, props, children) {
            if (signal && !(props && props.signal)) {
                const p = Object.assign({}, props || {});
                p.signal = signal;
                return el(tag, p, children);
            }
            return el(tag, props, children);
        }

        function later(fn, ms) {
            const id = root.setTimeout(function () { timers.delete(id); fn(); }, ms);
            timers.add(id);
            return id;
        }
        function cancel(id) { if (id != null) { root.clearTimeout(id); timers.delete(id); } }
        function onAbort(fn) {
            if (!signal) return;
            if (signal.aborted) fn(); else signal.addEventListener('abort', fn, { once: true });
        }
        function play(name) {
            if (o.sfx && typeof o.sfx.play === 'function') { try { o.sfx.play(name); } catch (e) { /* sound is optional */ } }
        }
        function labelOf(p) {
            if (p.label !== undefined && p.label !== null) return String(p.label);
            return p.labelKey ? t(p.labelKey) : '';
        }
        function uidOf(prefix) { uid += 1; return 'stt-' + prefix + '-' + uid; }
        function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

        function icon(spec, px) {
            const s = spec || {};
            const span = kel('span', { className: 'stt-icon stt-icon--glyph', text: s.glyph || '◆', attrs: { 'aria-hidden': 'true' } });
            if (px) span.style.setProperty('font-size', Math.round(px) + 'px');
            return span;
        }
        kitObj.icon = icon;
        function iconNode(spec, px) { return kitObj.icon(spec, px); }

        // ---- buttons ----------------------------------------------------------------------------------------------

        function hotkey(label) { return kel('kbd', { className: 'stt-hotkey', text: label }); }

        function creditsEl(n) { return kel('span', { className: 'stt-cr', text: fmt.credits(n) }); }

        function button(p) {
            const kind = p.kind || 'secondary';
            const size = p.size || 'md';
            const kids = [];
            if (p.icon) kids.push(iconNode(p.icon, size === 'lg' ? 24 : (size === 'sm' ? 16 : 20)));
            kids.push(kel('span', { className: 'stt-btn__label', text: labelOf(p) }));
            if (p.hotkey) kids.push(hotkey(p.hotkey));
            const b = kel('button', {
                className: ['stt-btn', 'stt-btn--' + kind, 'stt-btn--' + size],
                attrs: { type: 'button', disabled: !!p.disabled, 'aria-disabled': p.disabled ? 'true' : null,
                    title: p.title ? text(p.title) : null },
                on: {
                    click: function (ev) {
                        if (b.disabled) return;
                        if (!p.silent) play('click');
                        if (typeof p.onClick === 'function') p.onClick(ev);
                    }
                }
            }, kids);
            return b;
        }

        function iconButton(p) {
            if (!p || !p.labelKey) throw new TypeError('kit.iconButton needs a labelKey');
            const size = p.size || 'md';
            const label = t(p.labelKey);
            const b = kel('button', {
                className: ['stt-icon-btn', 'stt-icon-btn--' + size],
                attrs: { type: 'button', 'aria-label': label, title: label, disabled: !!p.disabled,
                    'aria-disabled': p.disabled ? 'true' : null },
                on: {
                    click: function (ev) {
                        if (b.disabled) return;
                        play('click');
                        if (typeof p.onClick === 'function') p.onClick(ev);
                    }
                }
            }, iconNode(p.icon, size === 'sm' ? 16 : 20));
            return b;
        }

        // ---- panel, badge ------------------------------------------------------------------------------------------

        function panel(p) {
            const tone = p.tone || 'dark';
            const title = p.title !== undefined ? p.title : (p.titleKey ? t(p.titleKey) : '');
            const titleEl = kel('h2', { className: 'stt-panel__title', text: title });
            const head = kel('header', { className: 'stt-panel__head', attrs: { hidden: !title } }, titleEl);
            const body = kel('div', { className: 'stt-panel__body' }, p.children);
            const rootEl = kel('section', {
                className: ['stt-panel', 'stt-panel--' + tone, p.stripe !== false && 'stt-stripe-top', p.className]
            }, [head, body]);
            return {
                root: rootEl, head: head, body: body,
                setTitle: function (v) {
                    const s = text(v);
                    titleEl.textContent = s;
                    if (s) head.removeAttribute('hidden'); else head.setAttribute('hidden', '');
                }
            };
        }

        function badge(v, tone) {
            return kel('span', { className: 'stt-badge', data: { tone: tone || 'neutral' }, text: text(v) });
        }

        // ---- tabs --------------------------------------------------------------------------------------------------

        function tabs(p) {
            const items = (p.items || []).map(function (it) { return Object.assign({}, it); });
            let value = p.value;
            const btns = {};
            const badges = {};
            const list = kel('div', { className: 'stt-tabs', attrs: { role: 'tablist' } });

            function paint() {
                items.forEach(function (it) {
                    const b = btns[it.id];
                    const on = it.id === value;
                    b.setAttribute('aria-selected', on ? 'true' : 'false');
                    b.tabIndex = on ? 0 : -1;
                    b.classList.toggle('stt-is-selected', on);
                    b.classList.toggle('stt-is-disabled', !!it.disabled);
                    if (it.disabled) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
                    const bd = badges[it.id];
                    const has = it.badge !== null && it.badge !== undefined;
                    bd.hidden = !has;
                    bd.textContent = has ? String(it.badge) : '';
                });
                if (!items.some(function (it) { return it.id === value; }) && items.length) btns[items[0].id].tabIndex = 0;
            }
            function activate(id) {
                const it = items.find(function (x) { return x.id === id; });
                if (it && it.disabled && typeof p.onBlocked === 'function') {
                    p.onBlocked(id);
                    return;
                }
                if (!it || it.disabled || id === value) return;
                value = id;
                play('tab');
                paint();
                if (typeof p.onChange === 'function') p.onChange(id);
            }
            function move(from, delta) {
                if (!items.length) return;
                const i = items.findIndex(function (x) { return x.id === from; });
                const n = delta === 'home' ? 0 : (delta === 'end' ? items.length - 1 : (i + delta + items.length) % items.length);
                btns[items[n].id].focus();
            }
            items.forEach(function (it) {
                const kids = [kel('span', { className: 'stt-tab__label', text: t(it.labelKey) })];
                if (it.hotkey) kids.push(hotkey(it.hotkey));
                const bd = kel('span', { className: 'stt-tab__badge', attrs: { hidden: true } });
                badges[it.id] = bd;
                kids.push(bd);
                btns[it.id] = kel('button', {
                    className: 'stt-tab', attrs: { type: 'button', role: 'tab' }, data: { tab: it.id },
                    on: {
                        click: function () { activate(it.id); },
                        keydown: function (ev) {
                            const k = ev.key;
                            if (k === 'ArrowRight') { ev.preventDefault(); move(it.id, 1); }
                            else if (k === 'ArrowLeft') { ev.preventDefault(); move(it.id, -1); }
                            else if (k === 'Home') { ev.preventDefault(); move(it.id, 'home'); }
                            else if (k === 'End') { ev.preventDefault(); move(it.id, 'end'); }
                        }
                    }
                }, kids);
                list.appendChild(btns[it.id]);
            });
            paint();
            function entry(id) { return items.find(function (x) { return x.id === id; }); }
            return {
                root: list,
                set: function (id) { if (entry(id)) { value = id; paint(); } },
                get: function () { return value; },
                setBadge: function (id, n) { const it = entry(id); if (it) { it.badge = n; paint(); } },
                setDisabled: function (id, b) { const it = entry(id); if (it) { it.disabled = !!b; paint(); } }
            };
        }

        // ---- stepper, slider, toggle, select, segmented ------------------------------------------------------------

        function stepper(p) {
            let min = p.min !== undefined ? p.min : 0;
            let max = p.max !== undefined ? p.max : 999999;
            const step = p.step || 1;
            const big = p.bigStep || 10;
            let value = 0;
            let holdWait = null;
            let holdRun = null;
            const input = kel('input', {
                className: 'stt-stepper__input',
                attrs: { type: 'number', inputmode: 'numeric', 'aria-label': p.labelKey ? t(p.labelKey) : null }
            });
            function norm(v) {
                const n = Math.round(Number(v));
                return clamp(isFinite(n) ? n : value, min, Math.max(min, max));
            }
            function paint() {
                input.min = String(min);
                input.max = String(max);
                input.value = String(value);
                minus.disabled = value <= min;
                plus.disabled = value >= max;
            }
            function commit(v, notify) {
                const n = norm(v);
                const changed = n !== value;
                value = n;
                paint();
                if (changed && notify && typeof p.onChange === 'function') p.onChange(value);
            }
            function stop() { cancel(holdWait); holdWait = null; if (holdRun !== null) { root.clearInterval(holdRun); holdRun = null; } }
            function hold(dir, ev) {
                const amt = (ev && ev.shiftKey ? big : step) * dir;
                commit(value + amt, true);
                stop();
                holdWait = later(function () {
                    holdWait = null;
                    holdRun = root.setInterval(function () {
                        const before = value;
                        commit(value + amt, true);
                        if (value === before) stop();
                    }, 80);
                }, 400);
            }
            function mk(label, dir) {
                const b = kel('button', {
                    className: 'stt-stepper__btn', text: label, attrs: { type: 'button', tabindex: '-1', 'aria-hidden': 'true' },
                    on: {
                        pointerdown: function (ev) { if (ev.button === 0 || ev.button === undefined) hold(dir, ev); },
                        pointerup: stop, pointerleave: stop, pointercancel: stop, blur: stop,
                        click: function (ev) { if (ev.detail === 0) commit(value + (ev.shiftKey ? big : step) * dir, true); }
                    }
                });
                return b;
            }
            const minus = mk('−', -1);
            const plus = mk('+', 1);
            input.addEventListener('change', function () { commit(input.value, true); }, signal ? { signal: signal } : undefined);
            input.addEventListener('keydown', function (ev) {
                if (ev.key === 'Enter') { ev.preventDefault(); commit(input.value, true); }
                else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
                    ev.preventDefault();
                    commit(value + (ev.shiftKey ? big : step) * (ev.key === 'ArrowUp' ? 1 : -1), true);
                }
            }, signal ? { signal: signal } : undefined);
            onAbort(stop);
            value = norm(p.value !== undefined ? p.value : min);
            paint();
            const rootEl = kel('div', { className: 'stt-stepper' }, [minus, input, plus]);
            return {
                root: rootEl,
                get: function () { return value; },
                set: function (v) { value = norm(v); paint(); },
                setMax: function (m) { max = m; value = norm(value); paint(); },
                setMin: function (m) { min = m; value = norm(value); paint(); }
            };
        }

        function fieldLabel(p, forId) {
            return kel('label', { className: 'stt-field__label', text: labelOf(p), attrs: { for: forId || null } });
        }

        function slider(p) {
            const min = p.min !== undefined ? p.min : 0;
            const max = p.max !== undefined ? p.max : 1;
            const id = uidOf('slider');
            const fmtv = typeof p.format === 'function' ? p.format : function (v) { return fmt.pct(v); };
            const val = kel('output', { className: 'stt-slider__val stt-num', attrs: { for: id } });
            const input = kel('input', {
                className: 'stt-slider__input',
                attrs: { type: 'range', id: id, min: min, max: max, step: p.step || 0.05, 'aria-label': labelOf(p) },
                on: {
                    input: function () { show(); if (typeof p.onChange === 'function') p.onChange(Number(input.value)); }
                }
            });
            function show() {
                val.textContent = fmtv(Number(input.value));
                const span = max - min;
                input.style.setProperty('--stt-fill', (span > 0 ? ((Number(input.value) - min) / span) * 100 : 0) + '%');
            }
            input.value = String(p.value !== undefined ? p.value : min);
            show();
            const rootEl = kel('div', { className: 'stt-slider' }, [fieldLabel(p, id), input, val]);
            return {
                root: rootEl,
                get: function () { return Number(input.value); },
                set: function (v) { input.value = String(v); show(); }
            };
        }

        function toggle(p) {
            const input = kel('input', {
                className: 'stt-toggle__input', attrs: { type: 'checkbox', role: 'switch' },
                on: {
                    change: function () {
                        play('click');
                        if (typeof p.onChange === 'function') p.onChange(input.checked);
                    }
                }
            });
            input.checked = !!p.value;
            const rootEl = kel('label', { className: 'stt-toggle' }, [
                input, kel('span', { className: 'stt-toggle__track', attrs: { 'aria-hidden': 'true' } },
                    kel('span', { className: 'stt-toggle__knob' })),
                kel('span', { className: 'stt-toggle__label', text: labelOf(p) })
            ]);
            return {
                root: rootEl,
                get: function () { return input.checked; },
                set: function (b) { input.checked = !!b; }
            };
        }

        function select(p) {
            const id = uidOf('select');
            const sel = kel('select', {
                className: 'stt-select__input', attrs: { id: id },
                on: { change: function () { play('click'); if (typeof p.onChange === 'function') p.onChange(sel.value); } }
            });
            (p.options || []).forEach(function (op) {
                sel.appendChild(kel('option', { text: t(op.labelKey), attrs: { value: String(op.value) } }));
            });
            sel.value = String(p.value);
            return {
                root: kel('div', { className: 'stt-select' }, [fieldLabel(p, id), sel]),
                get: function () { return sel.value; },
                set: function (v) { sel.value = String(v); }
            };
        }

        function segmented(p) {
            const opts = p.options || [];
            const labelId = uidOf('seglabel');
            let value = p.value;
            const btns = [];
            const group = kel('div', { className: 'stt-seg-group', attrs: { role: 'radiogroup', 'aria-labelledby': labelId } });
            function paint() {
                btns.forEach(function (b, i) {
                    const on = String(opts[i].value) === String(value);
                    b.setAttribute('aria-checked', on ? 'true' : 'false');
                    b.classList.toggle('stt-is-selected', on);
                    b.tabIndex = on ? 0 : -1;
                    // an option that cannot be picked (p.options[i].disabled) is shown dimmed and does not answer
                    const off = !!opts[i].disabled;
                    b.classList.toggle('stt-is-disabled', off);
                    if (off) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
                });
                if (!btns.some(function (b) { return b.tabIndex === 0; }) && btns[0]) btns[0].tabIndex = 0;
            }
            function choose(i, focus, dir) {
                let n = (i + opts.length) % opts.length;
                if (opts[n].disabled) {
                    // arrow keys step over a disabled option; a click on one does nothing
                    if (!focus) return;
                    let k = n;
                    for (let step = 0; step < opts.length && opts[k].disabled; step++) k = (k + (dir || 1) + opts.length) % opts.length;
                    if (opts[k].disabled) return;
                    n = k;
                }
                if (focus) btns[n].focus();
                if (String(opts[n].value) === String(value)) return;
                value = opts[n].value;
                play('click');
                paint();
                if (typeof p.onChange === 'function') p.onChange(value);
            }
            opts.forEach(function (op, i) {
                const b = kel('button', {
                    className: 'stt-seg', text: t(op.labelKey), attrs: { type: 'button', role: 'radio' },
                    on: {
                        click: function () { choose(i, false); },
                        keydown: function (ev) {
                            if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') { ev.preventDefault(); choose(i + 1, true, 1); }
                            else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') { ev.preventDefault(); choose(i - 1, true, -1); }
                        }
                    }
                });
                btns.push(b);
                group.appendChild(b);
            });
            paint();
            const lab = kel('span', { className: 'stt-field__label', text: labelOf(p), attrs: { id: labelId } });
            return {
                root: kel('div', { className: 'stt-field stt-field--seg' }, [lab, group]),
                get: function () { return value; },
                set: function (v) { value = v; paint(); }
            };
        }

        // ---- bar ---------------------------------------------------------------------------------------------------

        function bar(p) {
            const fill = kel('div', { className: 'stt-bar__fill' });
            const txt = p.showText ? kel('span', { className: 'stt-bar__text stt-num' }) : null;
            const rootEl = kel('div', {
                className: 'stt-bar', data: { tone: p.tone || 'amber' },
                attrs: { role: 'meter', 'aria-valuemin': 0, 'aria-label': p.labelKey ? t(p.labelKey) : null }
            }, [fill, txt]);
            const alarm = { hull: 1, shield: 1, energy: 1, fuel: 1 };
            function set(value, max) {
                const v = Number(value) || 0;
                const m = Number(max) || 0;
                const ratio = m > 0 ? clamp(v / m, 0, 1) : 0;
                fill.style.setProperty('width', (ratio * 100) + '%');
                rootEl.setAttribute('aria-valuenow', String(Math.round(v)));
                rootEl.setAttribute('aria-valuemax', String(Math.round(m)));
                if (alarm[p.tone] && m > 0 && ratio < 0.2) rootEl.dataset.level = 'low'; else delete rootEl.dataset.level;
                if (txt) txt.textContent = typeof p.format === 'function' ? p.format(v, m) : fmt.num(v) + '/' + fmt.num(m);
            }
            set(p.value, p.max);
            return { root: rootEl, set: set };
        }

        // ---- list and grid -----------------------------------------------------------------------------------------

        function collection(p, isGrid) {
            let items = [];
            let keys = [];
            let selKey = null;
            const nodes = new Map();
            const selectable = p.selectable !== false;
            const rootEl = kel('div', {
                className: [isGrid ? 'stt-grid' : 'stt-list', 'stt-scroll'], attrs: { role: 'listbox' }
            });

            function columns() {
                if (!isGrid) return 1;
                const kids = rootEl.children;
                if (!kids.length || kids[0].classList.contains('stt-empty')) return 1;
                let n = 1;
                let prev = kids[0].offsetLeft;
                for (let i = 1; i < kids.length; i++) {
                    if (kids[i].offsetLeft > prev) { n += 1; prev = kids[i].offsetLeft; } else break;
                }
                return n;
            }
            function paint() {
                const sel = keys.indexOf(selKey) >= 0 ? selKey : null;
                nodes.forEach(function (node, key) {
                    const on = key === sel;
                    node.classList.toggle('stt-is-selected', on);
                    if (selectable) node.setAttribute('aria-selected', on ? 'true' : 'false');
                    node.tabIndex = (on || (sel === null && key === keys[0])) ? 0 : -1;
                });
            }
            function pick(key, focus, notify) {
                if (!selectable || keys.indexOf(key) < 0) return;
                const changed = key !== selKey;
                selKey = key;
                paint();
                const node = nodes.get(key);
                if (node) {
                    if (focus) node.focus();
                    if (typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' });
                }
                if (changed && notify && typeof p.onSelect === 'function') p.onSelect(items[keys.indexOf(key)]);
            }
            function itemOf(key) { const i = keys.indexOf(key); return i >= 0 ? items[i] : null; }
            function set(next) {
                items = Array.isArray(next) ? next.slice() : [];
                keys = items.map(function (it) { return String(p.keyOf(it)); });
                nodes.clear();
                rootEl.textContent = '';
                if (!items.length) {
                    rootEl.appendChild(kel('div', { className: 'stt-empty', text: p.empty ? text(p.empty) : t('startrader.ui.empty') }));
                    selKey = null;
                    return;
                }
                items.forEach(function (it, i) {
                    const key = keys[i];
                    const node = kel('div', {
                        className: 'stt-' + (isGrid ? 'grid' : 'list') + '__item', attrs: { role: 'option' }, data: { key: key },
                        on: {
                            click: function () { pick(key, false, true); },
                            dblclick: function () { pick(key, false, true); if (typeof p.onActivate === 'function') p.onActivate(it); }
                        }
                    }, p.render(it, i));
                    nodes.set(key, node);
                    rootEl.appendChild(node);
                });
                if (keys.indexOf(selKey) < 0) selKey = null;
                paint();
            }
            function shift(delta) {
                if (!keys.length) return;
                const cur = keys.indexOf(selKey);
                const n = clamp((cur < 0 ? 0 : cur + delta), 0, keys.length - 1);
                pick(keys[n], true, true);
            }
            rootEl.addEventListener('keydown', function (ev) {
                const k = ev.key;
                const cols = columns();
                if (k === 'ArrowDown') { ev.preventDefault(); shift(isGrid ? cols : 1); }
                else if (k === 'ArrowUp') { ev.preventDefault(); shift(isGrid ? -cols : -1); }
                else if (isGrid && k === 'ArrowRight') { ev.preventDefault(); shift(1); }
                else if (isGrid && k === 'ArrowLeft') { ev.preventDefault(); shift(-1); }
                else if (k === 'Home') { ev.preventDefault(); if (keys.length) pick(keys[0], true, true); }
                else if (k === 'End') { ev.preventDefault(); if (keys.length) pick(keys[keys.length - 1], true, true); }
                else if (k === 'Enter' && selKey !== null) {
                    ev.preventDefault();
                    if (typeof p.onActivate === 'function') p.onActivate(itemOf(selKey));
                }
            }, signal ? { signal: signal } : undefined);
            set(p.items);
            const api = {
                root: rootEl, set: set,
                select: function (key) { pick(String(key), false, true); },
                selected: function () { return selKey === null ? null : itemOf(selKey); }
            };
            if (isGrid) api.columns = columns;
            return api;
        }

        // ---- modal -------------------------------------------------------------------------------------------------

        const modalQueue = [];
        let modalCurrent = null;

        function focusables(box) {
            return Array.prototype.slice.call(box.querySelectorAll(
                'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            ));
        }

        function openModal(entry) {
            const host = layers.modal;
            if (!host || (signal && signal.aborted)) { entry.resolve(null); return; }
            const before = doc().activeElement;
            const titleId = uidOf('modal-title');
            const title = entry.o.title !== undefined ? entry.o.title : (entry.o.titleKey ? t(entry.o.titleKey) : '');
            const dismissible = entry.o.dismissible !== false;
            let done = false;
            function close(value) {
                if (done) return;
                done = true;
                if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
                modalCurrent = null;
                if (before && typeof before.focus === 'function' && before.isConnected) { try { before.focus(); } catch (e) { /* gone */ } }
                entry.resolve(value);
                const next = modalQueue.shift();
                if (next) openModal(next);
            }
            const actionBtns = (entry.o.actions || []).map(function (a) {
                return button({ labelKey: a.labelKey, kind: a.kind || 'secondary', onClick: function () { close(a.value); } });
            });
            const box = kel('div', {
                className: 'stt-modal__box', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': title ? titleId : null }
            }, [
                title ? kel('h2', { className: 'stt-modal__title', text: title, attrs: { id: titleId } }) : null,
                kel('div', { className: 'stt-modal__body' }, entry.o.body),
                kel('div', { className: 'stt-modal__actions' }, actionBtns)
            ]);
            const backdrop = kel('div', {
                className: 'stt-modal', attrs: { role: 'presentation' },
                on: {
                    pointerdown: function (ev) { backdrop.dataset.down = ev.target === backdrop ? '1' : ''; },
                    click: function (ev) {
                        if (dismissible && ev.target === backdrop && backdrop.dataset.down === '1') close(null);
                    },
                    keydown: function (ev) {
                        if (ev.key === 'Escape') {
                            ev.preventDefault();
                            ev.stopPropagation();
                            if (dismissible) close(null);
                        } else if (ev.key === 'Tab') {
                            const f = focusables(box);
                            if (!f.length) { ev.preventDefault(); return; }
                            const first = f[0];
                            const last = f[f.length - 1];
                            const active = doc().activeElement;
                            if (ev.shiftKey && (active === first || !box.contains(active))) { ev.preventDefault(); last.focus(); }
                            else if (!ev.shiftKey && (active === last || !box.contains(active))) { ev.preventDefault(); first.focus(); }
                        }
                    }
                }
            }, box);
            modalCurrent = { close: close };
            host.appendChild(backdrop);
            const first = actionBtns[0] || focusables(box)[0];
            if (first) first.focus();
        }

        function modal(p) {
            return new Promise(function (resolve) {
                const entry = { o: p || {}, resolve: resolve };
                if (modalCurrent) modalQueue.push(entry); else openModal(entry);
            });
        }

        function confirm(p) {
            if (typeof p !== 'object' || p === null) throw new TypeError('kit.confirm takes an options object');
            const body = kel('p', { className: 'stt-modal__text', text: text(p.message) });
            return modal({
                titleKey: p.titleKey, body: body,
                actions: [
                    { labelKey: p.cancelKey || 'startrader.ui.cancel', kind: 'ghost', value: false },
                    { labelKey: p.okKey || 'startrader.ui.ok', kind: p.danger ? 'danger' : 'primary', value: true }
                ]
            }).then(function (v) { return v === true; });
        }

        onAbort(function () {
            const pending = modalQueue.splice(0);
            pending.forEach(function (e) { e.resolve(null); });
            if (modalCurrent) modalCurrent.close(null);
        });

        // ---- toast -------------------------------------------------------------------------------------------------

        const liveToasts = [];
        if (layers.toast && layers.toast.setAttribute) layers.toast.setAttribute('aria-live', 'polite');

        function toast(v, p) {
            const host = layers.toast;
            if (!host || (signal && signal.aborted)) return;
            const cfg = typeof p === 'string' ? { tone: p } : (p || {});
            const ms = cfg.ms || 3200;
            let timer = null;
            let deadline = 0;
            let remaining = ms;
            function dismiss() {
                cancel(timer);
                const i = liveToasts.indexOf(node);
                if (i >= 0) liveToasts.splice(i, 1);
                if (node.parentNode) node.parentNode.removeChild(node);
            }
            function arm(left) {
                cancel(timer);
                deadline = Date.now() + left;
                timer = later(dismiss, left);
            }
            const kids = [kel('span', { className: 'stt-toast__text', text: text(v) })];
            if (cfg.action && cfg.action.labelKey) {
                kids.push(button({
                    labelKey: cfg.action.labelKey, kind: 'ghost', size: 'sm',
                    onClick: function (ev) { if (typeof cfg.action.onClick === 'function') cfg.action.onClick(ev); dismiss(); }
                }));
            }
            const node = kel('div', {
                className: 'stt-toast', data: { tone: cfg.tone || 'info' }, attrs: { role: 'status' },
                on: {
                    pointerenter: function () { remaining = Math.max(600, deadline - Date.now()); cancel(timer); },
                    pointerleave: function () { arm(remaining); }
                }
            }, kids);
            while (liveToasts.length >= 3) {
                const old = liveToasts.shift();
                if (old.parentNode) old.parentNode.removeChild(old);
            }
            liveToasts.push(node);
            host.appendChild(node);
            arm(ms);
        }

        onAbort(function () {
            timers.forEach(function (id) { root.clearTimeout(id); });
            timers.clear();
            liveToasts.splice(0).forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
        });

        // ---- tooltip -----------------------------------------------------------------------------------------------

        let tipEl = null;
        let tipTimer = null;
        let tipTarget = null;
        function tipNode() {
            if (!tipEl && layers.toast) {
                tipEl = kel('div', { className: 'stt-tooltip', attrs: { role: 'tooltip', id: uidOf('tip'), hidden: true } });
                layers.toast.appendChild(tipEl);
            }
            return tipEl;
        }
        function hideTip() {
            cancel(tipTimer);
            tipTimer = null;
            if (tipTarget) { tipTarget.removeAttribute('aria-describedby'); tipTarget = null; }
            if (tipEl) tipEl.hidden = true;
        }
        function showTip(target, content) {
            const tip = tipNode();
            if (!tip || !target.isConnected) return;
            tip.textContent = '';
            const c = typeof content === 'function' ? content() : text(content);
            if (c && typeof c === 'object') tip.appendChild(c); else tip.textContent = c || '';
            if (!tip.firstChild) return;
            tip.hidden = false;
            tipTarget = target;
            target.setAttribute('aria-describedby', tip.id);
            const host = layers.toast.getBoundingClientRect();
            const r = target.getBoundingClientRect();
            const w = tip.offsetWidth;
            const h = tip.offsetHeight;
            const k = host.width > 0 && layers.toast.clientWidth > 0 ? layers.toast.clientWidth / host.width : 1; // text size zoom: visual px -> layout px
            let top = (r.top - host.top) * k - h - 8;
            if (top < 8) top = (r.bottom - host.top) * k + 8;
            const left = clamp((r.left - host.left + r.width / 2) * k - w / 2, 4, Math.max(4, host.width * k - w - 4));
            tip.style.setProperty('left', Math.round(left) + 'px');
            tip.style.setProperty('top', Math.round(top) + 'px');
        }
        function tooltip(target, content) {
            const start = function () { cancel(tipTimer); tipTimer = later(function () { showTip(target, content); }, 350); };
            const sig = signal ? { signal: signal } : undefined;
            target.addEventListener('pointerenter', start, sig);
            target.addEventListener('focus', start, sig);
            target.addEventListener('pointerleave', hideTip, sig);
            target.addEventListener('pointerdown', hideTip, sig);
            target.addEventListener('blur', hideTip, sig);
            target.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') hideTip(); }, sig);
        }
        onAbort(function () { hideTip(); if (tipEl && tipEl.parentNode) tipEl.parentNode.removeChild(tipEl); tipEl = null; });

        Object.assign(kitObj, {
            el: kel, t: t, fill: fill, text: text, fmt: fmt, reduced: reduced,
            button: button, iconButton: iconButton, panel: panel, tabs: tabs, stepper: stepper, slider: slider, toggle: toggle,
            select: select, segmented: segmented, bar: bar, badge: badge,
            list: function (p) { return collection(p, false); },
            grid: function (p) { return collection(p, true); },
            modal: modal, confirm: confirm, toast: toast, tooltip: tooltip, hotkey: hotkey, creditsEl: creditsEl,
            modalOpen: function () { return modalCurrent !== null; },
            maxAffordable: kit.maxAffordable
        });
        kitObj.goodsIcon = function (id, px) { return kitObj.icon({ glyph: String(id || '?').slice(0, 2) }, px || 64); };
        kitObj.equipIcon = kitObj.goodsIcon;
        kitObj.emblem = function (faction, px) { return kitObj.icon({ glyph: faction && faction.short ? faction.short : '?' }, px || 48); };
        return kitObj;
    }

    // ---- film grain -----------------------------------------------------------------------------------------------
    // The game's film grain is an irregular monochrome tile: fine pixel noise plus two wrap-around value-noise layers, so it
    // has no visible pattern and no seams. The tile is drawn once into a canvas and handed to the stylesheet as a custom
    // property of the game root (the sheets themselves carry no url()).

    const GRAIN_SIZE = 192;
    let grainUrl = null;

    function grainRandom(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // Smooth value noise on a lattice that wraps around, so the tile repeats without a seam.
    function grainLattice(rnd, cell) {
        const n = GRAIN_SIZE / cell;
        const g = [];
        for (let i = 0; i < n * n; i++) g.push(rnd());
        return function (x, y) {
            const fx = x / cell;
            const fy = y / cell;
            const x0 = Math.floor(fx);
            const y0 = Math.floor(fy);
            const tx = fx - x0;
            const ty = fy - y0;
            const sx = tx * tx * (3 - 2 * tx);
            const sy = ty * ty * (3 - 2 * ty);
            const a = g[(y0 % n) * n + (x0 % n)];
            const b = g[(y0 % n) * n + ((x0 + 1) % n)];
            const c = g[((y0 + 1) % n) * n + (x0 % n)];
            const d = g[((y0 + 1) % n) * n + ((x0 + 1) % n)];
            return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
        };
    }

    kit.grainTile = function () {
        if (grainUrl !== null) return grainUrl;
        grainUrl = '';
        const d = doc();
        try {
            const canvas = d && d.createElement ? d.createElement('canvas') : null;
            const c2d = canvas && canvas.getContext ? canvas.getContext('2d') : null;
            if (!c2d || typeof c2d.createImageData !== 'function') return grainUrl;
            canvas.width = GRAIN_SIZE;
            canvas.height = GRAIN_SIZE;
            const rnd = grainRandom(0x5772ad1);
            const coarse = grainLattice(rnd, 48);
            const mid = grainLattice(rnd, 12);
            const fine = grainLattice(rnd, 3);
            const img = c2d.createImageData(GRAIN_SIZE, GRAIN_SIZE);
            for (let y = 0; y < GRAIN_SIZE; y++) {
                for (let x = 0; x < GRAIN_SIZE; x++) {
                    const v = 0.5 + (rnd() - 0.5) * 0.62 + (fine(x, y) - 0.5) * 0.5 + (mid(x, y) - 0.5) * 0.34 + (coarse(x, y) - 0.5) * 0.18;
                    const gray = Math.max(0, Math.min(255, Math.round(v * 255)));
                    const i = (y * GRAIN_SIZE + x) * 4;
                    img.data[i] = gray;
                    img.data[i + 1] = gray;
                    img.data[i + 2] = gray;
                    img.data[i + 3] = 255;
                }
            }
            c2d.putImageData(img, 0, 0);
            const url = canvas.toDataURL ? canvas.toDataURL('image/png') : '';
            grainUrl = typeof url === 'string' && url.indexOf('data:image/png') === 0 ? url : '';
        } catch (e) {
            grainUrl = '';
        }
        return grainUrl;
    };

    // Hands the tile to the game root that contains `node` (custom property --stt-grain-tile); a missing canvas leaves the grain off.
    kit.installGrain = function (node) {
        const app = node && typeof node.closest === 'function' ? node.closest('.stt-app') : null;
        if (!app || !app.style || typeof app.style.setProperty !== 'function') return false;
        const url = kit.grainTile();
        if (!url) return false;
        app.style.setProperty('--stt-grain-tile', 'url("' + url + '")');
        return true;
    };

    kit.el = el;
    kit.create = create;
    kit.SHARED_CLASSES = SHARED_CLASSES;
})(typeof window !== 'undefined' ? window : globalThis);
