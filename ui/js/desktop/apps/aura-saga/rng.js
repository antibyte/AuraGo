/* AuraSaga rng: string hashing and stateless seeded random streams (mulberry32). DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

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

    function labelOf(l) {
        return typeof l === 'number' && Number.isFinite(l) ? (Math.floor(l) >>> 0) : hash32(String(l));
    }

    function seedOf(seed, ...labels) {
        let s = typeof seed === 'number' && Number.isFinite(seed) ? seed >>> 0 : hash32(String(seed));
        for (let i = 0; i < labels.length; i++) s = mix(s, labelOf(labels[i]));
        return s;
    }

    function streamOf(start) {
        let st = start >>> 0;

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

        function pick(arr) {
            if (!arr || arr.length === 0) return undefined;
            return arr[int(arr.length)];
        }

        return { next: next, int: int, pick: pick };
    }

    function fromSeed(seed, ...labels) {
        return streamOf(seedOf(seed, ...labels));
    }

    SG.rng = { hash32: hash32, seedOf: seedOf, fromSeed: fromSeed };
})(typeof window !== 'undefined' ? window : globalThis);
