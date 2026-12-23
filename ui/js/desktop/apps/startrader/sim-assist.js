/* StarTrader sim-assist: the aim assist for beginners: turns the ship to the locked target and fires when it is safe. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // A helping hand, never a tug of war: any steering of the player wins at once and for a moment longer (sim.flags.assistHold), and whoever
    // turns away from the target and keeps thrusting is left alone until he comes back, shoots or lets go (sim.flags.assistAway).
    const A = Object.freeze({
        STEER: 0.1, HOLD: 1.2, SEE: 1600, AWAY: 1.75, BACK: 1.2,
        RANGE: 0.92, NOSE: 0.9, RESERVE: 0.15, STAND: 200, STAND_GAP: 60, BRAKE: 0.6, SAFE: 30,
        DODGE_T: 1.8, DODGE_V: 40, DODGE_GAP: 45, DODGE_TURN: 1.1
    });

    function wrap(a) { return ST.util.wrapAngle(a); }

    // The gun that decides about lead and range: the first one in the slots; for a ship the mining laser only when there is nothing else.
    function gunOf(p, rock) {
        let first = null;
        for (let i = 0; i < p.mounts.length; i++) {
            const m = p.mounts[i];
            const def = m.slot === 'primary' ? ST.equipment.BY_ID[m.item] : null;
            if (!def || !def.weapon) continue;
            if ((m.item === 'mining_laser') === rock) return { m: m, w: def.weapon };
            if (!first) first = { m: m, w: def.weapon };
        }
        return first;
    }

    function leadTo(x, y, p, t, w) {
        return ST.simWeapons.leadAngle(x, y, p.vx, p.vy, t, w.speed || 1e9);
    }

    // True while the player flies away from this target on purpose: he steered, it lies behind him and he keeps thrusting without a shot.
    function leaving(sim, p, ctl, t, id) {
        const f = sim.flags;
        const off = Math.abs(wrap(Math.atan2(t.y - p.y, t.x - p.x) - p.heading));
        const goes = ctl.thrust > A.STEER && !ctl.fire;
        if (f.assistSteer) {
            f.assistSteer = false;
            f.assistAway = goes && off > A.AWAY ? id : null;
        }
        if (f.assistAway && (f.assistAway !== id || !goes || off < A.BACK)) f.assistAway = null;
        return !!f.assistAway;
    }

    // Thrust with a rock locked brings the ship to a good distance and keeps it there: outside of any blast, inside of every gun and close enough
    // that the pods come by themselves. On the way it flies round the other rocks; one in the line of fire stops it earlier.
    function approach(sim, p, rock, w, thrust) {
        const dx = rock.x - p.x;
        const dy = rock.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d - rock.r > A.RANGE * w.range && ST.simMining.around(sim, p, rock)) return p.ctl.thrust;
        const stand = Math.max(rock.r + p.stats.radius + A.STAND_GAP, Math.min(A.STAND, rock.r + 0.7 * w.range));
        const v = (p.vx * dx + p.vy * dy) / d;
        let left = d - stand;
        const block = left > 0 ? ST.simMining.segTest(sim, p.x, p.y, dx, dy, p.stats.radius + 10) : null;
        if (block && block.rock !== rock) left = Math.min(left, block.t * d - A.STAND_GAP);
        const want = Math.sqrt(2 * A.BRAKE * p.stats.accel * Math.max(0, left));
        if (v > want + 4) return -1;
        return left > 0 && v < want - 4 ? thrust : 0;
    }

    // The fuse of the locked rock burns: the ship stops and, unless the player does something else, slips back out of the blast.
    function backOff(p, rock, ctl) {
        const dx = rock.x - p.x;
        const dy = rock.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        if (ctl.thrust < 0 || Math.abs(wrap(Math.atan2(dy, dx) - p.heading)) > 0.8) return;
        const v = (p.vx * dx + p.vy * dy) / d;
        ctl.thrust = v > 4 || d < ST.simMining.M.BLAST + p.stats.radius + A.SAFE ? -1 : 0;
    }

    // Whether a shot at this ship is lawful before anybody looks it up: hostile pirates and the wanted always, other hostile ships only after
    // they have hit the player first. Police and navy never: that decision stays with the captain.
    function fairGame(p, o) {
        if (o.stance !== 'hostile') return false;
        if (o.role === 'pirate' || o.flags.wanted) return true;
        if (o.role === 'police' || o.role === 'navy') return false;
        const theirs = p.flags.firstHitBy[o.id];
        const mine = o.flags.firstHitBy[1];
        return theirs !== undefined && (mine === undefined || mine > theirs);
    }

    // Everybody who is no fair game and could come near the shots of any gun during their whole flight, beyond the target too.
    function crowded(sim, p, t, lead) {
        const ux = Math.cos(lead);
        const uy = Math.sin(lead);
        for (let i = 0; i < p.mounts.length; i++) {
            const m = p.mounts[i];
            const def = m.slot === 'primary' ? ST.equipment.BY_ID[m.item] : null;
            if (!def || !def.weapon) continue;
            const w = def.weapon;
            const mz = ST.simWeapons.muzzle(p, m);
            const beam = w.kind === 'beam';
            const vx = beam ? ux * w.range : ux * w.speed + p.vx;
            const vy = beam ? uy * w.range : uy * w.speed + p.vy;
            const life = beam ? 1 : w.range / w.speed;
            for (let n = 1; n < sim.ents.length; n++) {
                const o = sim.ents[n];
                if (o === t || o.hp <= 0 || fairGame(p, o)) continue;
                const rx = o.x - mz.x;
                const ry = o.y - mz.y;
                const wx = (beam ? 0 : o.vx) - vx;
                const wy = (beam ? 0 : o.vy) - vy;
                const v2 = wx * wx + wy * wy;
                const at = v2 > 0 ? ST.util.clamp(-(rx * wx + ry * wy) / v2, 0, life) : 0;
                const ex = rx + wx * at;
                const ey = ry + wy * at;
                // the radius, the burst of a flak shell, the spread of the aim, and what a ship can do about its course meanwhile
                const keep = o.stats.radius + w.blast + 20 + 0.03 * Math.hypot(rx, ry) + (beam ? 0 : 110 * at * at);
                if (ex * ex + ey * ey < keep * keep) return true;
            }
        }
        return false;
    }

    function mayFire(sim, p, t, gun, lead) {
        const w = gun.w;
        if (!fairGame(p, t)) return false;
        const d = Math.hypot(t.x - p.x, t.y - p.y);
        if (d > A.RANGE * w.range) return false;
        const cone = w.arc > 0 && w.arc < Math.PI ? Math.min(w.arc, ST.equipment.RULES.aimAssist) : ST.equipment.RULES.aimAssist;
        if (Math.abs(wrap(lead - p.heading)) > A.NOSE * cone) return false;
        if (p.energy <= A.RESERVE * p.maxEnergy + (w.kind === 'beam' ? w.energy * 0.1 : w.energy)) return false;
        const mz = ST.simWeapons.muzzle(p, gun.m);
        if (ST.simWeapons.friendlyInLine(sim, p, mz, lead, d, t) || ST.simWeapons.bodyInLine(sim, mz.x, mz.y, lead, d)) return false;
        if (sim.field && ST.simMining.rayTest(sim, mz.x, mz.y, Math.cos(lead), Math.sin(lead), d)) return false;
        return !crowded(sim, p, t, lead);
    }

    // The hand on the helm looks where it is going: with another ship on a collision course it turns out of the way first, past the side on which
    // that ship will not be. Returns the heading, or null when the way is clear. The locked ship is left out: whoever wants to ram it may.
    function dodge(sim, p, t) {
        if (Math.hypot(p.vx, p.vy) < A.DODGE_V) return null;
        let when = A.DODGE_T;
        let mx = 0;
        let my = 0;
        for (let i = 1; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === t || o.hp <= 0) continue;
            const rx = o.x - p.x;
            const ry = o.y - p.y;
            const wx = o.vx - p.vx;
            const wy = o.vy - p.vy;
            const w2 = wx * wx + wy * wy;
            const at = w2 > 1 ? -(rx * wx + ry * wy) / w2 : -1;
            if (at < 0 || at >= when) continue;
            const ex = rx + wx * at;
            const ey = ry + wy * at;
            const gap = o.stats.radius + p.stats.radius + A.DODGE_GAP;
            if (ex * ex + ey * ey >= gap * gap) continue;
            when = at;
            mx = ex;
            my = ey;
        }
        if (when >= A.DODGE_T) return null;
        const side = p.vx * my - p.vy * mx > 0 ? -1 : 1;
        return Math.atan2(p.vy, p.vx) + side * A.DODGE_TURN;
    }

    // The locked ship, if it is one to fight: hostile, able to act and in sight. A neutral or a stranded ship is never turned to.
    function foe(sim) {
        const t = sim.target ? ST.sim.ent(sim, sim.target) : null;
        return t && t.hp > 0 && t.stance === 'hostile' && t.disabled <= 0 && !t.cloaked ? t : null;
    }

    // The last word on the player's controls of a tick, called only while the input has assist: true.
    function apply(sim, p, ctl, inp) {
        const f = sim.flags;
        if (Math.abs(ctl.turn) > A.STEER || inp.aim) {
            f.assistHold = sim.t + A.HOLD;
            f.assistSteer = true;
            return;
        }
        if (sim.t < (f.assistHold || 0) || sim.autopilot || sim.sweep || sim.cruise || sim.jump || sim.travel || p.cloaked) return;
        const rock = ST.simMining.locked(sim);
        if (rock && rock.state === 'fuse') {
            backOff(p, rock, ctl);
            return;
        }
        const aim = ST.simMining.aimPoint(sim);
        const t = aim || foe(sim);
        if (!t) return;
        const gun = gunOf(p, !!aim);
        if (!gun || Math.hypot(t.x - p.x, t.y - p.y) > A.SEE || leaving(sim, p, ctl, t, aim ? aim.rock.id : t.id)) return;
        const lead = leadTo(p.x, p.y, p, t, gun.w);
        const clear = dodge(sim, p, t);
        ctl.face = clear === null ? lead : clear;
        if (aim) {
            if (ctl.thrust > A.STEER) ctl.thrust = approach(sim, p, aim.rock, gun.w, ctl.thrust);
        } else if (!ctl.fire && mayFire(sim, p, t, gun, lead)) {
            ctl.fire = true;
        }
    }

    ST.simAssist = {
        apply: apply
    };
})(typeof window !== 'undefined' ? window : globalThis);
