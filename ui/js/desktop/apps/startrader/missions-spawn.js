/* StarTrader missions-spawn: turns active missions into ship specs (once per sim) and fires proximity triggers (watch). DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const WRECK_LIFE = 1e9;
    const SEEN_EXTRA = 1200;
    const AMBUSH_FRACTION = 0.45;
    const TRAP_RANGE = 2000;

    function text(key, params) { return ST.util.text(key, params || {}); }
    function dist(a, b) { return ST.util.dist(a.x, a.y, b.x, b.y); }

    function missionsOf(world) { return world.missions && Array.isArray(world.missions.active) ? world.missions.active : []; }

    function specOf(m, mrole, o) {
        const flags = { mission: m.id, mrole: mrole };
        if (o.group) flags.group = o.group;
        const spec = {
            role: o.role, hull: o.hull, faction: o.faction === undefined ? null : o.faction, name: null, npc: null,
            at: o.at, stance: o.stance || 'neutral', ai: o.ai || { state: 'idle', dest: null }, disabled: o.disabled || 0,
            cargo: o.cargo || {}, bounty: o.bounty || 0, flags: flags
        };
        return spec;
    }

    function clanOf(world, g, sysIndex) {
        const gal = ST.galaxy.galaxy(world.seed, g);
        const sys = gal.systems[sysIndex];
        const haven = sys ? ST.galaxy.dockables(sys).find(function (d) { return d.clan; }) : null;
        return haven ? haven.clan : (gal.clans[0] ? gal.clans[0].key : null);
    }

    function outermost(sys) {
        let far = null;
        sys.bodies.forEach(function (b) { if (!far || b.orbit > far.orbit) far = b; });
        return far;
    }

    function neighbour(world, sim, rng) {
        const gal = ST.galaxy.galaxy(world.seed, sim.g);
        const near = ST.galaxy.systemsNear(gal, sim.s, 200);
        if (near.length) return near[rng.int(Math.min(3, near.length))];
        return (sim.s + 1) % gal.systems.length;
    }

    function dockDest(sys, rng) {
        const docks = ST.galaxy.dockables(sys);
        return docks.length ? { kind: 'body', id: rng.pick(docks).id } : null;
    }

    function ownerOf(world, sim) {
        const state = ST.economy.diploOf(world, sim.g);
        return state ? ST.diplomacy.ownerKey(world.seed, state, sim.s) : null;
    }

    function foeSpecs(m, mrole, o) {
        return (m.data.foes || []).map(function (hull) {
            return specOf(m, mrole, Object.assign({ role: 'pirate', hull: hull, stance: 'hostile' }, o));
        });
    }

    function escorteeHull(reward) { return reward < 1200 ? 'mule' : (reward < 2500 ? 'packhorse' : 'caravel'); }

    const SPAWN = {
        bounty_hunt: function (ctx, m) {
            if (m.targetSystem !== ctx.systemId || m.state !== 'active' || !m.data.foes) return [];
            const at = ctx.sys.belt ? { kind: 'belt', id: null, dist: 0 } : { kind: 'body', id: outermost(ctx.sys).id, dist: 1500 };
            const clan = clanOf(ctx.world, ctx.sim.g, ctx.sim.s);
            return m.data.foes.map(function (hull, i) {
                return specOf(m, i === 0 ? 'target' : 'wing', {
                    role: 'pirate', hull: hull, faction: clan, at: at, stance: 'hostile', ai: { state: 'patrol', dest: null },
                    bounty: i === 0 ? m.data.bounty || 0 : 0, group: m.id
                });
            });
        },
        escort: function (ctx, m) {
            const home = ST.galaxy.parseId(m.from);
            if (m.state !== 'active' || home.s !== ctx.sim.s || home.g !== ctx.sim.g || !ctx.world.flags.launchFrom) return [];
            // launching from any dock of the home system starts the job; the ship still leaves the dock where the job was taken
            const from = ST.galaxy.parseId(ctx.world.flags.launchFrom);
            if (!from || from.g !== home.g || from.s !== home.s) return [];
            const dest = m.to ? { kind: 'body', id: m.to } : { kind: 'jump', id: ST.galaxy.parseId(m.targetSystem).s };
            return [specOf(m, 'escortee', {
                role: 'trader', hull: escorteeHull(m.reward), faction: m.faction, at: { kind: 'dock', id: m.from, dist: 0 },
                stance: 'friendly', ai: { state: 'travel', dest: dest }
            })];
        },
        rescue: function (ctx, m) {
            if (m.targetSystem !== ctx.systemId || m.state !== 'active' || !m.data.waypoints || !m.data.waypoints[0]) return [];
            return [specOf(m, 'survivor', {
                role: 'civ', hull: 'mule', faction: null, at: { kind: 'body', id: m.data.waypoints[0], dist: 900 },
                disabled: WRECK_LIFE, stance: 'neutral'
            })];
        },
        blockade_run: function (ctx, m) {
            if (m.targetSystem !== ctx.systemId || m.state !== 'active' || !m.data.foes) return [];
            const relief = m.data.evt === 'blockade';
            const clan = relief ? clanOf(ctx.world, ctx.sim.g, ctx.sim.s) : null;
            return m.data.foes.map(function (hull) {
                return specOf(m, 'blockade', {
                    role: relief ? 'pirate' : 'navy', hull: hull, faction: relief ? clan : m.data.vs || null, at: { kind: 'body', id: m.to, dist: 2500 },
                    stance: 'hostile', ai: { state: 'patrol', dest: null }, group: m.id
                });
            });
        },
        privateer: function (ctx, m) {
            if (m.state !== 'active' || !m.data.vs) return [];
            const dest = dockDest(ctx.sys, ctx.rng);
            if (!dest) return [];
            const out = [];
            for (let i = 0; i < 2; i++) {
                out.push(specOf(m, 'prey', {
                    role: 'trader', hull: ctx.rng.pick(['mule', 'packhorse']), faction: m.data.vs,
                    at: { kind: 'jump', id: neighbour(ctx.world, ctx.sim, ctx.rng), dist: 0 }, stance: 'neutral', ai: { state: 'travel', dest: dest }
                }));
            }
            return out;
        },
        pirate_raid: function (ctx, m) {
            if (m.targetSystem !== ctx.systemId || m.state !== 'active') return [];
            const dest = dockDest(ctx.sys, ctx.rng);
            if (!dest) return [];
            const group = 'convoy-' + m.id;
            const owner = ownerOf(ctx.world, ctx.sim);
            const goods = ST.goods.LIST.filter(function (c) { return c.base >= 200 && c.legal === 'legal'; });
            const a = ctx.rng.pick(goods);
            const b = ctx.rng.pick(goods.filter(function (c) { return c.id !== a.id; })) || a;
            const cargo = {};
            cargo[a.id] = 15;
            cargo[b.id] = (cargo[b.id] || 0) + 15;
            const at = { kind: 'jump', id: neighbour(ctx.world, ctx.sim, ctx.rng), dist: 0 };
            const out = [specOf(m, 'convoy_lead', { role: 'trader', hull: 'packhorse', faction: owner, at: at, cargo: cargo, group: group, ai: { state: 'travel', dest: dest } })];
            (m.data.foes || []).forEach(function (hull) {
                out.push(specOf(m, 'convoy_guard', { role: 'police', hull: hull, faction: owner, at: at, group: group, ai: { state: 'travel', dest: dest } }));
            });
            return out;
        },
        recon: function (ctx, m) {
            if (m.targetSystem !== ctx.systemId || m.state !== 'active' || !m.data.waypoints) return [];
            if (m.data.mrole === 'wreck') {
                return [specOf(m, 'wreck', { role: 'civ', hull: 'mule', faction: null, at: { kind: 'body', id: m.data.waypoints[0], dist: 900 }, disabled: WRECK_LIFE })];
            }
            const owner = ownerOf(ctx.world, ctx.sim);
            const state = ctx.world.diplo[ctx.sim.g];
            const stance = owner && state ? ST.diplomacy.stance(state, owner, m.faction) : 'neutral';
            if (!(stance === 'hostile' || stance === 'war') || !ctx.rng.chance(0.3)) return [];
            return [0, 1].map(function () {
                return specOf(m, 'patrol', { role: 'police', hull: 'lancer', faction: owner, at: { kind: 'body', id: m.data.waypoints[1] || m.data.waypoints[0], dist: 800 } });
            });
        },
        smuggling_run: function (ctx, m) {
            const to = m.to ? ST.galaxy.parseId(m.to) : null;
            if (!to || to.s !== ctx.sim.s || to.g !== ctx.sim.g || m.state !== 'active' || !ctx.rng.chance(0.5)) return [];
            return [specOf(m, 'patrol', { role: 'police', hull: 'lancer', faction: ownerOf(ctx.world, ctx.sim), at: { kind: 'body', id: m.to, dist: 2000 } })];
        },
        passenger: function (ctx, m) {
            if (!m.data.vip || m.targetSystem !== ctx.systemId || m.state !== 'active') return [];
            const at = { kind: 'jump', id: neighbour(ctx.world, ctx.sim, ctx.rng), dist: 0 };
            return foeSpecs(m, 'ambush', { role: 'hunter', at: at, faction: null });
        }
    };

    function chainHunters(ctx, m) {
        const c = m.data.chain;
        if (!c || c.id !== 'defector' || c.step !== 2 || m.state !== 'active' || !m.data.foes || !m.data.vs) return [];
        if (!ctx.rng.chance(0.4)) return [];
        const at = { kind: 'jump', id: neighbour(ctx.world, ctx.sim, ctx.rng), dist: 0 };
        return foeSpecs(m, 'ambush', { role: 'hunter', at: at, faction: m.data.vs });
    }

    function spawnFor(world, sim) {
        if (!world || !sim) return [];
        const systemId = 'g' + sim.g + '-s' + sim.s;
        const sys = ST.galaxy.system(world.seed, sim.g, sim.s);
        if (!sys) return [];
        const specs = [];
        missionsOf(world).forEach(function (m) {
            if (!m || !m.data || !SPAWN[m.type]) return;
            const rng = ST.rng.stream(world.seed, 'spawn', m.id, systemId, Math.floor(world.day * 24));
            const ctx = { world: world, sim: sim, sys: sys, systemId: systemId, rng: rng };
            const list = m.type === 'passenger' && m.data.chain ? chainHunters(ctx, m) : SPAWN[m.type](ctx, m);
            list.forEach(function (s) { specs.push(s); });
        });
        return specs;
    }

    // ---- watch --------------------------------------------------------------------------------

    function entsOf(sim) { return Array.isArray(sim.ents) ? sim.ents : []; }
    function playerOf(sim) { return entsOf(sim).find(function (e) { return e.id === sim.playerId; }) || null; }
    function bodyOf(sim, id) { return (sim.bodies || []).find(function (b) { return b.id === id; }) || null; }

    function entWith(sim, m, mrole) {
        return entsOf(sim).find(function (e) { return e.flags && e.flags.mission === m.id && e.flags.mrole === mrole; }) || null;
    }

    function watchRecon(world, sim, m, player, out) {
        if (m.state !== 'active' || m.targetSystem !== 'g' + sim.g + '-s' + sim.s || !m.data.waypoints || m.data.mrole) return;
        if (!Array.isArray(m.data.seen)) m.data.seen = [];
        let added = 0;
        m.data.waypoints.forEach(function (wp) {
            const b = bodyOf(sim, wp);
            if (b && m.data.seen.indexOf(wp) < 0 && dist(player, b) <= b.r + SEEN_EXTRA) {
                m.data.seen.push(wp);
                added += 1;
            }
        });
        if (!added) return;
        m.progress = m.data.seen.length / 3;
        out.msgs.push(text('startrader.mission.msg.recon_seen', { n: m.data.seen.length, of: 3 }));
        if (m.data.seen.length >= m.data.waypoints.length) ST.missions.markReady(world, m).forEach(function (t) { out.msgs.push(t); });
    }

    function watchEscort(world, sim, m, out) {
        if (m.state !== 'active' || m.data.ambushed || !m.data.foes) return;
        const ent = entWith(sim, m, 'escortee');
        if (!ent) return;
        const start = bodyOf(sim, m.from);
        const dest = ent.ai && ent.ai.dest && typeof ent.ai.dest.x === 'number' ? ent.ai.dest : bodyOf(sim, m.to);
        if (!start || !dest) return;
        const total = dist(start, dest);
        if (!(total > 0) || dist(start, ent) / total < AMBUSH_FRACTION) return;
        m.data.ambushed = true;
        const clan = clanOf(world, sim.g, sim.s);
        foeSpecs(m, 'ambush', { role: 'pirate', at: { kind: 'near', id: ent.id, dist: 3000 }, faction: clan }).forEach(function (s) { out.specs.push(s); });
        out.msgs.push(text('startrader.mission.msg.escort_ambush', {}));
    }

    function watchTrap(sim, m, player, out) {
        if (m.state !== 'active' || !m.data.trap || m.data.ambushed || !m.data.foes) return;
        const ent = entWith(sim, m, 'survivor');
        if (!ent || dist(player, ent) > TRAP_RANGE) return;
        m.data.ambushed = true;
        foeSpecs(m, 'trap', { role: 'pirate', at: { kind: 'near', id: sim.playerId, dist: 1500 }, faction: null }).forEach(function (s) { out.specs.push(s); });
        out.msgs.push(text('startrader.mission.rescue.trap', {}));
    }

    function watch(world, sim) {
        const out = { specs: [], msgs: [] };
        const player = world && sim ? playerOf(sim) : null;
        if (!player) return out;
        missionsOf(world).forEach(function (m) {
            if (!m || !m.data) return;
            if (m.type === 'recon') watchRecon(world, sim, m, player, out);
            else if (m.type === 'escort') watchEscort(world, sim, m, out);
            else if (m.type === 'rescue') watchTrap(sim, m, player, out);
        });
        return out;
    }

    ST.missionsSpawn = { spawnFor: spawnFor, watch: watch };
})(typeof window !== 'undefined' ? window : globalThis);
