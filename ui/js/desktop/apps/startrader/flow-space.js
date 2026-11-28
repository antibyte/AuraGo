/* StarTrader flow-space: main loop, view lifecycle, event router, flight actions, hyperspace and death sequence of ST.flow. */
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

    function hypot(x, y) {
        return Math.sqrt(x * x + y * y);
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
        let rafId = 0;
        let lastT = 0;
        let acc = 0;
        let wasActive = true;
        let musicClock = 0;
        let watchBucket = -1;
        let hyperToken = 0;
        let hyperState = null;
        let deathT = 0;
        let lastModeKey = '';
        let fpsFrames = [];
        let actionsBound = false;
        let started = false;
        const fv = ST.flowSpaceView && ST.flowSpaceView.create ? ST.flowSpaceView.create(S, { fallback: (reason) => S.track(fallback2D(reason)) }) : null;

        S.endSeen = null;
        S.commFor = null;
        S.commConvo = null;
        S.deathCause = null;
        S.deathDone = false;
        S.viewBusy = false;
        S.gateOk = null;
        S.freeze = false;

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
                seed: S.world ? S.world.seed : '', t: S.ctx.texts.t
            }, fv ? fv.options() : { onFallback: () => { S.track(fallback2D('lost')); } });
        }

        function wantedKind() {
            return S.ctx.settings.view === '3d' && !S.no3d ? '3d' : '2d';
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

        function notice2d(reason) {
            if (fv) fv.notice(reason);
            else S.toast('startrader.flow.view2d', 'warn');
        }

        async function switchView() {
            if (!S.sim || S.viewBusy) return;
            S.viewBusy = true;
            try {
                disposeView();
                S.view = makeView(wantedKind());
                await setSystemOrFallback();
            } finally {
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
                settings: () => S.ctx.settings, lang: S.ctx.locale, fmt: S.ctx.fmt, signal: S.ctx.signal
            }), 'hud') || null;
        }

        function ensureInput() {
            if (S.input || !ST.input || !ST.input.create) return;
            S.input = guard(() => ST.input.create({
                isActive: () => S.ctx.isActive(), settings: () => S.ctx.settings, touchHost: S.ctx.layers.hud,
                t: S.ctx.texts.t, signal: S.ctx.signal
            }), 'input') || null;
            bindActions();
        }

        function bindActions() {
            if (actionsBound || !S.input || !S.input.on) return;
            actionsBound = true;
            const map = C.ACTION_MAP || {};
            Object.keys(map).forEach((action) => {
                const fn = handlers[map[action]];
                if (typeof fn !== 'function') return;
                guard(() => S.input.on(action, () => {
                    if (S.state === 'space' && !S.overlays.length && S.sim && !S.dying && !S.loading) guard(fn, 'action:' + action);
                }), 'input');
            });
        }

        function camera(cmd) {
            const p = S.view && S.view.camera ? guard(() => S.view.camera(cmd), 'camera') : null;
            if (p && p.catch) p.catch(() => null);
        }

        // ---- flight actions (ACTION_MAP targets) ----

        function currentHop() {
            return ST.course && ST.course.nextHop ? ST.course.nextHop(S.world) : null;
        }

        function presetNav(sim) {
            const hop = guard(() => currentHop(), 'course');
            if (!hop || !sim || !ST.sim || !ST.sim.setNav) return;
            guard(() => {
                if (hop.kind === 'gate') ST.sim.setNav(sim, { kind: 'gate' });
                else if (hop.kind === 'jump') ST.sim.setNav(sim, { kind: 'jump', id: hop.s });
            }, 'nav');
        }

        async function gateConfirm() {
            const world = S.world;
            const gate = ST.routes && ST.world ? ST.routes.gateOf(ST.world.galaxy(world), world.loc.s) : null;
            if (!gate) return hudMsg({ key: 'startrader.flow.noGate', params: {} }, 'warn') || null;
            const fee = world.player.passes && world.player.passes.gate ? 0 : ST.routes.gateFee(world.seed, world.loc.g, gate.toG);
            if (world.player.credits < fee) return hudMsg({ key: 'startrader.flow.noFee', params: { cr: { cr: fee } } }, 'warn') || null;
            if (S.gateOk !== world.loc.s) {
                const galaxies = ST.galaxy.universe(world.seed).galaxies;
                S.holds += 1;
                syncInput();
                let ok = false;
                try {
                    ok = await S.kit.confirm({
                        titleKey: 'startrader.flow.gateTitle',
                        message: { key: 'startrader.flow.gateFee', params: { cr: { cr: fee }, galaxy: galaxies[gate.toG] ? galaxies[gate.toG].name : '' } }
                    });
                } finally {
                    S.holds -= 1;
                    syncInput();
                }
                if (!ok || S.disposed) return null;
                S.gateOk = world.loc.s;
            }
            return gate;
        }

        async function gateAction() {
            const gate = await gateConfirm();
            const sim = S.sim;
            const world = S.world;
            if (!gate || !sim || S.state !== 'space') return false;
            const gc = (ST.sim && ST.sim.C) || {};
            const body = (sim.bodies || []).find((b) => b.kind === 'gate');
            const p = playerEnt(sim);
            if (body && p && hypot(p.x - body.x, p.y - body.y) <= (gc.GATE_RANGE || 600) && hypot(p.vx || 0, p.vy || 0) <= (gc.GATE_SPEED || 120)) {
                report('jump', ST.sim.requestJump(sim, world, null));
            } else {
                ST.sim.setNav(sim, { kind: 'gate' });
                ST.sim.setAutopilot(sim, true);
                hudMsg({ key: 'startrader.flow.toGate', params: {} }, 'info');
            }
            return true;
        }

        function setNav(nav) {
            if (!S.sim || S.state !== 'space') return Promise.resolve(false);
            if (nav && nav.kind === 'gate') {
                return gateConfirm().then((gate) => {
                    if (!gate || !S.sim) return false;
                    return !!ST.sim.setNav(S.sim, nav);
                });
            }
            return Promise.resolve(!!ST.sim.setNav(S.sim, nav));
        }

        const handlers = {
            openPause() { S.openOverlay('pause'); },
            openMap() { S.openOverlay('map'); },
            openStatus() { S.openOverlay('status'); },
            openHelp() { S.openOverlay('help', { topic: 'controls' }); },
            toggleView() { toggleView(); },
            hail() { report('hail', ST.sim.hail(S.sim, S.world)); },
            dock() { report('dock', ST.sim.requestDock(S.sim, S.world)); },
            jump() {
                const sim = S.sim;
                const hop = currentHop();
                if ((sim.nav && sim.nav.kind === 'gate') || (hop && hop.kind === 'gate')) {
                    S.track(gateAction());
                    return;
                }
                const toS = hop && hop.kind === 'jump' ? hop.s : (sim.nav && sim.nav.kind === 'jump' ? sim.nav.id : null);
                if (toS === null || toS === undefined) {
                    hudMsg({ key: 'startrader.flow.noRoute', params: {} }, 'warn');
                    return;
                }
                report('jump', ST.sim.requestJump(sim, S.world, toS));
            },
            autopilot() { report('autopilot', ST.sim.setAutopilot(S.sim, !S.sim.autopilot)); },
            cruise() { report('cruise', ST.sim.toggleCruise(S.sim)); },
            board() { report('board', ST.sim.board(S.sim, S.world)); },
            targetHostile() { ST.sim.cycleTarget(S.sim, 'hostile'); },
            targetNearest() { ST.sim.cycleTarget(S.sim, 'nearest'); },
            targetNext() { ST.sim.cycleTarget(S.sim, 'next'); },
            warp() {
                if (ST.sim.massLocked(S.sim)) hudMsg({ key: 'startrader.flow.massLocked', params: {} }, 'warn');
                else report('warp', ST.sim.setSpeed(S.sim, S.sim.speed === 1 ? 4 : 1));
            },
            zoomIn() { camera('zoom_in'); },
            zoomOut() { camera('zoom_out'); },
            cloak() { if (ST.sim.toggleCloak) report('cloak', ST.sim.toggleCloak(S.sim)); }
        };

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

        function startLoop(name, opts) {
            if (loops[name] || !S.ctx.sfx) return loops[name] || null;
            const h = guard(() => S.ctx.sfx.loop(name, opts), 'sfx');
            if (h) loops[name] = h;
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
            if (simTypes().indexOf(ev.type) >= 0 && ST.missions && ST.missions.onEvent) {
                guard(() => {
                    const res = ST.missions.onEvent(world, ev);
                    if (res && Array.isArray(res.msgs)) res.msgs.forEach((m) => hudMsg(m, 'info'));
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

        function cancelComm() {
            if (!S.commConvo) return;
            const entry = S.commConvo;
            S.commConvo = null;
            guard(() => {
                if (ST.dialogue && ST.dialogue.close) ST.dialogue.close(S.world, entry.sim, entry.convo, { cancelled: true });
                if (S.overlays.length && S.overlays[S.overlays.length - 1].name === 'comm') S.closeOverlay();
                S.changed('comm');
            }, 'comm');
        }

        function checkHail() {
            const sim = S.sim;
            const h = sim ? sim.hail : null;
            if (!h) {
                S.commFor = null;
                return;
            }
            if (h.state !== 'open' || S.commFor === h || S.overlays.length >= 2) return;
            if (S.overlays.some((o) => o.name === 'comm')) return;
            S.commFor = h;
            guard(() => {
                const convo = ST.dialogue.open(S.world, sim, h);
                if (!convo) return;
                S.openOverlay('comm', { convo: convo, sim: sim });
            }, 'hail');
        }

        function endComm(convo) {
            const entry = S.commConvo && S.commConvo.convo === convo ? S.commConvo : null;
            const top = S.overlays[S.overlays.length - 1];
            const sim = entry ? entry.sim : (top && top.name === 'comm' && top.params ? top.params.sim : null);
            S.commConvo = null;
            if (!S.closedConvos.has(convo)) {
                S.closedConvos.add(convo);
                guard(() => {
                    if (!ST.dialogue || !ST.dialogue.close) return;
                    if (sim) {
                        const out = ST.dialogue.close(S.world, sim, convo);
                        if (ST.simHails && ST.simHails.applyAll) ST.simHails.applyAll(sim, S.world, out);
                    } else {
                        ST.dialogue.close(S.world, null, convo);
                    }
                }, 'comm');
            }
            if (S.overlays.length && S.overlays[S.overlays.length - 1].name === 'comm') S.closeOverlay();
            S.changed('comm');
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

        function doLand(dockId) {
            const sim = S.sim;
            const world = S.world;
            S.flushClock();
            const r = guard(() => ST.world.land(world, sim, dockId), 'land');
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
        }

        function doJump(end) {
            const sim = S.sim;
            const world = S.world;
            const gate = end.kind === 'gate';
            forceInputOff();
            S.flushClock();
            const fromS = world.loc.s;
            const r = guard(() => (gate ? ST.world.gateJump(world, sim) : ST.world.jump(world, sim, end.toS)), 'jump');
            if (r === undefined && S.faulted) return;
            if (r && r.ok === false) {
                refuse(r);
                syncInput();
                return;
            }
            guard(() => { if (ST.course && ST.course.step) ST.course.step(world); }, 'course');
            const next = guard(() => ST.sim.create(world, { from: gate ? 'gate' : 'jump', fromS: fromS }), 'sim');
            if (!next) return;
            presetNav(next);
            S.gateOk = null;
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
            const autoExists = !!(autoRow && autoRow.exists);
            S.flushClock();
            const res = guard(() => ST.world.death(world, sim), 'death');
            leaveSpace();
            if (!res) return;
            S.applyPlan(C.deathPlan(res, autoExists, S.deathCause || { key: 'startrader.flow.cause.lost', params: {} }));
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

        async function enterSpace(camCmd) {
            S.loading = true;
            forceInputOff();
            try {
                ensureView();
                if (!S.view) S.toast('startrader.error.view', 'bad');
                await setSystemOrFallback();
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
                lastModeKey = '';
                syncInput();
                S.musicCheck(true);
            }
        }

        function leaveSpace() {
            hyperToken += 1;
            hyperState = null;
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
            S.track(enterSpace('launch'));
            return true;
        }

        // ---- frame ----

        function simStepOnce(input) {
            const sim = S.sim;
            ST.sim.step(sim, S.world, S.dying ? C.IDLE_INPUT : input);
            S.pendingDays += (sim.speed || 1) * C.DT / secondsPerDay();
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
            const paused = S.isPaused() || S.loading || S.viewBusy;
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
                if (S.pendingDays > 0 && now - S.lastFlushAt >= C.CLOCK_FLUSH_MS) S.flushClock();
                if (ok) postEvents(events);
                if (S.dying && S.sim === sim) {
                    deathT += dt;
                    if (deathT >= C.DEATH_DELAY) finishDeath();
                }
            }
            if (S.sim !== sim || !inFlightState() || S.disposed) return;
            updateLoops(sim, paused);
            const view = S.view;
            if (!view || S.viewBusy || S.loading) return;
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
            S.flushClock();
            S.freeze = prev;
            return out;
        }

        function applySetting(key) {
            if (key === 'quality' && S.view && S.view.setQuality) guard(() => S.view.setQuality(S.ctx.settings.quality), 'view');
            else if (key === 'view') {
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
            if (S.input) guard(() => S.input.dispose(), 'input');
            S.input = null;
            disposeView();
        }

        return {
            start: start, launch: launch, enterSpace: enterSpace, leaveSpace: leaveSpace, hideStage: () => showStage(false),
            onPauseChange: () => { syncInput(); if (S.isPaused()) stopAllLoops(); }, syncInput: syncInput, setNav: setNav,
            endComm: endComm, handleEnd: handleEnd, debugStep: debugStep, applySetting: applySetting, resize: resize,
            setView: setView, dispose: dispose, disposeParts: disposeParts, fps: fps, camera: camera, toggleView: toggleView,
            forceInputOff: forceInputOff, checkActive: checkActive, resetSimState: resetSimState,
        };
    }

    ST.flowSpace = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
