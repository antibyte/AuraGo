/* StarTrader flow: the state machine of one window session (states, overlays, saves, settings, music cues, actions). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const FL = ST.flowLogic;
    if (!FL) return;
    const STATES = FL.STATES, OVERLAYS = FL.OVERLAYS, TRANSITIONS = FL.TRANSITIONS, OVERLAYS_IN = FL.OVERLAYS_IN, ACTION_MAP = FL.ACTION_MAP;
    const DT = FL.DT, SLOTS = FL.SLOTS, FORCED_AUTOSAVES = FL.FORCED_AUTOSAVES, MAX_OVERLAYS = FL.MAX_OVERLAYS, LOAD_REASONS = FL.LOAD_REASONS;
    const IDLE_INPUT = FL.IDLE_INPUT, DEFAULTS = FL.DEFAULTS;
    const sanitize = FL.sanitize, makeStorage = FL.makeStorage, stepCount = FL.stepCount, routeEvent = FL.routeEvent;
    const musicFor = FL.musicFor, createMusicGate = FL.createMusicGate, archetypeFor = FL.archetypeFor, deathPlan = FL.deathPlan;


    // ---- the session ----

    function create(appCtx) {
        const ctx = appCtx;
        const kit = ctx.kit;
        const layers = ctx.layers;
        const rootEl = ctx.root;
        const storage = ctx.storage;
        const emptySlots = () => SLOTS.map((slot) => ({ slot: slot, exists: false }));
        const S = {
            faultNode: null, ctx: ctx, kit: kit, layers: layers, world: null, sim: null, state: 'boot', sub: 'market', endKind: null,
            endCanLoad: false, overlays: [], holds: 0, dirty: false, faulted: false, errors: [], seen: new Set(),
            pendingDays: 0, lastFlushAt: 0, loading: false, dying: false, view: null, hud: null, input: null, no3d: false, slow3d: false,
            viewToasted: false, fallingBack: false, timers: new Set(), screens: new Map(), main: null, autosaves: [],
            lastAutoAt: -1e9, refreshers: new Set(), closedConvos: new WeakSet(), disposed: false, size: null,
            pending: new Set(), lastMusicKey: null, freeze: false, overlayOn: false, cardUp: false, closeAsk: null, musicShown: null
        };
        S.now = typeof ctx.now === 'function' ? ctx.now : () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
        const t = ctx.texts.t;
        const fill = ctx.texts.fill;
        let space = null;

        function safe(fn, where) {
            try {
                return fn();
            } catch (err) {
                pushError(err, where);
                return undefined;
            }
        }

        function pushError(err, where) {
            const msg = String(err && err.message ? err.message : err).slice(0, 200);
            S.errors.push(msg);
            if (S.errors.length > 20) S.errors.shift();
            if (!S.seen.has(msg)) {
                if (S.seen.size >= 100) S.seen.clear();
                S.seen.add(msg);
                try {
                    ctx.onError(err, where);
                } catch (e) { /* the logger must never throw */ }
            }
        }
        S.pushError = pushError;

        S.fault = (err, where) => {
            pushError(err, where);
            if (S.state !== 'space' && S.state !== 'hyper') return;
            const fresh = !S.faulted;
            S.faulted = true;
            if (fresh) {
                S.toast('startrader.error.sim', 'bad');
                if (S.state === 'space') safe(() => openOverlay('pause'), 'pause');
            }
        };

        S.toast = (ref, tone) => {
            const r = typeof ref === 'string' ? { key: ref, params: {} } : ref;
            safe(() => kit.toast(r, tone || 'info'), 'toast');
        };

        // Progress notices of the core (a rank that rose, the tycoon): each is logged once and shown here as a good toast.
        S.notices = () => {
            if (!S.world || !ST.player || typeof ST.player.progressNotices !== 'function') return;
            const refs = safe(() => ST.player.progressNotices(S.world), 'notices');
            if (Array.isArray(refs)) refs.forEach((r) => S.toast(r, 'good'));
        };

        // The stored course is checked against the ship and the place; the player reads what became of it (the map need not be open).
        S.courseStep = (world) => {
            if (!world || typeof ST.course !== 'object' || !ST.course || typeof ST.course.step !== 'function') return '';
            const r = safe(() => ST.course.step(world), 'course');
            if (r === 'lost') S.toast('startrader.map.course_lost', 'warn');
            else if (r === 'replanned') S.toast('startrader.map.course_replanned', 'info');
            return typeof r === 'string' ? r : '';
        };

        S.track = (p) => {
            if (!p || typeof p.then !== 'function') return p;
            const q = p.then(null, (err) => pushError(err, 'async')).then(() => S.pending.delete(q));
            S.pending.add(q);
            return q;
        };

        S.isPaused = () => S.overlays.length > 0 || S.holds > 0 || S.faulted;
        S.slots = () => slots();
        S.changed = (reason) => changed(reason);
        S.openOverlay = (name, params) => openOverlay(name, params);
        S.closeOverlay = () => closeOverlay();
        S.transition = (to, params) => transition(to, params);
        S.autosave = (reason) => autosave(reason);
        S.setSetting = (k, v) => setSetting(k, v);
        S.updateDataset = () => updateDataset();
        S.musicCheck = () => musicCheck();
        S.applyPlan = (plan) => applyPlan(plan);
        S.flushClock = () => flushClock();
        S.visibleScreens = () => {
            const list = [];
            if (S.main) list.push(S.main.screen);
            S.overlays.forEach((o) => list.push(o.screen));
            return list;
        };

        // ---- clock and saves ----

        function flushClock() {
            const days = S.pendingDays;
            S.pendingDays = 0;
            S.lastFlushAt = S.now();
            if (days > 0 && S.world && ST.world) safe(() => ST.world.advance(S.world, days), 'advance');
        }

        function slots() {
            let list = null;
            if (ST.save && ST.save.slots) list = safe(() => ST.save.slots(storage), 'slots');
            return Array.isArray(list) && list.length ? list : emptySlots();
        }

        function slotRow(slot) {
            return slots().find((x) => x.slot === slot) || { slot: slot, exists: false };
        }

        function canSave() {
            return S.state === 'hub' && !!S.world && !kit.modalOpen() && S.world.settings.difficulty !== 'hard';
        }

        function canLoad() {
            const running = !!S.world && S.world.settings && S.world.settings.difficulty === 'hard' &&
                (S.state === 'hub' || S.state === 'space' || S.state === 'hyper');
            return !running;
        }

        // Why saving or loading is closed right now (a text key), or '' when it is open: the pause menu keeps both rows and says it.
        function saveBlock() {
            if (canSave() || !S.world) return '';
            if (S.world.settings.difficulty === 'hard') return 'startrader.pause.noSaveHard';
            return S.state === 'hub' ? '' : 'startrader.pause.noSaveFlight';
        }

        function loadBlock() {
            return canLoad() ? '' : 'startrader.pause.noLoadHard';
        }

        function autosave(reason) {
            S.autosaves.push(reason);
            if (S.autosaves.length > 20) S.autosaves.shift();
            const world = S.world;
            if (!world || !world.loc || !world.loc.dock || !ST.save) return false;
            const at = S.now();
            if (FORCED_AUTOSAVES.indexOf(reason) < 0 && at - S.lastAutoAt < ST.flow.AUTOSAVE_MIN_GAP_MS) return false;
            S.lastAutoAt = at;
            flushClock();
            const r = safe(() => ST.save.write(storage, 'auto', world, { now: Date.now() }), 'save');
            if (!r || !r.ok) {
                S.toast('startrader.flow.saveFailed', 'bad');
                return false;
            }
            S.dirty = false;
            if (reason === 'dock') safe(() => kit.toast({ key: 'startrader.flow.autosaved', params: {} }, { tone: 'info', ms: 1600 }), 'toast');
            return true;
        }

        function saveSlot(slot) {
            const key = String(slot);
            if (key === 'auto' || SLOTS.indexOf(key) < 0 || !canSave()) return false;
            flushClock();
            const r = safe(() => ST.save.write(storage, key, S.world, { now: Date.now() }), 'save');
            if (!r || !r.ok) {
                S.toast('startrader.flow.saveFailed', 'bad');
                return false;
            }
            ctx.settings.lastSlot = key;
            ctx.saveSettings();
            S.dirty = false;
            S.toast('startrader.slots.saved', 'good');
            refreshAll('slots');
            return true;
        }

        function slotLabel(slot) {
            return slot === 'auto' ? t('startrader.slots.auto') : fill('startrader.slots.slot', { n: slot });
        }

        async function deleteSlot(slot) {
            const key = String(slot);
            if (SLOTS.indexOf(key) < 0) return false;
            const ok = await kit.confirm({
                titleKey: 'startrader.flow.deleteTitle', danger: true,
                message: { key: 'startrader.flow.deleteText', params: { slot: slotLabel(key) } }
            });
            if (!ok || S.disposed) return false;
            safe(() => ST.save.remove(storage, key), 'save');
            S.toast('startrader.flow.deleted', 'info');
            refreshAll('slots');
            return true;
        }

        function pickContinueSlot() {
            const rows = slots().filter((x) => x.exists && !x.broken);
            if (!rows.length) return null;
            const last = rows.find((x) => x.slot === ctx.settings.lastSlot);
            if (last) return last.slot;
            rows.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
            return rows[0].slot;
        }

        function continueGame() {
            const slot = pickContinueSlot();
            return slot ? loadSlot(slot) : false;
        }

        function loadSlot(slot) {
            const key = String(slot);
            if (SLOTS.indexOf(key) < 0 || !canLoad() || S.state === 'hyper' || S.state === 'boot') return false;
            // in flight everything since the last landing is lost; in the hub the trades since the last save are
            if (S.state === 'space' || (S.state === 'hub' && S.dirty)) {
                const msgKey = S.state === 'space' ? 'startrader.flow.loadInSpace' : 'startrader.flow.loadDirty';
                S.holds += 1;
                S.track(kit.confirm({ titleKey: 'startrader.flow.loadTitle', message: { key: msgKey, params: {} } })
                    .then((ok) => {
                        S.holds -= 1;
                        if (ok && !S.disposed) doLoad(key);
                    }, (err) => {
                        S.holds -= 1;
                        throw err;
                    }));
                return true;
            }
            return doLoad(key);
        }

        function doLoad(slot) {
            const r = ST.save && ST.save.read ? safe(() => ST.save.read(storage, slot), 'save') : null;
            if (!r || !r.ok || !r.world) {
                S.toast(r && LOAD_REASONS.indexOf(r.reason) >= 0 ? 'startrader.reason.' + r.reason : 'startrader.slots.corrupt', 'warn');
                refreshAll('slots');
                return false;
            }
            const world = r.world;
            if (!world.loc || !world.loc.dock) {
                S.toast('startrader.slots.corrupt', 'warn');
                refreshAll('slots');
                return false;
            }
            // A hard save made in flight is a ship left behind: its fate is settled before anything of the running game is touched,
            // so a failure leaves the player where they were, with a message.
            const abandoned = !!(world.settings && world.settings.difficulty === 'hard' && world.flags && world.flags.inFlight === true);
            const res = abandoned ? safe(() => ST.world.death(world, null), 'death') : null;
            if (abandoned && !res) {
                S.toast('startrader.slots.corrupt', 'warn');
                refreshAll('slots');
                return false;
            }
            closeAllOverlays();
            if (space) space.leaveSpace();
            S.sim = null;
            S.world = world;
            S.pendingDays = 0;
            S.dirty = false;
            ctx.settings.lastSlot = slot;
            ctx.saveSettings();
            S.courseStep(world);
            if (abandoned) {
                const auto = slotRow('auto');
                applyPlan(deathPlan(res, !!(auto.exists && !auto.broken), { key: 'startrader.flow.cause.abandoned', params: {} }));
                if (Array.isArray(res.msgs)) res.msgs.slice(0, 3).forEach((m) => S.toast(m, 'good'));
                return true;
            }
            return transition('hub', { tab: 'market' });
        }

        async function createCareer(o, skipConfirm) {
            const auto = slotRow('auto');
            if (!skipConfirm && auto.exists) {
                const ok = await kit.confirm({
                    titleKey: 'startrader.slots.replaceAuto', danger: true,
                    message: { key: auto.broken ? 'startrader.flow.replaceAutoBroken' : 'startrader.slots.replaceAutoText', params: {} }
                });
                if (!ok || S.disposed) return false;
            }
            const world = safe(() => ST.world.create({ seed: o.seed, name: o.name, scenario: o.scenario, difficulty: o.difficulty }), 'world');
            if (!world) return false;
            if (space) space.leaveSpace();
            if (ST.player && typeof ST.player.clearTrip === 'function') ST.player.clearTrip(world);
            S.world = world;
            S.sim = null;
            S.pendingDays = 0;
            S.dirty = false;
            transition('hub', { tab: 'market' });
            autosave('newgame');
            return true;
        }

        function newGame(o) {
            if (S.state !== 'newgame' || !o) return Promise.resolve(false);
            return createCareer(o, false);
        }

        function applyPlan(plan) {
            const world = S.world;
            if (plan.removeAuto && ST.save) safe(() => ST.save.remove(storage, 'auto'), 'save');
            S.sim = null;
            if (world && world.flags) delete world.flags.inFlight;
            if (plan.to === 'hub') {
                transition('hub', { tab: 'status' });
                if (plan.toast) S.toast(plan.toast, 'info');
                autosave('respawn');
                S.musicCheck();
                return;
            }
            S.endCanLoad = !!plan.end.canLoad;
            const summary = world && ST.world ? safe(() => ST.world.summary(world), 'summary') : null;
            transition('end', Object.assign({ summary: summary }, plan.end));
        }

        // The question before a flight is left (quit to title, closing the window); the flight is held while it is open.
        async function askLeaveFlight() {
            const hard = S.world && S.world.settings.difficulty === 'hard';
            S.holds += 1;
            try {
                return await kit.confirm({
                    titleKey: 'startrader.flow.quitTitle', danger: true,
                    message: { key: hard ? 'startrader.flow.quitSpaceHard' : 'startrader.flow.quitSpace', params: {} }
                });
            } finally {
                S.holds -= 1;
                syncOverlayClass();
                claimFocus();
            }
        }

        // The window's before-close answer: no question outside the flight, the quit question in it. When another question is already
        // on the screen (the strained jump, the gate fee, loading in flight, quit to title) the window stays: a second question would wait
        // invisibly in the modal queue behind the first and surface after its answer, unasked. The player answers the open one first.
        // Only a question that is really on the screen keeps the window: the hold counter alone does not (it is released a moment after
        // the answer, and a close request in that gap used to be refused without a question). The question of a close request is
        // remembered until it is answered: a second request meanwhile gets the same answer, so one tick never makes two questions, and
        // the next request after the answer asks again at once.
        function confirmClose() {
            if (S.disposed || (S.state !== 'space' && S.state !== 'hyper')) return Promise.resolve(true);
            const modal = typeof kit.modalOpen === 'function' && kit.modalOpen();
            // the question of an earlier request still on the screen answers this one too; one that is answered (its promise settles a
            // moment later) does not
            if (S.closeAsk && modal) return S.closeAsk.promise;
            if (modal) return Promise.resolve(false);
            const mine = { promise: null };
            mine.promise = (async () => {
                try {
                    return (await askLeaveFlight()) === true;
                } finally {
                    if (S.closeAsk === mine) S.closeAsk = null;
                }
            })();
            S.closeAsk = mine;
            return mine.promise;
        }

        async function quitToTitle(force) {
            if (S.state === 'title' || S.state === 'boot' || S.state === 'hyper') return;
            if (S.state === 'space' && !force) {
                const ok = await askLeaveFlight();
                if (!ok || S.disposed || S.state !== 'space') return;
                flushClock();
            } else if (S.state === 'hub' && S.dirty) {
                autosave('quit');
            } else if (S.state === 'space') {
                flushClock();
            }
            closeAllOverlays();
            if (space) space.leaveSpace();
            S.sim = null;
            S.world = null;
            S.pendingDays = 0;
            S.dirty = false;
            transition('title');
        }

        function continueAfterDeath() {
            if (S.state !== 'end') return;
            if (S.world && ST.player && typeof ST.player.clearTrip === 'function') safe(() => ST.player.clearTrip(S.world), 'trip');
            if (S.endCanLoad && loadSlot('auto')) return;
            S.track(quitToTitle());
        }

        function victory() {
            if (S.state !== 'hub') return;
            goto('end', { kind: 'victory' });
        }

        // ---- screens ----

        // The card of a screen that is missing or failed: what happened, a retry and the way back to the title.
        function faultCard(name, retry) {
            const button = (key, kind, fn) => (typeof kit.button === 'function'
                ? kit.button({ labelKey: key, kind: kind, onClick: fn })
                : kit.el('button', { text: t(key), on: { click: fn } }));
            const buttons = [button('startrader.ui.retry', 'primary', () => safe(retry, 'retry:' + name))];
            // A pane that opened over another screen can be dismissed with the mouse, however often it fails again.
            if (OVERLAYS.indexOf(name) >= 0) buttons.push(button('startrader.ui.close', 'ghost', () => safe(closeOverlay, 'close:' + name)));
            if (S.state !== 'title') buttons.push(button('startrader.pause.quit', 'danger', () => S.track(quitToTitle(true))));
            const title = fill('startrader.error.screen', { name: name });
            const actions = kit.el('div', { className: 'stt-modal__actions' }, buttons);
            const body = typeof kit.panel === 'function'
                ? kit.panel({ tone: 'dark', title: title, children: [actions] }).root
                : kit.el('div', {}, [kit.el('p', { className: 'stt-empty', text: title }), actions]);
            return kit.el('section', { className: ['stt-screen', 'stt-overlay', 'stt-screen--fault'], attrs: { role: 'alert' } }, body);
        }

        function placeholder(name) {
            const rootNode = kit.el('div', { className: ['stt-screen', 'stt-screen--missing'] }, [
                faultCard(name, () => {
                    S.screens.delete(name);
                    if (S.main && S.main.name === name) {
                        const params = S.main.params;
                        unmountMain();
                        mountMain(name, params);
                    }
                })
            ]);
            return { root: rootNode, show() {}, hide() {}, refresh() {}, dispose() {} };
        }

        function clearFault() {
            const node = S.faultNode;
            S.faultNode = null;
            if (node && node.parentNode) node.parentNode.removeChild(node);
            if (node) syncOverlayClass();
        }

        // Shows a main screen; when it throws the failure is logged once and the player gets a card instead of a half-built screen.
        function showMain(name, sc, params) {
            clearFault();
            let failed = false;
            try {
                sc.show(params || {});
            } catch (err) {
                failed = true;
                pushError(err, 'show:' + name);
            }
            if (!failed) return true;
            const node = faultCard(name, () => showMain(name, sc, params));
            S.faultNode = node;
            layers.screen.appendChild(node);
            syncOverlayClass();
            return false;
        }

        function screen(name) {
            let sc = S.screens.get(name);
            if (sc) return sc;
            const mod = ST.screens && ST.screens[name];
            sc = mod && typeof mod.create === 'function' ? safe(() => mod.create(screenCtx), 'screen:' + name) : null;
            if (!sc || !sc.root) sc = placeholder(name);
            S.screens.set(name, sc);
            return sc;
        }

        function worldDock() {
            return S.world && ST.world ? safe(() => ST.world.dock(S.world), 'dock') || null : null;
        }

        function onRefresh(fn) {
            S.refreshers.add(fn);
            return () => S.refreshers.delete(fn);
        }

        // every refresh after a commit (changed() itself stays as it is) looks for new progress notices
        S.refreshers.add(() => S.notices());

        const screenCtx = {
            el: kit.el, kit: kit, t: t, fill: fill, text: ctx.texts.text, fmt: ctx.fmt, world: () => S.world, dock: worldDock,
            sim: () => S.sim, screen: screen, art: ST.art, portraits: ctx.portraits, shipArt: ST.shipArt, planetArt: ST.planetArt,
            sfx: ctx.sfx, settings: ctx.settings, setSetting: (k, v) => setSetting(k, v), onRefresh: onRefresh, signal: ctx.signal,
            reduced: () => ctx.reduced(), isActive: () => ctx.isActive(), layers: { modal: layers.modal, toast: layers.toast }
        };

        function mountMain(name, params) {
            const sc = screen(name);
            if (sc.root.parentNode !== layers.screen) layers.screen.appendChild(sc.root);
            S.main = { name: name, screen: sc, params: params };
            showMain(name, sc, params);
        }

        function unmountMain() {
            if (!S.main) return;
            const sc = S.main.screen;
            S.main = null;
            clearFault();
            safe(() => sc.hide(), 'hide');
            if (sc.root.parentNode) sc.root.parentNode.removeChild(sc.root);
        }

        function updateDataset() {
            const ds = rootEl.dataset;
            ds.sttState = S.state;
            const hub = S.state === 'hub' && S.screens.get('hub');
            ds.sttSub = hub && typeof hub.current === 'function' ? hub.current() || S.sub : (S.state === 'hub' ? S.sub : '');
            ds.sttOverlay = S.overlays.length ? S.overlays[S.overlays.length - 1].name : '';
            ds.sttView = S.view ? S.view.kind : '';
            syncOverlayClass();
            claimFocus();
        }

        // Decision J2: the keys of the game listen on its root element, so after every change of screen or overlay the root holds the
        // focus when the node that had it went away with the old screen. Only while this window is the active one, and never from
        // a field of the game (a text field keeps the focus while the player types).
        function claimFocus() {
            if (S.disposed || typeof rootEl.focus !== 'function') return;
            let active = false;
            try { active = ctx.isActive() === true; } catch (e) { active = false; }
            if (!active) return;
            const doc = rootEl.ownerDocument;
            const at = doc ? doc.activeElement : null;
            if (at && at !== doc.body && at !== doc.documentElement && rootEl.contains(at)) return;
            try { rootEl.focus({ preventScroll: true }); } catch (e) { /* a node that cannot take focus stays as it is */ }
        }
        S.claimFocus = claimFocus;

        // Decision E2: while anything is open over the flight view the game root carries stt-is-overlay (the flight
        // stylesheet hides the HUD buttons and dims the HUD). Nothing counts once the flight is over.
        function overlayOpen() {
            if (S.state !== 'space' && S.state !== 'hyper') return false;
            return S.overlays.length > 0 || S.holds > 0 || S.faulted || !!S.faultNode || !!S.cardUp || kit.modalOpen();
        }

        function syncOverlayClass() {
            const on = overlayOpen();
            if (on !== S.overlayOn) {
                S.overlayOn = on;
                rootEl.classList.toggle('stt-is-overlay', on);
            }
        }
        S.syncOverlay = syncOverlayClass;

        // ---- transitions ----

        function goto(to, params) {
            if (S.disposed) return false;
            const allowed = TRANSITIONS[S.state];
            if (!allowed || allowed.indexOf(to) < 0 || ((to === 'space' || to === 'hyper') && !S.sim)) {
                pushError('goto ' + S.state + ' > ' + to, 'goto');
                return false;
            }
            return transition(to, params);
        }

        function transition(to, params) {
            const p = params || {};
            closeAllOverlays();
            const from = S.state;
            if (from === 'hub' && to === 'hub') {
                S.sub = p.tab || S.sub;
                showMain('hub', screen('hub'), { tab: S.sub, params: p.params });
                updateDataset();
                musicCheck();
                return true;
            }
            if ((from === 'space' || from === 'hyper') && to !== 'space' && to !== 'hyper' && space) space.leaveSpace();
            unmountMain();
            // The title has no career: a world left over from the end screen would show up as a Continue that is not saved.
            if (to === 'title' && from === 'end') {
                S.world = null;
                S.sim = null;
            }
            S.state = to;
            if (to === 'title') {
                mountMain('title', {});
            } else if (to === 'newgame') {
                mountMain('newgame', {});
            } else if (to === 'hub') {
                enterHub(p.tab);
            } else if (to === 'end') {
                S.endKind = p.kind === 'victory' ? 'victory' : 'gameover';
                mountMain(S.endKind, S.endKind === 'victory' ? {} : p);
                if (S.endKind === 'victory') autosave('victory');
            }
            updateDataset();
            musicCheck();
            return true;
        }

        function enterHub(tab) {
            S.sub = tab || 'market';
            if (space) {
                safe(() => space.hideStage(), 'stage');
                safe(() => space.forceInputOff(), 'input');
            }
            mountMain('hub', { tab: S.sub });
        }

        // ---- overlays ----

        function overlayParams(name, params) {
            const p = params || {};
            if (name === 'load') return Object.assign({ mode: 'load' }, p);
            if (name === 'save') return Object.assign({}, p, { mode: 'save' });
            if (name === 'map') return Object.assign({ from: 'space', sim: S.sim, mode: 'system' }, p);
            if (name === 'status') return Object.assign({ from: 'space', section: 'ship', sim: S.sim }, p);
            return p;
        }

        function openOverlay(name, params) {
            const allowed = OVERLAYS_IN[S.state] || [];
            if (allowed.indexOf(name) < 0 || S.overlays.length >= MAX_OVERLAYS) return false;
            if (S.overlays.some((o) => o.name === name)) return false;
            if (name === 'save' && !canSave()) return false;
            const sc = screen(name === 'save' ? 'load' : name);
            const p = overlayParams(name, params);
            sc.root.classList.add('stt-overlay');
            layers.overlay.appendChild(sc.root);
            S.overlays.push({ name: name, screen: sc, params: p });
            if (name === 'comm' && p.convo) S.commConvo = { convo: p.convo, sim: p.sim || null };
            if (S.state === 'space' && space) space.onPauseChange();
            let shown = true;
            try {
                sc.show(p);
            } catch (err) {
                shown = false;
                pushError(err, 'show:' + name);
            }
            if (!shown) {
                // An overlay that cannot show is closed again: the player is never left behind a broken pane.
                const idx = S.overlays.findIndex((o) => o.screen === sc);
                while (idx >= 0 && S.overlays.length > idx) closeOverlay();
                S.toast({ key: 'startrader.error.screen', params: { name: name } }, 'bad');
                updateDataset();
                return false;
            }
            updateDataset();
            return true;
        }

        function closeOverlay() {
            const top = S.overlays.pop();
            if (!top) return;
            safe(() => top.screen.hide(), 'hide');
            top.screen.root.classList.remove('stt-overlay');
            if (top.screen.root.parentNode) top.screen.root.parentNode.removeChild(top.screen.root);
            if (top.name === 'comm') S.commConvo = null;
            if (!S.overlays.length) S.faulted = false;
            if (S.state === 'space' && space) space.onPauseChange();
            updateDataset();
        }

        function closeAllOverlays() {
            while (S.overlays.length) closeOverlay();
        }

        function back() {
            if (S.overlays.length) {
                closeOverlay();
                return;
            }
            if (S.state === 'newgame') goto('title');
            else if (S.state === 'end' && S.endKind === 'victory') goto('hub', { tab: S.sub || 'market' });
            else if (S.state === 'end') {
                S.world = null;
                S.sim = null;
                goto('title');
            }
        }

        function tab(id, params) {
            if (S.state === 'hub') {
                S.sub = id;
                showMain('hub', screen('hub'), { tab: id, params: params });
                updateDataset();
            } else if (S.state === 'space' && (id === 'status' || id === 'map')) {
                openOverlay(id, params);
            }
        }

        // ---- refresh ----

        function refreshAll(reason) {
            const seen = new Set();
            const touch = (sc) => {
                if (!sc || seen.has(sc)) return;
                seen.add(sc);
                safe(() => sc.refresh(), 'refresh');
            };
            if (S.main) touch(S.main.screen);
            S.overlays.forEach((o) => touch(o.screen));
            Array.from(S.refreshers).forEach((fn) => safe(() => fn(reason), 'onRefresh'));
        }

        function changed(reason) {
            if (reason !== 'slots') S.dirty = true;
            refreshAll(reason);
        }

        // ---- settings ----

        function setSetting(key, value) {
            if (!Object.prototype.hasOwnProperty.call(DEFAULTS, key)) return;
            const next = sanitize(Object.assign({}, ctx.settings, { [key]: value }));
            ctx.settings[key] = next[key];
            const v = next[key];
            if (key === 'music' && ctx.music) safe(() => ctx.music.setVolume(v), 'music');
            else if (key === 'sfx' && ctx.sfx) safe(() => ctx.sfx.setVolume(v), 'sfx');
            else if (key === 'muted') {
                if (ctx.music) safe(() => ctx.music.setMuted(v), 'music');
                if (ctx.sfx) safe(() => ctx.sfx.setMuted(v), 'sfx');
            } else if (key === 'grain') rootEl.classList.toggle('stt-grain', v);
            else if (key === 'reducedMotion') rootEl.classList.toggle('stt-reduced', ctx.reduced());
            else if (key === 'textSize') { rootEl.dataset.sttText = v; if (S.size) resize(S.size.w, S.size.h, S.size.dpr); }
            if (space) space.applySetting(key);
            ctx.saveSettings();
            updateDataset();
            refreshAll('settings');
        }

        // ---- music ----

        function musicCheck() {
            if (!ctx.music || S.disposed) return;
            const dock = S.state === 'hub' ? worldDock() : null;
            const overlay = S.state === 'end' ? S.endKind : (S.overlays.length ? S.overlays[S.overlays.length - 1].name : null);
            const hubScreen = S.state === 'hub' ? S.screens.get('hub') : null;
            const tab = hubScreen && typeof hubScreen.current === 'function' ? hubScreen.current() || S.sub : S.sub;
            const raw = musicFor(S.state, overlay, S.world, S.sim, dock, { tab: tab });
            const m = raw ? (S.musicGate || (S.musicGate = createMusicGate())).step(raw, S.now()) : null;
            if (!m) return;
            const p = m.params || {};
            const key = m.id + '|' + (p.key !== undefined ? p.key : JSON.stringify(p));
            if (key === S.lastMusicKey) return;
            // The key is what was asked for last, whether the player took it, delayed it or dropped a pending change for it:
            // a request that went back to the playing track must not leave the key of the cancelled one behind.
            safe(() => ctx.music.setSituation(m.id, m.params, { immediate: true, quick: m.quick }), 'music');
            S.lastMusicKey = key;
        }

        // The title shows only whether the music is held back (the unlock chip); the settings show the state itself. A message that
        // changes neither (a repeated play, an acknowledgement of the same state) repaints nothing: a refresh under a pressed button
        // must never happen without a reason.
        function musicChanged(st) {
            if (!st || S.disposed) return;
            const next = String(st.state);
            const prev = S.musicShown;
            rootEl.dataset.sttMusic = next;
            if (next === prev) return;
            S.musicShown = next;
            layers.music.classList.toggle('stt-is-open', next === 'blocked');
            const refresh = (name) => {
                const sc = S.screens.get(name);
                if (sc) safe(() => sc.refresh(), 'refresh');
            };
            if ((prev === 'blocked') !== (next === 'blocked')) refresh('title');
            refresh('settings');
        }

        // ---- keys ----

        function editable(el) {
            if (!el || !el.tagName) return false;
            const tag = String(el.tagName).toUpperCase();
            return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
        }

        function onKey(ev) {
            if (ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey || editable(ev.target)) return;
            if (!ctx.isActive() || kit.modalOpen()) return;
            // A held Escape would open the pause menu and close it again on the next repeat.
            if (ev.repeat && ev.key === 'Escape') return;
            const top = S.overlays[S.overlays.length - 1];
            const taken = () => ev.preventDefault();
            if (top && typeof top.screen.key === 'function' && safe(() => top.screen.key(ev), 'key')) {
                taken();
                return;
            }
            if (!top && S.main && typeof S.main.screen.key === 'function' && safe(() => S.main.screen.key(ev), 'key')) {
                taken();
                return;
            }
            const key = ev.key;
            // In flight the input module owns the keys; without it Escape still opens the pause menu.
            if (S.state === 'space' && !top && S.input) return;
            if (key === 'F1') {
                if (openOverlay('help', { topic: 'controls' })) taken();
                return;
            }
            if (key === 'Escape') {
                if (top) closeOverlay();
                else if (S.state === 'hub' || S.state === 'space') openOverlay('pause');
                else if (S.state === 'newgame' || S.state === 'end') back();
                else return;
                taken();
                return;
            }
            if (S.state === 'hub' && !top) {
                const tabs = ST.screens && ST.screens.hub && ST.screens.hub.TABS ? ST.screens.hub.TABS : [];
                const n = /^[1-9]$/.test(key) ? Number(key) - 1 : -1;
                if (n >= 0 && n < tabs.length) {
                    tab(tabs[n]);
                    taken();
                } else if (key === 'l' || key === 'L') {
                    launchFlight();
                    taken();
                }
            }
        }

        function launchFlight() {
            if (space) space.launch();
        }

        // ---- resize ----

        function resize(w, h, dpr) {
            // A hidden window reports 0 x 0: keep the last real size so no view is built or resized to nothing.
            if (!(w > 0) || !(h > 0)) return;
            S.size = { w: w, h: h, dpr: dpr };
            const z = FL.textZoom(ctx.settings); // the DOM layers are zoomed by the text size: lay out by the zoomed size
            rootEl.classList.toggle('stt-w-narrow', w / z < 1000);
            rootEl.classList.toggle('stt-w-compact', w / z < 820);
            rootEl.classList.toggle('stt-h-short', h / z < 640);
            if (space) space.resize(w, h, dpr);
            S.visibleScreens().forEach((sc) => {
                if (typeof sc.resize === 'function') safe(() => sc.resize(w, h), 'resize');
            });
        }

        // ---- actions ----

        const actions = {
            goto: goto, back: back, newGame: newGame, continueGame: continueGame, loadSlot: loadSlot, saveSlot: saveSlot,
            deleteSlot: deleteSlot, slots: slots, canSave: canSave, canLoad: canLoad, saveBlock: saveBlock, loadBlock: loadBlock, openOverlay: openOverlay,
            overlay: openOverlay, closeOverlay: closeOverlay, tab: tab, launch: launchFlight,
            setNav: (nav) => (space ? space.setNav(nav) : Promise.resolve(false)),
            course: () => (ST.course && S.world ? ST.course.get(S.world) : null),
            nextHop: () => (ST.course && S.world ? ST.course.nextHop(S.world) : null),
            endComm: (convo) => { if (space) space.endComm(convo); },
            continueAfterDeath: continueAfterDeath, victory: victory, quitToTitle: quitToTitle, setSetting: setSetting,
            changed: changed, commit: changed, toast: (ref, tone) => S.toast(ref, tone),
            music: () => (ctx.music ? ctx.music.state() : { state: 'unavailable' }), isActive: () => ctx.isActive()
        };

        screenCtx.actions = actions;
        space = ST.flowSpace && ST.flowSpace.create ? ST.flowSpace.create(S) : null;

        // ---- debug ----

        function settled() {
            const wait = () => (S.pending.size ? Promise.all(Array.from(S.pending)).then(wait) : Promise.resolve());
            return wait();
        }

        function firstDockId() {
            const list = S.world && ST.world && ST.galaxy ? safe(() => ST.galaxy.dockables(ST.world.system(S.world)), []) : [];
            return list && list[0] ? list[0].id : null;
        }

        const debug = {
            get autosaves() { return S.autosaves.slice(); },
            settled: settled,
            async newGame(opts) {
                const o = Object.assign({ seed: 'debug-seed', scenario: 'trader', difficulty: 'normal', name: 'Debug' }, opts || {});
                closeAllOverlays();
                if (space) space.leaveSpace();
                S.sim = null;
                S.world = null;
                const ok = await createCareer(o, true);
                if (S.world) S.world.flags.debug = true;
                await settled();
                return ok ? S.world : null;
            },
            goto: goto,
            // For picture jobs and tests: opens an overlay through the function the game itself uses. The comm overlay
            // without its own conversation opens the one with the hailed ship, if a hail is open.
            overlay(name, params) {
                if (typeof name !== 'string') return false;
                if (S.world) S.world.flags.debug = true;
                const p = Object.assign({}, params || {});
                if (name === 'comm' && !p.convo && S.sim && S.sim.hail && ST.dialogue && ST.dialogue.open) {
                    const convo = safe(() => ST.dialogue.open(S.world, S.sim, S.sim.hail), 'debug.comm');
                    if (convo) {
                        p.convo = convo;
                        p.sim = S.sim;
                    }
                }
                return openOverlay(name, p);
            },
            launch() { return !!space && space.launch(); },
            dock(dockId) {
                if (S.state !== 'space' || !S.sim) return false;
                const id = dockId || firstDockId();
                if (!id) return false;
                S.world.flags.debug = true;
                S.flushClock();
                S.sim.end = { kind: 'dock', dockId: id };
                space.handleEnd();
                return true;
            },
            give(spec) {
                const w = S.world;
                if (!w || !spec) return null;
                w.flags.debug = true;
                if (spec.credits) ST.player.addCredits(w, spec.credits, 'debug');
                Object.keys(spec.cargo || {}).forEach((id) => ST.player.addCargo(w, id, spec.cargo[id], 0, false));
                if (spec.item) ST.ships.fit(w.player.ship, spec.item.slot, spec.item.index, spec.item.id);
                Object.keys(spec.rep || {}).forEach((key) => ST.player.addRep(w, key, spec.rep[key]));
                if (typeof spec.fuel === 'number') w.player.ship.fuel = spec.fuel;
                changed('debug');
                return w;
            },
            spawn(spec) {
                if (!S.sim || !S.world) return 0;
                S.world.flags.debug = true;
                const ent = ST.sim.spawn(S.sim, S.world, spec);
                return ent && ent.id ? ent.id : 0;
            },
            step(n, input) {
                if (!S.sim || !S.world || !space) return [];
                S.world.flags.debug = true;
                return space.debugStep(Math.max(0, Math.floor(n === undefined ? 1 : n)), input);
            },
            snapshot() {
                const sim = S.sim;
                const w = S.world;
                const ms = ctx.music && ctx.music.state ? ctx.music.state() : null;
                return {
                    ready: S.state !== 'boot', state: S.state, sub: state().sub, overlay: S.overlays.length ? S.overlays[S.overlays.length - 1].name : null,
                    paused: S.state === 'space' && S.isPaused(), view: S.view ? S.view.kind : null, fps: space ? space.fps() : 0,
                    dictKeys: 0, locale: ctx.locale, day: w ? w.day : 0, credits: w ? w.player.credits : 0, loc: w ? w.loc : null,
                    hull: w ? w.player.ship.hull : null, cargoUsed: w && ST.ships ? ST.ships.cargoUsed(w.player, w) : 0,
                    course: w && ST.course ? ST.course.get(w) : null, autosaves: S.autosaves.slice(),
                    sim: sim ? {
                        tick: sim.tick, ents: sim.ents.length, shots: sim.shots.length, pods: sim.pods.length, alert: sim.alert,
                        speed: sim.speed, cruise: sim.cruise, autopilot: sim.autopilot, hail: sim.hail || null
                    } : null,
                    music: ms ? ms.state : 'off', errors: S.errors.slice()
                };
            },
            setView(kind) { return space ? space.setView(kind) : null; },
            freeze(on) { S.freeze = !!on; return S.freeze; },
            sim: () => S.sim,
            world: () => S.world
        };

        function state() {
            const hub = S.state === 'hub' ? S.screens.get('hub') : null;
            return {
                state: S.state, sub: S.state === 'hub' ? (hub && typeof hub.current === 'function' ? hub.current() || S.sub : S.sub) : null,
                overlay: S.overlays.length ? S.overlays[S.overlays.length - 1].name : null,
                paused: S.state === 'space' && S.isPaused(), view: S.view ? S.view.kind : null, world: S.world, sim: S.sim,
                dirty: S.dirty, errors: S.errors.slice()
            };
        }

        rootEl.addEventListener('keydown', onKey, { signal: ctx.signal });

        function start() {
            if (S.state !== 'boot') return;
            if (space) space.start();
            goto('title');
        }

        function dispose() {
            if (S.disposed) return;
            if (space) space.dispose();
            S.disposed = true;
            S.screens.forEach((sc) => safe(() => sc.dispose(), 'dispose'));
            S.screens.clear();
            S.overlays.length = 0;
            S.main = null;
            if (space) space.disposeParts();
            S.refreshers.clear();
        }

        return {
            start: start, goto: goto, state: state, actions: actions, resize: resize, dispose: dispose, musicChanged: musicChanged,
            setActive: () => { if (space) space.checkActive(); }, debug: debug, autosave: autosave, confirmClose: confirmClose, claimFocus: claimFocus
        };
    }

    ST.flow = {
        create: create, STATES: STATES, OVERLAYS: OVERLAYS, TRANSITIONS: TRANSITIONS, OVERLAYS_IN: OVERLAYS_IN, ACTION_MAP: ACTION_MAP,
        DT: DT, MAX_FRAME: 0.1, MAX_STEPS: FL.MAX_STEPS, CLOCK_FLUSH_MS: 1000, HYPER_SECONDS: 3, HYPER_SECONDS_REDUCED: 1.2,
        HYPER_GRACE_MS: 2000, DEATH_DELAY: 1.5, AUTOSAVE_MIN_GAP_MS: 2000, SETSYSTEM_TIMEOUT_MS: 8000, LOOP_RETRY_MS: 250, LOADING_CARD_MS: 300, IDLE_INPUT: IDLE_INPUT,
        stepCount: stepCount, routeEvent: routeEvent, musicFor: musicFor, archetypeFor: archetypeFor, deathPlan: deathPlan,
        settings: { KEY: 'aurago.desktop.startrader.settings.v1', DEFAULTS: DEFAULTS, sanitize: sanitize }, storage: makeStorage
    };
})(typeof window !== 'undefined' ? window : globalThis);
