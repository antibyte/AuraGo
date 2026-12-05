/* AuraSaga ui-hud: meter strip, place and phase label and save marks. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FLASH_MS = 400;
    const PIP_MAX = 20;
    const MARKS = { save: 'hud.save_failed', nosave: 'hud.storage_off' };

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    // The optional third argument carries `menu()`, called by the menu button.
    function create(parent, session, cb) {
        const kit = SG.kit;
        const T = session.T;
        const header = kit.el('header', 'sg-hud');
        const placeEl = kit.el('span', 'sg-hud-place');
        const phaseEl = kit.el('span', 'sg-hud-phase');
        kit.attr(phaseEl, 'hidden', true);
        const metersEl = kit.el('div', 'sg-meters');
        const marksEl = kit.el('span', 'sg-hud-marks');
        const menuBtn = kit.el('button', 'sg-hud-menu', T.p('hud.menu'));
        kit.attr(menuBtn, 'type', 'button');
        header.appendChild(placeEl);
        header.appendChild(phaseEl);
        header.appendChild(metersEl);
        marksEl.appendChild(kit.el('span', 'sg-mark sg-mark--save'));
        marksEl.appendChild(kit.el('span', 'sg-mark sg-mark--nosave'));
        header.appendChild(marksEl);
        header.appendChild(menuBtn);
        parent.appendChild(header);

        const marks = { save: marksEl.children[0], nosave: marksEl.children[1] };
        Object.keys(marks).forEach(function (k) {
            kit.attr(marks[k], 'role', 'img');
            kit.attr(marks[k], 'aria-label', T.p(MARKS[k]));
            kit.attr(marks[k], 'hidden', true);
        });

        let meters = Object.create(null);
        let defs = null;
        let lang = null;
        let pack = null;
        const timers = [];
        let disposed = false;
        const offs = [kit.on(menuBtn, 'click', function () {
            if (cb && typeof cb.menu === 'function') cb.menu();
        }, session.signal)];

        function flash(node) {
            node.classList.add('sg-flash');
            timers.push(kit.clock.after(FLASH_MS, function () { node.classList.remove('sg-flash'); }));
        }

        function span(def) {
            return Math.max(0, Math.min(PIP_MAX, def.max - def.min));
        }

        function label(id, value, def) {
            return T.p('hud.meter', { meter: SG.words.name(lang, pack, 'meter', id), value: value, max: def.max });
        }

        function paintMeter(m, value) {
            const def = m.def;
            m.value = value;
            kit.attr(m.node, 'aria-label', label(m.id, value, def));
            kit.attr(m.node, 'data-sg-value', value);
            if (m.valueEl) m.valueEl.textContent = String(value);
            m.pips.forEach(function (p, i) { setPip(p, i < value - def.min); });
            if (m.fill) {
                const range = def.max - def.min;
                const pct = range > 0 ? Math.max(0, Math.min(100, ((value - def.min) / range) * 100)) : 0;
                m.fill.style.width = pct + '%';
            }
        }

        function setPip(p, on) {
            if (on) p.classList.add('sg-pip--on');
            else p.classList.remove('sg-pip--on');
        }

        function build(id, def) {
            const hud = def.hud === 'pips' || def.hud === 'gauge' ? def.hud : 'counter';
            const node = kit.el('div', 'sg-meter sg-meter--' + hud);
            kit.attr(node, 'data-sg-meter', id);
            kit.attr(node, 'role', 'img');
            const m = { id: id, def: def, node: node, valueEl: null, pips: [], fill: null, value: null };
            node.appendChild(kit.el('span', 'sg-meter-name', SG.words.name(lang, pack, 'meter', id)));
            if (hud === 'pips') {
                for (let i = 0; i < span(def); i += 1) {
                    const p = kit.el('span', 'sg-pip');
                    m.pips.push(p);
                    node.appendChild(p);
                }
            } else if (hud === 'gauge') {
                const g = kit.el('span', 'sg-gauge');
                m.fill = kit.el('span', 'sg-gauge-fill');
                g.appendChild(m.fill);
                node.appendChild(g);
            } else {
                m.valueEl = kit.el('span', 'sg-meter-value');
                node.appendChild(m.valueEl);
            }
            return m;
        }

        function valueOf(state, id, def) {
            const v = state && state.meters && own(state.meters, id) ? state.meters[id] : def.start;
            return typeof v === 'number' && isFinite(v) ? v : def.start;
        }

        const hud = {
            el: header,
            // Hidden meters (hud: 'hidden') get no node at all.
            render: function (packArg, state, langArg) {
                if (disposed) return;
                pack = packArg;
                lang = langArg;
                const all = pack && pack.story && pack.story.meters ? pack.story.meters : {};
                const ids = Object.keys(all).filter(function (id) { return all[id].hud !== 'hidden'; });
                const same = defs === all && ids.length === Object.keys(meters).length;
                if (!same) {
                    kit.clear(metersEl);
                    meters = Object.create(null);
                    defs = all;
                    ids.forEach(function (id) {
                        meters[id] = build(id, all[id]);
                        metersEl.appendChild(meters[id].node);
                    });
                }
                ids.forEach(function (id) { paintMeter(meters[id], valueOf(state, id, all[id])); });
            },
            // from/to are the values before and after; `pay` marks a payment (the flash is the same).
            meter: function (id, from, to, pay) {
                if (disposed || !own(meters, id)) return;
                const m = meters[id];
                paintMeter(m, typeof to === 'number' ? to : m.value);
                kit.attr(m.node, 'data-sg-change', typeof from === 'number' && typeof to === 'number' ? (to < from ? 'down' : 'up') : null);
                kit.attr(m.node, 'data-sg-pay', pay ? '1' : null);
                flash(m.node);
            },
            place: function (name, phaseName) {
                placeEl.textContent = typeof name === 'string' ? name : '';
                phaseEl.textContent = typeof phaseName === 'string' ? phaseName : '';
                kit.attr(phaseEl, 'hidden', !phaseName);
            },
            mark: function (kind, on) {
                if (own(marks, kind)) kit.attr(marks[kind], 'hidden', !on);
            },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                offs.forEach(function (o) { o(); });
                timers.forEach(function (t) { t(); });
                if (header.parentNode) header.parentNode.removeChild(header);
            }
        };
        return hud;
    }

    SG.uiHud = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
