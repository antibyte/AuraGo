/* StarTrader flow-space-audio: the sounds of the flight that last (engine, beam, jump charge) and the cues of the sim events. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // env: { guard, playerEnt } of flow-space. Returns what flow-space calls for a sim event, once per frame and when the flight stops.
    function create(S, env) {
        const C = ST.flow;
        const guard = env.guard;
        const loops = {};
        const loopTry = {};
        const lastOn = {};
        const BEAM_HOLD_MS = 140;       // an empty weapon flickers from tick to tick; its sound does not
        const BURNER_GAP_MS = 700;
        const MINING = 'mining_laser';
        const ONE_SHOT = { laser_beam: 'beam' };    // the first zap of a beam whose lasting sound is already running is not repeated
        let burning = false, burnerAt = -1e9;

        function stop(name) {
            const h = loops[name];
            if (!h) return;
            delete loops[name];
            guard(() => h.stop(), 'sfx');
        }

        function stopAll() {
            Object.keys(loops).forEach(stop);
        }

        // A loop that cannot start (audio still locked) is asked for again only a few times a second, not every frame.
        function start(name, opts) {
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

        // A cue of ST.sfx.eventSound: a stop ends that loop, a loop starts once, everything else is played.
        function cue(c) {
            if (!c || !S.ctx.sfx) return;
            if (c.stop) {
                stop(c.name);
                return;
            }
            if (c.loop) start(c.name, c.opts);
            else S.ctx.sfx.play(c.name, c.opts);
        }

        // The player's own beams last: the mining laser is one held sound from its first moment (no single shot next to it), and a
        // combat beam that flickers because the energy runs out does not strike again and again.
        function ownBeam(ev, playerId, c) {
            if (ev.type !== 'fire' || ev.kind !== 'beam' || ev.id !== playerId) return false;
            if (c.name === MINING) {
                lastOn[MINING] = S.now();
                return !!start(MINING, c.opts);
            }
            return !!loops[ONE_SHOT[c.name]];
        }

        // Keeps a beam's loop while the beam is on and for a moment after it.
        function hold(name, on, opts) {
            const at = S.now();
            if (on) {
                lastOn[name] = at;
                start(name, opts);
            } else if (loops[name] && !(at - lastOn[name] < BEAM_HOLD_MS)) {
                stop(name);
            }
        }

        // Use the active camera, including the direction of a source just outside the picture.
        function bearing(p, x, y) {
            if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
            const project = S.view && S.view.project;
            if (project) {
                const a = project(p.x, p.y);
                const b = project(x, y);
                if (a && b && a.visible && b.visible) return Math.max(-1, Math.min(1, (b.x - a.x) / Math.max(50, Math.hypot(b.x - a.x, b.y - a.y))));
                if (b && Number.isFinite(b.dirX)) return b.dirX;
            }
            return (x - p.x) / Math.max(50, Math.hypot(x - p.x, y - p.y));
        }

        // Closest approach in the ship's own frame. Keep this cosmetic prediction out of the simulation and its random streams.
        const passed = new WeakSet();
        function flyby(sim, p) {
            if (!sim.shots || !sim.shots.length || sim.travel || sim.jump || (sim.flags && sim.flags.pulse &&
                sim.t - sim.flags.pulse.at <= ST.simWeapons.PULSE.duration)) return;
            if (S.now() - lastOn.flyby < 190) return;
            for (const sh of sim.shots) {
                if (sh.owner === p.id || sh.kind !== 'bolt' || passed.has(sh)) continue;
                const x = sh.x - p.x, y = sh.y - p.y;
                if (Math.abs(x) > 400 || Math.abs(y) > 400) continue;
                const vx = sh.vx - p.vx, vy = sh.vy - p.vy;
                const vv = vx * vx + vy * vy;
                if (!(vv > 40000)) continue;
                const t = -(x * vx + y * vy) / vv;
                if (t < -0.06 || t > Math.min(0.1, sh.life)) continue;
                const dx = x + vx * t, dy = y + vy * t;
                const d = Math.hypot(dx, dy);
                if (d <= p.stats.radius + sh.r || d > 125 || !ST.simWeapons.shotHostileTo(sim, p, sh)) continue;
                passed.add(sh);
                lastOn.flyby = S.now();
                const pan = bearing(p, p.x + dx - vx * 0.1, p.y + dy - vy * 0.1);
                const end = bearing(p, p.x + dx + vx * 0.13, p.y + dy + vy * 0.13);
                S.ctx.sfx.play('flyby', { pan: pan * 0.9, endPan: end * 0.9, pitch: 0.8 + Math.min(0.65, Math.sqrt(vv) / 2700), gain: 1 - d / 165 });
                break;
            }
        }

        // What a sim event sounds like, heard from where the player is.
        function event(ev, playerId, sim) {
            if (!ST.sfx || !ST.sfx.eventSound || !S.ctx.sfx) return;
            guard(() => {
                const p = env.playerEnt(sim) || { x: 0, y: 0 };
                const listener = { playerId: playerId, x: p.x, y: p.y };
                if ((ev.type === 'fire' && ev.id !== playerId) || ev.type === 'hit' || ev.type === 'explode' || ev.type === 'pulse') {
                    const origin = ev.type === 'hit' && ev.target === playerId && sim.ents && sim.ents.find((e) => e.id === ev.by);
                    listener.pan = 0.8 * bearing(p, origin ? origin.x : ev.x, origin ? origin.y : ev.y);
                }
                const c = ST.sfx.eventSound(ev, listener);
                if (!c || (!Array.isArray(c) && ownBeam(ev, playerId, c))) return;
                (Array.isArray(c) ? c : [c]).forEach(cue);
            }, 'sfx');
        }

        function update(sim, paused) {
            if (!S.ctx.sfx) return;
            const p = env.playerEnt(sim);
            if (S.state !== 'space' || paused || !p) {
                stopAll();
                burning = false;
                return;
            }
            const ctl = p.ctl || {};
            const engine = start('engine');
            if (ctl.boost) lastOn.boost = S.now();
            const boost = S.now() - lastOn.boost < BEAM_HOLD_MS;     // with an empty battery the boost flickers too
            if (engine) {
                const mass = Math.max(0.78, Math.min(1.13, Math.pow(18 / (p.stats && p.stats.radius || 18), 0.19)));
                const rush = sim.travel ? sim.travel.t / sim.travel.total : 0;
                const spool = rush > 0 ? Math.sin(Math.PI * rush) : 0;
                const pitch = Math.round(mass * (1 + 0.44 * spool) * 50) / 50;
                guard(() => engine.set({ throttle: Math.max(spool, ctl.thrust || 0), boost: boost ? 1 : 0, cruise: sim.cruise || sim.travel ? 1 : 0, pitch: pitch }), 'sfx');
            }
            if (sim.shots && sim.shots.length) guard(() => flyby(sim, p), 'sfx');
            if (boost && !burning && S.now() - burnerAt >= BURNER_GAP_MS) {
                burnerAt = S.now();
                guard(() => S.ctx.sfx.play('afterburner'), 'sfx');
            }
            burning = boost;
            // One lasting sound at a time: while the mining laser cuts, the combat beam next to it stays silent.
            let mining = false, combat = false;
            (p.mounts || []).forEach((m) => {
                if (!m || !(m.beam > 0)) return;
                if (m.item === MINING) mining = true;
                else combat = true;
            });
            hold(MINING, mining, { gain: 0.7 });
            if (mining) stop('beam');
            else hold('beam', combat);
            if (!sim.jump) stop('jump_charge');
        }

        return { event: event, update: update, stopAll: stopAll };
    }

    ST.flowSpaceAudio = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
