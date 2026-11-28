/* StarTrader rng: string hashing and independent seeded generators (mulberry32). DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function hash32(value) {
        const str = typeof value === 'string' ? value : String(value);
        let h = 1779033703 ^ str.length;
        for (let i = 0; i < str.length; i++) {
            h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
            h = (h << 13) | (h >>> 19);
        }
        h = Math.imul(h ^ (h >>> 16), 2246822507);
        h = Math.imul(h ^ (h >>> 13), 3266489909);
        return (h ^ (h >>> 16)) >>> 0;
    }

    function mix(a, b) {
        let h = Math.imul((a ^ 0x9e3779b9) >>> 0, 0x85ebca6b) ^ (b >>> 0);
        h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
        h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
        return (h ^ (h >>> 16)) >>> 0;
    }

    function seedOf(seed) {
        let s = typeof seed === 'number' ? seed >>> 0 : hash32(String(seed));
        for (let i = 1; i < arguments.length; i++) {
            const l = arguments[i];
            s = mix(s, typeof l === 'number' ? (Math.floor(l) >>> 0) : hash32(String(l)));
        }
        return s;
    }

    function fromState(state) {
        let st = state >>> 0;

        function next() {
            st = (st + 0x6D2B79F5) >>> 0;
            let t = st;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        }

        function int(n) {
            const r = next();
            return n < 1 ? 0 : Math.floor(r * n);
        }

        function range(lo, hi) {
            return lo + next() * (hi - lo);
        }

        function irange(lo, hi) {
            return lo + int(hi - lo + 1);
        }

        function chance(p) {
            return next() < p;
        }

        function pick(arr) {
            if (!arr || arr.length === 0) return undefined;
            return arr[int(arr.length)];
        }

        function weighted(arr, weightFn) {
            if (!arr || arr.length === 0) return undefined;
            const w = new Array(arr.length);
            let total = 0;
            for (let i = 0; i < arr.length; i++) {
                const v = weightFn ? weightFn(arr[i], i) : 1;
                w[i] = Number.isFinite(v) && v > 0 ? v : 0;
                total += w[i];
            }
            const r = next();
            if (total <= 0) return arr[Math.floor(r * arr.length)];
            const x = r * total;
            let acc = 0;
            let last = 0;
            for (let i = 0; i < arr.length; i++) {
                if (w[i] <= 0) continue;
                acc += w[i];
                last = i;
                if (acc > x) return arr[i];
            }
            return arr[last];
        }

        function shuffle(arr) {
            const out = arr.slice();
            for (let i = out.length - 1; i > 0; i--) {
                const j = int(i + 1);
                const tmp = out[i];
                out[i] = out[j];
                out[j] = tmp;
            }
            return out;
        }

        function sample(arr, n) {
            const out = arr.slice();
            const k = Math.min(n, out.length);
            for (let i = 0; i < k; i++) {
                const j = i + int(out.length - i);
                const tmp = out[i];
                out[i] = out[j];
                out[j] = tmp;
            }
            return out.slice(0, Math.max(0, k));
        }

        function gauss() {
            const u1 = 1 - next();
            const u2 = next();
            return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        }

        function currentState() {
            return st;
        }

        return {
            next: next, int: int, range: range, irange: irange, chance: chance, pick: pick,
            weighted: weighted, shuffle: shuffle, sample: sample, gauss: gauss, state: currentState
        };
    }

    function stream(seed) {
        return fromState(seedOf.apply(null, arguments));
    }

    ST.rng = { hash32: hash32, mix: mix, seedOf: seedOf, stream: stream, fromState: fromState };
})(typeof window !== 'undefined' ? window : globalThis);
