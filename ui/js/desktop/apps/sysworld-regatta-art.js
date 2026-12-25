// Regatta 88, shared pieces: picture constants, the five places, the pixel font and the loaded pictures.
(function () {
    'use strict';

    var P = window.SysWorldRegattaParts = window.SysWorldRegattaParts || {};


    var W = 640, H = 480;
    var FOCAL = 380;            // projection scale in logical pixels
    var CAM_BACK = 10;          // camera distance behind the player's boat
    var CAM_UP = 5.6;           // camera height above the water
    var HORIZON = 188;
    var SKY_W = 860, SKY_H = 287;
    var BOAT_W = 3.7;           // metres
    var TAU = Math.PI * 2;

    var instances = new Map();
    var attracts = new WeakMap();
    var assetCache = null;

    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
    function makeCanvas(w, h) {
        var c = document.createElement('canvas');
        c.width = Math.max(1, w | 0);
        c.height = Math.max(1, h | 0);
        return c;
    }
    function hex(s) { return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)]; }
    function css(c, a) {
        return a == null ? 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')' :
            'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')';
    }
    function noiseSeed(seed) {
        var a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // ---------------------------------------------------------------- the five places

    // water: trough, deep, base, light, crest. haze is the colour distance fades to.
    var THEMES = [
        {
            key: 'bay', name: 'Morning Bay', sky: ['#2f6cc4', '#86bdea', '#ffd7a8'], cloud: ['#b98fb8', '#fff4e0'], cloudA: 0.95,
            haze: '#d9cfd0', water: ['#0a4468', '#0f5c80', '#17769a', '#38a6b4', '#b4eee0'], foam: '#f2fffb', glint: '#fff1c4',
            ambient: null, sun: { x: 0.74, up: 52, r: 36, c: ['#fffbe0', '#ffd488'], stripes: true }, stars: 0
        },
        {
            key: 'atolls', name: 'Noon Atolls', sky: ['#0b4fc8', '#2f9aec', '#bdeeff'], cloud: ['#9cc0ee', '#ffffff'], cloudA: 1,
            haze: '#b4e2f0', water: ['#035486', '#046c9e', '#0889b4', '#19bcc6', '#a2f7e6'], foam: '#ffffff', glint: '#e8ffff',
            ambient: null, sun: { x: 0.2, up: 160, r: 20, c: ['#ffffff', '#fff3b0'], stripes: false }, stars: 0
        },
        {
            key: 'cliffs', name: 'Red Cliffs', sky: ['#45109a', '#b92f98', '#ff9a3c'], cloud: ['#000000', '#000000'], cloudA: 0,
            haze: '#e8738a', water: ['#35175e', '#4c2070', '#6b2c80', '#bd4f7c', '#ffb46a'], foam: '#ffe9d8', glint: '#ffd45c',
            ambient: '#ffd9cc', sun: null, stars: 0
        },
        {
            key: 'night', name: 'Night Harbour', sky: ['#03041c', '#0d1446', '#35306e'], cloud: ['#171b4c', '#454a8c'], cloudA: 0.7,
            haze: '#2b2d66', water: ['#040819', '#08102b', '#0d1a40', '#1d3468', '#6c86c8'], foam: '#8499d0', glint: '#c8d6ff',
            ambient: '#6f79b8', sun: { x: 0.37, up: 112, r: 24, c: ['#f4f6ff', '#c4d0f4'], stripes: false, moon: true }, stars: 1
        },
        {
            key: 'dawn', name: 'Dawn Finish', sky: ['#28256e', '#a94f9c', '#ffc877'], cloud: ['#b0508e', '#ffe0a0'], cloudA: 0.95,
            haze: '#f2a590', water: ['#25245a', '#39347a', '#584890', '#bc6c94', '#ffd8a0'], foam: '#fff2e2', glint: '#ffe08a',
            ambient: '#ffe4dc', sun: { x: 0.5, up: 16, r: 66, c: ['#fff4a8', '#ff5a5c'], stripes: true }, stars: 0.25
        }
    ];
    THEMES.forEach(function (t) {
        t.skyRGB = t.sky.map(hex);
        t.hazeRGB = hex(t.haze);
        t.waterRGB = t.water.map(hex);
        t.foamRGB = hex(t.foam);
        t.glintRGB = hex(t.glint);
    });
    var RIVAL_HUES = ['#19c3c3', '#ffd21f', '#e8a31c', '#a938e0', '#3fc455', '#ff7a1f', '#3d74ff'];

    // ---------------------------------------------------------------- pixel font

    // 5 x 7 glyphs, each row five bits
    var GLYPHS = {
        A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
        E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
        I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
        M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 25, 21, 19, 19, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
        Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
        U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
        Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
        0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31], 3: [30, 1, 1, 14, 1, 1, 30],
        4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8],
        8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
        ' ': [0, 0, 0, 0, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], ':': [0, 12, 12, 0, 12, 12, 0],
        ';': [0, 12, 12, 0, 12, 4, 8], '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 6, 4, 0, 4], '-': [0, 0, 0, 14, 0, 0, 0],
        '+': [0, 4, 4, 31, 4, 4, 0], '/': [1, 1, 2, 4, 8, 16, 16], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8],
        "'": [4, 4, 8, 0, 0, 0, 0], '"': [10, 10, 0, 0, 0, 0, 0], '%': [24, 25, 2, 4, 8, 19, 3], '=': [0, 0, 31, 0, 31, 0, 0],
        '<': [2, 4, 8, 16, 8, 4, 2], '>': [8, 4, 2, 1, 2, 4, 8], '*': [0, 4, 21, 14, 21, 4, 0], '#': [10, 10, 31, 10, 31, 10, 10],
        '·': [0, 0, 0, 12, 12, 0, 0], '×': [0, 17, 10, 4, 10, 17, 0], '°': [12, 18, 12, 0, 0, 0, 0],
        'Æ': [15, 20, 20, 31, 20, 20, 23], 'Ø': [14, 19, 21, 21, 21, 25, 14], 'ß': [12, 18, 18, 22, 17, 17, 22],
        'Ł': [16, 16, 20, 24, 16, 16, 31], '¡': [4, 0, 4, 4, 4, 4, 4], '¿': [4, 0, 4, 12, 16, 17, 14]
    };
    // accents are two rows above the letter (or below for cedilla and ogonek)
    var ABOVE = { '\u0301': [2, 4], '\u0300': [8, 4], '\u0308': [10, 0], '\u0302': [4, 10], '\u030C': [10, 4], '\u030A': [14, 10], '\u0303': [13, 22], '\u0307': [4, 0] };
    var BELOW = { '\u0327': [4, 12], '\u0328': [2, 3] };
    var glyphCache = new Map();
    var fallbackCache = new Map();
    var atlases = new Map();

    function glyphFor(ch) {
        var cached = glyphCache.get(ch);
        if (cached !== undefined) return cached;
        var out = null;
        if (GLYPHS[ch]) out = { rows: GLYPHS[ch], above: null, below: null };
        else {
            var parts = ch.normalize('NFD');
            var base = GLYPHS[parts[0]];
            if (base && parts.length === 2 && (ABOVE[parts[1]] || BELOW[parts[1]])) out = { rows: base, above: ABOVE[parts[1]] || null, below: BELOW[parts[1]] || null };
        }
        glyphCache.set(ch, out);
        return out;
    }

    function prepare(text) {
        return String(text).replace(/[\u2019\u2018]/g, "'").replace(/[\u201C\u201D\u201E]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').toLocaleUpperCase().replace(/\u1E9E/g, 'ß');
    }
    var prepared = new Map();
    function shaped(text) {
        var out = prepared.get(text);
        if (out === undefined) {
            var upper = prepare(String(text).replace(/ß/g, '\u0001')).replace(/\u0001/g, 'ß');
            out = { text: upper, pixel: true };
            for (var i = 0; i < upper.length; i++) if (!glyphFor(upper[i])) { out.pixel = false; break; }
            if (!out.pixel) out.text = String(text);
            if (prepared.size > 600) prepared.clear();
            prepared.set(text, out);
        }
        return out;
    }

    var FALLBACK_H = 21, FALLBACK_SCALE = 0.6;     // 16 px glyphs shown about as tall as the bitmap letters
    // other scripts: a canvas font, hardened to single pixels so it sits with the bitmap letters
    function fallbackImage(text, colour) {
        var key = colour + '|' + text;
        var img = fallbackCache.get(key);
        if (img) return img;
        var probe = makeCanvas(4, 4).getContext('2d');
        var font = 'bold 16px sans-serif';
        probe.font = font;
        var width = Math.ceil(probe.measureText(text).width) + 2;
        img = makeCanvas(width, FALLBACK_H);
        var g = img.getContext('2d', { willReadFrequently: true });
        g.font = font;
        g.textBaseline = 'alphabetic';
        g.fillStyle = colour;
        g.fillText(text, 1, 16);
        var data = g.getImageData(0, 0, width, FALLBACK_H);
        for (var i = 3; i < data.data.length; i += 4) data.data[i] = data.data[i] > 100 ? 255 : 0;
        g.putImageData(data, 0, 0);
        if (fallbackCache.size > 200) fallbackCache.clear();
        fallbackCache.set(key, img);
        return img;
    }

    function atlasFor(colour) {
        var a = atlases.get(colour);
        if (!a) {
            a = { canvas: makeCanvas(16 * 6, 16 * 12), slots: new Map(), colour: colour };
            a.g = a.canvas.getContext('2d');
            a.g.fillStyle = colour;
            atlases.set(colour, a);
        }
        return a;
    }
    function slotOf(atlas, ch) {
        var slot = atlas.slots.get(ch);
        if (slot !== undefined) return slot;
        var glyph = glyphFor(ch);
        slot = atlas.slots.size;
        var ox = (slot % 16) * 6, oy = ((slot / 16) | 0) * 12;
        var row = function (bits, y) {
            for (var x = 0; x < 5; x++) if (bits & (16 >> x)) atlas.g.fillRect(ox + x, oy + y, 1, 1);
        };
        var i;
        // accented capitals lose no height: the accent sits above the seven rows
        for (i = 0; i < 7; i++) row(glyph.rows[i], i + 3);
        if (glyph.above) { row(glyph.above[0], 0); row(glyph.above[1], 1); }
        if (glyph.below) { row(glyph.below[0], 10); row(glyph.below[1], 11); }
        atlas.slots.set(ch, slot);
        return slot;
    }

    function textWidth(text, scale) {
        var s = shaped(text);
        if (!s.pixel) return (fallbackImage(s.text, '#fff').width - 2) * scale * FALLBACK_SCALE;
        return (s.text.length * 6 - 1) * scale;
    }

    // y is the top of the capital letters; align 0 left, 0.5 centre, 1 right
    function drawText(g, text, x, y, scale, colour, align, shadow) {
        var s = shaped(text);
        var width = textWidth(text, scale);
        var left = Math.round(x - width * (align || 0));
        var top = Math.round(y);
        var shade = shadow === undefined ? '#14082e' : shadow;
        g.imageSmoothingEnabled = false;
        if (!s.pixel) {
            var img = fallbackImage(s.text, colour);
            var k = scale * FALLBACK_SCALE;
            var drop = Math.max(1, scale * 0.6);
            if (shade) g.drawImage(fallbackImage(s.text, shade), left + drop, top - 4 * k + drop, img.width * k, img.height * k);
            g.drawImage(img, left, top - 4 * k, img.width * k, img.height * k);
        } else {
            for (var pass = shade ? 0 : 1; pass < 2; pass++) {
                var atlas = atlasFor(pass ? colour : shade);
                var d = pass ? 0 : scale;
                for (var i = 0; i < s.text.length; i++) {
                    if (s.text[i] === ' ') continue;
                    var slot = slotOf(atlas, s.text[i]);
                    g.drawImage(atlas.canvas, (slot % 16) * 6, ((slot / 16) | 0) * 12, 5, 12,
                        left + i * 6 * scale + d, top - 3 * scale + d, 5 * scale, 12 * scale);
                }
            }
        }
        g.imageSmoothingEnabled = true;
        return width;
    }

    // big titles: dark outline and a two-tone sunset face
    function drawTitle(g, text, x, y, scale, top, bottom, maxWidth) {
        while (scale > 1 && textWidth(text, scale) > (maxWidth || W - 24)) scale--;
        var o = Math.max(2, Math.round(scale / 2));
        drawText(g, text, x - o, y, scale, '#14082e', 0.5, null);
        drawText(g, text, x + o, y, scale, '#14082e', 0.5, null);
        drawText(g, text, x, y - o, scale, '#14082e', 0.5, null);
        drawText(g, text, x, y + o * 2, scale, '#14082e', 0.5, null);
        g.save();
        g.beginPath();
        g.rect(0, y - 4 * scale, W, 4 * scale + 3.5 * scale);
        g.clip();
        drawText(g, text, x, y, scale, top, 0.5, null);
        g.restore();
        g.save();
        g.beginPath();
        g.rect(0, y + 3.5 * scale, W, 9 * scale);
        g.clip();
        drawText(g, text, x, y, scale, bottom, 0.5, null);
        g.restore();
    }

    // ---------------------------------------------------------------- pictures

    function loadImage(url) {
        return new Promise(function (resolve, reject) {
            var img = new Image();
            img.onload = function () { resolve(img); };
            img.onerror = function () { reject(new Error('Regatta: image failed ' + url)); };
            img.src = url;
        });
    }

    function mips(canvas) {
        var levels = [canvas];
        for (var i = 0; i < 3; i++) {
            var from = levels[i];
            var half = makeCanvas(Math.ceil(from.width / 2), Math.ceil(from.height / 2));
            var g = half.getContext('2d');
            g.imageSmoothingQuality = 'high';
            g.drawImage(from, 0, 0, half.width, half.height);
            levels.push(half);
        }
        return levels;
    }

    function tinted(source, colour, mode) {
        var c = makeCanvas(source.width, source.height);
        var g = c.getContext('2d');
        g.drawImage(source, 0, 0);
        g.globalCompositeOperation = mode;
        g.fillStyle = colour;
        g.fillRect(0, 0, c.width, c.height);
        if (mode === 'multiply') {
            g.globalCompositeOperation = 'destination-in';
            g.drawImage(source, 0, 0);
        }
        return c;
    }

    // repaint the reds of the four painted rival boats so seven crews can be told apart
    function hueShift(source, degrees) {
        var c = makeCanvas(source.width, source.height);
        var g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(source, 0, 0);
        var data = g.getImageData(0, 0, c.width, c.height);
        var d = data.data;
        var cos = Math.cos(degrees * Math.PI / 180), sin = Math.sin(degrees * Math.PI / 180);
        var k = 1 / 3, q = Math.sqrt(k);
        var m0 = cos + (1 - cos) * k, m1 = k * (1 - cos) - q * sin, m2 = k * (1 - cos) + q * sin;
        for (var i = 0; i < d.length; i += 4) {
            var r = d[i], gr = d[i + 1], b = d[i + 2];
            var max = Math.max(r, gr, b), min = Math.min(r, gr, b);
            // only the saturated hull paint changes, spray and helmet stay
            if (max - min < 70 || (b > r && b > 190 && gr > 170)) continue;
            d[i] = r * m0 + gr * m1 + b * m2;
            d[i + 1] = r * m2 + gr * m0 + b * m1;
            d[i + 2] = r * m1 + gr * m2 + b * m0;
        }
        g.putImageData(data, 0, 0);
        return c;
    }

    function buildSprites(atlas, sheet) {
        var frames = atlas.regatta.frames;
        var sprites = {};
        var cut = function (name) {
            var f = frames[name];
            var c = makeCanvas(f[2], f[3]);
            c.getContext('2d').drawImage(sheet, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
            return c;
        };
        var define = function (name, canvas) {
            sprites[name] = { w: canvas.width, h: canvas.height, base: canvas, plain: null, tint: [null, null, null, null, null], fog: [null, null, null, null, null] };
        };
        Object.keys(frames).forEach(function (name) { define(name, cut(name)); });
        // seven rival liveries from four paintings
        ['rival-0', 'rival-1', 'rival-2', 'rival-3'].forEach(function (name, i) { define('crew-' + i, sprites[name].base); });
        define('crew-4', hueShift(sprites['rival-0'].base, -65));
        define('crew-5', hueShift(sprites['rival-1'].base, -28));
        define('crew-6', hueShift(sprites['rival-0'].base, 40));
        return sprites;
    }

    function spriteLevels(sprite, leg) {
        var levels = sprite.tint[leg];
        if (!levels) {
            var ambient = THEMES[leg].ambient;
            if (ambient) levels = mips(tinted(sprite.base, ambient, 'multiply'));
            else levels = sprite.plain || (sprite.plain = mips(sprite.base));
            sprite.tint[leg] = levels;
        }
        return levels;
    }
    function fogLevels(sprite, leg) {
        return sprite.fog[leg] || (sprite.fog[leg] = mips(tinted(sprite.base, THEMES[leg].haze, 'source-in')));
    }

    // The painted sunset is also the source of every other sky: its clouds are cut out by their distance
    // from the row's plain sky colour and repainted with each place's light.
    function buildSkies(art) {
        var w = 1290, h = 430;
        var src = makeCanvas(w, h);
        var sg = src.getContext('2d', { willReadFrequently: true });
        sg.imageSmoothingQuality = 'high';
        sg.drawImage(art, 0, 0, w, h);
        var data = sg.getImageData(0, 0, w, h).data;
        var alpha = new Uint8Array(w * h), light = new Uint8Array(w * h), rock = new Uint8Array(w * h);
        var sunX = 1162 / 2048 * w, sunY = 470 / 683 * h, sunR = 196 / 2048 * w;
        var x, y, i, sample = [];
        for (y = 0; y < h; y++) {
            sample.length = 0;
            for (x = Math.round(w * 0.36); x < w * 0.47; x += 3) { i = (y * w + x) * 4; sample.push([data[i], data[i + 1], data[i + 2]]); }
            for (x = Math.round(w * 0.66); x < w * 0.72; x += 3) { i = (y * w + x) * 4; sample.push([data[i], data[i + 1], data[i + 2]]); }
            sample.sort(function (a, b) { return (a[0] * 3 + a[1] * 6 + a[2]) - (b[0] * 3 + b[1] * 6 + b[2]); });
            var bg = sample[(sample.length / 2) | 0];
            for (x = 0; x < w; x++) {
                i = (y * w + x) * 4;
                var r = data[i], g = data[i + 1], b = data[i + 2];
                var p = y * w + x;
                var lum = (r * 3 + g * 6 + b) / 10;
                if (y > h * 0.845 && b > r * 1.15) { rock[p] = 255; light[p] = clamp(lum * 2, 0, 255); continue; }
                var dx = x - sunX, dy = y - sunY;
                if (dx * dx + dy * dy < sunR * sunR) continue;
                var diff = Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]);
                if (diff < 34) continue;
                alpha[p] = clamp((diff - 34) * 5, 0, 255);
                light[p] = clamp((lum - 85) * 1.9, 0, 255);
            }
        }
        return THEMES.map(function (theme, leg) {
            var c = makeCanvas(w, h);
            var g = c.getContext('2d');
            if (theme.key === 'cliffs') { g.drawImage(art, 0, 0, w, h); return c; }
            var out = g.createImageData(w, h);
            var lo = hex(theme.cloud[0]), hi = hex(theme.cloud[1]);
            for (var p = 0; p < w * h; p++) {
                var t = light[p] / 255;
                var q = p * 4;
                if (rock[p]) {
                    // the far mountains return only where the place has a coast of that kind
                    if (leg !== 0 && leg !== 4) continue;
                    var m = leg === 0 ? [96, 132, 168] : [112, 66, 130];
                    out.data[q] = m[0] + t * 50; out.data[q + 1] = m[1] + t * 50; out.data[q + 2] = m[2] + t * 40;
                    out.data[q + 3] = 255;
                } else if (alpha[p]) {
                    // banded light keeps the pixel-painted look
                    t = Math.round(t * 5) / 5;
                    out.data[q] = lerp(lo[0], hi[0], t); out.data[q + 1] = lerp(lo[1], hi[1], t); out.data[q + 2] = lerp(lo[2], hi[2], t);
                    out.data[q + 3] = alpha[p] * theme.cloudA;
                }
            }
            g.putImageData(out, 0, 0);
            return c;
        });
    }

    // the near coast of each place, painted as small pixel art and tiled along the horizon
    function buildCoasts() {
        var width = 1024, height = 72;
        return THEMES.map(function (theme, leg) {
            var c = makeCanvas(width, height);
            var g = c.getContext('2d');
            var rng = noiseSeed(900 + leg);
            var rect = function (colour, x, y, w, h) {
                g.fillStyle = colour;
                g.fillRect(x, y, w, h);
                if (x + w > width) g.fillRect(x - width, y, w, h);
            };
            // a hill as columns, so its edge stays on the pixel grid
            var mound = function (cx, half, tall, body, top, jag) {
                for (var x = -half; x < half; x += 2) {
                    var u = x / half;
                    var hh = Math.round((tall * Math.pow(1 - u * u, 0.7) + rng() * jag) / 2) * 2;
                    if (hh <= 0) continue;
                    var px = (Math.round(cx + x) + width) % width;
                    rect(body, px, height - hh, 2, hh);
                    rect(top, px, height - hh, 2, 2);
                }
            };
            var CROWN = ['..###.###..', '.#########.', '###########', '##.#####.##', '#..#.#.#..#', '#.........#'];
            var palm = function (x, y, size, colour) {
                x = (x + width) % width;
                for (var i = 0; i < size; i += 2) rect(colour, x + Math.round(i * i / size / 3), y - i, 2, 2);
                var tx = x + Math.round(size / 3), ty = y - size;
                CROWN.forEach(function (line, row) {
                    for (var c = 0; c < line.length; c++) if (line[c] === '#') rect(colour, (tx - 5 + c + width) % width, ty - 2 + row, 1, 1);
                });
            };
            var i, x, k;
            if (leg === 0) {
                for (i = 0; i < 9; i++) mound(i * 118 + rng() * 60, 60 + rng() * 50, 14 + rng() * 14, '#4d7f86', '#7aa98c', 3);
                for (i = 0; i < 40; i++) {
                    x = (rng() * width) | 0;
                    rect('#f4e6d8', x, height - 7 - ((rng() * 8) | 0), 4, 3);
                    rect('#c4604a', x, height - 10 - ((rng() * 2) | 0), 4, 2);
                }
                for (i = 0; i < 7; i++) mound(i * 150 + 40 + rng() * 70, 40 + rng() * 30, 7 + rng() * 7, '#2f6a68', '#55937a', 3);
            } else if (leg === 1) {
                for (i = 0; i < 6; i++) {
                    x = i * 170 + rng() * 80;
                    var half = 30 + rng() * 34;
                    mound(x, half, 14 + rng() * 6, '#1f8a70', '#4cc08a', 4);
                    for (k = 0; k < 7; k++) palm(Math.round(x - half * 0.65 + k * half * 0.21), height - 11, 9 + ((rng() * 8) | 0), '#126250');
                    rect('#f7e6ac', (Math.round(x - half) + width) % width, height - 5, Math.round(half * 2), 5);
                }
            } else if (leg === 3) {
                for (x = 0; x < width; x += 8 + ((rng() * 8) | 0)) {
                    var tall = 8 + ((rng() * rng() * 44) | 0);
                    var bw = 8 + ((rng() * 10) | 0);
                    rect('#0b0c2a', x, height - tall, bw, tall);
                    rect('#1c1c4a', x, height - tall, bw, 1);
                    for (var wy = height - tall + 3; wy < height - 4; wy += 4) {
                        for (var wx = x + 2; wx < x + bw - 2; wx += 3) {
                            if (rng() < 0.28) rect(rng() < 0.75 ? '#ffd27a' : '#8fe8ff', wx, wy, 1, 2);
                        }
                    }
                    if (tall > 34) rect('#ff4a5c', x + (bw >> 1), height - tall - 3, 2, 2);
                }
                for (i = 0; i < 4; i++) {
                    x = 90 + i * 260;
                    rect('#141438', x, height - 46, 3, 46);
                    rect('#141438', x - 8, height - 46, 36, 3);
                    rect('#141438', x + 24, height - 43, 1, 14);
                    rect('#ff4a5c', x, height - 49, 2, 2);
                }
                for (x = 0; x < width; x += 14) rect('#ffcf6e', x, height - 3, 2, 1);
            } else if (leg === 4) {
                for (i = 0; i < 8; i++) mound(i * 130 + rng() * 60, 60 + rng() * 40, 14 + rng() * 14, '#5c3470', '#f09a88', 3);
                for (i = 0; i < 6; i++) {
                    x = i * 170 + 30;
                    // a tiered stand: rows of heads under a striped awning on posts
                    for (k = 0; k < 4; k++) {
                        rect('#4a2c6c', x + k * 3, height - 6 - k * 3, 48 - k * 6, 3);
                        for (var h = x + k * 3 + 1; h < x + 47 - k * 3; h += 2) if (rng() < 0.8) rect(['#ffd45c', '#ff8a9a', '#8fd8ff', '#ffe8d8'][(rng() * 4) | 0], h, height - 7 - k * 3, 1, 1);
                    }
                    rect('#4a2c6c', x + 8, height - 22, 1, 7);
                    rect('#4a2c6c', x + 39, height - 22, 1, 7);
                    for (k = 0; k < 8; k++) rect(k % 2 ? '#fff0e0' : '#e0486a', x + 8 + k * 4, height - 24, 4, 2);
                }
            }
            // every coast dissolves a little into its haze at the foot
            var fade = g.createLinearGradient(0, height - 16, 0, height);
            fade.addColorStop(0, css(theme.hazeRGB, 0));
            fade.addColorStop(1, css(theme.hazeRGB, leg === 3 ? 0.35 : leg === 1 ? 0.3 : 0.6));
            g.globalCompositeOperation = 'source-atop';
            g.fillStyle = fade;
            g.fillRect(0, height - 16, width, 16);
            return c;
        });
    }

    function glowSprite(rgb) {
        var c = makeCanvas(64, 64);
        var g = c.getContext('2d');
        var grad = g.createRadialGradient(32, 32, 1, 32, 32, 32);
        grad.addColorStop(0, css(rgb, 0.95));
        grad.addColorStop(0.18, css(rgb, 0.55));
        grad.addColorStop(1, css(rgb, 0));
        g.fillStyle = grad;
        g.fillRect(0, 0, 64, 64);
        return c;
    }

    function loadAssets(ctx) {
        if (assetCache) return assetCache;
        var cache = { ready: false, failed: false, sprites: null, skies: null, coasts: null, marquee: null, glow: null };
        var json = fetch(ctx.asset('atlas.json')).then(function (r) {
            if (!r.ok) throw new Error('Regatta: atlas ' + r.status);
            return r.json();
        });
        cache.promise = Promise.all([json, loadImage(ctx.asset('regatta.webp')), loadImage(ctx.asset('regatta-sky.webp')), loadImage(ctx.asset('regatta-marquee.webp'))])
            .then(function (all) {
                cache.sprites = buildSprites(all[0], all[1]);
                cache.skies = buildSkies(all[2]);
                cache.coasts = buildCoasts();
                cache.marquee = all[3];
                cache.glow = { warm: glowSprite([255, 204, 110]), red: glowSprite([255, 70, 80]), cool: glowSprite([150, 220, 255]) };
                cache.ready = true;
                return cache;
            })
            .catch(function (error) {
                cache.failed = true;
                console.warn(error);
                if (assetCache === cache) assetCache = null;
                return cache;
            });
        assetCache = cache;
        return cache;
    }

    // The last cabinet forgets the pictures and the rasterised lettering.
    function releaseArt() {
        assetCache = null;
        atlases.clear();
        fallbackCache.clear();
        glyphCache.clear();
        prepared.clear();
    }

    Object.assign(P, {
        W: W, H: H, FOCAL: FOCAL, CAM_BACK: CAM_BACK, CAM_UP: CAM_UP, HORIZON: HORIZON, SKY_W: SKY_W, SKY_H: SKY_H, BOAT_W: BOAT_W, TAU: TAU,
        clamp: clamp, lerp: lerp, smooth: smooth, makeCanvas: makeCanvas, hex: hex, css: css, noiseSeed: noiseSeed, THEMES: THEMES,
        textWidth: textWidth, drawText: drawText, spriteLevels: spriteLevels, fogLevels: fogLevels, instances: instances, attracts: attracts,
        releaseArt: releaseArt, RIVAL_HUES: RIVAL_HUES, glyphCache: glyphCache, fallbackCache: fallbackCache, atlases: atlases,
        prepared: prepared, drawTitle: drawTitle, loadAssets: loadAssets
    });
})();
