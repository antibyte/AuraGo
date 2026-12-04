/* StarTrader flow-space: main loop, view lifecycle, event router, hyperspace and death sequence of ST.flow. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SIM_TYPES_FALLBACK = ['kill', 'explode', 'board', 'dock', 'jumpout', 'crime'];

    function simTypes() {
        return ST.missions && Array.isArray(ST.missions.SIM_TYPES) ? ST.missions.SIM_TYPES : SIM_TYPES_FALLBACK;
    }

    function secondsPerDay() {
        const k = ST.world && ST.world.K;
        return k && k.SECONDS_PER_DAY > 0 ? k.SECONDS_PER_DAY : 144;
    }

    function playerEnt(sim) {
        try {
            return sim && ST.sim && ST.sim.player ? ST.sim.player(sim) : null;
        } catch (e) {
            return null;
        }
    }

    function create(S) {
        const C = ST.flow;
        const loops = {};
        const loopTry = {};
        let rafId = 0;
        let lastT = 0;
        let acc = 0;
        let wasActive = true;
        let musicClock = 0;
        let watchBucket = -1;
        const failToasted = new Set();
        let hyperToken = 0;
        let hyperState = null;
        let deathT = 0;
        let lastModeKey = '';
        let fpsFrames = [];
        let actionsBound = false;
        let started = false;
        const fv = ST.flowSpaceView && ST.flowSpaceView.create ? ST.flowSpaceView.create(S, { fallback: (reason) => S.track(fallback2D(reason)), slow: () => tooSlow() }) : null;

        S.endSeen = null;
        S.commFor = null;
        S.commConvo = null;
        S.deathCause = null;
        S.deathDone = false;
        S.viewBusy = false;
        S.gateOk = null;
        S.freeze = false;
        S.modelWait = false;

        // ---- small helpers ----

        function guard(fn, where) {
            try {
                return fn();
            } catch (err) {
                S.fault(err, where);
                return undefined;
            }
        }

        function hudMsg(ref, tone) {
            if (!ref) return;
            if (S.hud && S.hud.message) {
                try {
                    S.hud.message(ref, { tone: tone || 'info' });
                    return;
                } catch (e) { /* fall through to the toast */ }
            }
            S.toast(ref, tone === 'bad' || tone === 'alert' ? 'bad' : (tone === 'warn' ? 'warn' : 'info'));
        }

        function report(kind, r) {
            if (!r || r === true || r.ok === true) return;
            let ref = null;
            if (ST.hud && ST.hud.refusal) ref = guard(() => ST.hud.refusal(kind, r), 'hud');
            if (!ref) ref = r.deny || (r.reason && typeof r.reason === 'object' ? r.reason : { key: 'startrader.reason.generic', params: {} });
            hudMsg(ref, 'warn');
        }

        function reasonRef(r) {
            if (r && r.deny) return r.deny;
            return { key: 'startrader.reason.' + (r && r.reason ? r.reason : 'generic'), params: {} };
        }

        function inFlightState() {
            return S.state === 'space' || S.state === 'hyper';
        }

        // ---- input mode ----

        function flying() {
            return S.state === 'space' && !S.isPaused() && !S.loading && !S.dying && !S.viewBusy && !!S.view;
        }

        function syncInput() {
            const inp = S.input;
            if (!inp) return;
            const fly = flying();
            const key = fly ? 'flight:' + S.view.kind + ':' + (S.view.canvas ? 1 : 0) : 'off';
            if (key === lastModeKey) return;
            lastModeKey = key;
            guard(() => {
                if (!fly) {
                    inp.setMode('off');
                    return;
                }
                const view = S.view;
                inp.setMode('flight', view.kind === '2d' ? {
                    canvas: view.canvas, toWorld: (px, py) => (view.screenToWorld ? view.screenToWorld(px, py) : null),
                    origin: () => { const p = playerEnt(S.sim); return p ? { x: p.x, y: p.y } : { x: 0, y: 0 }; }
                } : null);
            }, 'input');
        }

        function forceInputOff() {
            lastModeKey = '';
            if (S.input) guard(() => S.input.setMode('off'), 'input');
            lastModeKey = 'off';
        }

        function showStage(on) {
            [S.ctx.layers.stage, S.ctx.layers.hud].forEach((layer) => {
                layer.classList.toggle('stt-is-hidden', !on);
                if (on) layer.removeAttribute('hidden');
                else layer.setAttribute('hidden', '');
            });
        }

        // ---- activity ----

        function checkActive() {
            const a = !!S.ctx.isActive();
            if (a === wasActive) return a;
            wasActive = a;
            if (!a) {
                guard(() => { if (S.ctx.sfx) S.ctx.sfx.suspend(); }, 'sfx');
                guard(() => { if (S.ctx.music) S.ctx.music.suspend(); }, 'music');
                if (S.state === 'space' && S.overlays.length === 0) S.openOverlay('pause');
            } else {
                guard(() => { if (S.ctx.sfx) S.ctx.sfx.resume(); }, 'sfx');
                guard(() => { if (S.ctx.music && !S.ctx.settings.muted) S.ctx.music.resume(); }, 'music');
            }
            return a;
        }

        // ---- views ----

        function viewOpts() {
            return Object.assign({
                host: S.ctx.layers.stage, settings: () => S.ctx.settings, signal: S.ctx.signal, reduced: () => S.ctx.reduced(),
                seed: S.world ? S.world.seed : '', t: S.ctx.texts.t, fmt: S.ctx.fmt
            }, fv ? fv.options() : { onFallback: () => { S.track(fallback2D('lost')); } });
        }

        function wantedKind() {
            return S.ctx.settings.view === '3d' && !S.no3d && !S.slow3d ? '3d' : '2d';
        }

        function makeView(kind) {
            let v = null;
            if (kind === '3d' && !S.no3d) {
                v = ST.view3d && ST.view3d.create ? guard(() => ST.view3d.create(viewOpts()), 'view3d') || null : null;
                if (!v) {
                    S.no3d = true;
                    notice2d(fv ? fv.failureReason() : 'error');
                }
            }
            if (!v && ST.view2d && ST.view2d.create) v = guard(() => ST.view2d.create(viewOpts()), 'view2d') || null;
            if (v && S.size) guard(() => v.resize(S.size.w, S.size.h, S.size.dpr), 'view');
            return v;
        }

        function disposeView() {
            const v = S.view;
            S.view = null;
            if (fv) fv.clear();
            if (v) guard(() => v.dispose(), 'view');
        }

        function ensureView() {
            const want = wantedKind();
            if (S.view && S.view.kind !== want && !(want === '3d' && S.no3d)) disposeView();
            if (!S.view) S.view = makeView(want);
            return S.view;
        }

        function withTimeout(p, ms) {
            return new Promise((resolve, reject) => {
                const id = root.setTimeout(() => reject(new Error('setSystem timeout')), ms);
                const done = (fn) => (v) => {
                    root.clearTimeout(id);
                    S.timers.delete(id);
                    fn(v);
                };
                S.timers.add(id);
                Promise.resolve(p).then(done(resolve), done(reject));
            });
        }

        function setSystem() {
            const view = S.view;
            if (!view) return Promise.resolve();
            return withTimeout(view.setSystem({ world: S.world, sim: S.sim }), C.SETSYSTEM_TIMEOUT_MS);
        }

        async function setSystemOrFallback() {
            try {
                await setSystem();
            } catch (err) {
                S.pushError(err, 'setSystem');
                await fallback2D('error');
            }
        }

        async function fallback2D(reason) {
            if (S.disposed || S.fallingBack) return;
            if (!inFlightState()) {
                disposeView();
                S.no3d = true;
                return;
            }
            S.fallingBack = true;
            S.viewBusy = true;
            try {
                disposeView();
                S.no3d = true;
                S.view = makeView('2d');
                if (S.view && S.sim) await setSystem().catch((err) => S.pushError(err, 'setSystem'));
                notice2d(reason);
            } finally {
                S.fallingBack = false;
                S.viewBusy = false;
                lastModeKey = '';
                syncInput();
                S.updateDataset();
            }
        }

        // The 3D view reported itself too slow (the player was told): the 2D view takes over for this session. The setting stays, and an
        // explicit choice of 3D (the view key, the settings) tries it again. It runs from a timer: the view must not be disposed inside its own frame.
        function tooSlow() {
            if (S.disposed || !S.view || S.view.kind !== '3d') return;
            S.slow3d = true;
            const id = root.setTimeout(() => {
                S.timers.delete(id);
                if (S.disposed || !S.slow3d || !S.view || S.view.kind !== '3d') return;
                if (S.state === 'space' && S.sim) S.track(switchView());
                else if (S.state !== 'space' && S.state !== 'hyper') disposeView();
            }, 0);
            S.timers.add(id);
        }

        function notice2d(reason) {
            if (fv) fv.notice(reason);
            else S.toast('startrader.flow.view2d', 'warn');
        }

        async function switchView() {
            if (!S.sim || S.viewBusy) return;
            S.viewBusy = true;
            const cardOwner = !S.loading;
            const cold = cardOwner && coldView();
            if (cardOwner) {
                S.loading = true;
                showLoading(cold);
            }
            try {
                if (cold) await paintYield();
                disposeView();
                S.view = makeView(wantedKind());
                if (S.view) {
                    await setSystemOrFallback();
                    await waitModels(S.view);
                } else {
                    noView();
                }
            } finally {
                if (cardOwner) {
                    S.loading = false;
                    hideLoading();
                }
                S.viewBusy = false;
                lastModeKey = '';
                syncInput();
                S.updateDataset();
            }
        }

        function toggleView() {
            if (!S.view || S.state !== 'space') return;
            const want = S.view.kind === '3d' ? '2d' : '3d';
            if (want === '3d' && S.no3d) {
                S.toast('startrader.flow.view2d', 'warn');
                return;
            }
            // setSetting runs applySetting('view'), which starts the switch.
            S.setSetting('view', want);
        }

        function ensureHud() {
            if (S.hud || !ST.hud || !ST.hud.create) return;
            S.hud = guard(() => ST.hud.create({
                host: S.ctx.layers.hud, el: S.kit.el, t: S.ctx.texts.t, fill: S.ctx.texts.fill, text: S.ctx.texts.text,
                settings: () => S.ctx.settings, lang: S.ctx.locale, fmt: S.ctx.fmt, signal: S.ctx.signal,
                onAction: (id) => runAction(id)
            }), 'hud') || null;
            if (!S.guideHud && ST.hudGuide) S.guideHud = guard(() => ST.hudGuide.create({ host: (S.hud && S.hud.root) || S.ctx.layers.hud, el: S.kit.el, t: S.ctx.texts.t, settings: () => S.ctx.settings }), 'guide') || null;
        }

        function ensureInput() {
            if (S.input || !ST.input || !ST.input.create) return;
            S.input = guard(() => ST.input.create({
                isActive: () => S.ctx.isActive(), settings: () => S.ctx.settings, touchHost: S.ctx.layers.hud,
                t: S.ctx.texts.t, signal: S.ctx.signal
            }), 'input') || null;
            bindActions();
        }

        // One path for a flight action, whether it comes from a key, a touch button or a HUD button (decision E3).
        function runAction(action) {
            const name = (C.ACTION_MAP || {})[action];
            const fn = name ? ac.handlers[name] : null;
            if (typeof fn !== 'function') return false;
            if (S.state !== 'space' || S.overlays.length || !S.sim || S.dying || S.loading || S.isPaused()) return false;
            guard(fn, 'action:' + action);
            return true;
        }

        function bindActions() {
            if (actionsBound || !S.input || !S.input.on) return;
            actionsBound = true;
            const map = C.ACTION_MAP || {};
            Object.keys(map).forEach((action) => {
                if (typeof ac.handlers[map[action]] !== 'function') return;
                guard(() => S.input.on(action, () => { runAction(action); }), 'input');
            });
        }

        function camera(cmd) {
            const p = S.view && S.view.camera ? guard(() => S.view.camera(cmd), 'camera') : null;
            if (p && p.catch) p.catch(() => null);
        }

        // ---- flight actions (their own module; without it the keys do nothing) ----

        const noActions = {
            handlers: {}, presetNav() {}, setNav: () => Promise.resolve(false), cancelComm() {}, checkHail() {}, endComm() {},
            withMissionNews: (fn) => ({ value: fn(), news: null }), showNews() {}
        };
        const ac = ST.flowSpaceActions && ST.flowSpaceActions.create
            ? ST.flowSpaceActions.create(S, { guard: guard, hudMsg: hudMsg, report: report, camera: camera, syncInput: syncInput, toggleView: toggleView })
            : noActions;
        const presetNav = (sim) => ac.presetNav(sim);
        const cancelComm = () => ac.cancelComm();
        const checkHail = () => ac.checkHail();

        // ---- audio loops ----

        function stopLoop(name) {
            const h = loops[name];
            if (!h) return;
            delete loops[name];
            guard(() => h.stop(), 'sfx');
        }

        function stopAllLoops() {
            Object.keys(loops).forEach(stopLoop);
        }

        // A loop that cannot start (audio still locked) is asked for again only a few times a second, not every frame.
        function startLoop(name, opts) {
            if (loops[name] || !S.ctx.sfx) return loops[name] || null;
            const at = S.now();
            if (loopTry[name] !== undefined && at - loopTry[name] < C.LOOP_RETRY_MS) return null;
            const h = guard(() => S.ctx.sfx.loop(name, opts), 'sfx');
            if (h) {
                loops[name] = h;
                delete loopTry[name];
            } else {
                loopTry[name] = at;
            }
            return h || null;
        }

        function applyCue(cue) {
            if (!cue || !S.ctx.sfx) return;
            if (cue.stop) {
                stopLoop(cue.name);
                return;
            }
            if (cue.loop) startLoop(cue.name, cue.opts);
            else S.ctx.sfx.play(cue.name, cue.opts);
        }

        function updateLoops(sim, paused) {
            if (!S.ctx.sfx) return;
            const p = playerEnt(sim);
            if (S.state !== 'space' || paused || !p) {
                stopAllLoops();
                return;
            }
            const ctl = p.ctl || {};
            const engine = startLoop('engine');
            if (engine) guard(() => engine.set({ throttle: Math.max(0, ctl.thrust || 0), boost: ctl.boost ? 1 : 0 }), 'sfx');
            const beaming = (p.mounts || []).some((m) => m && m.beam > 0);
            if (beaming) startLoop('beam');
            else stopLoop('beam');
            if (!sim.jump) stopLoop('jump_charge');
        }

        // ---- event router ----

        function route(ev) {
            const world = S.world;
            const sim = S.sim;
            const playerId = sim ? sim.playerId : 1;
            if ((ev.type === 'crime' || ev.type === 'kill') && ST.law && ST.law.onSimEvent) {
                guard(() => ST.law.onSimEvent(world, ev), 'law');
            }
            if (ev.type === 'kill' && typeof S.notices === 'function') guard(() => S.notices(), 'notices');
            if (simTypes().indexOf(ev.type) >= 0 && ST.missions && ST.missions.onEvent) {
                guard(() => {
                    const res = ST.missions.onEvent(world, ev);
                    if (res && Array.isArray(res.msgs)) res.msgs.forEach((m) => hudMsg(m, 'info'));
                    toastSimFailures(world, res);
                }, 'missions');
            }
            if (ev.type === 'hail' && ev.state === 'cancel') cancelComm();
            if (ev.type === 'death' && ev.id === playerId) beginDeath(ev);
            if (ST.sfx && ST.sfx.eventSound && S.ctx.sfx) {
                guard(() => {
                    const p = playerEnt(sim) || { x: 0, y: 0 };
                    const cue = ST.sfx.eventSound(ev, { playerId: playerId, x: p.x, y: p.y });
                    if (!cue) return;
                    (Array.isArray(cue) ? cue : [cue]).forEach(applyCue);
                }, 'sfx');
            }
        }


        function runWatch(sim) {
            const bucket = Math.floor((sim.tick || 0) / 60);
            if (bucket === watchBucket) return;
            watchBucket = bucket;
            if (!ST.missions || !ST.missions.watch) return;
            guard(() => {
                const w = ST.missions.watch(S.world, sim);
                if (!w) return;
                (w.specs || []).forEach((spec) => ST.sim.spawn(sim, S.world, spec));
                (w.msgs || []).forEach((m) => hudMsg(m, 'info'));
            }, 'watch');
        }

        // ---- sim end: dock, jump, death ----

        function handleEnd() {
            const sim = S.sim;
            const end = sim ? sim.end : null;
            if (!end || S.endSeen === end) return;
            S.endSeen = end;
            if (end.kind === 'death') beginDeath(null);
            else if (end.kind === 'dock') doLand(end.dockId);
            else if (end.kind === 'jump' || end.kind === 'gate') doJump(end);
        }

        function refuse(r) {
            hudMsg(reasonRef(r), 'warn');
            guard(() => ST.sim.resume(S.sim, r && r.reason), 'sim');
            S.endSeen = null;
        }

        // The clock flush can fail an active mission (deadline passed, escort lost): the core only writes the log, so the player
        // gets a toast naming it. Active missions are snapshotted first; the ones now marked failed are the news.
        function missionSnapshot() {
            const world = S.world;
            const mod = ST.missions;
            const before = [];
            if (world && mod && typeof mod.active === 'function' && typeof mod.describeTitle === 'function') {
                guard(() => mod.active(world).forEach((m) => before.push({ m: m, title: mod.describeTitle(world, m) })), 'missions');
            }
            return before;
        }

        function toastFailed(before) {
            ST.flowLogic.failedMissions(before).forEach((b) => {
                S.toast({ key: 'startrader.flow.missionFailed', params: { title: b.title } }, 'bad');
            });
        }

        // A mission that fails through a sim event (escort, passenger or rescue target destroyed) gets its toast and the error sound once.
        function toastSimFailures(world, res) {
            if (!res || !Array.isArray(res.changed) || !ST.missions || typeof ST.missions.describeTitle !== 'function') return;
            ST.flowLogic.newFailures(res.changed, failToasted).forEach((m) => {
                const title = ST.missions.describeTitle(world, m);
                S.toast({ key: 'startrader.flow.missionFailed', params: { title: title } }, 'bad');
                if (S.ctx.sfx) guard(() => S.ctx.sfx.play('error'), 'sfx');
            });
        }

        function flushClockNews() {
            const before = S.pendingDays > 0 ? missionSnapshot() : [];
            S.flushClock();
            toastFailed(before);
        }

        function doLand(dockId) {
            const sim = S.sim;
            const world = S.world;
            flushClockNews();
            const landed = ac.withMissionNews(() => guard(() => ST.world.land(world, sim, dockId), 'land'));
            const r = landed.value;
            if (r === undefined && S.faulted) return;
            if (r && r.ok === false) {
                refuse(r);
                return;
            }
            leaveSpace();
            S.sim = null;
            delete world.flags.inFlight;
            S.transition('hub', { tab: 'market' });
            S.autosave('dock');
            ac.showNews(landed.news);
        }

        function doJump(end) {
            const sim = S.sim;
            const world = S.world;
            const gate = end.kind === 'gate';
            forceInputOff();
            flushClockNews();
            const fromS = world.loc.s;
            const missionsBefore = missionSnapshot();
            const jumped = ac.withMissionNews(() => guard(() => (gate ? ST.world.gateJump(world, sim) : ST.world.jump(world, sim, end.toS, { strain: end.strain === true })), 'jump'));
            toastFailed(missionsBefore);
            const r = jumped.value;
            if (r === undefined && S.faulted) return;
            if (r && r.ok === false) {
                refuse(r);
                syncInput();
                return;
            }
            const courseResult = S.courseStep(world);
            const next = guard(() => ST.sim.create(world, { from: gate ? 'gate' : 'jump', fromS: fromS }), 'sim');
            if (!next) return;
            // arrival: name the system; when the course ended here, say what comes next
            guard(() => S.toast(ST.flowLogic.arrivalToast(courseResult, ST.world.system(world).name), 'info'), 'arrive');
            presetNav(next);
            S.gateOk = null;
            ac.showNews(jumped.news);
            if (r && r.strained) {
                const days = Math.round((r.days || 0) * 10) / 10;
                guard(() => hudMsg({ key: 'startrader.log.strain', params: { system: ST.world.system(world).name, days: { days: days } } }, 'warn'), 'strain');
            }
            S.track(startHyper(next));
        }

        async function startHyper(next) {
            const token = ++hyperToken;
            stopAllLoops();
            S.transition('hyper');
            const reduced = S.ctx.reduced();
            const duration = reduced ? C.HYPER_SECONDS_REDUCED : C.HYPER_SECONDS;
            const view = S.view;
            let midRan = false;
            let done = false;
            let timer = 0;
            hyperState = { next: next };
            const finish = async () => {
                if (done || token !== hyperToken) return;
                done = true;
                if (timer) {
                    root.clearTimeout(timer);
                    S.timers.delete(timer);
                }
                if (!midRan) {
                    midRan = true;
                    S.sim = next;
                    resetSimState();
                    await setSystemOrFallback();
                }
                hyperState = null;
                if (S.disposed || S.state !== 'hyper') return;
                S.transition('space');
                lastModeKey = '';
                syncInput();
                camera('jumpin');
                S.musicCheck(true);
            };
            if (!view) {
                S.sim = next;
                midRan = true;
                resetSimState();
                await finish();
                return;
            }
            const mid = () => {
                midRan = true;
                S.sim = next;
                resetSimState();
                return setSystemOrFallback();
            };
            let p;
            try {
                p = view.hyper({ duration: duration, palette: ST.world.galaxy(S.world).palette, mid: mid });
            } catch (err) {
                p = Promise.reject(err);
            }
            timer = root.setTimeout(() => {
                S.timers.delete(timer);
                finish().catch((err) => S.pushError(err, 'hyper'));
            }, duration * 1000 + C.HYPER_GRACE_MS);
            S.timers.add(timer);
            try {
                await p;
            } catch (err) {
                S.pushError(err, 'hyper');
                if (!midRan) {
                    midRan = true;
                    S.sim = next;
                    resetSimState();
                    await fallback2D('error');
                }
            }
            await finish();
        }

        function beginDeath(ev) {
            if (S.dying || !S.sim) return;
            S.dying = true;
            deathT = 0;
            S.deathDone = false;
            const killerId = (ev && ev.killer) || (S.sim.end && S.sim.end.killer) || 0;
            const killer = killerId ? guard(() => ST.sim.ent(S.sim, killerId), 'sim') : null;
            S.deathCause = killer
                ? { key: 'startrader.flow.cause.killedBy', params: { name: killer.name } }
                : { key: 'startrader.flow.cause.lost', params: {} };
            forceInputOff();
        }

        function finishDeath() {
            if (S.deathDone) return;
            S.deathDone = true;
            const sim = S.sim;
            const world = S.world;
            const autoRow = S.slots().find((x) => x.slot === 'auto');
            const autoExists = !!(autoRow && autoRow.exists && !autoRow.broken);
            flushClockNews();
            const died = ac.withMissionNews(() => guard(() => ST.world.death(world, sim), 'death'));
            // A death that could not be settled (res is empty) still ends the flight: the plan for no result is the end screen.
            const res = died.value;
            leaveSpace();
            S.applyPlan(C.deathPlan(res, autoExists, S.deathCause || { key: 'startrader.flow.cause.lost', params: {} }));
            ac.showNews(died.news);
        }

        function resetSimState() {
            acc = 0;
            watchBucket = -1;
            S.endSeen = null;
            S.commFor = null;
            S.commConvo = null;
            S.dying = false;
            S.deathDone = false;
            S.deathCause = null;
            deathT = 0;
        }

        // ---- space lifecycle ----

        const loading = ST.flowSpaceLoading && ST.flowSpaceLoading.create
            ? ST.flowSpaceLoading.create(S, { guard: guard, wantedKind: wantedKind })
            : { show() {}, hide() {}, waitModels: () => Promise.resolve(), paintYield: () => Promise.resolve(), coldView: () => false, dispose() {} };
        const showLoading = (immediate) => loading.show(immediate);
        const hideLoading = () => loading.hide();
        const waitModels = (view) => loading.waitModels(view);
        const paintYield = () => loading.paintYield();
        const coldView = () => loading.coldView();

        // Neither view could be built: the flight stays held behind the pause menu (Load and Quit are there) and Resume tries again.
        function noView() {
            S.toast('startrader.error.view', 'bad');
            S.faulted = true;
            guard(() => S.openOverlay('pause'), 'pause');
        }

        async function enterSpace(camCmd) {
            S.loading = true;
            forceInputOff();
            const cold = coldView();
            showLoading(cold);
            try {
                if (cold) await paintYield();
                if (S.disposed || S.state !== 'space') return;
                ensureView();
                if (!S.view) {
                    noView();
                    return;
                }
                await setSystemOrFallback();
                if (S.disposed || S.state !== 'space') return;
                await waitModels(S.view);
                if (S.disposed || S.state !== 'space') return;
                ensureHud();
                ensureInput();
                showStage(true);
                if (S.size && S.view) guard(() => S.view.resize(S.size.w, S.size.h, S.size.dpr), 'view');
                camera(camCmd);
            } catch (err) {
                S.fault(err, 'enterSpace');
            } finally {
                S.loading = false;
                hideLoading();
                lastModeKey = '';
                syncInput();
                S.musicCheck(true);
            }
        }

        function leaveSpace() {
            hyperToken += 1;
            hyperState = null;
            hideLoading();
            stopAllLoops();
            forceInputOff();
            showStage(false);
            S.loading = false;
            S.dying = false;
            S.faulted = false;
        }

        function launch() {
            const world = S.world;
            if (S.state !== 'hub' || !world) return false;
            if (!ST.world || !ST.sim) {
                S.toast('startrader.error.modules', 'bad');
                return false;
            }
            const hard = world.settings && world.settings.difficulty === 'hard';
            if (hard) world.flags.inFlight = true;
            S.autosave('launch');
            const dockId = world.loc.dock;
            const r = guard(() => ST.world.launch(world), 'launch');
            if (!r || r.ok === false) {
                delete world.flags.inFlight;
                if (hard) S.autosave('launch');
                if (r) S.toast(reasonRef(r), 'warn');
                return false;
            }
            // a ship bought or repaired in port may no longer fly the stored course
            S.courseStep(world);
            const sim = guard(() => ST.sim.create(world, { from: 'dock', dockId: dockId }), 'sim');
            if (!sim) return false;
            S.dirty = true;
            S.sim = sim;
            S.pendingDays = 0;
            S.lastFlushAt = S.now();
            resetSimState();
            presetNav(sim);
            S.gateOk = null;
            S.transition('space');
            const entered = enterSpace('launch');
            S.track(entered);
            // launchHint: how to plan a course when there is none, else the keys of a short trip for the first flights
            S.track(entered.then(() => {
                if (S.sim !== sim || S.state !== 'space' || S.disposed) return;
                const key = ST.hudGuide && ST.hudGuide.quiet(world) ? null : guard(() => ST.flowLogic.launchHint(world, sim), 'hint');
                if (key) S.toast(key, 'info');
            }));
            return true;
        }

        // ---- frame ----

        function simStepOnce(input) {
            const sim = S.sim;
            ST.sim.step(sim, S.world, S.dying ? C.IDLE_INPUT : input);
            S.pendingDays += (sim.speed || 1) * C.DT / secondsPerDay();
            // the time a quick travel would have taken at full cruise speed (set by the sim at the drop-out)
            if (sim.flags && sim.flags.clockExtra > 0) {
                S.pendingDays += sim.flags.clockExtra / secondsPerDay();
                sim.flags.clockExtra = 0;
            }
        }

        function postEvents(events) {
            for (let i = 0; i < events.length; i++) route(events[i]);
            const sim = S.sim;
            if (!sim) return;
            runWatch(sim);
            if (sim.end) handleEnd();
            if (S.sim === sim && S.state === 'space') checkHail();
        }

        function readInput() {
            return S.input ? S.input.read() : C.IDLE_INPUT;
        }

        function simFrame(dt, now) {
            // A flight without a view is held: nothing may run where the player cannot see it.
            const paused = S.isPaused() || S.loading || S.viewBusy || (S.state === 'space' && !S.view);
            let events = [];
            const sim = S.sim;
            if (!sim || !S.world) return;
            if (S.state === 'space' && !paused && !S.freeze) {
                let ok = true;
                const r = C.stepCount(acc, dt, 1);
                acc = r.acc;
                if (r.steps > 0) {
                    try {
                        for (let i = 0; i < r.steps; i++) simStepOnce(readInput());
                        events = ST.sim.drain(sim) || [];
                    } catch (err) {
                        ok = false;
                        S.fault(err, 'sim');
                    }
                }
                if (S.pendingDays > 0 && now - S.lastFlushAt >= C.CLOCK_FLUSH_MS) flushClockNews();
                if (ok) postEvents(events);
                if (S.dying && S.sim === sim) {
                    deathT += dt;
                    if (deathT >= C.DEATH_DELAY) finishDeath();
                }
            }
            if (S.sim !== sim || !inFlightState() || S.disposed) return;
            updateLoops(sim, paused);
            const view = S.view;
            if (!view || ((S.viewBusy || S.loading) && !S.modelWait)) return;
            const hyper = S.state === 'hyper';
            const hold = paused || hyper;
            const frame = {
                sim: S.sim, world: S.world, alpha: !hold && sim.speed === 1 ? acc / C.DT : 1, dt: dt, now: now,
                events: hold ? [] : events, paused: hold, viewKind: view.kind,
                view: { state: S.state, overlay: S.overlays.length ? S.overlays[S.overlays.length - 1].name : null, hyper: hyper }
            };
            try {
                view.render(frame);
            } catch (err) {
                S.pushError(err, 'render');
                fallback2D('error').catch((e) => S.pushError(e, 'fallback'));
                return;
            }
            if (S.hud && S.state === 'space') guard(() => S.hud.update(S.sim, S.world, frame), 'hud');
            if (S.guideHud) guard(() => S.guideHud.update(S.state === 'space' ? S.sim : null, S.world, frame), 'guide');
        }

        function frame(ts) {
            const now = S.now();
            let dt = (now - lastT) / 1000;
            lastT = now;
            if (!(dt > 0)) dt = 0;
            dt = Math.min(dt, C.MAX_FRAME);
            fpsFrames.push(dt);
            if (fpsFrames.length > 60) fpsFrames.shift();
            if (!checkActive()) return ts;
            S.syncOverlay();
            const shown = S.visibleScreens();
            for (let i = 0; i < shown.length; i++) {
                const sc = shown[i];
                if (typeof sc.frame === 'function') guard(() => sc.frame(dt), 'screen');
            }
            if (S.state === 'space' || S.state === 'hyper') simFrame(dt, now);
            musicClock += dt;
            if (musicClock >= 0.5) {
                musicClock = 0;
                S.musicCheck(false);
            }
            return ts;
        }

        function loop(ts) {
            rafId = 0;
            if (S.disposed) return;
            schedule();
            try {
                frame(ts);
            } catch (err) {
                S.fault(err, 'frame');
            }
        }

        function schedule() {
            if (!S.disposed && typeof root.requestAnimationFrame === 'function') rafId = root.requestAnimationFrame(loop);
        }

        function start() {
            if (started) return;
            started = true;
            lastT = S.now();
            schedule();
        }

        function stopLoop2() {
            if (rafId && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(rafId);
            rafId = 0;
            started = false;
        }

        function fps() {
            if (!fpsFrames.length) return 0;
            const sum = fpsFrames.reduce((a, b) => a + b, 0);
            return sum > 0 ? Math.round(fpsFrames.length / sum) : 0;
        }

        // ---- debug stepping ----

        function debugStep(n, input) {
            const prev = S.freeze;
            S.freeze = true;
            const out = [];
            try {
                const sim = S.sim;
                for (let i = 0; i < n && sim && S.sim === sim && S.state === 'space'; i++) {
                    simStepOnce(input || C.IDLE_INPUT);
                    const events = ST.sim.drain(sim) || [];
                    for (let k = 0; k < events.length; k++) out.push(events[k]);
                    postEvents(events);
                    if (S.dying && S.sim === sim) {
                        deathT += C.DT;
                        if (deathT >= C.DEATH_DELAY) finishDeath();
                    }
                }
            } catch (err) {
                S.fault(err, 'debug.step');
            }
            flushClockNews();
            S.freeze = prev;
            return out;
        }

        function applySetting(key) {
            if (key === 'quality' && S.view && S.view.setQuality) guard(() => S.view.setQuality(S.ctx.settings.quality), 'view');
            else if (key === 'view') {
                // choosing a view in the settings or with the view key is explicit: a 3D choice tries 3D again
                if (S.ctx.settings.view === '3d') S.slow3d = false;
                if (S.state === 'space' && S.view && S.view.kind !== wantedKind()) S.track(switchView());
                else if (S.state !== 'space' && S.state !== 'hyper' && S.view && S.view.kind !== wantedKind()) disposeView();
            } else if ((key === 'grain' || key === 'reducedMotion') && S.view && S.view.setOptions) {
                guard(() => S.view.setOptions({ grain: S.ctx.settings.grain, reducedMotion: S.ctx.reduced() }), 'view');
            }
        }

        function resize(w, h, dpr) {
            if (S.view) guard(() => S.view.resize(w, h, dpr), 'view');
        }

        function setView(kind) {
            if (kind !== '2d' && kind !== '3d') return null;
            // setSetting also runs applySetting('view'), which switches or drops the view as needed.
            S.setSetting('view', kind);
            if (kind === '3d' && S.no3d) return S.view ? S.view.kind : '2d';
            return kind;
        }

        function dispose() {
            stopLoop2();
            stopAllLoops();
            S.timers.forEach((id) => root.clearTimeout(id));
            S.timers.clear();
        }

        function disposeParts() {
            if (S.hud) guard(() => S.hud.dispose(), 'hud');
            S.hud = null;
            if (S.guideHud) guard(() => S.guideHud.dispose(), 'guide');
            S.guideHud = null;
            if (S.input) guard(() => S.input.dispose(), 'input');
            S.input = null;
            disposeView();
        }

        return {
            start: start, launch: launch, enterSpace: enterSpace, leaveSpace: leaveSpace, hideStage: () => showStage(false),
            onPauseChange: () => {
                syncInput();
                if (S.isPaused()) stopAllLoops();
                else if (S.state === 'space' && S.sim && !S.view && !S.loading && !S.viewBusy) S.track(enterSpace('launch'));
            }, syncInput: syncInput, setNav: (nav) => ac.setNav(nav),
            endComm: (convo) => ac.endComm(convo), handleEnd: handleEnd, debugStep: debugStep, applySetting: applySetting, resize: resize,
            setView: setView, dispose: dispose, disposeParts: disposeParts, fps: fps, camera: camera, toggleView: toggleView,
            forceInputOff: forceInputOff, checkActive: checkActive, resetSimState: resetSimState,
        };
    }

    ST.flowSpace = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
