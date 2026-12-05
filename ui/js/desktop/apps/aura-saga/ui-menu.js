/* AuraSaga ui-menu: overlay menu: main, save, load, settings and help, with press-again arming for destructive actions. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const ARM_MS = 2500;
    const VOLUME_STEP = 0.1;
    const SPEEDS = ['slow', 'normal', 'fast', 'instant'];
    const MOTIONS = ['system', 'full', 'reduced'];
    const VOLUMES = ['music', 'ambience', 'sfx'];
    const FAIL_KEYS = { quota: 'save.quota', off: 'save.off', size: 'save.failed', slot: 'save.failed' };

    function stepOf(list, value, d) {
        const i = Math.max(0, list.indexOf(value));
        return list[(i + (d < 0 ? list.length - 1 : 1)) % list.length];
    }

    // handlers: close(), resume(), slots() -> [slotInfo of auto, 1, 2, 3], save(slot) -> { ok, reason },
    //   load(slot), restart(), shelf(), settings() -> settings, setSetting(patch), help() -> [keys]
    function create(parent, session, handlers) {
        const kit = SG.kit;
        const T = session.T;
        const cb = handlers || {};
        const el = kit.el('div', 'sg-menu');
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

        function settingRow(host, key, label, valueText, change) {
            const row = kit.el('div', 'sg-set-row');
            kit.attr(row, 'data-sg-set', key);
            row.appendChild(kit.el('span', 'sg-set-label', label));
            const dec = kit.el('button', 'sg-set-dec', String.fromCodePoint(0x2212));
            const val = kit.el('span', 'sg-set-value', valueText);
            const inc = kit.el('button', 'sg-set-inc', '+');
            row.appendChild(dec);
            row.appendChild(val);
            row.appendChild(inc);
            host.appendChild(row);
            const index = items.length;
            const item = { node: row, label: null, again: null, adjust: change, dec: dec, act: function () { change(1); } };
            items.push(item);
            [[dec, -1], [inc, 1]].forEach(function (pair) {
                kit.attr(pair[0], 'type', 'button');
                kit.on(pair[0], 'click', function () {
                    at = index;
                    change(pair[1]);
                }, session.signal);
            });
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
        }

        function helpPage() {
            const keys = typeof cb.help === 'function' ? cb.help() : [];
            keys.forEach(function (text) { card.appendChild(kit.el('p', 'sg-menu-line', text)); });
        }

        const TITLES = { main: 'menu.title', save: 'menu.save', load: 'menu.load', settings: 'set.title', help: 'menu.help' };

        function build(page, data) {
            disarm();
            kit.clear(card);
            items = [];
            focused = null;
            current = page;
            card.appendChild(kit.el('h2', 'sg-menu-title', T.t(TITLES[page])));
            msgEl = kit.el('p', 'sg-menu-msg');
            kit.attr(msgEl, 'role', 'status');
            card.appendChild(msgEl);
            if (!(data && data.keepMsg)) msg = '';
            renderMsg();
            if (page === 'main') mainPage();
            else if (page === 'save' || page === 'load') slotsPage(page);
            else if (page === 'settings') settingsPage();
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

        function focusItem() {
            at = Math.max(0, Math.min(items.length - 1, at));
            if (items[at]) {
                const target = items[at].node;
                const inner = items[at].adjust && target.querySelector ? target.querySelector('button') : null;
                (inner || target).focus();
            }
        }

        const menu = {
            el: el,
            open: function (page, data) {
                const p = TITLES[page] ? page : 'main';
                const d = data || {};
                if (!opened) {
                    parent.appendChild(el);
                    opened = true;
                }
                if (typeof d.from === 'string') origin = d.from;
                at = typeof d.at === 'number' ? d.at : 0;
                build(p, d);
                focusItem();
            },
            close: function () {
                if (!opened) return;
                opened = false;
                disarm();
                if (el.parentNode) el.parentNode.removeChild(el);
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
                if (current === 'main' || origin === 'shelf') cb.close();
                else menu.open('main', { from: origin });
            },
            dispose: function () {
                menu.close();
            }
        };
        return menu;
    }

    SG.uiMenu = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
