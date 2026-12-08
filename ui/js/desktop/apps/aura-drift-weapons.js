/* Aura Drift - weapon table, roulette, firing, flamethrower and AI predicates (section 2.9).
   Firing only spawns state (hazards, projectiles, timers); aura-drift-projectiles.js moves
   and resolves it. Everything random goes through race.rng. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;

    function weapon(id, ammo, cooldown, range, hold, colour, front, mid, back, item) {
        const def = {
            id: id, ammo: ammo, cooldown: cooldown, range: range, colour: colour, hold: hold,
            nameKey: 'aura_drift.weapon.' + id + '.name', hintKey: 'aura_drift.weapon.' + id + '.hint',
            weights: { front: front, mid: mid, back: back }, item: item
        };
        return def;
    }
    const list = [
        weapon('oil', 1, 0.9, 3.2, false, '#1b1b22', 7, 3, 0, null),
        weapon('gnome_mine', 1, 1.1, 3.2, false, '#f97316', 9, 5, 0, 'item-gnome_mine'),
        weapon('emp', 1, 1.4, 30, false, '#38bdf8', 3, 4, 5, null),
        weapon('rocket', 1, 1.6, 90, false, '#fb7185', 4, 5, 5, 'item-rocket'),
        weapon('mg', 6, 0.16, 68, true, '#facc15', 7, 5, 5, 'item-bratwurst'),
        weapon('shield', 1, 1.2, 0, false, '#5eead4', 10, 4, 4, null),
        weapon('ducks', 1, 1.4, 80, false, '#fde047', 6, 5, 5, 'item-rubber_duck'),
        weapon('railgun', 1, 2.0, 220, false, '#a5f3fc', 0, 3, 4, null),
        weapon('flamethrower', 1, 0.5, 24, true, '#fb923c', 3, 6, 4, null),
        weapon('frost', 1, 1.2, 30, false, '#bae6fd', 6, 4, 2, 'item-frost_grenade'),
        weapon('air_horn', 1, 1.0, 18, false, '#fbbf24', 8, 4, 2, 'item-air_horn'),
        weapon('black_hole', 1, 1.8, 45, false, '#7c3aed', 0, 3, 5, null),
        weapon('disco', 1, 1.4, 20, false, '#f472b6', 6, 4, 4, 'item-disco_ball'),
        weapon('glove', 1, 1.0, 11, false, '#ef4444', 0, 4, 5, 'item-boxing_glove'),
        weapon('harpoon', 1, 1.6, 60, false, '#94a3b8', 0, 2, 5, 'item-harpoon'),
        weapon('cow', 1, 2.0, 180, false, '#f5f5f4', 0, 2, 4, null),
        weapon('cloak', 1, 1.2, 0, false, '#99f6e4', 0, 2, 5, null),
        weapon('overdrive', 1, 1.2, 0, false, '#f97316', 0, 0, 5, null),
        weapon('popcorn', 2, 0.7, 24, false, '#ffe798', 0, 3, 5, null),
        weapon('bubblegum', 1, 0.9, 4, false, '#ff82bd', 7, 3, 0, null),
        /* The three mean ones: a cloud you cannot see through, a hose for someone else's nitro, and a bomb that
           rides along. Each band still adds up to 100. */
        weapon('stink_bomb', 1, 1.3, 40, false, '#84cc16', 3, 4, 4, null),
        weapon('nitro_thief', 1, 1.4, 34, false, '#22d3ee', 0, 3, 4, null),
        weapon('sticky_bomb', 1, 1.5, 70, false, '#f43f5e', 0, 3, 4, null),
        /* Slapstick & shrink gadgets: every weight band still sums cleanly to 100. */
        weapon('banana', 2, 0.7, 3.2, false, '#fde047', 11, 5, 0, null),
        weapon('trampoline', 1, 1.0, 4.0, false, '#fb7185', 10, 5, 2, null),
        weapon('anvil', 1, 1.8, 175, false, '#64748b', 0, 4, 6, null),
        weapon('shrink_ray', 1, 1.5, 95, false, '#e879f9', 0, 5, 6, null)
    ];
    AD.WEAPONS = {};
    for (const def of list) AD.WEAPONS[def.id] = def;
    AD.WEAPON_IDS = list.map(def => def.id);

    /* rankFraction = (rank - 1) / (field - 1): front under 0.34, back from 0.67. */
    AD.rollWeapon = function (rng, rankFraction, pool) {
        const band = rankFraction < 0.34 ? 'front' : (rankFraction >= 0.67 ? 'back' : 'mid');
        const ids = (pool && pool.length ? pool : AD.WEAPON_IDS).filter(id => AD.WEAPONS[id] && AD.WEAPONS[id].weights[band] > 0);
        let total = 0;
        for (const id of ids) total += AD.WEAPONS[id].weights[band];
        if (!ids.length || total <= 0) return (pool && pool[0]) || AD.WEAPON_IDS[0];
        let roll = rng() * total;
        for (const id of ids) {
            roll -= AD.WEAPONS[id].weights[band];
            if (roll < 0) return id;
        }
        return ids[ids.length - 1];
    };

    AD.giveWeapon = function (race, car, id) {
        if (car.ghost || !race.weapons || !AD.WEAPONS[id]) return;
        car.weapon = id;
        car.ammo = AD.WEAPONS[id].ammo;
        car.cooldown = 0;
        car.fuel = 0;
        car.flame = 0;
        car.weaponLock = 1.1;               /* roulette: firing blocked */
    };

    /* ---- Geometry helpers shared with aura-drift-projectiles.js (internal). ---- */
    const kit = AD.weaponKit = {};

    kit.worldVel = function (v) {
        if (v.airborne) return { x: v.wx, y: v.wy };
        const cos = Math.cos(v.psi), sin = Math.sin(v.psi);
        return { x: v.vx * cos - v.vy * sin, y: v.vx * sin + v.vy * cos };
    };
    /* Position of vehicle b in the frame of vehicle a: fwd/lat in metres, ang from the nose. */
    kit.rel = function (a, b) {
        const dx = b.x - a.x, dy = b.y - a.y;
        const cos = Math.cos(a.psi), sin = Math.sin(a.psi);
        const fwd = dx * cos + dy * sin, lat = -dx * sin + dy * cos;
        return { fwd: fwd, lat: lat, dist: Math.hypot(dx, dy), ang: Math.atan2(Math.abs(lat), fwd) };
    };
    /* Cars a weapon may aim at: not self, not out, not cloaked. The ghost is not in race.cars. */
    kit.rivals = function (race, car) {
        const out = [];
        for (const other of race.cars) {
            if (other === car || other.v.out || other.v.cloak > 0) continue;
            out.push(other);
        }
        return out;
    };
    kit.nearest = function (race, car, maxDist, maxAng, needAhead) {
        let best = null;
        for (const other of kit.rivals(race, car)) {
            const r = kit.rel(car.v, other.v);
            if (r.dist > maxDist || r.ang > maxAng || (needAhead && r.fwd <= 0)) continue;
            if (!best || r.dist < best.rel.dist) best = { car: other, rel: r };
        }
        return best;
    };
    /* A point `ahead` metres further along the road, at the actor's lateral offset (kept on the tarmac). */
    kit.alongTrack = function (race, v, ahead, offset) {
        const s = AD.sampleTrack(race.track, v.x, v.y);
        const p = AD.pointAt(race.track, s.s + ahead);
        const lim = Math.max(1, s.halfWidth - 2);
        const off = clamp(offset === undefined ? s.offset : offset, -lim, lim);
        return { x: p.x + p.nx * off, y: p.y + p.ny * off };
    };
    /* Where a vehicle will be in t seconds if it keeps following the road. */
    kit.predict = function (race, v, t) {
        const speed = Math.max(0, v.vx);
        if (speed < 2) return { x: v.x, y: v.y };
        return kit.alongTrack(race, v, speed * t);
    };
    kit.snap = function (race, x, y) {
        const s = AD.sampleTrack(race.track, x, y);
        return kit.alongTrack(race, { x: x, y: y }, 0, s.offset);
    };

    /* ---- Firing. Each entry spawns state; the telegraph event comes before the effect. ---- */
    function nose(v, d) { return { x: v.x + Math.cos(v.psi) * d, y: v.y + Math.sin(v.psi) * d }; }
    function behind(v, d) { return nose(v, -d); }
    function projectile(type, x, y, psi, speed, ttl, owner, extra) {
        return Object.assign({ type: type, x: x, y: y, z: 0, psi: psi, speed: speed, ttl: ttl, owner: owner }, extra || {});
    }
    /* Arc to a world point: used by frost, black hole, disco and cow. */
    function lob(race, car, type, tx, ty, flight, peak, extra) {
        const v = car.v, n = nose(v, 2.6);
        const dist = Math.hypot(tx - n.x, ty - n.y);
        const p = projectile(type, n.x, n.y, Math.atan2(ty - n.y, tx - n.x), dist / flight, flight + 1, car.index, Object.assign({
            sx: n.x, sy: n.y, tx: tx, ty: ty, t: 0, flight: flight, peak: peak, vz: 4 * peak / flight
        }, extra || {}));
        p.z = 0.6;
        race.projectiles.push(p);
        return p;
    }

    const FIRE = {
        popcorn(race, car, v) {
            for (const other of kit.rivals(race, car)) {
                const r = kit.rel(v, other.v);
                if (!other.v.airborne && r.dist <= AD.WEAPONS.popcorn.range && r.ang < 0.55) {
                    const spin = ((other.index + Math.floor(race.time * 10)) % 2 ? 1 : -1) * 0.6;
                    AD.applyHit(race, other, { by: car.index, weapon: 'popcorn', damage: 4, speed: 0.76, launch: 6.8, spin: spin, shock: true });
                }
            }
        },
        bubblegum(race, car, v) {
            const b = behind(v, 4);
            race.hazards.push({ type: 'bubblegum', x: b.x, y: b.y, r: 3.6, ttl: 12, age: 0, owner: car.index });
        },
        oil(race, car, v) {
            const b = behind(v, 3.2);
            race.hazards.push({ type: 'oil', x: b.x, y: b.y, r: 7, ttl: 9, age: 0, owner: car.index });
        },
        gnome_mine(race, car, v) {
            const b = behind(v, 3.2);
            race.hazards.push({ type: 'gnome_mine', x: b.x, y: b.y, r: 3.4, ttl: 12, arm: 0.15, age: 0, owner: car.index });
        },
        emp(race, car, v) {
            AD.emit(race, 'emp_charge', { car: car.index, x: v.x, y: v.y });
            race.projectiles.push(projectile('emp_charge', v.x, v.y, v.psi, 0, 0.25, car.index));
        },
        rocket(race, car, v) {
            const pick = kit.nearest(race, car, 120, 1.05, true) || kit.nearest(race, car, 40, Math.PI, false);
            const n = nose(v, 3);
            const speed = Math.max(82, Math.max(0, v.vx) + 34);
            race.projectiles.push(projectile('rocket', n.x, n.y, v.psi, speed, 6, car.index, { target: pick ? pick.car.index : null }));
            if (pick) AD.emit(race, 'rocket_lock', { car: car.index, target: pick.car.index });
        },
        mg(race, car, v) {
            const n = nose(v, 3);
            const baseSpeed = Math.max(0, v.vx) + 105;
            for (let i = -2; i <= 2; i++) {
                race.projectiles.push(projectile('bullet', n.x, n.y, v.psi + i * 0.055, baseSpeed * (0.97 + race.rng() * 0.06), 0.65, car.index));
            }
        },
        shield(race, car, v) {
            v.shield = 4;
            v.damage = Math.max(0, v.damage - 22);
            AD.emit(race, 'shield', { x: v.x, y: v.y, car: car.index });
        },
        ducks(race, car, v) {
            const pick = kit.nearest(race, car, 80, Math.PI / 2, true);
            const cos = Math.cos(v.psi), sin = Math.sin(v.psi);
            const speed = Math.max(76, Math.max(0, v.vx) + 24);
            AD.emit(race, 'duck_launch', { car: car.index, count: 5 });
            for (let i = -2; i <= 2; i++) {
                const side = i * 0.9;
                race.projectiles.push(projectile('duck', v.x + cos * 3 - sin * side, v.y + sin * 3 + cos * side,
                    v.psi + i * 0.11, speed, 7, car.index, { target: pick ? pick.car.index : null, wob: race.rng() * 6.28, look: 0 }));
            }
        },
        railgun(race, car, v) {
            const n = nose(v, 2.4);
            AD.emit(race, 'rail_charge', { car: car.index, x: n.x, y: n.y, psi: v.psi });
            race.beams.push({ type: 'rail_aim', x: n.x, y: n.y, x2: n.x + Math.cos(v.psi) * 220, y2: n.y + Math.sin(v.psi) * 220, ttl: 0.35, car: car.index });
            race.projectiles.push(projectile('rail_charge', n.x, n.y, v.psi, 0, 0.35, car.index));
        },
        flamethrower(race, car) {
            car.fuel = 2.5;       /* the flame itself runs in tickFlame while fire is held */
            car.flame = 0;
            car.flameT = 0;
        },
        frost(race, car, v) {
            const pick = kit.nearest(race, car, 45, 1.2, true);
            const flight = 0.7;
            const t = pick ? kit.predict(race, pick.car.v, flight) : kit.alongTrack(race, v, 30 + Math.max(0, v.vx) * flight);
            AD.emit(race, 'frost_throw', { car: car.index, x: v.x, y: v.y, tx: t.x, ty: t.y });
            lob(race, car, 'grenade', t.x, t.y, flight, 3);
        },
        air_horn(race, car, v) {
            const R = 18, victims = [];
            const cleared = AD.clearWeaponsIn(race, v.x, v.y, R);
            for (const other of kit.rivals(race, car)) {
                const dx = other.v.x - v.x, dy = other.v.y - v.y, d = Math.hypot(dx, dy);
                if (d >= R) continue;
                const r = kit.rel(v, other.v);
                if (r.fwd < -1) {
                    const ux = d > 0.01 ? dx / d : -Math.cos(v.psi), uy = d > 0.01 ? dy / d : -Math.sin(v.psi);
                    if (AD.applyHit(race, other, { by: car.index, quiet: true, shock: true, weapon: 'air_horn', push: { x: ux, y: uy, m: 14 } })) victims.push(other.index);
                } else {
                    const side = Math.abs(r.lat) > 0.3 ? Math.sign(r.lat) : (other.index % 2 ? 1 : -1);
                    const ux = -Math.sin(v.psi) * side, uy = Math.cos(v.psi) * side;
                    if (AD.applyHit(race, other, { by: car.index, quiet: true, shock: true, weapon: 'air_horn', speed: 0.78, spin: side * 0.9, push: { x: ux, y: uy, m: 14 } })) victims.push(other.index);
                }
            }
            AD.emit(race, 'horn', { car: car.index, x: v.x, y: v.y, r: R, cleared: cleared, victims: victims });
        },
        black_hole(race, car, v) {
            const flight = 1.1;
            const ahead = [];
            for (const other of kit.rivals(race, car)) {
                const r = kit.rel(v, other.v);
                if (r.fwd > 0 && r.dist <= 80) ahead.push({ car: other, pos: kit.predict(race, other.v, flight) });
            }
            let t;
            if (ahead.length >= 2) {
                let sx = 0, sy = 0;
                for (const p of ahead) { sx += p.pos.x; sy += p.pos.y; }
                t = kit.snap(race, sx / ahead.length, sy / ahead.length);
            } else if (ahead.length === 1) {
                const tv = ahead[0].car.v;
                const lead = tv.vx > 10 ? Math.max(0, tv.vx) * flight + 10 : Math.max(0, tv.vx) * flight - 6;
                t = kit.alongTrack(race, tv, lead);
            } else {
                t = kit.alongTrack(race, v, 45 + Math.max(0, v.vx) * flight);
            }
            lob(race, car, 'hole_shot', t.x, t.y, flight, 5);
        },
        disco(race, car, v) {
            const flight = 0.5;
            const pick = kit.nearest(race, car, 60, 1.1, true);
            const t = pick ? kit.predict(race, pick.car.v, flight) : kit.alongTrack(race, v, 20 + Math.max(0, v.vx) * flight);
            if (car.tally) car.tally.discoFired++;
            lob(race, car, 'disco_shot', t.x, t.y, flight, 2.5);
        },
        glove(race, car, v) {
            const pick = kit.nearest(race, car, 11, 0.75, true);
            race.projectiles.push(projectile('glove', v.x, v.y, v.psi, 0, 0.12, car.index, { target: pick ? pick.car.index : null }));
        },
        harpoon(race, car, v) {
            const pick = kit.nearest(race, car, 60, 0.5236, true);
            const n = nose(v, 2.6);
            AD.emit(race, 'harpoon_fire', { car: car.index, target: pick ? pick.car.index : -1 });
            race.projectiles.push(projectile('harpoon', n.x, n.y, v.psi, Math.max(0, v.vx) + 120, 0.65, car.index, { target: pick ? pick.car.index : null }));
        },
        cow(race, car, v) {
            const pick = kit.nearest(race, car, 180, Math.PI / 2, true);
            const flight = 1.4;
            const t = pick ? kit.predict(race, pick.car.v, flight) : kit.alongTrack(race, v, 70 + Math.max(0, v.vx) * flight);
            const shadow = { type: 'cow_shadow', x: t.x, y: t.y, r: 9, ttl: flight + 0.6, land: flight, tx: t.x, ty: t.y, age: 0, owner: car.index };
            race.hazards.push(shadow);
            AD.emit(race, 'cow_launch', { car: car.index, target: pick ? pick.car.index : -1, tx: t.x, ty: t.y, flight: flight });
            lob(race, car, 'cow', t.x, t.y, flight, 9, { shadow: shadow });
        },
        cloak(race, car, v) {
            v.cloak = 3;
            AD.emit(race, 'cloak_on', { car: car.index });
        },
        overdrive(race, car, v) {
            v.overdrive = 3;
            AD.emit(race, 'overdrive_on', { car: car.index });
        },
        /* Stink bomb: a lobbed cloud. Whoever drives through it cannot steer straight, loses nitro and is slowed. */
        stink_bomb(race, car, v) {
            const pick = kit.nearest(race, car, AD.WEAPONS.stink_bomb.range, 1.1, true);
            const flight = 0.75;
            const t = pick ? kit.predict(race, pick.car.v, flight) : kit.alongTrack(race, v, 22 + Math.max(0, v.vx) * flight);
            AD.emit(race, 'stink_throw', { car: car.index, x: v.x, y: v.y, tx: t.x, ty: t.y });
            lob(race, car, 'stink_shot', t.x, t.y, flight, 3.5);
        },
        /* Nitro thief: a hose to the car ahead. Up to 0.6 of its tank runs over, and it is braked a little.
           A shield or a cloak stops the hose. */
        nitro_thief(race, car, v) {
            const target = kit.nearest(race, car, AD.WEAPONS.nitro_thief.range, 0.42, true);
            const other = target ? target.car : null;
            let taken = 0, landed = false;
            if (other) {
                const had = other.v.nitro;
                landed = AD.applyHit(race, other, { by: car.index, x: other.v.x, y: other.v.y, quiet: true, weapon: 'nitro_thief', speed: 0.88 });
                if (landed) {
                    taken = Math.min(0.6, had);
                    other.v.nitro = had - taken;
                    v.nitro = Math.min(1, v.nitro + taken);
                    race.beams.push({ type: 'siphon', a: car.index, b: other.index, ttl: 0.6 });
                }
            }
            AD.emit(race, 'siphon', { car: car.index, target: other ? other.index : -1, x: v.x, y: v.y, taken: taken, blocked: !!other && !landed });
        },
        /* Sticky bomb: homes in, sticks to the car it hits and goes off after a short fuse. A shield bounces it. */
        sticky_bomb(race, car, v) {
            const pick = kit.nearest(race, car, AD.WEAPONS.sticky_bomb.range, 0.9, true) || kit.nearest(race, car, 30, Math.PI, false);
            const n = nose(v, 2.8);
            race.projectiles.push(projectile('sticky', n.x, n.y, v.psi, Math.max(70, Math.max(0, v.vx) + 28), 3.5, car.index,
                { target: pick ? pick.car.index : null, stuck: -1, fuse: 0 }));
            if (pick) AD.emit(race, 'sticky_lock', { car: car.index, target: pick.car.index });
        },
        /* Giant banana peel trap: drops behind the car and sends followers into a cartoon spin. */
        banana(race, car, v) {
            const b = behind(v, v.car.radius + 2.4);
            race.hazards.push({ type: 'banana', x: b.x, y: b.y, r: 2.2, ttl: 26, arm: 0.15, age: 0, psi: v.psi, owner: car.index });
        },
        /* Spring trampoline pad: launches rivals high in the air without giving them trick/landing boosts. */
        trampoline(race, car, v) {
            const b = behind(v, v.car.radius + 2.8);
            race.hazards.push({ type: 'trampoline', x: b.x, y: b.y, r: 2.8, ttl: 14, arm: 0.15, age: 0, uses: 3, lastBounce: -9, psi: v.psi, owner: car.index });
        },
        /* Cast-iron anvil drop: telegraphed ground bullseye before slamming down to pancake anyone under it. */
        anvil(race, car, v) {
            const lead = race.standings && race.standings[0] && race.standings[0] !== car && !race.standings[0].v.out && race.standings[0].v.cloak <= 0
                ? race.standings[0] : null;
            const pick = kit.nearest(race, car, 175, 0.9, true);
            const target = pick ? pick.car : lead;
            const dropTime = 0.95;
            const t = target ? kit.predict(race, target.v, dropTime) : kit.alongTrack(race, v, 36 + Math.max(0, v.vx) * dropTime);
            const shadow = { type: 'anvil_shadow', x: t.x, y: t.y, r: 4.2, ttl: dropTime + 0.08, land: dropTime, age: 0, target: target ? target.index : -1, owner: car.index };
            race.hazards.push(shadow);
            race.projectiles.push(projectile('anvil', t.x, t.y, v.psi, 0, dropTime, car.index,
                { z: 28, t: 0, dropTime: dropTime, target: target ? target.index : -1, shadow: shadow }));
            AD.emit(race, 'anvil_drop', { car: car.index, target: target ? target.index : -1, x: t.x, y: t.y });
        },
        /* Shrink ray: fast homing plasma bolt that shrinks hit rivals to toy scale with lower weight & top drive. */
        shrink_ray(race, car, v) {
            const pick = kit.nearest(race, car, 95, 0.85, true) || kit.nearest(race, car, 28, Math.PI, false);
            const n = nose(v, 3.0);
            const speed = Math.max(88, Math.max(0, v.vx) + 48);
            race.projectiles.push(projectile('shrink_bolt', n.x, n.y, v.psi, speed, 2.4, car.index,
                { target: pick ? pick.car.index : null, z: 0.6 }));
            if (pick) AD.emit(race, 'shrink_lock', { car: car.index, target: pick.car.index });
        }
    };

    function endWeapon(race, car) {
        const id = car.weapon;
        car.weapon = null;
        car.ammo = 0;
        car.fuel = 0;
        if (id) AD.emit(race, 'weapon_end', { id: id, car: car.index });
    }

    AD.fireWeapon = function (race, car) {
        if (car.ghost || !race.weapons || !car.weapon || car.cooldown > 0 || car.ammo <= 0 || car.weaponLock > 0) return;
        if (car.v.cloak > 0 || car.v.out) return;
        const def = AD.WEAPONS[car.weapon];
        const fire = FIRE[def.id];
        if (!fire) return;
        if (def.id === 'flamethrower' && car.fuel > 0) return;   /* already lit */
        const v = car.v;
        car.cooldown = def.id === 'flamethrower' ? 0 : def.cooldown;
        if (car.tally) car.tally.weaponsFired++;
        AD.emit(race, 'weapon', { id: def.id, x: v.x, y: v.y, car: car.index });
        fire(race, car, v);
        if (def.id === 'flamethrower') return;   /* ammo is spent when the fuel runs out */
        car.ammo--;
        if (car.ammo <= 0) endWeapon(race, car);
    };

    /* ---- Flamethrower: lit by fire, burns while fire is held, pilot flame first. ---- */
    function stopFlame(race, car) {
        if (car.flame > 0) AD.emit(race, 'flame_end', { car: car.index });
        car.flame = 0;
        car.flameT = 0;
    }

    function burn(race, car, dt) {
        const v = car.v, cos = Math.cos(v.psi), sin = Math.sin(v.psi);
        const RANGE = 24, HALF = 0.2967;     /* 17 degrees */
        const flameBeam = race.beams.find(b => b.type === 'flame' && b.car === car.index);
        if (flameBeam) flameBeam.ttl = 0.15;
        else race.beams.push({ type: 'flame', car: car.index, ttl: 0.15 });
        for (const other of kit.rivals(race, car)) {
            const r = kit.rel(v, other.v);
            const radius = other.v.car.radius * 0.7;
            if (r.fwd <= 0 || r.dist > RANGE + radius || r.ang > HALF + Math.atan(radius / Math.max(2, r.dist))) continue;
            if (other.v.shield > 0) {
                if (race.time - (other.flameBlockAt === undefined ? -9 : other.flameBlockAt) > 0.5) {
                    other.flameBlockAt = race.time;
                    AD.emit(race, 'shield_block', { x: other.v.x, y: other.v.y, car: other.index, by: car.index });
                }
                continue;
            }
            other.v.damage = clamp(other.v.damage + 14 * dt, 0, 100);
            other.v.heat = Math.min(1.5, other.v.heat + 2.2 * dt);
            if (other.v.vx > 10) other.v.vx *= Math.exp(-0.55 * dt);
            if (race.time - (other.flameHitAt === undefined ? -9 : other.flameHitAt) > 0.3) {
                other.flameHitAt = race.time;
                if (other.tally) other.tally.hitsTaken++;
                if (car.tally) car.tally.hitsDealt++;
                AD.emit(race, 'flame_hit', { car: other.index, by: car.index, x: other.v.x, y: other.v.y });
            }
        }
        /* Fire melts frost: an ice patch on the flame axis disappears. */
        for (let i = race.hazards.length - 1; i >= 0; i--) {
            const h = race.hazards[i];
            if (h.type !== 'ice') continue;
            const dx = h.x - v.x, dy = h.y - v.y;
            const fwd = dx * cos + dy * sin, lat = Math.abs(-dx * sin + dy * cos);
            if (fwd > -h.r * 0.5 && fwd < RANGE + h.r * 0.5 && lat < h.r * 0.8) race.hazards.splice(i, 1);
        }
    }

    function tickFlame(race, car, fire, dt) {
        const v = car.v;
        if (v.cloak > 0 || v.out || !fire) { stopFlame(race, car); return; }
        if (car.flame === 0) {
            car.flame = 1;
            car.flameT = 0;
            AD.emit(race, 'flame_start', { car: car.index });
        }
        if (car.flame === 1) {
            car.flameT += dt;
            if (car.flameT < 0.12) return;      /* pilot flame: the telegraph */
            car.flame = 2;
        }
        car.fuel = Math.max(0, car.fuel - dt);
        burn(race, car, dt);
        if (car.fuel <= 0) { stopFlame(race, car); endWeapon(race, car); }
    }

    /* Fire latch, cooldown and roulette lock. `hold` weapons repeat while fire is held. */
    AD.updateWeaponInput = function (race, car, input, dt) {
        if (car.ghost) return;
        if (car.cooldown > 0) car.cooldown = Math.max(0, car.cooldown - dt);
        if (car.weaponLock > 0) car.weaponLock = Math.max(0, car.weaponLock - dt);
        const fire = !!input.fire;
        const edge = fire && !car.fireLatch;
        car.fireLatch = fire;
        if (!race.weapons || car.v.out) { if (car.flame) stopFlame(race, car); return; }
        if (car.weapon && car.v.cloak <= 0) {
            const def = AD.WEAPONS[car.weapon];
            if (fire && (edge || def.hold) && car.cooldown <= 0 && car.weaponLock <= 0) AD.fireWeapon(race, car);
        }
        if (car.weapon === 'flamethrower' && car.fuel > 0) tickFlame(race, car, fire, dt);
        else if (car.flame) stopFlame(race, car);
    };

    /* ---- AI predicates (section 2.9 "AI fires when"). Deterministic: no randomness. ---- */
    function count(race, car, test) {
        let n = 0;
        for (const other of kit.rivals(race, car)) if (test(kit.rel(car.v, other.v), other)) n++;
        return n;
    }
    function any(race, car, test) { return count(race, car, test) > 0; }
    const DEG = Math.PI / 180;

    /* Something is about to hit this car and a shield or cloak would help. */
    function threatened(race, car) {
        const v = car.v;
        for (const p of race.projectiles) {
            if (p.owner === car.index) continue;
            if ((p.type === 'rocket' || p.type === 'duck' || p.type === 'harpoon' || p.type === 'sticky' || p.type === 'shrink_bolt') && p.target === car.index &&
                AD.distance(p.x, p.y, v.x, v.y) < 70) return true;
            if (p.type === 'rail_charge') {
                const dx = v.x - p.x, dy = v.y - p.y;
                const fwd = dx * Math.cos(p.psi) + dy * Math.sin(p.psi);
                const lat = Math.abs(-dx * Math.sin(p.psi) + dy * Math.cos(p.psi));
                if (fwd > 0 && fwd < 230 && lat < 3.5) return true;
            }
        }
        for (const h of race.hazards) {
            if ((h.type === 'cow_shadow' || h.type === 'anvil_shadow') && h.owner !== car.index && AD.distance(h.x, h.y, v.x, v.y) < 16) return true;
        }
        return false;
    }
    function straightAhead(race, car, metres) {
        const track = race.track, n = track.samples.length;
        const first = AD.sampleTrack(track, car.v.x, car.v.y).index;
        const steps = Math.ceil(metres / (track.length / n) / 2);
        for (let k = 0; k <= steps; k++) if (track.curvature[(first + k * 2) % n] >= 0.01) return false;
        return true;
    }
    function rankFraction(race, car) {
        const field = race.cars.length;
        const rank = Math.max(1, race.standings.indexOf(car) + 1);
        return field > 1 ? (rank - 1) / (field - 1) : 0;
    }
    function hostileNear(race, car, radius) {
        for (const p of race.projectiles) {
            if (p.owner === car.index || p.type === 'emp_charge' || p.type === 'rail_charge' || p.type === 'glove') continue;
            if (AD.distance(p.x, p.y, car.v.x, car.v.y) < radius) return true;
        }
        return false;
    }

    const PRED = {
        popcorn: (race, car) => any(race, car, (r, other) => !other.v.airborne && r.dist <= AD.WEAPONS.popcorn.range && r.ang < 0.55),
        bubblegum: (race, car) => any(race, car, r => r.fwd < 0 && r.dist < 32 && Math.abs(r.lat) < 5),
        oil: (race, car) => any(race, car, r => r.fwd < 0 && r.dist <= 40 && Math.abs(r.lat) < 9),
        gnome_mine: (race, car) => any(race, car, r => r.fwd < 0 && r.dist <= 35 && Math.abs(r.lat) < 8),
        emp: (race, car) => count(race, car, r => r.dist <= 26) >= 2 || any(race, car, r => r.dist <= 14),
        rocket: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= 90 && r.ang <= 60 * DEG),
        mg: (race, car) => any(race, car, r => r.fwd > 4 && r.dist <= 50 && r.ang <= 12 * DEG && Math.abs(r.lat) < 4.2),
        shield: (race, car) => car.v.shield <= 0 && (threatened(race, car) || car.v.damage > 50),
        ducks: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= 80 && Math.abs(r.lat) < 30),
        railgun: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= 150 && r.ang <= 5 * DEG),
        flamethrower: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= 24 && r.ang <= 17 * DEG),
        frost: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= 45 && Math.abs(r.lat) < 20),
        air_horn: (race, car) => hostileNear(race, car, 12) || any(race, car, r => r.dist <= 12),
        black_hole: (race, car) => count(race, car, r => r.fwd > 0 && r.dist <= 80) >= 2,
        disco: (race, car) => any(race, car, r => r.dist <= 50 && r.fwd > -5),
        glove: (race, car) => any(race, car, r => r.dist <= 11 && r.ang <= 42 * DEG),
        harpoon: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= 60 && r.ang <= 30 * DEG),
        cow: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= 180),
        cloak: (race, car) => threatened(race, car) || (race.laps < 99
            ? car.progress >= race.laps * race.track.length * 0.67
            : rankFraction(race, car) >= 0.67) && any(race, car, r => r.dist <= 60),
        overdrive: (race, car) => car.v.vx > 25 && !car.v.airborne && straightAhead(race, car, 120),
        stink_bomb: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= AD.WEAPONS.stink_bomb.range && Math.abs(r.lat) < 16),
        nitro_thief: (race, car) => any(race, car, (r, other) => r.fwd > 0 && r.dist <= 30 && r.ang <= 0.42 && other.v.nitro > 0.15),
        sticky_bomb: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= 60 && r.ang <= 40 * DEG),
        banana: (race, car) => any(race, car, r => r.fwd < 0 && r.dist <= 32 && Math.abs(r.lat) < 7) || !!(race.standings && race.standings[0] === car && any(race, car, r => r.dist <= 65)),
        trampoline: (race, car) => any(race, car, r => r.fwd < 0 && r.dist <= 38 && Math.abs(r.lat) < 8),
        anvil: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= 175) || !!(race.standings && race.standings[0] && race.standings[0] !== car && race.standings[0].v.cloak <= 0),
        shrink_ray: (race, car) => any(race, car, r => r.fwd > 0 && r.dist <= 95 && r.ang <= 0.85)
    };
    const INSTANT = { shield: 0.12, cloak: 0.12, air_horn: 0.1, glove: 0.08, overdrive: 0.2, mg: 0.05, flamethrower: 0 };

    const TARGETED = {
        rocket: [120, 1.05, true], railgun: [220, 0.25, true], harpoon: [60, 0.5236, true],
        cow: [180, Math.PI / 2, true], sticky_bomb: [70, 0.9, true], anvil: [175, 0.9, true],
        shrink_ray: [95, 0.85, true], nitro_thief: [34, 0.42, true], glove: [11, 0.75, true]
    };
    AD.lockTarget = function (race, car) {
        if (!race || !car || !race.weapons || !car.weapon || car.v.out || car.v.cloak > 0) return null;
        const spec = TARGETED[car.weapon];
        if (!spec) return null;
        let pick = kit.nearest(race, car, spec[0], spec[1], spec[2]);
        if (!pick && (car.weapon === 'rocket' || car.weapon === 'sticky_bomb' || car.weapon === 'shrink_ray')) {
            pick = kit.nearest(race, car, 32, Math.PI, false);
        }
        if (!pick && car.weapon === 'anvil' && race.standings && race.standings[0] && race.standings[0] !== car && !race.standings[0].v.out && race.standings[0].v.cloak <= 0) {
            const lead = race.standings[0];
            return { car: lead, weapon: car.weapon, dist: Math.round(AD.distance(car.v.x, car.v.y, lead.v.x, lead.v.y)) };
        }
        return pick ? { car: pick.car, weapon: car.weapon, dist: Math.round(pick.rel.dist) } : null;
    };

    /* A weapon that never finds its situation would block every later crate
       (a spread-out field on a long track). After STALE seconds any rival in
       reach is reason enough, after DUMP seconds the pickup is simply used. */
    const STALE = 12, DUMP = 26;
    function staleFire(race, car) {
        const held = car.ai.holdTime;
        if (held < STALE) return false;
        if (held >= DUMP) return true;
        return any(race, car, r => r.dist <= 130);
    }

    AD.aiWantsFire = function (race, car) {
        if (car.ghost || car.index < 0 || !race.weapons || !car.weapon) return false;
        if (car.weaponLock > 0 || car.v.cloak > 0 || car.v.out) return false;
        if (car.ai.holdId !== car.weapon) { car.ai.holdId = car.weapon; car.ai.holdTime = 0; }
        car.ai.holdTime += AD.STEP;
        const test = PRED[car.weapon];
        const want = (!!test && test(race, car)) || staleFire(race, car);
        if (!want) { car.ai.fireHold = 0; return false; }
        if (car.weapon === 'flamethrower' && car.fuel > 0) return true;
        /* Reaction time grows with the driver's lack of skill; defensive pickups react fast. */
        const need = INSTANT[car.weapon] !== undefined ? INSTANT[car.weapon] : 0.2 + (1 - clamp(car.ai.skill || 1, 0, 1)) * 2.5;
        car.ai.fireHold = (car.ai.fireHold || 0) + AD.STEP;
        if (car.ai.fireHold < need) return false;
        car.ai.fireHold = 0;
        car.ai.holdTime = 0;
        return true;
    };
})();
