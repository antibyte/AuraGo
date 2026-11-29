/* StarTrader core: namespace, version, app constants and the shared math, colour and text helpers. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TWO_PI = Math.PI * 2;

    function clamp(v, lo, hi) {
        if (lo > hi) return lo;
        return v < lo ? lo : (v > hi ? hi : v);
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function invLerp(a, b, v) {
        return a === b ? 0 : (v - a) / (b - a);
    }

    function smooth(t) {
        const c = t < 0 ? 0 : (t > 1 ? 1 : t);
        return c * c * (3 - 2 * c);
    }

    function dist2(ax, ay, bx, by) {
        const dx = bx - ax;
        const dy = by - ay;
        return dx * dx + dy * dy;
    }

    function dist(ax, ay, bx, by) {
        return Math.sqrt(dist2(ax, ay, bx, by));
    }

    function angleTo(ax, ay, bx, by) {
        return Math.atan2(by - ay, bx - ax);
    }

    function wrapAngle(a) {
        if (!Number.isFinite(a)) return 0;
        const r = a - TWO_PI * Math.floor((a + Math.PI) / TWO_PI);
        return r === -Math.PI ? Math.PI : r;
    }

    function angleDiff(a, b) {
        return wrapAngle(b - a);
    }

    function turnToward(a, target, maxStep) {
        const step = maxStep > 0 ? maxStep : 0;
        return wrapAngle(a + clamp(wrapAngle(target - a), -step, step));
    }

    function round(v, digits) {
        const k = Math.pow(10, digits || 0);
        return Math.round(v * k) / k;
    }

    function sum(arr, fn) {
        let total = 0;
        for (let i = 0; i < arr.length; i++) total += fn ? fn(arr[i], i) : arr[i];
        return total;
    }

    function byId(arr) {
        const map = {};
        for (let i = 0; i < arr.length; i++) {
            const id = arr[i].id;
            if (Object.prototype.hasOwnProperty.call(map, id)) throw new Error('startrader: duplicate id ' + id);
            map[id] = arr[i];
        }
        return map;
    }

    function deepCopy(obj) {
        return obj === undefined ? undefined : JSON.parse(JSON.stringify(obj));
    }

    function text(key, params) {
        return { key: key, params: params || {} };
    }

    function channel(v) {
        const n = Math.round(Number(v));
        return n < 0 ? 0 : (n > 255 ? 255 : (n || 0));
    }

    function hex(r, g, b) {
        const part = function (v) {
            const s = channel(v).toString(16);
            return s.length < 2 ? '0' + s : s;
        };
        return '#' + part(r) + part(g) + part(b);
    }

    function rgb(h) {
        if (typeof h !== 'string') return [0, 0, 0];
        let m = /^#([0-9a-fA-F]{6})$/.exec(h);
        if (m) {
            const n = parseInt(m[1], 16);
            return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        }
        m = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(h);
        if (m) return [parseInt(m[1] + m[1], 16), parseInt(m[2] + m[2], 16), parseInt(m[3] + m[3], 16)];
        return [0, 0, 0];
    }

    function mixHex(a, b, t) {
        const k = clamp(t, 0, 1);
        const ca = rgb(a);
        const cb = rgb(b);
        return hex(
            Math.round(lerp(ca[0], cb[0], k)),
            Math.round(lerp(ca[1], cb[1], k)),
            Math.round(lerp(ca[2], cb[2], k))
        );
    }

    function shadeHex(h, amount) {
        if (amount > 0) return mixHex(h, '#ffffff', amount);
        if (amount < 0) return mixHex(h, '#000000', -amount);
        return hex.apply(null, rgb(h));
    }

    ST.VERSION = 1;
    ST.APP_ID = 'startrader';
    ST.STORAGE_PREFIX = 'aurago.desktop.startrader.';
    ST.util = {
        clamp: clamp, lerp: lerp, invLerp: invLerp, smooth: smooth,
        dist: dist, dist2: dist2, angleTo: angleTo, wrapAngle: wrapAngle, angleDiff: angleDiff,
        turnToward: turnToward, round: round, sum: sum, byId: byId, deepCopy: deepCopy,
        text: text, hex: hex, rgb: rgb, mixHex: mixHex, shadeHex: shadeHex
    };
})(typeof window !== 'undefined' ? window : globalThis);
