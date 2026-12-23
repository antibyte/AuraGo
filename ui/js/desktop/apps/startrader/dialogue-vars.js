/* StarTrader dialogue-vars: conversation variables, the shared formulas and the effect appliers of the dialogue engine. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const COMMON = ['credits', 'free', 'security', 'owner', 'ownerName', 'clan', 'lawKey', 'state', 'fine', 'bounty', 'repKey', 'rep',
        'ratio', 'lawful', 'entCargo', 'entCargoValue', 'hasEntCargo', 'npcFaction', 'lastOk', 'takenValue', 'mrole', 'settleCost', 'pBribe',
        'bribeCost', 'bribeWanted', 'bribeCostWanted', 'bribeElig', 'bribeOk', 'forgedBounty', 'limit'];
    const CR_VARS = ['toll', 'payoff', 'fine', 'bounty', 'bribeCost', 'bribeCostWanted', 'settleCost', 'scanFine', 'scanValue', 'bigBounty',
        'demandValue', 'offerPrice', 'helpReward', 'reward', 'survivorReward', 'drink', 'forgeCost', 'payAmount', 'entCargoValue',
        'robValue', 'takenValue', 'credits', 'forgedBounty', 'limit', 'fuelUnit', 'fuelTotal', 'fuelSomeTotal', 'fuelPaid'];
    const FUEL_SOME = 5;
    const COMMODITY_VARS = ['offerGood'];
    const SHARE = { greedy: 0.75, hothead: 0.6, shrewd: 0.5, jovial: 0.4, naive: 0.35, generous: 0.3 };
    const BLUFF = { naive: 0.2, generous: 0.05, jovial: 0.05, greedy: 0, hothead: -0.1, shrewd: -0.15 };
    const COMPLY = { naive: 0.25, generous: 0.15, jovial: 0.05, shrewd: -0.05, greedy: -0.15, hothead: -0.3 };
    const LAWFUL_ROLES = ['trader', 'civ', 'police', 'navy', 'hunter'];
    const NEWS_ART = { rescue: 'distress' };
    const RUMOUR_MAX = 3;

    function text(key, params) { return ST.util.text(key, params || {}); }
    function clamp(v, lo, hi) { return ST.util.clamp(v, lo, hi); }
    function round10(x) { return Math.round(x / 10) * 10; }
    function isMajor(k) { return typeof k === 'string' && /^g\d+-f\d+$/.test(k); }
    function isFaction(k) { return typeof k === 'string' && /^g\d+-[fc]\d+$/.test(k); }
    function baseOf(id) { const c = ST.goods.get(id); return c ? c.base : 0; }

    // ---- entities and strength ----------------------------------------------------------------

    function entOf(sim, id) {
        if (!sim) return null;
        if (ST.sim && typeof ST.sim.ent === 'function') return ST.sim.ent(sim, id) || null;
        return (sim.ents || []).find(function (e) { return e.id === id; }) || null;
    }

    function playerEnt(sim) {
        if (!sim) return null;
        if (ST.sim && typeof ST.sim.player === 'function') return ST.sim.player(sim) || null;
        return entOf(sim, sim.playerId);
    }

    function weaponDps(item) {
        const it = item ? ST.equipment.get(item) : null;
        const w = it && it.weapon;
        if (!w) return 0;
        const base = w.kind === 'beam' ? w.dmg : w.dmg * w.rate;
        return w.ion > 0 ? base * 0.5 : base;
    }

    function strengthOf(ent) {
        if (!ent) return 0;
        if (ST.simWeapons && typeof ST.simWeapons.strength === 'function') return ST.simWeapons.strength(ent);
        let dps = 0;
        (ent.mounts || []).forEach(function (m) {
            const it = ST.equipment.get(m.item);
            const w = it && it.weapon;
            if (!w || ((w.kind === 'missile' || w.kind === 'mine') && !(m.ammo > 0))) return;
            dps += weaponDps(m.item);
        });
        return (Math.max(0, ent.hp) + Math.max(0, ent.shield)) * (1 + dps / 20);
    }

    function trapChance(world, security) {
        const gal = ST.galaxy.galaxy(world.seed, world.loc.g);
        return clamp(0.45 - 0.07 * security + (gal && gal.clans && gal.clans.length ? 0.1 : 0), 0.1, 0.6);
    }

    // ---- cargo helpers ------------------------------------------------------------------------

    function lotsOf(map) {
        return Object.keys(map || {}).filter(function (id) { return map[id] > 0 && ST.goods.get(id); })
            .sort(function (a, b) { return baseOf(b) - baseOf(a) || (a < b ? -1 : 1); })
            .map(function (id) { return { commodity: id, qty: map[id] }; });
    }

    function lotsValue(lots) { return lots.reduce(function (s, l) { return s + l.qty * baseOf(l.commodity); }, 0); }
    function mapOfLots(lots) { const m = {}; lots.forEach(function (l) { m[l.commodity] = (m[l.commodity] || 0) + l.qty; }); return m; }

    function playerLots(world) {
        const m = {};
        Object.keys(world.player.cargo).forEach(function (id) { m[id] = world.player.cargo[id].qty; });
        return lotsOf(m);
    }

    function takeUpTo(lots, target) {
        const out = [];
        let acc = 0;
        for (let i = 0; i < lots.length && acc < target; i++) {
            const n = Math.min(lots[i].qty, Math.ceil((target - acc) / Math.max(1, baseOf(lots[i].commodity))));
            out.push({ commodity: lots[i].commodity, qty: n });
            acc += n * baseOf(lots[i].commodity);
        }
        return out;
    }

    function contrabandValue(world, key, gov) {
        const table = ST.law.forbidden(world, key, gov);
        let v = 0;
        Object.keys(world.player.cargo).forEach(function (id) { if (table[id]) v += world.player.cargo[id].qty * baseOf(id); });
        return v;
    }

    function highestBounty(world) {
        let best = 0;
        Object.keys(world.player.legal || {}).forEach(function (k) { best = Math.max(best, ST.law.status(world, k).bounty); });
        return best;
    }

    function clanNear(world, g, s) {
        const gal = ST.galaxy.galaxy(world.seed, g);
        const sys = gal.systems[s];
        const haven = sys ? ST.galaxy.dockables(sys).find(function (d) { return d.clan; }) : null;
        return haven ? haven.clan : (gal.clans[0] ? gal.clans[0].key : '');
    }

    function factionName(world, key) {
        const f = key ? ST.factions.get(world.seed, key) : null;
        return f ? f.name : '';
    }

    // ---- var builders -------------------------------------------------------------------------

    function lawVars(world, key, jur) {
        const st = ST.law.status(world, key);
        const flagKey = 'forged.' + key;
        const forged = key && Object.prototype.hasOwnProperty.call(world.flags, flagKey) ? Number(world.flags[flagKey]) || 0 : 0;
        const rb = ST.law.roadsideBribe(world, key, contrabandValue(world, key, jur.government));
        return {
            state: st.state, fine: st.fine, bounty: st.bounty, settleCost: st.fine + st.bounty, limit: ST.law.FUGITIVE_AT,
            pBribe: ST.law.bribeChance(jur.government, st.state, jur.security),
            bribeCost: rb.cost, bribeWanted: st.bounty <= 10000, bribeCostWanted: rb.cost, bribeElig: rb.eligible, bribeOk: rb.ok, forgedBounty: forged
        };
    }

    function ratioOf(world, sim, hail) {
        const group = hail && hail.data && Array.isArray(hail.data.group) && hail.data.group.length ? hail.data.group : [hail ? hail.from : 0];
        let theirs = 0;
        group.forEach(function (id) { theirs += strengthOf(entOf(sim, id)); });
        const mine = strengthOf(playerEnt(sim));
        return theirs > 0 ? clamp(mine / theirs, 0, 9) : 9;
    }

    function commonVars(world, sim, hail, ent, treeId) {
        const jur = ST.law.jurisdiction(world);
        const police = treeId === 'police_scan' || treeId === 'navy_warning' || treeId === 'hail_police';
        const lawKey = police ? ((hail.data && hail.data.faction) || ent.faction || jur.factionKey || '') : (jur.factionKey || '');
        const clanKey = isFaction(ent.faction) && /-c\d+$/.test(ent.faction) ? ent.faction : clanNear(world, sim.g, sim.s);
        const repKey = ent.faction || jur.factionKey || '';
        const cargo = ent.cargo && typeof ent.cargo === 'object' ? ent.cargo : {};
        const lots = lotsOf(cargo);
        const v = {
            credits: world.player.credits, free: ST.ships.cargoFree(world.player, world), security: jur.security, owner: jur.factionKey || '',
            ownerName: factionName(world, jur.factionKey), clan: clanKey, lawKey: lawKey, repKey: repKey,
            rep: ST.player.rep(world, repKey), ratio: ratioOf(world, sim, hail), npcFaction: ent.faction || '',
            lawful: isMajor(ent.faction) && LAWFUL_ROLES.indexOf(ent.role) >= 0,
            entCargo: lots.reduce(function (s, l) { return s + l.qty; }, 0), entCargoValue: lotsValue(lots), hasEntCargo: lots.length > 0,
            lastOk: false, takenValue: 0, mrole: ent.flags && ent.flags.mrole ? ent.flags.mrole : ''
        };
        return Object.assign(v, lawVars(world, lawKey, jur));
    }

    // n = the player's notoriety 0..100: a name that pirates know makes a bluff easier (+n/250).
    function pBluffOf(ratio, temper, n) { return clamp(0.15 + 0.3 * (ratio - 1) + (BLUFF[temper] || 0) + (Number(n) || 0) / 250, 0.05, 0.85); }

    function notorietyOf(world) { return ST.player && typeof ST.player.notoriety === 'function' ? ST.player.notoriety(world) : 0; }

    // The toll a pirate asks: 15 % of the credits, cut by n/300 for a notorious player.
    function tollOf(world, mult) { return round10(clamp(0.15 * world.player.credits, 150, 6000) * mult * (1 - notorietyOf(world) / 300)); }

    // Chance to shake a pirate: the speed ratio player / pirate (afterburner counted), a little better with an almost empty hold.
    function fleeChanceOf(world, sim, ent) {
        const me = playerEnt(sim);
        if (!me || !ent || !me.stats || !ent.stats) return 0.1;
        const mine = me.stats.speed * Math.max(1, me.stats.boost || 0);
        const theirs = Math.max(1, ent.stats.speed * Math.max(1, ent.stats.boost || 0));
        let p = 0.15 + 0.6 * (mine / theirs - 0.6);
        const used = ST.ships.cargoUsed(world.player, world);
        const cap = used + ST.ships.cargoFree(world.player, world);
        if (cap > 0 && used <= 0.1 * cap) p += 0.1;
        return clamp(p, 0.1, 0.85);
    }

    function policeNear(world, sim) {
        const me = playerEnt(sim);
        if (!me) return false;
        return (sim.ents || []).some(function (e) {
            return e.role === 'police' && !(e.disabled > 0) && ST.util.dist(e.x, e.y, me.x, me.y) <= 8000;
        });
    }

    function pirateVars(world, sim, v, npc, ent) {
        const temper = npc ? npc.temper : '';
        const mult = temper === 'greedy' ? 1.4 : (temper === 'generous' ? 0.7 : 1);
        v.toll = tollOf(world, mult);
        const lots = playerLots(world);
        const value = lotsValue(lots);
        v.cargoMode = value >= 300;
        v.demandCargo = v.cargoMode ? takeUpTo(lots, (SHARE[temper] || 0.4) * value) : [];
        v.demandValue = lotsValue(v.demandCargo);
        v.pBluff = pBluffOf(v.ratio, temper, notorietyOf(world));
        v.pFlee = fleeChanceOf(world, sim, ent);
        v.pHelp = clamp(0.15 * v.security + (policeNear(world, sim) ? 0.3 : 0), 0, 0.9);
        v.reinforceN = 1 + Math.floor(v.security / 2);
        v.reinforceDelay = Math.max(6, 25 - 3 * v.security);
    }

    function offerVars(world, v, rng, goodId, stock) {
        const base = baseOf(goodId);
        v.offerGood = goodId || '';
        v.offerPrice = goodId ? Math.round(base * (stock.range ? rng.range(stock.range[0], stock.range[1]) : 1)) : 0;
        const free = Math.max(0, ST.ships.cargoFree(world.player, world));
        v.offerMax = goodId && v.offerPrice > 0 ? Math.max(0, Math.min(stock.qty, free, Math.floor(world.player.credits / v.offerPrice))) : 0;
        v.offerList = goodId ? [{ commodity: goodId, qty: v.offerMax }] : [];
    }

    function traderVars(world, sim, v, ent, npc, rng, hail) {
        const lots = lotsOf(ent.cargo || {}).sort(function (a, b) { return b.qty - a.qty || baseOf(b.commodity) - baseOf(a.commodity); });
        offerVars(world, v, rng, lots.length ? lots[0].commodity : '', { range: [0.72, 0.86], qty: lots.length ? lots[0].qty : 0 });
        v.hasOffer = lots.length > 0;
        const fuel = world.player.ship.fuel >= 2;
        const med = world.player.cargo.medicine && world.player.cargo.medicine.qty > 0;
        v.helpKind = fuel ? 'fuel' : (med ? 'medicine' : '');
        v.wantsHelp = rng.chance(0.2) && v.helpKind !== '';
        v.helpReward = round10(rng.range(300, 900));
        const temper = npc ? npc.temper : '';
        v.pComply = clamp(0.2 + 0.25 * (v.ratio - 1) + (COMPLY[temper] || 0) + notorietyOf(world) / 200, 0.05, 0.95);
        const comply = rng.chance(v.pComply);
        v.reaction = comply ? 'comply' : ((v.ratio < 0.6 || (temper === 'hothead' && v.ratio < 1.0)) ? 'fight' : 'flee');
        v.robCargo = takeUpTo(lots, 0.5 * lotsValue(lots));
        v.robValue = lotsValue(v.robCargo);
        const full = ST.player.emergencyFuelQuote(world, 0);
        const some = ST.player.emergencyFuelQuote(world, FUEL_SOME);
        v.fuelWanted = full.free >= 0.5;
        v.fuelFree = Math.floor(full.units * 10) / 10;
        v.fuelUnit = full.unit;
        v.fuelTotal = full.paid;
        v.fuelSome = Math.floor(some.units * 10) / 10;
        v.fuelSomeTotal = some.paid;
        v.fuelBought = 0;
        v.fuelPaid = 0;
        // The player called for help: the trader never asks for help in return, the talk opens on the fuel offer.
        v.askedHelp = !!(hail && hail.data && hail.data.reason === 'help' && v.fuelWanted);
        if (hail && hail.data && hail.data.reason === 'help') v.wantsHelp = false;
    }

    function distressVars(world, v, hail, rng) {
        v.trap = hail.data && typeof hail.data.trap === 'boolean' ? hail.data.trap : rng.chance(trapChance(world, v.security));
        v.reward = round10(rng.range(400, 1200));
        v.scanned = false;
        v.trapSpecs = [];
        if (v.trap) {
            const g = ST.missionsGen.group(rng, 'pirate', ST.missionsGen.playerStrength(world), { min: 1, max: 2 + (v.security <= 1 ? 1 : 0), maxRatio: 2 });
            v.trapSpecs = g.hulls.map(function (hull) {
                return { role: 'pirate', hull: hull, faction: v.clan || null, name: null, npc: null, at: { kind: 'near', id: null, dist: 1500 },
                    stance: 'hostile', ai: { state: 'attack', dest: null }, disabled: 0, cargo: {}, bounty: 0, flags: { mission: null, mrole: 'trap' } };
            });
        }
    }

    function derelictVars(v, rng) {
        const pool = ST.goods.LIST.filter(function (c) { return c.legal === 'legal'; });
        const m = {};
        rng.sample(pool, 2 + rng.int(2)).forEach(function (c) { m[c.id] = rng.irange(3, 12); });
        v.salvage = lotsOf(m);
        v.survivorReward = round10(rng.range(300, 900));
    }

    function navyVars(world, v, ent) {
        const key = ent.faction || '';
        const marque = world.player.marque || {};
        const vsThem = Object.keys(marque).some(function (k) { return ST.law.hasMarque(world, k, key); });
        const theirs = marque[key] && marque[key].until > world.day;
        v.navyHostile = !!key && (vsThem || v.rep <= -20);
        v.navyAlly = !v.navyHostile && !!key && (!!theirs || v.rep >= 30);
        v.pPapers = clamp(0.5 + v.rep / 200, 0.5, 0.95);
    }

    function smugglerVars(world, v, rng) {
        const goods = ST.goods.LIST.filter(function (c) { return c.legal === 'illegal'; });
        const pick = rng.pick(goods);
        offerVars(world, v, rng, pick ? pick.id : '', { range: [0.9, 1.2], qty: rng.irange(3, 10) });
        v.slotsFree = world.missions.active.length < ST.missions.MAX_ACTIVE;
        v.canGrant = v.slotsFree && v.free >= 4;
    }

    function build(world, sim, hail, tree, convoId) {
        const rng = ST.rng.stream(world.seed, 'dlgv', convoId);
        const ent = entOf(sim, hail.from);
        const treeId = tree.id;
        const npc = treeId === 'derelict' || !ent ? null : (ent.npc || ST.npc.forEnt(world.seed, sim.g, sim.s, ent));
        const v = commonVars(world, sim, hail, ent, treeId);
        if (treeId === 'pirate_demand') pirateVars(world, sim, v, npc, ent);
        else if (treeId === 'hail_pirate') { v.toll = tollOf(world, 1); v.pBluff = pBluffOf(v.ratio, npc ? npc.temper : '', notorietyOf(world)); }
        else if (treeId === 'hunter') {
            const b = highestBounty(world);
            v.bounty = b;
            v.payoff = round10(0.6 * b);
            v.mistaken = b < 500;
            v.pBluff = pBluffOf(v.ratio, npc ? npc.temper : '');
            v.pFlee = clamp(fleeChanceOf(world, sim, ent) - 0.1, 0.05, 0.85); // hunters are persistent
        } else if (treeId === 'trader_greet') traderVars(world, sim, v, ent, npc, rng, hail);
        else if (treeId === 'distress') distressVars(world, v, hail, rng);
        else if (treeId === 'derelict') derelictVars(v, rng);
        else if (treeId === 'navy_warning') navyVars(world, v, ent);
        else if (treeId === 'smuggler_offer') smugglerVars(world, v, rng);
        else if (treeId === 'boarded') v.entLots = lotsOf(ent.cargo || {});
        return v;
    }

    function rumourCount(world, dock) {
        const raw = world.flags['rumour.' + dock.id];
        const parts = typeof raw === 'string' ? raw.split(':') : [];
        return Number(parts[0]) === Math.floor(world.day) ? Number(parts[1]) || 0 : 0;
    }

    // The price of one drink (and so of one rumour) in this port.
    function drinkCost(dock) { return 5 + 3 * dock.tech; }

    function buildPort(world, dock, role) {
        const jur = ST.law.jurisdiction(world, dock.systemId);
        const v = { credits: world.player.credits, owner: jur.factionKey || '', ownerName: factionName(world, jur.factionKey), lastOk: false, security: jur.security };
        if (role === 'bartender') {
            const list = ST.events.rumour(world, dock) || [];
            v.drink = drinkCost(dock);
            v.rumoursLeft = Math.max(0, Math.min(RUMOUR_MAX, list.length) - rumourCount(world, dock));
            v.rumour = null;
            v.shady = !!dock.services.blackMarket || dock.government === 'anarchy' || dock.government === 'pirate';
            const q = ST.law.forgeQuote(world, dock);
            v.forgeAvail = !!q.available;
            v.forgeCost = q.cost;
            v.forgeKey = q.factionKey || '';
            v.forgeName = factionName(world, q.factionKey);
        } else {
            portOfficial(world, dock, jur, v);
        }
        return v;
    }

    function portOfficial(world, dock, jur, v) {
        const owner = jur.factionKey;
        let key = owner && ST.law.status(world, owner).state !== 'clean' ? owner : null;
        if (!key) {
            let bestSt = null;
            Object.keys(world.player.legal || {}).sort().forEach(function (k) {
                const st = ST.law.status(world, k);
                if (st.state !== 'clean' && (!bestSt || st.bounty > bestSt.bounty)) { key = k; bestSt = st; }
            });
        }
        const st = ST.law.status(world, key);
        v.payKey = key || '';
        v.owes = !!key && (st.state === 'offender' || st.state === 'wanted');
        let amount = st.fine + (st.state === 'wanted' ? round10(1.25 * st.bounty) : 0);
        if (key && key !== owner) amount = round10(amount * 1.1);
        v.payAmount = amount;
        v.fine = st.fine;
        v.bounty = st.bounty;
        const ost = ST.law.status(world, owner);
        const window = Math.floor(world.day / 5);
        v.canBribe = !!owner && (ost.state === 'offender' || (ost.state === 'wanted' && ost.bounty <= 10000)) && world.flags['bribe.' + dock.id] !== window;
        v.bribeCost = ost.state === 'offender' ? Math.max(200, round10(0.6 * ost.fine)) : round10(0.4 * ost.bounty);
        v.state = ost.state;
    }

    // ---- text params --------------------------------------------------------------------------

    function fmtQty(l) { return text('startrader.dlg.fmt.qty', { qty: l.qty, commodity: { commodity: l.commodity } }); }

    function paramOf(name, value) {
        if (value === null || value === undefined) return '';
        if (Array.isArray(value)) return value.slice(0, 8).map(fmtQty);
        if (typeof value === 'object') return value;
        if (CR_VARS.indexOf(name) >= 0 && typeof value === 'number') return { cr: value };
        if (COMMODITY_VARS.indexOf(name) >= 0 && value) return { commodity: value };
        if (name === 'pBluff' || name === 'pBribe' || name === 'pHelp' || name === 'pComply' || name === 'pPapers') return { pct: value };
        return value;
    }

    function textParams(world, convo, node) {
        const v = convo.vars || {};
        const p = {
            name: world.player.name, ship: world.player.ship.name, credits: { cr: world.player.credits },
            faction: v.npcFaction ? factionName(world, v.npcFaction) : (v.ownerName || ''), npc: convo.npc ? convo.npc.name : ''
        };
        ((node && node.params) || []).forEach(function (spec) {
            const parts = String(spec).split(':');
            const key = parts[0];
            const name = parts[1] || parts[0];
            p[key] = paramOf(name, v[name]);
        });
        return p;
    }

    // ---- appliers -----------------------------------------------------------------------------

    function amountOf(convo, v) { return typeof v === 'number' ? v : Number(convo.vars[v]) || 0; }

    function pushRow(convo, row) { convo.outcome.push(row); }

    function substitute(val, vars, key) {
        if (typeof val === 'string' && val.charAt(0) === '$') {
            const x = vars[val.slice(1)];
            if (Array.isArray(x) && key === 'cargo') return mapOfLots(x);
            return x === '' ? null : x;
        }
        if (Array.isArray(val)) return val.map(function (x) { return substitute(x, vars, key); });
        if (val && typeof val === 'object') {
            const o = {};
            Object.keys(val).forEach(function (k) { o[k] = substitute(val[k], vars, k); });
            return o;
        }
        return val;
    }

    function touch(convo) { convo.fx = (convo.fx || 0) + 1; }

    function repTarget(convo, who) {
        const key = who === 'npc' ? convo.vars.npcFaction : (who === 'clan' ? convo.vars.clan : convo.vars.owner);
        return isFaction(key) ? key : null;
    }

    function refreshLaw(world, convo) {
        const v = convo.vars;
        if (v.lawKey === undefined) return;
        const jur = ST.law.jurisdiction(world);
        Object.assign(v, lawVars(world, v.lawKey, jur));
        v.credits = world.player.credits;
        v.free = ST.ships.cargoFree(world.player, world);
    }

    function removeFound(world, res) {
        Object.keys(res.found).forEach(function (id) { ST.player.removeCargo(world, id, res.found[id]); });
        Object.keys(res.hot).forEach(function (id) { ST.player.removeCargo(world, id, res.hot[id], { prefer: 'hot' }); });
    }

    function applyScan(world, convo, rng) {
        const v = convo.vars;
        const jur = ST.law.jurisdiction(world);
        const res = ST.law.scan(world, v.lawKey, jur.government, rng, { security: v.security });
        removeFound(world, res);
        v.scanOutcome = res.outcome;
        v.scanFine = res.fine;
        v.scanValue = res.value;
        v.bigBounty = res.bigBounty;
        v.scanFound = lotsOf(res.found);
        touch(convo);
        refreshLaw(world, convo);
    }

    function applyGive(world, convo) {
        const lots = convo.vars.demandCargo || [];
        const clean = {};
        const hot = {};
        lots.forEach(function (l) {
            const r = ST.player.removeCargo(world, l.commodity, l.qty);
            if (r.qty <= 0) return;
            if (r.hot > 0) hot[l.commodity] = r.hot;
            if (r.qty - r.hot > 0) clean[l.commodity] = r.qty - r.hot;
        });
        if (Object.keys(clean).length) pushRow(convo, { kind: 'jettison', from: 'player', cargo: clean, hot: false });
        if (Object.keys(hot).length) pushRow(convo, { kind: 'jettison', from: 'player', cargo: hot, hot: true });
        pushRow(convo, { kind: 'loot' });
        touch(convo);
    }

    function applyBuy(world, convo, mode) {
        const v = convo.vars;
        const n = mode === 'all' ? v.offerMax : Math.max(1, Math.floor(v.offerMax / 2));
        const price = v.offerPrice;
        if (!v.offerGood || n < 1 || n > v.offerMax || !ST.player.addCredits(world, -n * price, 'trade')) return;
        const added = ST.player.addCargo(world, v.offerGood, n, n * price, 0);
        const bought = {};
        bought[v.offerGood] = added;
        pushRow(convo, { kind: 'cargo', dir: 'fromPartner', cargo: bought });
        pushRow(convo, { kind: 'credits', n: n * price });
        v.takenList = [{ commodity: v.offerGood, qty: added }];
        touch(convo);
    }

    // A positive amount is a purchase from the trader's tank at the rescue price (it may run into debt); a negative one is
    // fuel the player hands over.
    function applyFuel(world, convo, amount) {
        const v = convo.vars;
        const n = amountOf(convo, amount);
        const ship = world.player.ship;
        if (n < 0) {
            ship.fuel = clamp(ship.fuel + n, 0, ST.ships.stats(ship).fuel);
            touch(convo);
            return;
        }
        v.lastOk = false;
        const res = n > 0 ? ST.player.emergencyFuel(world, n) : { ok: false };
        if (!res.ok) return;
        v.lastOk = true;
        v.fuelBought = Math.round(res.units * 10) / 10;
        v.fuelPaid = res.paid;
        v.credits = world.player.credits;
        pushRow(convo, { kind: 'credits', n: res.paid });
        touch(convo);
    }

    function applyTake(world, convo, mode) {
        const v = convo.vars;
        const lots = v.entLots || [];
        const hot = !!v.lawful;
        const taken = [];
        let free = ST.ships.cargoFree(world.player, world);
        lots.forEach(function (l) {
            if (free <= 0 || (mode === 'all' && l.qty > free)) return;
            const n = ST.player.addCargo(world, l.commodity, Math.min(l.qty, free), 0, hot);
            if (n > 0) { taken.push({ commodity: l.commodity, qty: n }); free -= n; }
        });
        v.takenList = taken;
        v.takenValue = lotsValue(taken);
        pushRow(convo, { kind: 'cargo', dir: 'fromPartner', cargo: mode === 'all' ? 'all' : mapOfLots(taken) });
        touch(convo);
    }

    function applyCrime(world, convo, e) {
        const v = convo.vars;
        const value = e.value === undefined ? 0 : amountOf(convo, e.value);
        if (!ST.law.CRIMES[e.lawCrime] || ST.law.CRIMES[e.lawCrime].witness) return;
        ST.law.crime(world, v.lawKey, e.lawCrime, { value: value, paid: e.paid === true });
        if (e.lawCrime === 'forgery') {
            delete world.flags['forged.' + v.lawKey];
            delete world.flags['forgedDay.' + v.lawKey];
        }
        touch(convo);
        refreshLaw(world, convo);
    }

    function applyRumour(world, convo) {
        const v = convo.vars;
        const dock = ST.galaxy.dock(world.seed, convo.dock);
        const list = dock ? (ST.events.rumour(world, dock) || []) : [];
        const count = dock ? rumourCount(world, dock) : 0;
        v.lastOk = false;
        if (!dock || count >= Math.min(RUMOUR_MAX, list.length) || world.player.credits < v.drink) return;
        ST.player.addCredits(world, -v.drink, 'drink');
        world.flags['rumour.' + dock.id] = Math.floor(world.day) + ':' + (count + 1);
        // a lead on a legend takes the place of the rumour that would have come (and of its price hint)
        const lead = ST.legends ? ST.legends.rumour(world, dock.id) : null;
        v.rumour = lead || list[count].text;
        if (!lead) ST.events.noteTip(world, list[count]);
        v.rumoursLeft = Math.max(0, Math.min(RUMOUR_MAX, list.length) - (count + 1));
        v.credits = world.player.credits;
        v.lastOk = true;
    }

    function applyGrant(world, convo, rng) {
        const v = convo.vars;
        v.lastOk = false;
        const sys = ST.galaxy.system(world.seed, world.loc.g, world.loc.s);
        const docks = sys ? ST.galaxy.dockables(sys) : [];
        if (!docks.length) return;
        const m = ST.missionsGen.packageFor(world, docks[0], rng, ST.ships.cargoFree(world.player, world));
        if (!m) return;
        v.lastOk = ST.missions.grant(world, m).ok;
        if (v.lastOk) touch(convo);
    }

    function applyPort(world, convo, e) {
        const v = convo.vars;
        const dock = ST.galaxy.dock(world.seed, convo.dock);
        if (!dock) return;
        if (e.forge) v.lastOk = ST.law.forge(world, dock, v.forgeKey || undefined).ok;
        else if (e.payFine) v.lastOk = ST.law.payFine(world, v.payKey).ok;
        else v.lastOk = ST.law.bribe(world, dock).ok;
        v.credits = world.player.credits;
    }

    function deedKeys(convo) {
        const v = convo.vars;
        const forKey = isMajor(v.owner) ? v.owner : (isMajor(v.npcFaction) ? v.npcFaction : null);
        const vs = isMajor(v.npcFaction) && v.npcFaction !== forKey ? v.npcFaction : null;
        return { forKey: forKey, vs: vs };
    }

    function apply(world, sim, convo, effect, rng) {
        const v = convo.vars;
        if (effect.pay !== undefined) {
            const n = amountOf(convo, effect.pay);
            if (n > 0 && ST.player.addCredits(world, -n, 'dialogue')) {
                if (!effect.quiet) pushRow(convo, { kind: 'credits', n: n });
                touch(convo);
            }
        } else if (effect.gain !== undefined) {
            ST.player.addCredits(world, Math.max(0, amountOf(convo, effect.gain)), 'dialogue');
            touch(convo);
        } else if (effect.give) applyGive(world, convo);
        else if (effect.buy) applyBuy(world, convo, effect.buy);
        else if (effect.take) applyTake(world, convo, effect.take);
        else if (effect.fuel !== undefined) applyFuel(world, convo, effect.fuel);
        else if (effect.remove) {
            if (ST.player.removeCargo(world, effect.remove, 1).qty > 0) {
                const row = {};
                row[effect.remove] = 1;
                pushRow(convo, { kind: 'cargo', dir: 'toPartner', cargo: row });
                touch(convo);
            }
        } else if (effect.rep !== undefined) {
            const key = repTarget(convo, effect.who);
            if (key) { ST.player.addRep(world, key, effect.rep); touch(convo); }
        } else if (effect.lawCrime) applyCrime(world, convo, effect);
        else if (effect.bribeMark) ST.law.markRoadsideBribe(world, v.lawKey);
        else if (effect.settle !== undefined) {
            ST.law.settle(world, v.lawKey, { mult: effect.settle, allowDebt: effect.debt === true, confiscate: true });
            touch(convo);
            refreshLaw(world, convo);
        } else if (effect.scan) applyScan(world, convo, rng);
        else if (effect.forge || effect.payFine || effect.bribePort) applyPort(world, convo, effect);
        else if (effect.rumour) applyRumour(world, convo);
        else if (effect.grant) applyGrant(world, convo, rng);
        else if (effect.out) pushRow(convo, substitute(effect.out, v, ''));
        else if (effect.deed) {
            const k = deedKeys(convo);
            if (k.forKey) ST.law.deed(world, effect.deed, k.forKey, k.vs);
        } else if (effect.news) {
            ST.events.pushNews(world, { kind: 'dlg.news', text: text('startrader.dlg.news.' + effect.news, { name: world.player.name, faction: v.ownerName || '' }), art: NEWS_ART[effect.news] || null });
        } else if (effect.log) ST.player.log(world, text('startrader.dlg.log.' + effect.log, textParams(world, convo, null)));
        else if (effect.flag) world.flags[effect.flag] = effect.value;
        else if (effect.stat) ST.player.record(world, effect.stat, 1);
        else if (effect.set) v[effect.set] = effect.value;
    }

    ST.dialogueVars = {
        COMMON: COMMON,
        build: build,
        buildPort: buildPort,
        drinkCost: drinkCost,
        apply: apply,
        strengthOf: strengthOf,
        trapChance: trapChance,
        textParams: textParams,
        paramOf: paramOf,
        entOf: entOf,
        playerEnt: playerEnt,
        pBluff: pBluffOf,
        pFlee: fleeChanceOf
    };
})(typeof window !== 'undefined' ? window : globalThis);
