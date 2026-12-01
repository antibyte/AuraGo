/* StarTrader diplomacy: relations between the major factions in 10-day epochs, wars, pacts, ownership and news. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const EPOCH_DAYS = 10;
    const MAX_NEWS_EPOCH = 6;
    const MAX_NEWS_ADVANCE = 40;
    const NEWS_PRIO = {
        war: 0, ceasefire: 1, alliance: 2, allianceEnd: 3, front: 4, pact: 5, pactEnd: 6, incident: 7, claim: 8
    };
    const NEWS_ART = { war: 'war', front: 'battle', ceasefire: 'peace', alliance: 'peace', pact: 'peace' };
    const DEED_DELTA = { marque_kill: -1, privateer_done: -2, envoy_done: 2 };
    const DEED_CAP = 10;
    const PUSH_W = { marque_kill: 1, privateer_done: 2 };
    const PUSH_MAX = 4;
    const CTX_CACHE = 3;
    const ctxCache = new Map();

    function round1(v) {
        return Math.round(v * 10) / 10;
    }

    // ---- context (precomputed per galaxy, never part of the state) ---------------------------

    function ctxOf(seed, g) {
        const gal = ST.galaxy.galaxy(seed, g);
        if (!gal) return null;
        let c = ctxCache.get(gal);
        if (c) {
            ctxCache.delete(gal);
            ctxCache.set(gal, c);
            return c;
        }
        const n = gal.systems.length;
        const m = gal.factions.length;
        const initial = new Array(m).fill(0);
        for (let s = 0; s < n; s++) if (gal.owner0[s] >= 0) initial[gal.owner0[s]] += 1;
        c = {
            gal: gal, n: n, m: m, adj: ST.routes.adjacency(gal), initial: initial,
            ceilA: initial.map(function (v) { return Math.min(Math.ceil(1.6 * v), Math.floor(0.45 * n)); }),
            floorD: initial.map(function (v) { return Math.max(3, Math.ceil(0.4 * v)); }),
            ethos: gal.factions.map(function (f) { return f.ethos; })
        };
        ctxCache.set(gal, c);
        if (ctxCache.size > CTX_CACHE) ctxCache.delete(ctxCache.keys().next().value);
        return c;
    }

    function borderMatrix(ctx, owners) {
        const m = ctx.m;
        const out = new Array(m * m).fill(0);
        for (let s = 0; s < ctx.n; s++) {
            const a = owners[s];
            if (a < 0) continue;
            const nb = ctx.adj[s];
            for (let k = 0; k < nb.length; k++) {
                const b = owners[nb[k]];
                if (b >= 0 && b !== a && nb[k] > s) {
                    out[a * m + b] += 1;
                    out[b * m + a] += 1;
                }
            }
        }
        return out;
    }

    function ownedCounts(ctx, owners) {
        const out = new Array(ctx.m).fill(0);
        for (let s = 0; s < ctx.n; s++) if (owners[s] >= 0) out[owners[s]] += 1;
        return out;
    }

    function sharedBorder(ctx, owners, a, b) {
        const out = [];
        for (let s = 0; s < ctx.n; s++) {
            const o = owners[s];
            if (o !== a && o !== b) continue;
            const want = o === a ? b : a;
            for (let k = 0; k < ctx.adj[s].length; k++) {
                if (owners[ctx.adj[s][k]] === want) {
                    out.push(s);
                    break;
                }
            }
        }
        return out;
    }

    // ---- state helpers ------------------------------------------------------------------------

    function setRel(st, a, b, v) {
        st.relations[a][b] = v;
        st.relations[b][a] = v;
    }

    function findWar(st, a, b) {
        for (let i = 0; i < st.wars.length; i++) {
            const w = st.wars[i];
            if ((w.a === a && w.b === b) || (w.a === b && w.b === a)) return w;
        }
        return null;
    }

    function findPact(st, a, b) {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        for (let i = 0; i < st.pacts.length; i++) if (st.pacts[i].a === lo && st.pacts[i].b === hi) return st.pacts[i];
        return null;
    }

    function hasTruce(st, a, b) {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        return st.truces.some(function (t) { return t.a === lo && t.b === hi; });
    }

    function isAllied(st, a, b) {
        const p = findPact(st, a, b);
        return !!p && p.kind === 'alliance';
    }

    function alliesOf(st, a) {
        const out = [];
        for (let i = 0; i < st.pacts.length; i++) {
            const p = st.pacts[i];
            if (p.kind !== 'alliance') continue;
            if (p.a === a) out.push(p.b);
            else if (p.b === a) out.push(p.a);
        }
        return out.sort(function (x, y) { return x - y; });
    }

    function warCount(st, a) {
        let n = 0;
        for (let i = 0; i < st.wars.length; i++) if (st.wars[i].a === a || st.wars[i].b === a) n += 1;
        return n;
    }

    function clampPair(st, a, b, value) {
        let v = round1(ST.util.clamp(value, -100, 100));
        v = findWar(st, a, b) ? Math.min(v, -60) : Math.max(v, -59);
        v = isAllied(st, a, b) ? Math.max(v, 60) : Math.min(v, 59);
        return v;
    }

    function affinity(ctx, a, b, border) {
        const ea = ctx.ethos[a];
        const eb = ctx.ethos[b];
        return 10 - 25 * Math.abs(ea.law - eb.law) + 15 * (ea.open + eb.open) / 2 -
            15 * Math.max(0, (ea.war + eb.war) / 2) - (border ? 10 : 0);
    }

    // ---- init ---------------------------------------------------------------------------------

    function init(seed, g) {
        const ctx = ctxOf(seed, g);
        if (!ctx) return null;
        const m = ctx.m;
        const rng = ST.rng.stream(seed, 'diplo', g, 0);
        const owners = ctx.gal.owner0.slice();
        const bc = borderMatrix(ctx, owners);
        const relations = [];
        for (let a = 0; a < m; a++) relations.push(new Array(m).fill(0));
        for (let a = 0; a < m; a++) {
            relations[a][a] = 100;
            for (let b = a + 1; b < m; b++) {
                const v = ST.util.clamp(round1(affinity(ctx, a, b, bc[a * m + b] > 0) + rng.gauss() * 12), -55, 55);
                relations[a][b] = v;
                relations[b][a] = v;
            }
        }
        return {
            g: g, epoch: 0, relations: relations, owners: owners, wars: [], lastNewsId: 0, pacts: [], truces: [],
            nudged: {}
        };
    }

    // ---- news ---------------------------------------------------------------------------------

    function say(S, rng, suffix, a, b, extra) {
        const f = S.ctx.gal.factions;
        const params = {};
        if (a !== null) {
            params.a = f[a].name;
            params.aKey = f[a].key;
        }
        if (b !== null) {
            params.b = f[b].name;
            params.bKey = f[b].key;
        }
        if (extra) Object.keys(extra).forEach(function (k) { params[k] = extra[k]; });
        const variant = rng.int(3);
        S.items.push({ suffix: suffix, key: 'startrader.news.diplo.' + suffix + '.' + variant, params: params });
    }

    function sysParams(S, s) {
        return { sys: S.ctx.gal.systems[s].name, sysId: S.ctx.gal.systems[s].id };
    }

    function finishNews(S) {
        let items = S.items;
        if (items.length > MAX_NEWS_EPOCH) {
            const order = items.map(function (it, i) { return i; }).sort(function (p, q) {
                return NEWS_PRIO[items[p].suffix] - NEWS_PRIO[items[q].suffix] || p - q;
            });
            const keep = new Set(order.slice(0, MAX_NEWS_EPOCH));
            items = items.filter(function (it, i) { return keep.has(i); });
        }
        return items.map(function (it) {
            S.st.lastNewsId += 1;
            return {
                id: 'g' + S.st.g + '-d' + S.st.lastNewsId, day: EPOCH_DAYS * S.e, g: S.st.g, kind: 'diplo.' + it.suffix,
                text: ST.util.text(it.key, it.params), art: NEWS_ART[it.suffix] || null
            };
        });
    }

    // ---- epoch steps --------------------------------------------------------------------------

    function stepDrift(S) {
        const rng = S.rs('drift');
        const st = S.st;
        for (let a = 0; a < S.ctx.m; a++) {
            for (let b = a + 1; b < S.ctx.m; b++) {
                if (findWar(st, a, b)) continue;
                const pact = findPact(st, a, b);
                let target = affinity(S.ctx, a, b, S.bc[a * S.ctx.m + b] > 0);
                if (pact) target += pact.kind === 'alliance' ? 60 : 10;
                target = Math.min(70, target);
                const r = st.relations[a][b];
                setRel(st, a, b, r + 0.15 * (target - r) + rng.gauss() * 4);
            }
        }
    }

    function stepIncident(S) {
        const rng = S.rs('incident');
        const st = S.st;
        const m = S.ctx.m;
        const pairs = [];
        for (let a = 0; a < m; a++) {
            for (let b = a + 1; b < m; b++) {
                if (S.bc[a * m + b] > 0 && !findWar(st, a, b)) pairs.push([a, b]);
            }
        }
        let hits = 0;
        const order = rng.shuffle(pairs);
        for (let i = 0; i < order.length && hits < 2; i++) {
            const a = order[i][0];
            const b = order[i][1];
            const p = 0.12 + 0.10 * Math.max(0, (S.ctx.ethos[a].war + S.ctx.ethos[b].war) / 2) - (findPact(st, a, b) ? 0.05 : 0);
            if (!rng.chance(p)) continue;
            hits += 1;
            setRel(st, a, b, st.relations[a][b] - rng.range(8, 18));
            const sys = rng.pick(sharedBorder(S.ctx, st.owners, a, b));
            say(S, rng, 'incident', a, b, sysParams(S, sys));
        }
    }

    function stepPact(S) {
        const rng = S.rs('pact');
        const st = S.st;
        const m = S.ctx.m;
        for (let a = 0; a < m; a++) {
            for (let b = a + 1; b < m; b++) {
                const pact = findPact(st, a, b);
                const r = st.relations[a][b];
                if (pact) {
                    if (pact.kind === 'trade' && r < 5) {
                        st.pacts.splice(st.pacts.indexOf(pact), 1);
                        say(S, rng, 'pactEnd', a, b, null);
                    }
                    continue;
                }
                if (findWar(st, a, b) || r < 25 || S.ctx.ethos[a].open <= -0.2 || S.ctx.ethos[b].open <= -0.2) continue;
                if (!rng.chance(0.15)) continue;
                st.pacts.push({ a: a, b: b, kind: 'trade', since: S.e });
                setRel(st, a, b, r + 6);
                say(S, rng, 'pact', a, b, null);
            }
        }
    }

    function allianceSize(st, start, extraA, extraB) {
        const seen = new Set([start]);
        const queue = [start];
        for (let q = 0; q < queue.length; q++) {
            const u = queue[q];
            let next = alliesOf(st, u);
            if (u === extraA) next = next.concat([extraB]);
            if (u === extraB) next = next.concat([extraA]);
            for (let i = 0; i < next.length; i++) {
                if (!seen.has(next[i])) {
                    seen.add(next[i]);
                    queue.push(next[i]);
                }
            }
        }
        return seen.size;
    }

    function allianceAllowed(S, a, b) {
        const st = S.st;
        const aa = alliesOf(st, a);
        const ab = alliesOf(st, b);
        if (aa.length >= 2 || ab.length >= 2) return false;
        if (allianceSize(st, a, a, b) > S.ctx.m - 2) return false;
        return !aa.some(function (x) { return findWar(st, b, x); }) && !ab.some(function (x) { return findWar(st, a, x); });
    }

    // Spec note: contract invariant 11 (allied pairs are clamped to R >= 60) takes precedence over the
    // "R < 45 ends an alliance" clause of rule 6, so the end branch below is unreachable by design and kept
    // only as a defensive guard for hand-edited state.
    function stepAlliance(S) {
        const rng = S.rs('alliance');
        const st = S.st;
        const m = S.ctx.m;
        for (let a = 0; a < m; a++) {
            for (let b = a + 1; b < m; b++) {
                const pact = findPact(st, a, b);
                if (pact && pact.kind === 'alliance' && st.relations[a][b] < 45) {
                    st.pacts.splice(st.pacts.indexOf(pact), 1);
                    say(S, rng, 'allianceEnd', a, b, null);
                }
            }
        }
        for (let a = 0; a < m; a++) {
            for (let b = a + 1; b < m; b++) {
                const pact = findPact(st, a, b);
                if (!pact || pact.kind !== 'trade' || S.e - pact.since < 3 || st.relations[a][b] < 55) continue;
                if (!allianceAllowed(S, a, b) || !rng.chance(0.12)) continue;
                pact.kind = 'alliance';
                pact.since = S.e;
                setRel(st, a, b, Math.max(st.relations[a][b], 60));
                say(S, rng, 'alliance', a, b, null);
            }
        }
    }

    function peaceAfter(st, m, a, b) {
        for (let x = 0; x < m; x++) {
            if (x !== a && x !== b && warCount(st, x) === 0) return true;
        }
        return false;
    }

    function stepWar(S) {
        const rng = S.rs('war');
        const st = S.st;
        const m = S.ctx.m;
        if (S.e < 3 || st.wars.length >= Math.floor(m / 2)) return;
        for (let a = 0; a < m; a++) {
            for (let b = a + 1; b < m; b++) {
                if (S.bc[a * m + b] === 0 || st.relations[a][b] > -50 || findWar(st, a, b)) continue;
                if (isAllied(st, a, b) || hasTruce(st, a, b) || warCount(st, a) >= 2 || warCount(st, b) >= 2) continue;
                if (!peaceAfter(st, m, a, b)) continue;
                const wa = S.ctx.ethos[a].war;
                const wb = S.ctx.ethos[b].war;
                if (!rng.chance(0.08 + 0.22 * Math.max(0, Math.max(wa, wb)))) continue;
                const aggressor = wb > wa ? b : a;
                const defender = aggressor === a ? b : a;
                declareWar(S, rng, aggressor, defender);
                return;
            }
        }
    }

    function declareWar(S, rng, aggressor, defender) {
        const st = S.st;
        setRel(st, aggressor, defender, Math.min(st.relations[aggressor][defender], -65));
        st.wars.push({ a: aggressor, b: defender, since: S.e, exhaustion: 0 });
        const pact = findPact(st, aggressor, defender);
        if (pact) st.pacts.splice(st.pacts.indexOf(pact), 1);
        alliesOf(st, defender).forEach(function (ally) {
            if (ally !== aggressor) setRel(st, ally, aggressor, st.relations[ally][aggressor] - 10);
        });
        say(S, rng, 'war', aggressor, defender, null);
    }

    function strength(S, counts, war, x) {
        const owns = S.st.owners[S.ctx.gal.factions[x].capital] === x ? 5 : 0;
        return counts[x] * (1 + 0.3 * S.ctx.ethos[x].war) * (1 - war.exhaustion / 200) + owns;
    }

    function frontTargets(S, attacker, defender) {
        const out = [];
        const capital = S.ctx.gal.factions[defender].capital;
        const owners = S.st.owners;
        for (let s = 0; s < S.ctx.n; s++) {
            if (owners[s] !== defender || s === capital) continue;
            const nb = S.ctx.adj[s];
            for (let k = 0; k < nb.length; k++) {
                if (owners[nb[k]] === attacker) {
                    out.push(s);
                    break;
                }
            }
        }
        return out;
    }

    function pushOf(st, a, b) {
        return st.push && st.push[a + '>' + b] ? st.push[a + '>' + b] : 0;
    }

    function stepFront(S) {
        const rng = S.rs('front');
        S.flips = S.st.wars.map(function () { return 0; });
        const counts = ownedCounts(S.ctx, S.st.owners);
        S.st.wars.forEach(function (war, wi) {
            for (let attempt = 0; attempt < 2; attempt++) {
                const sa = strength(S, counts, war, war.a);
                const sb = strength(S, counts, war, war.b);
                const adv = (sa - sb) / (sa + sb);
                const pa = pushOf(S.st, war.a, war.b);
                const pb = pushOf(S.st, war.b, war.a);
                const aIsAttacker = rng.chance(ST.util.clamp(0.5 + 0.6 * adv + 0.08 * (pa - pb), 0.15, 0.85));
                const att = aIsAttacker ? war.a : war.b;
                const def = aIsAttacker ? war.b : war.a;
                if (counts[def] <= S.ctx.floorD[def] || counts[att] >= S.ctx.ceilA[att]) continue;
                const targets = frontTargets(S, att, def);
                if (!targets.length) continue;
                const s = rng.pick(targets);
                if (!rng.chance(0.40 + 0.05 * pushOf(S.st, att, def))) continue;
                S.st.owners[s] = att;
                counts[att] += 1;
                counts[def] -= 1;
                S.flips[wi] += 1;
                say(S, rng, 'front', att, def, sysParams(S, s));
            }
        });
    }

    function stepExhaust(S) {
        const rng = S.rs('exhaust');
        const st = S.st;
        const keep = [];
        st.wars.forEach(function (war, wi) {
            war.exhaustion += 7 + 3 * S.flips[wi];
            const forced = war.exhaustion >= 100 || S.e - war.since >= 15;
            const chance = war.exhaustion >= 35 && rng.chance((war.exhaustion - 35) / 100);
            if (!forced && !chance) {
                keep.push(war);
                return;
            }
            setRel(st, war.a, war.b, -45);
            st.truces.push({ a: Math.min(war.a, war.b), b: Math.max(war.a, war.b), until: S.e + 8 });
            say(S, rng, 'ceasefire', war.a, war.b, { days: { days: Math.max(1, Math.round(EPOCH_DAYS * (S.e - war.since))) } });
        });
        st.wars = keep;
    }

    function stepClaim(S) {
        const rng = S.rs('claim');
        const st = S.st;
        const counts = ownedCounts(S.ctx, st.owners);
        let unowned = S.ctx.n - ST.util.sum(counts);
        const limit = Math.ceil(0.10 * S.ctx.n);
        for (let a = 0; a < S.ctx.m; a++) {
            if (unowned <= limit) break;
            if (warCount(st, a) > 0 || counts[a] >= S.ctx.ceilA[a] || !rng.chance(0.06)) continue;
            const opts = [];
            for (let s = 0; s < S.ctx.n; s++) {
                if (st.owners[s] !== -1) continue;
                if (S.ctx.adj[s].some(function (t) { return st.owners[t] === a; })) opts.push(s);
            }
            if (!opts.length) continue;
            const s = rng.pick(opts);
            st.owners[s] = a;
            counts[a] += 1;
            unowned -= 1;
            say(S, rng, 'claim', a, null, sysParams(S, s));
        }
    }

    function runEpoch(seed, ctx, st, e) {
        const S = {
            ctx: ctx, st: st, e: e, items: [], flips: [], bc: null,
            rs: function (step) { return ST.rng.stream(seed, 'diplo', st.g, e, step); }
        };
        st.truces = st.truces.filter(function (t) { return t.until > e; });
        S.bc = borderMatrix(ctx, st.owners);
        stepDrift(S);
        stepIncident(S);
        stepPact(S);
        stepAlliance(S);
        stepWar(S);
        stepFront(S);
        stepExhaust(S);
        stepClaim(S);
        for (let a = 0; a < ctx.m; a++) {
            for (let b = a + 1; b < ctx.m; b++) setRel(st, a, b, clampPair(st, a, b, st.relations[a][b]));
        }
        st.nudged = {};
        delete st.push;
        st.epoch = e;
        return finishNews(S);
    }

    function advance(seed, state, toDay) {
        const ctx = ctxOf(seed, state.g);
        const last = Math.floor(toDay / EPOCH_DAYS);
        const out = [];
        if (!ctx || !(last > state.epoch)) return out;
        for (let e = state.epoch + 1; e <= last; e++) {
            const news = runEpoch(seed, ctx, state, e);
            for (let i = 0; i < news.length; i++) out.push(news[i]);
        }
        return out.length > MAX_NEWS_ADVANCE ? out.slice(out.length - MAX_NEWS_ADVANCE) : out;
    }

    // ---- queries ------------------------------------------------------------------------------

    /** Resolves a major index or a faction key to { t: 'm', i } | { t: 'c' } | null. */
    function refOf(state, x) {
        const m = state.relations.length;
        if (typeof x === 'number') return Number.isInteger(x) && x >= 0 && x < m ? { t: 'm', i: x } : null;
        const hit = typeof x === 'string' ? /^g(\d+)-([fc])(\d+)$/.exec(x) : null;
        if (!hit || Number(hit[1]) !== state.g) return null;
        if (hit[2] === 'c') return { t: 'c', i: Number(hit[3]) };
        const i = Number(hit[3]);
        return i < m ? { t: 'm', i: i } : null;
    }

    function relation(state, a, b) {
        const ra = refOf(state, a);
        const rb = refOf(state, b);
        if (!ra || !rb) return 0;
        if (ra.t === 'c' && rb.t === 'c') return 0;
        if (ra.t === 'c' || rb.t === 'c') return -70;
        return state.relations[ra.i][rb.i];
    }

    function stance(state, a, b) {
        const ra = refOf(state, a);
        const rb = refOf(state, b);
        if (!ra || !rb) return 'neutral';
        if (ra.t === 'c' && rb.t === 'c') return 'neutral';
        if (ra.t === 'c' || rb.t === 'c') return 'hostile';
        const r = state.relations[ra.i][rb.i];
        if (r >= 60) return 'allied';
        if (r >= 20) return 'friendly';
        if (r > -20) return 'neutral';
        return r > -60 ? 'hostile' : 'war';
    }

    function atWar(state, a, b) {
        const ra = refOf(state, a);
        const rb = refOf(state, b);
        return !!ra && !!rb && ra.t === 'm' && rb.t === 'm' && !!findWar(state, ra.i, rb.i);
    }

    function ownerOf(state, s) {
        return s >= 0 && s < state.owners.length ? state.owners[s] : -1;
    }

    function ownerKey(seed, state, s) {
        const o = ownerOf(state, s);
        return o >= 0 ? 'g' + state.g + '-f' + o : null;
    }

    function enemiesOf(state, a) {
        const out = [];
        for (let i = 0; i < state.wars.length; i++) {
            if (state.wars[i].a === a) out.push(state.wars[i].b);
            else if (state.wars[i].b === a) out.push(state.wars[i].a);
        }
        return out.sort(function (x, y) { return x - y; });
    }

    function borders(seed, state) {
        const ctx = ctxOf(seed, state.g);
        const out = [];
        if (!ctx) return out;
        const bc = borderMatrix(ctx, state.owners);
        for (let a = 0; a < ctx.m; a++) {
            for (let b = a + 1; b < ctx.m; b++) if (bc[a * ctx.m + b] > 0) out.push({ a: a, b: b, count: bc[a * ctx.m + b] });
        }
        return out;
    }

    function frontline(seed, state, s) {
        const ctx = ctxOf(seed, state.g);
        const x = ownerOf(state, s);
        if (!ctx || x < 0 || s >= ctx.n) return null;
        let enemy = -1;
        const nb = ctx.adj[s];
        for (let k = 0; k < nb.length; k++) {
            const y = state.owners[nb[k]];
            if (y >= 0 && y !== x && findWar(state, x, y) && (enemy < 0 || y < enemy)) enemy = y;
        }
        return enemy < 0 ? null : { a: x, b: enemy, since: findWar(state, x, enemy).since };
    }

    function security(seed, state, s) {
        const ctx = ctxOf(seed, state.g);
        if (!ctx || s < 0 || s >= ctx.n) return 0;
        let v = ctx.gal.systems[s].security0;
        const owner = state.owners[s];
        if (frontline(seed, state, s)) v -= 2;
        else if (owner >= 0 && warCount(state, owner) > 0) v -= 1;
        if (owner >= 0 && owner !== ctx.gal.owner0[s]) v -= 1;
        if (ctx.gal.owner0[s] >= 0 && owner < 0) v = Math.min(v, 1);
        return ST.util.clamp(v, 0, 5);
    }

    function traffic(seed, state, s) {
        const ctx = ctxOf(seed, state.g);
        if (!ctx || s < 0 || s >= ctx.n) return 0;
        let v = ctx.gal.systems[s].traffic0;
        const owner = state.owners[s];
        if (frontline(seed, state, s)) v -= 2;
        else if (owner >= 0 && warCount(state, owner) > 0) v -= 1;
        if (owner >= 0 && state.pacts.some(function (p) { return p.a === owner || p.b === owner; })) v += 1;
        return ST.util.clamp(v, 0, 5);
    }

    // ---- player influence ---------------------------------------------------------------------

    function majorPair(state, a, b) {
        const ra = refOf(state, a);
        const rb = refOf(state, b);
        if (!ra || !rb || ra.t !== 'm' || rb.t !== 'm' || ra.i === rb.i) return null;
        return { a: ra.i, b: rb.i };
    }

    function nudge(state, a, b, delta) {
        const p = majorPair(state, a, b);
        if (!p) return relation(state, a, b);
        const v = clampPair(state, p.a, p.b, state.relations[p.a][p.b] + delta);
        setRel(state, p.a, p.b, v);
        return v;
    }

    function deed(state, kind, a, b) {
        const p = majorPair(state, a, b);
        const delta = Object.prototype.hasOwnProperty.call(DEED_DELTA, kind) ? DEED_DELTA[kind] : 0;
        if (!p || delta === 0) return 0;
        const w = PUSH_W[kind] || 0;
        if (w > 0) {
            if (!state.push) state.push = {};
            const pk = p.a + '>' + p.b;
            state.push[pk] = Math.min(PUSH_MAX, (state.push[pk] || 0) + w);
        }
        const key = Math.min(p.a, p.b) + '-' + Math.max(p.a, p.b);
        const used = state.nudged[key] || 0;
        const capped = ST.util.clamp(used + delta, -DEED_CAP, DEED_CAP) - used;
        if (capped === 0) return 0;
        const before = state.relations[p.a][p.b];
        const after = nudge(state, p.a, p.b, capped);
        state.nudged[key] = used + capped;
        return round1(after - before);
    }

    ST.diplomacy = {
        EPOCH_DAYS: EPOCH_DAYS,
        init: init,
        advance: advance,
        relation: relation,
        stance: stance,
        ownerOf: ownerOf,
        ownerKey: ownerKey,
        atWar: atWar,
        enemiesOf: enemiesOf,
        allies: alliesOf,
        borders: borders,
        security: security,
        traffic: traffic,
        nudge: nudge,
        deed: deed,
        frontline: frontline,
        clearCache: function () { ctxCache.clear(); }
    };
})(typeof window !== 'undefined' ? window : globalThis);
