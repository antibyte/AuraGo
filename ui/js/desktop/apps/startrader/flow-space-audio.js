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

        // What a sim event sounds like, heard from where the player is.
        function event(ev, playerId, sim) {
            if (!ST.sfx || !ST.sfx.eventSound || !S.ctx.sfx) return;
            guard(() => {
                const p = env.playerEnt(sim) || { x: 0, y: 0 };
                const c = ST.sfx.eventSound(ev, { playerId: playerId, x: p.x, y: p.y });
                if (!c) return;
                (Array.isArray(c) ? c : [c]).forEach(cue);
            }, 'sfx');
        }

        function update(sim, paused) {
            if (!S.ctx.sfx) return;
            const p = env.playerEnt(sim);
            if (S.state !== 'space' || paused || !p) {
                stopAll();
                return;
            }
            const ctl = p.ctl || {};
            const engine = start('engine');
            if (engine) guard(() => engine.set({ throttle: Math.max(0, ctl.thrust || 0), boost: ctl.boost ? 1 : 0 }), 'sfx');
            const beaming = (p.mounts || []).some((m) => m && m.beam > 0);
            if (beaming) start('beam');
            else stop('beam');
            if (!sim.jump) stop('jump_charge');
        }

        return { event: event, update: update, stopAll: stopAll };
    }

    ST.flowSpaceAudio = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
