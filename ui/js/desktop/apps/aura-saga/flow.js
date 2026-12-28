/* AuraSaga flow: screen state machine: boot, shelf, loading, menu, errors and key routing. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const PACK_FILES = ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows'];
    const WIDE_MIN = 1100;
    const PALETTE = ['ink', 'paper', 'accent', 'shade', 'glow'];

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function create(session) {
        const kit = SG.kit;
        const rootEl = session.root;
        const signal = session.signal;
        const packs = Object.create(null);
        let screen = 'boot';
        let overlay = null;
        let entries = [];
        let shelf = null;
        let menu = null;
        let play = null;
        let current = null;          // the element of the screen that is shown
        let bootT = null;
        let seq = 0;
        let seen = null;             // the key event the command line already passed to key()
        let disposed = false;
        let writer = null;
        let locale = '';             // the language of the story that plays, else the desktop language
        // Made once per window, next to session.audio; the play flow and the menu reach them through the session.
        session.aiClient = SG.aiClient.create(session);
        session.narrator = SG.narrator.create(session);

        function refreshAi() {
            return session.aiClient.refresh(locale || session.uiLocale);
        }

        // ---- root attributes --------------------------------------------------------------------

        function applyMotion() {
            const reduced = kit.reduced(session.settings);
            kit.attr(rootEl, 'data-sg-motion', reduced ? 'reduced' : 'full');
            if (session.stage) session.stage.setReduced(reduced);
        }

        function applyLook(entry, look) {
            if (!look) {
                ['data-sg-story', 'data-sg-type', 'data-sg-ornament'].forEach(function (n) { kit.attr(rootEl, n, null); });
                PALETTE.forEach(function (k) { rootEl.style.removeProperty('--sg-' + k); });
                return;
            }
            kit.attr(rootEl, 'data-sg-story', entry);
            kit.attr(rootEl, 'data-sg-type', look.type);
            kit.attr(rootEl, 'data-sg-ornament', look.ornament);
            PALETTE.forEach(function (k) { rootEl.style.setProperty('--sg-' + k, look.palette[k]); });
        }

        function show(name, el) {
            if (current && current.parentNode && current !== el) current.parentNode.removeChild(current);
            current = el;
            screen = name;
            kit.attr(rootEl, 'data-sg-screen', name);
        }

        function plainScreen(cls, text, button) {
            const el = kit.el('div', 'sg-screen ' + cls);
            const orn = kit.canvas(240, 22);
            orn.className = 'sg-orn';
            SG.stagePaint.ornament(orn, 'rule', SG.scene.look(null));
            el.appendChild(orn);
            el.appendChild(kit.el('p', 'sg-msg', text));
            if (button) {
                const b = kit.el('button', 'sg-btn sg-btn--primary', button.text);
                kit.attr(b, 'type', 'button');
                kit.on(b, 'click', button.act, signal);
                el.appendChild(b);
            }
            rootEl.appendChild(el);
            return el;
        }

        function showError(kind, text, button) {
            closeMenuNow();
            disposePlay();
            applyLook(null, null);
            show(kind === 'pack' ? 'error.pack' : 'error.boot', plainScreen('sg-error', text, button));
            const b = current.querySelector('button');
            if (b) b.focus();
        }

        // ---- boot and shelf ---------------------------------------------------------------------

        function cleanEntries(value) {
            const list = value && Array.isArray(value.stories) ? value.stories : [];
            const ok = list.filter(function (e) {
                return e && SG.util.isId(e.id) && Array.isArray(e.locales) && typeof e.sourceLocale === 'string' && (e.shelf === true || e.shelf === 'dev');
            });
            const real = ok.filter(function (e) { return e.shelf === true; });
            const showDev = !real.length || SG.save.dev(session.store);
            return ok.filter(function (e) { return e.shelf === true || showDev; }).sort(function (a, b) {
                return (a.order || 0) - (b.order || 0) || (a.id < b.id ? -1 : 1);
            });
        }

        function boot() {
            const mine = ++seq;
            closeMenuNow();
            disposePlay();
            applyLook(null, null);
            show('boot', plainScreen('sg-loading', ''));
            Promise.all([SG.i18n.loadUi(session.uiLocale, signal), SG.net.json(SG.net.paths.shelf(), { signal: signal })]).then(function (r) {
                if (disposed || mine !== seq) return;
                if (!r[0].ok) {
                    showError('boot', session.shell.t('desktop.aura_saga_load_failed'), null);
                    return;
                }
                session.chrome = r[0].table;
                refreshAi();
                session.T = bootT = SG.i18n.make({ chrome: r[0].table, lang: SG.i18n.lang(r[0].locale, {}, []) });
                entries = r[1].ok ? cleanEntries(r[1].value) : null;
                if (entries === null) {
                    showError('boot', bootT.t('app.failed'), { text: bootT.t('app.retry'), act: boot });
                    return;
                }
                toShelf();
            });
        }

        function toShelf() {
            seq += 1;
            closeMenuNow();
            disposePlay();
            applyLook(null, null);
            session.T = bootT;
            locale = '';
            session.progress = SG.save.readProgress(session.store);
            if (shelf) shelf.dispose();
            shelf = SG.uiShelf.create(rootEl, session, { open: openStory, settings: function () { openMenu('settings'); } });
            const saves = {};
            entries.forEach(function (e) { saves[e.id] = SG.save.list(session.store, e.id); });
            const notes = [];
            if (!session.store.available) notes.push({ id: 'storage_off', text: bootT.t('app.storage_off') });
            if (entries.length && entries.every(function (e) { return e.shelf !== true; })) notes.push({ id: 'coming', text: bootT.t('shelf.coming') });
            shelf.render(entries, session.progress, saves, notes);
            show('shelf', shelf.el);
            shelf.focus();
        }

        // ---- loading a story --------------------------------------------------------------------

        function loadPack(entry) {
            if (own(packs, entry.id)) return Promise.resolve(packs[entry.id]);
            // ai.json is not one of the eight: it may be missing or broken, and the story then plays as without the AI.
            const files = PACK_FILES.concat(['ai']);
            return Promise.all(files.map(function (f) {
                return SG.net.json(SG.net.paths.pack(entry.id, f), { signal: signal });
            })).then(function (res) {
                if (res.slice(0, PACK_FILES.length).some(function (r) { return !r.ok; })) return null;
                const src = {};
                PACK_FILES.forEach(function (f, i) { src[f] = res[i].value; });
                const stub = {};
                Object.keys(src.people || {}).forEach(function (id) {
                    const ref = src.people[id] && src.people[id].ai;
                    if (typeof ref === 'string') stub[ref] = {};
                });
                const extra = res[PACK_FILES.length];
                const persons = {};
                Object.keys(stub).forEach(function (ref) {
                    const p = extra.ok && SG.util.isObj(extra.value) && SG.util.isObj(extra.value.persons) && own(extra.value.persons, ref) ? extra.value.persons[ref] : null;
                    persons[ref] = SG.util.isObj(p) ? { topics: p.topics, talkBundles: p.talkBundles } : {};
                });
                // A damaged ai.json (the schema refuses it) leaves the stub: free talk is off, the story plays.
                // The window ids of ai.json stay as empty entries: without them no window is asked for (flow-ai).
                const windows = {};
                if (extra.ok && SG.util.isObj(extra.value) && SG.util.isObj(extra.value.windows)) {
                    Object.keys(extra.value.windows).forEach(function (id) { windows[id] = {}; });
                }
                const tries = [{ persons: persons, windows: windows }, { persons: stub }];
                for (let i = 0; i < tries.length; i += 1) {
                    try {
                        packs[entry.id] = SG.pack.build(Object.assign({}, src, { ai: tries[i] }));
                        return packs[entry.id];
                    } catch (err) {
                        // try the next form
                    }
                }
                return null;
            });
        }

        function newSeed() {
            let s = '';
            for (let i = 0; i < 8; i += 1) s += Math.floor(kit.random() * 36).toString(36);
            return s;
        }

        function openStory(storyId, mode) {
            const entry = entries.filter(function (e) { return e.id === storyId; })[0];
            if (!entry || disposed || screen === 'loading') return;
            const T = bootT;
            const names = entry.title && typeof entry.title === 'object' ? entry.title : {};
            const title = names[session.uiLocale] || names[entry.sourceLocale] || entry.id;
            const mine = ++seq;
            closeMenuNow();
            disposePlay();
            applyLook(null, null);
            session.T = T;
            show('loading', plainScreen('sg-loading', T.t('load.story', { title: title })));
            const locale = SG.i18n.storyLocale(entry, session.uiLocale);
            Promise.all([loadPack(entry), SG.i18n.loadStory(entry.id, locale, entry.sourceLocale, signal)]).then(function (r) {
                if (disposed || mine !== seq) return;
                if (!r[0]) {
                    showError('pack', T.t('load.pack_failed', { title: title }), { text: T.t('load.back'), act: toShelf });
                    return;
                }
                if (!r[1].ok) {
                    showError('pack', T.t('load.text_failed', { title: title }), { text: T.t('load.back'), act: toShelf });
                    return;
                }
                startPlay(entry, r[0], SG.i18n.lang(r[1].locale, r[1].ui, r[1].tables), mode);
            });
        }

        function startPlay(entry, pack, lang, mode) {
            let resume = null;
            if (mode === 'resume' || mode === '1' || mode === '2' || mode === '3') {
                const read = SG.save.read(session.store, pack, mode === 'resume' ? 'auto' : mode);
                // A save that cannot be read never starts a game: the first autosave would overwrite it.
                if (!read.ok) {
                    toShelf();
                    return;
                }
                if (read.ok) resume = read;
            }
            const look = SG.scene.look(pack);
            applyLook(entry.id, look);
            applyMotion();
            locale = lang.locale;
            refreshAi();
            play = SG.flowPlay.create(session);
            show('play', null);
            play.start(pack, lang, { seed: newSeed(), resume: resume, assets: { art: Array.isArray(entry.art) ? entry.art : [], atlas: entry.atlas === true } });
            current = play.el;
            // The shelf is gone, so the focus is lost. When the command line could not take it, the root holds it so keys still arrive.
            if (canFocus() && !rootEl.contains(rootEl.ownerDocument.activeElement)) {
                kit.attr(rootEl, 'tabindex', '-1');
                rootEl.focus();
            }
        }

        // The keyboard moves only while this window is the active one and no overlay is open.
        function canFocus() {
            if (overlay !== null) return false;
            const shell = session.shell;
            if (shell && typeof shell.isActive === 'function') {
                try {
                    return shell.isActive() !== false;
                } catch (err) {
                    return true;
                }
            }
            return true;
        }

        function disposePlay() {
            if (!play) return;
            const p = play;
            play = null;
            p.dispose();
            session.pack = null;
        }

        // ---- menu -------------------------------------------------------------------------------

        function applySettings(patch) {
            session.settings = SG.prefs.cleanSettings(Object.assign({}, session.settings, patch));
            session.audio.setVolumes(session.settings);
            applyMotion();
            writer.set(patch);
            if (patch && patch.narrator === false) session.narrator.stop();
        }

        function menuHandlers() {
            const storyId = function () { return session.pack ? session.pack.id : ''; };
            return {
                close: closeMenu,
                resume: closeMenu,
                slots: function () { return SG.save.list(session.store, storyId(), session.pack); },
                save: function (slot) { return play ? play.save(slot) : { ok: false, reason: 'slot' }; },
                load: function (slot) {
                    const id = storyId();
                    const read = SG.save.read(session.store, session.pack, slot);
                    if (!read.ok) return read;
                    closeMenuNow();
                    openStory(id, slot);
                },
                restart: function () {
                    const id = storyId();
                    closeMenuNow();
                    openStory(id, 'new');
                },
                shelf: function () {
                    closeMenuNow();
                    toShelf();
                },
                settings: function () { return session.settings; },
                setSetting: applySettings,
                help: function () { return (session.aiClient.usable() ? [1, 2, 3, 4] : [1, 2, 3]).map(function (n) { return session.T.p('help.' + n); }); },
                ai: function () { return session.aiClient.state(); },
                models: function () { return session.aiClient.models(); },
                setModel: function (choice) { return session.aiClient.setModel(choice); },
                refresh: refreshAi
            };
        }

        function openMenu(page) {
            if (disposed || (screen !== 'play' && screen !== 'shelf')) return;
            const inPlay = screen === 'play' && !!play;
            if (!menu) {
                menu = SG.uiMenu.create(rootEl, session, menuHandlers());
                overlay = 'menu';
                if (inPlay) {
                    play.pause();
                    play.autosave('forced');
                }
                if (session.audio) session.audio.sfx('menu_open');
            }
            menu.open(inPlay ? page : 'settings', { from: inPlay ? 'play' : 'shelf' });
            // The answer may change what the settings page shows: the open page is built again when it settles.
            const open = menu;
            refreshAi().then(function () {
                if (menu === open && !disposed) menu.rebuild();
            });
        }

        function closeMenuNow() {
            if (!menu) return false;
            menu.dispose();
            menu = null;
            overlay = null;
            return true;
        }

        function closeMenu() {
            if (!closeMenuNow()) return;
            if (session.audio) session.audio.sfx('menu_close');
            if (screen === 'play' && play) play.resume();
            else if (shelf) shelf.focus('settings');
        }

        // ---- keys -------------------------------------------------------------------------------

        function menuKey(ev) {
            const k = ev.key;
            if (k === 'Tab' && !ev.altKey && !ev.ctrlKey && !ev.metaKey) return menu.tab(ev.target, ev.shiftKey);
            if (k === 'Escape') menu.back();
            else if (k === 'Enter') menu.activate();
            else if (k === 'ArrowUp' || k === 'ArrowDown') menu.move(k === 'ArrowUp' ? -1 : 1);
            else if (k === 'ArrowLeft' || k === 'ArrowRight') menu.adjust(k === 'ArrowLeft' ? -1 : 1);
            else return false;
            return true;
        }

        function shelfKey(ev) {
            const k = ev.key;
            if (k === 'ArrowLeft' || k === 'ArrowRight') shelf.move(k === 'ArrowLeft' ? -1 : 1);
            else if ((k === 'Enter' || k === ' ') && ev.target && ev.target.classList && ev.target.classList.contains('sg-cover')) shelf.activate();
            else return false;
            return true;
        }

        function key(ev) {
            if (disposed || !ev) return false;
            let handled = false;
            if (overlay === 'menu') handled = menuKey(ev);
            else if (screen === 'shelf') handled = shelfKey(ev);
            else if (screen === 'error.pack' && ev.key === 'Escape') {
                toShelf();
                handled = true;
            } else if (screen === 'play' && play) handled = play.key(ev);
            if (handled && typeof ev.preventDefault === 'function') ev.preventDefault();
            return handled;
        }

        const flow = {
            boot: boot,
            screen: function () { return screen; },
            overlay: function () { return overlay; },
            canFocus: canFocus,
            key: key,
            // The command line reports each key first; the same event is skipped when it reaches the root listener.
            inputKey: function (ev) {
                seen = ev;
                return key(ev);
            },
            openStory: openStory,
            openMenu: openMenu,
            closeMenu: closeMenu,
            toShelf: toShelf,
            play: function () { return play; },
            flushAutosave: function () {
                if (writer) writer.flush();
                if (play) play.autosave('now');
            },
            snapshot: function () {
                const p = play ? play.snapshot() : null;
                return {
                    screen: screen === 'error.pack' || screen === 'error.boot' ? 'error' : screen,
                    mode: p ? p.mode : null,
                    storyId: p ? p.storyId : null,
                    placeId: p ? p.placeId : null,
                    turns: p ? p.turns : 0,
                    frames: session.stage ? session.stage.frames() : 0,
                    queueBusy: p ? p.queueBusy : false,
                    saveStatus: !session.store.available ? 'off' : (session.saveStatus || 'none'),
                    meterIds: p ? p.meterIds : [],
                    art: session.stage ? session.stage.artState() : null,
                    music: session.audio.music.state()
                };
            },
            dispose: function () {
                if (disposed) return;
                if (writer) writer.flush();
                disposePlay();
                disposed = true;
                closeMenuNow();
                if (shelf) shelf.dispose();
                shelf = null;
                session.narrator.dispose();
                session.aiClient.dispose();
            }
        };

        writer = SG.save.settingsWriter(session.store, {
            onResult: function (res) {
                session.settings = res.settings;
                session.audio.setVolumes(res.settings);
                applyMotion();
            }
        });
        kit.attr(rootEl, 'data-sg-layout', 'wide');
        applyMotion();
        kit.on(rootEl, 'pointerdown', function () { session.audio.unlock(); }, signal);
        kit.on(rootEl, 'keydown', function (ev) {
            session.audio.unlock();
            if (ev === seen) return;
            key(ev);
        }, signal);
        kit.observeSize(rootEl, function (w) {
            const next = w >= WIDE_MIN ? 'wide' : 'narrow';
            const changed = rootEl.getAttribute('data-sg-layout') !== next;
            kit.attr(rootEl, 'data-sg-layout', next);
            if (changed && play) play.relayout();
        }, signal);
        kit.onMotion(applyMotion, signal);
        kit.watchActive(session.shell, rootEl, function (active) {
            session.audio.setActive(active);
            if (!active && play) play.autosave('now');
        }, signal);
        return flow;
    }

    SG.flow = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
