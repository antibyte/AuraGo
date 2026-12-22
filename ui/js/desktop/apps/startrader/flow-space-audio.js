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

        // What a sim event sounds like, heard from where the player is.
        function event(ev, playerId, sim) {
            if (!ST.sfx || !ST.sfx.eventSound || !S.ctx.sfx) return;
            guard(() => {
                const p = env.playerEnt(sim) || { x: 0, y: 0 };
                const c = ST.sfx.eventSound(ev, { playerId: playerId, x: p.x, y: p.y });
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
            if (engine) guard(() => engine.set({ throttle: Math.max(0, ctl.thrust || 0), boost: boost ? 1 : 0, cruise: sim.cruise || sim.travel ? 1 : 0 }), 'sfx');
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
