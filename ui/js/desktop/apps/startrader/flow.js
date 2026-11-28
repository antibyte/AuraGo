/* StarTrader flow: the state machine of one window session (states, overlays, saves, settings, music cues, actions). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const STATES = ['boot', 'title', 'newgame', 'hub', 'space', 'hyper', 'end'];
    const OVERLAYS = ['pause', 'map', 'load', 'save', 'settings', 'help', 'comm', 'status'];
    const TRANSITIONS = {
        boot: ['title'], title: ['newgame', 'hub', 'end'], newgame: ['title', 'hub'], hub: ['hub', 'space', 'end', 'title'],
        space: ['hub', 'hyper', 'end', 'title'], hyper: ['space'], end: ['hub', 'title', 'newgame']
    };
    const OVERLAYS_IN = {
        boot: [], title: ['load', 'settings', 'help'], newgame: ['help'], hub: ['pause', 'load', 'save', 'settings', 'help', 'comm'],
        space: ['pause', 'map', 'load', 'settings', 'help', 'comm', 'status'], hyper: [], end: ['load']
    };
    const ACTION_MAP = {
        pause: 'openPause', map: 'openMap', status: 'openStatus', help: 'openHelp', view: 'toggleView', hail: 'hail', dock: 'dock',
        jump: 'jump', autopilot: 'autopilot', cruise: 'cruise', board: 'board', target_next: 'targetHostile',
        target_nearest: 'targetNearest', target_cycle: 'targetNext', warp: 'warp', zoom_in: 'zoomIn', zoom_out: 'zoomOut',
        cloak: 'cloak'
    };
    const DT = 1 / 60;
    const SLOTS = ['auto', '1', '2', '3'];
    const FORCED_AUTOSAVES = ['newgame', 'launch', 'respawn', 'victory'];
    const MAX_OVERLAYS = 2;
    const LOAD_REASONS = ['too_big', 'json', 'format', 'version', 'invalid'];
    const STORAGE_PREFIX = 'aurago.desktop.startrader.';
    const MAX_VALUE_CHARS = 1048576;
    const IDLE_INPUT = Object.freeze({ thrust: 0, turn: 0, fire: false, fire2: false, aimX: 0, aimY: 0, aim: false, boost: false });

    const DEFAULTS = Object.freeze({
        music: 0.7, sfx: 0.8, muted: false, quality: 'auto', view: '3d', reducedMotion: false, grain: true, controls: 'keys',
        lastSlot: 'auto'
    });
    const ENUMS = {
        quality: ['auto', 'low', 'medium', 'high', 'ultra'], view: ['3d', '2d'], controls: ['keys', 'mouse'], lastSlot: SLOTS
    };

    // ---- settings and storage (pure) ----

    function level(v, def) {
        const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
        return Math.round(Math.min(1, Math.max(0, n)) * 20) / 20;
    }

    function sanitize(raw) {
        const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        const out = {
            music: level(o.music, DEFAULTS.music), sfx: level(o.sfx, DEFAULTS.sfx), muted: o.muted === true,
            quality: DEFAULTS.quality, view: DEFAULTS.view, reducedMotion: o.reducedMotion === true,
            grain: typeof o.grain === 'boolean' ? o.grain : DEFAULTS.grain, controls: DEFAULTS.controls, lastSlot: DEFAULTS.lastSlot
        };
        Object.keys(ENUMS).forEach((key) => {
            if (typeof o[key] === 'string' && ENUMS[key].indexOf(o[key]) >= 0) out[key] = o[key];
        });
        return out;
    }

    function makeStorage(ls) {
        const mem = new Map();
        const allowed = (key) => typeof key === 'string' && key.indexOf(STORAGE_PREFIX) === 0;
        return {
            get(key) {
                if (!allowed(key)) return null;
                if (ls) {
                    try {
                        const v = ls.getItem(key);
                        return v === undefined || v === null ? null : String(v);
                    } catch (e) {
                        return null;
                    }
                }
                return mem.has(key) ? mem.get(key) : null;
            },
            set(key, value) {
                if (!allowed(key)) return false;
                const text = String(value);
                if (text.length > MAX_VALUE_CHARS) return false;
                if (ls) {
                    try {
                        ls.setItem(key, text);
                        return true;
                    } catch (e) {
                        return false;
                    }
                }
                mem.set(key, text);
                return true;
            },
            remove(key) {
                if (!allowed(key)) return;
                if (ls) {
                    try {
                        ls.removeItem(key);
                    } catch (e) { /* nothing to remove */ }
                    return;
                }
                mem.delete(key);
            }
        };
    }

    // ---- pure flow logic ----

    function stepCount(acc, dtReal, speed) {
        const a = acc + dtReal * speed;
        let steps = Math.floor(a / DT + 1e-9);
        if (steps > ST.flow.MAX_STEPS) return { steps: ST.flow.MAX_STEPS, acc: 0 };
        if (steps < 0) steps = 0;
        return { steps: steps, acc: Math.max(0, a - steps * DT) };
    }

    const ROUTES = {
        fire: ['view', 'sfx'], hit: ['view', 'sfx'], shield: ['view', 'sfx'], disabled: ['view'], blast: ['view'], collide: ['view'],
        explode: ['view', 'sfx'], kill: ['view', 'hud'], crime: ['sfx', 'hud'], death: ['view'], spawn: ['view', 'hud'],
        despawn: ['view'], jumpin: ['view', 'sfx'], jumpout: ['view', 'sfx'], dock: [], launch: ['view', 'sfx'], pod: ['view'],
        scoop: ['view', 'sfx', 'hud'], board: [], hail: ['sfx', 'hud'], msg: ['sfx', 'hud'], alarm: ['sfx', 'hud'],
        charge: ['sfx', 'hud'], cruise: ['sfx', 'hud'], warp: ['hud']
    };
    const ROUTE_ORDER = ['view', 'sfx', 'hud', 'law', 'missions'];
    const SIM_TYPES_FALLBACK = ['kill', 'explode', 'board', 'dock', 'jumpout', 'crime'];

    function routeEvent(ev, playerId) {
        if (!ev || typeof ev.type !== 'string') return [];
        const set = new Set(ROUTES[ev.type] || []);
        if (ev.type === 'shield' && ev.id === playerId) set.add('hud');
        if (ev.type === 'dock' && ev.id === playerId) set.add('sfx');
        if (ev.type === 'crime' || ev.type === 'kill') set.add('law');
        const types = ST.missions && Array.isArray(ST.missions.SIM_TYPES) ? ST.missions.SIM_TYPES : SIM_TYPES_FALLBACK;
        if (types.indexOf(ev.type) >= 0) set.add('missions');
        return ROUTE_ORDER.filter((k) => set.has(k));
    }

    function archetypeFor(world, dock) {
        const ids = ST.musicTracks && ST.musicTracks.ARCHETYPES ? ST.musicTracks.ARCHETYPES : null;
        const known = (a) => (!ids || Object.prototype.hasOwnProperty.call(ids, a)) && typeof a === 'string';
        if (dock && dock.clan) return 'pirate';
        if (!world || !ST.diplomacy || !ST.world || !ST.factions) return 'frontier';
        let ownerKey = null;
        try {
            ownerKey = ST.diplomacy.ownerKey(world.seed, ST.world.diplo(world), world.loc.s);
        } catch (e) {
            ownerKey = null;
        }
        if (!ownerKey) return 'frontier';
        const faction = ST.factions.get(world.seed, ownerKey);
        if (!faction) return 'frontier';
        if (faction.kind === 'clan') return 'pirate';
        return known(faction.archetype) ? faction.archetype : 'frontier';
    }

    function musicFor(state, overlay, world, sim, dock) {
        const mt = ST.musicTracks;
        if (!mt || !mt.paramsFor || state === 'boot') return null;
        const ok = (id) => (Array.isArray(mt.SITUATIONS) ? mt.SITUATIONS.indexOf(id) >= 0 : true);
        let out = null;
        try {
            if (state === 'title' || state === 'newgame' || !world) {
                out = { id: 'title', params: mt.paramsFor('title', 0, 'league') };
            } else {
                const here = dock || (state === 'hub' && ST.world ? ST.world.dock(world) : null);
                let id = null;
                if (state === 'hub') id = here ? mt.portSituation(here) : 'port_frontier';
                else if (state === 'space') id = sim ? mt.flightSituation(sim) : 'cruise';
                else if (state === 'hyper') id = 'hyper';
                else if (state === 'end') id = overlay === 'victory' ? 'win' : 'loss';
                if (!id) return null;
                out = { id: id, params: mt.paramsFor(world.seed, world.loc.g, archetypeFor(world, here || null)) };
            }
        } catch (e) {
            return null;
        }
        return out && ok(out.id) ? out : null;
    }

    function deathPlan(res, autoExists, cause) {
        const outcome = res && res.outcome;
        const fee = res && res.fee ? res.fee : 0;
        if (outcome === 'rescued') {
            return { to: 'hub', removeAuto: false, toast: { key: 'startrader.flow.rescued', params: { cr: { cr: fee } } }, end: null };
        }
        if (outcome === 'pod') {
            return { to: 'hub', removeAuto: false, toast: { key: 'startrader.flow.podded', params: {} }, end: null };
        }
        if (outcome === 'gameover') {
            return { to: 'end', removeAuto: true, toast: null, end: { kind: 'gameover', cause: cause, canLoad: false } };
        }
        return { to: 'end', removeAuto: false, toast: null, end: { kind: 'gameover', cause: cause, canLoad: !!autoExists } };
    }

    // ---- the session ----

    function create(appCtx) {
        const ctx = appCtx;
        const kit = ctx.kit;
        const layers = ctx.layers;
        const rootEl = ctx.root;
        const storage = ctx.storage;
        const emptySlots = () => SLOTS.map((slot) => ({ slot: slot, exists: false }));
        const S = {
            ctx: ctx, kit: kit, layers: layers, world: null, sim: null, state: 'boot', sub: 'market', endKind: null,
            endCanLoad: false, overlays: [], holds: 0, dirty: false, faulted: false, errors: [], seen: new Set(),
            pendingDays: 0, lastFlushAt: 0, loading: false, dying: false, view: null, hud: null, input: null, no3d: false,
            viewToasted: false, fallingBack: false, timers: new Set(), screens: new Map(), main: null, autosaves: [],
            lastAutoAt: -1e9, refreshers: new Set(), closedConvos: new WeakSet(), disposed: false, size: null,
            pending: new Set(), lastMusicKey: null, freeze: false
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
            const rows = slots().filter((x) => x.exists);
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
            if (S.state === 'space') {
                S.holds += 1;
                S.track(kit.confirm({ titleKey: 'startrader.flow.loadTitle', message: { key: 'startrader.flow.loadInSpace', params: {} } })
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
            if (ST.course && ST.course.step) safe(() => ST.course.step(world), 'course');
            if (world.settings && world.settings.difficulty === 'hard' && world.flags && world.flags.inFlight === true) {
                const auto = slotRow('auto');
                const res = safe(() => ST.world.death(world, null), 'death');
                if (!res) return false;
                applyPlan(deathPlan(res, !!auto.exists, { key: 'startrader.flow.cause.abandoned', params: {} }));
                return true;
            }
            return transition('hub', { tab: 'market' });
        }

        async function createCareer(o, skipConfirm) {
            if (!skipConfirm && slotRow('auto').exists) {
                const ok = await kit.confirm({
                    titleKey: 'startrader.slots.replaceAuto', danger: true,
                    message: { key: 'startrader.slots.replaceAutoText', params: {} }
                });
                if (!ok || S.disposed) return false;
            }
            const world = safe(() => ST.world.create({ seed: o.seed, name: o.name, scenario: o.scenario, difficulty: o.difficulty }), 'world');
            if (!world) return false;
            if (space) space.leaveSpace();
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

        async function quitToTitle() {
            if (S.state === 'title' || S.state === 'boot' || S.state === 'hyper') return;
            if (S.state === 'space') {
                const hard = S.world && S.world.settings.difficulty === 'hard';
                S.holds += 1;
                let ok = false;
                try {
                    ok = await kit.confirm({
                        titleKey: 'startrader.flow.quitTitle', danger: true,
                        message: { key: hard ? 'startrader.flow.quitSpaceHard' : 'startrader.flow.quitSpace', params: {} }
                    });
                } finally {
                    S.holds -= 1;
                }
                if (!ok || S.disposed || S.state !== 'space') return;
                flushClock();
            } else if (S.state === 'hub' && S.dirty) {
                autosave('quit');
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
            if (S.endCanLoad && loadSlot('auto')) return;
            S.track(quitToTitle());
        }

        function victory() {
            if (S.state !== 'hub') return;
            goto('end', { kind: 'victory' });
        }

        // ---- screens ----

        function placeholder(name) {
            const rootNode = kit.el('div', { className: ['stt-screen', 'stt-screen--missing'] }, [
                kit.el('p', { className: 'stt-empty', text: fill('startrader.error.screen', { name: name }) })
            ]);
            return { root: rootNode, show() {}, hide() {}, refresh() {}, dispose() {} };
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

        const screenCtx = {
            el: kit.el, kit: kit, t: t, fill: fill, text: ctx.texts.text, fmt: ctx.fmt, world: () => S.world, dock: worldDock,
            sim: () => S.sim, screen: screen, art: ST.art, portraits: ctx.portraits, shipArt: ST.shipArt, planetArt: ST.planetArt,
            sfx: ctx.sfx, settings: ctx.settings, setSetting: (k, v) => setSetting(k, v), onRefresh: onRefresh, signal: ctx.signal,
            reduced: () => ctx.reduced(), isActive: () => ctx.isActive(), layers: { modal: layers.modal, toast: layers.toast }
        };

        function mountMain(name, params) {
            const sc = screen(name);
            if (sc.root.parentNode !== layers.screen) layers.screen.appendChild(sc.root);
            S.main = { name: name, screen: sc };
            safe(() => sc.show(params || {}), 'show:' + name);
        }

        function unmountMain() {
            if (!S.main) return;
            const sc = S.main.screen;
            S.main = null;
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
        }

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
                const hub = screen('hub');
                safe(() => hub.show({ tab: S.sub, params: p.params }), 'show:hub');
                updateDataset();
                musicCheck();
                return true;
            }
            if ((from === 'space' || from === 'hyper') && to !== 'space' && to !== 'hyper' && space) space.leaveSpace();
            unmountMain();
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
                space.hideStage();
                space.forceInputOff();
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
            safe(() => sc.show(p), 'show:' + name);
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
                const hub = screen('hub');
                safe(() => hub.show({ tab: id, params: params }), 'show:hub');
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
            const m = musicFor(S.state, overlay, S.world, S.sim, dock);
            if (!m) return;
            const p = m.params || {};
            const key = m.id + '|' + (p.key !== undefined ? p.key : JSON.stringify(p));
            if (key === S.lastMusicKey) return;
            const ok = safe(() => ctx.music.setSituation(m.id, m.params), 'music');
            if (ok !== false) S.lastMusicKey = key;
        }

        function musicChanged(st) {
            if (!st || S.disposed) return;
            rootEl.dataset.sttMusic = String(st.state);
            layers.music.classList.toggle('stt-is-open', st.state === 'blocked');
            ['title', 'settings'].forEach((name) => {
                const sc = S.screens.get(name);
                if (sc) safe(() => sc.refresh(), 'refresh');
            });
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
            if (S.state === 'space' && !top) return;
            if (key === 'F1') {
                if (openOverlay('help', { topic: 'controls' })) taken();
                return;
            }
            if (key === 'Escape') {
                if (top) closeOverlay();
                else if (S.state === 'hub') openOverlay('pause');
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
            S.size = { w: w, h: h, dpr: dpr };
            rootEl.classList.toggle('stt-w-narrow', w < 1000);
            rootEl.classList.toggle('stt-w-compact', w < 820);
            rootEl.classList.toggle('stt-h-short', h < 640);
            if (space) space.resize(w, h, dpr);
            S.visibleScreens().forEach((sc) => {
                if (typeof sc.resize === 'function') safe(() => sc.resize(w, h), 'resize');
            });
        }

        // ---- actions ----

        const actions = {
            goto: goto, back: back, newGame: newGame, continueGame: continueGame, loadSlot: loadSlot, saveSlot: saveSlot,
            deleteSlot: deleteSlot, slots: slots, canSave: canSave, canLoad: canLoad, openOverlay: openOverlay,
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
            setActive: () => { if (space) space.checkActive(); }, debug: debug, autosave: autosave
        };
    }

    ST.flow = {
        create: create, STATES: STATES, OVERLAYS: OVERLAYS, TRANSITIONS: TRANSITIONS, OVERLAYS_IN: OVERLAYS_IN, ACTION_MAP: ACTION_MAP,
        DT: DT, MAX_FRAME: 0.1, MAX_STEPS: 30, CLOCK_FLUSH_MS: 1000, HYPER_SECONDS: 3, HYPER_SECONDS_REDUCED: 1.2,
        HYPER_GRACE_MS: 2000, DEATH_DELAY: 1.5, AUTOSAVE_MIN_GAP_MS: 2000, SETSYSTEM_TIMEOUT_MS: 8000, IDLE_INPUT: IDLE_INPUT,
        stepCount: stepCount, routeEvent: routeEvent, musicFor: musicFor, archetypeFor: archetypeFor, deathPlan: deathPlan,
        settings: { KEY: 'aurago.desktop.startrader.settings.v1', DEFAULTS: DEFAULTS, sanitize: sanitize }, storage: makeStorage
    };
})(typeof window !== 'undefined' ? window : globalThis);
