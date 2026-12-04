/* StarTrader screens-title: the title screen and the new career screen (full-bleed screens in the screen layer). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const SCENARIOS = ['trader', 'smuggler', 'hunter', 'pirate'];
    const FALLBACK_HULLS = { trader: 'sparrow', smuggler: 'drifter', hunter: 'wasp', pirate: 'corsair' };
    const DIFFICULTIES = ['easy', 'normal', 'hard'];
    const NAME_MAX = 24;
    const SEED_MAX = 40;
    const SEED_OK = /^[A-Za-z0-9 _-]*$/;

    // ---- shared helpers for the F1 screens (also used by screens-menus.js) ----------------------------------------------

    function scope() {
        const timers = new Set();
        const unsubs = [];
        const api = {
            later: function (fn, ms) {
                const id = root.setTimeout(function () { timers.delete(id); fn(); }, ms);
                timers.add(id);
                return id;
            },
            cancel: function (id) { if (id != null) { root.clearTimeout(id); timers.delete(id); } },
            clearTimers: function () { timers.forEach(function (id) { root.clearTimeout(id); }); timers.clear(); },
            track: function (unsub) { if (typeof unsub === 'function') unsubs.push(unsub); return unsub; },
            dispose: function () {
                api.clearTimers();
                unsubs.splice(0).forEach(function (u) { try { u(); } catch (e) { /* already gone */ } });
            }
        };
        return api;
    }

    // An <img> for one art sheet that fills in its source as soon as the atlas is ready.
    function artImg(ctx, sc, id, className) {
        const img = ctx.el('img', { className: className, attrs: { alt: '', draggable: 'false', decoding: 'async' } });
        img.hidden = true;
        function sync() {
            const u = ST.art && typeof ST.art.url === 'function' ? ST.art.url(id) : null;
            if (u && img.getAttribute('src') !== u) img.setAttribute('src', u);
            if (u) img.hidden = false;
        }
        img.addEventListener('error', function () { img.hidden = true; }, { signal: ctx.signal });
        if (ST.art && typeof ST.art.onChange === 'function') sc.track(ST.art.onChange(sync));
        sync();
        return img;
    }

    function enabledSlots(ctx) {
        const list = ctx.actions && typeof ctx.actions.slots === 'function' ? ctx.actions.slots() : [];
        return Array.isArray(list) ? list.filter(function (s) { return s && s.exists; }) : [];
    }

    // The slot that continueGame would pick: settings.lastSlot when it exists, else the newest savedAt.
    // A damaged slot (one that exists but cannot be read) is never picked.
    function continueSlot(all, lastSlot) {
        const slots = (all || []).filter(function (s) { return s && !s.broken; });
        const last = slots.find(function (s) { return String(s.slot) === String(lastSlot); });
        if (last) return last;
        let best = null;
        slots.forEach(function (s) {
            if (!best || (Number(s.savedAt) || 0) > (Number(best.savedAt) || 0)) best = s;
        });
        return best;
    }

    function slotWhere(s) { return s.dockName || s.systemName || ''; }

    // At most eight characters of a build hash; a short stamp (a version number) is shown as it is.
    function buildStamp(v) {
        const s = v == null ? '' : String(v).trim();
        return s.length > 8 ? s.slice(0, 8) : s;
    }

    ST.screensF1 = { scope: scope, artImg: artImg, continueSlot: continueSlot, slotWhere: slotWhere, buildStamp: buildStamp };

    // ---- title ----------------------------------------------------------------------------------------------------------

    function createTitle(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const sc = scope();
        let focusTimer = null;
        let buttons = [];

        const bg = artImg(ctx, sc, 'key-title', 'stt-backdrop__img');
        const logoImg = artImg(ctx, sc, 'logo', 'stt-title__logo-img');
        logoImg.setAttribute('alt', t('startrader.title.name'));
        const logo = el('h1', { className: 'stt-title__logo' }, [
            logoImg, el('span', { className: 'stt-title__wordmark stt-h1', text: t('startrader.title.name') })
        ]);
        const menu = el('nav', { className: 'stt-title__menu', attrs: { 'aria-label': t('startrader.title.name') } });
        const chip = kit.button({
            labelKey: 'startrader.title.musicBlocked', kind: 'ghost', size: 'sm', icon: { glyph: '♪' }, silent: true,
            onClick: unlockMusic
        });
        const brokenNote = el('p', { className: 'stt-title__note', text: t('startrader.title.brokenSave'), attrs: { role: 'status' } });
        brokenNote.hidden = true;
        chip.classList.add('stt-title__music');
        chip.hidden = true;
        const version = el('p', {
            className: 'stt-title__version stt-num',
            text: ctx.fill('startrader.title.version', { version: ST.VERSION || 1, build: buildStamp(root.BUILD_VERSION) || t('startrader.title.devBuild') })
        });
        const rootEl = el('section', { className: ['stt-screen', 'stt-title'], attrs: { 'aria-label': t('startrader.title.name') } }, [
            el('div', { className: 'stt-backdrop', data: { kind: 'title' } }, bg),
            el('div', { className: 'stt-title__scrim' }),
            el('div', { className: 'stt-title__col' }, [
                logo,
                el('p', { className: 'stt-title__tagline stt-label', text: t('startrader.title.tagline') }),
                el('div', { className: 'stt-stripe stt-title__stripe', attrs: { 'aria-hidden': 'true' } }),
                menu, brokenNote, chip
            ]),
            version
        ]);

        function musicState() {
            try {
                const m = ctx.actions && typeof ctx.actions.music === 'function' ? ctx.actions.music() : null;
                return m || null;
            } catch (e) { return null; }
        }

        function unlockMusic() {
            const m = musicState();
            if (m && typeof m.unlock === 'function') { try { m.unlock(); } catch (e) { /* the frame button remains */ } }
            const app = rootEl.closest ? rootEl.closest('.stt-app') : null;
            const frame = app ? app.querySelector('.stt-music-host iframe') : null;
            if (frame && typeof frame.focus === 'function') frame.focus();
        }

        function item(labelKey, kind, onClick, disabled) {
            return kit.button({ labelKey: labelKey, kind: kind, size: 'lg', disabled: !!disabled, onClick: onClick });
        }

        // The buttons are made once and then only updated: a press that began on a button must end on the same node.
        const nodes = {};
        function node(id, labelKey, kind, onClick) {
            if (!nodes[id]) {
                const b = item(labelKey, kind, onClick, false);
                b.classList.add('stt-title__btn');
                nodes[id] = b;
            }
            return nodes[id];
        }
        function setKind(b, kind) {
            ['primary', 'secondary'].forEach(function (k) { b.classList.toggle('stt-btn--' + k, k === kind); });
        }

        function build() {
            const slots = enabledSlots(ctx);
            const cont = continueSlot(slots, ctx.settings && ctx.settings.lastSlot);
            const entries = [];
            if (cont) {
                const b = node('continue', 'startrader.title.continue', 'primary', function () { ctx.actions.continueGame(); });
                b.classList.add('stt-title__btn--continue');
                const sub = [cont.name, slotWhere(cont), ctx.fmt.date(cont.day)].filter(function (x) { return x; }).join(' · ');
                let subEl = b.querySelector('.stt-title__sub');
                if (!subEl) { subEl = el('span', { className: 'stt-title__sub' }); b.appendChild(subEl); }
                if (subEl.textContent !== sub) subEl.textContent = sub;
                entries.push(b);
            }
            const ng = node('newGame', 'startrader.title.newGame', 'primary', function () { ctx.actions.goto('newgame'); });
            setKind(ng, cont ? 'secondary' : 'primary');
            entries.push(ng);
            const ld = node('load', 'startrader.title.load', 'secondary', function () {
                ctx.actions.openOverlay('load', { mode: 'load' });
            });
            if (ld.disabled !== !slots.length) ld.disabled = !slots.length;
            entries.push(ld);
            entries.push(node('settings', 'startrader.title.settings', 'secondary', function () { ctx.actions.openOverlay('settings'); }));
            entries.push(node('help', 'startrader.title.help', 'secondary', function () { ctx.actions.openOverlay('help'); }));
            buttons = entries;
            // add, remove or move only what really differs; every other node is left untouched
            Array.prototype.slice.call(menu.children).forEach(function (c) { if (entries.indexOf(c) < 0) menu.removeChild(c); });
            entries.forEach(function (b, i) { if (menu.children[i] !== b) menu.insertBefore(b, menu.children[i] || null); });
            // a damaged newest save hides Continue (or is passed over by it): say so, the Load list shows the slot
            const newestBroken = slots.some(function (x) {
                return x.broken && (!cont || (Number(x.savedAt) || 0) > (Number(cont.savedAt) || 0));
            });
            brokenNote.hidden = !newestBroken;
            const st = musicState();
            const blocked = !!(st && st.state === 'blocked');
            if (chip.hidden === blocked) chip.hidden = !blocked;
        }

        function focusFirst() {
            const b = buttons.find(function (x) { return !x.disabled; });
            if (b && typeof b.focus === 'function') b.focus();
        }

        function key(ev) {
            if (ev.sttHandled) return true;
            if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return false;
            const live = buttons.filter(function (b) { return !b.disabled; });
            if (!live.length) return false;
            const at = live.indexOf(root.document ? root.document.activeElement : null);
            const next = ev.key === 'ArrowDown' ? (at + 1) % live.length : (at <= 0 ? live.length - 1 : at - 1);
            ev.sttHandled = true;
            ev.preventDefault();
            live[next].focus();
            return true;
        }
        rootEl.addEventListener('keydown', key, { signal: ctx.signal });

        build();
        return {
            root: rootEl,
            show: function () {
                rootEl.hidden = false;
                build();
                sc.cancel(focusTimer);
                focusTimer = sc.later(focusFirst, 0);
                focusFirst();
            },
            hide: function () { sc.cancel(focusTimer); rootEl.hidden = true; },
            refresh: function () {
                const at = root.document ? root.document.activeElement : null;
                const idx = buttons.indexOf(at);
                build();
                if (idx >= 0 && buttons[idx] && !buttons[idx].disabled) buttons[idx].focus();
            },
            key: key,
            dispose: function () { sc.dispose(); if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl); }
        };
    }

    // ---- new career -----------------------------------------------------------------------------------------------------

    function diceSeed(entropy) {
        const e = String(entropy);
        let rng = null;
        try { if (ST.rng && ST.rng.stream) rng = ST.rng.stream(e, 'seed-dice'); } catch (err) { rng = null; }
        const words = [];
        for (let i = 0; i < 3; i++) {
            let name = '';
            try { name = rng && ST.names && ST.names.system ? String(ST.names.system(rng)) : ''; } catch (err) { name = ''; }
            if (!name) {
                let h = 2166136261 >>> 0;
                const src = e + ':' + i;
                for (let k = 0; k < src.length; k++) h = Math.imul(h ^ src.charCodeAt(k), 16777619) >>> 0;
                let w = '';
                for (let k = 0; k < 6; k++) { w += String.fromCharCode(97 + (h % 26)); h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; }
                name = w;
            }
            const word = name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 8);
            words.push(word || 'nova');
        }
        return words.join('-');
    }

    // Control characters and the Unicode direction overrides never belong to a name.
    const NAME_BAD = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

    function cleanName(v) {
        return String(v == null ? '' : v).replace(NAME_BAD, '');
    }

    function validate(input) {
        const src = input || {};
        const name = cleanName(src.name).trim().slice(0, NAME_MAX).trim();
        const seed = String(src.seed == null ? '' : src.seed).trim().slice(0, SEED_MAX);
        const errors = [];
        if (!SEED_OK.test(seed)) errors.push('seedChars');
        return { name: name, seed: seed, errors: errors };
    }

    // One line per difficulty, generated from the real parameters ST.simAi.PARAMS (sim-ai.js: dmgMul, piratePop, scanMul):
    // { key, params } for fill(), or null while the parameters are not loaded (the line is then left out).
    function diffFacts(d) {
        const live = ST.simAi && ST.simAi.PARAMS ? ST.simAi.PARAMS[d] : null;
        if (!live) return null;
        const pct = function (name) { return Math.round(Math.abs((Number(live[name]) || 1) - 1) * 100); };
        return { key: 'startrader.difficulty.' + d + '.facts', params: { dmg: pct('dmgMul'), pirates: pct('piratePop'), scan: pct('scanMul') } };
    }

    function scenarioTable() {
        const k = ST.player && ST.player.K;
        return k && k.SCENARIOS ? k.SCENARIOS : {};
    }

    function createNewgame(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const sc = scope();
        const form = { scenario: 'trader', difficulty: 'normal' };
        let busy = false;
        let previewTimer = null;
        const cards = {};
        const sprites = [];

        const bg = artImg(ctx, sc, 'key-title', 'stt-backdrop__img');
        const nameInput = el('input', {
            className: 'stt-input', attrs: { type: 'text', id: 'stt-ng-name', maxlength: NAME_MAX, autocomplete: 'off',
                spellcheck: 'false', placeholder: t('startrader.newgame.defaultName') },
            on: {
                keydown: function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); begin(); } },
                input: function () { scrubName(); },
                paste: function (ev) { pasteName(ev); }
            }
        });
        const seedInput = el('input', {
            className: 'stt-input stt-num', attrs: { type: 'text', id: 'stt-ng-seed', maxlength: SEED_MAX, autocomplete: 'off',
                spellcheck: 'false' },
            on: {
                input: function () { check(); schedulePreview(); },
                keydown: function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); begin(); } }
            }
        });
        // typed or dropped text: remove what a name must not hold and keep the caret where it was
        function scrubName() {
            const v = nameInput.value;
            const clean = cleanName(v);
            if (clean === v) return;
            const at = typeof nameInput.selectionStart === 'number' ? nameInput.selectionStart : v.length;
            const keep = cleanName(v.slice(0, at)).length;
            nameInput.value = clean.slice(0, NAME_MAX);
            if (nameInput.setSelectionRange) nameInput.setSelectionRange(keep, keep);
        }

        // pasted text is cleaned first and then cut to the room that is left, so the limit counts only what stays
        function pasteName(ev) {
            const data = ev && ev.clipboardData && typeof ev.clipboardData.getData === 'function' ? ev.clipboardData.getData('text') : null;
            if (data === null || !nameInput.setRangeText) return;
            ev.preventDefault();
            const from = nameInput.selectionStart || 0;
            const to = nameInput.selectionEnd == null ? from : nameInput.selectionEnd;
            const room = Math.max(0, NAME_MAX - (nameInput.value.length - (to - from)));
            nameInput.setRangeText(cleanName(data).slice(0, room), from, to, 'end');
        }

        const galaxyLine = el('p', { className: 'stt-newgame__galaxy' });
        const errorLine = el('p', { className: 'stt-newgame__error', attrs: { role: 'alert' } });
        const diffDesc = el('p', { className: 'stt-newgame__diffdesc' });
        const diffFactsEl = el('p', { className: 'stt-newgame__difffacts' });

        const diff = kit.segmented({
            value: form.difficulty, labelKey: 'startrader.newgame.difficulty',
            options: DIFFICULTIES.map(function (d) { return { value: d, labelKey: 'startrader.difficulty.' + d + '.name' }; }),
            onChange: function (v) { form.difficulty = v; paintDiff(); }
        });
        const dice = kit.iconButton({
            icon: { glyph: '⚅' }, labelKey: 'startrader.newgame.seedDice',
            onClick: function () { seedInput.value = diceSeed(Date.now() + ':' + Math.random()); check(); schedulePreview(true); }
        });
        const back = kit.button({ labelKey: 'startrader.ui.back', kind: 'ghost', onClick: function () { ctx.actions.back(); } });
        const go = kit.button({ labelKey: 'startrader.newgame.begin', kind: 'primary', size: 'lg', icon: { glyph: '▶' }, onClick: begin });
        const close = kit.iconButton({
            icon: { glyph: '✕' }, labelKey: 'startrader.ui.close', onClick: function () { ctx.actions.back(); }
        });

        const radios = el('div', {
            className: 'stt-newgame__cards', attrs: { role: 'radiogroup', 'aria-labelledby': 'stt-ng-scn-label' }
        });

        function scenarioInfo(id) { return scenarioTable()[id] || {}; }
        function hullOf(id) { return scenarioInfo(id).hull || FALLBACK_HULLS[id]; }

        function drawSprite(entry) {
            const canvas = entry.canvas;
            const ctx2 = canvas.getContext && canvas.getContext('2d');
            if (!ctx2) return;
            const dpr = entry.dpr;
            ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx2.clearRect(0, 0, entry.w, entry.h);
            try {
                if (ST.shipArt && typeof ST.shipArt.draw === 'function') {
                    ST.shipArt.draw(ctx2, hullOf(entry.id), 'side', null, entry.w / 2, entry.h / 2, { length: 180 });
                }
            } catch (e) { /* the card stays without a picture */ }
        }

        function card(id) {
            const hull = hullOf(id);
            const info = scenarioInfo(id);
            const dpr = Math.max(1, Math.min(2, Number(root.devicePixelRatio) || 1));
            const w = 200;
            const h = 96;
            // the size on the page comes from the stylesheet (a low window shows a slimmer picture of the same shape)
            const canvas = el('canvas', {
                className: 'stt-scn__ship', attrs: { width: Math.round(w * dpr), height: Math.round(h * dpr), 'aria-hidden': 'true' }
            });
            sprites.push({ id: id, canvas: canvas, w: w, h: h, dpr: dpr });
            let hullName = '';
            try { hullName = t(ST.hulls.nameKey(hull)); } catch (e) { hullName = String(hull); }
            const foot = [];
            if (typeof info.credits === 'number') {
                foot.push(el('span', { className: 'stt-scn__funds', text: ctx.fill('startrader.newgame.funds', { cr: { cr: info.credits } }) }));
            }
            if (typeof info.debt === 'number' && info.debt > 0) {
                foot.push(el('span', { className: 'stt-scn__debt', text: ctx.fill('startrader.newgame.debt', { cr: { cr: info.debt } }) }));
            }
            const b = el('button', {
                className: ['stt-card', 'stt-scn'], data: { scenario: id },
                attrs: { type: 'button', role: 'radio', 'aria-checked': 'false' },
                on: {
                    click: function () { pickScenario(id, false); },
                    keydown: function (ev) {
                        const i = SCENARIOS.indexOf(id);
                        if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') { ev.preventDefault(); pickScenario(SCENARIOS[(i + 1) % SCENARIOS.length], true); }
                        else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') { ev.preventDefault(); pickScenario(SCENARIOS[(i + SCENARIOS.length - 1) % SCENARIOS.length], true); }
                    }
                }
            }, [
                el('div', { className: 'stt-card__media stt-scn__media' }, canvas),
                el('h3', { className: 'stt-card__title', text: t('startrader.scenario.' + id + '.name') }),
                el('p', { className: 'stt-card__meta', text: hullName }),
                el('p', { className: 'stt-card__body stt-scn__desc', text: t('startrader.scenario.' + id + '.desc') }),
                el('p', { className: 'stt-scn__perk', text: t('startrader.scenario.' + id + '.perk') }),
                foot.length ? el('div', { className: 'stt-card__foot' }, foot) : null
            ]);
            cards[id] = b;
            return b;
        }
        SCENARIOS.forEach(function (id) { radios.appendChild(card(id)); });

        function pickScenario(id, focus) {
            form.scenario = id;
            SCENARIOS.forEach(function (s) {
                const on = s === id;
                cards[s].setAttribute('aria-checked', on ? 'true' : 'false');
                cards[s].classList.toggle('stt-is-selected', on);
                cards[s].tabIndex = on ? 0 : -1;
            });
            if (focus) cards[id].focus();
            if (ctx.sfx && typeof ctx.sfx.play === 'function') { try { ctx.sfx.play('click'); } catch (e) { /* optional */ } }
        }

        function paintDiff() {
            diffDesc.textContent = t('startrader.difficulty.' + form.difficulty + '.desc');
            const f = diffFacts(form.difficulty);
            diffFactsEl.textContent = f ? ctx.fill(f.key, f.params) : '';
        }

        function current() { return validate({ name: nameInput.value, seed: seedInput.value }); }

        function check() {
            const v = current();
            errorLine.textContent = v.errors.length ? t('startrader.newgame.error.' + v.errors[0]) : '';
            errorLine.hidden = !v.errors.length;
            const off = busy || v.errors.length > 0;
            go.disabled = off;
            go.setAttribute('aria-disabled', off ? 'true' : 'false');
            return v;
        }

        function preview() {
            const v = current();
            let name = '';
            if (!v.errors.length) {
                try {
                    const seed = v.seed || '';
                    if (seed && ST.galaxy && ST.galaxy.universe) {
                        const u = ST.galaxy.universe(seed);
                        const g = ST.galaxy.START_G != null ? ST.galaxy.START_G : 0;
                        name = u && u.galaxies && u.galaxies[g] ? u.galaxies[g].name : '';
                    }
                } catch (e) { name = ''; }
            }
            galaxyLine.textContent = name ? ctx.fill('startrader.newgame.galaxy', { name: name }) : '';
        }

        function schedulePreview(now) {
            sc.cancel(previewTimer);
            if (now) { preview(); return; }
            previewTimer = sc.later(preview, 250);
        }

        function begin() {
            if (busy) return;
            const v = check();
            if (v.errors.length) return;
            busy = true;
            check();
            const payload = {
                name: v.name || t('startrader.newgame.defaultName'), scenario: form.scenario,
                difficulty: form.difficulty, seed: v.seed || diceSeed(Date.now() + ':' + Math.random())
            };
            let p;
            try { p = Promise.resolve(ctx.actions.newGame(payload)); } catch (e) { p = Promise.resolve(false); }
            p.catch(function () { return false; }).then(function () { busy = false; check(); });
        }

        const guideOpt = kit.toggle({
            value: !(ctx.settings && ctx.settings.guideNew === false), labelKey: 'startrader.guide.setting',
            onChange: function (v) { if (typeof ctx.setSetting === 'function') ctx.setSetting('guideNew', v); }
        });
        const guideRow = el('div', { className: 'stt-newgame__guide' }, [guideOpt.root]);

        const panel = kit.panel({
            titleKey: 'startrader.newgame.title', className: 'stt-newgame__panel',
            children: [
                // the form is the one region that scrolls when the window is too low; Begin stays below it
                el('div', { className: 'stt-newgame__form stt-scroll' }, [
                    el('div', { className: 'stt-newgame__field' }, [
                        el('label', { className: 'stt-field__label', text: t('startrader.newgame.name'), attrs: { for: 'stt-ng-name' } }),
                        nameInput
                    ]),
                    el('div', { className: 'stt-newgame__field' }, [
                        el('span', { className: 'stt-field__label', text: t('startrader.newgame.scenario'), attrs: { id: 'stt-ng-scn-label' } }),
                        radios
                    ]),
                    el('div', { className: 'stt-newgame__row' }, [
                        el('div', { className: 'stt-newgame__diff' }, [diff.root, diffDesc, diffFactsEl]),
                        el('div', { className: 'stt-newgame__seed' }, [
                            el('label', { className: 'stt-field__label', text: t('startrader.newgame.seed'), attrs: { for: 'stt-ng-seed' } }),
                            el('div', { className: 'stt-newgame__seedrow' }, [seedInput, dice]),
                            galaxyLine
                        ])
                    ]),
                    errorLine
                ]),
                el('div', { className: 'stt-newgame__actions' }, [guideRow, back, go])
            ]
        });
        panel.head.appendChild(close);

        const rootEl = el('section', { className: ['stt-screen', 'stt-newgame'], attrs: { 'aria-label': t('startrader.newgame.title') } }, [
            el('div', { className: 'stt-backdrop', data: { kind: 'title' } }, bg),
            el('div', { className: 'stt-title__scrim stt-title__scrim--full' }),
            el('div', { className: 'stt-newgame__wrap stt-scroll' }, panel.root)
        ]);

        function key(ev) {
            if (ev.sttHandled) return true;
            if (ev.key !== 'Escape' || (kit.modalOpen && kit.modalOpen())) return false;
            ev.sttHandled = true;
            ev.preventDefault();
            ctx.actions.back();
            return true;
        }
        rootEl.addEventListener('keydown', key, { signal: ctx.signal });

        function redrawSprites() { sprites.forEach(drawSprite); }
        if (ST.shipArt && typeof ST.shipArt.onChange === 'function') sc.track(ST.shipArt.onChange(redrawSprites));
        if (ST.art && typeof ST.art.onChange === 'function') sc.track(ST.art.onChange(redrawSprites));
        pickScenario(form.scenario, false);
        paintDiff();

        return {
            root: rootEl,
            show: function () {
                rootEl.hidden = false;
                busy = false;
                nameInput.value = '';
                seedInput.value = diceSeed(Date.now() + ':' + Math.random());
                form.difficulty = 'normal';
                diff.set('normal');
                guideOpt.set(!(ctx.settings && ctx.settings.guideNew === false));
                paintDiff();
                pickScenario('trader', false);
                check();
                preview();
                redrawSprites();
                nameInput.focus();
            },
            hide: function () { sc.cancel(previewTimer); rootEl.hidden = true; },
            refresh: function () { redrawSprites(); },
            key: key,
            dispose: function () { sc.dispose(); if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl); }
        };
    }

    ST.screens.title = { create: createTitle };
    ST.screens.newgame = {
        create: createNewgame, SCENARIOS: SCENARIOS, FALLBACK_HULLS: FALLBACK_HULLS, diceSeed: diceSeed, validate: validate, diffFacts: diffFacts
    };
})(typeof window !== 'undefined' ? window : globalThis);
