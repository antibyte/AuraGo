/* AuraSaga ui-menu: overlay menu: main, save, load, settings and help, with press-again arming for destructive actions. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const ARM_MS = 2500;
    const VOLUME_STEP = 0.1;
    const SPEEDS = ['slow', 'normal', 'fast', 'instant'];
    const MOTIONS = ['system', 'full', 'reduced'];
    const VOLUMES = ['music', 'ambience', 'sfx', 'voice'];
    const WHY = ['disabled', 'no_model', 'budget', 'daily_limit', 'offline', 'paused', 'not_configured', 'language'];
    const MAX_PROVIDERS = 32;
    const MAX_MODELS = 64;
    const NAME_MAX = 120;
    const FAIL_KEYS = { quota: 'save.quota', off: 'save.off', size: 'save.failed', slot: 'save.failed' };

    function stepOf(list, value, d) {
        const i = Math.max(0, list.indexOf(value));
        return list[(i + (d < 0 ? list.length - 1 : 1)) % list.length];
    }

    // handlers: close(), resume(), slots() -> [slotInfo of auto, 1, 2, 3], save(slot) -> { ok, reason },
    //   load(slot), restart(), shelf(), settings() -> settings, setSetting(patch), help() -> [keys],
    //   ai() -> state of the AI client, models() / setModel({ provider, model }) / refresh() -> promises
    function create(parent, session, handlers) {
        const kit = SG.kit;
        const T = session.T;
        const cb = handlers || {};
        const el = kit.el('div', 'sg-menu');
        kit.attr(el, 'role', 'dialog');
        kit.attr(el, 'aria-modal', 'true');
        let covered = [];
        const card = kit.el('div', 'sg-menu-card');
        el.appendChild(card);

        let opened = false;
        let current = 'main';
        let origin = 'play';
        let items = [];
        let at = 0;
        let msg = '';
        let armedItem = null;
        let focused = null;
        let cancelArm = null;
        let modelAt = 0;
        let modelDoc = null;
        let modelAsked = false;
        let modelToken = 0;
        let saving = false;

        function disarm() {
            if (cancelArm) cancelArm();
            cancelArm = null;
            if (armedItem) {
                armedItem.node.classList.remove('sg-menu-item--armed');
                if (armedItem.label) armedItem.node.textContent = armedItem.label;
            }
            armedItem = null;
        }

        // First press arms (the button shows the "again" text), a second press within ARM_MS acts.
        function press(item) {
            if (!item.again) {
                disarm();
                item.act();
                return;
            }
            if (armedItem === item) {
                disarm();
                item.act();
                return;
            }
            disarm();
            armedItem = item;
            item.node.classList.add('sg-menu-item--armed');
            if (item.label) item.node.textContent = item.again;
            else msg = item.again;
            if (!item.label) renderMsg();
            cancelArm = kit.clock.after(ARM_MS, function () {
                cancelArm = null;
                disarm();
                msg = '';
                renderMsg();
            });
        }

        let msgEl = null;
        function renderMsg() {
            if (msgEl) msgEl.textContent = msg;
        }

        function addItem(host, node, spec) {
            const index = items.length;
            const item = Object.assign({ node: node, label: null, again: null, adjust: null }, spec);
            items.push(item);
            kit.attr(node, 'type', 'button');
            kit.on(node, 'click', function () {
                at = index;
                press(item);
            }, session.signal);
            host.appendChild(node);
            return item;
        }

        function menuButton(host, text, spec) {
            const b = kit.el('button', 'sg-menu-item', text);
            return addItem(host, b, Object.assign({ label: text }, spec));
        }

        function listHost() {
            const ul = kit.el('ul', 'sg-menu-list');
            card.appendChild(ul);
            return function (text, spec) {
                const li = kit.el('li');
                ul.appendChild(li);
                return menuButton(li, text, spec);
            };
        }

        // ---- pages ------------------------------------------------------------------------------

        function mainPage() {
            const add = listHost();
            add(T.t('menu.resume'), { act: function () { cb.resume(); } });
            add(T.t('menu.save'), { act: function () { menu.open('save', { from: 'play' }); } });
            add(T.t('menu.load'), { act: function () { menu.open('load', { from: 'play' }); } });
            add(T.t('menu.settings'), { act: function () { menu.open('settings', { from: 'play' }); } });
            add(T.t('menu.help'), { act: function () { menu.open('help', { from: 'play' }); } });
            add(T.t('menu.restart'), { again: T.t('menu.restart_again'), act: function () { cb.restart(); } });
            add(T.t('menu.shelf'), { act: function () { cb.shelf(); } });
            card.appendChild(kit.el('p', 'sg-menu-hint', T.t('menu.hint')));
        }

        function slotsPage(kind) {
            const infos = typeof cb.slots === 'function' ? cb.slots() : [];
            const box = kit.el('div', 'sg-slots');
            card.appendChild(box);
            infos.forEach(function (info) {
                if (kind === 'save' && info.slot === 'auto') return;
                const b = kit.el('button', 'sg-slot');
                kit.attr(b, 'data-sg-slot', info.slot);
                const name = info.slot === 'auto' ? T.t('save.auto') : T.t('save.page', { n: info.slot });
                b.appendChild(kit.el('span', 'sg-slot-name', name));
                const what = info.status === 'ok' ? info.title : (info.status === 'damaged' ? T.t('save.damaged') : T.t('save.empty'));
                b.appendChild(kit.el('span', 'sg-slot-title', what));
                b.appendChild(kit.el('span', 'sg-slot-when', info.status === 'ok' ? kit.date(info.at, session.uiLocale) : ''));
                const inert = kind === 'load' && info.status !== 'ok';
                if (inert) kit.attr(b, 'aria-disabled', 'true');
                addItem(box, b, {
                    again: kind === 'save' && info.status !== 'empty' ? T.t('save.overwrite') : null,
                    act: function () {
                        if (inert) return;
                        if (kind === 'load') {
                            const res = cb.load(info.slot);
                            if (res && res.ok === false) {
                                msg = T.t(res.error === 'empty' ? 'save.empty' : 'save.damaged');
                                menu.open('load', { from: origin, keepMsg: true, at: at });
                            }
                            return;
                        }
                        const res = cb.save(info.slot);
                        msg = res && res.ok ? T.t('save.done', { n: info.slot }) : T.t(FAIL_KEYS[res && res.reason] || 'save.failed');
                        menu.open('save', { from: origin, keepMsg: true, at: at });
                    }
                });
            });
        }

        // opts.why: a text, draws the row disabled (change is never called). opts.enter: no buttons, Enter or a click acts.
        // opts.note: a line below an active row. Returns the index of the row among the items.
        function settingRow(host, key, label, valueText, change, opts) {
            const o = opts || {};
            const off = typeof o.why === 'string' && o.why !== '';
            const row = kit.el('div', 'sg-set-row' + (off ? ' sg-set-row--off' : '') + (o.enter ? ' sg-set-row--enter' : ''));
            kit.attr(row, 'data-sg-set', key);
            row.appendChild(kit.el('span', 'sg-set-label', label));
            let dec = null;
            let inc = null;
            if (!o.enter) {
                dec = kit.el('button', 'sg-set-dec', String.fromCodePoint(0x2212));
                row.appendChild(dec);
            }
            row.appendChild(kit.el('span', 'sg-set-value', valueText));
            if (!o.enter) {
                inc = kit.el('button', 'sg-set-inc', '+');
                const volume = VOLUMES.includes(key);
                kit.attr(dec, 'aria-label', label + ' · ' + dec.textContent + ' ' + T.t(volume ? 'set.decrease' : 'set.previous') + ' · ' + valueText);
                kit.attr(inc, 'aria-label', label + ' · ' + inc.textContent + ' ' + T.t(volume ? 'set.increase' : 'set.next') + ' · ' + valueText);
                row.appendChild(inc);
            }
            const line = off ? o.why : (typeof o.note === 'string' ? o.note : '');
            if (line) row.appendChild(kit.el('span', 'sg-set-why', line));
            host.appendChild(row);
            const index = items.length;
            if (off) {
                kit.attr(row, 'aria-disabled', 'true');
                kit.attr(row, 'tabindex', '0');
                [dec, inc].forEach(function (b) {
                    if (!b) return;
                    kit.attr(b, 'type', 'button');
                    kit.attr(b, 'disabled', true);
                    kit.attr(b, 'aria-disabled', 'true');
                });
                items.push({ node: row, label: null, again: null, adjust: null, act: function () {} });
                return index;
            }
            if (o.enter) {
                kit.attr(row, 'role', 'button');
                kit.attr(row, 'tabindex', '0');
                const entry = { node: row, label: null, again: null, adjust: null, act: change };
                items.push(entry);
                kit.on(row, 'click', function () {
                    at = index;
                    press(entry);
                }, session.signal);
                return index;
            }
            items.push({ node: row, label: null, again: null, adjust: change, dec: dec, act: function () { change(1); } });
            [[dec, -1], [inc, 1]].forEach(function (pair) {
                kit.attr(pair[0], 'type', 'button');
                kit.on(pair[0], 'click', function () {
                    at = index;
                    change(pair[1]);
                }, session.signal);
            });
            return index;
        }

        function settingsPage() {
            const s = typeof cb.settings === 'function' ? cb.settings() : SG.prefs.SETTINGS;
            const box = kit.el('div', 'sg-set');
            card.appendChild(box);
            const apply = function (patch) {
                cb.setSetting(patch);
                menu.open('settings', { from: origin, keepMsg: true, at: at });
            };
            VOLUMES.forEach(function (k) {
                settingRow(box, k, T.t('set.' + k), T.t('set.volume', { value: Math.round(s[k] * 100) }), function (d) {
                    const next = Math.round(Math.max(0, Math.min(1, s[k] + (d < 0 ? -VOLUME_STEP : VOLUME_STEP))) * 20) / 20;
                    const patch = {};
                    patch[k] = next;
                    apply(patch);
                });
            });
            settingRow(box, 'muted', T.t('set.mute'), s.muted ? T.t('set.off') : T.t('set.on'), function () { apply({ muted: !s.muted }); });
            settingRow(box, 'textSpeed', T.t('set.text_speed'), T.t('set.speed_' + s.textSpeed), function (d) {
                apply({ textSpeed: stepOf(SPEEDS, s.textSpeed, d) });
            });
            settingRow(box, 'motion', T.t('set.motion'), T.t('set.motion_' + s.motion), function (d) {
                apply({ motion: stepOf(MOTIONS, s.motion, d) });
            });
            // The AI rows follow the state of the AI client; without one (an old caller) they are drawn off: offline.
            const st = aiState();
            [['ai', 'ai'], ['narrator', 'narrator']].forEach(function (pair) {
                const reason = offReason(st, pair[0]);
                settingRow(box, pair[0], T.t('set.' + pair[0]), s[pair[1]] && !reason ? T.t('set.on') : T.t('set.off'), function () {
                    const patch = {};
                    patch[pair[1]] = !s[pair[1]];
                    apply(patch);
                }, reason ? { why: T.t('set.why.' + reason) } : null);
            });
            const fallback = !!(st && st.ai && st.ai.fallback);
            modelAt = settingRow(box, 'model', T.t('set.model'), modelName(st && st.ai ? st.ai.model : '', fallback), function () {
                menu.open('model', { from: origin });
            }, { enter: true, note: fallback ? T.t('model.fallback') : '' });
        }

        function aiState() {
            const st = typeof cb.ai === 'function' ? cb.ai() : null;
            return st && typeof st === 'object' ? st : null;
        }

        function offReason(st, side) {
            const part = st && st[side];
            if (part && part.available) return '';
            return part && WHY.indexOf(part.reason) >= 0 ? part.reason : 'offline';
        }

        // The name of a model comes from the server: a string, cut, shown with textContent only.
        function modelName(name, mainAnswers) {
            if (mainAnswers || typeof name !== 'string' || name === '') return T.t('set.model_main');
            return name.slice(0, NAME_MAX);
        }

        function whenDone(p, fn, allowSync) {
            if (p && typeof p.then === 'function') p.then(fn, function () { fn(null); });
            else if (allowSync) fn(p);
        }

        function modelOpen(token) {
            return opened && current === 'model' && token === modelToken;
        }

        function rebuildModel(pick) {
            menu.open('model', { keepMsg: true, keepDoc: true, pick: !!pick, at: at });
        }

        function modelEntry(box, spec, locked, token) {
            const b = kit.el('button', 'sg-model-entry' + (spec.current ? ' sg-model-entry--current' : '') + (locked ? ' sg-model-entry--off' : ''));
            kit.attr(b, 'data-sg-choice', spec.id);
            if (spec.choice.provider) {
                kit.attr(b, 'data-sg-provider', spec.choice.provider);
                kit.attr(b, 'data-sg-model', spec.choice.model);
            }
            if (spec.current) kit.attr(b, 'aria-current', 'true');
            if (locked) kit.attr(b, 'aria-disabled', 'true');
            b.appendChild(kit.el('span', 'sg-model-name', spec.name));
            if (spec.provider) b.appendChild(kit.el('span', 'sg-model-provider', spec.provider));
            const item = addItem(box, b, {
                act: function () {
                    if (locked || saving) return;
                    saving = true;
                    whenDone(typeof cb.setModel === 'function' ? cb.setModel(spec.choice) : null, function (res) {
                        saving = false;
                        if (!modelOpen(token)) return;
                        const ok = !!(res && res.ok);
                        msg = T.t(ok ? 'model.saved' : 'model.failed');
                        if (ok && res.value && typeof res.value === 'object') modelDoc = res.value;
                        rebuildModel();
                        if (typeof cb.refresh === 'function') {
                            whenDone(cb.refresh(), function () { if (modelOpen(token)) rebuildModel(); }, false);
                        }
                    }, true);
                }
            });
            return item;
        }

        function modelPage(data) {
            if (!data.keepDoc) {
                modelDoc = null;
                modelAsked = false;
                saving = false;
                modelToken += 1;
            }
            const token = modelToken;
            const st = aiState();
            const admin = !!(st && st.admin);
            const readonly = !!(st && st.readonly);
            const doc = modelDoc;
            const choice = doc && doc.choice && typeof doc.choice === 'object' ? doc.choice : null;
            const mainChosen = !choice || !choice.provider;
            const fallbackNow = doc ? !!doc.fallback : !!(st && st.ai && st.ai.fallback);
            const showMain = fallbackNow || (doc ? mainChosen : false);
            const raw = doc ? (choice ? choice.model : '') : (st && st.ai ? st.ai.model : '');
            card.appendChild(kit.el('p', 'sg-model-now', modelName(raw, showMain)));
            if (fallbackNow) card.appendChild(kit.el('p', 'sg-model-note', T.t('model.fallback')));
            if (!admin) {
                card.appendChild(kit.el('p', 'sg-model-note', T.t('model.admin')));
                return;
            }
            if (readonly) card.appendChild(kit.el('p', 'sg-model-note', T.t('model.readonly')));
            if (!doc) {
                if (modelAsked) return;
                modelAsked = true;
                whenDone(typeof cb.models === 'function' ? cb.models() : null, function (res) {
                    if (!modelOpen(token)) return;
                    if (res && res.ok && res.value && typeof res.value === 'object') modelDoc = res.value;
                    else msg = T.t('model.failed');
                    rebuildModel(true);
                }, false);
                return;
            }
            const box = kit.el('div', 'sg-models');
            kit.attr(box, 'role', 'group');
            card.appendChild(box);
            const main = doc.default && typeof doc.default.model === 'string' ? doc.default.model.slice(0, NAME_MAX) : '';
            const entries = [{ id: 'main', name: T.t('set.model_main'), provider: main, choice: { provider: '', model: '' }, current: mainChosen }];
            (Array.isArray(doc.providers) ? doc.providers : []).slice(0, MAX_PROVIDERS).forEach(function (p, pi) {
                if (!p || typeof p.id !== 'string' || p.id === '') return;
                const models = (Array.isArray(p.models) && p.models.length ? p.models : [p.model]).filter(function (m) { return typeof m === 'string' && m !== ''; });
                const label = typeof p.name === 'string' && p.name !== '' ? p.name.slice(0, NAME_MAX) : p.id.slice(0, NAME_MAX);
                models.slice(0, MAX_MODELS).forEach(function (m, mi) {
                    entries.push({
                        id: pi + '-' + mi, name: m.slice(0, NAME_MAX), provider: label, choice: { provider: p.id, model: m },
                        current: !mainChosen && choice.provider === p.id && choice.model === m
                    });
                });
            });
            let start = -1;
            entries.forEach(function (spec) {
                const item = modelEntry(box, spec, readonly, token);
                if (spec.current && start < 0) start = items.indexOf(item);
            });
            if (data.pick && start >= 0) at = start;
        }

        function helpPage() {
            const keys = typeof cb.help === 'function' ? cb.help() : [];
            keys.forEach(function (text) { card.appendChild(kit.el('p', 'sg-menu-line', text)); });
        }

        const TITLES = { main: 'menu.title', save: 'menu.save', load: 'menu.load', settings: 'set.title', help: 'menu.help', model: 'menu.model' };

        function build(page, data) {
            disarm();
            kit.clear(card);
            items = [];
            focused = null;
            current = page;
            const title = T.t(TITLES[page]);
            kit.attr(el, 'aria-label', title);
            card.appendChild(kit.el('h2', 'sg-menu-title', title));
            msgEl = kit.el('p', 'sg-menu-msg');
            kit.attr(msgEl, 'role', 'status');
            card.appendChild(msgEl);
            if (!(data && data.keepMsg)) msg = '';
            renderMsg();
            if (page === 'main') mainPage();
            else if (page === 'save' || page === 'load') slotsPage(page);
            else if (page === 'settings') settingsPage();
            else if (page === 'model') modelPage(data || {});
            else helpPage();
            if (page !== 'main') menuButton(card, T.t('menu.back'), { act: function () { menu.back(); } });
        }

        // A pointer or Tab focus moves the cursor, so the arrow keys continue from there.
        kit.on(el, 'focusin', function (ev) {
            focused = ev.target;
            for (let i = 0; i < items.length; i += 1) {
                if (items[i].node === ev.target || (items[i].node.contains && items[i].node.contains(ev.target))) { at = i; return; }
            }
        }, session.signal);

        function focusItem(increase) {
            at = Math.max(0, Math.min(items.length - 1, at));
            if (items[at]) {
                const target = items[at].node;
                const inner = items[at].adjust && target.querySelector ? target.querySelector(increase ? '.sg-set-inc' : '.sg-set-dec') : null;
                (inner || target).focus();
            }
        }

        const menu = {
            el: el,
            open: function (page, data) {
                const p = TITLES[page] ? page : 'main';
                const d = data || {};
                if (!opened) {
                    covered = Array.from(parent.children).filter(function (node) { return !node.inert; });
                    covered.forEach(function (node) { node.inert = true; });
                    parent.appendChild(el);
                    opened = true;
                }
                if (typeof d.from === 'string') origin = d.from;
                at = typeof d.at === 'number' ? d.at : 0;
                const increase = p === 'settings' && current === p && focused && focused.classList.contains('sg-set-inc');
                build(p, d);
                focusItem(increase);
            },
            close: function () {
                if (!opened) return;
                opened = false;
                disarm();
                if (el.parentNode) el.parentNode.removeChild(el);
                covered.forEach(function (node) { node.inert = false; });
                covered = [];
            },
            tab: function (target, reverse) {
                const controls = Array.from(card.querySelectorAll('button, [tabindex]')).filter(function (node) {
                    return node.tabIndex >= 0 && !node.disabled && !node.hidden;
                });
                if (!controls.length || target !== controls[reverse ? 0 : controls.length - 1]) return false;
                controls[reverse ? controls.length - 1 : 0].focus();
                return true;
            },
            isOpen: function () { return opened; },
            page: function () { return opened ? current : null; },
            move: function (d) {
                if (!items.length) return;
                disarm();
                at = (at + (d < 0 ? items.length - 1 : 1)) % items.length;
                focusItem();
            },
            adjust: function (d) {
                const item = items[at];
                if (item && item.adjust) item.adjust(d < 0 ? -1 : 1);
            },
            // Enter does what a click on the focused button does: on the minus button of a settings row it lowers the value.
            activate: function () {
                const item = items[at];
                if (!item) return;
                if (item.dec && focused === item.dec) item.adjust(-1);
                else press(item);
            },
            back: function () {
                if (!opened) return;
                if (current === 'model') menu.open('settings', { from: origin, at: modelAt });
                else if (current === 'main' || origin === 'shelf') cb.close();
                else menu.open('main', { from: origin });
            },
            // Builds the open settings or model page again (a refresh answer arrived), keeping the message and the cursor.
            rebuild: function () {
                if (!opened) return;
                if (current === 'settings') menu.open('settings', { keepMsg: true, at: at });
                else if (current === 'model') menu.open('model', { keepMsg: true, keepDoc: true, at: at });
            },
            dispose: function () {
                menu.close();
            }
        };
        return menu;
    }

    SG.uiMenu = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
