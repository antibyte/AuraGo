/* AuraSaga stage-grade: grading presets, blending and vignette. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const HEX = /^#[0-9a-fA-F]{6}$/;
    const MODES = Object.freeze(['multiply', 'screen', 'overlay', 'soft-light', 'color']);
    // The neutral grade: no tint, only a faint vignette that every picture gets.
    const NONE = Object.freeze({ tint: '#000000', mode: 'multiply', amount: 0, vignette: 0.2, desat: 0, lift: 0, flicker: 0 });

    let vigCache = { w: 0, h: 0, q: -1, grad: null };

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function unit(v, def) {
        return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : def;
    }

    // Story grades come straight from story.json, so every field is cleaned here.
    function clean(raw, base) {
        const r = raw !== null && typeof raw === 'object' ? raw : {};
        return {
            tint: typeof r.tint === 'string' && HEX.test(r.tint) ? r.tint : base.tint,
            mode: MODES.indexOf(r.mode) >= 0 ? r.mode : base.mode,
            amount: unit(r.amount, base.amount),
            vignette: unit(r.vignette, base.vignette),
            desat: unit(r.desat, base.desat),
            lift: unit(r.lift, base.lift),
            flicker: unit(r.flicker, base.flicker)
        };
    }

    // Story override first, then the built-in preset; unknown ids give null (no grade).
    function resolve(pack, id) {
        if (typeof id !== 'string') return null;
        const grades = pack && pack.story ? pack.story.grades : null;
        if (own(grades, id)) return clean(grades[id], NONE);
        const presets = SG.scene ? SG.scene.GRADE_PRESETS : null;
        return own(presets, id) ? clean(presets[id], NONE) : null;
    }

    function rgb(hex) {
        return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    }

    function hex2(n) {
        const s = Math.max(0, Math.min(255, Math.round(n))).toString(16);
        return s.length < 2 ? '0' + s : s;
    }

    // A null grade is the neutral one. Numbers blend linearly; the mode of the nearer end wins.
    function mix(a, b, k) {
        const x = a || NONE;
        const y = b || NONE;
        const t = Math.max(0, Math.min(1, Number.isFinite(k) ? k : 0));
        const ca = rgb(x.tint);
        const cb = rgb(y.tint);
        // an end without tint takes the colour of the other end, so the blend does not pass through black
        const from = x.amount === 0 ? cb : ca;
        const to = y.amount === 0 ? ca : cb;
        const lerp = function (p, q) { return p + (q - p) * t; };
        return {
            tint: '#' + hex2(lerp(from[0], to[0])) + hex2(lerp(from[1], to[1])) + hex2(lerp(from[2], to[2])),
            mode: t < 0.5 ? x.mode : y.mode,
            amount: lerp(x.amount, y.amount),
            vignette: lerp(x.vignette, y.vignette),
            desat: lerp(x.desat, y.desat),
            lift: lerp(x.lift, y.lift),
            flicker: lerp(x.flicker, y.flicker)
        };
    }

    // The same wobble the candle effect uses, in [-1, 1].
    function wobble(t) {
        return Math.sin(t * 0.013) * 0.5 + Math.sin(t * 0.031 + 1.3) * 0.3 + Math.sin(t * 0.07 + 2.1) * 0.2;
    }

    function vignetteGradient(ctx, w, h, amount) {
        const q = Math.round(amount * 50);
        if (vigCache.grad && vigCache.w === w && vigCache.h === h && vigCache.q === q) return vigCache.grad;
        const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.hypot(w, h) * 0.52);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,' + (q / 50 * 0.85).toFixed(3) + ')');
        vigCache = { w: w, h: h, q: q, grad: g };
        return g;
    }

    // Draws the grade over the finished picture: desaturation, tint, lift, then the vignette. `t` is in milliseconds.
    function apply(ctx, w, h, grade, t) {
        const g = grade || NONE;
        ctx.save();
        if (g.desat > 0.002) {
            ctx.globalCompositeOperation = 'saturation';
            ctx.globalAlpha = g.desat;
            ctx.fillStyle = '#808080';
            ctx.fillRect(0, 0, w, h);
        }
        if (g.amount > 0.002) {
            const flick = g.flicker > 0 ? 1 + g.flicker * wobble(t) : 1;
            ctx.globalCompositeOperation = g.mode;
            ctx.globalAlpha = Math.max(0, Math.min(1, g.amount * flick));
            ctx.fillStyle = g.tint;
            ctx.fillRect(0, 0, w, h);
        }
        if (g.lift > 0.002) {
            ctx.globalCompositeOperation = 'screen';
            ctx.globalAlpha = g.lift * 0.25;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        if (g.vignette > 0.002) {
            ctx.fillStyle = vignetteGradient(ctx, w, h, g.vignette);
            ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
    }

    SG.stageGrade = { NONE: NONE, resolve: resolve, mix: mix, apply: apply, wobble: wobble };
})(typeof window !== 'undefined' ? window : globalThis);
