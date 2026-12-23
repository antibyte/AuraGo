/* StarTrader crew: the crew on board: roles, candidates, wages, levels and what they change on the ship. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const KEY = 'startrader.crew.';
    const ROLES = Object.freeze(['gunner', 'engineer', 'navigator', 'broker', 'scout', 'medic']);
    // Days served from which level 1, 2 and 3 count.
    const LEVELS = Object.freeze([0, 20, 60]);

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    const K = deepFreeze({
        // The effect of a role: the key it writes into ship.mods, its value per level and the number of the sentence that explains it.
        // The medic writes nothing: the signals ask for one (ST.signals.K.MEDIC).
        EFFECTS: {
            gunner: { stat: 'dmgMul', value: [1.08, 1.14, 1.20], say: [8, 14, 20] },
            engineer: { stat: 'repair', value: [0.4, 0.8, 1.2], say: [24, 48, 72] },
            navigator: { stat: 'fuelRateMul', value: [0.85, 0.75, 0.65], say: [15, 25, 35] },
            broker: { stat: 'feeCut', value: [0.40, 0.60, 0.80], say: [40, 60, 80] },
            scout: { stat: 'scanMul', value: [1.25, 1.40, 1.60], say: [25, 40, 60] },
            medic: { stat: null, value: [0.40, 0.60, 0.80], say: [40, 60, 80] }
        },
        // Credits per day: level, size of the hull, role. A navigator saves a few credits of fuel a day on any ship and costs less than that.
        WAGE: [12, 25, 45], SIZE: [1, 2, 6, 15], SIZE_NAV: [1, 1.2, 1.7, 2.4],
        FACTOR: { gunner: 1.2, engineer: 1.1, navigator: 0.08, broker: 1.3, scout: 0.9, medic: 0.7 },
        // What a signature costs: this many days of pay, but never less than the smallest fee.
        FEE_DAYS: 25, FEE_MIN: 50,
        // New faces every WINDOW days. Three in five start at the bottom, one in ten is a master.
        WINDOW: 5, START: [0, 20, 60], START_W: [6, 3, 1],
        // The crew never takes the last credits of the till: they are the fuel to the next port.
        KEEP: 100,
        // Unpaid days until somebody leaves at the next port. With goods aboard that cover the wages they wait, at most MISSED_MAX days.
        PATIENCE: 2, MISSED_MAX: 9, DAYS_MAX: 9999,
        PASTS: 8, QUIRKS: 24, SPECIES_QUIRKS: 2, SPECIES_CHANCE: 0.35, LINES: 2, TALK: 4, TRIES: 16
    });

    // Faces that look the part, out of ST.species.CHARACTERS. Bartenders and uniforms stay where they are.
    const FACES = deepFreeze({
        gunner: ['p-human-1', 'p-saurid-1', 'p-aveni-1', 'p-chitari-1', 'p-synth-1', 'p-gorr-1', 'm-human-2', 'm-vitrae-1'],
        engineer: ['w-human-1', 'w-gorr-1', 'w-pell-1', 'm-chitari-2', 'm-synth-1', 'm-gorr-1', 'm-human-2'],
        navigator: ['g-aveni-1', 'g-vitrae-1', 'm-pell-1', 'm-saurid-1', 'm-ossari-2', 'm-myrr-1', 'm-vitrae-1', 'g-human-1'],
        broker: ['m-human-1', 'm-aveni-2', 'm-pell-2', 'o-human-1', 'o-synth-1', 'm-chitari-1', 'm-saurid-2', 'm-ossari-1'],
        scout: ['g-human-1', 'm-pell-1', 'g-aveni-1', 'm-aveni-1', 'p-saurid-1', 'm-vitrae-1', 'p-human-1', 'm-chitari-2'],
        medic: ['m-myrr-1', 'm-ossari-1', 'm-pell-2', 'o-chitari-1', 'm-human-1', 'm-aveni-1', 'm-synth-1', 'g-vitrae-1', 'm-saurid-2']
    });

    const people = new Map();

    function text(name, params) { return ST.util.text(KEY + name, params || {}); }
    function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
    function fin(v) { return typeof v === 'number' && Number.isFinite(v); }
    function rows(world) { return world && world.player && Array.isArray(world.player.crew) ? world.player.crew : []; }
    function fail(reason) { return { ok: false, reason: reason, text: text('reason.' + reason) }; }

    // ---- roles and levels -------------------------------------------------------------------------------------

    function berths(hullId) {
        const hull = ST.hulls.get(hullId);
        return hull ? hull.size : 0;
    }

    function levelOf(days) {
        let level = 1;
        LEVELS.forEach(function (d, i) { if (days >= d) level = i + 1; });
        return level;
    }

    // One plain sentence with the real number.
    function effect(role, level) {
        return text('effect.' + role, { n: K.EFFECTS[role].say[ST.util.clamp(level, 1, LEVELS.length) - 1] });
    }

    function wageOf(role, level, hullId) {
        const size = ST.util.clamp(berths(hullId), 1, K.SIZE.length) - 1;
        return Math.max(1, Math.round(K.WAGE[level - 1] * (role === 'navigator' ? K.SIZE_NAV : K.SIZE)[size] * K.FACTOR[role]));
    }

    function wage(world, member) {
        if (!member || ROLES.indexOf(member.role) < 0) return 0;
        return wageOf(member.role, levelOf(member.days), world.player.ship.hull);
    }

    // What this list of people does to the ship: a stats object for ship.mods, or null.
    function modsOf(members) {
        const out = {};
        (Array.isArray(members) ? members : []).forEach(function (m) {
            const e = m && K.EFFECTS[m.role];
            if (e && e.stat) out[e.stat] = e.value[levelOf(m.days) - 1];
        });
        return Object.keys(out).length ? out : null;
    }

    // ---- people -----------------------------------------------------------------------------------------------

    // The person behind a seed: face, species, name, temper, past and habit. Always the same, so a save keeps the seed only.
    function person(seed, role) {
        const key = role + '|' + seed;
        const hit = people.get(key);
        if (hit) return hit;
        const rng = ST.rng.stream('crew-face', seed, role);
        const char = rng.pick(FACES[role]);
        const species = ST.species.CHARACTERS[char].species;
        const temper = rng.pick(ST.species.TEMPERS);
        const name = ST.names.person(rng, species);
        const past = rng.int(K.PASTS);
        const quirk = rng.chance(K.SPECIES_CHANCE) ? species + '.' + rng.int(K.SPECIES_QUIRKS) : 'any.' + rng.int(K.QUIRKS);
        const out = Object.freeze({ name: name, species: species, char: char, temper: temper, past: past, quirk: quirk });
        if (people.size >= 256) people.delete(people.keys().next().value);
        people.set(key, out);
        return out;
    }

    // Two sentences the person says about themselves: what they did before and what they are like.
    function story(p, role) {
        return text('story', { past: text('past.' + role + '.' + p.past), quirk: text('quirk.' + p.quirk) });
    }

    // A short comment in the voice of the person. occasion: hire, level, wait, leave, or aboard for a new remark every week.
    function line(m, occasion) {
        const week = Math.floor(m.days / 7);
        if (occasion === 'aboard') return text('say.aboard.' + m.role + '.' + (m.seed + week) % K.TALK);
        const n = ST.rng.hash32(m.seed + ':' + occasion + ':' + week) % K.LINES;
        return text('say.' + occasion + '.' + person(m.seed, m.role).temper + '.' + n);
    }

    function roleText(role) { return text('role.' + role); }

    // Everything a card shows about one person; m is a crew row or a candidate.
    function describe(world, m) {
        const p = person(m.seed, m.role);
        const level = levelOf(m.days);
        const pay = wage(world, m);
        const next = level < LEVELS.length ? { level: level + 1, days: LEVELS[level] - m.days } : null;
        if (next) next.text = text('next', { n: next.days, level: next.level, effect: effect(m.role, next.level) });
        return {
            id: m.id, role: m.role, roleText: roleText(m.role), seed: m.seed, days: m.days, level: level, levelText: text('level', { level: level }),
            name: p.name, species: p.species, char: p.char, temper: p.temper, story: story(p, m.role), effect: effect(m.role, level), next: next,
            wage: pay, wageText: text('wage', { cr: { cr: pay } })
        };
    }

    function list(world) {
        return rows(world).map(function (m) {
            const out = describe(world, m);
            out.missed = m.missed;
            out.owed = m.missed * out.wage;
            out.line = line(m, m.missed > 0 ? 'wait' : 'aboard');
            return out;
        });
    }

    function has(world, role) {
        return rows(world).some(function (m) { return m.role === role; });
    }

    // ---- the ship ---------------------------------------------------------------------------------------------

    // Who would have to go on another hull: the last hired beyond its berths. For the question before a ship is bought.
    function leaving(world, hullId) {
        return list(world).slice(berths(hullId));
    }

    // The one place that writes ship.mods. Called after every new ship and at the end of loading a save.
    function apply(world) {
        const p = world && world.player;
        const ship = p ? p.ship : null;
        if (!ship) return;
        const crew = rows(world);
        const room = berths(ship.hull);
        while (crew.length > room) {
            const m = crew.pop();
            ST.player.log(world, text('log.berth', { name: person(m.seed, m.role).name, role: roleText(m.role) }));
        }
        const mods = modsOf(crew);
        if (mods) ship.mods = mods;
        else if (ship.mods) delete ship.mods;
    }

    // ---- hiring -----------------------------------------------------------------------------------------------

    function windowOf(world) { return Math.floor(world.day / K.WINDOW); }

    // Whole days until the faces in the cantinas change.
    function refreshDays(world) {
        return Math.max(1, Math.ceil((windowOf(world) + 1) * K.WINDOW - world.day));
    }

    // Two to four people, no role twice, no two with the same face, name or habit, and nobody who looks like the merchant next door.
    function draw(world, dock) {
        const rng = ST.rng.stream(world.seed, 'crew', dock.id, windowOf(world));
        const count = 2 + (dock.pop >= 6 ? 1 : 0) + (rng.chance(0.35) ? 1 : 0);
        const merchant = ST.npc.merchant(world.seed, dock);
        const seen = {};
        if (merchant) seen[merchant.char] = seen[merchant.name] = true;
        return rng.sample(ROLES, count).map(function (role, i) {
            const days = rng.weighted(K.START, function (d, k) { return K.START_W[k]; });
            let seed = 0;
            let p = null;
            for (let t = 0; t < K.TRIES; t++) {
                seed = rng.int(4294967296);
                p = person(seed, role);
                if (!seen[p.char] && !seen[p.name] && !seen[p.quirk]) break;
            }
            seen[p.char] = seen[p.name] = seen[p.quirk] = true;
            return { id: 'c' + windowOf(world) + '-' + i, role: role, seed: seed, days: days, missed: 0 };
        });
    }

    function blockOf(world, dock, c, fee) {
        const crew = rows(world);
        if (world.loc.dock !== dock.id) return 'not_docked';
        if (crew.some(function (m) { return m.role === c.role; })) return 'role';
        if (crew.length >= berths(world.player.ship.hull)) return 'berth';
        return fee > world.player.credits ? 'no_credits' : null;
    }

    function candidates(world, dockId) {
        const dock = typeof dockId === 'string' ? ST.galaxy.dock(world.seed, dockId) : dockId;
        if (!dock || !dock.services || !dock.services.cantina) return [];
        const aboard = rows(world);
        return draw(world, dock).filter(function (c) { return !aboard.some(function (m) { return m.seed === c.seed; }); }).map(function (c) {
            const out = describe(world, c);
            out.fee = Math.max(K.FEE_MIN, K.FEE_DAYS * out.wage);
            out.feeText = text('fee', { cr: { cr: out.fee } });
            out.reason = blockOf(world, dock, c, out.fee);
            out.ok = out.reason === null;
            out.text = out.ok ? null : text('reason.' + out.reason);
            return out;
        });
    }

    function enlist(world, role, seed, days, key, params) {
        if (!Array.isArray(world.player.crew)) world.player.crew = [];
        const crew = world.player.crew;
        const id = crew.reduce(function (a, m) { return Math.max(a, m.id); }, 0) + 1;
        const m = { id: id, role: role, seed: seed, days: days, missed: 0 };
        crew.push(m);
        apply(world);
        const out = describe(world, m);
        ST.player.log(world, text(key, Object.assign({ name: out.name, role: out.roleText, cr: { cr: out.wage } }, params || {})));
        return { ok: true, reason: null, text: text('done.hired', { name: out.name, role: out.roleText, line: line(m, 'hire') }), member: out, line: line(m, 'hire') };
    }

    function hire(world, dockId, candId) {
        const c = candidates(world, dockId).find(function (x) { return x.id === candId; });
        if (!c) return fail('gone');
        if (!c.ok) return fail(c.reason);
        ST.player.addCredits(world, -c.fee, 'crew');
        const res = enlist(world, c.role, c.seed, c.days, 'log.hired', { fee: { cr: c.fee } });
        res.paid = c.fee;
        return res;
    }

    // Somebody comes aboard without a fee (a signal). The wage starts with the next day.
    function join(world, role) {
        if (ROLES.indexOf(role) < 0) return fail('gone');
        const crew = rows(world);
        if (has(world, role)) return fail('role');
        if (crew.length >= berths(world.player.ship.hull)) return fail('berth');
        const rng = ST.rng.stream(world.seed, 'crew-join', world.loc.g, world.loc.s, Math.floor(world.day * 1440), role);
        const faces = crew.map(function (m) { return person(m.seed, m.role).char; });
        let seed = 0;
        for (let t = 0; t < K.TRIES; t++) {
            seed = rng.int(4294967296);
            if (faces.indexOf(person(seed, role).char) < 0) break;
        }
        return enlist(world, role, seed, 0, 'log.joined');
    }

    function drop(world, m) {
        world.player.crew = rows(world).filter(function (x) { return x !== m; });
        apply(world);
    }

    // Only in port. What is owed is paid as far as the money goes.
    function dismiss(world, id) {
        if (!world.loc.dock) return fail('not_docked');
        const m = rows(world).find(function (x) { return x.id === id; });
        if (!m) return fail('gone');
        const paid = Math.min(world.player.credits, m.missed * wage(world, m));
        if (paid > 0) ST.player.addCredits(world, -paid, 'wages');
        const name = person(m.seed, m.role).name;
        drop(world, m);
        ST.player.log(world, text('log.dismissed', { name: name, role: roleText(m.role) }));
        return { ok: true, reason: null, text: text('done.dismissed', { name: name }), paid: paid };
    }

    // ---- wages ------------------------------------------------------------------------------------------------

    // The wages of one day and what is still owed.
    function payroll(world) {
        const out = { day: 0, owed: 0 };
        rows(world).forEach(function (m) {
            const w = wage(world, m);
            out.day += w;
            out.owed += w * m.missed;
        });
        return out;
    }

    // Pays whole days, the oldest first, as long as more than `keep` stays in the till.
    function pay(world, keep) {
        let paid = 0;
        rows(world).forEach(function (m) {
            const w = wage(world, m);
            const days = Math.min(m.missed, Math.max(0, Math.floor((world.player.credits - keep) / w)));
            if (days < 1 || !ST.player.addCredits(world, -days * w, 'wages')) return;
            m.missed -= days;
            paid += days * w;
        });
        return paid;
    }

    // The captain pays everything that is owed, down to the last credit; keep: what stays in the till when nobody was asked (after a sale).
    function settle(world, keep) {
        const paid = pay(world, keep > 0 ? keep : 0);
        return { ok: paid > 0, paid: paid, owed: payroll(world).owed };
    }

    // Level-ups since the last landing, as ids in one short flag: they happen in space and are told in port.
    function risen(world) {
        const v = world.flags.crewUp;
        return typeof v === 'string' ? v.split('.').map(Number) : [];
    }

    // ST.world.advance calls this with the whole days that went by (1 or more).
    function payday(world, days) {
        const n = Math.floor(Number(days));
        if (!(n >= 1) || !rows(world).length) return;
        const up = risen(world);
        // the day is paid at the level it was worked at
        rows(world).forEach(function (m) { m.missed = Math.min(K.MISSED_MAX, m.missed + n); });
        pay(world, K.KEEP);
        rows(world).forEach(function (m) {
            const was = levelOf(m.days);
            m.days = Math.min(K.DAYS_MAX, m.days + n);
            const now = levelOf(m.days);
            if (now === was) return;
            if (up.indexOf(m.id) < 0) up.push(m.id);
            ST.player.log(world, text('log.level', { name: person(m.seed, m.role).name, role: roleText(m.role), level: now }));
        });
        if (up.length) world.flags.crewUp = up.join('.');
        apply(world);
    }

    // Own goods aboard at a careful price: a crew that sees them waits for the sale.
    function holdValue(world) {
        let sum = 0;
        Object.keys(world.player.cargo).forEach(function (cid) {
            const c = ST.goods.get(cid);
            if (c) sum += Math.floor(ST.player.cargoQty(world, cid) * c.base * 0.5);
        });
        return sum;
    }

    // ST.world.land calls this after the docking is written to the log; the text references join the landing messages.
    function onLand(world) {
        const out = [];
        if (!rows(world).length) return out;
        pay(world, K.KEEP);
        const covered = holdValue(world) >= payroll(world).owed;
        rows(world).slice().forEach(function (m) {
            if (m.missed < K.PATIENCE || (covered && m.missed < K.MISSED_MAX)) return;
            const p = person(m.seed, m.role);
            const params = { name: p.name, role: roleText(m.role), n: m.missed, line: line(m, 'leave') };
            drop(world, m);
            ST.player.log(world, text('log.left', params));
            out.push(text('msg.left', params));
        });
        const up = risen(world);
        delete world.flags.crewUp;
        rows(world).forEach(function (m) {
            if (up.indexOf(m.id) < 0) return;
            const level = levelOf(m.days);
            out.push(text('msg.level', { name: person(m.seed, m.role).name, level: level, effect: effect(m.role, level), line: line(m, 'level') }));
        });
        const waiting = rows(world).filter(function (m) { return m.missed > 0; });
        const owed = { cr: payroll(world).owed };
        if (waiting.length === 1) out.push(text('msg.wait', { name: person(waiting[0].seed, waiting[0].role).name, cr: owed, line: line(waiting[0], 'wait') }));
        else if (waiting.length) out.push(text('msg.wait_all', { cr: owed }));
        return out;
    }

    // ---- saves ------------------------------------------------------------------------------------------------

    function whole(v, lo, hi, def) {
        return fin(v) ? ST.util.clamp(Math.floor(v), lo, hi) : def;
    }

    // The crew rows of a loaded save for this hull; always an array. A row without a known role or a number as seed is dropped.
    function sanitize(raw, hullId) {
        const out = [];
        const room = berths(hullId);
        const ids = {};
        (Array.isArray(raw) ? raw : []).forEach(function (r) {
            if (out.length >= room || !isObj(r) || ROLES.indexOf(r.role) < 0 || !fin(r.seed)) return;
            if (out.some(function (m) { return m.role === r.role; })) return;
            let id = whole(r.id, 1, 99999, 0);
            while (id < 1 || ids[id]) id++;
            ids[id] = true;
            out.push({
                id: id, role: r.role, seed: whole(r.seed, 0, 4294967295, 0), days: whole(r.days, 0, K.DAYS_MAX, 0), missed: whole(r.missed, 0, K.MISSED_MAX, 0)
            });
        });
        return out;
    }

    ST.crew = {
        K: K,
        ROLES: ROLES,
        LEVELS: LEVELS,
        FACES: FACES,
        berths: berths,
        levelOf: levelOf,
        effect: effect,
        roleText: roleText,
        person: person,
        candidates: candidates,
        refreshDays: refreshDays,
        list: list,
        leaving: leaving,
        hire: hire,
        join: join,
        dismiss: dismiss,
        apply: apply,
        payroll: payroll,
        settle: settle,
        payday: payday,
        onLand: onLand,
        has: has,
        wage: wage,
        modsOf: modsOf,
        sanitize: sanitize
    };
})(typeof window !== 'undefined' ? window : globalThis);
