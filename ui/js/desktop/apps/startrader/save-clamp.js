/* StarTrader save-clamp: validates and clamps a loaded world so that every field is within its allowed range. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const DOCK_RE = /^g\d{1,2}-s\d{1,3}-b\d{1,2}$/;
    const FKEY_RE = /^g\d{1,2}-[fc]\d{1,2}$/;
    const HEX_RE = /^#[0-9a-fA-F]{6}$/;
    const NAME_RE = /^[A-Za-z0-9_]{1,24}$/;
    const BAD_NAMES = ['__proto__', 'constructor', 'prototype'];
    const ID_RE = /^[a-z0-9_]{1,40}$/;
    const FLAG_KEY_RE = /^[a-zA-Z0-9_.:-]{1,64}$/;
    const NEWS_KIND_RE = /^[a-zA-Z0-9_.:-]{1,40}$/;
    const EVENT_SOURCES = ['seed', 'diplo'];
    const LIMITS = { REP: 400, LEGAL: 400, MARQUE: 400, CLAIMS: 400, DIPLO: 8, MARKETS: 120, MERCHANTS: 80, KNOWN: 64, VISITED: 110,
        PRICES: 40, EVENTS: 64, NEWS: 60, LOG: 120, FLAGS: 256, ACTIVE: 6, BOARDS: 20, OFFERS: 8, TAKEN: 200, PATH: 64 };

    function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
    function fin(v) { return typeof v === 'number' && Number.isFinite(v); }
    function clampNum(v, lo, hi, def) { return fin(v) ? Math.min(hi, Math.max(lo, v)) : def; }
    function clampInt(v, lo, hi, def) { return fin(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def; }
    function keysOf(o) { return isObj(o) ? Object.keys(o) : []; }

    function Notes(warnings) {
        const seen = {};
        return function (section) {
            if (seen[section]) return;
            seen[section] = true;
            warnings.push('invalid data dropped in ' + section);
        };
    }

    // ---- text references (rule 4, TextRef row) ------------------------------------------------

    function cleanParam(v, depth, bad) {
        if (v === null || typeof v === 'boolean') return { v: v };
        if (typeof v === 'string') return { v: v.slice(0, 80) };
        if (typeof v === 'number') return fin(v) ? { v: v } : null;
        if (Array.isArray(v)) {
            if (v.length > 8) bad();
            const out = [];
            v.slice(0, 8).forEach(function (x) {
                const c = cleanParam(x, depth, bad);
                if (c) out.push(c.v); else bad();
            });
            return { v: out };
        }
        if (!isObj(v)) return null;
        if (typeof v.key === 'string') {
            if (depth >= 2) return null;
            const ref = cleanRef(v, depth + 1, bad);
            return ref ? { v: ref } : null;
        }
        const ks = Object.keys(v);
        // formatted number: exactly { num, digits } (digits 0..4), no other keys
        if (ks.length === 2 && ks.indexOf('num') >= 0 && ks.indexOf('digits') >= 0) {
            if (!fin(v.num) || !fin(v.digits)) return null;
            return { v: { num: v.num, digits: clampInt(v.digits, 0, 4, 0) } };
        }
        const typed = ST.save.K.TYPED_PARAMS;
        if (ks.length !== 1 || typed.indexOf(ks[0]) < 0) return null;
        const k = ks[0];
        const x = v[k];
        if (k === 'list') {
            if (!Array.isArray(x)) return null;
            if (x.length > 8) bad();
            const out = [];
            x.slice(0, 8).forEach(function (e) {
                const c = cleanParam(e, depth, bad);
                if (c) out.push(c.v); else bad();
            });
            return { v: { list: out } };
        }
        if (k === 'raw') return typeof x === 'string' ? { v: { raw: x.slice(0, 80) } } : null;
        if (k === 'commodity' || k === 'hull' || k === 'item' || k === 'species') return typeof x === 'string' && ID_RE.test(x) ? { v: v } : null;
        return fin(x) ? { v: v } : null;
    }

    function cleanRef(ref, depth, bad) {
        if (!isObj(ref) || typeof ref.key !== 'string' || ref.key.length > 120 || !ST.save.K.KEY_RE.test(ref.key)) return null;
        const params = {};
        const raw = isObj(ref.params) ? ref.params : {};
        const names = Object.keys(raw);
        if (names.length > 8) bad();
        names.slice(0, 8).forEach(function (n) {
            const c = NAME_RE.test(n) && BAD_NAMES.indexOf(n) < 0 ? cleanParam(raw[n], depth, bad) : null;
            if (c) params[n] = c.v; else bad();
        });
        return { key: ref.key, params: params };
    }

    function cleanText(ref, note, section) {
        return cleanRef(ref, 0, function () { note(section); });
    }

    // ---- sections -----------------------------------------------------------------------------

    function cleanMap(src, limit, keyRe, fn, note, section) {
        const out = {};
        let n = 0;
        keysOf(src).forEach(function (k) {
            if (!keyRe.test(k) || n >= limit) { note(section); return; }
            const v = fn(src[k], k);
            if (v === null || v === undefined) { note(section); return; }
            out[k] = v;
            n++;
        });
        return out;
    }

    function cleanLivery(l) {
        if (!isObj(l) || !HEX_RE.test(l.a) || !HEX_RE.test(l.b) || !HEX_RE.test(l.glow)) return null;
        return { a: l.a.toLowerCase(), b: l.b.toLowerCase(), glow: l.glow.toLowerCase() };
    }

    function cleanShip(raw, hullId) {
        const src = isObj(raw) ? raw : {};
        const ship = {
            hull: hullId, name: typeof src.name === 'string' ? ST.player.cleanName(src.name).slice(0, 24).trim() : '', livery: cleanLivery(src.livery),
            hp: 0, fuel: 0, fit: ST.ships.sanitizeFit(hullId, src.fit), ammo: {}
        };
        const st = ST.ships.stats(ship);
        ship.hp = clampNum(src.hp, 1, st.hp, st.hp);
        ship.fuel = clampNum(src.fuel, 0, st.fuel, st.fuel);
        const ammo = isObj(src.ammo) ? src.ammo : {};
        Object.keys(st.ammoCap).forEach(function (id) {
            ship.ammo[id] = clampInt(ammo[id], 0, st.ammoCap[id], 0);
        });
        return ship;
    }

    function cleanCargo(src, stats, activeIds, note) {
        const out = {};
        keysOf(src).forEach(function (cid) {
            const c = ST.goods.get(cid);
            const e = src[cid];
            if (!c || !isObj(e) || !fin(e.qty) || e.qty < 1) { note('cargo'); return; }
            const qty = clampInt(e.qty, 1, 9999, 1);
            const entry = { qty: qty, cost: clampInt(e.cost, 0, 1e9, 0), hot: clampInt(e.hot, 0, qty, 0) };
            if (isObj(e.spec)) {
                let left = qty;
                const spec = {};
                keysOf(e.spec).forEach(function (d) {
                    const n = DOCK_RE.test(d) ? clampInt(e.spec[d], 1, left, 0) : 0;
                    if (n > 0 && left > 0) { spec[d] = n; left -= n; } else note('cargo');
                });
                if (Object.keys(spec).length) entry.spec = spec;
            }
            if (isObj(e.mission)) {
                let left = qty;
                const mission = {};
                keysOf(e.mission).forEach(function (id) {
                    const n = Object.prototype.hasOwnProperty.call(activeIds, id) ? clampInt(e.mission[id], 1, left, 0) : 0;
                    if (n > 0 && left > 0) { mission[id] = n; left -= n; } else note('cargo');
                });
                if (Object.keys(mission).length) entry.mission = mission;
            }
            out[cid] = entry;
        });
        let used = 0;
        Object.keys(out).forEach(function (cid) { used += out[cid].qty; });
        if (used > stats.cargo) {
            note('cargo');
            const order = Object.keys(out).sort(function (a, b) { return ST.goods.get(a).base - ST.goods.get(b).base || (a < b ? -1 : 1); });
            for (let i = 0; i < order.length && used > stats.cargo; i++) {
                const e = out[order[i]];
                const cut = Math.min(e.qty, used - stats.cargo);
                used -= cut;
                if (cut >= e.qty) { delete out[order[i]]; continue; }
                e.cost = Math.round(e.cost * (e.qty - cut) / e.qty);
                e.qty -= cut;
                e.hot = Math.min(e.hot, e.qty);
                trimMarks(e, 'spec');
                trimMarks(e, 'mission');
            }
        }
        return out;
    }

    function trimMarks(e, field) {
        if (!e[field]) return;
        let left = e.qty;
        Object.keys(e[field]).forEach(function (k) {
            const n = Math.min(e[field][k], left);
            if (n > 0) { e[field][k] = n; left -= n; } else delete e[field][k];
        });
        if (!Object.keys(e[field]).length) delete e[field];
    }

    function cleanPlayer(raw, day, activeIds, note) {
        const p = isObj(raw) ? raw : {};
        const hull = isObj(p.ship) ? p.ship.hull : null;
        if (!ST.hulls.get(hull)) throw new TypeError('invalid');
        const ship = cleanShip(p.ship, hull);
        const stats = ST.ships.stats(ship);
        const name = ST.player.cleanName(p.name);
        const out = {
            name: name || 'Captain', scenario: ST.player.isScenario(p.scenario) ? p.scenario : 'trader',
            credits: clampInt(p.credits, 0, ST.player.K.CREDIT_CAP, 0), debt: clampInt(p.debt, 0, ST.player.K.DEBT_CAP, 0),
            insurance: clampNum(p.insurance, 0, 1e7, 0), ship: ship,
            cargo: cleanCargo(p.cargo, stats, activeIds, note), rep: {}, legal: {}, marque: {}, claims: {}, stats: {}, passes: { gate: false }
        };
        out.rep = cleanMap(p.rep, LIMITS.REP, FKEY_RE, function (v) { return fin(v) ? clampNum(v, -100, 100, 0) : null; }, note, 'rep');
        out.legal = cleanMap(p.legal, LIMITS.LEGAL, FKEY_RE, function (v) {
            if (!isObj(v)) return null;
            return { fine: clampInt(v.fine, 0, 1e7, 0), bounty: clampInt(v.bounty, 0, 1e7, 0), crimes: clampInt(v.crimes, 0, 9999, 0), last: clampNum(v.last, 0, day, 0) };
        }, note, 'legal');
        out.marque = cleanMap(p.marque, LIMITS.MARQUE, FKEY_RE, function (v) {
            return isObj(v) && typeof v.vs === 'string' && FKEY_RE.test(v.vs) ? { vs: v.vs, until: clampNum(v.until, 0, 1e7, 0) } : null;
        }, note, 'marque');
        const claimKey = { test: function (k) { return k === 'any' || FKEY_RE.test(k); } };
        out.claims = cleanMap(p.claims, LIMITS.CLAIMS, claimKey, function (v) { return fin(v) ? clampInt(v, 0, 1e7, 0) : null; }, note, 'claims');
        const st = isObj(p.stats) ? p.stats : {};
        ST.player.STAT_KEYS.forEach(function (k) {
            out.stats[k] = k === 'profit' ? clampInt(st[k], -1e12, 1e12, 0) : clampInt(st[k], 0, 1e12, 0);
        });
        out.passes = { gate: !!(isObj(p.passes) && p.passes.gate === true) };
        if (p.debtLender !== undefined) out.debtLender = typeof p.debtLender === 'string' && FKEY_RE.test(p.debtLender) ? p.debtLender : null;
        if (fin(p.heat)) out.heat = clampNum(p.heat, 0, 100, 0);
        out.crew = ST.crew ? ST.crew.sanitize(p.crew, hull) : [];
        return out;
    }

    function cleanDiplo(seed, g, raw, note) {
        const fresh = ST.diplomacy.init(seed, g);
        if (!fresh) return null;
        const m = fresh.relations.length;
        const n = fresh.owners.length;
        const ok = isObj(raw) && Array.isArray(raw.relations) && raw.relations.length === m && Array.isArray(raw.owners) && raw.owners.length === n &&
            raw.relations.every(function (r) { return Array.isArray(r) && r.length === m && r.every(fin); });
        if (!ok) { note('diplo'); return fresh; }
        const rel = raw.relations.map(function (r) { return r.map(function (v) { return clampNum(v, -100, 100, 0); }); });
        const idx = function (v) { return Number.isInteger(v) && v >= 0 && v < m; };
        const list = function (a, fn) { return Array.isArray(a) ? a.filter(isObj).map(fn).filter(Boolean).slice(0, 64) : []; };
        const nudged = {};
        keysOf(raw.nudged).forEach(function (k) { if (/^\d{1,2}-\d{1,2}$/.test(k) && fin(raw.nudged[k])) nudged[k] = raw.nudged[k]; });
        const push = {};
        keysOf(raw.push).forEach(function (k) {
            const mm = /^(\d{1,2})>(\d{1,2})$/.exec(k);
            if (mm && +mm[1] < m && +mm[2] < m && fin(raw.push[k])) {
                const pv = clampInt(raw.push[k], 0, 4, 0);
                if (pv > 0) push[k] = pv;
            }
        });
        const out = {
            g: g, epoch: clampInt(raw.epoch, 0, 1e7, 0), relations: rel,
            owners: raw.owners.map(function (v) { return Number.isInteger(v) && v >= -1 && v < m ? v : -1; }),
            wars: list(raw.wars, function (w) {
                return idx(w.a) && idx(w.b) ? { a: w.a, b: w.b, since: clampInt(w.since, 0, 1e7, 0), exhaustion: clampNum(w.exhaustion, 0, 1000, 0) } : null;
            }),
            lastNewsId: clampInt(raw.lastNewsId, 0, 1e9, 0),
            pacts: list(raw.pacts, function (p) {
                return idx(p.a) && idx(p.b) && (p.kind === 'trade' || p.kind === 'alliance') ? { a: p.a, b: p.b, kind: p.kind, since: clampInt(p.since, 0, 1e7, 0) } : null;
            }),
            truces: list(raw.truces, function (t) { return idx(t.a) && idx(t.b) ? { a: t.a, b: t.b, until: clampInt(t.until, 0, 1e7, 0) } : null; }),
            nudged: nudged
        };
        if (Object.keys(push).length) out.push = push;
        return out;
    }

    function cleanPriceMap(src) {
        const out = {};
        keysOf(src).forEach(function (cid) {
            if (ST.goods.get(cid) && fin(src[cid])) out[cid] = clampInt(src[cid], 0, 1e7, 0);
        });
        return out;
    }

    function cleanKnown(seed, raw, note) {
        const out = {};
        let n = 0;
        keysOf(raw).forEach(function (k) {
            const g = Number(k);
            const gal = /^\d{1,2}$/.test(k) && g <= 63 && n < LIMITS.KNOWN ? ST.galaxy.galaxy(seed, g) : null;
            const e = raw[k];
            if (!gal || !isObj(e)) { note('known'); return; }
            const seen = {};
            const visited = [];
            (Array.isArray(e.visited) ? e.visited : []).forEach(function (s) {
                if (Number.isInteger(s) && s >= 0 && s < gal.systems.length && !seen[s] && visited.length < LIMITS.VISITED) { seen[s] = true; visited.push(s); }
                else note('known');
            });
            const prices = {};
            let count = 0;
            keysOf(e.prices).forEach(function (d) {
                const v = e.prices[d];
                if (!DOCK_RE.test(d) || !isObj(v) || count >= LIMITS.PRICES) { note('known'); return; }
                prices[d] = { day: clampNum(v.day, 0, 1e7, 0), buy: cleanPriceMap(v.buy), sell: cleanPriceMap(v.sell) };
                count++;
            });
            out[g] = { visited: visited, prices: prices };
            n++;
        });
        return out;
    }

    function cleanMarkets(raw, note) {
        return cleanMap(raw, LIMITS.MARKETS, DOCK_RE, function (v) {
            if (!isObj(v) || !isObj(v.stock)) return null;
            const stock = {};
            ST.goods.LIST.forEach(function (c) { stock[c.id] = clampNum(v.stock[c.id], 0, 100000, 0); });
            return { day: clampNum(v.day, 0, 1e7, 0), stock: stock };
        }, note, 'markets');
    }

    function cleanMerchants(raw, note) {
        return cleanMap(raw, LIMITS.MERCHANTS, DOCK_RE, function (v) {
            if (!isObj(v)) return null;
            const haggled = {};
            keysOf(v.haggled).forEach(function (cid) {
                if (ST.goods.get(cid) && (v.haggled[cid] === -1 || v.haggled[cid] === 0 || v.haggled[cid] === 1)) haggled[cid] = v.haggled[cid];
            });
            const out = { mood: clampNum(v.mood, -1, 1, 0), day: clampNum(v.day, 0, 1e7, 0), haggled: haggled };
            if (typeof v.haggledDay === 'number' && isFinite(v.haggledDay)) out.haggledDay = Math.floor(clampNum(v.haggledDay, 0, 1e7, 0));
            return out;
        }, note, 'merchants');
    }

    function cleanMissionsFallback(raw) {
        const src = isObj(raw) ? raw : {};
        const keep = function (m) { return isObj(m) && typeof m.id === 'string' && typeof m.type === 'string' ? JSON.parse(JSON.stringify(m)) : null; };
        const active = (Array.isArray(src.active) ? src.active : []).map(keep).filter(Boolean).slice(0, LIMITS.ACTIVE);
        const boards = {};
        keysOf(src.boards).slice(0, LIMITS.BOARDS).forEach(function (d) {
            const b = src.boards[d];
            if (!DOCK_RE.test(d) || !isObj(b)) return;
            boards[d] = { day: clampNum(b.day, 0, 1e7, 0), offers: (Array.isArray(b.offers) ? b.offers : []).map(keep).filter(Boolean).slice(0, LIMITS.OFFERS) };
        });
        const taken = {};
        keysOf(src.taken).slice(0, LIMITS.TAKEN).forEach(function (id) { if (fin(src.taken[id]) && id.length <= 64) taken[id] = src.taken[id]; });
        return { active: active, boards: boards, done: clampInt(src.done, 0, 1e9, 0), taken: taken };
    }

    function cleanMissions(raw, world, note) {
        if (ST.missions && typeof ST.missions.sanitize === 'function') {
            try {
                return ST.missions.sanitize(raw, world);
            } catch (e) {
                note('missions');
            }
        }
        return cleanMissionsFallback(raw);
    }

    function cleanEvents(seed, raw, note) {
        const kinds = ST.events ? ST.events.KINDS : [];
        const out = [];
        (Array.isArray(raw) ? raw : []).forEach(function (e) {
            const ok = isObj(e) && typeof e.id === 'string' && e.id.length <= 64 && kinds.indexOf(e.kind) >= 0 && Number.isInteger(e.g) && Number.isInteger(e.s) &&
                fin(e.start) && (e.end === null || fin(e.end)) && EVENT_SOURCES.indexOf(e.source) >= 0;
            if (!ok || out.length >= LIMITS.EVENTS) { note('events'); return; }
            out.push({
                id: e.id, kind: e.kind, g: e.g, s: e.s, dock: typeof e.dock === 'string' && DOCK_RE.test(e.dock) ? e.dock : null,
                faction: typeof e.faction === 'string' && FKEY_RE.test(e.faction) ? e.faction : null,
                commodity: ST.goods.get(e.commodity) ? e.commodity : null, start: e.start, end: e.end, source: e.source
            });
        });
        return out;
    }

    function cleanNews(raw, note) {
        const out = [];
        (Array.isArray(raw) ? raw : []).forEach(function (n) {
            const text = isObj(n) ? cleanText(n.text, note, 'news') : null;
            const ok = text && typeof n.id === 'string' && n.id.length >= 1 && n.id.length <= 64 && typeof n.kind === 'string' && NEWS_KIND_RE.test(n.kind) && fin(n.day);
            if (!ok || out.length >= LIMITS.NEWS) { note('news'); return; }
            out.push({
                id: n.id, day: n.day, g: clampInt(n.g, 0, 63, 0), kind: n.kind, text: text,
                art: typeof n.art === 'string' && /^[a-z_]{1,16}$/.test(n.art) ? n.art : null
            });
        });
        return out;
    }

    function cleanLog(raw, note) {
        const out = [];
        (Array.isArray(raw) ? raw : []).forEach(function (l) {
            const text = isObj(l) ? cleanText(l.text, note, 'log') : null;
            if (!text || !fin(l.day) || out.length >= LIMITS.LOG) { note('log'); return; }
            out.push({ day: l.day, text: text });
        });
        return out;
    }

    function rank(v) {
        if (typeof v === 'number') return [0, v];
        return [1, 0];
    }

    // Short-lived flag families (valid for the day or the 5-day window they were written in): cut before any mission or story flag.
    const SHORT_FLAGS = ['rumour.', 'stsim.pk.', 'mine.', 'dice.'];
    function isShortFlag(k) { return SHORT_FLAGS.some(function (p) { return k.indexOf(p) === 0; }); }

    // Flag overflow (rule 4): undotted keys first, then dotted keys by numeric value (day stamps) descending, strings last;
    // the short-lived families come after every other flag.
    function cleanFlags(raw, note) {
        const entries = [];
        keysOf(raw).forEach(function (k) {
            const v = raw[k];
            const okKey = FLAG_KEY_RE.test(k);
            const okVal = fin(v) || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 64);
            if (okKey && okVal) entries.push([k, v]); else note('flags');
        });
        const plain = entries.filter(function (e) { return e[0].indexOf('.') < 0; }).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
        const dotted = entries.filter(function (e) { return e[0].indexOf('.') >= 0; }).sort(function (a, b) {
            const ra = rank(a[1]);
            const rb = rank(b[1]);
            if (isShortFlag(a[0]) !== isShortFlag(b[0])) return isShortFlag(a[0]) ? 1 : -1;
            return ra[0] - rb[0] || rb[1] - ra[1] || (a[0] < b[0] ? -1 : 1);
        });
        let keep = plain.slice(0, LIMITS.FLAGS);
        keep = keep.concat(dotted.slice(0, LIMITS.FLAGS - keep.length));
        if (keep.length < entries.length) note('flags');
        const out = {};
        entries.forEach(function (e) { if (keep.indexOf(e) >= 0) out[e[0]] = e[1]; });
        return out;
    }

    function cleanCourse(raw, world) {
        if (raw === null || raw === undefined) return null;
        if (ST.course && typeof ST.course.sanitize === 'function') {
            try { return ST.course.sanitize(raw, world) || null; } catch (e) { return null; }
        }
        if (!isObj(raw) || !Number.isInteger(raw.g) || raw.g < 0 || raw.g > 63 || !Array.isArray(raw.path) || raw.path.length > LIMITS.PATH || !fin(raw.day)) return null;
        const gal = ST.galaxy.galaxy(world.seed, raw.g);
        if (!gal || !raw.path.every(function (s) { return Number.isInteger(s) && s >= 0 && s < gal.systems.length; })) return null;
        const toG = raw.toG === null || raw.toG === undefined ? null : raw.toG;
        if (toG !== null && !(Number.isInteger(toG) && toG >= 0 && toG <= 63)) return null;
        return { g: raw.g, path: raw.path.slice(), toG: toG, day: raw.day };
    }

    function cleanLoc(seed, raw, flags, note) {
        const l = isObj(raw) ? raw : {};
        let g = clampInt(l.g, 0, 63, 0);
        let gal = ST.galaxy.galaxy(seed, g);
        if (!gal) { g = 0; gal = ST.galaxy.galaxy(seed, 0); note('loc'); }
        let s = clampInt(l.s, 0, 1e6, 0);
        if (s >= gal.systems.length) { s = 0; note('loc'); }
        const sys = gal.systems[s];
        let dock = null;
        if (typeof l.dock === 'string') {
            const d = ST.galaxy.dock(seed, l.dock);
            if (d && d.systemId === sys.id) dock = d.id; else note('loc');
        }
        if (dock === null && !flags.launchFrom) {
            const first = ST.galaxy.dockables(sys)[0];
            dock = first ? first.id : null;
        }
        return { g: g, s: s, dock: dock, pos: null };
    }

    function clamp(raw, warnings) {
        const warn = warnings || [];
        const note = Notes(warn);
        if (!isObj(raw) || typeof raw.seed !== 'string') throw new TypeError('invalid');
        const seed = raw.seed.trim().slice(0, 64);
        if (!seed) throw new TypeError('invalid');
        const day = clampNum(raw.day, 0, 1e7, ST.world ? ST.world.K.START_DAY : 3200);
        const world = {
            v: ST.VERSION, seed: seed, day: day, player: null, loc: null, diplo: {}, markets: {}, merchants: {}, known: {},
            missions: null, events: [], news: [], log: [], flags: {}, settings: { difficulty: 'normal' }, course: null
        };
        world.flags = cleanFlags(raw.flags, note);
        world.loc = cleanLoc(seed, raw.loc, world.flags, note);
        world.settings = { difficulty: isObj(raw.settings) && ['easy', 'normal', 'hard'].indexOf(raw.settings.difficulty) >= 0 ? raw.settings.difficulty : 'normal' };
        world.missions = cleanMissions(raw.missions, world, note);
        const activeIds = Object.create(null);
        (world.missions.active || []).forEach(function (m) { if (m && typeof m.id === 'string') activeIds[m.id] = true; });
        world.player = cleanPlayer(raw.player, day, activeIds, note);
        let n = 0;
        keysOf(raw.diplo).forEach(function (k) {
            const g = Number(k);
            if (!/^\d{1,2}$/.test(k) || g > 63 || n >= LIMITS.DIPLO) { note('diplo'); return; }
            const d = cleanDiplo(seed, g, raw.diplo[k], note);
            if (d) { world.diplo[g] = d; n++; }
        });
        if (!world.diplo[world.loc.g]) {
            const d = cleanDiplo(seed, world.loc.g, null, function () {});
            if (d) world.diplo[world.loc.g] = d;
        }
        world.markets = cleanMarkets(raw.markets, note);
        world.merchants = cleanMerchants(raw.merchants, note);
        world.known = cleanKnown(seed, raw.known, note);
        if (!world.known[world.loc.g]) world.known[world.loc.g] = { visited: [world.loc.s], prices: {} };
        world.events = cleanEvents(seed, raw.events, note);
        world.news = cleanNews(raw.news, note);
        world.log = cleanLog(raw.log, note);
        // the effects of the crew are worked out again from its rows: ship.mods is never read from a save
        if (ST.crew) ST.crew.apply(world);
        world.course = cleanCourse(raw.course, world);
        return world;
    }

    ST.save = Object.assign(ST.save || {}, { clamp: clamp });
})(typeof window !== 'undefined' ? window : globalThis);
