/* StarTrader npc: persistent dock merchants, port staff, sim captains, flavoured text lines and merchant mood. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const CACHE_MAX = 256;
    const cache = new Map();

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    const K = deepFreeze({ MOOD_DECAY: 0.85, VARIANTS: { greet: 3, farewell: 3, other: 2 } });

    const SITUATIONS = deepFreeze(['greet', 'greet_friend', 'greet_cold', 'buy_ok', 'sell_ok', 'bulk', 'haggle_better',
        'haggle_same', 'haggle_insult', 'no_credits', 'no_space', 'no_stock', 'illegal', 'hot_goods', 'like', 'dislike',
        'black_market', 'war', 'farewell']);
    const STAFF_SITUATIONS = deepFreeze({
        bartender: ['greet', 'rumour_intro', 'no_rumour', 'farewell'],
        shipwright: ['greet', 'buy_ship', 'cant_afford', 'farewell'],
        official: ['greet', 'fine_paid', 'wanted', 'loan_ok', 'loan_refused', 'farewell']
    });
    const STAFF_ROLES = ['bartender', 'shipwright', 'official', 'giver'];
    // Ship roles and the portrait role their captains use.
    const PORTRAIT_OF = { trader: 'merchant', civ: 'merchant', player: 'merchant', hunter: 'pirate' };
    const ROUGH = { anarchy: 1, pirate: 1 };

    function round2(v) { return ST.util.round(v, 2); }

    function portraitRole(role) {
        const r = PORTRAIT_OF[role] || role;
        return ST.species.ROLE_PREFIX[r] ? r : 'merchant';
    }

    function uint32(rng) {
        return rng.int(4294967296) >>> 0;
    }

    function dockOf(seed, dock) {
        return typeof dock === 'string' ? ST.galaxy.dock(seed, dock) : dock;
    }

    function speciesWeight(id, dock) {
        const eco = dock.economy;
        switch (id) {
            case 'human': return 3;
            case 'saurid': case 'aveni': case 'chitari': case 'ossari': return 2;
            case 'pell': return 2 + (eco === 'trade_hub' ? 2 : 0);
            case 'synth': return 1 + (dock.tech >= 7 ? 2 : 0);
            case 'gorr': return 1 + (eco === 'mining' ? 2 : 0);
            default: return 1;
        }
    }

    function temperWeight(t, dock) {
        const gov = dock.government;
        if (ROUGH[gov] && (t === 'greedy' || t === 'hothead')) return 2;
        if (gov === 'commune' && t === 'generous') return 2;
        if (gov === 'corporate' && t === 'shrewd') return 2;
        return 1;
    }

    function pickTastes(rng) {
        const pool = ST.goods.LIST.filter(function (c) { return c.cat === 'luxury' || c.cat === 'manufactured'; })
            .map(function (c) { return c.id; });
        const likes = rng.sample(pool, 2);
        const others = ST.goods.LIST.map(function (c) { return c.id; }).filter(function (id) { return likes.indexOf(id) < 0; });
        return { likes: likes, dislikes: [rng.pick(others)] };
    }

    function merchant(seed, dockArg) {
        const dock = dockOf(seed, dockArg);
        if (!dock) return null;
        const key = seed + '|' + dock.id;
        const hit = cache.get(key);
        if (hit) return hit;
        const rng = ST.rng.stream(seed, 'merchant', dock.id);
        const species = rng.weighted(ST.species.LIST, function (s) { return speciesWeight(s.id, dock); }).id;
        const picked = ST.species.pickChar(rng, 'merchant', species, dock.economy);
        const temper = rng.weighted(ST.species.TEMPERS, function (t) { return temperWeight(t, dock); });
        const name = ST.names.person(rng, picked.species);
        const tastes = pickTastes(rng);
        const info = ST.species.TEMPER_INFO[temper];
        const mood0 = ST.util.clamp(info.mood0 + round2(rng.range(-0.1, 0.1)), -0.5, 0.5);
        const out = {
            seed: ST.rng.seedOf(seed, 'merchant', dock.id), role: 'merchant', name: name, species: picked.species,
            char: picked.char, temper: temper, dockId: dock.id, tastes: tastes, mood0: mood0
        };
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
        cache.set(key, out);
        return out;
    }

    function compose(rng, role, picked, opts) {
        const temper = opts && opts.temper && ST.species.TEMPER_INFO[opts.temper] ? opts.temper : rng.pick(ST.species.TEMPERS);
        const name = ST.names.person(rng, picked.species);
        return { seed: uint32(rng), role: role, name: name, species: picked.species, char: picked.char, temper: temper };
    }

    function charsOfRole(role) {
        return Object.keys(ST.species.CHARACTERS).filter(function (id) { return ST.species.CHARACTERS[id].role === role; }).sort();
    }

    // The roster rule of police and navy: a faction has one main face, seven times in ten.
    function rosterPick(rng, role, faction) {
        const list = charsOfRole(role);
        if (!list.length) return ST.species.pickChar(rng, role, null, null);
        const main = list[ST.rng.hash32(String(faction)) % list.length];
        const char = rng.chance(0.7) ? main : rng.pick(list);
        return { char: char, species: ST.species.CHARACTERS[char].species };
    }

    function make(rng, role, opts) {
        const o = opts || {};
        const r = portraitRole(role);
        if ((r === 'police' || r === 'navy') && o.faction) return compose(rng, r, rosterPick(rng, r, o.faction), o);
        const picked = ST.species.pickChar(rng, r, o.species || null, o.economy || null);
        return compose(rng, r, picked, o);
    }

    function forEnt(seed, g, s, ent) {
        const rng = ST.rng.stream(seed, 'captain', g, s, ent.id, ent.role);
        const r = portraitRole(ent.role);
        if ((r === 'police' || r === 'navy') && ent.faction) return compose(rng, r, rosterPick(rng, r, ent.faction), null);
        const picked = ST.species.pickChar(rng, r, null, null);
        return compose(rng, r, picked, null);
    }

    function staff(seed, dockArg, role) {
        const dock = dockOf(seed, dockArg);
        if (!dock || STAFF_ROLES.indexOf(role) < 0) return null;
        const rng = ST.rng.stream(seed, 'staff', dock.id, role);
        let picked = null;
        if (role === 'bartender' && ROUGH[dock.government] && rng.chance(0.6)) {
            picked = { char: 'b-myrr-1', species: 'myrr' };
        }
        if (!picked) picked = ST.species.pickChar(rng, role, null, dock.economy);
        return compose(rng, role, picked, null);
    }

    function variantsOf(situation) {
        if (situation === 'greet') return K.VARIANTS.greet;
        if (situation === 'farewell') return K.VARIANTS.farewell;
        return K.VARIANTS.other;
    }

    function line(npc, situation, params) {
        if (!npc || typeof situation !== 'string') return null;
        let prefix;
        if (npc.role === 'merchant') {
            if (SITUATIONS.indexOf(situation) < 0 || !ST.species.TEMPER_INFO[npc.temper]) return null;
            prefix = 'startrader.npc.merchant.' + situation + '.' + npc.temper;
        } else if (STAFF_SITUATIONS[npc.role]) {
            if (STAFF_SITUATIONS[npc.role].indexOf(situation) < 0) return null;
            prefix = 'startrader.npc.' + npc.role + '.' + situation;
        } else {
            return null;
        }
        const v = params && params.v ? params.v : 0;
        const n = ST.rng.hash32(npc.seed + ':' + situation + ':' + v) % variantsOf(situation);
        return ST.util.text(prefix + '.' + n, params || {});
    }

    function entryOf(world, dockId) {
        return world.merchants && world.merchants[dockId] ? world.merchants[dockId] : null;
    }

    function mood0Of(world, dockId) {
        const m = merchant(world.seed, dockId);
        return m ? m.mood0 : 0;
    }

    function mood(world, dockId) {
        const base = mood0Of(world, dockId);
        const e = entryOf(world, dockId);
        if (!e) return base;
        const dt = Math.max(0, world.day - e.day);
        return ST.util.clamp(base + (e.mood - base) * Math.pow(K.MOOD_DECAY, dt), -1, 1);
    }

    function setMood(world, dockId, delta) {
        const next = ST.util.clamp(mood(world, dockId) + (Number(delta) || 0), -1, 1);
        if (!world.merchants) world.merchants = {};
        const e = world.merchants[dockId] || (world.merchants[dockId] = { mood: next, day: world.day, haggled: {} });
        e.mood = next;
        e.day = world.day;
        // the haggle record belongs to one day; a record of an earlier day is dropped (old saves without haggledDay keep theirs)
        const today = Math.floor(world.day);
        if (!e.haggled || (e.haggledDay !== undefined && e.haggledDay !== today)) e.haggled = {};
        e.haggledDay = today;
        return next;
    }

    ST.npc = {
        K: K,
        SITUATIONS: SITUATIONS,
        STAFF_SITUATIONS: STAFF_SITUATIONS,
        merchant: merchant,
        make: make,
        forEnt: forEnt,
        staff: staff,
        line: line,
        mood: mood,
        setMood: setMood,
        mood0: mood0Of,
        clearCache: function () { cache.clear(); }
    };
})(typeof window !== 'undefined' ? window : globalThis);
