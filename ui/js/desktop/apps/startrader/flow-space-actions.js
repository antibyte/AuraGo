/* StarTrader flow-space-actions: the flight actions behind the keys (hail, dock, jump, gate, targets, warp) and the comm overlay's end. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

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

    // env: { guard, hudMsg, report, camera, syncInput } of flow-space. Returns what flow-space binds to input, the router and the screens.
    function create(S, env) {
        const guard = env.guard;
        const hudMsg = env.hudMsg;
        const report = env.report;

        function currentHop() {
            return ST.course && ST.course.nextHop ? ST.course.nextHop(S.world) : null;
        }

        // The route's next hop becomes the navigation target of a fresh sim.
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
                env.syncInput();
                let ok = false;
                try {
                    ok = await S.kit.confirm({
                        titleKey: 'startrader.flow.gateTitle',
                        message: { key: 'startrader.flow.gateFee', params: { cr: { cr: fee }, galaxy: galaxies[gate.toG] ? galaxies[gate.toG].name : '' } }
                    });
                } finally {
                    S.holds -= 1;
                    env.syncInput();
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

        // A lane hop with too little fuel is allowed as a strained hop: the player is told the price first (decision H2).
        // Returns the numbers of the question, or null when this is not a strained lane hop.
        function strainQuote(sim, world, toS) {
            const p = playerEnt(sim);
            if (!p || !ST.routes || !ST.ships || !ST.world) return null;
            const check = ST.routes.check(ST.world.galaxy(world), sim.s, toS, p.stats, world.player.ship.fuel);
            if (check.ok || check.reason !== 'fuel' || !check.lane || !(check.fuel > 0)) return null;
            const ship = world.player.ship;
            const hp = ST.ships.stats(ship).hp;
            const k = ST.world.K && ST.world.K.STRAIN_DMG > 0 ? ST.world.K.STRAIN_DMG : 0.3;
            const raw = Math.ceil(k * hp * (1 - ship.fuel / check.fuel));
            const points = Math.max(0, Math.min(raw, Math.round(ship.hp) - 1));
            const dayK = ST.world.K && ST.world.K.STRAIN_DAYS > 0 ? ST.world.K.STRAIN_DAYS : 1.5;
            return { points: points, percent: Math.round(100 * points / Math.max(1, hp)), days: Math.round(check.days * dayK * 10) / 10, fuel: ship.fuel };
        }

        async function strainAction(toS) {
            const sim = S.sim;
            const world = S.world;
            const q = strainQuote(sim, world, toS);
            if (!q) return false;
            S.holds += 1;
            env.syncInput();
            let ok = false;
            try {
                ok = await S.kit.confirm({
                    titleKey: 'startrader.flow.strainTitle', okKey: 'startrader.flow.strainOk', danger: true,
                    message: { key: 'startrader.flow.strainText', params: { points: q.points, percent: q.percent, days: { days: q.days } } }
                });
            } finally {
                S.holds -= 1;
                env.syncInput();
            }
            // The flight went on meanwhile (or ended): the answer only counts for the same ship with the same tank.
            if (!ok || S.disposed || S.sim !== sim || S.state !== 'space' || world.player.ship.fuel !== q.fuel) return false;
            report('jump', ST.sim.requestJump(sim, world, toS, { strain: true }));
            return true;
        }

        // The hop request of the jump key: a refusal for fuel on a lane turns into the strained-hop question.
        function hopRequest(sim, toS) {
            const r = ST.sim.requestJump(sim, S.world, toS);
            if (r && r.ok === false && r.reason === 'fuel' && guard(() => strainQuote(sim, S.world, toS), 'course')) {
                S.track(strainAction(toS));
                return;
            }
            report('jump', r);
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

        // The targets of ST.flow.ACTION_MAP.
        const handlers = {
            openPause() { S.openOverlay('pause'); },
            openMap() { S.openOverlay('map'); },
            openStatus() { S.openOverlay('status'); },
            openHelp() { S.openOverlay('help', { topic: 'controls' }); },
            toggleView() { env.toggleView(); },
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
                hopRequest(sim, toS);
            },
            // P: quick travel to the course target; the autopilot (as before) when it is switched on already, when the target is
            // near, or when quick travel is not safe (said so).
            autopilot() {
                const sim = S.sim;
                if (sim.travel) return;
                if (sim.autopilot) {
                    report('autopilot', ST.sim.setAutopilot(sim, false));
                    return;
                }
                const r = ST.sim.quickTravel(sim, S.world);
                if (r.ok) return;
                if (!r.fallback && r.reason !== 'no_nav') {
                    report('travel', r);
                    return;
                }
                if (r.fallback && !r.silent) hudMsg({ key: 'startrader.sim.travel.fallback', params: {} }, 'warn');
                report('autopilot', ST.sim.setAutopilot(sim, true));
            },
            cruise() { report('cruise', ST.sim.toggleCruise(S.sim)); },
            board() { report('board', ST.sim.board(S.sim, S.world)); },
            targetHostile() { ST.sim.cycleTarget(S.sim, 'hostile'); },
            targetNearest() { ST.sim.cycleTarget(S.sim, 'nearest'); },
            targetNext() { ST.sim.cycleTarget(S.sim, 'next'); },
            warp() {
                if (ST.sim.massLocked(S.sim)) hudMsg({ key: 'startrader.flow.massLocked', params: {} }, 'warn');
                else report('warp', ST.sim.setSpeed(S.sim, S.sim.speed === 1 ? 4 : 1));
            },
            zoomIn() { env.camera('zoom_in'); },
            zoomOut() { env.camera('zoom_out'); },
            cloak() { if (ST.sim.toggleCloak) report('cloak', ST.sim.toggleCloak(S.sim)); },
            // The trader's conversation opens through the sim's own hail, which checkHail turns into the comm overlay.
            sos() {
                if (!ST.sim || typeof ST.sim.callForHelp !== 'function') return;
                const r = ST.sim.callForHelp(S.sim, S.world);
                if (r && r.ok === true) return;
                const known = ['ended', 'busy', 'full', 'cooldown', 'hostiles'];
                const key = r && known.indexOf(r.reason) >= 0 ? 'startrader.sim.reason.' + r.reason : 'startrader.reason.generic';
                hudMsg({ key: key, params: {} }, 'warn');
            }
        };

        // ---- mission news ----

        // ST.world.land, enter, jump and death return the mission module's answer as msgs (and changed). When the field is
        // present it is the one source shown; the spy below only supplies the messages when it is absent, and in any case
        // the done/failed counts for the sound. A message is therefore never shown twice.
        function withMissionNews(fn) {
            const mod = ST.missions;
            const news = { msgs: [], done: 0, failed: 0 };
            if (!mod || typeof mod.onEvent !== 'function') {
                const value = fn();
                if (value && Array.isArray(value.msgs)) news.msgs = value.msgs.slice();
                return { value: value, news: news };
            }
            const orig = mod.onEvent;
            const spy = function () {
                const res = orig.apply(this, arguments);
                if (res && Array.isArray(res.msgs)) res.msgs.forEach((m) => news.msgs.push(m));
                if (res && Array.isArray(res.changed)) {
                    res.changed.forEach((m) => {
                        if (m && m.state === 'done') news.done += 1;
                        else if (m && m.state === 'failed') news.failed += 1;
                    });
                }
                return res;
            };
            mod.onEvent = spy;
            try {
                const value = fn();
                if (value && Array.isArray(value.msgs)) news.msgs = value.msgs.slice();
                return { value: value, news: news };
            } finally {
                if (mod.onEvent === spy) mod.onEvent = orig;
            }
        }

        function showNews(news) {
            if (!news) return;
            news.msgs.slice(0, 3).forEach((m) => S.toast(m, news.failed > 0 && news.done === 0 ? 'warn' : 'good'));
            const name = news.done > 0 ? 'mission_complete' : (news.failed > 0 ? 'mission_fail' : null);
            if (name && S.ctx.sfx) guard(() => S.ctx.sfx.play(name), 'sfx');
        }

        // ---- comm ----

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

        return {
            handlers: handlers, presetNav: presetNav, setNav: setNav, cancelComm: cancelComm, checkHail: checkHail, endComm: endComm,
            currentHop: currentHop, withMissionNews: withMissionNews, showNews: showNews
        };
    }

    ST.flowSpaceActions = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
