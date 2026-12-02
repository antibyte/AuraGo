/* StarTrader sim-weapons: mounts, firing, bolts, beams, missiles, mines, turrets, point defence, shot movement and strength. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const H = function () { return ST.sim.H; };
    const DT = 1 / 60;
    const SLOTS = ['primary', 'secondary', 'turret'];
    const MISSILE_CONE = Math.PI / 6;

    function wOf(item) {
        const it = ST.equipment.BY_ID[item];
        return it ? it.weapon : null;
    }

    function needsAmmo(w) {
        return w.kind === 'missile' || w.kind === 'mine';
    }

    // ---- mounts (rule 1) ----------------------------------------------------------------------------------

    function fallbackHp(slot, i, n, r) {
        if (slot === 'primary') return [0.8 * r, (i - (n - 1) / 2) * 0.45 * r];
        if (slot === 'secondary') return [0.2 * r, (i % 2 ? -1 : 1) * 0.3 * r];
        return [-0.1 * r * i, 0];
    }

    function manifestHp(hardpoints, slot, i, hull) {
        const row = hardpoints && hardpoints[slot] && hardpoints[slot][i];
        if (!row || !hardpoints.length) return null;
        const s = 2 * hull.radius / hardpoints.length;
        return [row[2] * s, row[0] * s];
    }

    function npcAmmo(w, opts) {
        let n = w.ammo;
        if (opts.role === 'trader') n = Math.floor(n * 0.5);
        if (opts.role === 'pirate' && opts.tier === 0) n = 0;
        return n;
    }

    function mounts(hullId, fit, shipState, hardpoints, opts) {
        const hull = ST.hulls.get(hullId);
        const out = [];
        if (!hull || !fit) return out;
        const npc = opts && opts.role;
        const counts = {};
        const seen = {};
        SLOTS.forEach(function (slot) {
            (fit[slot] || []).forEach(function (id) { if (id) counts[id] = (counts[id] || 0) + 1; });
        });
        SLOTS.forEach(function (slot) {
            const arr = fit[slot] || [];
            for (let i = 0; i < arr.length; i++) {
                const id = arr[i];
                const w = id ? wOf(id) : null;
                if (!w) continue;
                const k = seen[id] || 0;
                seen[id] = k + 1;
                let ammo = 0;
                if (needsAmmo(w)) {
                    if (npc) {
                        ammo = npcAmmo(w, opts);
                    } else {
                        const total = Math.max(0, Math.floor((shipState && shipState.ammo && shipState.ammo[id]) || 0));
                        ammo = Math.floor(total / counts[id]) + (k < total % counts[id] ? 1 : 0);
                    }
                }
                out.push({
                    slot: slot, item: id, cool: 0, ammo: ammo,
                    hp: manifestHp(hardpoints, slot, i, hull) || fallbackHp(slot, i, hull.slots[slot], hull.radius),
                    aim: 0, beam: 0, beamDir: 0, pd: !!w.pd
                });
            }
        });
        return out;
    }

    // ---- strength (rule 10) ---------------------------------------------------------------------------------------

    function threatDps(e) {
        let sum = 0;
        for (let i = 0; i < e.mounts.length; i++) {
            const m = e.mounts[i];
            const w = wOf(m.item);
            if (!w) continue;
            if (w.kind === 'bolt') sum += w.dmg * w.rate;
            else if (w.kind === 'beam') sum += w.dmg;
            else if (m.ammo > 0) sum += w.dmg / 6;
        }
        return sum;
    }

    function strength(e) {
        return (e.hp + e.shield) * (1 + threatDps(e) / 20);
    }

    // ---- aiming ------------------------------------------------------------------------------------------------------

    function leadAngle(mx, my, evx, evy, target, speed) {
        const px = target.x - mx;
        const py = target.y - my;
        const direct = Math.atan2(py, px);
        const wx = target.vx - evx;
        const wy = target.vy - evy;
        const a = wx * wx + wy * wy - speed * speed;
        const b = 2 * (px * wx + py * wy);
        const c = px * px + py * py;
        let t = -1;
        if (Math.abs(a) < 1e-6) {
            if (Math.abs(b) > 1e-9) t = -c / b;
        } else {
            const disc = b * b - 4 * a * c;
            if (disc >= 0) {
                const sq = Math.sqrt(disc);
                const t1 = (-b - sq) / (2 * a);
                const t2 = (-b + sq) / (2 * a);
                t = Math.min(t1 > 0 ? t1 : Infinity, t2 > 0 ? t2 : Infinity);
                if (t === Infinity) t = -1;
            }
        }
        if (!(t > 0)) return direct;
        return Math.atan2(py + wy * t, px + wx * t);
    }

    function muzzle(e, m) {
        const cos = Math.cos(e.heading);
        const sin = Math.sin(e.heading);
        return { x: e.x + cos * m.hp[0] - sin * m.hp[1], y: e.y + sin * m.hp[0] + cos * m.hp[1] };
    }

    function assistFor(w) {
        const base = ST.equipment.RULES.aimAssist;
        return w.arc > 0 && w.arc < Math.PI ? Math.min(w.arc, base) : base;
    }

    function sigmaOf(sim, e, r) {
        if (e.id === 1) return 0;
        return r.gauss() * ST.simAi.params(sim.info.difficulty).aimSigma;
    }

    function fixedDir(sim, e, m, w, target, mz, r) {
        let dir = e.heading;
        if (target) {
            const L = leadAngle(mz.x, mz.y, e.vx, e.vy, target, w.speed || 1e9);
            if (Math.abs(ST.util.wrapAngle(L - e.heading)) <= assistFor(w)) dir = L;
        }
        return dir + sigmaOf(sim, e, r);
    }

    function targetOf(sim, e) {
        const id = e.id === 1 ? sim.target : e.ai.target;
        if (!id) return null;
        const t = H().ent(sim, id);
        return t && t.hp > 0 && t !== e ? t : null;
    }

    // ---- shots -----------------------------------------------------------------------------------------------------------

    function pushShot(sim, shot) {
        shot.id = sim.nextId;
        sim.nextId += 1;
        if (sim.shots.length >= ST.sim.C.MAX_SHOTS) sim.shots.shift();
        sim.shots.push(shot);
        return shot;
    }

    function fireBolt(sim, e, mi, m, w, dir, mz) {
        pushShot(sim, {
            kind: 'bolt', owner: e.id, faction: e.faction, x: mz.x, y: mz.y,
            vx: Math.cos(dir) * w.speed + e.vx, vy: Math.sin(dir) * w.speed + e.vy, heading: dir,
            life: w.range / w.speed, dmg: w.dmg, ion: w.ion, target: 0, r: 3, color: w.color, item: m.item,
            age: 0, armed: true, hp: 0
        });
        e.energy -= w.energy;
        m.cool = 1 / w.rate;
        H().emit(sim, { type: 'fire', id: e.id, mount: mi, kind: 'bolt', item: m.item, x: mz.x, y: mz.y, heading: dir, color: w.color });
    }

    // Entry point of the segment (x0,y0)+t*(dx,dy), t in 0..1, into the first star, planet or station on its way; gates do not block
    // and a segment that starts inside a body is not stopped by that body. Returns -1 for a free line.
    function bodyBlock(sim, x0, y0, dx, dy) {
        const a = dx * dx + dy * dy;
        let best = -1;
        if (!(a > 0) || !sim.bodies) return best;
        for (let i = 0; i < sim.bodies.length; i++) {
            const b = sim.bodies[i];
            if (b.kind === 'gate') continue;
            const fx = x0 - b.x;
            const fy = y0 - b.y;
            const c = fx * fx + fy * fy - b.r * b.r;
            if (c <= 0) continue;
            const bb = fx * dx + fy * dy;
            const disc = bb * bb - a * c;
            if (disc < 0) continue;
            const t = (-bb - Math.sqrt(disc)) / a;
            if (t >= 0 && t <= 1 && (best < 0 || t < best)) best = t;
        }
        return best;
    }

    function bodyInLine(sim, x, y, angle, dist) {
        return bodyBlock(sim, x, y, Math.cos(angle) * dist, Math.sin(angle) * dist) >= 0;
    }

    function rayHit(sim, e, ox, oy, dir, range) {
        const dx = Math.cos(dir);
        const dy = Math.sin(dir);
        let best = null;
        let bestT = range;
        for (let i = 0; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === e || o.hp <= 0) continue;
            const wx = o.x - ox;
            const wy = o.y - oy;
            const along = wx * dx + wy * dy;
            if (along < -o.stats.radius || along > range + o.stats.radius) continue;
            const perp2 = wx * wx + wy * wy - along * along;
            const rr = o.stats.radius * o.stats.radius;
            if (perp2 > rr) continue;
            const t = along - Math.sqrt(rr - perp2);
            if (t < bestT) { bestT = Math.max(0, t); best = o; }
        }
        const bt = bodyBlock(sim, ox, oy, dx * range, dy * range);
        if (bt >= 0 && bt * range < bestT) { bestT = bt * range; best = null; }
        return { ent: best, t: bestT };
    }

    function fireBeam(sim, world, e, mi, m, w, target, r) {
        const mz = muzzle(e, m);
        if (e.energy < w.energy * DT) {
            m.beam = 0;
            return;
        }
        const dir = fixedDir(sim, e, m, w, target, mz, r);
        const hit = rayHit(sim, e, mz.x, mz.y, dir, w.range);
        if (m.beam === 0) H().emit(sim, { type: 'fire', id: e.id, mount: mi, kind: 'beam', item: m.item, x: mz.x, y: mz.y, heading: dir, color: w.color });
        m.beam = hit.t;
        m.beamDir = dir;
        e.energy -= w.energy * DT;
        if (!hit.ent) return;
        const res = ST.simHit.damage(sim, world, hit.ent, w.dmg * DT, w.ion * DT, e.id, 'beam');
        if (sim.tick % 6 === 0) {
            H().emit(sim, { type: 'hit', target: hit.ent.id, by: e.id, x: mz.x + Math.cos(dir) * hit.t, y: mz.y + Math.sin(dir) * hit.t,
                dmg: w.dmg * 6 * DT, shield: res.hull <= 0, kind: 'beam' });
        }
    }

    function ownMines(sim, owner) {
        let n = 0;
        for (let i = 0; i < sim.shots.length; i++) if (sim.shots[i].kind === 'mine' && sim.shots[i].owner === owner) n += 1;
        return n;
    }

    function launch(sim, world, e, mi, m, w, target) {
        const mz = muzzle(e, m);
        const RULES = ST.equipment.RULES;
        if (w.kind === 'mine') {
            if (ownMines(sim, e.id) >= RULES.maxMinesPerOwner) return false;
            pushShot(sim, {
                kind: 'mine', owner: e.id, faction: e.faction, x: mz.x, y: mz.y, vx: e.vx * 0.2, vy: e.vy * 0.2, heading: 0,
                life: RULES.mineLife, dmg: w.dmg, ion: w.ion, target: 0, r: 6, color: w.color, item: m.item, age: 0, armed: false, hp: 1
            });
        } else {
            let tid = 0;
            if (target) {
                const d = Math.hypot(target.x - mz.x, target.y - mz.y);
                if (d <= w.range && Math.abs(ST.util.wrapAngle(Math.atan2(target.y - mz.y, target.x - mz.x) - e.heading)) <= MISSILE_CONE) tid = target.id;
            }
            pushShot(sim, {
                kind: 'missile', owner: e.id, faction: e.faction, x: mz.x, y: mz.y,
                vx: Math.cos(e.heading) * w.speed, vy: Math.sin(e.heading) * w.speed, heading: e.heading,
                life: w.range / w.speed * RULES.missileLifeMul, dmg: w.dmg, ion: w.ion, target: tid, r: 4, color: w.color,
                item: m.item, age: 0, armed: true, hp: 1
            });
            if (tid === 1) {
                H().emit(sim, { type: 'alarm', level: 'danger', reason: 'missile' });
                H().msg(sim, 'startrader.sim.missile_lock', {}, 'alert');
            }
        }
        m.ammo -= 1;
        m.cool = 1 / w.rate;
        if (e.id === 1) {
            const ammo = world.player.ship.ammo;
            ammo[m.item] = Math.max(0, (ammo[m.item] || 0) - 1);
        }
        H().emit(sim, { type: 'fire', id: e.id, mount: mi, kind: w.kind, item: m.item, x: mz.x, y: mz.y, heading: e.heading, color: w.color });
        return true;
    }

    function fireSecondary(sim, world, e, target) {
        const n = e.mounts.length;
        const start = e.flags.secIdx || 0;
        for (let k = 0; k < n; k++) {
            const mi = (start + k) % n;
            const m = e.mounts[mi];
            if (m.slot !== 'secondary' || m.ammo <= 0 || m.cool > 0) continue;
            const w = wOf(m.item);
            if (w && e.flags.secKind && w.kind !== e.flags.secKind) continue;
            if (!w || !launch(sim, world, e, mi, m, w, target)) continue;
            e.flags.secIdx = (mi + 1) % n;
            return;
        }
    }

    // ---- turrets and point defence (rule 8) ---------------------------------------------------------------------------------

    function shotHostileTo(sim, e, s) {
        if (s.owner === e.id) return false;
        if (s.target === e.id) return true;
        const o = H().ent(sim, s.owner);
        if (!o) return s.faction !== null && s.faction !== e.faction && e.id === 1;
        return ST.sim.hostile(sim, e, o);
    }

    function pdTarget(sim, e, mz, range) {
        let best = null;
        let bd = range;
        for (let i = 0; i < sim.shots.length; i++) {
            const s = sim.shots[i];
            if ((s.kind !== 'missile' && s.kind !== 'mine') || s.hp <= 0 || (s.kind === 'mine' && !s.armed)) continue;
            const d = Math.hypot(s.x - mz.x, s.y - mz.y);
            if (d < bd && shotHostileTo(sim, e, s)) { bd = d; best = s; }
        }
        return best;
    }

    function turretTarget(sim, e, mz, range) {
        const own = targetOf(sim, e);
        if (own && ST.sim.hostile(sim, e, own) && Math.hypot(own.x - mz.x, own.y - mz.y) <= range) return own;
        const cached = e.flags.tt ? H().ent(sim, e.flags.tt) : null;
        if (cached && cached.hp > 0 && (sim.tick + e.id) % 5 !== 0 && Math.hypot(cached.x - mz.x, cached.y - mz.y) <= range) return cached;
        let best = null;
        let bd = range;
        for (let i = 0; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === e || o.hp <= 0 || o.cloaked) continue;
            const d = Math.hypot(o.x - mz.x, o.y - mz.y);
            if (d < bd && ST.sim.hostile(sim, e, o)) { bd = d; best = o; }
        }
        e.flags.tt = best ? best.id : 0;
        return best;
    }

    function friendlyInLine(sim, e, mz, angle, dist, skip) {
        for (let i = 0; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === e || o === skip || o.hp <= 0) continue;
            const d = Math.hypot(o.x - mz.x, o.y - mz.y);
            if (d >= dist) continue;
            if (Math.abs(ST.util.wrapAngle(Math.atan2(o.y - mz.y, o.x - mz.x) - angle)) < 0.105 && !ST.sim.hostile(sim, e, o)) return true;
        }
        return false;
    }

    function turretStep(sim, e, mi, m, w, r) {
        const mz = muzzle(e, m);
        const tr = ST.equipment.RULES.turretTrack;
        let tgt = null;
        let tx = 0;
        let ty = 0;
        let tvx = 0;
        let tvy = 0;
        if (m.pd) {
            const s = pdTarget(sim, e, mz, w.range);
            if (s) { tgt = s; tx = s.x; ty = s.y; tvx = s.vx; tvy = s.vy; }
        } else {
            const t = turretTarget(sim, e, mz, w.range);
            if (t) { tgt = t; tx = t.x; ty = t.y; tvx = t.vx; tvy = t.vy; }
        }
        let want = 0;
        let L = e.heading + m.aim;
        if (tgt) {
            L = leadAngle(mz.x, mz.y, e.vx, e.vy, { x: tx, y: ty, vx: tvx, vy: tvy }, w.speed);
            want = ST.util.wrapAngle(L - e.heading);
        }
        const lim = w.arc < Math.PI * 2 ? w.arc : Math.PI;
        want = ST.util.clamp(want, -lim, lim);
        m.aim = ST.util.clamp(m.aim + ST.util.clamp(ST.util.wrapAngle(want - m.aim), -tr * DT, tr * DT), -lim, lim);
        if (!tgt || m.cool > 0 || e.energy < w.energy || Math.abs(ST.util.wrapAngle(L - e.heading - m.aim)) >= 0.05) return;
        const dist = Math.hypot(tx - mz.x, ty - mz.y);
        if (dist > w.range || friendlyInLine(sim, e, mz, L, dist, m.pd ? null : tgt) || (!m.pd && bodyInLine(sim, mz.x, mz.y, L, dist))) return;
        fireBolt(sim, e, mi, m, w, e.heading + m.aim + sigmaOf(sim, e, r), mz);
    }

    // true when a held trigger has at least one mount able to shoot this tick (an empty or cooling weapon keeps the cloak)
    function triggerReady(e) {
        for (let mi = 0; mi < e.mounts.length; mi++) {
            const m = e.mounts[mi];
            if (m.slot === 'turret') continue;
            const w = wOf(m.item);
            if (!w) continue;
            if (m.slot === 'secondary') {
                if (e.ctl.fire2 && m.ammo > 0 && m.cool <= 0 && !(e.flags.secKind && w.kind !== e.flags.secKind)) return true;
            } else if (e.ctl.fire && (w.kind === 'beam' ? e.energy >= w.energy * DT : m.cool <= 0 && e.energy >= w.energy)) {
                return true;
            }
        }
        return false;
    }

    function fire(sim, world, r) {
        for (let n = 0; n < sim.ents.length; n++) {
            const e = sim.ents[n];
            // E2: pulling the trigger breaks the player's cloak at once and the shot goes out; turrets hold while it stays on
            if (e.id === 1 && e.cloaked && e.hp > 0 && e.disabled <= 0 && triggerReady(e)) {
                e.cloaked = false;
                H().msg(sim, 'startrader.sim.cloak.fired');
            }
            const idle = e.hp <= 0 || e.disabled > 0 || e.cloaked;
            const target = idle ? null : targetOf(sim, e);
            const hold = e.ai.timer > 0 && e.ai.state === 'attack' && e.id !== 1;
            for (let mi = 0; mi < e.mounts.length; mi++) {
                const m = e.mounts[mi];
                if (m.cool > 0) m.cool = Math.max(0, m.cool - DT);
                if (idle) {
                    m.beam = 0;
                    continue;
                }
                if (m.slot === 'secondary') continue;
                const w = wOf(m.item);
                if (m.slot === 'turret') {
                    const calm = e.id !== 1 && !m.pd && e.ai.state !== 'attack' && e.ai.state !== 'flee';
                    if (!hold && !calm) turretStep(sim, e, mi, m, w, r);
                    continue;
                }
                const want = e.ctl.fire && !hold && !(e.flags.ionFirst && target && target.disabled <= 0 && !(w.ion > 0));
                if (w.kind === 'beam') {
                    if (want) fireBeam(sim, world, e, mi, m, w, target, r);
                    else m.beam = 0;
                } else if (want && m.cool <= 0 && e.energy >= w.energy) {
                    const mz = muzzle(e, m);
                    fireBolt(sim, e, mi, m, w, fixedDir(sim, e, m, w, target, mz, r), mz);
                }
            }
            if (!idle && e.ctl.fire2 && !hold) fireSecondary(sim, world, e, target);
        }
    }

    // ---- shot movement (rule 9) ---------------------------------------------------------------------------------------------------

    function segmentHit(x0, y0, dx, dy, cx, cy, rad) {
        const len2 = dx * dx + dy * dy;
        let t = len2 > 0 ? ((cx - x0) * dx + (cy - y0) * dy) / len2 : 0;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        const px = x0 + dx * t - cx;
        const py = y0 + dy * t - cy;
        return px * px + py * py <= rad * rad ? t : -1;
    }

    function areaDamage(sim, world, s, x, y, blast) {
        for (let i = 0; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o.hp <= 0 || o.id === s.owner) continue;
            if (s.kind === 'mine' && o.id !== 1 && o.faction === s.faction) continue;
            const d = Math.hypot(o.x - x, o.y - y);
            if (d >= blast) continue;
            const f = 1 - d / blast;
            const res = ST.simHit.damage(sim, world, o, s.dmg * f, s.ion * f, s.owner, 'blast');
            H().emit(sim, { type: 'hit', target: o.id, by: s.owner, x: o.x, y: o.y, dmg: s.dmg * f, shield: res.hull <= 0, kind: 'blast' });
        }
        H().emit(sim, { type: 'blast', x: x, y: y, r: blast, owner: s.owner, item: s.item });
    }

    function homing(sim, s, w, r) {
        const t = s.target ? H().ent(sim, s.target) : null;
        if (!t || t.hp <= 0) {
            s.target = 0;
            return;
        }
        const d = Math.hypot(t.x - s.x, t.y - s.y);
        if (!s.rolled) {
            const range = ST.equipment.RULES.ecmRange;
            for (let i = 0; i < sim.ents.length; i++) {
                const o = sim.ents[i];
                if (o.hp <= 0 || o.id === s.owner || !(o.stats.ecm > 0) || Math.hypot(o.x - s.x, o.y - s.y) > range) continue;
                s.rolled = true;
                if (r.chance(o.stats.ecm)) {
                    s.target = 0;
                    return;
                }
                break;
            }
        }
        const L = leadAngle(s.x, s.y, 0, 0, t, w.speed);
        s.heading = ST.util.turnToward(s.heading, L, w.homing * DT);
        s.vx = Math.cos(s.heading) * w.speed;
        s.vy = Math.sin(s.heading) * w.speed;
    }

    function hitEntity(sim, world, s, w, o, t, x0, y0, dx, dy) {
        const x = x0 + dx * t;
        const y = y0 + dy * t;
        s.x = x;
        s.y = y;
        if (w.blast > 0) {
            areaDamage(sim, world, s, x, y, w.blast);
            return;
        }
        const res = ST.simHit.damage(sim, world, o, s.dmg, s.ion, s.owner, s.kind);
        H().emit(sim, { type: 'hit', target: o.id, by: s.owner, x: x, y: y, dmg: s.dmg, shield: res.hull <= 0, kind: s.kind });
    }

    function pdCollide(sim, s, x0, y0, dx, dy) {
        for (let i = 0; i < sim.shots.length; i++) {
            const o = sim.shots[i];
            if ((o.kind !== 'missile' && o.kind !== 'mine') || o.hp <= 0 || o.owner === s.owner || (o.kind === 'mine' && !o.armed)) continue;
            if (segmentHit(x0, y0, dx, dy, o.x, o.y, 7) < 0) continue;
            o.hp = 0;
            H().emit(sim, { type: 'blast', x: o.x, y: o.y, r: 0, owner: s.owner, item: 'point_defence' });
            return true;
        }
        return false;
    }

    function mineTrigger(sim, world, s, w) {
        for (let i = 0; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o.hp <= 0 || o.id === s.owner || (o.faction === s.faction && !(s.owner !== 1 && o.id === 1))) continue;
            if (Math.hypot(o.x - s.x, o.y - s.y) - o.stats.radius <= ST.equipment.RULES.mineTrigger) {
                areaDamage(sim, world, s, s.x, s.y, w.blast || 120);
                return true;
            }
        }
        return false;
    }

    function stepShot(sim, world, s, r) {
        const w = wOf(s.item);
        s.age += DT;
        s.life -= DT;
        if (s.kind === 'missile') {
            if (s.hp <= 0) return false;
            if (s.target) homing(sim, s, w, r);
        } else if (s.kind === 'mine') {
            const k = Math.exp(-1.0 * DT);
            s.vx *= k;
            s.vy *= k;
            if (!s.armed && s.age >= ST.equipment.RULES.mineArm) s.armed = true;
        }
        const x0 = s.x;
        const y0 = s.y;
        const dx = s.vx * DT;
        const dy = s.vy * DT;
        s.x += dx;
        s.y += dy;
        if (s.kind === 'mine') {
            if (s.hp <= 0) return false;
            if (s.armed && mineTrigger(sim, world, s, w)) return false;
            return s.life > 0;
        }
        if (w.pd && pdCollide(sim, s, x0, y0, dx, dy)) return false;
        let bestT = 2;
        let best = null;
        const len = Math.hypot(dx, dy);
        for (let i = 0; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o.id === s.owner || o.hp <= 0) continue;
            const rad = o.stats.radius + s.r + len;
            const ax = o.x - x0;
            const ay = o.y - y0;
            if (ax * ax + ay * ay > rad * rad) continue;
            const t = segmentHit(x0, y0, dx, dy, o.x, o.y, o.stats.radius + s.r);
            if (t >= 0 && t < bestT) { bestT = t; best = o; }
        }
        const bt = bodyBlock(sim, x0, y0, dx, dy);
        if (bt >= 0 && bt < bestT) {
            // a body stops the shot; a missile bursts on it
            if (w.blast > 0 && !w.pd) areaDamage(sim, world, s, x0 + dx * bt, y0 + dy * bt, w.blast);
            return false;
        }
        if (best) {
            hitEntity(sim, world, s, w, best, bestT, x0, y0, dx, dy);
            return false;
        }
        if (s.life <= 0) {
            if (w.blast > 0 && !w.pd) areaDamage(sim, world, s, s.x, s.y, w.blast);
            return false;
        }
        return true;
    }

    function shots(sim, world, r) {
        const list = sim.shots;
        let keep = 0;
        for (let i = 0; i < list.length; i++) {
            const s = list[i];
            if (stepShot(sim, world, s, r)) list[keep++] = s;
        }
        list.length = keep;
    }

    ST.simWeapons = {
        mounts: mounts,
        fire: fire,
        shots: shots,
        threatDps: threatDps,
        dps: threatDps,
        strength: strength,
        leadAngle: leadAngle,
        muzzle: muzzle,
        shotHostileTo: shotHostileTo,
        friendlyInLine: friendlyInLine,
        bodyInLine: bodyInLine
    };
})(typeof window !== 'undefined' ? window : globalThis);
