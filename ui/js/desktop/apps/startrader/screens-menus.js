/* StarTrader screens-menus: the overlay screens load/save, settings, help and pause. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const TOPICS = ['start', 'controls', 'trading', 'flight', 'life', 'law', 'money', 'careers'];
    const PARAGRAPHS = { start: 4, controls: 3, trading: 5, flight: 5, life: 5, law: 4, money: 6, careers: 4 };
    const QUALITIES = ['auto', 'low', 'medium', 'high', 'ultra'];
    const SLOT_ORDER = ['auto', '1', '2', '3'];

    // Static design table, used when ST.input does not publish BINDINGS.
    const STATIC_ACTIONS = ['next_step', 'target_next', 'target_nearest', 'target_cycle', 'hail', 'dock', 'jump', 'autopilot', 'cruise', 'map', 'view',
        'board', 'pause', 'warp', 'zoom_in', 'zoom_out', 'status', 'help', 'cloak', 'pulse', 'sos'];
    const STATIC_BINDINGS = {
        target_next: ['KeyR'], target_nearest: ['KeyT'], target_cycle: ['Tab'], hail: ['KeyH'], dock: ['KeyL'], jump: ['KeyJ'],
        autopilot: ['KeyP'], cruise: ['KeyC'], map: ['KeyM'], view: ['KeyV'], board: ['KeyB'], pause: ['Escape'], warp: ['KeyX'],
        zoom_in: ['Equal', 'NumpadAdd'], zoom_out: ['Minus', 'NumpadSubtract'], status: ['KeyI'], help: ['F1'], cloak: ['KeyK'], pulse: ['KeyQ'], sos: ['KeyG'],
        next_step: ['Enter', 'NumpadEnter']
    };
    const STATIC_CONTINUOUS = {
        thrust_up: ['KeyW', 'ArrowUp'], thrust_down: ['KeyS', 'ArrowDown'], turn_left: ['KeyA', 'ArrowLeft'],
        turn_right: ['KeyD', 'ArrowRight'], fire: ['Space'], fire2: ['KeyF'], boost: ['ShiftLeft', 'ShiftRight']
    };

    const kitScope = function () { return ST.screensF1.scope(); };

    // ---- pure -----------------------------------------------------------------------------------------------------------

    // 'KeyW' -> 'W', 'ArrowUp' -> arrow glyph; Space, Tab, Escape, Shift and Enter return a text key for the caller to resolve.
    function keyLabel(code) {
        const c = String(code == null ? '' : code);
        let m = /^Key([A-Z])$/.exec(c);
        if (m) return m[1];
        m = /^Digit(\d)$/.exec(c);
        if (m) return m[1];
        if (/^F\d{1,2}$/.test(c)) return c;
        m = /^Numpad(.+)$/.exec(c);
        if (m) {
            const map = { Add: '+', Subtract: '−', Multiply: '×', Divide: '÷', Enter: 'startrader.help.keyEnter', Decimal: '.' };
            return 'startrader.help.keyNum|' + (map[m[1]] || m[1]);
        }
        const table = {
            ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
            Space: 'startrader.help.keySpace', Tab: 'startrader.help.keyTab', Escape: 'startrader.help.keyEsc',
            ShiftLeft: 'startrader.help.keyShift', ShiftRight: 'startrader.help.keyShift', Enter: 'startrader.help.keyEnter',
            Equal: '+', Minus: '−', Comma: ',', Period: '.', Slash: '/', Backspace: '⌫'
        };
        return Object.prototype.hasOwnProperty.call(table, c) ? table[c] : c;
    }

    // ---- shared overlay frame ---------------------------------------------------------------------------------------------

    function focusables(node) {
        return Array.prototype.slice.call(node.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled])'))
            .filter(function (n) { return !n.hidden && n.tabIndex !== -1; });
    }

    function shell(ctx, name, titleKey, extraClass) {
        const kit = ctx.kit;
        const sc = kitScope();
        const panel = kit.panel({ titleKey: titleKey, className: ['stt-ov__panel', extraClass] });
        const close = kit.iconButton({
            icon: { glyph: '✕' }, labelKey: 'startrader.ui.close', onClick: function () { ctx.actions.closeOverlay(); }
        });
        panel.head.appendChild(close);
        const scrim = ctx.el('div', {
            className: 'stt-ov__scrim', on: { click: function () { ctx.actions.closeOverlay(); } }
        });
        const rootEl = ctx.el('div', {
            className: ['stt-overlay', 'stt-ov', 'stt-ov--' + name],
            attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': ctx.t(titleKey) }
        }, [scrim, panel.root]);
        const api = { root: rootEl, panel: panel, sc: sc, onKey: null };

        function key(ev) {
            if (ev.sttHandled) return true;
            if (ev.key === 'Escape' && !(kit.modalOpen && kit.modalOpen())) {
                ev.sttHandled = true;
                ev.preventDefault();
                ctx.actions.closeOverlay();
                return true;
            }
            if (ev.key === 'Tab') {
                const f = focusables(rootEl);
                if (!f.length) return false;
                const at = root.document ? root.document.activeElement : null;
                const first = f[0];
                const last = f[f.length - 1];
                if (ev.shiftKey && (at === first || !rootEl.contains(at))) { ev.sttHandled = true; ev.preventDefault(); last.focus(); return true; }
                if (!ev.shiftKey && (at === last || !rootEl.contains(at))) { ev.sttHandled = true; ev.preventDefault(); first.focus(); return true; }
                return false;
            }
            if (typeof api.onKey === 'function') return api.onKey(ev) === true;
            return false;
        }
        rootEl.addEventListener('keydown', function (ev) { key(ev); if (ev.sttHandled) ev.stopPropagation(); }, { signal: ctx.signal });
        api.key = key;
        api.dispose = function () { sc.dispose(); if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl); };
        return api;
    }

    function focusLater(sh, pick) {
        const go = function () { const n = pick(); if (n && typeof n.focus === 'function') n.focus(); };
        sh.sc.later(go, 0);
        go();
    }

    // ---- load / save ------------------------------------------------------------------------------------------------------

    function createLoad(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const sh = shell(ctx, 'load', 'startrader.slots.loadTitle', 'stt-ov__panel--wide');
        const list = el('div', { className: 'stt-slots stt-scroll' });
        sh.panel.body.appendChild(list);
        let mode = 'load';
        let visible = false;
        let lastSig = '';
        const rowNodes = {};

        function localeTag() {
            const app = sh.root.closest ? sh.root.closest('.stt-app') : null;
            return (app && app.lang) || undefined;
        }

        function savedText(at) {
            if (!at) return '';
            try {
                return new Date(at).toLocaleString(localeTag(),
                    { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
            } catch (e) { return ''; }
        }

        function slotLabel(slot) {
            return slot === 'auto' ? t('startrader.slots.auto') : ctx.fill('startrader.slots.slot', { n: Number(slot) });
        }

        function done(ok, closeAfter) {
            if (ok && closeAfter) ctx.actions.closeOverlay(); else render();
        }

        function doLoad(s) {
            let ok = false;
            try { ok = ctx.actions.loadSlot(s.slot) === true; } catch (e) { ok = false; }
            done(ok, true);
        }

        function doSave(s) {
            const run = function () {
                let ok = false;
                try { ok = ctx.actions.saveSlot(s.slot) === true; } catch (e) { ok = false; }
                done(ok, true);
            };
            if (!s.exists) { run(); return; }
            kit.confirm({
                titleKey: 'startrader.slots.overwriteTitle', danger: true,
                message: s.broken
                    ? { key: 'startrader.slots.overwriteBroken', params: { slot: slotLabel(s.slot) } }
                    : { key: 'startrader.slots.overwrite', params: { name: s.name || '' } }
            }).then(function (yes) { if (yes) run(); });
        }

        function doDelete(s) {
            Promise.resolve(ctx.actions.deleteSlot(s.slot)).catch(function () { return false; }).then(function () { render(); });
        }

        function row(s) {
            const auto = s.slot === 'auto';
            const info = [];
            const buttons = [];
            if (s.exists && s.broken) {
                // a slot that holds text nobody can read: shown as damaged (never as empty), with a way to delete it
                info.push(el('p', { className: 'stt-slot__name', text: t('startrader.slots.broken') }));
                info.push(el('p', { className: 'stt-slot__meta', text: ctx.fill('startrader.slots.brokenHint', { slot: slotLabel(s.slot) }) }));
            } else if (s.exists) {
                let hull = '';
                try { hull = s.hull ? t(ST.hulls.nameKey(s.hull)) : ''; } catch (e) { hull = String(s.hull || ''); }
                const where = ST.screensF1.slotWhere(s);
                info.push(el('p', { className: 'stt-slot__name', text: s.name || '' }));
                info.push(el('p', { className: 'stt-slot__meta', text: [hull, where].filter(Boolean).join(' · ') }));
                info.push(el('p', { className: 'stt-slot__meta stt-num' }, [
                    kit.creditsEl(s.credits), ' · ' + ctx.fmt.date(s.day), s.savedAt ? ' · ' + savedText(s.savedAt) : null
                ]));
            } else info.push(el('p', { className: 'stt-slot__empty', text: t('startrader.slots.empty') }));
            if (mode === 'load') {
                if (s.exists && !s.broken) buttons.push(kit.button({ labelKey: 'startrader.slots.load', kind: 'primary', size: 'sm', onClick: function () { doLoad(s); } }));
                if (s.exists) buttons.push(kit.button({ labelKey: 'startrader.slots.deleteBtn', kind: 'danger', size: 'sm', onClick: function () { doDelete(s); } }));
            } else if (!auto) {
                buttons.push(kit.button({ labelKey: 'startrader.slots.save', kind: 'primary', size: 'sm', onClick: function () { doSave(s); } }));
                if (s.exists) buttons.push(kit.button({ labelKey: 'startrader.slots.deleteBtn', kind: 'danger', size: 'sm', onClick: function () { doDelete(s); } }));
            }
            return el('article', { className: ['stt-slot', s.exists ? 'stt-is-filled' : 'stt-is-empty', s.broken ? 'stt-is-broken' : null], data: { slot: s.slot } }, [
                el('div', { className: 'stt-slot__tag stt-num', text: slotLabel(s.slot) }),
                el('div', { className: 'stt-slot__info' }, info),
                el('div', { className: 'stt-slot__actions' }, buttons)
            ]);
        }

        function render() {
            let slots = [];
            try { slots = ctx.actions.slots() || []; } catch (e) { slots = []; }
            const bySlot = {};
            slots.forEach(function (s) { if (s) bySlot[String(s.slot)] = s; });
            // a refresh with nothing new keeps the rows (a press that began on a button must end on it)
            let sig = '';
            try { sig = mode + '|' + localeTag() + '|' + JSON.stringify(slots); } catch (e) { sig = ''; }
            if (!sig || sig !== lastSig) {
                lastSig = sig;
                // row by row: a row whose slot did not change keeps its node (and its buttons)
                const ids = SLOT_ORDER.filter(function (id) { return bySlot[id] || id !== 'auto'; });
                const mark = mode + '|' + localeTag() + '|';
                const rows = ids.map(function (id) {
                    const s = bySlot[id] || { slot: id, exists: false };
                    let rs = '';
                    try { rs = mark + JSON.stringify(s); } catch (e) { rs = ''; }
                    const old = rowNodes[id];
                    if (rs && old && old.sig === rs) return old.node;
                    const node = row(s);
                    rowNodes[id] = { sig: rs, node: node };
                    return node;
                });
                Object.keys(rowNodes).forEach(function (id) { if (ids.indexOf(id) < 0) delete rowNodes[id]; });
                if (rows.length === list.children.length) {
                    rows.forEach(function (n, i) { const cur = list.children[i]; if (cur !== n) { list.insertBefore(n, cur); list.removeChild(cur); } });
                } else list.replaceChildren.apply(list, rows);
            }
            sh.panel.setTitle(mode === 'save' ? 'startrader.slots.saveTitle' : 'startrader.slots.loadTitle');
            sh.root.setAttribute('aria-label', t(mode === 'save' ? 'startrader.slots.saveTitle' : 'startrader.slots.loadTitle'));
        }

        sh.sc.track(ctx.onRefresh(function () { if (visible) render(); }));
        return {
            root: sh.root,
            show: function (params) {
                mode = params && params.mode === 'save' ? 'save' : 'load';
                visible = true;
                sh.root.hidden = false;
                render();
                focusLater(sh, function () { return list.querySelector('button:not([disabled])') || sh.panel.head.querySelector('button'); });
            },
            hide: function () { visible = false; lastSig = ''; sh.root.hidden = true; },
            refresh: function () { if (visible) render(); },
            key: sh.key,
            dispose: sh.dispose
        };
    }

    // ---- settings ---------------------------------------------------------------------------------------------------------

    function createSettings(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const sh = shell(ctx, 'settings', 'startrader.settings.title');
        const S = function () { return ctx.settings || {}; };
        const set = function (k, v) { ctx.setSetting(k, v); };

        const music = kit.slider({ value: S().music, labelKey: 'startrader.settings.music', step: 0.05, onChange: function (v) { set('music', v); } });
        const sfx = kit.slider({ value: S().sfx, labelKey: 'startrader.settings.sfx', step: 0.05, onChange: function (v) { set('sfx', v); } });
        const muted = kit.toggle({ value: !!S().muted, labelKey: 'startrader.settings.muted', onChange: function (v) { set('muted', v); } });
        const viewOptions = [{ value: '3d', labelKey: 'startrader.settings.view.3d' }, { value: '2d', labelKey: 'startrader.settings.view.2d' }];
        const view = kit.segmented({
            value: S().view || '3d', labelKey: 'startrader.settings.view', options: viewOptions,
            onChange: function (v) { set('view', v); }
        });
        const viewNote = el('p', { className: 'stt-set__hint stt-set__viewnote', attrs: { role: 'note' } });
        viewNote.hidden = true;
        const quality = kit.select({
            value: S().quality || 'auto', labelKey: 'startrader.settings.quality',
            options: QUALITIES.map(function (q) { return { value: q, labelKey: 'startrader.settings.quality.' + q }; }),
            onChange: function (v) { set('quality', v); }
        });
        const reduced = kit.toggle({ value: !!S().reducedMotion, labelKey: 'startrader.settings.reducedMotion', onChange: function (v) { set('reducedMotion', v); } });
        const grain = kit.toggle({ value: S().grain !== false, labelKey: 'startrader.settings.grain', onChange: function (v) { set('grain', v); } });
        const controls = kit.segmented({
            value: S().controls || 'keys', labelKey: 'startrader.settings.controls',
            options: [{ value: 'keys', labelKey: 'startrader.settings.controls.keys' }, { value: 'mouse', labelKey: 'startrader.settings.controls.mouse' }],
            onChange: function (v) { set('controls', v); }
        });
        const textSize = kit.segmented({
            value: S().textSize || 'normal', labelKey: 'startrader.settings.textSize',
            options: ['normal', 'large', 'xlarge'].map(function (z) { return { value: z, labelKey: 'startrader.settings.textSize.' + z }; }),
            onChange: function (v) { set('textSize', v); }
        });
        const guide = kit.toggle({ value: S().guideNew !== false, labelKey: 'startrader.guide.setting', onChange: function (v) { set('guideNew', v); } });
        const pick = (key, values) => kit.segmented({
            labelKey: 'startrader.settings.' + key, value: S()[key] || values[0], options: values.map(function (v) { return { value: v, labelKey: 'startrader.settings.' + key + '.' + v }; }),
            onChange: function (v) { set(key, v); }
        });
        const musicMode = pick('musicMode', ['recorded', 'synth']);
        const aimAssist = pick('aimAssist', ['auto', 'on', 'off']);
        const aimHint = el('p', { className: 'stt-set__hint', text: t('startrader.settings.aimAssistHint') });
        const guideHint = el('p', { className: 'stt-set__hint', text: t('startrader.guide.settingHint') });
        const musicLine = el('p', { className: 'stt-set__music', attrs: { role: 'status' } });
        const musicHint = el('p', { className: 'stt-set__hint' });

        function group(titleKey, nodes) {
            return el('section', { className: 'stt-set__group' }, [
                el('h3', { className: 'stt-label stt-set__title', text: t(titleKey) }), nodes
            ]);
        }

        sh.panel.body.appendChild(el('div', { className: 'stt-set stt-scroll' }, [
            group('startrader.settings.groupAudio', [
                el('div', { className: 'stt-set__row' }, [music.root, muted.root]),
                sfx.root, musicMode.root, musicLine, musicHint
            ]),
            group('startrader.settings.groupDisplay', [
                el('div', { className: 'stt-set__row' }, [view.root, quality.root]),
                viewNote,
                el('div', { className: 'stt-set__row' }, [reduced.root, grain.root]),
                textSize.root
            ]),
            group('startrader.settings.groupPlay', [controls.root, aimAssist.root, aimHint, guide.root, guideHint])
        ]));

        function paintMusic() {
            let st = null;
            try { st = ctx.actions.music(); } catch (e) { st = null; }
            const states = ST.music && ST.music.STATES ? ST.music.STATES : [];
            const id = st && states.indexOf(st.state) >= 0 ? st.state : 'idle';
            musicLine.textContent = ctx.fill('startrader.settings.musicLine', { state: t('startrader.settings.musicState.' + id) });
            musicHint.textContent = id === 'blocked' ? t('startrader.settings.musicUnlock') : '';
            musicHint.hidden = id !== 'blocked';
        }

        // When this device cannot run the 3D view, the settings say why and the 3D choice cannot be picked.
        function paintView(s) {
            let pr = null;
            try { pr = ST.view3d && typeof ST.view3d.probe === 'function' ? ST.view3d.probe() : null; } catch (e) { pr = null; }
            const blocked = !!pr && pr.ok === false;
            viewOptions[0].disabled = blocked;
            view.set(blocked ? '2d' : (s.view || '3d'));
            viewNote.hidden = !blocked;
            viewNote.textContent = blocked ? t(pr.reason === 'software' ? 'startrader.view3d.unavailable.software' : 'startrader.view3d.unavailable.webgl2') : '';
        }

        function paint() {
            const s = S();
            music.set(s.music);
            sfx.set(s.sfx);
            muted.set(!!s.muted);
            paintView(s);
            quality.set(s.quality || 'auto');
            reduced.set(!!s.reducedMotion);
            grain.set(s.grain !== false);
            controls.set(s.controls || 'keys');
            textSize.set(s.textSize || 'normal');
            guide.set(s.guideNew !== false);
            musicMode.set(s.musicMode || 'recorded');
            aimAssist.set(s.aimAssist || 'auto');
            paintMusic();
        }

        return {
            root: sh.root,
            show: function () {
                sh.root.hidden = false;
                paint();
                focusLater(sh, function () { return music.root.querySelector('input'); });
            },
            hide: function () { sh.root.hidden = true; },
            refresh: paint,
            key: sh.key,
            dispose: sh.dispose
        };
    }

    // ---- help -------------------------------------------------------------------------------------------------------------

    function createHelp(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const sh = shell(ctx, 'help', 'startrader.help.title', 'stt-ov__panel--wide');
        let topic = 'start';
        const body = el('div', { className: 'stt-help__body stt-scroll', attrs: { role: 'tabpanel' } });
        const tabs = kit.tabs({
            items: TOPICS.map(function (id) { return { id: id, labelKey: 'startrader.help.' + id + '.title' }; }),
            value: topic, onChange: function (id) { topic = id; render(); }
        });
        sh.panel.body.appendChild(el('div', { className: 'stt-help' }, [tabs.root, body]));

        // the fade at the lower edge shows only while the topic goes on below
        function updateMore() {
            body.classList.toggle('stt-is-more', body.scrollHeight - body.clientHeight - body.scrollTop > 2);
        }
        body.addEventListener('scroll', updateMore, { signal: ctx.signal, passive: true });
        const watcher = typeof root.ResizeObserver === 'function' ? new root.ResizeObserver(updateMore) : null;
        if (watcher) watcher.observe(body);

        function labelText(code) {
            const l = keyLabel(code);
            if (l.indexOf('startrader.help.keyNum|') === 0) {
                let k = l.slice('startrader.help.keyNum|'.length);
                if (k.indexOf('startrader.') === 0) k = t(k);
                return ctx.fill('startrader.help.keyNum', { k: k });
            }
            return l.indexOf('startrader.') === 0 ? t(l) : l;
        }

        function keysTable() {
            const input = ST.input || {};
            const actions = Array.isArray(input.ACTIONS) && input.BINDINGS ? input.ACTIONS : STATIC_ACTIONS;
            const bindings = input.BINDINGS || STATIC_BINDINGS;
            const continuous = input.CONTINUOUS || STATIC_CONTINUOUS;
            const rows = [];
            function add(id, codes) {
                if (!Array.isArray(codes) || !codes.length) return;
                const caps = [];
                const seen = [];
                codes.forEach(function (code) {
                    const label = labelText(code);
                    if (seen.indexOf(label) >= 0) return;
                    if (seen.length) caps.push(el('span', { className: 'stt-keys__sep', text: ' / ' }));
                    seen.push(label);
                    caps.push(kit.hotkey(label));
                });
                rows.push(el('div', { className: 'stt-keys__row' }, [
                    el('span', { className: 'stt-keys__label', text: t('startrader.help.key.' + id) }),
                    el('span', { className: 'stt-keys__caps' }, caps)
                ]));
            }
            // the key a beginner needs most stands first
            add('next_step', bindings.next_step);
            actions.forEach(function (id) {
                if (id !== 'next_step') add(id, id === 'pulse' ? bindings[id].concat('LT + R3') : bindings[id]);
            });
            Object.keys(continuous).forEach(function (id) { add(id, continuous[id]); });
            return el('div', { className: 'stt-keys' }, rows);
        }

        let drawn = '';
        function render(force) {
            const app = sh.root.closest ? sh.root.closest('.stt-app') : null;
            const sig = topic + '|' + ((app && app.lang) || '');
            // a refresh of the topic that is already shown leaves the nodes and the scroll position alone
            if (force !== true && sig === drawn) { updateMore(); return; }
            drawn = sig;
            const nodes = [];
            if (topic === 'controls') nodes.push(keysTable());
            for (let n = 1; n <= PARAGRAPHS[topic]; n++) {
                nodes.push(el('p', { className: 'stt-help__p', text: t('startrader.help.' + topic + '.p' + n) }));
            }
            body.replaceChildren.apply(body, nodes);
            body.scrollTop = 0;
            tabs.set(topic);
            updateMore();
        }

        return {
            root: sh.root,
            show: function (params) {
                const want = params && params.topic;
                topic = TOPICS.indexOf(want) >= 0 ? want : (TOPICS.indexOf(topic) >= 0 ? topic : 'start');
                sh.root.hidden = false;
                render(true);
                focusLater(sh, function () { return tabs.root.querySelector('[aria-selected="true"]'); });
            },
            hide: function () { sh.root.hidden = true; },
            refresh: function () { render(); },
            key: sh.key,
            dispose: function () { if (watcher) watcher.disconnect(); sh.dispose(); }
        };
    }

    // ---- pause ------------------------------------------------------------------------------------------------------------

    function createPause(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const sh = shell(ctx, 'pause', 'startrader.pause.title');
        const menu = el('nav', { className: 'stt-pause__menu', attrs: { 'aria-label': ctx.t('startrader.pause.title') } });
        sh.panel.body.appendChild(menu);
        let buttons = [];

        function can(name) {
            try { return ctx.actions[name]() === true; } catch (e) { return false; }
        }

        // the buttons are made once; a refresh only adds, removes or moves what really differs
        const made = {};
        function btn(id, spec) {
            if (!made[id]) made[id] = kit.button(spec);
            return made[id];
        }

        // A row that is closed stays in the menu, looks locked and says why (a note in the row, and the click says it too).
        function reasonOf(name) {
            try { return typeof ctx.actions[name] === 'function' ? String(ctx.actions[name]() || '') : ''; } catch (e) { return ''; }
        }

        function gate(b, reasonKey) {
            if (!b.stWhy) {
                b.stWhy = el('span', { className: 'stt-pause__why' });
                b.appendChild(b.stWhy);
            }
            b.stReason = reasonKey;
            b.classList.toggle('stt-is-disabled', !!reasonKey);
            if (reasonKey) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
            b.stWhy.textContent = reasonKey ? ctx.t(reasonKey) : '';
            b.stWhy.hidden = !reasonKey;
            return b;
        }

        function open(b, overlay, params) {
            if (b.stReason) {
                kit.toast({ key: b.stReason, params: {} }, 'warn');
                return;
            }
            ctx.actions.openOverlay(overlay, params);
        }

        function build() {
            const A = ctx.actions;
            const list = [];
            list.push(btn('resume', { labelKey: 'startrader.pause.resume', kind: 'primary', size: 'lg', onClick: function () { A.closeOverlay(); } }));
            const saveBtn = btn('save', { labelKey: 'startrader.pause.save', size: 'lg', onClick: function () { open(saveBtn, 'save', { mode: 'save' }); } });
            const loadBtn = btn('load', { labelKey: 'startrader.pause.load', size: 'lg', onClick: function () { open(loadBtn, 'load', { mode: 'load' }); } });
            list.push(gate(saveBtn, can('canSave') ? '' : (reasonOf('saveBlock') || 'startrader.pause.noSaveFlight')));
            list.push(gate(loadBtn, can('canLoad') ? '' : (reasonOf('loadBlock') || 'startrader.pause.noLoadHard')));
            list.push(btn('settings', { labelKey: 'startrader.title.settings', size: 'lg', onClick: function () { A.openOverlay('settings'); } }));
            list.push(btn('help', { labelKey: 'startrader.title.help', size: 'lg', onClick: function () { A.openOverlay('help'); } }));
            list.push(btn('quit', { labelKey: 'startrader.pause.quit', kind: 'danger', size: 'lg', onClick: function () { A.quitToTitle(); } }));
            buttons = list;
            Array.prototype.slice.call(menu.children).forEach(function (c) { if (list.indexOf(c) < 0) menu.removeChild(c); });
            list.forEach(function (b, i) { if (menu.children[i] !== b) menu.insertBefore(b, menu.children[i] || null); });
        }

        sh.onKey = function (ev) {
            if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return false;
            const at = buttons.indexOf(root.document ? root.document.activeElement : null);
            const next = ev.key === 'ArrowDown' ? (at + 1) % buttons.length : (at <= 0 ? buttons.length - 1 : at - 1);
            ev.sttHandled = true;
            ev.preventDefault();
            buttons[next].focus();
            return true;
        };

        return {
            root: sh.root,
            show: function () {
                sh.root.hidden = false;
                build();
                focusLater(sh, function () { return buttons[0]; });
            },
            hide: function () { sh.root.hidden = true; },
            refresh: build,
            key: sh.key,
            dispose: sh.dispose
        };
    }

    ST.screens.load = { create: createLoad };
    ST.screens.settings = { create: createSettings };
    ST.screens.help = { create: createHelp, keyLabel: keyLabel, TOPICS: TOPICS, PARAGRAPHS: PARAGRAPHS };
    ST.screens.pause = { create: createPause };
})(typeof window !== 'undefined' ? window : globalThis);
