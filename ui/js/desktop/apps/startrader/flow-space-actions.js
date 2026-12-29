/* StarTrader flow-space-actions: the flight actions behind the keys and the big button (hail, dock, jump, gate, targets, warp, next step), what
   a click on a thing in the picture does, and the comm overlay's end. */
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

    // ---- the helm: what the ship does while the button of a fight or of a rock is held ----

    // A short press works for BURST seconds; work on a rock goes on by itself until the rock is gone or nothing has happened for IDLE seconds.
    const HELM = Object.freeze({ BURST: 0.8, IDLE: 12, HANDS: 0.1, ALIGNED: 0.16, TURN: 0.9, STAND: 200, GAP: 60, BRAKE: 0.6, REACH: 0.96, NEAR: 40 });

    // The gun that decides about lead and range: the first one in the slots, for a rock a mining laser before the others.
    function gunFor(p, rock) {
        let first = null;
        for (let i = 0; i < p.mounts.length; i++) {
            const m = p.mounts[i];
            const def = m.slot === 'primary' && ST.equipment ? ST.equipment.BY_ID[m.item] : null;
            if (!def || !def.weapon) continue;
            if ((m.item === 'mining_laser') === rock) return { m: m, w: def.weapon };
            if (!first) first = { m: m, w: def.weapon };
        }
        return first;
    }

    // Turns to the target t, closes in and shoots when the shot would hit and nobody innocent is in the way. out is the input of this step;
    // the hands of the player on the stick or on the keys always come first.
    function steerTo(sim, p, t, rock, out) {
        const gun = gunFor(p, rock);
        const range = gun ? gun.w.range : 600;
        const lead = ST.simWeapons.leadAngle(p.x, p.y, p.vx, p.vy, t, (gun && gun.w.speed) || 1e9);
        const off = Math.abs(ST.util.wrapAngle(lead - p.heading));
        const dx = t.x - p.x;
        const dy = t.y - p.y;
        const d = hypot(dx, dy) || 1;
        if (Math.abs(out.turn) <= HELM.HANDS) {
            out.aim = true;
            out.aimX = p.x + Math.cos(lead) * 1000;
            out.aimY = p.y + Math.sin(lead) * 1000;
        }
        if (Math.abs(out.thrust) <= HELM.HANDS) {
            // a rock from a safe distance; an enemy from close behind, where its guns do not point (it turns away from a ship that sits on it)
            const stand = rock ? Math.max(p.stats.radius + HELM.GAP, Math.min(HELM.STAND - t.rock.r, 0.7 * range))
                : Math.max(HELM.NEAR, p.stats.radius + ((t.stats && t.stats.radius) || 20) + 10);
            const v = ((p.vx - (t.vx || 0)) * dx + (p.vy - (t.vy || 0)) * dy) / d;
            const want = Math.sqrt(2 * HELM.BRAKE * p.stats.accel * Math.max(0, d - stand));
            out.thrust = off > HELM.TURN ? 0 : (v > want + 8 ? -1 : (d > stand && v < want - 4 ? 1 : 0));
        }
        if (!gun || out.fire || off > HELM.ALIGNED || d > HELM.REACH * range) return;
        const mz = ST.simWeapons.muzzle(p, gun.m);
        out.fire = !ST.simWeapons.friendlyInLine(sim, p, mz, lead, d, rock ? null : t) && !ST.simWeapons.bodyInLine(sim, mz.x, mz.y, lead, d);
    }

    // env: { guard, hudMsg, report, camera, syncInput, toggleView } of flow-space. Returns what flow-space binds to input, the router and the screens.
    function create(S, env) {
        const guard = env.guard;
        const hudMsg = env.hudMsg;
        const report = env.report;

        function currentHop() {
            return ST.course && ST.course.nextHop ? ST.course.nextHop(S.world) : null;
        }

        // The route's next hop becomes the navigation target of a fresh sim; without a route it is the port that waits for the ship here.
        function presetNav(sim, fromDock) {
            const hop = guard(() => currentHop(), 'course');
            if (!sim || !ST.sim || !ST.sim.setNav) return;
            return guard(() => {
                if (hop) return ST.sim.setNav(sim, hop.kind === 'gate' ? { kind: 'gate' } : { kind: 'jump', id: hop.s });
                const id = ST.nextStep ? ST.nextStep.harbour(S.world, fromDock || null) : null;
                return id && ST.sim.setNav(sim, { kind: 'body', id: id });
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
            const sim = S.sim;
            const gate = await gateConfirm();
            const world = S.world;
            if (!gate || !sim || sim !== S.sim || S.state !== 'space') return false;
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
            if (sim.flags && sim.flags.routePaused && (sim.jump || sim.autopilot)) {
                delete sim.flags.routePaused;
                sim.flags.routeFlight = 'approach';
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

        function play(name) {
            if (S.ctx.sfx) guard(() => S.ctx.sfx.play(name), 'sfx');
        }

        // ---- the big button ----

        function nextStep() {
            return ST.nextStep && S.sim ? guard(() => ST.nextStep.now(S.world, S.sim), 'next') || null : null;
        }

        // The work the button started: { kind: 'ship' | 'rock' | null, id, until, limit, hp }.
        const job = { kind: null, id: null, until: 0, limit: 0, hp: 0 };
        let pressed = false;

        function holdStep(on) {
            pressed = on === true;
        }

        function rest() {
            job.kind = null;
            if (S.input && S.input.lend) S.input.lend(null);
        }

        // The target of the running job, or null when there is nothing left to do. A held button goes on with the next enemy.
        function jobTarget(sim, held) {
            if (job.kind === 'rock') {
                const aim = sim.rockTarget === job.id ? ST.simMining.aimPoint(sim) : null;
                if (!aim) return null;
                if (aim.rock.hp < job.hp) job.limit = sim.t + HELM.IDLE;
                job.hp = aim.rock.hp;
                if (held) return aim;
                const step = sim.tick % 10 ? null : nextStep();
                return sim.t > job.limit || (step && step.id === 'fight') ? null : aim;
            }
            const fits = (e) => !!e && e.hp > 0 && e.stance === 'hostile' && !(e.disabled > 0) && !e.cloaked;
            const e = sim.ents.find((x) => x.id === job.id);
            if (fits(e)) return e;
            const step = held ? nextStep() : null;
            if (!step || step.id !== 'fight') return null;
            job.id = step.targetId;
            ST.sim.setTarget(sim, job.id);
            return sim.ents.find((x) => x.id === job.id) || null;
        }

        // ST.input asks here in every step while a job runs, see its lend().
        function helm(out) {
            const sim = S.sim;
            const p = playerEnt(sim);
            if (!job.kind || !p || S.state !== 'space' || sim.end || !(p.hp > 0) || p.disabled > 0) return rest();
            const held = pressed || !!(S.input && S.input.holding && S.input.holding('next_step'));
            const hands = Math.abs(out.turn) > HELM.HANDS || Math.abs(out.thrust) > HELM.HANDS;
            if (!held && (hands || (job.kind === 'ship' && sim.t > job.until))) return rest();
            const t = guard(() => jobTarget(sim, held), 'helm');
            if (!t) return rest();
            guard(() => steerTo(sim, p, t, job.kind === 'rock', out), 'helm');
            return undefined;
        }

        // Locks the thing and goes to work on it: as long as the button is held, at least for a moment.
        function engage(kind, id) {
            const sim = S.sim;
            if (!ST.sim.setTarget(sim, id)) return false;
            if (sim.autopilot) ST.sim.setAutopilot(sim, false);
            if (sim.sweep) ST.simMining.setSweep(sim, false);
            const rock = kind === 'rock' && sim.field ? sim.field.rocks.find((k) => k.id === id) : null;
            job.kind = kind;
            job.id = id;
            job.until = sim.t + HELM.BURST;
            job.limit = sim.t + HELM.IDLE;
            job.hp = rock ? rock.hp : 0;
            if (S.input && S.input.lend) S.input.lend(helm);
            return true;
        }

        // Landing for everybody who did not brake: the landing computer slows the ship down first and lands then.
        function landAt(id) {
            const sim = S.sim;
            const info = ST.sim.landInfo(sim, S.world);
            if (info && info.bodyId === id && info.reason !== 'too_fast') {
                handlers.dock();
                return;
            }
            if (!ST.sim.setNav(sim, { kind: 'body', id: id })) return;
            const r = ST.sim.setAutopilot(sim, true);
            if (r.ok) sim.flags.dockOnArrive = id;
            report('autopilot', r);
        }

        // To the navigation target. Never switches a running autopilot off: that is what its key is for.
        function flyOn(step) {
            const sim = S.sim;
            if (sim.autopilot || sim.travel) return;
            const go = () => { if (S.sim === sim && sim.nav.kind && !sim.autopilot && !sim.travel) handlers.autopilot(); };
            if (step && step.key === 'startrader.next.fuel') ST.sim.setNav(sim, { kind: 'body', id: step.targetId });
            else if (step && step.key === 'startrader.next.fly_gate' && sim.nav.kind !== 'gate') {
                S.track(setNav({ kind: 'gate' }).then((ok) => { if (ok) go(); }));
                return;
            } else if (!sim.nav.kind || (step && step.key === 'startrader.next.fly_jump')) presetNav(sim);
            go();
        }

        function jumpOn(step) {
            const sim = S.sim;
            const cj = ST.sim.canJump(sim, S.world);
            if (step.key === 'startrader.next.jump' && cj && cj.reason === 'near_body') {
                flyOn({ key: 'startrader.next.fly_jump' });
                return;
            }
            handlers.jump();
        }

        // Opens the star map and returns its root. Enter on a button of the map presses that button (the map's own key table would take it).
        const mapBoxes = new WeakSet();
        function openMap() {
            if (!S.openOverlay('map')) return null;
            const top = S.overlays[S.overlays.length - 1];
            const box = top && top.name === 'map' ? top.screen.root : null;
            if (box && !mapBoxes.has(box) && typeof box.addEventListener === 'function') {
                mapBoxes.add(box);
                box.addEventListener('keydown', (ev) => {
                    if (ev.key === 'Enter' && ev.target && ev.target.tagName === 'BUTTON') ev.stopPropagation();
                }, { signal: S.ctx.signal });
            }
            return box;
        }

        // The map for somebody who has no goal: the row of the nearest open port holds the focus, so Enter takes it, and then the focus is on
        // "fly there". With the mouse nothing changes: the map looks and works as always.
        function chooseGoal() {
            const sim = S.sim;
            const box = openMap();
            const port = ST.nextStep.port(S.world, sim, sim.ents[0], (S.world.flags && S.world.flags.lastDock) || null);
            if (!box || !port || typeof box.querySelectorAll !== 'function') return;
            const focus = (n) => { if (n) n.focus({ preventScroll: true }); };
            const row = () => Array.from(box.querySelectorAll('[data-body]')).find((n) => n.dataset.body === port.id);
            const words = S.ctx.texts.t('startrader.map.fly_there');
            const first = (ev) => {
                box.removeEventListener('keydown', first);
                if (ev.key === 'Enter' && ev.target !== box) focus(Array.from(box.querySelectorAll('.stt-map__actions button')).find((b) => b.textContent === words));
            };
            box.addEventListener('keydown', first, { signal: S.ctx.signal });
            focus(row());
        }

        // What the player does without: a few words why the button waits.
        const WAITS = ['auto', 'travel', 'charging', 'docking', 'sweeping', 'stunned'];
        let saidAt = -1e9;
        function sayWait(step) {
            const name = step.key.slice('startrader.next.'.length);
            if (WAITS.indexOf(name) < 0 || S.now() - saidAt < 4000) return;
            saidAt = S.now();
            hudMsg({ key: 'startrader.bar.' + 'why_' + name, params: {} }, 'info');
        }

        const STEPS = {
            none: sayWait,
            hail() { handlers.hail(); },
            fight(step) { engage('ship', step.targetId); },
            // Calls the patrol that hunts the ship. What the captain has locked stays locked.
            truce(step) {
                const sim = S.sim;
                const had = sim.rockTarget || sim.target;
                if (!ST.sim.setTarget(sim, step.targetId)) return;
                handlers.hail();
                ST.sim.setTarget(sim, had);
            },
            sweep() { sweep(); },
            dock(step) { landAt(step.targetId); },
            mine(step) { engage('rock', step.targetId); },
            jump: jumpOn,
            autopilot: flyOn,
            map: chooseGoal,
            sos() { handlers.sos(); }
        };

        // The button and the Enter key do what the player has just read: a label that changed under the finger does nothing.
        function runStep() {
            const step = nextStep();
            const seen = S.bar && typeof S.bar.seen === 'function' ? S.bar.seen() : null;
            if (!step || (seen && (seen.action !== step.action || seen.id !== step.id))) return;
            const run = STEPS[step.action];
            if (run) run(step);
        }

        // Space in a fight without a lock: the assist needs to know whom, so the nearest enemy is locked.
        function tend() {
            const sim = S.sim;
            if (!sim || sim.target || sim.rockTarget || job.kind || !S.input || !S.input.holding || !S.input.holding('fire')) return;
            if (!ST.flowLogic || !ST.flowLogic.assistOn(S.ctx.settings, S.world)) return;
            const step = nextStep();
            if (step && step.id === 'fight') ST.sim.setTarget(sim, step.targetId);
        }

        function sweep() {
            const r = ST.simMining.setSweep(S.sim, true);
            if (r && r.ok) return;
            hudMsg((r && r.text) || { key: 'startrader.reason.generic', params: {} }, 'warn');
        }

        // ---- signals and calls ----

        // A signal that waits is opened first: the card, then its overlay. True when it is on the screen.
        function openSignal() {
            const sim = S.sim;
            if (!sim.signal || sim.signal.state !== 'ready' || S.overlays.length || !ST.signals) return false;
            if (!guard(() => ST.signals.open(sim, S.world), 'signal')) return false;
            if (S.openOverlay('signal', { sim: sim })) return true;
            // a card that cannot be shown must not leave the simulation standing
            guard(() => ST.signals.close(sim, S.world), 'signal');
            return false;
        }

        // ---- a click on a thing in the picture ----

        // hit = { kind: 'ent' | 'rock' | 'pod' | 'body' | 'gate' | 'field' | 'star', id }. What a click on it does now: lock, attack, dig, collect,
        // course, fly, land, going (the ship is on its way there) or none. The hover label asks the same question.
        function clickOf(hit) {
            const sim = S.sim;
            const p = playerEnt(sim);
            if (!hit || !p || sim.travel || sim.jump || p.flags.docking) return 'none';
            const nav = sim.nav || {};
            const onIt = (kind, id) => nav.kind === kind && (id === undefined || nav.id === id);
            if (hit.kind === 'ent') {
                const e = sim.ents.find((x) => x.id === hit.id);
                if (!e) return 'none';
                if (sim.target !== hit.id) return 'lock';
                if (e.stance === 'hostile' && !(e.disabled > 0)) return 'attack';
                return onIt('ship', hit.id) && (sim.autopilot || hypot(e.x - p.x, e.y - p.y) < 260) ? (sim.autopilot ? 'going' : 'none') : 'fly';
            }
            if (hit.kind === 'rock') return sim.rockTarget === hit.id ? (job.kind === 'rock' ? 'none' : 'dig') : 'lock';
            if (hit.kind === 'pod') {
                const c = (sim.pods || []).find((x) => x.id === hit.id);
                return c && hypot(c.x - p.x, c.y - p.y) <= 1500 ? (sim.sweep ? 'going' : 'collect') : 'none';
            }
            if (hit.kind === 'gate') return onIt('gate') ? (sim.autopilot ? 'going' : 'fly') : 'course';
            if (hit.kind === 'field') {
                if (!onIt('field', 'field')) return 'course';
                return sim.autopilot ? 'going' : (hypot(nav.x - p.x, nav.y - p.y) < (sim.field ? sim.field.r : 0) + 140 ? 'none' : 'fly');
            }
            if (hit.kind !== 'body') return 'none';
            const info = ST.sim.landInfo(sim, S.world);
            if (info && info.bodyId === hit.id && (info.kind === 'ready' || info.reason === 'too_fast') && onIt('body', hit.id)) return 'land';
            if (!onIt('body', hit.id)) return 'course';
            if (sim.autopilot) return 'going';
            const b = sim.bodies.find((x) => x.id === hit.id);
            return b && hypot(b.x - p.x, b.y - p.y) <= (b.land || b.r) ? 'none' : 'fly';
        }

        function setCourseTo(hit) {
            const nav = hit.kind === 'body' ? { kind: 'body', id: hit.id } : (hit.kind === 'field' ? { kind: 'field', id: 'field' } : { kind: 'gate' });
            const sim = S.sim;
            if (sim.autopilot) ST.sim.setAutopilot(sim, false);
            S.track(setNav(nav).then((ok) => {
                if (!ok || S.sim !== sim) return;
                play('click');
                hudMsg({ key: 'startrader.pick.course', params: { name: hit.name || '' } }, 'good');
            }));
        }

        // Does it. Returns what was done, one of the words above.
        function click(hit) {
            if (!S.sim || S.state !== 'space' || S.overlays.length || S.dying || S.loading || S.isPaused()) return 'none';
            const what = clickOf(hit);
            const sim = S.sim;
            if (what === 'lock') {
                if (!ST.sim.setTarget(sim, hit.id)) return 'none';
                play('click');
            } else if (what === 'attack') engage('ship', hit.id);
            else if (what === 'dig') engage('rock', hit.id);
            else if (what === 'collect') sweep();
            else if (what === 'land') landAt(hit.id);
            else if (what === 'course') setCourseTo(hit);
            else if (what === 'fly') {
                if (hit.kind === 'ent') ST.sim.setNav(sim, { kind: 'ship', id: hit.id });
                flyOn(null);
            }
            return what;
        }

        // The targets of ST.flow.ACTION_MAP.
        const handlers = {
            openPause() { S.openOverlay('pause'); },
            openMap() { openMap(); },
            openStatus() { S.openOverlay('status'); },
            openHelp() { S.openOverlay('help', { topic: 'controls' }); },
            toggleView() { env.toggleView(); },
            nextStep() { runStep(); },
            hail() {
                const h = S.sim.hail;
                if (openSignal()) return;
                // somebody is calling already: answer at once instead of letting it ring
                if (h && h.state === 'incoming') h.t = Math.max(h.t, ST.sim.C.HAIL_INCOMING);
                else report('hail', ST.sim.hail(S.sim, S.world));
            },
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
                if (sim.flags && sim.flags.routeFlight) {
                    ST.simTravel.stopRoute(sim);
                    return;
                }
                if (sim.travel) return;
                if (sim.autopilot) {
                    report('autopilot', ST.sim.setAutopilot(sim, false));
                    return;
                }
                if (sim.nav.kind === 'gate' && S.gateOk !== sim.s) {
                    S.track(gateAction());
                    return;
                }
                if (sim.flags && sim.flags.routePaused && S.world.course && sim.nav.kind && sim.nav.kind !== 'gate' && !ST.sim.warpBlock(sim)) {
                    delete sim.flags.routePaused;
                    sim.flags.routeFlight = 'depart';
                    play('autopilot_on');
                    return;
                }
                const r = ST.sim.quickTravel(sim, S.world);
                if (r.ok) {
                    play('autopilot_on');
                    return;
                }
                if (!r.fallback && r.reason !== 'no_nav') {
                    report('travel', r);
                    return;
                }
                if (r.fallback && !r.silent) hudMsg({ key: 'startrader.sim.travel.fallback', params: {} }, 'warn');
                const on = ST.sim.setAutopilot(sim, true);
                if (on && on.ok) play('autopilot_on');
                report('autopilot', on);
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
            pulse() {
                const state = ST.simWeapons.pulse(S.sim);
                if (!state.ok) hudMsg({ key: 'startrader.sim.reason.' + state.reason, params: { n: Math.ceil(state.left) } }, 'warn');
            },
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
            news.msgs.slice(0, 3).forEach((m) => S.toast(m, m.key === 'startrader.mission.msg.chain_space' || (news.failed > 0 && news.done === 0) ? 'warn' : 'good'));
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
            currentHop: currentHop, withMissionNews: withMissionNews, showNews: showNews,
            // the flight bar and the picking
            holdStep: holdStep, working: () => job.kind, tend: tend, clickOf: clickOf, click: click
        };
    }

    ST.flowSpaceActions = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
