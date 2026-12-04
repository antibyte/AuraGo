/* AuraSaga core: namespace, constants and small shared helpers. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const ID_RE = /^[a-z][a-z0-9_]{0,39}$/;

    function clamp(v, lo, hi) {
        if (lo > hi) return lo;
        return v < lo ? lo : (v > hi ? hi : v);
    }

    function clone(v) {
        return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    }

    function isId(s) {
        return typeof s === 'string' && ID_RE.test(s);
    }

    function isObj(v) {
        return v !== null && typeof v === 'object' && !Array.isArray(v);
    }

    function asArray(v) {
        if (v === undefined || v === null) return [];
        return Array.isArray(v) ? v : [v];
    }

    function deepFreeze(v) {
        if (v === null || typeof v !== 'object' || Object.isFrozen(v)) return v;
        Object.freeze(v);
        const keys = Object.keys(v);
        for (let i = 0; i < keys.length; i++) deepFreeze(v[keys[i]]);
        return v;
    }

    function stableStringify(v) {
        if (v === undefined || typeof v === 'function') return undefined;
        if (v === null || typeof v !== 'object') return JSON.stringify(v);
        if (Array.isArray(v)) {
            return '[' + v.map(function (x) {
                const s = stableStringify(x);
                return s === undefined ? 'null' : s;
            }).join(',') + ']';
        }
        const keys = Object.keys(v).sort();
        const parts = [];
        for (let i = 0; i < keys.length; i++) {
            const s = stableStringify(v[keys[i]]);
            if (s !== undefined) parts.push(JSON.stringify(keys[i]) + ':' + s);
        }
        return '{' + parts.join(',') + '}';
    }

    const GUILLEMETS = new RegExp('[{}' + String.fromCharCode(0x2039) + String.fromCharCode(0x203a) + ']', 'g');

    // One line of plain text: control and format characters become spaces, engine markers go, cut at max code points.
    function plainLine(text, max) {
        if (typeof text !== 'string') return '';
        let out = text.replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ');
        out = out.replace(GUILLEMETS, '').split('[[').join('').split(']]').join('');
        out = out.replace(/\s+/g, ' ').trim();
        if (Number.isInteger(max) && max > 0) out = Array.from(out).slice(0, max).join('').trim();
        return out;
    }

    SG.VERSION = 1;
    SG.PACK_FORMAT = 1;
    SG.APP_ID = 'aura-saga';
    SG.STORAGE_PREFIX = 'aurago.desktop.aura-saga.';
    SG.DIRS = Object.freeze(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out']);
    SG.BASE_VERBS = Object.freeze(['look', 'take', 'use', 'talk', 'give']);
    SG.util = {
        clamp: clamp, clone: clone, isId: isId, isObj: isObj, asArray: asArray,
        deepFreeze: deepFreeze, stableStringify: stableStringify, plainLine: plainLine
    };
})(typeof window !== 'undefined' ? window : globalThis);
