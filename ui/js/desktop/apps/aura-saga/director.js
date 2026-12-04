/* AuraSaga director: AI window planning, staleness hash, result cache, fallback pick, breaker and chronicle. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NEAR_EXITS = 2;
    const MAX_OUTSTANDING = 2;
    const CACHE_DEFAULT = 8;
    const BREAKER_DEFAULT = 3;
    const CHRONICLE_MAX = 12;
    const FACT_MAX = 140;

    function own(obj, key) {
        return !!obj && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function windowOf(pack, id) {
        return pack && own(pack.windows, id) ? pack.windows[id] : null;
    }

    function progress(state, id) {
        const rec = own(state.windows, id) ? state.windows[id] : null;
        return {
            played: rec && rec.played > 0 ? rec.played : 0,
            last: rec && typeof rec.last === 'number' ? rec.last : 0
        };
    }

    // True when the next phase change enters the last phase of the current chapter.
    function lastButOne(pack, state) {
        const chapter = pack.story.chapters[state.chapter];
        const phases = chapter && Array.isArray(chapter.phases) ? chapter.phases : [];
        return phases.length >= 2 && state.phase === phases.length - 2;
    }

    function dueNow(pack, state, id) {
        if (!SG.triggers || typeof SG.triggers.windowsDue !== 'function') return false;
        return SG.triggers.windowsDue(pack, state, { kind: 'enter' }).some(function (d) { return d.id === id; });
    }

    function near(pack, state) {
        const out = [];
        Object.keys(pack.windows).forEach(function (id) {
            const w = pack.windows[id];
            const rec = progress(state, id);
            if (rec.played >= w.instances) return;
            if (rec.played > 0 && state.turns - rec.last < w.cooldown) return;
            const holds = SG.rules.test(pack, state, w.when);
            if (w.trigger === 'phase') {
                if (holds || lastButOne(pack, state)) out.push({ id: id, instance: rec.played + 1 });
                return;
            }
            if (w.trigger !== 'enter' || !holds) return;
            if (SG.world.distance(pack, state, state.place, w.at, NEAR_EXITS) > NEAR_EXITS) return;
            if (w.at.indexOf(state.place) >= 0 && !dueNow(pack, state, id)) return;
            out.push({ id: id, instance: rec.played + 1 });
        });
        return out;
    }

    function readValue(state, ref) {
        const cut = ref.indexOf(':');
        const kind = cut < 0 ? ref : ref.slice(0, cut);
        const id = cut < 0 ? '' : ref.slice(cut + 1);
        function pick(obj) { return own(obj, id) ? obj[id] : null; }
        switch (kind) {
        case 'meter': return pick(state.meters);
        case 'flag': return !!pick(state.flags);
        case 'slot': return pick(state.slots) || [];
        case 'set': return pick(state.sets) || [];
        case 'record': return pick(state.records);
        case 'item': return (state.items || []).indexOf(id) >= 0;
        case 'place': return state.place;
        case 'chapter': return state.chapter;
        case 'phase': return state.phase;
        default: return null;
        }
    }

    function inputsHash(pack, state, windowId) {
        const w = windowOf(pack, windowId);
        const reads = w ? w.reads : [];
        const values = reads.map(function (ref) { return [String(ref), readValue(state, String(ref))]; });
        const text = SG.util.stableStringify({ chronicle: (state.chronicle || []).length, reads: values });
        return ('00000000' + (SG.rng.hash32(text) >>> 0).toString(16)).slice(-8);
    }

    function cacheKey(pack, windowId, instance, locale, hash) {
        return [pack.id, windowId, instance, locale, hash].join('|');
    }

    function createCache(max) {
        const cap = Number.isInteger(max) && max > 0 ? max : CACHE_DEFAULT;
        const map = new Map();
        return {
            put: function (key, value) {
                const k = String(key);
                if (map.has(k)) map.delete(k);
                map.set(k, value);
                while (map.size > cap) map.delete(map.keys().next().value);
            },
            take: function (key) {
                const k = String(key);
                if (!map.has(k)) return null;
                const value = map.get(k);
                map.delete(k);
                return value;
            },
            has: function (key) {
                return map.has(String(key));
            },
            drop: function (prefix) {
                const p = String(prefix);
                let n = 0;
                Array.from(map.keys()).forEach(function (k) {
                    if (k.indexOf(p) === 0) {
                        map.delete(k);
                        n += 1;
                    }
                });
                return n;
            },
            size: function () {
                return map.size;
            }
        };
    }

    function pickFallback(pack, state, windowId) {
        const w = windowOf(pack, windowId);
        if (!w) return null;
        const usable = w.fallbacks.filter(function (f) { return SG.rules.test(pack, state, f.when); });
        if (!usable.length) return null;
        const seen = state.seen || {};
        const fresh = usable.filter(function (f) { return !seen['fallback:' + windowId + '.' + f.id]; });
        const pool = fresh.length ? fresh : usable;
        return SG.rng.fromSeed(state.seed, 'fallback', windowId, progress(state, windowId).played).pick(pool);
    }

    function createBreaker(limit) {
        const cap = Number.isInteger(limit) && limit > 0 ? limit : BREAKER_DEFAULT;
        let fails = 0;
        let open = false;
        return {
            ok: function () { fails = 0; },
            fail: function () {
                fails += 1;
                if (fails >= cap) open = true;
            },
            isOpen: function () { return open; }
        };
    }

    // Works on a draft: appends one trimmed fact of at most 140 characters and keeps the last 12.
    function chronicle(draft, fact) {
        if (!draft || typeof fact !== 'string') return draft;
        const text = Array.from(fact.trim()).slice(0, FACT_MAX).join('').trim();
        if (!text) return draft;
        const list = Array.isArray(draft.chronicle) ? draft.chronicle : [];
        list.push(text);
        while (list.length > CHRONICLE_MAX) list.shift();
        draft.chronicle = list;
        return draft;
    }

    // Requests to start now. For every near entry, cached results of the same story, id, instance and
    // locale with another hash are dropped first, so a changed input never plays a stale text.
    function plan(pack, state, cache, locale, outstanding) {
        const busy = Array.isArray(outstanding) ? outstanding : [];
        const out = [];
        near(pack, state).forEach(function (n) {
            const hash = inputsHash(pack, state, n.id);
            const key = cacheKey(pack, n.id, n.instance, locale, hash);
            const had = cache.has(key);
            const keep = had ? cache.take(key) : null;
            cache.drop(cacheKey(pack, n.id, n.instance, locale, ''));
            if (had) {
                cache.put(key, keep);
                return;
            }
            if (busy.indexOf(key) >= 0) return;
            if (busy.length + out.length >= MAX_OUTSTANDING) return;
            out.push({ window: n.id, instance: n.instance, hash: hash, key: key });
        });
        return out;
    }

    SG.director = {
        near: near, inputsHash: inputsHash, cacheKey: cacheKey, createCache: createCache,
        pickFallback: pickFallback, createBreaker: createBreaker, chronicle: chronicle, plan: plan
    };
})(typeof window !== 'undefined' ? window : globalThis);
