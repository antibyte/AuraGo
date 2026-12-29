/* StarTrader sim: creates and steps the flight simulation; owns bodies, contacts, targeting, stance and the ent factory. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const C = Object.freeze({
        DT: 1 / 60, AIM_ASSIST: 0.105, MASS_LOCK: 1500, CRUISE_MULT: 8, CRUISE_SPOOL: 1.0, WARP: 4, WARP_SAFE: 5000,
        JUMP_CLEAR: 2500, JUMP_CHARGE: 3, LAND_PAD: 400, DOCK_SPEED: 80, DOCK_AUTO_RANGE: 3000, DOCK_TIME: 3,
        COMM_RANGE: 5000, WITNESS_RANGE: 3000, SCAN_TRIGGER: 2000, SCAN_REACH_HOLD: 2.5, SCAN_HAIL: 600, SCAN_PERIOD: 120,
        GRIP: 3.0, DRAG: 0.35, SOFT_CAP: 4.0, REVERSE_MAX: 0.35, ION_LIMIT: 0.5, ION_DISABLE_MIN: 6, ION_DISABLE_MAX: 30,
        MAX_SHIPS: 40, MAX_SHOTS: 300, MAX_PODS: 60, MAX_EVENTS: 400, POD_LIFE: 90, POD_LIFE_MISSION: 120,
        DECIDE: 15, HAIL_COOL: 20, HAIL_INCOMING: 1.0, HAIL_CANCEL_RANGE: 6000,
        SPAWN_EVERY: 4, SPAWN_MIN: 3000, SPAWN_MIN_HOSTILE: 4000, DESPAWN_FAR: 18000, LAUNCH_GRACE: 10,
        STARTER_GRACE: 120, RESCUE_RANGE: 250, RESCUE_SPEED: 60, BOUNTY_SOFT_KILLS: 3, BOUNTY_SOFT_MUL: 0.25, PIRATE_PAUSE: 60, DAY_SECONDS: 144,
        CRUISE_CLEAR: 3000, CRUISE_HOLD: 3, HELP_DIST: 2200, HELP_COOL: 240, GATE_RANGE: 600, GATE_SPEED: 120, BOARD_GAP: 60, BOARD_SPEED: 30, CLOAK_REVEAL: 400
    });

    const ROLES = ['trader', 'police', 'pirate', 'navy', 'hunter', 'civ'];
    const PLACE_KINDS = ['body', 'belt', 'jump', 'near', 'dock', 'point'];
    const DEFAULT_STATE = { trader: 'travel', civ: 'travel', police: 'patrol', pirate: 'idle', navy: 'patrol', hunter: 'pursue' };
    const TWO_PI = Math.PI * 2;
    const nameCache = new Map();

    // The player's services (hail, call for help, board, cloak) live in sim-services.js, which loads first.
    function SV() { return ST.simServices; }

    // ---- small shared helpers (exposed as ST.sim.H for the other WP-E files) -------------------------

    function dist(a, b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }

    function flagsOf(ent) {
        const f = ent && ent.flags;
        return { mission: (f && f.mission) || null, mrole: (f && f.mrole) || null };
    }

    function emit(sim, ev) {
        const list = sim.events;
        if (list.length >= C.MAX_EVENTS) {
            if (ev.type === 'hit') return;
            let drop = -1;
            for (let i = 0; i < list.length && drop < 0; i++) if (list[i].type === 'hit') drop = i;
            for (let i = 0; i < list.length && drop < 0; i++) if (list[i].type === 'fire') drop = i;
            if (drop >= 0) list.splice(drop, 1);
            else if (ev.type === 'fire') return;
        }
        list.push(ev);
    }

    function msg(sim, key, params, level) {
        emit(sim, { type: 'msg', text: ST.util.text(key, params || {}), level: level || 'info' });
    }

    function msgEvery(sim, code, every, key, params, level) {
        const last = sim.flags.warnT[code];
        if (last !== undefined && sim.t - last < every) return;
        sim.flags.warnT[code] = sim.t;
        msg(sim, key, params, level);
    }

    function entOf(sim, id) {
        const list = sim && sim.ents;
        if (!list) return null;
        for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
        return null;
    }

    function bodyOf(sim, id) {
        const list = sim.bodies;
        for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
        return null;
    }

    function withRng(sim, fn) {
        const r = ST.rng.fromState(sim.rng);
        const out = fn(r);
        sim.rng = r.state();
        return out;
    }

    function lawState(world, fk) {
        if (!fk || !ST.law || typeof ST.law.status !== 'function') return 'clean';
        const st = ST.law.status(world, fk);
        return (st && st.state) || 'clean';
    }

    function repOf(world, fk) {
        if (!fk) return 0;
        if (ST.player && typeof ST.player.rep === 'function') return ST.player.rep(world, fk) || 0;
        return (world.player.rep && world.player.rep[fk]) || 0;
    }

    function isClan(fk) {
        return typeof fk === 'string' && /-c\d+$/.test(fk);
    }

    function ringPoint(sim, angle) {
        return { x: Math.cos(angle) * sim.info.ring, y: Math.sin(angle) * sim.info.ring };
    }

    function nearestDock(sim, x, y) {
        let best = null;
        let bd = Infinity;
        for (let i = 0; i < sim.bodies.length; i++) {
            const b = sim.bodies[i];
            if (!b.dock) continue;
            const d = Math.hypot(b.x - x, b.y - y);
            if (d < bd) { bd = d; best = b; }
        }
        return best;
    }

    // ---- bodies, ring, jump points ---------------------------------------------------------------------

    function buildBodies(sim, system, gate) {
        const list = [{ id: system.id + '-star', kind: 'star', x: 0, y: 0, r: system.star.radius, land: 0, dock: false }];
        let reach = 0;
        for (let i = 0; i < system.bodies.length; i++) {
            const b = system.bodies[i];
            const x = b.orbit * Math.cos(b.angle);
            const y = b.orbit * Math.sin(b.angle);
            const mag = Math.hypot(x, y);
            reach = Math.max(reach, mag + b.radius);
            list.push({ id: b.id, kind: b.kind, x: x, y: y, r: b.radius, land: b.radius + C.LAND_PAD, dock: b.dock !== null && b.dock !== undefined });
        }
        sim.info.ring = ST.util.clamp(reach + 2600, 4000, 19800);
        if (system.gate) {
            const angle = gate && typeof gate.angle === 'number' ? gate.angle : (ST.rng.hash32(system.id + ':gate') / 4294967296) * TWO_PI;
            const rad = ST.routes.gateRadius(system);
            list.push({ id: system.id + '-gate', kind: 'gate', x: Math.cos(angle) * rad, y: Math.sin(angle) * rad, r: 120, land: 600, dock: false });
        }
        sim.bodies = list;
    }

    function gateBody(sim) {
        for (let i = 0; i < sim.bodies.length; i++) if (sim.bodies[i].kind === 'gate') return sim.bodies[i];
        return null;
    }

    function jumpPoint(sim, toS) {
        let angle = 0;
        const target = typeof toS === 'number' ? ST.galaxy.system(sim.info.seed, sim.g, toS) : null;
        if (target) angle = Math.atan2(target.y - sim.info.sy, target.x - sim.info.sx);
        const gate = gateBody(sim);
        if (gate) {
            for (let n = 0; n < 60; n++) {
                const p = ringPoint(sim, angle);
                if (Math.hypot(p.x - gate.x, p.y - gate.y) >= C.JUMP_CLEAR) break;
                angle = ST.util.wrapAngle(angle + 0.15);
            }
        }
        return ringPoint(sim, angle);
    }

    // ---- sim info ----------------------------------------------------------------------------------------

    function buildInfo(world, galaxy, system, difficulty) {
        const seed = world.seed;
        const g = world.loc.g;
        const s = world.loc.s;
        const diplo = ST.world.diplo(world, g);
        const stub = ST.galaxy.stub(seed, g);
        const ownerIdx = ST.diplomacy.ownerOf(diplo, s);
        let top = null;
        const docks = [];
        let haven = false;
        for (let i = 0; i < system.bodies.length; i++) {
            const d = system.bodies[i].dock;
            if (!d) continue;
            docks.push(system.bodies[i].id);
            if (d.services && d.services.blackMarket && d.clan) haven = true;
            if (!top || d.pop > top.pop) top = d;
        }
        const security = ST.diplomacy.security(seed, diplo, s);
        const wars = [];
        (diplo.wars || []).forEach(function (w) {
            const a = galaxy.factions[w.a];
            const b = galaxy.factions[w.b];
            if (a && b) wars.push([a.key, b.key]);
        });
        return {
            seed: seed, systemId: system.id, sx: system.x, sy: system.y,
            owner: ST.diplomacy.ownerKey(seed, diplo, s), government: top ? top.government : 'anarchy',
            security: security, traffic: ST.diplomacy.traffic(seed, diplo, s),
            war: ownerIdx >= 0 && ST.diplomacy.enemiesOf(diplo, ownerIdx).length > 0,
            frontline: !!ST.diplomacy.frontline(seed, diplo, s),
            danger: ST.simTraffic.danger(security, stub ? stub.dangerBias : 0.5, difficulty),
            difficulty: difficulty, ring: 4000, belt: system.belt ? { r0: system.belt.r0, r1: system.belt.r1 } : null,
            wars: wars, clans: galaxy.clans.map(function (f) { return f.key; }),
            majors: galaxy.factions.map(function (f) { return f.key; }), docks: docks, haven: haven
        };
    }

    // ---- stance toward the player (rule 6) ---------------------------------------------------------------

    function ultimatumHostile(sim, ent) {
        const list = sim.flags.ultimatums;
        const p = sim.ents[0];
        for (let i = 0; i < list.length; i++) {
            const u = list[i];
            if (sim.t < u.at || u.group.indexOf(ent.id) < 0) continue;
            const from = entOf(sim, u.from) || entOf(sim, u.group.find(function (id) { return entOf(sim, id); }));
            if (from && dist(from, p) <= u.radius) return true;
        }
        return false;
    }

    function stanceOf(sim, world, ent) {
        const f = ent.flags;
        const set = f.stanceSet;
        if (set && set.until > sim.t) return set.stance;
        if (f.provoked) return 'hostile';
        const role = ent.role;
        if (role === 'hunter') return 'hostile';
        if (role === 'pirate') {
            const rep = repOf(world, ent.faction);
            if (rep >= 60) return 'friendly';
            if (rep >= 20 || f.calm) return 'neutral';
            return f.hailed && f.hailed.pirate && !(sim.hail && sim.hail.from === ent.id) ? 'hostile' : 'neutral';
        }
        if (role === 'police' || role === 'navy') {
            const st = lawState(world, ent.faction);
            const rep = repOf(world, ent.faction);
            if (st === 'fugitive') return 'hostile';
            if (st === 'wanted') {
                if (f.sightedT !== undefined && sim.t - f.sightedT >= 120) return 'hostile';
            } else if (rep >= 40) {
                return 'friendly';
            }
            if (role === 'navy' && (rep <= -20 || ultimatumHostile(sim, ent))) return 'hostile';
            return 'neutral';
        }
        return repOf(world, ent.faction) >= 40 ? 'friendly' : 'neutral';
    }

    function recompute(sim, world, ent) {
        const list = ent ? [ent] : sim.ents;
        for (let i = 0; i < list.length; i++) {
            if (list[i].role !== 'player') list[i].stance = stanceOf(sim, world, list[i]);
        }
    }

    // ---- NPC against NPC (rule 16) -------------------------------------------------------------------------

    function atWar(sim, fa, fb) {
        if (!fa || !fb) return false;
        const w = sim.info.wars;
        for (let i = 0; i < w.length; i++) {
            if ((w[i][0] === fa && w[i][1] === fb) || (w[i][0] === fb && w[i][1] === fa)) return true;
        }
        return false;
    }

    function hostileOneWay(sim, a, b) {
        if (a.role === 'pirate') return b.role !== 'pirate' && b.role !== 'player';
        const law = a.role === 'police' || a.role === 'navy';
        if (law && b.flags.wanted) return true;
        if (law && b.faction && a.faction !== b.faction && atWar(sim, a.faction, b.faction)) return true;
        return false;
    }

    function hostile(sim, a, b) {
        if (!a || !b || a === b) return false;
        if (a.id === 1 || b.id === 1) return (a.id === 1 ? b : a).stance === 'hostile';
        if (a.faction && a.faction === b.faction && !a.flags.wanted && !b.flags.wanted) return false;
        if (hostileOneWay(sim, a, b) || hostileOneWay(sim, b, a)) return true;
        return (a.ai.state === 'attack' && a.ai.target === b.id) || (b.ai.state === 'attack' && b.ai.target === a.id);
    }

    // ---- ent factory (rule 7) ------------------------------------------------------------------------------

    function starterProtected(sim) {
        return sim.info.difficulty === 'easy' || (sim.flags.starter && sim.t < C.STARTER_GRACE);
    }

    function unit(a) {
        return { x: Math.cos(a), y: Math.sin(a) };
    }

    function placeAt(sim, at, spec, speed, r) {
        const toStar = function (x, y) { return Math.atan2(-y, -x); };
        const out = function (x, y, h, k, how) {
            return { x: x, y: y, heading: h, vx: Math.cos(h) * speed * k, vy: Math.sin(h) * speed * k, how: how };
        };
        switch (at.kind) {
            case 'jump': {
                const p = typeof at.id === 'number' ? jumpPoint(sim, at.id) : ringPoint(sim, r.range(0, TWO_PI));
                return out(p.x, p.y, toStar(p.x, p.y), 0.5, 'jump');
            }
            case 'dock': {
                const b = (at.id && bodyOf(sim, at.id)) || bodyOf(sim, (r ? r.pick(sim.info.docks) : sim.info.docks[0]) || '');
                if (!b) return null;
                const m = Math.hypot(b.x, b.y);
                const base = m > 1 ? Math.atan2(b.y, b.x) : 0;
                const a = base + (spec.role === 'player' ? 0 : r.range(-0.5, 0.5));
                const d = unit(a);
                return out(b.x + d.x * (b.land + 60), b.y + d.y * (b.land + 60), a, 0.4, 'dock');
            }
            case 'body': {
                const b = bodyOf(sim, at.id);
                if (!b) return null;
                const a = r.range(0, TWO_PI);
                const d = unit(a);
                const rad = b.r + (at.dist !== undefined ? at.dist : 800);
                return out(b.x + d.x * rad, b.y + d.y * rad, a + Math.PI / 2, 0, 'appear');
            }
            case 'belt': {
                const belt = sim.info.belt;
                const rad = belt ? (belt.r0 + belt.r1) / 2 : sim.info.ring - 3000;
                const a = r.range(0, TWO_PI);
                return out(Math.cos(a) * rad, Math.sin(a) * rad, a + Math.PI / 2, 0, 'appear');
            }
            case 'near': {
                const e = entOf(sim, at.id === undefined || at.id === null ? 1 : at.id);
                if (!e) return null;
                const a = r.range(0, TWO_PI);
                const d = unit(a);
                const rad = at.dist !== undefined ? at.dist : 2500;
                const x = e.x + d.x * rad;
                const y = e.y + d.y * rad;
                return out(x, y, Math.atan2(e.y - y, e.x - x), 0, 'appear');
            }
            case 'point': {
                if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) return null;
                const h = Number.isFinite(spec.heading) ? spec.heading : toStar(at.x, at.y);
                return out(at.x, at.y, h, 0, 'appear');
            }
            default:
                return null;
        }
    }

    function defaultFaction(sim, role, r) {
        const info = sim.info;
        if (role === 'police' || role === 'navy') return info.owner;
        if (role === 'trader' || role === 'civ') {
            const others = info.majors.filter(function (k) { return k !== info.owner; });
            if (info.owner && (others.length === 0 || r.chance(0.7))) return info.owner;
            return r.pick(info.majors) || null;
        }
        if (role === 'pirate') return r.pick(info.clans) || null;
        return null;
    }

    function defaultLivery(sim, ent, hullId, r) {
        const factionLivery = function () {
            const f = ent.faction ? ST.factions.get(sim.info.seed, ent.faction) : null;
            return f ? ST.factions.livery(f) : null;
        };
        if (ent.role === 'police' || ent.role === 'navy' || ent.role === 'pirate') return factionLivery() || ST.ships.defaultLivery(hullId);
        if (ent.role === 'trader' && r.chance(0.5)) return factionLivery();
        return ST.ships.defaultLivery(hullId);
    }

    function creditsFor(role, hull, r) {
        if (role === 'trader') return r.irange(200, 2000) * hull.size;
        if (role === 'pirate') return r.irange(100, 1500);
        return 0;
    }

    function newEnt(sim, id, role, hullId, shipState, stats) {
        return {
            id: id, role: role, hull: hullId, faction: null, name: '', npc: null, livery: null,
            x: 0, y: 0, vx: 0, vy: 0, heading: 0,
            hp: stats.hp, maxHp: stats.hp, shield: stats.shield, maxShield: stats.shield,
            energy: stats.energy, maxEnergy: stats.energy, stats: stats, mounts: [],
            cargo: null, credits: 0,
            ai: { state: 'idle', target: 0, timer: 0, home: null, dest: null, data: {} },
            stance: 'neutral', disabled: 0, cloaked: false, bounty: 0, bountyFaction: null,
            ctl: { thrust: 0, turn: 0, face: null, fire: false, fire2: false, boost: false, cruise: false },
            flags: { hailed: {}, attackedBy: {}, firstHitBy: {} }
        };
    }

    function copySpecFlags(ent, spec) {
        const sf = spec.flags;
        if (!sf) return;
        ['mission', 'mrole', 'group', 'leader', 'distress', 'derelict', 'smuggler', 'customs', 'legend'].forEach(function (k) {
            if (sf[k] !== undefined && sf[k] !== null) ent.flags[k] = sf[k];
        });
    }

    function fillDest(sim, ent, dest) {
        const d = Object.assign({ id: null }, dest);
        if (Number.isFinite(d.x) && Number.isFinite(d.y)) return d;
        if (d.kind === 'body') {
            const b = bodyOf(sim, d.id);
            if (b) { d.x = b.x; d.y = b.y; }
        } else if (d.kind === 'jump') {
            const p = typeof d.id === 'number' ? jumpPoint(sim, d.id) : ringPoint(sim, Math.atan2(ent.y, ent.x));
            d.x = p.x;
            d.y = p.y;
        }
        if (!Number.isFinite(d.x)) { d.x = ent.x; d.y = ent.y; d.kind = 'point'; }
        return d;
    }

    function spawnWith(sim, world, spec, r, exempt) {
        if (!spec || typeof spec !== 'object' || ROLES.indexOf(spec.role) < 0) return null;
        const at = spec.at;
        if (!at || PLACE_KINDS.indexOf(at.kind) < 0 || sim.ents.length >= C.MAX_SHIPS) {
            return null;
        }
        const role = spec.role;
        const free = !!exempt || !!(spec.flags && spec.flags.mission);
        const protect = starterProtected(sim);
        let tier = spec.tier !== undefined ? spec.tier : sim.info.danger;
        if (protect && (role === 'pirate' || role === 'hunter')) tier = Math.min(tier, 1);
        tier = ST.util.clamp(Math.floor(tier), 0, 3);
        const hullId = spec.hull || ST.simTraffic.hullFor(sim, role, tier, r);
        const hull = ST.hulls.get(hullId);
        if (!hull) {
            return null;
        }
        const fit = spec.fit || ST.ships.loadout(hullId, role, tier, r);
        const shipState = ST.ships.create(hullId, { fit: fit, mods: spec.mods });
        const stats = ST.ships.stats(shipState);
        const ent = newEnt(sim, sim.nextId, role, hullId, shipState, stats);
        const minD = free ? 0 : (spec.minDist !== undefined ? spec.minDist : ((role === 'pirate' || role === 'hunter' || spec.stance === 'hostile') ? C.SPAWN_MIN_HOSTILE : C.SPAWN_MIN));
        let place = null;
        const player = sim.ents[0];
        for (let n = 0; n < 6 && !place; n++) {
            const p = placeAt(sim, at, spec, stats.speed, r);
            if (!p) break;
            if (minD > 0 && player && Math.hypot(p.x - player.x, p.y - player.y) < minD) continue;
            place = p;
        }
        if (!place) {
            return null;
        }
        sim.nextId += 1;
        ent.x = place.x; ent.y = place.y; ent.vx = place.vx; ent.vy = place.vy; ent.heading = place.heading;
        ent.faction = spec.faction !== undefined ? spec.faction : defaultFaction(sim, role, r);
        ent.livery = spec.livery !== undefined ? spec.livery : defaultLivery(sim, ent, hullId, r);
        ent.name = spec.name || ST.names.ship(r, role);
        ent.npc = spec.npc || ST.npc.forEnt(sim.info.seed, sim.g, sim.s, ent);
        ent.cargo = spec.cargo ? Object.assign({}, spec.cargo) : ST.simTraffic.cargoFor(sim, role, hullId, r);
        ent.credits = spec.credits !== undefined ? spec.credits : creditsFor(role, hull, r);
        ent.bounty = spec.bounty || 0;
        ent.bountyFaction = spec.bountyFaction || null;
        ent.flags.hot = spec.hot !== undefined ? !!spec.hot : role === 'pirate';
        ent.flags.wanted = !!spec.wanted;
        ent.flags.tier = tier;
        copySpecFlags(ent, spec);
        ent.flags.bornT = sim.t;
        ent.disabled = spec.disabled || 0;
        ent.mounts = ST.simWeapons.mounts(hullId, fit, shipState, sim.hardpoints ? sim.hardpoints[hullId] : null, { role: role, tier: tier, protect: protect });
        const ai = spec.ai || {};
        ent.ai.state = ai.state || DEFAULT_STATE[role];
        ent.ai.target = ai.target || 0;
        ent.ai.dest = ai.dest ? fillDest(sim, ent, ai.dest) : null;
        ent.ai.data.from = place.how;
        if (spec.stance) ent.flags.stanceSet = { stance: spec.stance, until: 1e9, spec: true };
        sim.ents.push(ent);
        ent.stance = stanceOf(sim, world, ent);
        const fl = flagsOf(ent);
        emit(sim, { type: 'spawn', id: ent.id, role: role, hull: hullId, how: place.how, x: ent.x, y: ent.y, flags: fl });
        if (place.how === 'jump') emit(sim, { type: 'jumpin', id: ent.id, x: ent.x, y: ent.y, heading: ent.heading, gate: false });
        if (place.how === 'dock') {
            const dockBody = at.id ? bodyOf(sim, at.id) : nearestDock(sim, ent.x, ent.y);
            emit(sim, { type: 'launch', id: ent.id, dockId: dockBody ? dockBody.id : null, x: ent.x, y: ent.y, flags: fl });
        }
        return ent;
    }

    function spawn(sim, world, spec) {
        return withRng(sim, function (r) { return spawnWith(sim, world, spec, r, false); });
    }

    // ---- player ent ---------------------------------------------------------------------------------------

    function makePlayer(sim, world, opts) {
        const ship = world.player.ship;
        const stats = ST.ships.stats(ship);
        const ent = newEnt(sim, 1, 'player', ship.hull, ship, stats);
        ent.hp = Math.min(ship.hp, stats.hp);
        ent.faction = null;
        ent.name = ship.name || '';
        ent.livery = ship.livery || ST.ships.defaultLivery(ship.hull);
        ent.stance = 'friendly';
        ent.mounts = ST.simWeapons.mounts(ship.hull, ship.fit, ship, sim.hardpoints ? sim.hardpoints[ship.hull] : null, null);
        const spec = { role: 'player' };
        let place;
        const from = (opts && opts.from) || 'dock';
        if (from === 'dock') {
            const dockId = (opts && opts.dockId) || world.loc.dock || sim.info.docks[0];
            const b = bodyOf(sim, dockId) || nearestDock(sim, 0, 0);
            place = placeAt(sim, { kind: 'dock', id: b ? b.id : null }, spec, stats.speed, null) || { x: 0, y: 0, heading: 0, vx: 0, vy: 0 };
        } else if (from === 'gate') {
            const gate = gateBody(sim);
            const gx = gate ? gate.x : 0;
            const gy = gate ? gate.y : 0;
            const m = Math.hypot(gx, gy) || 1;
            const h = Math.atan2(-gy, -gx);
            place = { x: gx - (gx / m) * 700, y: gy - (gy / m) * 700, heading: h, vx: Math.cos(h) * stats.speed * 0.3, vy: Math.sin(h) * stats.speed * 0.3 };
        } else {
            const p = jumpPoint(sim, opts && typeof opts.fromS === 'number' ? opts.fromS : null);
            const h = Math.atan2(-p.y, -p.x);
            place = { x: p.x, y: p.y, heading: h, vx: Math.cos(h) * stats.speed * 0.5, vy: Math.sin(h) * stats.speed * 0.5 };
        }
        ent.x = place.x; ent.y = place.y; ent.vx = place.vx; ent.vy = place.vy; ent.heading = place.heading;
        sim.ents.push(ent);
        if (from === 'dock') {
            const b = bodyOf(sim, (opts && opts.dockId) || world.loc.dock) || nearestDock(sim, 0, 0);
            emit(sim, { type: 'launch', id: 1, dockId: b ? b.id : null, x: ent.x, y: ent.y, flags: flagsOf(ent) });
        } else {
            emit(sim, { type: 'jumpin', id: 1, x: ent.x, y: ent.y, heading: ent.heading, gate: from === 'gate' });
        }
        return ent;
    }

    // ---- create ---------------------------------------------------------------------------------------------

    function create(world, opts) {
        const o = opts || {};
        const galaxy = ST.world.galaxy(world);
        const system = ST.world.system(world);
        const seed = world.seed;
        const difficulty = (world.settings && world.settings.difficulty) || 'normal';
        const sim = {
            g: world.loc.g, s: world.loc.s, t: 0, tick: 0,
            rng: ST.rng.seedOf(seed, 'sim', system.id, Math.floor(world.day * 1440)),
            speed: 1, bodies: [], ents: [], shots: [], pods: [], playerId: 1, nextId: 2, target: 0,
            nav: { kind: null, id: null, x: 0, y: 0 }, cruise: false, autopilot: false, jump: null, travel: null, hail: null, events: [],
            traffic: { timer: 0, counts: { trader: 0, police: 0, pirate: 0, navy: 0, hunter: 0, civ: 0 },
                targets: { trader: 0, police: 0, pirate: 0, navy: 0, hunter: 0, civ: 0 }, queue: [], backup: {} },
            alert: 0, info: null, end: null, signal: null, field: null, lair: null, rockTarget: null, sweep: false,
            flags: { hailCool: 0, lastGreet: -1e9, scanned: {}, scanRoll: {}, distressDone: false, derelictDone: false,
                pending: [], fire2Prev: false, warnT: {}, pirateKills: 0, piratePauseUntil: 0, starter: false,
                ultimatums: [], mass: false, targetOut: 0, hullAlarmT: -1e9, navyWarned: false }
        };
        if (o.hardpoints) sim.hardpoints = ST.util.deepCopy(o.hardpoints);
        sim.info = buildInfo(world, galaxy, system, difficulty);
        buildBodies(sim, system, ST.routes.gateOf(galaxy, world.loc.s));
        const hull = ST.hulls.get(world.player.ship.hull);
        sim.flags.starter = hull.size === 1 && world.player.stats.jumps < 10;
        makePlayer(sim, world, o);
        if ((!o.from || o.from === 'dock') && ST.janus) ST.janus.depart(sim, world);
        recompute(sim, world, null);
        withRng(sim, function (r) { ST.simTraffic.init(sim, world, r); });
        if (ST.legends) ST.legends.onCreate(sim, world);
        if (ST.signals && (o.from === 'jump' || o.from === 'gate')) ST.signals.afterJump(sim, world);
        return sim;
    }

    // ---- contacts and targeting -----------------------------------------------------------------------------

    function bodyNames(sim) {
        const key = sim.info.seed + '|' + sim.info.systemId;
        let map = nameCache.get(key);
        if (!map) {
            map = {};
            const sys = ST.galaxy.system(sim.info.seed, sim.g, sim.s);
            if (sys) {
                map[sys.id + '-star'] = sys.name;
                sys.bodies.forEach(function (b) { map[b.id] = b.name; });
            }
            if (nameCache.size > 8) nameCache.clear();
            nameCache.set(key, map);
        }
        return map;
    }

    function scanRange(ent) {
        return ent.stats.scan || ST.hulls.RULES.sensor;
    }

    function contact(p, o) {
        const dx = o.x - p.x;
        const dy = o.y - p.y;
        return Object.assign({ x: o.x, y: o.y, dx: dx, dy: dy, dist: Math.hypot(dx, dy), bearing: Math.atan2(dy, dx) }, o.extra);
    }

    function contacts(sim) {
        const p = sim && sim.ents && sim.ents[0];
        if (!p || !sim.bodies) return [];
        const R = scanRange(p);
        const near = Math.min(R, 3000);
        const out = [];
        const names = bodyNames(sim);
        sim.bodies.forEach(function (b) {
            out.push(contact(p, { x: b.x, y: b.y, extra: { id: b.id, kind: 'body', role: null, hull: null, faction: null,
                name: names[b.id] || null, r: b.r, stance: null, hostile: false, target: 0, disabled: false, mission: false } }));
        });
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d > R || (e.cloaked && d > C.CLOAK_REVEAL)) continue;
            out.push(contact(p, { x: e.x, y: e.y, extra: { id: e.id, kind: 'ship', role: e.role, hull: e.hull, faction: e.faction,
                name: e.name, r: e.stats.radius, stance: e.stance,
                hostile: e.stance === 'hostile' || (e.ai.state === 'attack' && e.ai.target === 1),
                target: e.ai.target, disabled: e.disabled > 0, mission: !!e.flags.mission } }));
        }
        sim.pods.forEach(function (pod) {
            if (Math.hypot(pod.x - p.x, pod.y - p.y) > near) return;
            out.push(contact(p, { x: pod.x, y: pod.y, extra: { id: pod.id, kind: 'pod', role: null, hull: null, faction: null,
                name: null, r: 8, stance: null, hostile: false, target: 0, disabled: false, mission: !!pod.flags.mission } }));
        });
        sim.shots.forEach(function (sh) {
            if (sh.kind === 'bolt' || Math.hypot(sh.x - p.x, sh.y - p.y) > near) return;
            out.push(contact(p, { x: sh.x, y: sh.y, extra: { id: sh.id, kind: sh.kind, role: null, hull: null, faction: sh.faction,
                name: null, r: sh.r, stance: null, hostile: sh.owner !== 1, target: sh.target, disabled: false, mission: false } }));
        });
        if (sim.nav.kind) {
            out.push(contact(p, { x: sim.nav.x, y: sim.nav.y, extra: { id: 'nav', kind: 'nav', role: null, hull: null, faction: null,
                name: null, r: 0, stance: null, hostile: false, target: 0, disabled: false, mission: false } }));
        }
        out.sort(function (a, b) {
            if (a.dist !== b.dist) return a.dist - b.dist;
            return String(a.id) < String(b.id) ? -1 : (String(a.id) > String(b.id) ? 1 : 0);
        });
        return out;
    }

    function shipContacts(sim, hostileOnly) {
        return contacts(sim).filter(function (c) { return c.kind === 'ship' && (!hostileOnly || c.hostile); });
    }

    function liveShip(sim, id) {
        const e = entOf(sim, id);
        if (!e || e.id === 1 || e.hp <= 0 || e.flags.remove || (e.cloaked && dist(e, sim.ents[0]) > C.CLOAK_REVEAL)) return null;
        return e;
    }

    // A string id is a rock of the mining field. A lock on a ship and a lock on a rock exclude each other.
    function setTarget(sim, id) {
        if (typeof id === 'string') return ST.simMining ? ST.simMining.target(sim, id) : false;
        sim.rockTarget = null;
        if (id === 0 || id === null || id === undefined) {
            sim.target = 0;
            return true;
        }
        if (!liveShip(sim, id)) return false;
        sim.target = id;
        sim.flags.targetOut = 0;
        return true;
    }

    function cycleTarget(sim, mode) {
        if (mode === 'clear') {
            setTarget(sim, 0);
            return 0;
        }
        const list = shipContacts(sim, mode === 'hostile');
        if (mode === 'nearest' && sim.field && ST.simMining) {
            const rock = ST.simMining.nearest(sim);
            if (rock && (!list.length || rock.dist < list[0].dist)) {
                // a rock is the nearest thing to aim at, unless somebody out there means harm
                const foe = list.find(function (c) { return c.hostile; });
                if (setTarget(sim, foe ? foe.id : rock.id)) return foe ? foe.id : rock.id;
            }
        }
        if (!list.length) {
            if (mode === 'nearest') setTarget(sim, 0);
            return sim.target;
        }
        if (mode === 'nearest') {
            setTarget(sim, list[0].id);
            return sim.target;
        }
        let at = -1;
        for (let i = 0; i < list.length; i++) if (list[i].id === sim.target) at = i;
        let next;
        if (mode === 'prev') next = at < 0 ? list.length - 1 : (at - 1 + list.length) % list.length;
        else next = (at + 1) % list.length;
        setTarget(sim, list[next].id);
        return sim.target;
    }

    function trackShip(sim) {
        const e = liveShip(sim, sim.nav.id);
        if (!e) {
            if (sim.autopilot) ST.simFlight.dropCruise(sim, 'auto');
            setNav(sim, null);
            msg(sim, 'startrader.sim.reason.no_target', {}, 'warn');
            return null;
        }
        sim.nav.x = e.x;
        sim.nav.y = e.y;
        return e;
    }

    function setNav(sim, nav) {
        const previous = sim.nav;
        if (!nav || !nav.kind) {
            sim.nav = { kind: null, id: null, x: 0, y: 0 };
        } else if (nav.kind === 'body') {
            const b = bodyOf(sim, nav.id);
            if (!b || b.kind === 'star' || b.kind === 'gate') return null;
            sim.nav = { kind: 'body', id: b.id, x: b.x, y: b.y };
        } else if (nav.kind === 'gate') {
            const gate = gateBody(sim);
            if (!gate) return null;
            sim.nav = { kind: 'gate', id: gate.id, x: gate.x, y: gate.y };
        } else if (nav.kind === 'ship') {
            const e = liveShip(sim, nav.id);
            if (!e) return null;
            sim.nav = { kind: 'ship', id: e.id, x: e.x, y: e.y };
        } else if (nav.kind === 'jump') {
            if (!Number.isInteger(nav.id) || nav.id === sim.s || !ST.galaxy.system(sim.info.seed, sim.g, nav.id)) return null;
            const p = jumpPoint(sim, nav.id);
            sim.nav = { kind: 'jump', id: nav.id, x: p.x, y: p.y };
        } else if (nav.kind === 'field') {
            const at = ST.simMining ? ST.simMining.navPoint(sim, nav.id) : null;
            if (!at) return null;
            sim.nav = { kind: 'field', id: at.id, x: at.x, y: at.y };
        } else {
            return null;
        }
        // A failed selection must leave the current leg intact. Marking a gate never authorizes a crossing.
        if (!sim.nav.kind || previous.kind !== sim.nav.kind || previous.id !== sim.nav.id) {
            if (sim.flags.routeFlight) ST.simTravel.stopRoute(sim);
            delete sim.flags.routePaused;
            if (!sim.nav.kind || sim.nav.kind === 'gate') setAutopilot(sim, false);
        }
        return sim.nav.kind ? sim.nav : null;
    }

    // ---- mass lock, warp, cloak, toggles ----------------------------------------------------------------------

    function massLocked(sim) {
        const p = sim.ents[0];
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.disabled > 0 || e.cloaked) continue;
            if (Math.hypot(e.x - p.x, e.y - p.y) > C.MASS_LOCK) continue;
            if (e.stance === 'hostile' || (e.ai.target === 1 && (e.ai.state === 'attack' || e.ai.state === 'pursue'))) return true;
        }
        return false;
    }

    function warpBlock(sim) {
        const p = sim.ents[0];
        if (massLocked(sim)) return 'unsafe';
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.stance === 'hostile' && e.disabled <= 0 && Math.hypot(e.x - p.x, e.y - p.y) <= C.WARP_SAFE) return 'unsafe';
        }
        for (let i = 0; i < sim.shots.length; i++) {
            if (sim.shots[i].target === 1 && sim.shots[i].kind !== 'bolt') return 'unsafe';
        }
        if (sim.hail || sim.jump || p.flags.docking || p.disabled > 0 || sim.alert >= 0.2) return 'unsafe';
        return null;
    }

    function setSpeed(sim, speed) {
        if (speed !== 4) {
            const was = sim.speed;
            sim.speed = 1;
            if (was !== 1) emit(sim, { type: 'warp', speed: 1, reason: 'manual' });
            return { ok: true, speed: 1, reason: null };
        }
        if (warpBlock(sim)) return { ok: false, speed: sim.speed, reason: 'unsafe' };
        if (sim.speed !== 4) {
            sim.speed = 4;
            emit(sim, { type: 'warp', speed: 4, reason: 'manual' });
        }
        return { ok: true, speed: 4, reason: null };
    }

    function toggleCruise(sim) {
        if (sim.cruise) {
            ST.simFlight.dropCruise(sim, 'manual');
            return { ok: true, on: false, reason: null };
        }
        const c = ST.simFlight.cruiseAllowed(sim, sim.ents[0]);
        if (!c.ok) return { ok: false, on: false, reason: c.reason };
        sim.cruise = true;
        emit(sim, { type: 'cruise', id: 1, on: true, reason: 'manual' });
        msg(sim, 'startrader.sim.cruise.on');
        return { ok: true, on: true, reason: null };
    }

    function setAutopilot(sim, on) {
        const p = sim.ents[0];
        if (!on) {
            if (sim.autopilot) msg(sim, 'startrader.sim.ap.off');
            sim.autopilot = false;
            sim.flags.dockOnArrive = null;
            return { ok: true, reason: null };
        }
        if (!sim.nav.kind) return { ok: false, reason: 'no_nav' };
        if (p.flags.docking) return { ok: false, reason: 'docking' };
        if (p.disabled > 0) return { ok: false, reason: 'disabled' };
        if (sim.sweep) ST.simMining.setSweep(sim, false);
        if (!sim.autopilot) msg(sim, 'startrader.sim.ap.engaged');
        sim.autopilot = true;
        return { ok: true, reason: null };
    }

    function resume(sim) {
        const end = sim.end;
        if (!end || end.kind === 'death') return;
        const p = sim.ents[0];
        if (end.kind === 'dock') {
            delete p.flags.docking;
            const b = bodyOf(sim, end.dockId);
            if (b) {
                const m = Math.hypot(b.x, b.y);
                const d = m > 1 ? { x: b.x / m, y: b.y / m } : { x: 1, y: 0 };
                p.x = b.x + d.x * (b.land + 60);
                p.y = b.y + d.y * (b.land + 60);
            }
            p.vx = 0;
            p.vy = 0;
        } else {
            sim.jump = null;
        }
        sim.end = null;
    }

    // ---- step -----------------------------------------------------------------------------------------------------

    function alertTarget(sim, world) {
        const p = sim.ents[0];
        const R = scanRange(p);
        let a = 0;
        for (let i = 0; i < sim.shots.length; i++) {
            if (sim.shots[i].kind === 'missile' && sim.shots[i].target === 1) return 1;
        }
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.disabled > 0) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            const hostileNow = e.stance === 'hostile' || (e.ai.state === 'attack' && e.ai.target === 1);
            if (hostileNow && d <= 3000 && e.ai.state === 'attack' && e.ai.target === 1) return 1;
            if (hostileNow && d <= 5000) a = Math.max(a, 0.6);
            if (e.role === 'pirate' && d <= R && (hostileNow || e.ai.target === 1 || (d <= 3000 && ST.simAiRoles.engagesPlayer(sim, world, e, ST.simAi.params(sim.info.difficulty))))) a = Math.max(a, 0.3);
        }
        return a;
    }

    function bookkeeping(sim, world) {
        const p = sim.ents[0];
        if (sim.nav.kind === 'ship') trackShip(sim);
        ST.simHit.flushPending(sim, world);
        if (sim.tick % 60 === 0) recompute(sim, world, null);
        const target = alertTarget(sim, world);
        const prev = sim.alert;
        sim.alert = ST.util.clamp(prev + ST.util.clamp(target - prev, -0.25 * C.DT, C.DT), 0, 1);
        if (prev < 0.6 && sim.alert >= 0.6) emit(sim, { type: 'alarm', level: 'warn', reason: 'hostile' });
        const mass = massLocked(sim);
        if (mass && !sim.flags.mass) emit(sim, { type: 'alarm', level: 'warn', reason: 'mass_lock' });
        sim.flags.mass = mass;
        if (p.hp > 0 && p.hp / p.maxHp < 0.25 && sim.t - sim.flags.hullAlarmT >= 10) {
            sim.flags.hullAlarmT = sim.t;
            emit(sim, { type: 'alarm', level: 'danger', reason: 'hull' });
            msg(sim, 'startrader.sim.hull_critical', {}, 'alert');
        }
        if (sim.target) {
            const t = liveShip(sim, sim.target);
            if (!t) {
                sim.target = 0;
            } else if (dist(t, p) > scanRange(p)) {
                sim.flags.targetOut += C.DT;
                if (sim.flags.targetOut >= 3) sim.target = 0;
            } else {
                sim.flags.targetOut = 0;
            }
        }
        if (sim.speed === 4) {
            const why = warpBlock(sim);
            if (why) {
                sim.speed = 1;
                emit(sim, { type: 'warp', speed: 1, reason: 'unsafe' });
            }
        }
        const hp = ST.util.round(Math.max(0, p.hp), 1);
        if (world.player.ship.hp !== hp) world.player.ship.hp = hp;
    }

    function tickOnce(sim, world, input) {
        const r = ST.rng.fromState(sim.rng);
        sim.tick += 1;
        sim.t = sim.tick * C.DT;
        if (sim.flags.routeFlight) ST.simTravel.follow(sim, world, input);
        ST.simFlight.input(sim, world, input);
        ST.simFlight.autopilot(sim, world);
        ST.simTravel.tick(sim, world);
        ST.simAi.step(sim, world, r);
        ST.simFlight.move(sim, world, r);
        ST.simWeapons.fire(sim, world, r);
        ST.simWeapons.shots(sim, world, r);
        ST.simHit.collide(sim, world, r);
        ST.simHit.resolveDeaths(sim, world, r);
        ST.simHit.pods(sim, world, r);
        ST.simTraffic.step(sim, world, r);
        if (sim.janus) ST.janus.fly(sim, world);
        if (ST.simMining) ST.simMining.tick(sim, world);
        if (ST.legends) ST.legends.tick(sim, world);
        if (ST.signals) ST.signals.tick(sim, world);
        ST.simHails.tick(sim, world, r);
        bookkeeping(sim, world);
        sim.rng = r.state();
    }

    // The simulation stands still at its end, while a conversation is open and while a signal shows its choices or its result.
    function halted(sim) {
        if (sim.end || (sim.hail && sim.hail.state === 'open')) return true;
        const sg = sim.signal;
        return !!sg && (sg.state === 'open' || sg.state === 'result');
    }

    function step(sim, world, input) {
        if (halted(sim)) return;
        const inp = input || {};
        const n = sim.speed === 4 ? C.WARP : 1;
        for (let i = 0; i < n; i++) {
            tickOnce(sim, world, inp);
            if (halted(sim)) break;
        }
    }

    function drain(sim) {
        const out = sim.events;
        sim.events = [];
        return out;
    }

    ST.sim = {
        C: C,
        create: create,
        step: step,
        drain: drain,
        player: function (sim) { return (sim && sim.ents && sim.ents[0]) || null; },
        ent: entOf,
        contacts: contacts,
        setTarget: setTarget,
        cycleTarget: cycleTarget,
        setNav: setNav,
        toggleCruise: toggleCruise,
        setAutopilot: setAutopilot,
        setSpeed: setSpeed,
        canJump: function (sim, world) { return ST.simFlight.canJump(sim, world); },
        requestJump: function (sim, world, toS, opts) { return ST.simFlight.requestJump(sim, world, toS, opts); },
        requestDock: function (sim, world) { return ST.simFlight.requestDock(sim, world); },
        hail: function (sim, world) { return SV().hail(sim, world); },
        callForHelp: function (sim, world) { return SV().callForHelp(sim, world); },
        board: function (sim, world) { return SV().board(sim, world); },
        spawn: spawn,
        massLocked: massLocked,
        warpBlock: warpBlock,
        quickTravel: function (sim, world, opts) { return ST.simTravel.start(sim, world, opts); },
        landInfo: function (sim, world) { return ST.simFlight.landInfo(sim, world); },
        toggleCloak: function (sim) { return SV().toggleCloak(sim); },
        jumpPoint: jumpPoint,
        hostile: hostile,
        resume: resume,
        spawnWith: spawnWith,
        H: {
            emit: emit, msg: msg, msgEvery: msgEvery, flagsOf: flagsOf, ent: entOf, body: bodyOf, withRng: withRng,
            lawState: lawState, repOf: repOf, isClan: isClan, ringPoint: ringPoint, nearestDock: nearestDock,
            gateBody: gateBody, trackShip: trackShip, recompute: recompute, stanceOf: stanceOf, dist: dist, scanRange: scanRange,
            starterProtected: starterProtected, atWar: atWar, shipContacts: shipContacts
        }
    };
})(typeof window !== 'undefined' ? window : globalThis);
