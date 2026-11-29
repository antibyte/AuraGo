/* StarTrader sky-palette: the one place where a galaxy palette becomes the colours of the sky. Both views (the baked picture of
   the tactical view and the nebula shader of the chase view) draw with exactly these colours and only scale their brightness;
   neither of them picks, shifts or saturates a colour. Pure and DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const BLUE = 225;
    const AMBER = 32;
    const HEX = /^#[0-9a-fA-F]{6}$/;

    function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    function hexRgb(hex) {
        return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    }

    // sRGB 0..255 to { h: 0..360, s: 0..1, v: 0..1 }
    function toHsv(c) {
        const r = c[0] / 255;
        const g = c[1] / 255;
        const b = c[2] / 255;
        const mx = Math.max(r, g, b);
        const d = mx - Math.min(r, g, b);
        let h = 0;
        if (d > 1e-6) {
            h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
            h *= 60;
            if (h < 0) h += 360;
        }
        return { h, s: mx > 0 ? d / mx : 0, v: mx };
    }

    function fromHsv(h, s, v) {
        const hh = (((h % 360) + 360) % 360) / 60;
        const k = (n) => {
            const t = (n + hh) % 6;
            return v - v * s * Math.max(0, Math.min(t, 4 - t, 1));
        };
        return [k(5) * 255, k(3) * 255, k(1) * 255];
    }

    // Signed shortest way from hue a to hue b, in degrees (-180..180].
    function arc(a, b) {
        let d = (b - a) % 360;
        if (d > 180) d -= 360;
        if (d <= -180) d += 360;
        return d;
    }

    function gap(a, b) {
        return Math.abs(arc(a, b));
    }

    function rounded(c) {
        return [Math.round(clamp(c[0], 0, 255)), Math.round(clamp(c[1], 0, 255)), Math.round(clamp(c[2], 0, 255))];
    }

    // The nebula colour: the palette hue, saturated enough to read as colour at any brightness and never an olive or brown mud:
    // greens and yellows lean towards blue, a dull colour is lifted to a clear one. Full value; the views scale it.
    function nebulaTone(hsv) {
        let h = hsv.h;
        if (h > 48 && h < 112) h += arc(h, BLUE) * 0.5;
        const s = clamp(hsv.s, 0.62, 0.88);
        return fromHsv(h, s, 1);
    }

    // The hot cores: amber when the palette brings no warm colour of its own, otherwise that colour, clearly saturated.
    function warmTone(hsv, mix) {
        let h = hsv.h;
        if (gap(h, AMBER) > 40) h = AMBER + clamp(arc(AMBER, h) * (1 - mix), -12, 12);
        return fromHsv(h, clamp(hsv.s, 0.55, 0.9), 1);
    }

    // The second nebula tone stays within 10 degrees of the body colour: a wash, never a second colour.
    function thirdTone(hsv, coolH) {
        const d = clamp(arc(coolH, hsv.h), -10, 10);
        return fromHsv(coolH + d, clamp(hsv.s, 0.55, 0.85), 1);
    }

    function pick(list, hue, skip) {
        let best = null;
        let bg = 1e9;
        list.forEach((e) => {
            if (e === skip) return;
            const g = gap(e.hsv.h, hue);
            if (g < bg) {
                bg = g;
                best = e;
            }
        });
        return best;
    }

    // pal: the galaxy palette { a, b, c, sky } of hex strings. Returns { base, cool, warm, third }, sRGB 0..255 integers:
    // base the deep blue-black of empty space, cool the nebula body, warm the small hot cores, third the second nebula tone.
    function of(pal) {
        const p = pal || {};
        const list = ['a', 'b', 'c']
            .map((k) => p[k])
            .filter((c) => typeof c === 'string' && HEX.test(c))
            .map((c) => ({ hex: c, hsv: toHsv(hexRgb(c)) }));
        const sky = typeof p.sky === 'string' && HEX.test(p.sky) ? hexRgb(p.sky) : [5, 6, 13];
        // the base is nearly black; it carries a trace of the nebula colour so that it never pulls the cloud towards another hue
        const baseOf = (cool) => rounded([1 + cool[0] * 0.03 + sky[0] * 0.05, 2 + cool[1] * 0.03 + sky[1] * 0.05, 6 + cool[2] * 0.03 + sky[2] * 0.05]);
        if (!list.length) {
            const c0 = nebulaTone(toHsv([58, 95, 168]));
            return {
                base: baseOf(c0),
                cool: rounded(c0),
                warm: rounded(warmTone(toHsv([200, 120, 46]), 0.8)),
                third: rounded(thirdTone(toHsv([106, 58, 138]), toHsv([58, 95, 168]).h))
            };
        }
        const coolE = pick(list, BLUE, null);
        const rest = list.filter((e) => e !== coolE);
        const warmE = rest.length ? pick(rest, AMBER, null) : coolE;
        const thirdE = rest.filter((e) => e !== warmE)[0] || coolE;
        const cool = nebulaTone(coolE.hsv);
        const coolH = toHsv(cool).h;
        return {
            base: baseOf(cool),
            cool: rounded(cool),
            warm: rounded(warmTone(warmE.hsv, 0.8)),
            third: rounded(thirdTone(thirdE.hsv, coolH))
        };
    }

    ST.skyPalette = { of, hueOf: (c) => toHsv(c).h };
})(typeof window !== 'undefined' ? window : globalThis);
