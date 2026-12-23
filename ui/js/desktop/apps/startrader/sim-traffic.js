/* StarTrader sim-traffic: population targets, initial traffic, spawning and despawning, hulls, cargo, hunters, distress and backup. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const H = function () { return ST.sim.H; };
    const K = function () { return ST.sim.C; };
    const TWO_PI = Math.PI * 2;
    const ROLE_ORDER = ['trader', 'police', 'pirate', 'civ', 'navy'];
    const DANGER_MOD = { easy: -1, normal: 0, hard: 1 };

    const HULL_WEIGHTS = Object.freeze({
        trader: Object.freeze({ sparrow: 3, mule: 4, packhorse: 3, caravel: 2, drifter: 1, leviathan: '1+0.3d', argosy: 0.3 }),
        civ: Object.freeze({ sparrow: 3, stiletto: 1, mule: 1 }),
        police: Object.freeze({ lancer: 3, warden: '1+d' }),
        pirate: Object.freeze({ corsair: 4, wasp: 2, drifter: 1, marauder: '0.5+d' }),
        navy: Object.freeze({ warden: 2, lancer: 2, bastion: 1 }),
        hunter: Object.freeze({ wasp: 2, corsair: 2, stiletto: 1 })
    });
    const DERELICT_WEIGHTS = { mule: 3, packhorse: 2, caravel: 1 };

    function dist(a, b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }

    function weightOf(w, d) {
        if (typeof w === 'number') return w;
        const m = /^([0-9.]+)\+([0-9.]*)d$/.exec(w);
        return m ? Number(m[1]) + (m[2] === '' ? 1 : Number(m[2])) * d : 0;
    }

    function hullFor(sim, role, tier, r) {
        const table = HULL_WEIGHTS[role] || HULL_WEIGHTS.trader;
        const protect = H().starterProtected(sim);
        const list = [];
        Object.keys(table).forEach(function (id) {
            const hull = ST.hulls.get(id);
            if (!hull || hull.npcRoles.indexOf(role) < 0) return;
            let w = weightOf(table[id], tier);
            if (id === 'marauder' && protect) w = 0;
            if (w > 0) list.push([id, w]);
        });
        const pick = r.weighted(list, function (row) { return row[1]; });
        return pick ? pick[0] : list.length ? list[0][0] : 'sparrow';
    }

    function danger(security, dangerBias, difficulty) {
        const base = Math.round((5 - security) / 1.7 + dangerBias * 0.8) + (DANGER_MOD[difficulty] || 0);
        return ST.util.clamp(base, 0, 3);
    }

    function dayFactor(sim, world) {
        return 0.85 + 0.3 * (ST.rng.seedOf(sim.info.seed, 'traffic', sim.info.systemId, Math.floor(world.day)) / 4294967296);
    }

    function wantedOwner(sim, world) {
        const st = H().lawState(world, sim.info.owner);
        return st === 'wanted' || st === 'fugitive';
    }

    // A8: a running blockade event in this system raises the pirate population and posts a picket.
    function blockaded(sim, world) {
        if (!world || !ST.events || typeof ST.events.active !== 'function') return false;
        return ST.events.active(world, sim.info.systemId).some(function (ev) { return ev.kind === 'blockade'; });
    }

    function targets(sim, world) {
        const info = sim.info;
        const P = ST.simAi.params(info.difficulty);
        const dayF = dayFactor(sim, world);
        const clamp = ST.util.clamp;
        const out = { trader: 0, police: 0, pirate: 0, navy: 0, hunter: 0, civ: 0 };
        out.trader = clamp(Math.round((1 + 1.4 * info.traffic) * dayF * (info.war ? 0.7 : 1)), 1, 9);
        out.civ = clamp(Math.round(0.5 * info.traffic * dayF), 0, 3);
        out.police = info.owner ? clamp(Math.round(0.4 + info.security), 0, 6) + (wantedOwner(sim, world) ? 1 : 0) : 0;
        out.pirate = clamp(Math.round((5 - info.security) * 0.8 * P.piratePop), 0, 6) + (info.haven ? 1 : 0);
        out.navy = info.war ? (info.frontline ? 6 : 3) : 0;
        if (blockaded(sim, world)) out.pirate += 2;
        if (H().starterProtected(sim)) out.pirate = Math.max(0, out.pirate - 1);
        let over = out.trader + out.civ + out.police + out.pirate + out.navy - 32;
        ['trader', 'civ', 'pirate'].forEach(function (role) {
            const cut = Math.min(Math.max(0, over), role === 'trader' ? out.trader - 1 : out[role]);
            out[role] -= cut;
            over -= cut;
        });
        return out;
    }

    function recount(sim) {
        const c = { trader: 0, police: 0, pirate: 0, navy: 0, hunter: 0, civ: 0 };
        sim.ents.forEach(function (e) {
            if (e.id === 1 || e.flags.mission || e.flags.distress || e.flags.derelict || e.flags.legend || e.flags.remove) return;
            if (c[e.role] !== undefined) c[e.role] += 1;
        });
        sim.traffic.counts = c;
        return c;
    }

    // ---- cargo (rule 14) ---------------------------------------------------------------------------------------------------

    function originEconomy(sim, r) {
        const id = r.pick(sim.info.docks);
        const dock = id ? ST.galaxy.dock(sim.info.seed, id) : null;
        return dock ? dock.economy : 'trade_hub';
    }

    function packCargo(chosen, capacity) {
        const out = {};
        if (!chosen.length || capacity < 1) return out;
        const each = Math.max(1, Math.floor(capacity / chosen.length));
        ST.goods.LIST.forEach(function (c) { if (chosen.indexOf(c.id) >= 0) out[c.id] = each; });
        return out;
    }

    function cargoFor(sim, role, hullId, r) {
        const hull = ST.hulls.get(hullId);
        if (!hull) return {};
        if (role === 'pirate') {
            const goods = ST.goods.LIST;
            const chosen = [r.pick(goods).id];
            if (r.chance(0.4)) chosen.push(r.pick(goods).id);
            return packCargo(chosen, Math.floor(hull.cargo * r.range(0, 0.3)));
        }
        if (role !== 'trader' && role !== 'civ') return {};
        const eco = originEconomy(sim, r);
        const legal = ST.goods.LIST.filter(function (c) { return c.legal === 'legal' || c.legal === 'restricted'; });
        const count = r.irange(1, 3);
        const chosen = [];
        for (let i = 0; i < count; i++) {
            const pick = r.weighted(legal.filter(function (c) { return chosen.indexOf(c.id) < 0; }), function (c) { return (c.prod[eco] || 0) + 0.1; });
            if (pick) chosen.push(pick.id);
        }
        const cargo = packCargo(chosen, Math.floor(hull.cargo * r.range(0.4, 0.9)));
        if (role === 'trader' && hullId === 'drifter' && r.chance(0.5)) {
            const illegal = ST.goods.LIST.filter(function (c) { return c.legal === 'illegal'; });
            const bad = r.pick(illegal);
            if (bad) cargo[bad.id] = Math.max(1, Math.floor(hull.cargo * 0.1));
        }
        return cargo;
    }

    // ---- bounty (rule 13) ------------------------------------------------------------------------------------------------------

    function softBounty(sim, world) {
        const v = Number(world.flags['stsim.pk.' + sim.info.systemId]) || 0;
        return Math.floor(v / 100) === Math.floor(world.day) && v % 100 >= K().BOUNTY_SOFT_KILLS ? K().BOUNTY_SOFT_MUL : 1;
    }

    function pirateBounty(sim, world, hullId, r) {
        const base = ST.law && typeof ST.law.npcBounty === 'function' ? ST.law.npcBounty(r, 'pirate', hullId) : 0;
        return Math.round(base * softBounty(sim, world));
    }

    function bountyFaction(sim, r) {
        return sim.info.owner || r.pick(sim.info.majors) || null;
    }

    // ---- placement helpers --------------------------------------------------------------------------------------------------------

    function laneSpot(sim, r) {
        const docks = sim.bodies.filter(function (b) { return b.dock; });
        for (let n = 0; n < 8; n++) {
            const d = docks.length ? r.pick(docks) : null;
            const rp = H().ringPoint(sim, r.range(0, TWO_PI));
            const t = r.range(0.3, 0.7);
            const p = d ? { x: d.x + (rp.x - d.x) * t, y: d.y + (rp.y - d.y) * t } : rp;
            if (docks.every(function (b) { return Math.hypot(b.x - p.x, b.y - p.y) >= 2000; })) return p;
        }
        return H().ringPoint(sim, r.range(0, TWO_PI));
    }

    function farSpot(sim, r, minD, make) {
        const p = sim.ents[0];
        for (let n = 0; n < 10; n++) {
            const s = make();
            if (Math.hypot(s.x - p.x, s.y - p.y) >= minD) return s;
        }
        return null;
    }

    function ringNear(sim) {
        const p = sim.ents[0];
        const base = Math.atan2(p.y, p.x);
        for (let k = 0; k < 130; k++) {
            const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.05;
            const s = H().ringPoint(sim, a);
            if (Math.hypot(s.x - p.x, s.y - p.y) >= 4000) return s;
        }
        return H().ringPoint(sim, base + Math.PI);
    }

    function dockOrRing(sim, r) {
        const docks = sim.bodies.filter(function (b) { return b.dock; });
        if (docks.length && r.chance(0.5)) {
            const b = r.pick(docks);
            return { kind: 'body', id: b.id, x: b.x, y: b.y };
        }
        const p = H().ringPoint(sim, r.range(0, TWO_PI));
        return { kind: 'jump', id: null, x: p.x, y: p.y };
    }

    function spawnSpec(sim, world, spec, r, free) {
        return ST.sim.spawnWith(sim, world, spec, r, !!free);
    }

    // ---- initial population (rule 4) ----------------------------------------------------------------------------------------------

    function tierFor(sim, role) {
        const t = sim.info.danger;
        return H().starterProtected(sim) && (role === 'pirate' || role === 'hunter') ? Math.min(t, 1) : t;
    }

    // ---- pirate strength scales with the player (T x player strength, T from the system security) ----------------------------

    const FIT_CACHE = new Map();

    function clone(o) {
        return JSON.parse(JSON.stringify(o));
    }

    function fitStrength(hullId, fit) {
        return ST.missionsGen.playerStrength({ player: { ship: { hull: hullId, fit: fit } } });
    }

    function blank(list) {
        return list.map(function () { return null; });
    }

    // Loadout variants of one hull: light ones (a single primary, no shield booster, no missile) and the tiered standard fits.
    function fitVariants(hullId) {
        let list = FIT_CACHE.get(hullId);
        if (list) return list;
        list = [];
        const add = function (tier, fit) {
            if (fit) list.push({ tier: tier, fit: fit, str: fitStrength(hullId, fit) });
        };
        const base = ST.ships.loadout(hullId, 'pirate', 0, ST.rng.stream('pirate-fit', hullId, 'base'));
        const bare = clone(base);
        bare.secondary = blank(bare.secondary);
        bare.utility = blank(bare.utility);
        const light = clone(bare);
        let seen = false;
        light.primary = light.primary.map(function (id) {
            if (id && !seen) { seen = true; return id; }
            return null;
        });
        const noMissile = clone(base);
        noMissile.secondary = blank(noMissile.secondary);
        const lightShield = clone(base);
        lightShield.secondary = blank(lightShield.secondary);
        lightShield.primary = clone(light.primary);
        add(0, light);
        add(0, lightShield);
        add(0, bare);
        add(0, noMissile);
        for (let t = 0; t <= 3; t++) add(t, ST.ships.loadout(hullId, 'pirate', t, ST.rng.stream('pirate-fit', hullId, t)));
        FIT_CACHE.set(hullId, list);
        return list;
    }

    // Target ratio of the pirate strength to the player's: 0.8 at security 5 up to 2.0 at security 0.
    function pirateRatio(security) {
        return 0.8 + 1.2 * (5 - ST.util.clamp(Number(security) || 0, 0, 5)) / 5;
    }

    function pirateChoice(sim, world, r, tier) {
        if (!ST.missionsGen || !world || !world.player || !world.player.ship) return null;
        const P = ST.missionsGen.playerStrength(world);
        if (!(P > 0)) return null;
        const target = pirateRatio(sim.info.security) * P;
        const protect = H().starterProtected(sim);
        const hulls = ['sparrow'];
        Object.keys(HULL_WEIGHTS.pirate).forEach(function (id) {
            if (ST.hulls.get(id) && !(id === 'marauder' && protect)) hulls.push(id);
        });
        const rows = [];
        hulls.forEach(function (id) {
            const w = id === 'sparrow' ? 1 : Math.max(0.2, weightOf(HULL_WEIGHTS.pirate[id], tier));
            fitVariants(id).forEach(function (v) {
                if (protect && v.tier > 1) return;
                const lr = Math.log(Math.max(1, v.str) / target);
                rows.push({ hull: id, v: v, w: w * Math.exp(-lr * lr / (2 * 0.22 * 0.22)) + 1e-6 * w });
            });
        });
        return r.weighted(rows, function (row) { return row.w; }) || null;
    }

    function pirateSpec(sim, world, r, at) {
        const tier = tierFor(sim, 'pirate');
        const choice = pirateChoice(sim, world, r, tier);
        const hull = choice ? choice.hull : hullFor(sim, 'pirate', tier, r);
        const spec = { role: 'pirate', hull: hull, tier: choice ? choice.v.tier : tier, at: at, bounty: pirateBounty(sim, world, hull, r), bountyFaction: bountyFaction(sim, r) };
        if (choice) spec.fit = clone(choice.v.fit);
        return spec;
    }

    function placeTravellers(sim, world, r, role, n) {
        for (let i = 0; i < n; i++) {
            const a = dockOrRing(sim, r);
            const b = dockOrRing(sim, r);
            const t = r.next();
            const pos = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
            const p = sim.ents[0];
            if (Math.hypot(pos.x - p.x, pos.y - p.y) < 3000) continue;
            const spec = { role: role, tier: tierFor(sim, role), at: { kind: 'point', x: pos.x, y: pos.y }, ai: { state: 'travel', dest: b } };
            if (role === 'trader' && sim.info.security <= 2 && r.chance(0.2)) spec.flags = { smuggler: true };
            spawnSpec(sim, world, spec, r, false);
        }
    }

    function placePolice(sim, world, r, n) {
        for (let i = 0; i < n; i++) {
            const spot = farSpot(sim, r, 3000, function () { return roleWaypoint(sim, r); });
            if (spot) spawnSpec(sim, world, { role: 'police', tier: tierFor(sim, 'police'), at: { kind: 'point', x: spot.x, y: spot.y }, ai: { state: 'patrol' } }, r, false);
        }
    }

    function roleWaypoint(sim, r) {
        const docks = sim.bodies.filter(function (b) { return b.dock; });
        if (docks.length && r.chance(0.6)) {
            const b = r.pick(docks);
            const a = r.range(0, TWO_PI);
            return { x: b.x + Math.cos(a) * (b.land + 800), y: b.y + Math.sin(a) * (b.land + 800) };
        }
        return H().ringPoint(sim, r.range(0, TWO_PI));
    }

    function placePirates(sim, world, r, n) {
        let left = n;
        let group = 0;
        while (left > 0) {
            const spot = farSpot(sim, r, 5000, function () { return laneSpot(sim, r); });
            if (!spot) break;
            const lead = pirateSpec(sim, world, r, { kind: 'point', x: spot.x, y: spot.y });
            const pair = left >= 2 && sim.info.danger >= 2;
            group += 1;
            if (pair) lead.flags = { group: 'pg' + group + '-' + sim.nextId, leader: true };
            const leader = spawnSpec(sim, world, lead, r, false);
            left -= 1;
            if (pair && leader) {
                const wing = pirateSpec(sim, world, r, { kind: 'point', x: spot.x + 120, y: spot.y + 60 });
                wing.flags = { group: lead.flags.group };
                wing.ai = { state: 'escort', target: leader.id };
                spawnSpec(sim, world, wing, r, false);
                left -= 1;
            }
        }
    }

    function navyGroup(sim, world, r, faction, angle) {
        const ring = H().ringPoint(sim, angle);
        const p = sim.ents[0];
        if (Math.hypot(ring.x - p.x, ring.y - p.y) < 5000) return 0;
        const tier = tierFor(sim, 'navy');
        const hulls = ['bastion', 'warden'].filter(function (h) { return ST.hulls.get(h); });
        const leadHull = tier >= 2 && r.chance(0.3) ? hulls[0] : hulls[1];
        const group = 'ng' + sim.nextId;
        const lead = spawnSpec(sim, world, { role: 'navy', hull: leadHull, tier: tier, faction: faction, at: { kind: 'point', x: ring.x, y: ring.y },
            flags: { group: group, leader: true }, ai: { state: 'patrol' } }, r, false);
        if (!lead) return 0;
        for (let k = 0; k < 2; k++) {
            spawnSpec(sim, world, { role: 'navy', hull: 'lancer', tier: tier, faction: faction,
                at: { kind: 'point', x: ring.x - Math.cos(angle) * 80, y: ring.y - Math.sin(angle) * 80 + (k ? 90 : -90) },
                flags: { group: group }, ai: { state: 'escort', target: lead.id } }, r, false);
        }
        return 3;
    }

    function placeNavy(sim, world, r, n) {
        const info = sim.info;
        const groups = Math.max(1, Math.ceil(n / 3));
        let enemy = null;
        info.wars.forEach(function (w) {
            if (w[0] === info.owner) enemy = w[1];
            else if (w[1] === info.owner) enemy = w[0];
        });
        for (let g = 0; g < groups; g++) {
            const faction = info.frontline && enemy && g % 2 === 1 ? enemy : info.owner;
            navyGroup(sim, world, r, faction, r.range(0, TWO_PI));
        }
    }

    function scheduleHunters(sim, world, r) {
        const info = sim.info;
        let p = 0;
        let fugitive = false;
        const noto = ST.player && typeof ST.player.notoriety === 'function' ? ST.player.notoriety(world) : 0;
        let offender = 0;
        ST.factions.list(info.seed, sim.g).forEach(function (f) {
            const st = H().lawState(world, f.key);
            if (st === 'offender' && noto >= 50) offender = 0.08;
            if (st !== 'wanted' && st !== 'fugitive') return;
            const rec = (world.player.legal && world.player.legal[f.key]) || {};
            p += (st === 'fugitive' ? 2 : 1) * 0.15 + (rec.bounty || 0) / 20000;
            if (st === 'fugitive') fugitive = true;
        });
        // notoriety x(1 + n/50) for a wanted player; from n >= 50 a mere offender draws a small flat chance
        p = Math.min(0.6, p * (1 + noto / 50) + offender);
        if (!(p > 0) || !r.chance(p)) return;
        const n = fugitive && info.danger >= 2 ? 2 : 1;
        for (let i = 0; i < n; i++) {
            sim.traffic.queue.push({ spec: { role: 'hunter', at: { kind: 'ringNear' }, minDist: 0, ai: { state: 'pursue', target: 1 } }, at: sim.t + r.range(20, 60) });
        }
    }

    // A customs patrol: a ship that rides heavy with forbidden goods into policed space draws a patrol that waits at a dock.
    function scheduleCustoms(sim, world, r) {
        const sec = sim.info.security;
        if (!(sec >= 1) || !sim.info.owner || H().starterProtected(sim) || !ST.law || typeof ST.law.carriesContraband !== 'function') return;
        if (!ST.law.carriesContraband(world, sim.info.owner)) return;
        if (!r.chance(Math.min(0.7, 0.2 + 0.1 * sec))) return;
        sim.bodies.filter(function (b) { return b.dock; }).slice(0, 3).forEach(function (b) {
            const a = r.range(0, TWO_PI);
            sim.traffic.queue.push({
                spec: { role: 'police', tier: tierFor(sim, 'police'), at: { kind: 'point', x: b.x + Math.cos(a) * (b.land + 700), y: b.y + Math.sin(a) * (b.land + 700) }, flags: { customs: true }, ai: { state: 'patrol' } },
                at: sim.t, free: true
            });
        });
    }

    function trapChance(world, security) {
        if (ST.dialogue && typeof ST.dialogue.trapChance === 'function') return ST.dialogue.trapChance(world, security);
        return 0.15 + 0.07 * (5 - security);
    }

    function placeDistress(sim, world, r) {
        if (sim.flags.distressDone || !r.chance(sim.info.security >= 4 ? 0.14 : 0.06)) return;
        const spot = farSpot(sim, r, 4000, function () { return laneSpot(sim, r); });
        if (!spot) return;
        sim.flags.distressDone = true;
        const role = r.chance(0.5) ? 'trader' : 'civ';
        spawnSpec(sim, world, {
            role: role, at: { kind: 'point', x: spot.x, y: spot.y }, disabled: 1e9, flags: { distress: { trap: r.chance(trapChance(world, sim.info.security)) } },
            ai: { state: 'idle' }
        }, r, true);
    }

    function placeDerelict(sim, world, r) {
        if (sim.flags.derelictDone) return;
        sim.flags.derelictDone = true;
        if (!r.chance(sim.info.security >= 4 ? 0.12 : 0.05)) return;
        const spot = farSpot(sim, r, 4000, function () { return laneSpot(sim, r); });
        if (!spot) return;
        const list = Object.keys(DERELICT_WEIGHTS);
        const hull = r.weighted(list, function (id) { return DERELICT_WEIGHTS[id]; });
        const ent = spawnSpec(sim, world, {
            role: 'civ', hull: hull, faction: null, at: { kind: 'point', x: spot.x, y: spot.y }, disabled: 1e9,
            cargo: cargoFor(sim, 'trader', hull, r), flags: { derelict: true }, ai: { state: 'idle' }
        }, r, true);
        if (ent) ent.npc = null;
    }

    function queueMissions(sim, world) {
        if (!ST.missions || typeof ST.missions.spawnFor !== 'function') return;
        const specs = ST.missions.spawnFor(world, sim);
        if (!Array.isArray(specs)) return;
        specs.forEach(function (spec) { sim.traffic.queue.push({ spec: spec, at: sim.t + (spec.delay || 0), free: true }); });
    }

    // ---- points of interest (C1): a debris field with salvage pods in belt systems, an ion storm anywhere -----------------------

    // Pure plan of a system for a 5-day window: { storm, debris, seed } (seed feeds the placement stream of placePois).
    function poiPlan(seed, g, s, day) {
        const window = Math.floor((Number(day) || 0) / 5);
        const key = 'g' + g + '-s' + s;
        const r = ST.rng.stream(seed, 'poi', key, window);
        const system = ST.galaxy && typeof ST.galaxy.system === 'function' ? ST.galaxy.system(seed, g, s) : null;
        const storm = r.chance(0.15);
        const debris = r.chance(0.35) && !!(system && system.belt);
        return { storm: storm, debris: debris, seed: ST.rng.seedOf(seed, 'poi-place', key, window) };
    }

    function placeDebris(sim, world, r) {
        const belt = sim.info.belt;
        if (!belt) return null;
        const mark = Math.floor(world.day / 5);
        if (world.flags && world.flags['salvage.' + sim.info.systemId] === mark) return null;
        const mid = (belt.r0 + belt.r1) / 2;
        const angle = r.range(0, TWO_PI);
        const legal = ST.goods.LIST.filter(function (c) { return c.legal === 'legal'; });
        const cheap = legal.filter(function (c) { return c.base <= 150; });
        const rich = legal.filter(function (c) { return c.base >= 400; });
        const n = r.irange(4, 7);
        const made = [];
        const drop = function (cid, qty) {
            const a = angle + r.range(-0.08, 0.08);
            const x = Math.cos(a) * mid;
            const y = Math.sin(a) * mid;
            const da = r.range(0, TWO_PI);
            const sp = r.range(0, 4);
            const pod = ST.simHit.addPod(sim, null, cid, qty, false, Math.cos(da) * sp, Math.sin(da) * sp, x, y);
            pod.life = 1e9;
            pod.flags.poi = true;
            made.push(pod.id);
        };
        for (let i = 0; i < n; i++) {
            const c = r.weighted(cheap, function (row) { return 1 / row.base; });
            if (c) drop(c.id, r.irange(2, 6));
        }
        if (r.chance(0.15)) {
            const c = r.pick(rich);
            if (c) drop(c.id, r.irange(1, 3));
        }
        return { angle: angle, radius: mid, pods: made.length };
    }

    function placeStorm(sim, r) {
        const docks = sim.bodies.filter(function (b) { return b.dock; });
        let orbit = 0;
        docks.forEach(function (b) { orbit = Math.max(orbit, Math.hypot(b.x, b.y)); });
        if (!(orbit > 0)) orbit = sim.info.ring;
        const star = sim.bodies[0];
        const clear = (star ? star.r : 0) + K().JUMP_CLEAR;
        for (let n = 0; n < 8; n++) {
            const rad = orbit * r.range(0.4, 0.8);
            const a = r.range(0, TWO_PI);
            const x = Math.cos(a) * rad;
            const y = Math.sin(a) * rad;
            if (Math.hypot(x, y) < clear) continue;
            if (docks.some(function (b) { return Math.hypot(b.x - x, b.y - y) < 3000; })) continue;
            return { x: x, y: y, r: 2000 };
        }
        return null;
    }

    function placePois(sim, world, plan) {
        const pl = plan || poiPlan(sim.info.seed, sim.g, sim.s, world.day);
        const r = ST.rng.fromState(ST.rng.seedOf(pl.seed, 'place'));
        const pois = { storm: null, debris: null };
        if (pl.debris) pois.debris = placeDebris(sim, world, r);
        if (pl.storm) pois.storm = placeStorm(sim, r);
        sim.pois = pois;
        const p = sim.ents[0];
        const seen = function (x, y, rad) { return p && Math.hypot(x - p.x, y - p.y) - rad <= H().scanRange(p); };
        if (pois.debris && seen(Math.cos(pois.debris.angle) * pois.debris.radius, Math.sin(pois.debris.angle) * pois.debris.radius, 0)) H().msg(sim, 'startrader.sim.poi.debris');
        if (pois.storm && seen(pois.storm.x, pois.storm.y, pois.storm.r)) H().msg(sim, 'startrader.sim.poi.storm');
        return pois;
    }

    // An ion storm strips shields and energy of every ship inside (every 6 ticks): 15 % / 30 % of the maximum per second.
    function stormTick(sim) {
        const st = sim.pois && sim.pois.storm;
        if (!st || sim.tick % 6 !== 0) return;
        const k = 6 * K().DT;
        for (let i = 0; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.hp <= 0 || Math.hypot(e.x - st.x, e.y - st.y) > st.r) continue;
            e.shield = Math.max(0, e.shield - 0.15 * e.maxShield * k);
            e.energy = Math.max(0, e.energy - 0.30 * e.maxEnergy * k);
            if (i === 0) H().msgEvery(sim, 'storm', 6, 'startrader.sim.poi.storm_in', {}, 'warn');
        }
    }

    // ---- blockade picket (A8) ----------------------------------------------------------------------------------------------------

    function placePicket(sim, world, r) {
        if (!blockaded(sim, world)) return;
        let top = null;
        let pop = -1;
        sim.bodies.forEach(function (b) {
            if (!b.dock) return;
            const d = ST.galaxy.dock(sim.info.seed, b.id);
            const p = d ? Number(d.pop) || 0 : 0;
            if (p > pop) { pop = p; top = b; }
        });
        if (!top) return;
        const pl = sim.ents[0];
        const n = sim.info.danger >= 2 ? 3 : 2;
        const group = 'bk' + sim.nextId;
        // the picket sits on the side of the dock that is farthest from the player
        let base = r.range(0, TWO_PI);
        let far = -1;
        for (let k = 0; k < 6; k++) {
            const a = base + k * TWO_PI / 6;
            const d = Math.hypot(top.x + Math.cos(a) * 2300 - pl.x, top.y + Math.sin(a) * 2300 - pl.y);
            if (d > far) { far = d; base = a; }
        }
        for (let i = 0; i < n; i++) {
            const a = base + (i - (n - 1) / 2) * 0.35;
            const rad = r.range(2000, 2600);
            const spec = pirateSpec(sim, world, r, { kind: 'point', x: top.x + Math.cos(a) * rad, y: top.y + Math.sin(a) * rad });
            spec.flags = { group: group };
            const ent = spawnSpec(sim, world, spec, r, true);
            if (ent) ent.flags.blockade = true;
        }
        const sys = ST.galaxy.system(sim.info.seed, sim.g, sim.s);
        H().msg(sim, 'startrader.sim.blockade', { system: sys ? sys.name : sim.info.systemId }, 'warn');
    }

    function init(sim, world, r) {
        const t = targets(sim, world);
        sim.traffic.targets = t;
        const pop = function (n) { return Math.round(0.6 * n); };
        placeTravellers(sim, world, r, 'trader', pop(t.trader));
        placeTravellers(sim, world, r, 'civ', pop(t.civ));
        placePolice(sim, world, r, pop(t.police));
        placePirates(sim, world, r, Math.round(0.5 * t.pirate));
        if (t.navy > 0) placeNavy(sim, world, r, t.navy);
        scheduleHunters(sim, world, r);
        scheduleCustoms(sim, world, r);
        placeDistress(sim, world, r);
        placeDerelict(sim, world, r);
        queueMissions(sim, world);
        recount(sim);
        drainQueue(sim, world, r);
        // after the queue: the initial traffic ids and rng draws stay the same as without points of interest
        placePicket(sim, world, r);
        placePois(sim, world, null);
        if (ST.simMining) ST.simMining.place(sim, world);
        recount(sim);
    }

    // ---- queue, spawning and despawning ------------------------------------------------------------------------------------------

    function resolveAt(sim, spec) {
        if (spec.at && spec.at.kind === 'ringNear') {
            const s = ringNear(sim);
            spec.at = { kind: 'point', x: s.x, y: s.y };
        }
    }

    function drainQueue(sim, world, r) {
        const q = sim.traffic.queue;
        if (!q.length) return;
        const keep = [];
        for (let i = 0; i < q.length; i++) {
            const entry = q[i];
            if (entry.at > sim.t) {
                keep.push(entry);
                continue;
            }
            resolveAt(sim, entry.spec);
            const ent = sim.ents.length >= K().MAX_SHIPS ? null : spawnSpec(sim, world, entry.spec, r, entry.free);
            if (!ent && (entry.tries || 0) < 60) {
                entry.tries = (entry.tries || 0) + 1;
                entry.at = sim.t + 1;
                // a periodic spec that cannot be placed (for example a dock next to the player) gets a new roll for its place
                if (entry.reroll && sim.ents.length < K().MAX_SHIPS) entry.spec = trafficSpec(sim, world, r, entry.reroll);
                keep.push(entry);
            }
        }
        sim.traffic.queue = keep;
    }

    function chooseRole(sim, counts, tg) {
        let best = null;
        let gap = 0;
        for (let i = 0; i < ROLE_ORDER.length; i++) {
            const role = ROLE_ORDER[i];
            const g = tg[role] - counts[role];
            if (g > gap) { gap = g; best = role; }
        }
        return best;
    }

    function hostileNow(sim, role) {
        return role === 'pirate' || role === 'hunter';
    }

    function trafficSpec(sim, world, r, role) {
        const info = sim.info;
        const tier = tierFor(sim, role);
        const grace = sim.t < K().LAUNCH_GRACE;
        const docks = info.docks;
        let spec;
        if (role === 'pirate') {
            const lurk = r.chance(0.5) ? farSpot(sim, r, 6000, function () { return laneSpot(sim, r); }) : null;
            spec = pirateSpec(sim, world, r, lurk ? { kind: 'point', x: lurk.x, y: lurk.y } : { kind: 'jump' });
        } else if (role === 'police') {
            spec = { role: role, tier: tier, at: docks.length ? { kind: 'dock', id: r.pick(docks) } : { kind: 'jump' } };
        } else if (role === 'navy') {
            spec = { role: role, tier: tier, at: { kind: 'jump' } };
        } else {
            spec = { role: role, tier: tier, at: docks.length && r.chance(0.5) ? { kind: 'dock', id: r.pick(docks) } : { kind: 'jump' } };
            if (role === 'trader' && info.security <= 2 && r.chance(0.2)) spec.flags = { smuggler: true };
        }
        if (grace && hostileNow(sim, role)) spec.minDist = 5000;
        return spec;
    }

    function spawnNavyGroup(sim, world, r) {
        const info = sim.info;
        const tier = tierFor(sim, 'navy');
        const lead = spawnSpec(sim, world, { role: 'navy', hull: tier >= 2 ? 'bastion' : 'warden', tier: tier, at: { kind: 'jump' },
            flags: { group: 'ng' + sim.nextId, leader: true }, ai: { state: 'patrol' } }, r, false);
        if (!lead) return;
        for (let k = 0; k < 2; k++) {
            spawnSpec(sim, world, { role: 'navy', hull: 'lancer', tier: tier, faction: info.owner, at: { kind: 'near', id: lead.id, dist: 200 },
                flags: { group: lead.flags.group }, ai: { state: 'escort', target: lead.id } }, r, true);
        }
    }

    function spawnPeriod(sim, world, r) {
        const counts = recount(sim);
        const tg = sim.traffic.targets;
        const role = chooseRole(sim, counts, tg);
        if (!role) return;
        if (role === 'pirate' && sim.t < sim.flags.piratePauseUntil) return;
        if (role === 'navy') {
            spawnNavyGroup(sim, world, r);
            return;
        }
        const spec = trafficSpec(sim, world, r, role);
        if (!spawnSpec(sim, world, spec, r, false) && sim.traffic.queue.length < 12) sim.traffic.queue.push({ spec: spec, at: sim.t + 1, reroll: role });
    }

    function quietEnt(sim, e) {
        const st = e.ai.state;
        return st !== 'attack' && st !== 'pursue' && st !== 'flee' && (e.flags.lastHit === undefined || sim.t - e.flags.lastHit >= 30);
    }

    function despawnPeriod(sim, world) {
        const p = sim.ents[0];
        const counts = sim.traffic.counts;
        let worst = null;
        let wd = 8000;
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.flags.remove || e.flags.mission || e.flags.distress || e.flags.derelict || e.flags.legend || e.disabled > 0 && e.disabled >= 1e8) continue;
            const d = dist(e, p);
            if (d > K().DESPAWN_FAR && sim.t - (e.flags.bornT || 0) >= 90 && quietEnt(sim, e)) {
                e.flags.remove = 'far';
                continue;
            }
            const over = counts[e.role] > sim.traffic.targets[e.role] + 1 && sim.traffic.targets[e.role] !== undefined;
            if (over && d > wd && quietEnt(sim, e)) { wd = d; worst = e; }
        }
        if (worst && !worst.flags.remove) worst.flags.remove = 'surplus';
        ST.simHit.sweepRemoved(sim, world);
    }

    function step(sim, world, r) {
        const tr = sim.traffic;
        drainQueue(sim, world, r);
        if (sim.tick % 1800 === 0) tr.targets = targets(sim, world);
        if (sim.tick % 240 === 0) spawnPeriod(sim, world, r);
        if (sim.tick % 60 === 30) despawnPeriod(sim, world);
        stormTick(sim);
    }

    // ---- backup (rule 10) -------------------------------------------------------------------------------------------------------------

    function backup(sim, world, caller, r) {
        const f = caller.faction;
        const out = [];
        if (!f || (sim.traffic.backup[f] || 0) > sim.t) return out;
        sim.traffic.backup[f] = sim.t + 60;
        const n = sim.info.security <= 2 ? 1 : 2;
        const target = caller.ai.target || 0;
        const owner = sim.bodies.filter(function (b) { return b.dock; });
        const dock = H().nearestDock(sim, caller.x, caller.y);
        for (let i = 0; i < n; i++) {
            const at = owner.length && dock ? { kind: 'dock', id: dock.id } : { kind: 'point', x: H().ringPoint(sim, Math.atan2(caller.y, caller.x)).x, y: H().ringPoint(sim, Math.atan2(caller.y, caller.x)).y };
            const ent = spawnSpec(sim, world, { role: 'police', faction: f, tier: tierFor(sim, 'police'), at: at, ai: { state: 'pursue', target: target } }, r, true);
            if (ent) {
                ent.flags.chaseUntil = sim.t + 60;
                out.push(ent);
            }
        }
        if (out.length && target === 1) H().emit(sim, { type: 'alarm', level: 'danger', reason: 'police' });
        // the call is news for the player only when it is about the player or happens within scan range
        const pl = sim.ents[0];
        const near = pl && Math.hypot(caller.x - pl.x, caller.y - pl.y) <= H().scanRange(pl);
        if (out.length && (target === 1 || near)) H().msg(sim, 'startrader.sim.backup_called', {}, 'warn');
        return out;
    }

    ST.simTraffic = {
        targets: targets,
        init: init,
        step: step,
        hullFor: hullFor,
        cargoFor: cargoFor,
        backup: backup,
        danger: danger,
        pirateSpec: pirateSpec,
        pirateRatio: pirateRatio,
        poiPlan: poiPlan,
        placePois: placePois,
        HULL_WEIGHTS: HULL_WEIGHTS
    };
})(typeof window !== 'undefined' ? window : globalThis);
