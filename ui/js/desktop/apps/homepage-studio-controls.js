/* Controls of the Homepage Studio inspector: number fields (arrow keys, scrubbing on the label),
   sliders, segmented buttons, switches, the colour popover and the focal pad.
   The builders return markup strings and escape every text. bind() attaches one delegated set of
   listeners to the panel and reports user input through the hooks of the inspector. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const Ic = window.HomepageStudioIcons;
    const esc = B.esc;
    const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
    const glyph = (name, size = 16) => Ic.has(name) ? Ic.svg(name, { size, stroke: 1.7 }) : '';
    const hexColour = /^#[0-9a-f]{6}$/i;

    // Compact field with a label inside (X, Y, W, H, °). value null or o.mixed shows the placeholder.
    function number(id, value, o = {}) {
        const blank = value == null || o.mixed;
        const shown = blank ? '' : String(Math.round(value));
        const pre = o.preIcon ? glyph(o.preIcon, 14) : esc(o.pre || '');
        const cls = (o.inherited ? ' is-inherited' : '') + (o.disabled ? ' is-disabled' : '') + (pre ? '' : ' is-bare');
        return `<label class="hpi-num${cls}">` +
            (pre ? `<span class="hpi-pre" data-scrub="${esc(id)}" aria-hidden="true">${pre}</span>` : '') +
            `<input type="text" inputmode="numeric" autocomplete="off" spellcheck="false" data-ctl="${esc(id)}" data-fid="${esc(id)}" data-num ` +
            `data-min="${o.min ?? -99999}" data-max="${o.max ?? 99999}" data-v="${shown}" data-base="${esc(o.base ?? '')}" value="${shown}" ` +
            `placeholder="${esc(o.placeholder || '')}" aria-label="${esc(o.title || id)}"${o.disabled ? ' disabled' : ''}>` +
            (o.unit ? `<span class="hpi-unit" aria-hidden="true">${esc(o.unit)}</span>` : '') + '</label>';
    }

    // Row with a caption, a range input and a number field. value null means "automatic".
    function slider(id, value, o) {
        const set = value != null;
        const [min, max] = o.range;
        return `<div class="hpi-sl${set ? '' : ' is-auto'}"><span class="hpi-t">${esc(o.title)}</span>` +
            `<input type="range" class="hpi-range" data-ctl="${esc(id)}" data-fid="${esc(id)}:range" min="${min}" max="${max}" step="${o.step || 1}" ` +
            `value="${set ? value : o.initial}" aria-label="${esc(o.title)}"${o.attrs ? ' ' + o.attrs : ''}>` +
            number(id, value, { min, max, unit: set || /^-?\d+$/.test(o.auto || '') ? o.unit : '', placeholder: o.auto, title: o.title }) +
            (o.reset ? `<button type="button" class="hpi-x" data-reset="${esc(id)}" data-fid="${esc(id)}:reset" title="${esc(o.reset)}" ` +
                `aria-label="${esc(o.reset)} · ${esc(o.title)}"${set ? '' : ' disabled'}>${glyph('rotate-ccw', 13)}</button>` : '<span class="hpi-x"></span>') + '</div>';
    }

    // choices: [{v, text?, icon?, html?, title?, disabled?, attrs?}]. value: pressed choice (null = none, e.g. mixed).
    function segmented(id, choices, value, o = {}) {
        return `<div class="hpi-seg" role="group" aria-label="${esc(o.title || id)}" style="--n:${choices.length}">` + choices.map(c => {
            const name = c.title || c.text || String(c.v);
            return `<button type="button" data-seg="${esc(id)}" data-value="${esc(c.v)}" data-fid="${esc(id + ':' + c.v)}" ` +
                `aria-pressed="${String(value != null && String(c.v) === String(value))}" title="${esc(name)}" aria-label="${esc(name)}"` +
                `${c.disabled ? ' disabled' : ''}${c.attrs ? ' ' + c.attrs : ''}>` +
                (c.icon ? glyph(c.icon, 16) : '') + (c.html || '') + (c.text && !c.icon && !c.html ? `<span>${esc(c.text)}</span>` : '') + '</button>';
        }).join('') + '</div>';
    }

    // Single on/off button in the look of a segment.
    function toggle(id, on, o) {
        const name = o.title || o.text;
        return `<button type="button" class="hpi-tg" data-tog="${esc(id)}" data-fid="${esc(id)}" aria-pressed="${String(!!on)}" ` +
            `title="${esc(name)}" aria-label="${esc(name)}"${o.disabled ? ' disabled' : ''}>${o.icon ? glyph(o.icon, 16) : ''}` +
            `${o.text ? `<span>${esc(o.text)}</span>` : ''}</button>`;
    }

    function check(id, on, o) {
        return `<label class="hpi-check"><input type="checkbox" data-ctl="${esc(id)}" data-fid="${esc(id)}"${on ? ' checked' : ''}` +
            `${o.attrs ? ' ' + o.attrs : ''}><span>${esc(o.title)}</span></label>`;
    }

    function select(id, choices, value, o) {
        const list = (o.mixed ? `<option value="" selected disabled hidden>${esc(o.mixed)}</option>` : '') +
            choices.map(([k, text]) => `<option value="${esc(k)}"${!o.mixed && String(k) === String(value) ? ' selected' : ''}>${esc(text)}</option>`).join('');
        const control = `<select data-ctl="${esc(id)}" data-fid="${esc(id)}" aria-label="${esc(o.title)}"${o.attrs ? ' ' + o.attrs : ''}>${list}</select>`;
        return o.bare ? control : `<label class="hpi-f"><span class="hpi-t">${esc(o.title)}</span>${control}</label>`;
    }

    const field = (title, body, cls = '') => `<div class="hpi-f${cls ? ' ' + cls : ''}"><span class="hpi-t">${esc(title)}</span>${body}</div>`;

    // value: '' (none), '#rrggbb' or a theme token. The native input is a hidden twin that carries the picker.
    function colour(id, value, o = {}) {
        const shown = value ? B.resolve(o.page, value) : (o.fallback || '');
        const name = !value ? (o.none || '') : value[0] === '@' ? (o.names?.[value.slice(1)] || value) : value.toUpperCase();
        const native = hexColour.test(shown) ? shown : '#000000';
        return `<div class="hpi-col" data-colour="${esc(id)}" data-value="${esc(value || '')}" data-tokens="${o.tokens ? 1 : ''}" ` +
            `data-optional="${o.optional ? 1 : ''}" data-title="${esc(o.title || '')}">` +
            `<button type="button" class="hpi-swatch" data-open="colour" data-fid="${esc(id)}:open" aria-haspopup="dialog" aria-expanded="false" ` +
            `aria-label="${esc(o.title || '')}: ${esc(name)}"><i class="hpi-chip${hexColour.test(shown) ? '' : ' is-none'}" style="--c:${esc(hexColour.test(shown) ? shown : 'transparent')}"></i>` +
            `<span>${esc(name)}</span></button>` +
            `<input type="color" class="hpi-native" tabindex="-1" aria-hidden="true" data-ctl="${esc(id)}" value="${native}"${o.attrs ? ' ' + o.attrs : ''}></div>`;
    }

    // Focal point pad: a picture with a dot. x and y are percentages.
    function pad(id, x, y, o) {
        const bg = o.image ? ` style="background-image:url(&quot;${esc(o.image)}&quot;)"` : '';
        return `<div class="hpi-pad${o.image ? '' : ' is-blank'}" data-pad="${esc(id)}" data-fid="${esc(id)}" tabindex="0" role="group" aria-label="${esc(o.title)}"${bg}>` +
            `<i class="hpi-dot" style="left:${x}%;top:${y}%"></i></div>`;
    }

    function section(key, title, body, open) {
        return `<details data-section="${esc(key)}"${open ? ' open' : ''}><summary data-fid="sum:${esc(key)}"><span>${esc(title)}</span>${glyph('chevron-right', 14)}</summary>` +
            `<div class="hpi-body">${body}</div></details>`;
    }

    const parse = text => {
        const t = String(text).trim().replace(/[−–]/g, '-').replace(',', '.');
        return /^-?\d+(\.\d+)?$/.test(t) ? Math.round(Number(t)) : NaN;
    };

    // hooks: change(id, value, meta) -> boolean, settled(id), reset(id), act(name, el), input(el),
    //        palette() -> {theme:{paper,ink,accent}, used:[hex]}.
    // meta: continuous (more events follow), scrub, first (first event of a scrub), step (arrow key).
    function bind(root, hooks, ed) {
        const { signal, label, shell } = ed;
        let pop = null, drag = null;

        function pair(el, n) {
            const wrap = el.closest('.hpi-sl');
            if (!wrap) return;
            wrap.querySelector('input[type=range]').value = String(n);
            wrap.classList.remove('is-auto');
            wrap.querySelector('.hpi-x').disabled = false;
        }
        function commitNumber(el, raw, meta = {}) {
            const lo = Number(el.dataset.min), hi = Number(el.dataset.max);
            if (!Number.isFinite(raw)) { el.value = el.dataset.v; return false; }
            const n = clamp(raw, lo, hi);
            el.value = String(n);
            if (String(n) === el.dataset.v) return false;
            el.dataset.v = String(n);
            pair(el, n);
            return hooks.change(el.dataset.ctl, n, meta);
        }
        const baseOf = el => {
            const n = parse(el.value);
            return Number.isFinite(n) ? n : (Number(el.dataset.base) || 0);
        };

        // ---- number fields, sliders, switches
        root.addEventListener('keydown', e => {
            if (e.isComposing) return;
            if (e.target.closest?.('.hpi-pad')) { padKey(e); return; }
            const el = e.target.closest?.('[data-num]');
            if (!el) return;
            if (e.key === 'Escape') { el.value = el.dataset.v; el.select(); e.stopPropagation(); return; }
            if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commitNumber(el, parse(el.value)); el.select(); return; }
            const step = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
            if (!step) return;
            e.preventDefault();
            e.stopPropagation();
            commitNumber(el, baseOf(el) + step * (e.shiftKey && Math.abs(step) === 1 ? 10 : 1), { step: true });
        }, { signal });
        root.addEventListener('focusin', e => { if (e.target.matches?.('[data-num]')) e.target.select(); }, { signal });
        root.addEventListener('input', e => {
            const el = e.target;
            if (el.type === 'file') return;
            e.stopPropagation();
            if (el.matches('[data-num]')) return;
            const id = el.dataset.ctl;
            if (!id) { hooks.input(el); return; }
            if (el.type === 'range') {
                const n = Number(el.value), field = el.parentNode.querySelector('[data-num]');
                field.value = field.dataset.v = String(n);
                el.parentNode.classList.remove('is-auto');
                el.parentNode.querySelector('.hpi-x').disabled = false;
                hooks.change(id, n, { continuous: true });
            } else if (el.type === 'color') hooks.change(id, el.value, { continuous: true });
            else if (el.type === 'checkbox') hooks.change(id, el.checked, {});
            else hooks.change(id, el.value, {});
        }, { signal });
        root.addEventListener('change', e => {
            const el = e.target;
            if (el.matches?.('[data-num]')) commitNumber(el, parse(el.value));
            else if (el.type === 'range' || el.type === 'color') { if (el.dataset.ctl) hooks.settled(el.dataset.ctl); }
        }, { signal });
        root.addEventListener('click', e => {
            const b = e.target.closest?.('button');
            if (!b || b.disabled) return;
            const d = b.dataset;
            if (d.seg !== undefined) hooks.change(d.seg, d.value, {});
            else if (d.tog !== undefined) hooks.change(d.tog, b.getAttribute('aria-pressed') !== 'true', {});
            else if (d.reset !== undefined) hooks.reset(d.reset);
            else if (d.open === 'colour') openColour(b);
            else if (d.act !== undefined) hooks.act(d.act, b);
        }, { signal });

        // ---- scrubbing on the label and dragging on the focal pad (one gesture, pointer capture)
        root.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            const pre = e.target.closest?.('[data-scrub]'), padEl = e.target.closest?.('.hpi-pad');
            if (pre) {
                const el = pre.parentNode.querySelector('[data-num]');
                if (el.disabled) return;
                e.preventDefault();
                pre.setPointerCapture(e.pointerId);
                drag = { kind: 'scrub', node: pre, el, pointer: e.pointerId, last: e.clientX, acc: baseOf(el), moved: false, first: true, x0: e.clientX, n: null };
            } else if (padEl) {
                e.preventDefault();
                padEl.focus();
                padEl.setPointerCapture(e.pointerId);
                drag = { kind: 'pad', node: padEl, pointer: e.pointerId, first: true };
                padMove(e);
            }
        }, { signal });
        root.addEventListener('pointermove', e => {
            if (!drag || e.pointerId !== drag.pointer) return;
            if (drag.kind === 'pad') { padMove(e); return; }
            if (!drag.moved && Math.abs(e.clientX - drag.x0) < 3) return;
            if (!drag.moved) drag.node.classList.add('is-scrubbing');
            drag.moved = true;
            drag.acc += (e.clientX - drag.last) * (e.shiftKey ? 10 : 1);
            drag.last = e.clientX;
            const n = clamp(Math.round(drag.acc), Number(drag.el.dataset.min), Number(drag.el.dataset.max));
            if (n === drag.n) return;
            drag.n = n;
            drag.el.value = drag.el.dataset.v = String(n);
            pair(drag.el, n);
            if (hooks.change(drag.el.dataset.ctl, n, { continuous: true, scrub: true, first: drag.first })) drag.first = false;
        }, { signal });
        const endDrag = e => {
            if (!drag || e.pointerId !== drag.pointer) return;
            const d = drag;
            drag = null;
            d.node.classList.remove('is-scrubbing');
            if (d.node.hasPointerCapture?.(e.pointerId)) d.node.releasePointerCapture(e.pointerId);
            if (d.kind === 'pad') hooks.settled(d.node.dataset.pad);
            else if (d.moved) hooks.settled(d.el.dataset.ctl);
            else d.el.focus();
        };
        for (const type of ['pointerup', 'pointercancel']) root.addEventListener(type, endDrag, { signal });

        function padValue(pad) {
            const dot = pad.firstElementChild;
            return { x: Math.round(parseFloat(dot.style.left)) || 0, y: Math.round(parseFloat(dot.style.top)) || 0 };
        }
        function padSet(pad, x, y, meta) {
            const dot = pad.firstElementChild;
            dot.style.left = x + '%';
            dot.style.top = y + '%';
            return hooks.change(pad.dataset.pad, { x, y }, meta);
        }
        function padMove(e) {
            const r = drag.node.getBoundingClientRect();
            const x = clamp(Math.round((e.clientX - r.left) / (r.width || 1) * 100), 0, 100);
            const y = clamp(Math.round((e.clientY - r.top) / (r.height || 1) * 100), 0, 100);
            if (padSet(drag.node, x, y, { continuous: true, scrub: true, first: drag.first })) drag.first = false;
        }
        function padKey(e) {
            const step = e.shiftKey ? 10 : 1;
            const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
            if (!move) return;
            e.preventDefault();
            e.stopPropagation();
            const pad = e.target.closest('.hpi-pad'), v = padValue(pad);
            padSet(pad, clamp(v.x + move[0], 0, 100), clamp(v.y + move[1], 0, 100), { step: true });
        }

        // ---- colour popover (lives in the shell so the panel's scroll area never clips it)
        function place() {
            if (!pop) return;
            const { el, trigger } = pop;
            const bounds = shell.getBoundingClientRect(), scale = bounds.width / shell.offsetWidth || 1;
            const rect = trigger.getBoundingClientRect(), view = root.getBoundingClientRect();
            if (rect.bottom < view.top || rect.top > view.bottom) { closePop(false); return; }
            const w = el.offsetWidth, h = el.offsetHeight;
            let left = (rect.left - bounds.left) / scale, top = (rect.bottom - bounds.top) / scale + 4;
            left = Math.max(4, Math.min(left, shell.clientWidth - w - 4));
            if (top + h > shell.clientHeight - 4) top = Math.max(4, (rect.top - bounds.top) / scale - h - 4);
            el.style.left = left + 'px';
            el.style.top = top + 'px';
        }
        function chip(value, hex, text, current) {
            return `<button type="button" class="hpi-chip-b" data-pick="${esc(value)}" aria-pressed="${String(current === value)}" title="${esc(text)}" aria-label="${esc(text)}">` +
                `<i class="hpi-chip" style="--c:${esc(hex)}"></i></button>`;
        }
        function marks() {
            for (const b of pop.el.querySelectorAll('[data-pick]')) b.setAttribute('aria-pressed', String(b.dataset.pick === pop.value));
            const input = pop.el.querySelector('.hpi-hex');
            if (document.activeElement !== input) input.value = pop.value && pop.value[0] !== '@' ? pop.value.toUpperCase() : B.resolve(pop.page, pop.value || '').toUpperCase();
            pop.el.querySelector('.hpi-chip.is-live').style.setProperty('--c', pop.value ? B.resolve(pop.page, pop.value) : 'transparent');
        }
        function pick(value) {
            hooks.change(pop.id, value, {});
            pop.value = value;
            marks();
        }
        function openColour(trigger) {
            const wrap = trigger.closest('[data-colour]'), id = wrap.dataset.colour;
            if (pop?.id === id) { closePop(true); return; }
            closePop(false);
            const { theme, used, page } = hooks.palette();
            const value = wrap.dataset.value, tokens = !!wrap.dataset.tokens;
            const names = { paper: label('bg'), ink: label('fg'), accent: label('accent') };
            const el = document.createElement('div');
            el.className = 'hpi-pop';
            el.setAttribute('role', 'dialog');
            el.setAttribute('aria-label', wrap.dataset.title || label('colors'));
            el.innerHTML = (tokens ? `<div class="hpi-pt">${esc(label('themeColors'))}</div><div class="hpi-chips">` +
                    Object.entries(theme).map(([k, hex]) => chip('@' + k, hex, names[k], value)).join('') + '</div>' : '') +
                (used.length ? `<div class="hpi-pt">${esc(label('pageColors'))}</div><div class="hpi-chips">` +
                    used.map(hex => chip(hex, hex, hex.toUpperCase(), value)).join('') + '</div>' : '') +
                `<div class="hpi-hexrow"><i class="hpi-chip is-live"></i><input type="text" class="hpi-hex" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${esc(label('hex'))}">` +
                `<button type="button" data-native title="${esc(label('pickColor'))}" aria-label="${esc(label('pickColor'))}">${glyph('pipette', 16)}</button></div>` +
                (wrap.dataset.optional ? `<button type="button" class="hpi-none" data-pick="">${esc(label('reset'))}</button>` : '');
            const off = new AbortController();
            pop = { id, el, trigger, value, page, off };
            shell.append(el);
            trigger.setAttribute('aria-expanded', 'true');
            marks();
            place();
            el.addEventListener('click', e => {
                const b = e.target.closest('button');
                if (!b) return;
                if (b.dataset.pick !== undefined) pick(b.dataset.pick);
                else if (b.dataset.native !== undefined) root.querySelector(`[data-colour="${CSS.escape(id)}"] .hpi-native`)?.click();
            }, { signal: off.signal });
            el.addEventListener('keydown', e => {
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); }
                else if (e.key === 'Enter' && e.target.matches('.hpi-hex')) {
                    e.preventDefault();
                    const m = e.target.value.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
                    if (!m) { e.target.setAttribute('aria-invalid', 'true'); return; }
                    e.target.removeAttribute('aria-invalid');
                    const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
                    pick('#' + h.toLowerCase());
                }
            }, { signal: off.signal });
            el.addEventListener('focusout', e => {
                if (e.relatedTarget && !el.contains(e.relatedTarget) && !pop?.trigger.contains(e.relatedTarget)) closePop(false);
            }, { signal: off.signal });
            document.addEventListener('pointerdown', e => {
                if (!el.contains(e.target) && !e.target.closest?.('[data-colour]')) closePop(false);
            }, { signal: off.signal, capture: true });
            (el.querySelector('[aria-pressed=true]') || el.querySelector('.hpi-hex')).focus({ preventScroll: true });
        }
        function closePop(restore) {
            if (!pop) return;
            const { el, id, off } = pop;
            pop = null;
            off.abort();
            el.remove();
            const trigger = root.querySelector(`[data-colour="${CSS.escape(id)}"] [data-open]`);
            trigger?.setAttribute('aria-expanded', 'false');
            if (restore) trigger?.focus({ preventScroll: true });
        }
        // After the panel was rebuilt: re-attach the popover to its new trigger or close it.
        function rebind() {
            if (!pop) return;
            const wrap = root.querySelector(`[data-colour="${CSS.escape(pop.id)}"]`);
            if (!wrap) { closePop(false); return; }
            pop.trigger = wrap.querySelector('[data-open]');
            pop.trigger.setAttribute('aria-expanded', 'true');
            pop.value = wrap.dataset.value;
            marks();
            place();
        }
        root.addEventListener('scroll', place, { passive: true, signal });
        signal.addEventListener('abort', () => closePop(false), { once: true });
        return { closePop: () => closePop(false), rebind, open: () => !!pop, dragging: () => !!drag };
    }

    window.HomepageStudioControls = { number, slider, segmented, toggle, check, select, field, colour, pad, section, bind, parse };
})();
