/* Beyond core: namespace, constants and small shared helpers. DOM-free. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};

    const LOCALES = Object.freeze(['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']);
    const POLL_MS = 1000;
    const MAX_TEXT = 600;
    const TEMPOS = Object.freeze([1, 2, 4]);

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function clamp(v, lo, hi) {
        if (lo > hi) return lo;
        return v < lo ? lo : (v > hi ? hi : v);
    }

    function isObj(v) {
        return v !== null && typeof v === 'object' && !Array.isArray(v);
    }

    function asArray(v) {
        return Array.isArray(v) ? v : [];
    }

    // One element with a class and, when given, a text node. Text is always set as textContent.
    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null && text !== '') node.textContent = String(text);
        return node;
    }

    function clear(node) {
        if (!node) return;
        while (node.firstChild) node.removeChild(node.firstChild);
    }

    // Model text for display: control and format characters become spaces, whitespace collapses, cut at max code points.
    function plain(text, max) {
        if (typeof text !== 'string') return '';
        let out = text.replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ');
        out = out.replace(/\s+/g, ' ').trim();
        const limit = Number.isInteger(max) && max > 0 ? max : MAX_TEXT;
        return Array.from(out).slice(0, limit).join('').trim();
    }

    // Minutes since midnight as HH:MM.
    function clock(minutes) {
        const m = ((Number(minutes) || 0) % 1440 + 1440) % 1440;
        const h = Math.floor(m / 60);
        const mm = m % 60;
        return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
    }

    function reducedMotion() {
        return typeof root.matchMedia === 'function' && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    // Base64 (standard alphabet) to bytes; '' for anything that is not a string.
    function b64ToBytes(text) {
        if (typeof text !== 'string' || text === '') return new Uint8Array(0);
        try {
            const bin = root.atob(text);
            const out = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 0xff;
            return out;
        } catch (err) {
            return new Uint8Array(0);
        }
    }

    // A small deterministic hash of three integers; used for decoration placement.
    function hash3(a, b, c) {
        let h = (a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 2147483647;
        h = (h ^ (h >>> 13)) * 1274126177;
        h = h ^ (h >>> 16);
        return (h >>> 0) / 4294967296;
    }

    function normalizeLocale(raw) {
        if (typeof raw !== 'string') return '';
        const base = raw.trim().toLowerCase().split(/[-_]/)[0];
        return LOCALES.indexOf(base) !== -1 ? base : '';
    }

    BY.VERSION = 1;
    BY.APP_ID = 'beyond';
    BY.POLL_MS = POLL_MS;
    BY.TEMPOS = TEMPOS;
    BY.core = {
        LOCALES: LOCALES, own: own, clamp: clamp, isObj: isObj, asArray: asArray, el: el, clear: clear,
        plain: plain, clock: clock, reducedMotion: reducedMotion, b64ToBytes: b64ToBytes, hash3: hash3,
        normalizeLocale: normalizeLocale
    };
})(typeof window !== 'undefined' ? window : globalThis);
