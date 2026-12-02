/* StarTrader factions: major factions, capitals, territories, colours, emblems and pirate clans with their havens. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const ARCHETYPES = ['league', 'empire', 'republic', 'technocracy', 'theocracy', 'syndicate', 'union', 'nomads', 'clans'];
    const ETHOS = {
        league: { law: 0.4, war: -0.2, open: 0.7 }, empire: { law: 0.7, war: 0.6, open: -0.3 },
        republic: { law: 0.5, war: -0.1, open: 0.5 }, technocracy: { law: 0.6, war: 0, open: 0.2 },
        theocracy: { law: 0.8, war: 0.3, open: -0.6 }, syndicate: { law: -0.3, war: 0.1, open: 0.6 },
        union: { law: 0.3, war: 0.2, open: 0 }, nomads: { law: -0.2, war: 0.2, open: 0.3 },
        clans: { law: -0.4, war: 0.7, open: -0.4 }
    };
    const ARCH_WEIGHT = {
        empire: 1.2, republic: 1.2, league: 1, technocracy: 1, union: 1, theocracy: 0.9, syndicate: 0.9, nomads: 0.8,
        clans: 0.8
    };
    const SIZE_ARCH = {
        empire: 1.3, republic: 1.1, league: 1.1, technocracy: 1.0, union: 1.0, theocracy: 0.9, syndicate: 0.9,
        nomads: 0.8, clans: 0.8
    };
    const MAJOR_COUNTS = [4, 5, 6, 7];
    const MAJOR_COUNT_WEIGHT = [25, 35, 25, 15];
    const CLAN_ETHOS = { law: -0.9, war: 0.8, open: 0.1 };
    const PLANET_KINDS = { terran: 1, ocean: 1, jungle: 1, desert: 1, tundra: 1, ice: 1, barren: 1, toxic: 1, lava: 1 };
    const HAVEN_KIND_WEIGHT = { asteroid: 3, station: 3, barren: 2, toxic: 2 };
    const MAX_SHARE = 0.40;

    function hsl(h, s, l) {
        return ST.galaxy.hsl(h, s, l);
    }

    function cdist(hexA, hexB) {
        const a = ST.util.rgb(hexA);
        const b = ST.util.rgb(hexB);
        const dr = a[0] - b[0];
        const dg = a[1] - b[1];
        const db = a[2] - b[2];
        return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db);
    }

    function round2(v) {
        return Math.round(v * 100) / 100;
    }

    function cleanShort(short, name) {
        let s = String(short || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
        if (s.length < 2) s = String(name || 'XX').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
        return s.length < 2 ? 'XX' : s;
    }

    // A name already used in this galaxy is redrawn from a separate stream (the main streams stay untouched, so every
    // other draw is identical); if twelve tries all collide, a roman numeral makes the name unique for sure.
    const ROMAN = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

    function uniqueName(seed, g, tag, i, nm, used, draw) {
        if (!used.has(nm.name)) return nm;
        const rng = ST.rng.stream(seed, 'gal', g, tag, i);
        for (let t = 0; t < 12; t++) {
            const alt = draw(rng);
            if (alt && !used.has(alt.name)) return alt;
        }
        for (let k = 0; k < ROMAN.length; k++) {
            const name = nm.name + ' ' + ROMAN[k];
            if (!used.has(name)) return { name: name, short: nm.short };
        }
        return { name: nm.name + ' ' + (used.size + 2), short: nm.short };
    }

    // ---- binary heap for the territory growth -------------------------------------------------

    function less(a, b) {
        if (a[0] !== b[0]) return a[0] < b[0];
        if (a[1] !== b[1]) return a[1] < b[1];
        return a[2] < b[2];
    }

    function heapPush(h, item) {
        h.push(item);
        let i = h.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (!less(h[i], h[p])) break;
            const t = h[i];
            h[i] = h[p];
            h[p] = t;
            i = p;
        }
    }

    function heapPop(h) {
        const top = h[0];
        const last = h.pop();
        if (h.length > 0) {
            h[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1;
                const r = l + 1;
                let m = i;
                if (l < h.length && less(h[l], h[m])) m = l;
                if (r < h.length && less(h[r], h[m])) m = r;
                if (m === i) break;
                const t = h[i];
                h[i] = h[m];
                h[m] = t;
                i = m;
            }
        }
        return top;
    }

    // ---- capitals (rule 2) --------------------------------------------------------------------

    function bestPlanetSite(galaxy, s) {
        const sys = galaxy.systems[s];
        const sites = galaxy.sites[s].slice().sort(function (a, b) { return a - b; });
        let best = -1;
        let bestW = -1;
        for (let i = 0; i < sites.length; i++) {
            const kind = sys.bodies[sites[i]].kind;
            if (!PLANET_KINDS[kind]) continue;
            const w = ST.galaxyLayout.SITE_WEIGHT[kind] || 1;
            if (w > bestW) {
                bestW = w;
                best = sites[i];
            }
        }
        return { index: best, weight: bestW };
    }

    function capitalCandidates(galaxy) {
        const out = [];
        for (let s = 0; s < galaxy.systems.length; s++) {
            if (galaxy.systems[s].gate) continue;
            const site = bestPlanetSite(galaxy, s);
            if (site.index < 0) continue;
            out.push({ s: s, score: site.weight + 0.5 * galaxy.sites[s].length });
        }
        return out;
    }

    function hopsFrom(adj, src) {
        const d = new Array(adj.length).fill(Infinity);
        d[src] = 0;
        const queue = [src];
        for (let q = 0; q < queue.length; q++) {
            const u = queue[q];
            for (let i = 0; i < adj[u].length; i++) {
                if (d[adj[u][i]] === Infinity) {
                    d[adj[u][i]] = d[u] + 1;
                    queue.push(adj[u][i]);
                }
            }
        }
        return d;
    }

    function tryCapitals(rng, galaxy, adj, cands, maxScore, m, dmin, minHops, hopMemo) {
        const hopsOf = function (s) {
            if (!hopMemo.has(s)) hopMemo.set(s, hopsFrom(adj, s));
            return hopMemo.get(s);
        };
        if (cands.length === 0) return null;
        let first = null;
        let firstScore = -Infinity;
        for (let i = 0; i < cands.length; i++) {
            const v = cands[i].score + 2 * rng.next();
            if (v > firstScore) {
                firstScore = v;
                first = cands[i];
            }
        }
        const caps = [first.s];
        const hops = [hopsOf(first.s)];
        while (caps.length < m) {
            let best = null;
            let bestV = -Infinity;
            for (let i = 0; i < cands.length; i++) {
                const c = cands[i];
                let minD = Infinity;
                let ok = true;
                for (let k = 0; k < caps.length && ok; k++) {
                    const d = ST.routes.distance(galaxy, c.s, caps[k]);
                    if (d < dmin || hops[k][c.s] < minHops) ok = false;
                    minD = Math.min(minD, d);
                }
                if (!ok) continue;
                const v = minD * (0.6 + 0.4 * c.score / maxScore);
                if (v > bestV) {
                    bestV = v;
                    best = c;
                }
            }
            if (!best) return null;
            caps.push(best.s);
            hops.push(hopsOf(best.s));
        }
        return caps;
    }

    function dminFor(m) {
        return Math.max(150, 0.30 * Math.sqrt(1e6 * 0.6 / m));
    }

    function pickCapitals(rng, galaxy, adj, m0) {
        const cands = capitalCandidates(galaxy);
        let maxScore = 1;
        for (let i = 0; i < cands.length; i++) maxScore = Math.max(maxScore, cands[i].score);
        const hopMemo = new Map();
        let m = m0;
        let dmin = dminFor(m);
        if (cands.length === 0) return [];
        while (m >= 1) {
            const caps = tryCapitals(rng, galaxy, adj, cands, maxScore, m, dmin, 3, hopMemo);
            if (caps) return caps;
            if (dmin > 150 + 1e-9) {
                dmin = Math.max(150, dmin * 0.85);
            } else {
                m -= 1;
                if (m >= 1) dmin = dminFor(m);
            }
        }
        return [];
    }

    // ---- territory (rule 3) -------------------------------------------------------------------

    function growTerritory(seed, galaxy, adj, caps, targets0) {
        const n = galaxy.systems.length;
        const m = caps.length;
        const owner = new Array(n).fill(-1);
        const depth = new Array(n).fill(-1);
        const costOf = new Array(n).fill(0);
        const count = new Array(m).fill(0);
        const targets = targets0.slice();
        const maxTotal = Math.floor(0.9 * n);
        const heap = [];
        let total = 0;
        const edgeCache = new Map();
        const terrBase = ST.rng.seedOf(seed, 'terr', galaxy.g);

        function edge(a, b) {
            const lo = Math.min(a, b);
            const hi = Math.max(a, b);
            const key = lo * 256 + hi;
            let c = edgeCache.get(key);
            if (c === undefined) {
                c = ST.routes.distance(galaxy, lo, hi) *
                    (0.8 + 0.4 * ST.rng.mix(ST.rng.mix(terrBase, lo), hi) / 4294967296);
                edgeCache.set(key, c);
            }
            return c;
        }

        function expand(f, s) {
            for (let i = 0; i < adj[s].length; i++) {
                const t = adj[s][i];
                if (owner[t] === -1) heapPush(heap, [costOf[s] + edge(s, t), f, t, depth[s]]);
            }
        }

        function claimNearest(f) {
            let best = null;
            for (let s = 0; s < n; s++) {
                if (owner[s] !== f) continue;
                for (let i = 0; i < adj[s].length; i++) {
                    const t = adj[s][i];
                    if (owner[t] !== -1) continue;
                    const c = costOf[s] + edge(s, t);
                    if (!best || c < best.c || (c === best.c && t < best.t)) best = { c: c, t: t, s: s };
                }
            }
            if (!best) return false;
            owner[best.t] = f;
            depth[best.t] = depth[best.s] + 1;
            costOf[best.t] = best.c;
            count[f] += 1;
            total += 1;
            return true;
        }

        function drain() {
            while (heap.length > 0) {
                const e = heapPop(heap);
                const f = e[1];
                const s = e[2];
                if (owner[s] !== -1 || count[f] >= targets[f] || total >= maxTotal) continue;
                owner[s] = f;
                depth[s] = e[3] + 1;
                costOf[s] = e[0];
                count[f] += 1;
                total += 1;
                expand(f, s);
            }
        }

        for (let f = 0; f < m; f++) {
            owner[caps[f]] = f;
            depth[caps[f]] = 0;
            count[f] = 1;
            total += 1;
        }
        // Seed round (kept deliberately, see report): each faction takes its three cheapest free neighbours in turn,
        // so no capital is boxed in and every major keeps >= 3 systems (contract diplomacy invariant 11).
        for (let round = 0; round < 3; round++) for (let f = 0; f < m; f++) claimNearest(f);
        for (let s = 0; s < n; s++) if (owner[s] >= 0) expand(owner[s], s);
        drain();
        const cap = Math.floor(MAX_SHARE * n);
        for (let round = 0; round < 5 && n - total > 0.25 * n; round++) {
            for (let f = 0; f < m; f++) targets[f] = Math.min(cap, Math.ceil(targets[f] * 1.1));
            for (let s = 0; s < n; s++) if (owner[s] >= 0) expand(owner[s], s);
            drain();
        }
        return { owner: owner, depth: depth };
    }

    // ---- colours (rules 4-6) ------------------------------------------------------------------

    function hexOf(c) {
        return hsl(c.h, c.s, c.l);
    }

    function repairB(a, b) {
        const ha = hexOf(a);
        for (let step = 0; step < 3 && cdist(ha, hexOf(b)) < 180; step++) {
            b.l = a.l < 0.5 ? 0.90 : 0.15;
            if (step > 0) b.s = 0.1;
            if (step > 1) b.l = a.l < 0.5 ? 0.97 : 0.04;
        }
    }

    function makeLivery(rng, hue) {
        const a = { h: hue, s: rng.range(0.62, 0.78), l: rng.range(0.46, 0.58) };
        const u = rng.next();
        let b;
        if (u < 0.5) b = { h: hue + rng.range(-20, 20), s: 0.25, l: 0.84 };
        else if (u < 0.8) b = { h: hue + 150, s: 0.45, l: 0.22 };
        else b = { h: hue + 180, s: 0.70, l: 0.60 };
        repairB(a, b);
        return { a: a, b: b, hue: hue };
    }

    function neighbourPairs(adj, owner, m) {
        const near = [];
        for (let i = 0; i < m; i++) near.push(new Array(m).fill(false));
        for (let s = 0; s < adj.length; s++) {
            if (owner[s] < 0) continue;
            for (let k = 0; k < adj[s].length; k++) {
                const o = owner[adj[s][k]];
                if (o >= 0 && o !== owner[s]) near[owner[s]][o] = true;
            }
        }
        return near;
    }

    function assignHues(rng, near, m) {
        const h0 = rng.next() * 360;
        const slots = [];
        for (let j = 0; j < m; j++) slots.push((h0 + j * 360 / m) % 360);
        const taken = new Array(m).fill(false);
        const slotOf = new Array(m).fill(-1);
        const hues = [];
        for (let i = 0; i < m; i++) {
            let bestJ = -1;
            let bestD = -1;
            for (let j = 0; j < m; j++) {
                if (taken[j]) continue;
                let minD = 360;
                for (let k = 0; k < i; k++) {
                    if (!near[i][k]) continue;
                    const diff = Math.abs(slots[j] - slots[slotOf[k]]);
                    minD = Math.min(minD, Math.min(diff, 360 - diff));
                }
                if (minD > bestD + 1e-9) {
                    bestD = minD;
                    bestJ = j;
                }
            }
            taken[bestJ] = true;
            slotOf[i] = bestJ;
            hues.push((slots[bestJ] + rng.range(-8, 8) + 360) % 360);
        }
        return hues;
    }

    function separate(colors, i, j, limit, m) {
        const keepL = colors[j].a.l;
        const keepH = colors[j].a.h;
        const lighter = colors[i].a.l > keepL;
        const tries = [
            function () { colors[j].a.l = ST.util.clamp(keepL + (lighter ? -0.14 : 0.14), 0.12, 0.88); },
            function () { colors[j].a.l = ST.util.clamp(keepL + (lighter ? -0.24 : 0.24), 0.12, 0.88); },
            function () { colors[j].a.l = keepL; colors[j].a.h = keepH + 180 / m; }
        ];
        for (let t = 0; t < tries.length; t++) {
            if (cdist(hexOf(colors[i].a), hexOf(colors[j].a)) >= limit) break;
            tries[t]();
        }
        for (let extra = 0; extra < 12 && cdist(hexOf(colors[i].a), hexOf(colors[j].a)) < limit; extra++) {
            colors[j].a.h += 180 / m;
            colors[j].a.l = ST.util.clamp(keepL + (extra % 2 === 0 ? 0.1 : -0.1), 0.12, 0.88);
        }
        repairB(colors[j].a, colors[j].b);
    }

    function enforceContrast(colors, near, m) {
        for (let pass = 0; pass < 3; pass++) {
            for (let i = 0; i < m; i++) {
                for (let j = i + 1; j < m; j++) {
                    const limit = near[i][j] ? 120 : 60;
                    if (cdist(hexOf(colors[i].a), hexOf(colors[j].a)) < limit) separate(colors, i, j, limit, m);
                }
            }
        }
    }

    // ---- major factions (rules 1-7) -----------------------------------------------------------

    function drawArchetypes(rng, m) {
        const pool = ARCHETYPES.slice();
        const out = [];
        for (let i = 0; i < m; i++) {
            const a = rng.weighted(pool, function (k) { return ARCH_WEIGHT[k]; });
            pool.splice(pool.indexOf(a), 1);
            out.push(a);
        }
        return out;
    }

    function drawEthos(rng, arch) {
        const base = ETHOS[arch];
        const out = {};
        ['law', 'war', 'open'].forEach(function (k) {
            out[k] = round2(ST.util.clamp(base[k] + rng.gauss() * 0.15, -1, 1));
        });
        return out;
    }

    function computeTargets(rng, arch, n) {
        const share = rng.range(0.75, 0.90);
        const w = arch.map(function (a) { return rng.range(0.7, 1.3) * SIZE_ARCH[a]; });
        const sum = ST.util.sum(w);
        const cap = Math.floor(MAX_SHARE * n);
        return w.map(function (x) { return ST.util.clamp(Math.max(4, Math.round(share * n * x / sum)), 4, cap); });
    }

    function capitalDockOf(galaxy, s) {
        const site = bestPlanetSite(galaxy, s);
        return galaxy.systems[s].bodies[site.index].id;
    }

    function build(seed, galaxy) {
        const g = galaxy.g;
        const n = galaxy.systems.length;
        const rng = ST.rng.stream(seed, 'gal', g, 'fac');
        const adj = ST.routes.adjacency(galaxy);
        const m0 = Math.min(rng.weighted(MAJOR_COUNTS, function (v, i) { return MAJOR_COUNT_WEIGHT[i]; }), Math.floor(n / 12));
        const archAll = drawArchetypes(rng, m0);
        const ethosAll = archAll.map(function (a) { return drawEthos(rng, a); });
        const namesAll = archAll.map(function (a) { return ST.names.faction(rng, a); });
        const caps = pickCapitals(rng, galaxy, adj, m0);
        const m = caps.length;
        if (m === 0) {
            galaxy.factions = [];
            galaxy.owner0 = new Array(n).fill(-1);
            return { depth: new Array(n).fill(-1) };
        }
        const arch = archAll.slice(0, m);
        const land = growTerritory(seed, galaxy, adj, caps, computeTargets(rng, arch, n));
        const near = neighbourPairs(adj, land.owner, m);
        const hues = assignHues(rng, near, m);
        const colors = hues.map(function (h) { return makeLivery(rng, h); });
        enforceContrast(colors, near, m);
        const emblems = rng.shuffle(Array.from({ length: 20 }, function (v, i) { return i; }));
        const out = [];
        const usedNames = new Set();
        for (let i = 0; i < m; i++) {
            const c = colors[i];
            const nm = uniqueName(seed, g, 'fac-name', i, namesAll[i], usedNames, function (r) { return ST.names.faction(r, arch[i]); });
            usedNames.add(nm.name);
            out.push({
                key: 'g' + g + '-f' + i, g: g, index: i, kind: 'major', name: nm.name,
                short: cleanShort(nm.short, nm.name), archetype: arch[i], ethos: ethosAll[i],
                colors: { a: hexOf(c.a), b: hexOf(c.b), glow: hsl(c.hue + 20, 1, 0.65) }, emblem: emblems[i],
                capital: caps[i], capitalDock: capitalDockOf(galaxy, caps[i]), havens: []
            });
        }
        galaxy.factions = out;
        galaxy.owner0 = land.owner;
        return { depth: land.depth };
    }

    // ---- pirate clans (rules 8-9) -------------------------------------------------------------

    function haven(galaxy, level) {
        const caps = {};
        galaxy.factions.forEach(function (f) { caps[f.capital] = true; });
        const out = [];
        for (let s = 0; s < galaxy.systems.length; s++) {
            const sys = galaxy.systems[s];
            if (caps[s]) continue;
            if (level === 0 && (sys.security0 > 1 || sys.gate)) continue;
            if (level === 1 && (sys.security0 > 2 || sys.gate)) continue;
            for (let i = 0; i < sys.bodies.length; i++) if (sys.bodies[i].dock) out.push({ s: s, dock: sys.bodies[i].dock, kind: sys.bodies[i].kind });
        }
        return out;
    }

    function clanColors(rng) {
        const a = { h: rng.next() * 360, s: 0.15, l: 0.18 };
        const bh = rng.pick([0, 12, 28, 95, 280]);
        const b = { h: bh, s: 0.90, l: 0.50 };
        repairB(a, b);
        return { a: hexOf(a), b: hexOf(b), glow: hsl(bh, 1, 0.6) };
    }

    function farthestFirst(galaxy, pool, taken, anchors) {
        let best = null;
        let bestD = -1;
        for (let i = 0; i < pool.length; i++) {
            const c = pool[i];
            if (taken.has(c.s)) continue;
            let minD = Infinity;
            for (let k = 0; k < anchors.length; k++) minD = Math.min(minD, ST.routes.distance(galaxy, c.s, anchors[k]));
            if (minD > bestD + 1e-9) {
                bestD = minD;
                best = c;
            }
        }
        return best;
    }

    function extraHavens(rng, galaxy, pool, taken, first, want) {
        const picked = [];
        const systems = new Set([first.s]);
        while (picked.length < want - 1) {
            const opts = pool.filter(function (c) {
                return !taken.has(c.dock.id) && !systems.has(c.s) && ST.routes.distance(galaxy, c.s, first.s) <= 250;
            });
            if (!opts.length) break;
            const c = rng.weighted(opts, function (o) { return HAVEN_KIND_WEIGHT[o.kind] || 1; });
            picked.push(c);
            systems.add(c.s);
            taken.add(c.dock.id);
        }
        return picked;
    }

    function buildClans(seed, galaxy) {
        const g = galaxy.g;
        const rng = ST.rng.stream(seed, 'gal', g, 'clans');
        const wanted = rng.weighted([1, 2, 3], function (v) { return v === 1 ? 35 : (v === 2 ? 45 : 20); });
        let pool = haven(galaxy, 0);
        for (let level = 1; level < 3 && pool.length < wanted; level++) pool = haven(galaxy, level);
        const c = Math.min(wanted, pool.length);
        const emblems = rng.shuffle([20, 21, 22, 23]);
        const taken = new Set();
        const takenSys = new Set();
        const anchors = galaxy.factions.map(function (f) { return f.capital; });
        const clans = [];
        const usedNames = new Set(galaxy.factions.map(function (f) { return f.name; }));
        for (let i = 0; i < c; i++) {
            const nm = uniqueName(seed, g, 'clan-name', i, ST.names.clan(rng), usedNames, ST.names.clan);
            usedNames.add(nm.name);
            const colors = clanColors(rng);
            const want = rng.weighted([1, 2, 3], function (v) { return v === 3 ? 20 : 40; });
            const clan = {
                key: 'g' + g + '-c' + i, g: g, index: i, kind: 'clan', name: nm.name, short: cleanShort(nm.short, nm.name),
                archetype: 'pirate', ethos: Object.assign({}, CLAN_ETHOS), colors: colors, emblem: emblems[i],
                capital: 0, capitalDock: '', havens: []
            };
            const first = farthestFirst(galaxy, pool, takenSys, anchors);
            if (!first) break;
            taken.add(first.dock.id);
            const chosen = [first].concat(extraHavens(rng, galaxy, pool, taken, first, want));
            for (let k = 0; k < chosen.length; k++) {
                takenSys.add(chosen[k].s);
                anchors.push(chosen[k].s);
                clan.havens.push(chosen[k].dock.id);
                ST.galaxyAttrs.applyHaven(galaxy, chosen[k].dock, clan.key);
            }
            clan.capital = first.s;
            clan.capitalDock = first.dock.id;
            clans.push(clan);
        }
        galaxy.clans = clans;
    }

    // ---- public lookups -----------------------------------------------------------------------

    function list(seed, g) {
        const gal = ST.galaxy.galaxy(seed, g);
        return gal ? gal.factions.concat(gal.clans) : [];
    }

    function get(seed, key) {
        const m = /^g(\d+)-([fc])(\d+)$/.exec(String(key));
        if (!m) return null;
        const g = Number(m[1]);
        const i = Number(m[3]);
        if (g > 63 || String(g) !== m[1] || String(i) !== m[3]) return null;
        const gal = ST.galaxy.galaxy(seed, g);
        if (!gal) return null;
        const arr = m[2] === 'f' ? gal.factions : gal.clans;
        return i < arr.length ? arr[i] : null;
    }

    function livery(f) {
        return { a: f.colors.a, b: f.colors.b, glow: f.colors.glow };
    }

    function emblem(f) {
        return {
            sheet: 'emblem-' + (1 + Math.floor(f.emblem / 6)), frame: f.emblem % 6,
            tint: f.kind === 'major' ? f.colors.a : f.colors.b
        };
    }

    ST.factions = {
        ARCHETYPES: ARCHETYPES,
        ETHOS: ETHOS,
        list: list,
        get: get,
        livery: livery,
        emblem: emblem,
        contrast: cdist,
        build: build,
        buildClans: buildClans
    };
})(typeof window !== 'undefined' ? window : globalThis);
