/* StarTrader law: crimes, legal status, scans, bribes, forged papers, letters of marque and bounty claims. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    const STATUSES = Object.freeze(['clean', 'offender', 'wanted', 'fugitive']);
    const DEEDS = Object.freeze(['marque_kill', 'privateer_done', 'envoy_done']);
    const PRIZE = Object.freeze([600, 1500, 3500, 8000]);
    const CRIMES = deepFreeze({
        smuggling: { type: 'smuggling', witness: false, rep: -2 },
        scan_refusal: { type: 'scan_refusal', witness: false, rep: -4 },
        bribery: { type: 'bribery', witness: false, rep: -3 },
        forgery: { type: 'forgery', witness: false, rep: -10 },
        hot_goods: { type: 'hot_goods', witness: false, rep: -3 },
        assault: { type: 'assault', witness: true, rep: -8 },
        piracy: { type: 'piracy', witness: true, rep: -12 },
        murder: { type: 'murder', witness: true, rep: -20 },
        attack_police: { type: 'attack_police', witness: true, rep: -15 }
    });
    // heat a counted crime adds to the player's notoriety (the primary charge only; fades 1 per 10 days in decay)
    const HEAT = Object.freeze({ piracy: 4, murder: 3, attack_police: 3, assault: 1 });
    const EXEMPT = ['assault', 'piracy', 'murder'];
    const FUGITIVE_AT = 15000;
    const PERMIT_REP = 40;
    const RECORD_CAP = 1000000;
    const BRIBE_BASE = { anarchy: 0.95, pirate: 0.95, corporate: 0.60, monarchy: 0.45, commune: 0.25, democracy: 0.20, theocracy: 0.10, military: 0.05 };
    const STRICT = ['democracy', 'monarchy', 'theocracy', 'military', 'commune'];
    const MAJOR_RE = /^g(\d+)-f(\d+)$/;
    const ANY_KEY_RE = /^g(\d+)-([fc])(\d+)$/;
    const MARQUE_DAYS = 60;
    const FORGE_DAYS = 60;

    const govCache = new Map();
    const embargoCache = new Map();

    // ---- small helpers ------------------------------------------------------------------------

    function text(key, params) { return ST.util.text(key, params || {}); }
    function round10(x) { return Math.round(x / 10) * 10; }
    function round100(x) { return Math.round(x / 100) * 100; }
    function isMajor(key) { return typeof key === 'string' && MAJOR_RE.test(key); }
    function hasOwn(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
    function posInt(v) { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; }

    function legalMap(world) {
        const p = world.player;
        if (!p.legal || typeof p.legal !== 'object') p.legal = {};
        return p.legal;
    }

    function entry(world, key) {
        const legal = legalMap(world);
        if (!hasOwn(legal, key)) legal[key] = { fine: 0, bounty: 0, crimes: 0, last: world.day };
        return legal[key];
    }

    function factionName(world, key) {
        const f = key && ST.factions && typeof ST.factions.get === 'function' ? ST.factions.get(world.seed, key) : null;
        return f && f.name ? f.name : String(key || '');
    }

    function sizeOf(hullId) {
        const h = hullId ? ST.hulls.get(hullId) : null;
        return h && h.size ? h.size : 1;
    }

    function dockOf(world, d) {
        return typeof d === 'string' ? ST.galaxy.dock(world.seed, d) : d || null;
    }

    function gOf(key) {
        const m = typeof key === 'string' ? ANY_KEY_RE.exec(key) : null;
        return m ? Number(m[1]) : -1;
    }

    function diploFor(world, g) {
        if (g < 0) return null;
        if (world.diplo && world.diplo[g]) return world.diplo[g];
        // ST.world.diplo advances and stores the state; economy.diploOf would answer a war question from an unadvanced init state.
        if (ST.world && typeof ST.world.diplo === 'function' && world.diplo) return ST.world.diplo(world, g);
        return ST.economy && typeof ST.economy.diploOf === 'function' ? ST.economy.diploOf(world, g) : null;
    }

    function topDock(sys) {
        let best = null;
        for (let i = 0; i < sys.bodies.length; i++) {
            const d = sys.bodies[i].dock;
            if (d && (!best || d.pop > best.pop)) best = d;
        }
        return best;
    }

    function governmentOf(seed, systemId) {
        const key = seed + '|' + systemId;
        if (govCache.has(key)) return govCache.get(key);
        const p = ST.galaxy.parseId(systemId);
        const sys = p ? ST.galaxy.system(seed, p.g, p.s) : null;
        const best = sys ? topDock(sys) : null;
        const gov = best ? best.government : 'anarchy';
        if (govCache.size > 2048) govCache.clear();
        govCache.set(key, gov);
        return gov;
    }

    // ---- status and record --------------------------------------------------------------------

    function stateOf(fine, bounty) {
        if (bounty >= FUGITIVE_AT) return 'fugitive';
        if (bounty > 0) return 'wanted';
        return fine > 0 ? 'offender' : 'clean';
    }

    function status(world, key) {
        const e = isMajor(key) && world && world.player && world.player.legal ? world.player.legal[key] : null;
        if (!e || typeof e !== 'object') return { state: 'clean', fine: 0, bounty: 0, crimes: 0 };
        const fine = posInt(e.fine);
        const bounty = posInt(e.bounty);
        return { state: stateOf(fine, bounty), fine: fine, bounty: bounty, crimes: posInt(e.crimes) };
    }

    function record(world, key) {
        const e = world && world.player && world.player.legal && isMajor(key) ? world.player.legal[key] : null;
        if (!e || typeof e !== 'object') return { fine: 0, bounty: 0, crimes: 0, last: 0 };
        return { fine: posInt(e.fine), bounty: posInt(e.bounty), crimes: posInt(e.crimes), last: Number(e.last) || 0 };
    }

    function zero(world, key) {
        const e = world.player.legal && world.player.legal[key];
        if (!e) return;
        e.fine = 0;
        e.bounty = 0;
    }

    // ---- jurisdiction -------------------------------------------------------------------------

    function jurisdiction(world, systemId) {
        const id = systemId || 'g' + world.loc.g + '-s' + world.loc.s;
        const p = ST.galaxy.parseId(id);
        if (!p) return { factionKey: null, government: 'anarchy', security: 0 };
        const state = diploFor(world, p.g);
        const factionKey = state ? ST.diplomacy.ownerKey(world.seed, state, p.s) : null;
        let security = 0;
        if (state) security = ST.diplomacy.security(world.seed, state, p.s);
        else {
            const sys = ST.galaxy.system(world.seed, p.g, p.s);
            security = sys ? sys.security0 : 0;
        }
        return { factionKey: factionKey, government: governmentOf(world.seed, id), security: security };
    }

    // ---- crimes -------------------------------------------------------------------------------

    function crimeValues(type, value, sz) {
        const v = Math.max(0, Math.round(Number(value) || 0));
        switch (type) {
            case 'smuggling':
                return { fine: Math.max(250, 2 * v), bounty: v >= 20000 ? round10(0.5 * v) : 0, rep: -Math.min(10, 2 + Math.floor(v / 2500)) };
            case 'scan_refusal': return { fine: 600, bounty: 0, rep: -4 };
            case 'bribery': return { fine: 1000, bounty: 0, rep: -3 };
            case 'forgery': return { fine: 0, bounty: round10(1.5 * v) + 2000, rep: -10 };
            case 'hot_goods': return { fine: Math.max(100, round10(0.5 * v)), bounty: 0, rep: -3 };
            case 'assault': return { fine: 0, bounty: 800 * sz, rep: -8 };
            case 'piracy': return { fine: 0, bounty: 2000 + round10(0.25 * v), rep: -12 };
            case 'murder': return { fine: 0, bounty: 4000 * sz, rep: -20 };
            default: return { fine: 0, bounty: 3000, rep: -15 };
        }
    }

    function uncounted(world, key, type) {
        const prev = status(world, key).state;
        return { counted: false, factionKey: key, type: type, fine: 0, bounty: 0, prev: prev, state: prev, text: text('startrader.law.crime.' + type) };
    }

    function crime(world, key, type, opts) {
        const o = opts || {};
        const def = hasOwn(CRIMES, type) ? CRIMES[type] : null;
        if (!def || !isMajor(key)) return uncounted(world, key, type);
        if (def.witness && !(o.witnessed || o.victimSurvived)) return uncounted(world, key, type);
        const e = entry(world, key);
        const prev = status(world, key).state;
        const vals = crimeValues(type, o.value, sizeOf(o.victimHull));
        const mult = typeof o.mult === 'number' && o.mult > 0 ? o.mult : 1;
        const repeat = 1 + 0.1 * Math.min(posInt(e.crimes), 10);
        const fine = Math.round(vals.fine * mult);
        const bounty = Math.round(vals.bounty * repeat * mult);
        let charged = false;
        if (o.paid === true && fine > 0) charged = ST.player.addCredits(world, -fine, 'fine', { overdraft: 'debt' }) === true;
        if (!charged) e.fine = Math.min(RECORD_CAP, posInt(e.fine) + fine);
        e.bounty = Math.min(RECORD_CAP, posInt(e.bounty) + bounty);
        e.crimes = posInt(e.crimes) + 1;
        e.last = world.day;
        if (mult >= 1 && hasOwn(HEAT, type)) ST.player.addHeat(world, HEAT[type]);
        ST.player.addRep(world, key, vals.rep);
        const state = status(world, key).state;
        const name = factionName(world, key);
        const logText = text('startrader.law.log.crime', { crime: text('startrader.law.crime.' + type), faction: name, fine: { cr: fine }, bounty: { cr: bounty } });
        ST.player.log(world, logText);
        if (prev !== 'fugitive' && state === 'fugitive' && ST.events && typeof ST.events.pushNews === 'function') {
            ST.events.pushNews(world, { kind: 'law.fugitive', text: text('startrader.law.news.fugitive', { name: world.player.name, faction: name }), art: 'police' });
        }
        if (world.player.marque && hasOwn(world.player.marque, key)) {
            delete world.player.marque[key];
            ST.player.log(world, text('startrader.law.log.marque_revoked', { faction: name }));
        }
        return { counted: true, factionKey: key, type: type, fine: fine, bounty: bounty, prev: prev, state: state, text: logText };
    }

    function chargedFactions(world, ev) {
        const out = [];
        const vf = isMajor(ev.victimFaction) ? ev.victimFaction : null;
        if (ev.victimFaction && !vf) return out;
        if (ev.victimRole === 'police' || ev.victimRole === 'navy') {
            if (vf) out.push({ key: vf, mult: 1 });
            return out;
        }
        const jur = jurisdiction(world);
        if (isMajor(jur.factionKey)) out.push({ key: jur.factionKey, mult: 1 });
        if (vf && vf !== jur.factionKey) out.push({ key: vf, mult: 0.5 });
        return out;
    }

    function onCrimeEvent(world, ev) {
        const results = [];
        if (!ev || !hasOwn(CRIMES, ev.crime)) return results;
        chargedFactions(world, ev).forEach(function (c) {
            if (EXEMPT.indexOf(ev.crime) >= 0 && hasMarque(world, c.key, ev.victimFaction)) return;
            results.push(crime(world, c.key, ev.crime, {
                witnessed: !!ev.witnessed, victimSurvived: !!ev.victimSurvived, value: ev.value,
                victimHull: ev.victimHull || null, victimFaction: ev.victimFaction || null, mult: c.mult
            }));
        });
        return results;
    }

    function onKillEvent(world, ev) {
        if (ev.byPlayer !== true) return [];
        const sz = ST.util.clamp(Math.round(Number(ev.size) || 1), 1, 4);
        ST.player.record(world, 'kills', 1);
        if (isMajor(ev.faction)) ST.player.addRep(world, ev.faction, -2 * sz);
        else if (typeof ev.faction === 'string' && ANY_KEY_RE.test(ev.faction)) ST.player.addRep(world, ev.faction, -3 * sz);
        if (posInt(ev.bounty) > 0) {
            const jur = jurisdiction(world);
            addBountyClaim(world, jur.factionKey || 'any', ev.bounty);
            ST.player.record(world, 'bounties', 1);
            ST.player.log(world, text('startrader.law.log.bounty_earned', { amount: { cr: posInt(ev.bounty) }, faction: jur.factionKey ? factionName(world, jur.factionKey) : '' }));
        }
        const marque = world.player.marque || {};
        const issuers = Object.keys(marque).sort();
        for (let i = 0; i < issuers.length; i++) {
            if (!hasMarque(world, issuers[i], ev.faction)) continue;
            addBountyClaim(world, issuers[i], PRIZE[sz - 1]);
            ST.player.addRep(world, issuers[i], 1);
            deed(world, 'marque_kill', issuers[i], ev.faction);
            break;
        }
        return [];
    }

    function onSimEvent(world, ev) {
        if (!ev || typeof ev !== 'object') return [];
        if (ev.type === 'crime') return onCrimeEvent(world, ev);
        if (ev.type === 'kill') return onKillEvent(world, ev);
        return [];
    }

    // ---- paying -------------------------------------------------------------------------------

    function officeOf(world) {
        const dock = world.loc.dock ? ST.galaxy.dock(world.seed, world.loc.dock) : null;
        if (!dock) return { reason: 'deny.not_docked' };
        if (!dock.services || !dock.services.admin) return { reason: 'deny.no_admin' };
        const owner = jurisdiction(world, dock.systemId).factionKey;
        if (!owner) return { reason: 'deny.no_office' };
        return { dock: dock, owner: isMajor(owner) ? owner : null };
    }

    function payFine(world, key) {
        const off = officeOf(world);
        if (off.reason) return { ok: false, paid: 0, reason: text('startrader.law.' + off.reason) };
        const st = status(world, key);
        if (st.state === 'fugitive') return { ok: false, paid: 0, reason: text('startrader.law.deny.fugitive_pay') };
        if (st.fine <= 0 && st.bounty <= 0) return { ok: false, paid: 0, reason: text('startrader.law.deny.nothing') };
        let amount = st.fine + (st.state === 'wanted' ? round10(1.25 * st.bounty) : 0);
        if (off.owner !== key) amount = round10(amount * 1.1);
        if (world.player.credits < amount) return { ok: false, paid: 0, reason: text('startrader.law.deny.no_credits') };
        if (!ST.player.addCredits(world, -amount, 'fine')) return { ok: false, paid: 0, reason: text('startrader.law.deny.no_credits') };
        zero(world, key);
        ST.player.addRep(world, key, 1);
        ST.player.log(world, text('startrader.law.log.fine_paid', { faction: factionName(world, key), amount: { cr: amount } }));
        return { ok: true, paid: amount, reason: null };
    }

    function settle(world, key, opts) {
        const o = opts || {};
        const mult = typeof o.mult === 'number' && o.mult > 0 ? o.mult : 1;
        const st = status(world, key);
        const paid = round10(mult * (st.fine + st.bounty));
        const debt0 = world.player.debt;
        if (paid > 0) {
            if (!o.allowDebt && world.player.credits < paid) return { ok: false, paid: 0, debt: 0, confiscated: {} };
            const done = o.allowDebt ? ST.player.addCredits(world, -paid, 'surrender', { overdraft: 'debt' }) : ST.player.addCredits(world, -paid, 'surrender');
            if (!done) return { ok: false, paid: 0, debt: 0, confiscated: {} };
        }
        const confiscated = o.confiscate === false ? {} : confiscateAll(world);
        if (isMajor(key)) {
            zero(world, key);
            ST.player.addRep(world, key, 2);
            ST.player.log(world, text('startrader.law.log.surrendered', { faction: factionName(world, key), amount: { cr: paid } }));
        }
        return { ok: true, paid: paid, debt: Math.max(0, world.player.debt - debt0), confiscated: confiscated };
    }

    function confiscateAll(world) {
        const jur = jurisdiction(world);
        const table = forbidden(world, jur.factionKey, jur.government);
        const out = {};
        Object.keys(world.player.cargo).forEach(function (cid) {
            const e = world.player.cargo[cid];
            if (!e) return;
            let n = 0;
            if (table[cid]) n = ST.player.removeCargo(world, cid, e.qty).qty;
            else if (e.hot > 0) n = ST.player.removeCargo(world, cid, e.hot, { prefer: 'hot' }).qty;
            if (n > 0) out[cid] = n;
        });
        return out;
    }

    // ---- bribes -------------------------------------------------------------------------------

    function bribeChance(government, state, security) {
        const base = hasOwn(BRIBE_BASE, government) ? BRIBE_BASE[government] : 0.2;
        const p = base - 0.08 * Math.max(0, security - 2) - (state === 'wanted' ? 0.15 : 0) - (state === 'fugitive' ? 0.35 : 0);
        return ST.util.clamp(p, 0.02, 0.97);
    }

    // One cost rule for office and roadside bribes: a wanted captain pays 0.4 x bounty, a captain carrying contraband
    // (value cv) 0.4 x (cv + fine) but at least 250, an offender without contraband 0.6 x fine but at least 200.
    function bribeCost(world, key, contrabandValue) {
        const st = status(world, key);
        const cv = Math.max(0, Number(contrabandValue) || 0);
        if (st.state === 'wanted') return round10(0.4 * st.bounty);
        if (cv > 0) return Math.max(250, round10(0.4 * (cv + st.fine)));
        return st.state === 'offender' ? Math.max(200, round10(0.6 * st.fine)) : 0;
    }

    // Roadside (scan) bribe rules: offender, wanted up to a bounty of 10 000, or a clean captain carrying contraband;
    // one attempt per faction and 5-day period. -> { eligible, free, ok, cost, reason: null | 'not_eligible' | 'once' }
    function roadsideBribe(world, key, contrabandValue) {
        const st = status(world, key);
        const cv = Math.max(0, Number(contrabandValue) || 0);
        const eligible = isMajor(key) && (st.state === 'offender' || (st.state === 'wanted' && st.bounty <= 10000) || (st.state === 'clean' && cv > 0));
        const free = world.flags['bribe.scan.' + key] !== Math.floor(world.day / 5);
        const cost = eligible ? bribeCost(world, key, cv) : 0;
        return { eligible: eligible, free: free, ok: eligible && free, cost: cost, reason: !eligible ? 'not_eligible' : (free ? null : 'once') };
    }

    function markRoadsideBribe(world, key) {
        if (key) world.flags['bribe.scan.' + key] = Math.floor(world.day / 5);
    }

    function bribe(world, dockArg, opts) {
        const dock = dockOf(world, dockArg);
        const none = function (reason) { return { ok: false, cost: 0, chance: 0, text: text('startrader.law.' + reason), reason: text('startrader.law.' + reason) }; };
        if (!dock || world.loc.dock !== dock.id) return none('deny.not_docked');
        if (!dock.services || !dock.services.admin) return none('deny.no_admin');
        const jur = jurisdiction(world, dock.systemId);
        const key = (opts && opts.factionKey) || jur.factionKey;
        const st = status(world, key);
        if (!isMajor(key) || !(st.state === 'offender' || (st.state === 'wanted' && st.bounty <= 10000))) return none('deny.not_eligible');
        const window = Math.floor(world.day / 5);
        const flag = 'bribe.' + dock.id;
        if (world.flags[flag] === window) return none('deny.once');
        const cost = bribeCost(world, key, 0);
        if (world.player.credits < cost) return none('deny.no_credits');
        world.flags[flag] = window;
        const chance = bribeChance(jur.government, st.state, jur.security);
        if (!ST.rng.stream(world.seed, 'bribe', dock.id, window).chance(chance)) {
            crime(world, key, 'bribery', {});
            const failText = text('startrader.law.result.bribe_fail');
            return { ok: false, cost: 0, chance: chance, text: failText, reason: failText };
        }
        ST.player.addCredits(world, -cost, 'bribe');
        const e = entry(world, key);
        if (st.state === 'offender') e.fine = 0;
        else e.bounty = round10(e.bounty / 2);
        ST.player.log(world, text('startrader.law.log.bribed', { faction: factionName(world, key), amount: { cr: cost } }));
        return { ok: true, cost: cost, chance: chance, text: text('startrader.law.result.bribe_ok', { amount: { cr: cost } }), reason: null };
    }

    // ---- forged papers ------------------------------------------------------------------------

    function forgeKeyFor(world, dock) {
        const g = ST.galaxy.parseId(dock.id);
        const owner = jurisdiction(world, dock.systemId).factionKey;
        const list = ST.factions.list(world.seed, g.g).filter(function (f) { return f.kind === 'major' && f.key !== owner; });
        let best = null;
        let bestSt = null;
        list.forEach(function (f) {
            const st = status(world, f.key);
            if (st.state === 'clean') return;
            if (!best || st.bounty > bestSt.bounty || (st.bounty === bestSt.bounty && st.fine > bestSt.fine)) {
                best = f.key;
                bestSt = st;
            }
        });
        return best;
    }

    function forgeQuote(world, dockArg, factionKey) {
        const dock = dockOf(world, dockArg);
        const none = { available: false, cost: 0, factionKey: null };
        if (!dock) return none;
        const jur = jurisdiction(world, dock.systemId);
        // The admin screen passes the dock's own owner; papers are never forged against the owner, so that key means "the default".
        const key = factionKey && factionKey !== jur.factionKey ? factionKey : forgeKeyFor(world, dock);
        if (!key) return none;
        const shady = (dock.services && dock.services.blackMarket) || dock.government === 'anarchy' || dock.government === 'pirate';
        const st = status(world, key);
        if (!shady || !isMajor(key) || key === jur.factionKey || st.state === 'clean') return { available: false, cost: 0, factionKey: key };
        return { available: true, cost: round10(1500 + st.fine + 0.7 * st.bounty), factionKey: key };
    }

    function forge(world, dockArg, factionKey) {
        const dock = dockOf(world, dockArg);
        const bad = function (reason) { return { ok: false, cost: 0, text: text('startrader.law.' + reason), reason: text('startrader.law.' + reason) }; };
        if (!dock || world.loc.dock !== dock.id) return bad('deny.not_docked');
        const q = forgeQuote(world, dock, factionKey);
        if (!q.available) return bad('deny.unavailable');
        if (world.player.credits < q.cost) return bad('deny.no_credits');
        const key = q.factionKey;
        const st = status(world, key);
        ST.player.addCredits(world, -q.cost, 'forge');
        world.flags['forged.' + key] = st.bounty;
        world.flags['forgedDay.' + key] = world.day;
        zero(world, key);
        ST.player.log(world, text('startrader.law.log.forged', { faction: factionName(world, key), amount: { cr: q.cost } }));
        return { ok: true, cost: q.cost, text: text('startrader.law.result.forged', { faction: factionName(world, key) }), reason: null };
    }

    // ---- docking ------------------------------------------------------------------------------

    // Wartime refusals of a major faction's port: a marque against the owner, or friendship with the owner's enemy.
    function wartimeDeny(world, owner) {
        const m = MAJOR_RE.exec(owner || '');
        if (!m) return null;
        const marque = world.player && world.player.marque ? world.player.marque : {};
        const held = Object.keys(marque).some(function (k) { return hasMarque(world, k, owner); });
        if (held) {
            let left = 1;
            Object.keys(marque).forEach(function (k) { if (hasMarque(world, k, owner)) left = Math.max(left, Math.ceil(marque[k].until - world.day)); });
            return text('startrader.law.deny.marque', { faction: factionName(world, owner), days: left });
        }
        const state = diploFor(world, Number(m[1]));
        if (!state || !ST.diplomacy) return null;
        if (ST.player.rep(world, owner) >= 20) return null;
        const g = Number(m[1]);
        let enemyKey = '';
        ST.diplomacy.enemiesOf(state, Number(m[2])).forEach(function (idx) {
            if (!enemyKey && ST.player.rep(world, 'g' + g + '-f' + idx) >= 60) enemyKey = 'g' + g + '-f' + idx;
        });
        const friend = enemyKey !== '';
        return friend ? text('startrader.law.deny.enemy_friend', { faction: factionName(world, owner), enemy: factionName(world, enemyKey) }) : null;
    }

    function canDock(world, dockArg) {
        const dock = dockOf(world, dockArg);
        if (!dock) return { ok: true, reason: null, warn: null };
        const jur = jurisdiction(world, dock.systemId);
        const owner = jur.factionKey;
        const gov = dock.government;
        const P = ST.player;
        if (gov === 'pirate') {
            if (P.rep(world, dock.clan) >= -30) return { ok: true, reason: null, warn: null };
            return { ok: false, reason: text('startrader.law.deny.clan', { faction: factionName(world, dock.clan) }), warn: null };
        }
        if (gov === 'anarchy') {
            if (owner && P.rep(world, owner) <= -80) return { ok: false, reason: text('startrader.law.deny.hostile', { faction: factionName(world, owner) }), warn: null };
            return { ok: true, reason: null, warn: null };
        }
        if (!owner) return { ok: true, reason: null, warn: null };
        const st = status(world, owner);
        const name = factionName(world, owner);
        if (st.state === 'fugitive') return { ok: false, reason: text('startrader.law.deny.fugitive', { faction: name, bounty: { cr: st.bounty } }), warn: null };
        if (P.rep(world, owner) <= -50) return { ok: false, reason: text('startrader.law.deny.hostile', { faction: name }), warn: null };
        const warReason = wartimeDeny(world, owner);
        if (warReason) return { ok: false, reason: warReason, warn: null };
        if (st.state === 'wanted') {
            if (jur.security >= 3) return { ok: false, reason: text('startrader.law.deny.wanted', { faction: name, bounty: { cr: st.bounty } }), warn: null };
            return { ok: true, reason: null, warn: text('startrader.law.warn.wanted', { faction: name, bounty: { cr: st.bounty } }) };
        }
        if (st.state === 'offender') return { ok: true, reason: null, warn: text('startrader.law.warn.fine', { faction: name, fine: { cr: st.fine } }) };
        return { ok: true, reason: null, warn: null };
    }

    // ---- contraband and scans -----------------------------------------------------------------

    function capitalEconomy(seed, enemyKey) {
        const f = ST.factions.get(seed, enemyKey);
        const d = f && f.capitalDock ? ST.galaxy.dock(seed, f.capitalDock) : null;
        return d ? d.economy : null;
    }

    function embargoGoods(world, key, enemies) {
        const cacheKey = world.seed + '|' + key + '|' + enemies.join(',');
        if (embargoCache.has(cacheKey)) return embargoCache.get(cacheKey);
        const out = [];
        const g = gOf(key);
        enemies.forEach(function (idx) {
            const eco = capitalEconomy(world.seed, 'g' + g + '-f' + idx);
            if (!eco) return;
            const ranked = ST.goods.LIST.map(function (c, i) { return { id: c.id, w: (c.prod && c.prod[eco]) || 0, i: i, legal: c.legal }; })
                .filter(function (c) { return c.legal === 'legal'; })
                .sort(function (a, b) { return b.w - a.w || a.i - b.i; });
            out.push(ranked[0].id, ranked[1].id);
        });
        if (embargoCache.size > 512) embargoCache.clear();
        embargoCache.set(cacheKey, out);
        return out;
    }

    function contraband(world, key, government) {
        const out = {};
        const gov = government;
        const lawless = gov === 'anarchy' || gov === 'pirate';
        let corporateStrict = false;
        if (gov === 'corporate' && isMajor(key)) {
            const f = ST.factions.get(world.seed, key);
            corporateStrict = !!f && f.ethos.law >= 0.75;
        }
        ST.goods.LIST.forEach(function (c) {
            if (c.legal === 'illegal' && !lawless) out[c.id] = 'illegal';
            else if (c.legal === 'restricted' && (STRICT.indexOf(gov) >= 0 || corporateStrict)) out[c.id] = 'restricted';
        });
        if (gov === 'theocracy') {
            out.spirits = 'illegal';
            out.ai_cores = 'illegal';
        }
        if (isMajor(key) && !lawless) {
            const state = diploFor(world, gOf(key));
            if (state) {
                const idx = Number(MAJOR_RE.exec(key)[2]);
                embargoGoods(world, key, ST.diplomacy.enemiesOf(state, idx)).forEach(function (id) {
                    if (!out[id]) out[id] = 'embargo';
                });
            }
        }
        return out;
    }

    // A permit for restricted goods: standing of PERMIT_REP or more with the ruling major faction (false without a player).
    function permitted(world, key) {
        const r = world && world.player && world.player.rep && isMajor(key) ? world.player.rep[key] : null;
        return typeof r === 'number' && r >= PERMIT_REP;
    }

    // What is forbidden for the player: the contraband table without the restricted goods a permit covers.
    function forbidden(world, key, government) {
        const table = contraband(world, key, government);
        if (!permitted(world, key)) return table;
        const out = {};
        Object.keys(table).forEach(function (cid) { if (table[cid] !== 'restricted') out[cid] = table[cid]; });
        return out;
    }

    // Whether the hold carries goods of the table; with onlyIllegal the merely restricted goods do not count.
    function holdsContraband(world, table, onlyIllegal) {
        return Object.keys(world.player.cargo).some(function (cid) {
            return table[cid] && (!onlyIllegal || table[cid] === 'illegal' || table[cid] === 'embargo') && world.player.cargo[cid].qty > 0;
        });
    }

    // True when the hold carries goods the owner of the current system bans outright (the patrol's cargo scanner reads the mass).
    function carriesContraband(world, key) {
        const jur = jurisdiction(world);
        return holdsContraband(world, contraband(world, key, jur.government), true);
    }

    function scanChance(world, key, security) {
        const st = status(world, key);
        if (st.state === 'wanted' || st.state === 'fugitive') return 1;
        let p = 0.15 + 0.08 * security + (st.state === 'offender' ? 0.2 : 0) + (st.crimes >= 3 ? 0.1 : 0) + ST.player.notoriety(world) / 250;
        if (security >= 1) {
            // a patrol looks harder at a ship that rides low and heavy with forbidden goods, most of all in well policed space
            const jur = jurisdiction(world);
            if (holdsContraband(world, contraband(world, key, jur.government), true)) p += security >= 4 ? 0.4 : 0.3;
        }
        return Math.min(0.9, p);
    }

    function allocateHidden(world, table, bad) {
        const cargo = world.player.cargo;
        let room = ST.ships.stats(world.player.ship).hidden;
        const hidden = {};
        const base = function (id) { return ST.goods.get(id).base; };
        bad.slice().sort(function (a, b) { return base(b) - base(a); }).forEach(function (cid) {
            const n = Math.min(room, cargo[cid].qty);
            if (n > 0) hidden[cid] = n;
            room -= n;
        });
        const hotHidden = {};
        Object.keys(cargo).filter(function (cid) { return !table[cid] && cargo[cid].hot > 0; })
            .sort(function (a, b) { return base(b) - base(a); }).forEach(function (cid) {
                const n = Math.min(room, cargo[cid].hot);
                if (n > 0) hotHidden[cid] = n;
                room -= n;
            });
        return { hidden: hidden, hotHidden: hotHidden };
    }

    function scan(world, key, government, rng, opts) {
        const o = opts || {};
        const res = { outcome: 'clean', found: {}, hot: {}, hiddenSafe: {}, value: 0, fine: 0, bigBounty: 0, forged: false };
        const security = typeof o.security === 'number' ? o.security : jurisdiction(world).security;
        if (hasOwn(world.flags, 'forged.' + key) && rng.chance(0.15)) {
            res.outcome = 'forged';
            res.forged = true;
            return res;
        }
        const st = status(world, key);
        const table = forbidden(world, key, government);
        const cargo = world.player.cargo;
        const bad = ST.goods.LIST.map(function (c) { return c.id; }).filter(function (cid) { return table[cid] && cargo[cid] && cargo[cid].qty > 0; });
        const alloc = allocateHidden(world, table, bad);
        let stash = false;
        if (Object.keys(alloc.hidden).length > 0) {
            const pH = ST.util.clamp(0.10 + 0.06 * security + (st.state === 'wanted' ? 0.15 : 0) + (st.crimes >= 3 ? 0.10 : 0), 0.05, 0.60);
            stash = rng.chance(pH);
        }
        bad.forEach(function (cid) {
            const hid = alloc.hidden[cid] || 0;
            const visible = cargo[cid].qty - hid + (stash ? hid : 0);
            const kept = stash ? 0 : hid;
            if (visible > 0 && rng.chance(0.95)) res.found[cid] = visible;
            else if (visible > 0) res.hiddenSafe[cid] = visible;
            if (kept > 0) res.hiddenSafe[cid] = (res.hiddenSafe[cid] || 0) + kept;
        });
        Object.keys(cargo).sort(function (a, b) { return ST.goods.LIST.indexOf(ST.goods.get(a)) - ST.goods.LIST.indexOf(ST.goods.get(b)); })
            .forEach(function (cid) {
                if (table[cid] || !(cargo[cid].hot > 0)) return;
                const visible = cargo[cid].hot - (stash ? 0 : alloc.hotHidden[cid] || 0);
                if (visible > 0 && rng.chance(0.5)) res.hot[cid] = visible;
            });
        let value = 0;
        Object.keys(res.found).forEach(function (cid) { value += res.found[cid] * ST.goods.get(cid).base; });
        res.value = value;
        res.fine = value > 0 ? Math.max(250, 2 * value) : 0;
        res.bigBounty = value >= 20000 ? round10(0.5 * value) : 0;
        if (Object.keys(res.found).length > 0) res.outcome = 'found';
        else if (Object.keys(res.hiddenSafe).length > 0) res.outcome = 'hidden';
        return res;
    }

    // ---- decay --------------------------------------------------------------------------------

    function decayEntry(world, key, e, dd) {
        // a bounty shrinks once per ten quiet days (dd steps by one per call)
        const quiet = Math.floor(dd - e.last);
        if (quiet >= 10 && quiet % 10 === 0 && e.bounty > 0) e.bounty = Math.max(0, e.bounty - Math.max(25, Math.round(0.02 * e.bounty)));
        if (dd - e.last >= 45 && e.fine > 0) {
            e.bounty += round10(1.5 * e.fine);
            e.fine = 0;
            e.last = dd;
            ST.player.log(world, text('startrader.law.log.fine_escalated', { faction: factionName(world, key) }));
        }
        return !(e.fine === 0 && e.bounty === 0 && dd - e.last >= 30);
    }

    function pruneFlags(world) {
        const flags = world.flags;
        const window = Math.floor(world.day / 5);
        Object.keys(flags).forEach(function (name) {
            if (name.indexOf('forgedDay.') === 0 && world.day - Number(flags[name]) > FORGE_DAYS) {
                delete flags[name];
                delete flags['forged.' + name.slice(10)];
            } else if (name.indexOf('bribe.') === 0 && Number(flags[name]) < window - 1) delete flags[name];
            // Short-lived families only matter on the day they were written (rumour.<dock> "day:count", stsim.pk.<system> day*100+count).
            else if (name.indexOf('rumour.') === 0 && Number(String(flags[name]).split(':')[0]) < Math.floor(world.day)) delete flags[name];
            else if (name.indexOf('stsim.pk.') === 0 && Math.floor(Number(flags[name]) / 100) < Math.floor(world.day)) delete flags[name];
            // salvage.<system> = 5-day window of the last wreck looted there; tip.<dock>.<good> = day * 2 + side (kept 10 days, as events.noteTip does)
            else if (name.indexOf('salvage.') === 0 && Number(flags[name]) < window) delete flags[name];
            // mine.<system> = 5-day window * 16384 + bits of the cracked rocks; dice.<dock> = day * 100 + games played there
            else if (name.indexOf('mine.') === 0 && Math.floor(Number(flags[name]) / 16384) < window) delete flags[name];
            else if (name.indexOf('dice.') === 0 && Math.floor(Number(flags[name]) / 100) < Math.floor(world.day)) delete flags[name];
            else if (name.indexOf('tip.') === 0 && Math.floor(Number(flags[name]) / 2) < Math.floor(world.day) - 10) delete flags[name];
        });
    }

    function decay(world, days) {
        const total = (Number(world.flags.lawDecayCarry) || 0) + Math.max(0, Number(days) || 0);
        const n = Math.min(365, Math.floor(total));
        world.flags.lawDecayCarry = ST.util.round(total - n, 4);
        const legal = legalMap(world);
        for (let i = 1; i <= n; i++) {
            const dd = world.day - n + i;
            if (Math.floor(dd) % 10 === 0 && ST.player.heat(world) > 0) ST.player.addHeat(world, -1);
            Object.keys(legal).forEach(function (key) {
                const e = legal[key];
                if (!e || typeof e !== 'object') { delete legal[key]; return; }
                if (!decayEntry(world, key, e, dd)) delete legal[key];
            });
        }
        const marque = world.player.marque || {};
        Object.keys(marque).forEach(function (key) {
            if (!(marque[key] && marque[key].until > world.day)) {
                delete marque[key];
                ST.player.log(world, text('startrader.law.log.marque_expired', { faction: factionName(world, key) }));
            }
        });
        pruneFlags(world);
    }

    // ---- letters of marque --------------------------------------------------------------------

    function hasMarque(world, issuerKey, victimKey) {
        const m = world.player && world.player.marque ? world.player.marque[issuerKey] : null;
        if (!m || !victimKey || m.vs !== victimKey || !(m.until > world.day)) return false;
        const state = diploFor(world, gOf(issuerKey));
        return !!state && ST.diplomacy.atWar(state, issuerKey, victimKey);
    }

    function marqueQuote(world, dockArg, vsKey) {
        const dock = dockOf(world, dockArg);
        const bad = function (reason, price) { return { ok: false, price: price || 0, reason: text('startrader.law.' + reason) }; };
        if (!dock || world.loc.dock !== dock.id) return bad('deny.not_docked');
        if (!dock.services || !dock.services.admin) return bad('deny.no_admin');
        const owner = jurisdiction(world, dock.systemId).factionKey;
        if (!isMajor(owner)) return bad('deny.no_office');
        const price = Math.max(2000, round100(5000 - 30 * ST.player.rep(world, owner)));
        const state = diploFor(world, gOf(owner));
        if (!isMajor(vsKey) || vsKey === owner || !state || !ST.diplomacy.atWar(state, owner, vsKey)) return bad('deny.not_at_war', price);
        if (ST.player.rep(world, owner) < 20) return bad('deny.rep', price);
        if (status(world, owner).state !== 'clean') return bad('deny.not_clean', price);
        const held = world.player.marque && world.player.marque[owner];
        const running = ST.missions && typeof ST.missions.active === 'function' ? ST.missions.active(world) : [];
        if (held && running.some(function (m) { return m.type === 'privateer' && m.faction === owner && m.data && m.data.marqueGranted === true; })) return bad('deny.contract_marque', price);
        if (world.player.credits < price) return bad('deny.no_credits', price);
        return { ok: true, price: price, reason: null };
    }

    function buyMarque(world, dockArg, vsKey) {
        const q = marqueQuote(world, dockArg, vsKey);
        if (!q.ok) return q;
        const owner = jurisdiction(world, dockOf(world, dockArg).systemId).factionKey;
        ST.player.addCredits(world, -q.price, 'marque');
        if (!world.player.marque) world.player.marque = {};
        world.player.marque[owner] = { vs: vsKey, until: world.day + MARQUE_DAYS };
        ST.player.log(world, text('startrader.law.log.marque_bought', { faction: factionName(world, owner), target: factionName(world, vsKey), amount: { cr: q.price } }));
        return { ok: true, price: q.price, reason: null };
    }

    // ---- bounty claims ------------------------------------------------------------------------

    function addBountyClaim(world, key, amount) {
        const n = posInt(amount);
        if (!(key === 'any' || (typeof key === 'string' && ANY_KEY_RE.test(key))) || n <= 0) return 0;
        if (!world.player.claims || typeof world.player.claims !== 'object') world.player.claims = {};
        const claims = world.player.claims;
        claims[key] = Math.min(RECORD_CAP * 10, posInt(claims[key]) + n);
        return claims[key];
    }

    // Combat rank pays on claims: +5 % per rank index, at most +45 %.
    function bountyBonus(world) {
        const r = ST.player && typeof ST.player.ranks === 'function' ? ST.player.ranks(world) : null;
        const idx = r && r.combat ? Number(r.combat.index) || 0 : 0;
        return ST.util.clamp(5 * Math.floor(idx), 0, 45);
    }

    // What claimBounties would pay at this dock right now (the dock owner's claim and the 'any' claim, with the combat rank bonus);
    // 0 when it would refuse (not docked here, no admin office, wanted with the owner).
    function payableClaims(world, dockArg) {
        const dock = world && world.player ? dockOf(world, dockArg) : null;
        if (!dock || !world.loc || world.loc.dock !== dock.id || !dock.services || !dock.services.admin) return 0;
        const owner = jurisdiction(world, dock.systemId).factionKey;
        if (owner && (status(world, owner).state === 'wanted' || status(world, owner).state === 'fugitive')) return 0;
        const claims = world.player.claims || {};
        let paid = 0;
        [owner, 'any'].forEach(function (k) { if (k && posInt(claims[k]) > 0) paid += posInt(claims[k]); });
        const bonus = bountyBonus(world);
        return paid > 0 && bonus > 0 ? paid + round10(paid * bonus / 100) : paid;
    }

    function claimBounties(world, dockArg) {
        const dock = dockOf(world, dockArg);
        const bad = function (reason) { return { ok: false, paid: 0, count: 0, reason: text('startrader.law.' + reason) }; };
        if (!dock || world.loc.dock !== dock.id) return bad('deny.not_docked');
        if (!dock.services || !dock.services.admin) return bad('deny.no_admin');
        const owner = jurisdiction(world, dock.systemId).factionKey;
        if (owner && (status(world, owner).state === 'wanted' || status(world, owner).state === 'fugitive')) return bad('deny.claim_wanted');
        const claims = world.player.claims || {};
        let paid = 0;
        let count = 0;
        [owner, 'any'].forEach(function (k) {
            if (k && posInt(claims[k]) > 0) {
                paid += posInt(claims[k]);
                count += 1;
                delete claims[k];
            }
        });
        if (paid <= 0) return bad('deny.nothing');
        const bonus = bountyBonus(world);
        const extra = bonus > 0 ? round10(paid * bonus / 100) : 0;
        paid += extra;
        ST.player.addCredits(world, paid, 'bounty');
        ST.player.log(world, text(extra > 0 ? 'startrader.law.log.claims_paid_bonus' : 'startrader.law.log.claims_paid',
            { amount: { cr: paid }, faction: owner ? factionName(world, owner) : '', bonus: bonus }));
        if (paid >= 10000 && ST.events && typeof ST.events.pushNews === 'function') {
            ST.events.pushNews(world, { kind: 'law.bounty_paid', text: text('startrader.law.news.bounty_paid', { name: world.player.name, amount: { cr: paid } }), art: 'police' });
        }
        return { ok: true, paid: paid, count: count, bonus: bonus, reason: null };
    }

    function npcBounty(rng, role, hullId) {
        if (role !== 'pirate') return 0;
        const table = [500, 1400, 3500, 8000];
        const base = table[ST.util.clamp(sizeOf(hullId), 1, 4) - 1];
        return Math.round(base * rng.range(0.8, 1.5) / 50) * 50;
    }

    // ---- diplomacy adapter --------------------------------------------------------------------

    function deed(world, kind, forKey, vsKey) {
        if (DEEDS.indexOf(kind) < 0 || !isMajor(forKey)) return;
        if (!ST.diplomacy || typeof ST.diplomacy.deed !== 'function') return;
        const state = diploFor(world, gOf(forKey));
        if (!state) return;
        ST.diplomacy.deed(state, kind, forKey, isMajor(vsKey) ? vsKey : null);
    }

    ST.law = {
        CRIMES: CRIMES,
        STATUSES: STATUSES,
        DEEDS: DEEDS,
        PRIZE: PRIZE,
        status: status,
        record: record,
        crime: crime,
        onSimEvent: onSimEvent,
        jurisdiction: jurisdiction,
        payFine: payFine,
        settle: settle,
        bribeChance: bribeChance,
        bribe: bribe,
        bribeCost: bribeCost,
        roadsideBribe: roadsideBribe,
        markRoadsideBribe: markRoadsideBribe,
        bountyBonus: bountyBonus,
        forge: forge,
        forgeQuote: forgeQuote,
        canDock: canDock,
        contraband: contraband,
        PERMIT_REP: PERMIT_REP,
        FUGITIVE_AT: FUGITIVE_AT,
        permitted: permitted,
        forbidden: forbidden,
        scanChance: scanChance,
        carriesContraband: carriesContraband,
        scan: scan,
        decay: decay,
        hasMarque: hasMarque,
        marqueQuote: marqueQuote,
        buyMarque: buyMarque,
        claimBounties: claimBounties,
        payableClaims: payableClaims,
        addBountyClaim: addBountyClaim,
        npcBounty: npcBounty,
        deed: deed
    };
})(typeof window !== 'undefined' ? window : globalThis);
