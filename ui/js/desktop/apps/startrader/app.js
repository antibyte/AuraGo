/* StarTrader app: window lifecycle (root, layers, settings, dictionary, audio, kit, flow) and the debug API of StarTraderApp. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const LOCALES = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
    const MAX_JSON_CHARS = 1048576;
    const DICT_TIMEOUT_MS = 8000;
    const SETTINGS_SAVE_MS = 300;
    const LAYERS = [
        ['stage', 'stt-stage'], ['hud', 'stt-hud-layer'], ['screen', 'stt-screen-layer'], ['overlay', 'stt-overlay-layer'],
        ['music', 'stt-music-host'], ['modal', 'stt-modal-layer'], ['toast', 'stt-toast-layer']
    ];
    const sessions = new Map();

    // The boot card is drawn before the kit exists, so it has its own tiny builder (createElement and textContent only).
    function plainEl(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function pickLocale(ctx) {
        const raw = (ctx && ctx.lang) || root.SYSTEM_LANG || (typeof document !== 'undefined' && document.documentElement.lang) || 'en';
        const code = String(raw).slice(0, 2).toLowerCase();
        return LOCALES.indexOf(code) >= 0 ? code : 'en';
    }

    function readSettings(storage) {
        const fs = ST.flow && ST.flow.settings;
        if (!fs) return {};
        let parsed = null;
        try {
            const raw = storage ? storage.get(fs.KEY) : null;
            if (raw && raw.length <= 4096) parsed = JSON.parse(raw);
        } catch (e) {
            parsed = null;
        }
        return fs.sanitize(parsed);
    }

    function plainStrings(obj) {
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
        const out = {};
        Object.keys(obj).forEach((k) => {
            if (typeof obj[k] === 'string') out[k] = obj[k];
        });
        return out;
    }

    async function loadDict(code, signal) {
        const ctl = new AbortController();
        const onAbort = () => ctl.abort();
        signal.addEventListener('abort', onAbort);
        const timer = root.setTimeout(() => ctl.abort(), DICT_TIMEOUT_MS);
        try {
            const url = '/lang/startrader/' + code + '.json?v=' + encodeURIComponent(root.BUILD_VERSION || 'dev');
            const res = await root.fetch(url, { signal: ctl.signal, credentials: 'same-origin' });
            if (!res.ok) return null;
            const text = await res.text();
            if (text.length > MAX_JSON_CHARS) return null;
            return plainStrings(JSON.parse(text));
        } catch (e) {
            return null;
        } finally {
            root.clearTimeout(timer);
            signal.removeEventListener('abort', onAbort);
        }
    }

    async function loadDictionaries(code, signal) {
        if (code === 'en') {
            const en = await loadDict('en', signal);
            return { dict: en || {}, fallback: en || {} };
        }
        const both = await Promise.all([loadDict(code, signal), loadDict('en', signal)]);
        const en = both[1] || {};
        return { dict: both[0] || en, fallback: en };
    }

    function windowVisible(rootEl) {
        if (!rootEl.isConnected) return false;
        const win = rootEl.closest ? rootEl.closest('.vd-window') : null;
        if (!win) return true;
        if (win.hidden || win.classList.contains('vd-space-hidden')) return false;
        try {
            return root.getComputedStyle(win).display !== 'none';
        } catch (e) {
            return true;
        }
    }

    // The window that runs the game (a card is not a game), if there is one besides windowId.
    function liveSession(windowId) {
        let found = null;
        sessions.forEach((s, id) => {
            if (!found && id !== windowId && !s.card && !s.disposed) found = s;
        });
        return found;
    }

    // Decision G2: one game at a time. A second window runs nothing and writes nothing; it says so and offers the way to the first.
    function renderCard(host, windowId, shell, other) {
        const locale = pickLocale(shell);
        const controller = new AbortController();
        const sess = { id: windowId, card: true, ready: false, disposed: false, flow: null, dictKeys: 0, locale: locale, music: null, sfx: null, cleanup: null };
        sessions.set(windowId, sess);
        const rootEl = plainEl('div', 'stt-app');
        rootEl.tabIndex = -1;
        rootEl.setAttribute('lang', locale);
        rootEl.dataset.sttCard = 'other-window';
        const title = shell && typeof shell.t === 'function' ? shell.t('desktop.app_startrader') : '';
        const card = plainEl('div', 'stt-boot');
        const heading = plainEl('h1', 'stt-boot__title', title && title !== 'desktop.app_startrader' ? title : 'StarTrader');
        const message = plainEl('p', 'stt-boot__status', '');
        const hint = plainEl('p', 'stt-boot__status', '');
        const show = plainEl('button', 'stt-btn stt-btn--primary stt-btn--md', '');
        const again = plainEl('button', 'stt-btn stt-btn--ghost stt-btn--md', '');
        show.type = 'button';
        again.type = 'button';
        show.addEventListener('click', () => { if (shell && typeof shell.focusWindow === 'function') shell.focusWindow(other.id); }, { signal: controller.signal });
        again.addEventListener('click', () => render(host, windowId, shell), { signal: controller.signal });
        [heading, message, hint, show, again].forEach((n) => card.appendChild(n));
        rootEl.appendChild(card);
        host.replaceChildren(rootEl);
        sess.root = rootEl;
        sess.cleanup = () => {
            sess.disposed = true;
            controller.abort();
            host.replaceChildren();
        };
        loadDictionaries(locale, controller.signal).then((d) => {
            if (sess.disposed) return;
            const word = (k) => d.dict[k] || d.fallback[k] || k;
            message.textContent = word('startrader.flow.otherWindow');
            hint.textContent = word('startrader.flow.otherWindowHint');
            show.textContent = word('startrader.flow.otherWindowShow');
            again.textContent = word('startrader.ui.retry');
            rootEl.dataset.sttReady = '1';
        }).catch(() => null);
    }

    function render(host, windowId, shell) {
        dispose(windowId);
        const other = liveSession(windowId);
        if (other) {
            renderCard(host, windowId, shell, other);
            return;
        }
        const sess = { id: windowId, ready: false, disposed: false, flow: null, dictKeys: 0, locale: 'en', music: null, sfx: null, cleanup: null };
        sessions.set(windowId, sess);
        const locale = pickLocale(shell);
        sess.locale = locale;
        const controller = new AbortController();
        const signal = controller.signal;
        const timers = new Set();
        const setTimer = (fn, ms) => {
            const id = root.setTimeout(() => {
                timers.delete(id);
                fn();
            }, ms);
            timers.add(id);
            return id;
        };

        // ---- root and layers ----
        const rootEl = plainEl('div', 'stt-app');
        rootEl.tabIndex = -1;
        rootEl.setAttribute('lang', locale);
        const title = shell && typeof shell.t === 'function' ? shell.t('desktop.app_startrader') : '';
        rootEl.setAttribute('aria-label', title && title !== 'desktop.app_startrader' ? title : 'StarTrader');
        const layers = {};
        LAYERS.forEach((row) => {
            layers[row[0]] = plainEl('div', row[1]);
            rootEl.appendChild(layers[row[0]]);
        });
        ['stage', 'hud'].forEach((k) => {
            layers[k].classList.add('stt-is-hidden');
            layers[k].setAttribute('hidden', '');
        });
        const boot = plainEl('div', 'stt-boot');
        const bootTitle = plainEl('h1', 'stt-boot__title', rootEl.getAttribute('aria-label'));
        const bootBar = plainEl('div', 'stt-bar stt-bar--lg');
        bootBar.appendChild(plainEl('div', 'stt-bar__fill'));
        const bootStatus = plainEl('p', 'stt-boot__status');
        boot.appendChild(bootTitle);
        boot.appendChild(bootBar);
        boot.appendChild(bootStatus);
        rootEl.appendChild(boot);
        host.replaceChildren(rootEl);
        sess.root = rootEl;

        // ---- storage and settings ----
        let storageObj = null;
        try {
            storageObj = ST.flow && ST.flow.storage ? ST.flow.storage(root.localStorage) : null;
        } catch (e) {
            storageObj = ST.flow && ST.flow.storage ? ST.flow.storage(null) : null;
        }
        const settings = readSettings(storageObj);
        let saveTimer = 0;
        const flushSettings = () => {
            if (saveTimer) {
                root.clearTimeout(saveTimer);
                timers.delete(saveTimer);
                saveTimer = 0;
            }
            if (storageObj && ST.flow) storageObj.set(ST.flow.settings.KEY, JSON.stringify(settings));
        };
        const saveSettings = () => {
            if (saveTimer) {
                root.clearTimeout(saveTimer);
                timers.delete(saveTimer);
            }
            saveTimer = setTimer(() => {
                saveTimer = 0;
                flushSettings();
            }, SETTINGS_SAVE_MS);
        };

        // ---- reduced motion ----
        const mql = typeof root.matchMedia === 'function' ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
        const reduced = () => !!(settings.reducedMotion || (mql && mql.matches) ||
            (document.body && document.body.dataset && document.body.dataset.animations === 'false'));
        const applyClasses = () => {
            rootEl.classList.toggle('stt-reduced', reduced());
            rootEl.classList.toggle('stt-grain', !!settings.grain);
            rootEl.dataset.sttText = settings.textSize || 'normal';
        };
        applyClasses();
        if (mql && mql.addEventListener) mql.addEventListener('change', applyClasses, { signal: signal });

        const isActive = () => {
            if (sess.disposed) return false;
            if (shell && typeof shell.isActive === 'function' && shell.isActive() === false) return false;
            if (typeof document !== 'undefined' && document.hidden) return false;
            return windowVisible(rootEl);
        };

        const state = { flow: null, music: null, sfx: null, portraits: null, texts: null, roAF: 0, ro: null, artLoaded: false, modelsAcquired: false };

        // ---- cleanup ----
        const step = (fn) => {
            try {
                fn();
            } catch (err) {
                if (root.console && root.console.warn) root.console.warn('[StarTrader] cleanup', err);
            }
        };
        // What must survive the window closing or the page being left: the settings and an unsaved hub career, at every
        // difficulty (decision G1: on hard nothing can be undone by closing the window; the reason 'close' is never skipped).
        const saveBeforeLeaving = () => {
            step(() => {
                if (!state.flow) return;
                const st = state.flow.state();
                if (st.state === 'hub' && st.dirty && st.world) state.flow.autosave('close');
            });
            step(flushSettings);
        };
        // Decision G3: closing the window in flight asks the same question as Quit to title; anywhere else it closes at once.
        if (shell && typeof shell.setWindowBeforeClose === 'function') {
            step(() => shell.setWindowBeforeClose(windowId, () => (sess.disposed || !state.flow ? true : state.flow.confirmClose())));
        }
        sess.cleanup = () => {
            sess.disposed = true;
            saveBeforeLeaving();
            step(() => controller.abort());
            step(() => {
                timers.forEach((id) => root.clearTimeout(id));
                timers.clear();
                if (state.roAF && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(state.roAF);
            });
            step(() => { if (state.ro) state.ro.disconnect(); });
            step(() => { if (state.flow) state.flow.dispose(); });
            step(() => { if (state.music) state.music.dispose(); });
            step(() => { if (state.sfx) state.sfx.dispose(); });
            step(() => { if (state.portraits && typeof state.portraits.dispose === 'function') state.portraits.dispose(); });
            step(() => { if (state.modelsAcquired && ST.models && ST.models.release) ST.models.release(); });
            step(() => { if (state.artLoaded && ST.art && ST.art.dispose) ST.art.dispose(); });
            step(() => host.replaceChildren());
        };

        // ---- boot ----
        const fail = async (key, withRetry) => {
            bootBar.hidden = true;
            let text = key;
            try {
                const d = await loadDictionaries(locale, signal);
                text = d.dict[key] || d.fallback[key] || key;
                const retry = d.dict['startrader.ui.retry'] || d.fallback['startrader.ui.retry'] || 'startrader.ui.retry';
                if (withRetry) {
                    const btn = plainEl('button', 'stt-btn stt-btn--primary stt-btn--md', retry);
                    btn.type = 'button';
                    btn.addEventListener('click', () => render(host, windowId, shell), { signal: signal });
                    boot.appendChild(btn);
                }
            } catch (e) { /* the key itself stays as the status text */ }
            bootStatus.textContent = text;
        };

        const bootAll = async () => {
            const kitMod = ST.kit || {};
            const need = [kitMod.create, kitMod.makeText, kitMod.format, ST.flow, ST.world, ST.sim, ST.save, ST.screens];
            if (need.some((m) => !m)) {
                await fail('startrader.error.modules', true);
                return;
            }
            if (ST.art && ST.art.load) {
                state.artLoaded = true;
                Promise.resolve().then(() => ST.art.load(signal)).catch(() => null);
            }
            if (ST.models && ST.models.acquire) {
                state.modelsAcquired = true;
                try {
                    ST.models.acquire();
                    Promise.resolve(ST.models.load(signal)).catch(() => null);
                } catch (e) { /* stand-in boxes are used instead */ }
            }
            const sfx = ST.sfx && ST.sfx.create ? ST.sfx.create(settings) : null;
            state.sfx = sfx;
            const dicts = await loadDictionaries(locale, signal);
            if (sess.disposed) return;
            sess.dictKeys = Object.keys(dicts.dict).length;
            const fmt = ST.kit.format.create(locale, (k, p) => (state.texts ? state.texts.fill(k, p) : k));
            const texts = ST.kit.makeText({
                dict: dicts.dict, fallback: dicts.fallback, extT: shell && shell.t, fmt: fmt,
                world: () => (state.flow ? state.flow.state().world : null)
            });
            state.texts = texts;
            bootStatus.textContent = texts.t('startrader.boot.loading');
            // The recorded player comes first and takes the Strudel player for what it has no file for.
            const player = ST.musicRecorded && ST.musicRecorded.create ? ST.musicRecorded : ST.music;
            const music = player && player.create ? player.create({
                host: layers.music, volume: settings.music, muted: settings.muted, mode: () => settings.musicMode, label: texts.t('startrader.music.enable'),
                title: texts.t('startrader.music.frame_title'), onChange: (st) => { if (state.flow) state.flow.musicChanged(st); }
            }) : null;
            state.music = music;
            sess.music = music;
            sess.sfx = sfx;
            state.portraits = ST.portraits || null;
            const kitOpts = {
                t: texts.t, fill: texts.fill, text: texts.text, fmt: fmt, locale: locale, signal: signal, sfx: sfx,
                layers: { modal: layers.modal, toast: layers.toast }, reduced: reduced
            };
            const kit = ST.kit.create(kitOpts);
            if (ST.kitIcons && ST.kitIcons.attach) ST.kitIcons.attach(kit, kitOpts);
            const flow = ST.flow.create({
                root: rootEl, layers: layers, shell: shell, texts: texts, kit: kit, fmt: fmt, locale: locale, settings: settings,
                saveSettings: saveSettings, storage: storageObj, signal: signal, isActive: isActive, reduced: reduced, sfx: sfx,
                music: music, portraits: state.portraits,
                onError: (err, where) => {
                    if (root.console && root.console.warn) root.console.warn('[StarTrader] ' + where, err);
                }
            });
            state.flow = flow;
            sess.flow = flow;
            // Focus safety net: a click or a removed focused node (a panel that re-renders) leaves the focus on <body>, so the keys of
            // the game go dead. Claim it back, but only from body/null (claimFocus checks the active window; a field keeps its focus).
            const refocusSoon = () => setTimer(() => {
                const at = document.activeElement;
                if (!sess.disposed && (!at || at === document.body || at === document.documentElement)) flow.claimFocus();
            }, 0);
            rootEl.addEventListener('click', refocusSoon, { signal: signal });
            rootEl.addEventListener('focusout', (ev) => { if (!ev.relatedTarget && ev.target && !ev.target.isConnected) refocusSoon(); }, { signal: signal });

            if (typeof root.ResizeObserver === 'function') {
                state.ro = new root.ResizeObserver(() => {
                    if (state.roAF || sess.disposed) return;
                    state.roAF = root.requestAnimationFrame(() => {
                        state.roAF = 0;
                        flow.resize(rootEl.clientWidth, rootEl.clientHeight, Math.min(root.devicePixelRatio || 1, 2));
                    });
                });
                state.ro.observe(rootEl);
            }
            flow.resize(rootEl.clientWidth || 900, rootEl.clientHeight || 600, Math.min(root.devicePixelRatio || 1, 2));
            document.addEventListener('visibilitychange', () => flow.setActive(isActive()), { signal: signal });
            if (typeof root.addEventListener === 'function') root.addEventListener('pagehide', saveBeforeLeaving, { signal: signal });
            let gestures = 0;
            const gesture = (ev) => {
                if (ev.type === 'pointerdown' && !rootEl.contains(document.activeElement)) rootEl.focus({ preventScroll: true });
                const blocked = music && music.state && music.state().state === 'blocked';
                if (gestures > 0 && !blocked) return;
                gestures += 1;
                if (sfx && sfx.unlock) Promise.resolve(sfx.unlock()).catch(() => null);
                if (music && music.unlock) music.unlock();
            };
            rootEl.addEventListener('pointerdown', gesture, { capture: true, signal: signal });
            rootEl.addEventListener('keydown', gesture, { capture: true, signal: signal });

            flow.start();
            boot.remove();
            rootEl.dataset.sttReady = '1';
            sess.ready = true;
        };

        bootAll().catch((err) => {
            if (root.console && root.console.warn) root.console.warn('[StarTrader] boot', err);
            if (!sess.disposed) fail('startrader.error.modules', true);
        });
    }

    function dispose(windowId) {
        const sess = sessions.get(windowId);
        if (!sess) return;
        sessions.delete(windowId);
        if (sess.cleanup) sess.cleanup();
    }

    // ---- debug API ----

    function gameIds() {
        return Array.from(sessions.keys()).filter((id) => !sessions.get(id).card);
    }

    function current(windowId) {
        if (windowId && sessions.has(windowId) && !sessions.get(windowId).card) return sessions.get(windowId);
        const ids = gameIds();
        return ids.length ? sessions.get(ids[ids.length - 1]) : null;
    }

    function flowOf() {
        const s = current();
        return s && s.flow ? s.flow : null;
    }

    function viaDebug(fn, empty) {
        const flow = flowOf();
        return flow ? fn(flow.debug, flow) : empty;
    }

    const debug = {
        session(windowId) {
            if (windowId) return sessions.has(windowId) && !sessions.get(windowId).card ? windowId : null;
            const ids = gameIds();
            return ids.length ? ids[ids.length - 1] : null;
        },
        newGame: (opts) => viaDebug((d) => d.newGame(opts), Promise.resolve(null)),
        goto: (state, params) => viaDebug((d) => d.goto(state, params), false),
        overlay: (name, params) => viaDebug((d) => d.overlay(name, params), false),
        launch: () => viaDebug((d) => d.launch(), false),
        dock: (dockId) => viaDebug((d) => d.dock(dockId), false),
        give: (spec) => viaDebug((d) => d.give(spec), null),
        spawn: (spec) => viaDebug((d) => d.spawn(spec), 0),
        step: (n, input) => viaDebug((d) => d.step(n, input), []),
        snapshot() {
            const s = current();
            if (!s || !s.flow) return null;
            const snap = s.flow.debug.snapshot();
            snap.ready = s.ready;
            snap.dictKeys = s.dictKeys;
            snap.locale = s.locale;
            return snap;
        },
        setView: (kind) => viaDebug((d) => d.setView(kind), null),
        freeze: (on) => viaDebug((d) => d.freeze(on), false),
        sim: () => viaDebug((d) => d.sim(), null),
        world: () => viaDebug((d) => d.world(), null)
    };

    // Decision G4: the debug interface exists only when the page set window.StarTraderDebug = true before this file ran
    // (the harness page does; the shipped desktop never does).
    const api = { render: render, dispose: dispose };
    if (root.StarTraderDebug === true) api.debug = debug;
    root.StarTraderApp = api;
})(typeof window !== 'undefined' ? window : globalThis);
