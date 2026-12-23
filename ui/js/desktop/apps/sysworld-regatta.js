// Regatta 88, the cabinet: pseudo-3D picture, sprite art, sound and controls around the pure rules in
// sysworld-regatta-sim.js. The picture is 640x480 logical pixels; water is painted pixel by pixel into
// an ImageData, everything else is drawImage on top of it.
(function () {
    'use strict';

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

    // ---------------------------------------------------------------- water

    var TEX = 256;
    var waveMips = null;
    var classOf = null;

    // periodic value noise, stretched sideways so the crests lie as dashes across the fairway
    function buildWaves() {
        if (waveMips) return;
        var rng = noiseSeed(1988);
        var sum = new Float32Array(TEX * TEX);
        var layer = function (cx, cy, amp) {
            var nx = TEX / cx, ny = TEX / cy;
            var grid = new Float32Array(nx * ny);
            var i, x, y;
            for (i = 0; i < grid.length; i++) grid[i] = rng();
            for (y = 0; y < TEX; y++) {
                var gy = y / cy, y0 = gy | 0, fy = smooth(gy - y0), y1 = (y0 + 1) % ny;
                for (x = 0; x < TEX; x++) {
                    var gx = x / cx, x0 = gx | 0, fx = smooth(gx - x0), x1 = (x0 + 1) % nx;
                    var a = lerp(grid[y0 * nx + x0], grid[y0 * nx + x1], fx);
                    var b = lerp(grid[y1 * nx + x0], grid[y1 * nx + x1], fx);
                    sum[y * TEX + x] += lerp(a, b, fy) * amp;
                }
            }
        };
        layer(32, 8, 0.42);
        layer(16, 4, 0.34);
        layer(8, 4, 0.16);
        layer(4, 2, 0.08);
        // ranked, so a threshold is directly a share of the surface
        var order = new Uint32Array(TEX * TEX);
        for (var i = 0; i < order.length; i++) order[i] = i;
        var sorted = Array.prototype.slice.call(order).sort(function (a, b) { return sum[a] - sum[b]; });
        var base = new Uint8Array(TEX * TEX);
        for (i = 0; i < sorted.length; i++) base[sorted[i]] = (i * 256 / sorted.length) | 0;
        waveMips = [base];
        var size = TEX;
        for (var level = 1; level <= 6; level++) {
            var from = waveMips[level - 1], half = size >> 1;
            var to = new Uint8Array(half * half);
            for (var y = 0; y < half; y++) {
                for (var x = 0; x < half; x++) {
                    to[y * half + x] = (from[2 * y * size + 2 * x] + from[2 * y * size + 2 * x + 1] + from[(2 * y + 1) * size + 2 * x] + from[(2 * y + 1) * size + 2 * x + 1]) >> 2;
                }
            }
            waveMips.push(to);
            size = half;
        }
        classOf = new Uint8Array(256);
        for (i = 0; i < 256; i++) classOf[i] = i < 26 ? 0 : i < 82 ? 1 : i < 176 ? 2 : i < 240 ? 3 : 4;
    }

    function pack(r, g, b) { return (255 << 24) | (clamp(b, 0, 255) << 16) | (clamp(g, 0, 255) << 8) | clamp(r, 0, 255); }

    // ---------------------------------------------------------------- view

    function createView(options) {
        buildWaves();
        var q = options.q || 1;                 // resolution of the water relative to the logical picture
        var depth = options.depth || 220;       // segments drawn
        var bw = Math.round(W * q), bh = Math.round(H * q);
        var water = makeCanvas(bw, bh);
        var wg = water.getContext('2d', { willReadFrequently: true });   // kept in memory: the upload happens once, in drawImage
        var image = wg.createImageData(bw, bh);
        var pixels = new Uint32Array(image.data.buffer);
        var segDz = new Float32Array(depth + 2), segC = new Float32Array(depth + 2), segH = new Float32Array(depth + 2);
        var segX = new Float32Array(depth + 2), segY = new Float32Array(depth + 2), clipY = new Float32Array(depth + 2);
        var rowSea = new Uint32Array(5), rowLane = new Uint32Array(5);
        var palette = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
        var haze = [0, 0, 0], foam = [0, 0, 0], glint = [0, 0, 0];
        var skyTone = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        var theme = { a: 0, b: 0, t: 0 };
        var cam = { x: 0, h: 0, horizon: HORIZON, ready: false, roll: 0, z: 0 };
        var boats = [];                         // per frame: what is on the water, for wakes and sorting
        var order = [];                         // the rivals, farthest first
        for (var i = 0; i < 9; i++) boats.push({ z: 0, x: 0, y: 0, v: 0, lean: 0, sprite: '', player: false, on: false, seg: -1, air: false, id: 0 });
        var stars = [];
        var srng = noiseSeed(77);
        for (i = 0; i < 90; i++) stars.push([srng() * W, srng() * 150, srng() < 0.12 ? 2 : 1, srng() * TAU]);
        var headings = null, headingsFor = null;
        var particles = [];
        for (i = 0; i < 260; i++) particles.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 2, colour: '#fff' });
        var nextParticle = 0;
        var prng = noiseSeed(4242);
        var skyGradient = null, skyKey = '';

        function headingAt(course, z) {
            if (headingsFor !== course) {
                headingsFor = course;
                headings = new Float32Array(course.count + 1);
                for (var i = 0; i < course.count; i++) headings[i + 1] = headings[i] + course.curve[i] * course.seg;
            }
            var f = clamp(z / course.seg, 0, course.count - 1);
            var n = f | 0;
            return lerp(headings[n], headings[n + 1], f - n);
        }

        function mixTheme(course, z) {
            var leg = 0;
            while (leg < 4 && z >= course.legStart[leg + 1] - 190) leg++;
            var a = leg, b = leg, t = 0;
            if (leg > 0 && z < course.legStart[leg] + 150) { a = leg - 1; t = smooth((z - (course.legStart[leg] - 190)) / 340); }
            theme.a = a; theme.b = b; theme.t = t;
            var A = THEMES[a], B = THEMES[b];
            var mix = function (out, x, y) { out[0] = lerp(x[0], y[0], t); out[1] = lerp(x[1], y[1], t); out[2] = lerp(x[2], y[2], t); };
            for (var i = 0; i < 5; i++) mix(palette[i], A.waterRGB[i], B.waterRGB[i]);
            mix(haze, A.hazeRGB, B.hazeRGB);
            mix(foam, A.foamRGB, B.foamRGB);
            mix(glint, A.glintRGB, B.glintRGB);
            for (i = 0; i < 3; i++) mix(skyTone[i], A.skyRGB[i], B.skyRGB[i]);
        }

        function emit(x, y, vx, vy, life, size, colour) {
            var p = particles[nextParticle];
            nextParticle = (nextParticle + 1) % particles.length;
            p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.size = size; p.colour = colour;
        }

        function burst(x, y, count, power) {
            for (var i = 0; i < count; i++) {
                var side = prng() - 0.5;
                emit(x + side * 90, y - prng() * 8, side * power * 2.2, -power * (0.3 + prng() * 0.9), 0.35 + prng() * 0.5, 2 + ((prng() * 4) | 0), prng() < 0.7 ? '#ffffff' : css(palette[4]));
            }
        }

        function drawParticles(g, dt) {
            for (var i = 0; i < particles.length; i++) {
                var p = particles[i];
                if (p.life <= 0) continue;
                p.life -= dt;
                p.vy += 420 * dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                var a = p.life / p.max;
                g.globalAlpha = clamp(a * 1.6, 0, 1);
                g.fillStyle = p.colour;
                var s = a > 0.45 ? p.size : Math.max(1, p.size - 1);
                g.fillRect(p.x & ~0, p.y & ~0, s, s);
            }
            g.globalAlpha = 1;
        }

        // one painted row of sea between two projected segment edges
        function paintRow(py, dz, centre, camX, slope, time, wz, sunX, night, crestLine) {
            var ppm = FOCAL / dz * q;           // buffer pixels per metre
            var fog = clamp((dz - 30) / 640, 0, 1);
            fog = 1 - (1 - fog) * (1 - fog);
            var near = clamp(1 - (dz - 8) / 40, 0, 1);
            var shade = clamp(1 - slope * 2.4, 0.72, 1.3) * (1 - near * 0.1);
            var band = ((wz / 13) | 0) & 1;
            var calm = 1 - near * 0.45;         // close water keeps its colours together
            var far = clamp((dz - 200) / 420, 0, 1);
            var i, c;
            for (i = 0; i < 5; i++) {
                c = palette[i];
                // waves lose their contrast with distance, which also keeps them from flickering
                var base = palette[2];
                var flat = i === 4 ? Math.max(far, near * 0.3) : Math.max(far, 1 - calm);
                var r = lerp(c[0], base[0], flat) * shade, gr = lerp(c[1], base[1], flat) * shade, b = lerp(c[2], base[2], flat) * shade;
                var sea = 0.9 + (band ? 0.015 : -0.015);
                var lane = 1.07 + (band ? 0.06 : -0.03);
                rowSea[i] = pack(lerp(r * sea, haze[0], fog), lerp(gr * sea, haze[1], fog), lerp(b * sea, haze[2], fog));
                rowLane[i] = pack(lerp(r * lane, haze[0], fog), lerp(gr * lane, haze[1], fog), lerp(b * lane, haze[2], fog));
            }
            var foamColour = pack(lerp(foam[0], haze[0], fog * 0.8), lerp(foam[1], haze[1], fog * 0.8), lerp(foam[2], haze[2], fog * 0.8));

            // texture coordinates: 9 texels per metre across, 3 along, coarser mips far out
            var footprint = Math.max(20 / ppm, dz * dz / (FOCAL * CAM_UP * q) * 2.2);
            var level = footprint <= 1.5 ? 0 : Math.min(6, Math.round(Math.log2(footprint)));
            var tex = waveMips[level], size = TEX >> level, mask = size - 1;
            var left = camX - centre - (bw / 2) / ppm;            // metres from the lane centre at pixel 0
            var du = 20 / ppm / (1 << level);
            var u = left * 20 / (1 << level) + 4096;
            var v = (((wz * 6.4 + time * 8) / (1 << level)) | 0) & mask;
            var row = v * size;
            // the long swell underneath, four times larger
            var level2 = Math.max(0, level - 2);
            var tex2 = waveMips[level2], size2 = TEX >> level2, mask2 = size2 - 1;
            var du2 = 5 / ppm / (1 << level2);
            var u2 = (left * 5 - time * 14) / (1 << level2) + 4096;
            var row2 = ((((wz * 1.7 - time * 3) / (1 << level2)) | 0) & mask2) * size2;

            var edgeL = (-12 - left) * ppm, edgeR = (12 - left) * ppm;
            var half = Math.max(0.7, 0.34 * ppm);
            var a0 = clamp((edgeL - half) | 0, 0, bw), a1 = clamp((edgeL + half + 1) | 0, 0, bw);
            var b0 = clamp((edgeR - half) | 0, 0, bw), b1 = clamp((edgeR + half + 1) | 0, 0, bw);
            var offset = py * bw, x, s;
            var lace = ((wz * 0.9) % 6 < 4.2 ? 70 : 200);
            // wakes are thinner paint than the foam line: half water, half white
            var wash = pack(lerp(lerp(palette[3][0], foam[0], 0.62), haze[0], fog), lerp(lerp(palette[3][1], foam[1], 0.62), haze[1], fog), lerp(lerp(palette[3][2], foam[2], 0.62), haze[2], fog));        // broken foam line, so speed can be read
            if (fog > 0.55) lace = 120;

            for (x = 0; x < bw; x++, u += du, u2 += du2) {
                s = (tex[row + (u & mask)] + tex2[row2 + (u2 & mask2)]) >> 1;
                // two layers averaged crowd the middle; spread them out again
                s = ((s - 128) * 3 >> 1) + 128;
                s = s < 0 ? 0 : s > 255 ? 255 : s;
                if (x >= a1 && x < b0) pixels[offset + x] = rowLane[classOf[s]];
                else if (x < a0 || x >= b1) pixels[offset + x] = rowSea[classOf[s]];
                else pixels[offset + x] = tex[row + (u & mask)] > lace ? foamColour : rowLane[classOf[s]];
            }

            // the glitter path under the sun or moon
            if (sunX != null) {
                var spread = (10 + (py / q - cam.horizon) * (night ? 0.2 : 0.34)) * q;
                var from = clamp((sunX * q - spread) | 0, 0, bw), to = clamp((sunX * q + spread) | 0, 0, bw);
                var gl = pack(lerp(glint[0], haze[0], fog * 0.4), lerp(glint[1], haze[1], fog * 0.4), lerp(glint[2], haze[2], fog * 0.4));
                var flick = ((time * 11) | 0) * 17;
                for (x = from; x < to; x++) {
                    var d = Math.abs(x - sunX * q) / spread;
                    s = tex[(((py * 13 + flick) & mask) * size) + ((((x * 2 / q) | 0) + py * 31 + flick) & mask)];
                    if (s > 196 + d * 62 + near * 22) pixels[offset + x] = gl;
                }
            }

            // wakes: two spreading foam arms and the churned water behind each boat
            for (i = 0; i < boats.length; i++) {
                var boat = boats[i];
                if (!boat.on || boat.air) continue;
                var age = boat.z - wz;
                var reach = 5 + boat.v * 0.28;
                if (age < -0.6 || age > reach || boat.v < 8) continue;
                var fade = clamp(1 - age / reach, 0, 1);
                var mid = (boat.x * 12 - left) * ppm;
                var arm = (1.2 + age * 0.14) * ppm;
                var thick = Math.max(0.7, (0.13 + age * 0.008) * ppm);
                var limit = 268 - fade * 112;
                var ink = age < reach * 0.3 ? foamColour : wash;
                var side, from2, to2;
                for (side = -1; side <= 1; side += 2) {
                    from2 = clamp((mid + side * arm - thick) | 0, 0, bw); to2 = clamp((mid + side * arm + thick + 1) | 0, 0, bw);
                    for (x = from2; x < to2; x++) {
                        if (tex[row + ((((x - mid) * 30 / ppm) + i * 37) & mask)] > limit - 30) pixels[offset + x] = ink;
                    }
                }
                if (age < reach * 0.55) {
                    var core = (0.5 + age * 0.03) * ppm;
                    from2 = clamp((mid - core) | 0, 0, bw); to2 = clamp((mid + core + 1) | 0, 0, bw);
                    for (x = from2; x < to2; x++) {
                        if (tex[row + ((((x - mid) * 44 / ppm) + 91) & mask)] > 160 + age / reach * 220) pixels[offset + x] = ink;
                    }
                }
            }

            if (crestLine) {
                var lip = pack(lerp(foam[0], haze[0], fog), lerp(foam[1], haze[1], fog), lerp(foam[2], haze[2], fog));
                for (x = 0; x < bw; x++) if (tex[row + ((x * 3) & mask)] > 168) pixels[offset + x] = lip;
            }
        }

        function paintSea(course, camZ, camY, camX, time, sunX, night) {
            var seg = course.seg;
            var base = Math.floor(camZ / seg);
            var frac = camZ / seg - base;
            var x = 0, dx = -((course.curve[base] || 0) * frac * seg * seg);
            var n, i;
            // the lane centre of every segment edge, relative to the centre at the camera
            for (n = 0; n <= depth; n++) {
                i = base + n;
                segDz[n] = i * seg - camZ;
                segC[n] = x;
                x += dx;
                dx += (course.curve[i] || 0) * seg * seg;
                var h0 = course.height[i - 1] || 0, h1 = course.height[i] || 0;
                segH[n] = (h0 + h1) / 2;
            }
            // shift so the player's own stretch of lane sits at the camera's side offset
            var at = CAM_BACK / seg + frac;
            var at0 = at | 0;
            var ref = lerp(segC[at0], segC[at0 + 1], at - at0);
            for (n = 0; n <= depth; n++) {
                segC[n] -= ref;
                var dz = Math.max(3.5, segDz[n]);
                segX[n] = W / 2 + FOCAL * (segC[n] - camX) / dz;
                segY[n] = cam.horizon + FOCAL * (camY - segH[n]) / dz;
            }

            pixels.fill(0);
            var top = bh;                       // lowest free row (buffer pixels), filled upwards
            var hidden = 0;
            for (n = 0; n < depth; n++) {
                clipY[n] = top / q;
                if (segDz[n + 1] <= 3.6) continue;
                var near = Math.max(3.5, segDz[n]), far = segDz[n + 1];
                var y1 = segY[n] * q, y2 = segY[n + 1] * q;
                var from = Math.min(top, Math.ceil(y1 - 0.5));
                var to = Math.max(0, Math.ceil(y2 - 0.5));
                // a stretch counts as hidden only when it lies clearly behind the water in front
                if (from <= to) { if (y1 > top + 1.5) hidden++; continue; }
                var slope = (segH[n + 1] - segH[n]) / seg;
                var crest = hidden > 1 && n > 3;
                hidden = 0;
                for (var py = from - 1; py >= to; py--) {
                    var t = clamp((y1 - (py + 0.5)) / (y1 - y2), 0, 1);
                    var z = 1 / lerp(1 / near, 1 / far, t);
                    var f = (z - segDz[n]) / (segDz[n + 1] - segDz[n]);
                    paintRow(py, z, lerp(segC[n], segC[n + 1], f), camX, slope, time, camZ + z, sunX, night, crest && py === from - 1);
                }
                top = to;
            }
            clipY[depth] = top / q;

            // whatever lies between the last wave and the horizon is open sea in haze
            var horizonRow = Math.ceil(cam.horizon * q) + 1;
            if (top > horizonRow) {
                for (var row = top - 1; row >= horizonRow; row--) {
                    var k = (row - horizonRow) / Math.max(8, top - horizonRow);
                    var colour = pack(lerp(haze[0], palette[2][0], k * 0.18), lerp(haze[1], palette[2][1], k * 0.18), lerp(haze[2], palette[2][2], k * 0.18));
                    pixels.fill(colour, row * bw, (row + 1) * bw);
                }
                top = horizonRow;
            }
            var first = clamp(top, 0, bh - 1);
            wg.clearRect(0, 0, bw, bh);
            wg.putImageData(image, 0, 0, 0, first, bw, bh - first);
            return first / q;
        }

        // place a point of the world on the screen; returns false outside the drawn distance
        var spot = { x: 0, y: 0, scale: 0, clip: 0, dz: 0 };
        function project(course, camZ, camY, camX, z, lateral, y) {
            var dz = z - camZ;
            if (dz < 4.2) return false;
            var seg = course.seg;
            var base = Math.floor(camZ / seg);
            var f = z / seg - base;
            var n = f | 0;
            if (n < 0 || n >= depth) return false;
            var centre = lerp(segC[n], segC[n + 1], f - n);
            spot.scale = FOCAL / dz;
            spot.x = W / 2 + spot.scale * (centre + lateral - camX);
            spot.y = cam.horizon + spot.scale * (camY - (y == null ? lerp(segH[n], segH[n + 1], f - n) : y));
            spot.clip = clipY[n];
            spot.dz = dz;
            return true;
        }

        // draw a sprite whose foot stands at (x, y), cut off at the crest line
        function blit(g, levels, sprite, x, y, width, clip, flip) {
            var height = width * sprite.h / sprite.w;
            var top = y - height * 0.95;
            var visible = y > clip + 2 ? Math.min(height, clip - top) : height;
            if (visible <= 0.5 || width < 1.2) return;
            var ratio = width / sprite.w;
            g.imageSmoothingEnabled = ratio < 1.15;
            var level = ratio > 0.62 ? 0 : ratio > 0.31 ? 1 : ratio > 0.155 ? 2 : 3;
            var img = levels[level];
            var sh = img.height * visible / height;
            if (flip) {
                g.save();
                g.translate(x, 0);
                g.scale(-1, 1);
                g.drawImage(img, 0, 0, img.width, sh, -width / 2, top, width, visible);
                g.restore();
            } else g.drawImage(img, 0, 0, img.width, sh, x - width / 2, top, width, visible);
            g.imageSmoothingEnabled = true;
        }

        function drawSprite(g, sprite, x, y, width, clip, fog, alpha, flip) {
            g.globalAlpha = alpha;
            blit(g, spriteLevels(sprite, theme.a), sprite, x, y, width, clip, flip);
            if (theme.t > 0.01 && theme.a !== theme.b) {
                g.globalAlpha = alpha * theme.t;
                blit(g, spriteLevels(sprite, theme.b), sprite, x, y, width, clip, flip);
            }
            if (fog > 0.03) {
                g.globalAlpha = alpha * fog;
                blit(g, fogLevels(sprite, theme.t > 0.5 ? theme.b : theme.a), sprite, x, y, width, clip, flip);
            }
            g.globalAlpha = 1;
        }

        function nightness() {
            var a = THEMES[theme.a].key === 'night' ? 1 : 0, b = THEMES[theme.b].key === 'night' ? 1 : 0;
            return lerp(a, b, theme.t);
        }

        function drawSky(g, assets, course, z, time) {
            var h = cam.horizon;
            var key = theme.a + ':' + theme.b + ':' + Math.round(theme.t * 40) + ':' + Math.round(h);
            if (key !== skyKey) {
                skyKey = key;
                skyGradient = g.createLinearGradient(0, h - SKY_H, 0, h);
                skyGradient.addColorStop(0, css(skyTone[0]));
                skyGradient.addColorStop(0.55, css(skyTone[1]));
                skyGradient.addColorStop(1, css(skyTone[2]));
            }
            g.fillStyle = skyGradient;
            g.fillRect(-60, -80, W + 120, h + 150);

            var heading = headingAt(course, z);
            var night = nightness();
            var starry = lerp(THEMES[theme.a].stars, THEMES[theme.b].stars, theme.t);
            if (starry > 0) {
                g.fillStyle = '#eef2ff';
                for (var i = 0; i < stars.length; i++) {
                    var st = stars[i];
                    g.globalAlpha = starry * (0.55 + 0.45 * Math.sin(time * 1.7 + st[3])) * (st[1] < h - 40 ? 1 : 0);
                    var sx = ((st[0] - heading * 90) % W + W) % W;
                    g.fillRect(sx | 0, (st[1] + h - HORIZON) | 0, st[2], st[2]);
                }
                g.globalAlpha = 1;
            }

            var sunX = null;
            var layers = theme.t > 0.01 && theme.a !== theme.b ? 2 : 1;
            for (var l = 0; l < layers; l++) {
                var leg = l ? theme.b : theme.a;
                var T = THEMES[leg];
                var alpha = l ? theme.t : 1;
                if (T.sun) {
                    var s = T.sun;
                    var x = s.x * W - Math.sin(heading * 0.8) * 190;
                    var y = h - s.up;
                    g.globalAlpha = layers === 2 ? (l ? theme.t : 1 - theme.t) : 1;
                    drawSun(g, s, x, y, T);
                    if (l === layers - 1 || theme.t < 0.5) sunX = x;
                }
                // painted clouds, mirrored side by side so the panorama never shows an edge
                g.globalAlpha = alpha;
                var art = assets.skies[leg];
                var period = SKY_W * 2;
                var shift = ((-12 - heading * 240 - (leg === 2 ? 0 : time * 1.2 + leg * 230)) % period + period) % period;
                for (var copy = -1; copy <= 1; copy++) {
                    var left = shift + copy * period;
                    if (left < W + 60 && left + SKY_W > -60) g.drawImage(art, left, h + 3 - SKY_H, SKY_W, SKY_H);
                    var mirrored = left + SKY_W;
                    if (mirrored < W + 60 && mirrored + SKY_W > -60) {
                        g.save();
                        g.translate(mirrored + SKY_W, 0);
                        g.scale(-1, 1);
                        g.drawImage(art, 0, h + 3 - SKY_H, SKY_W, SKY_H);
                        g.restore();
                    }
                }
                if (T.key === 'cliffs') {
                    var painted = ((shift + SKY_W * 1162 / 2048) % period + period) % period;
                    if (painted > W + 100) painted = period - painted + 2 * shift;
                    if (painted > -80 && painted < W + 80 && (l === layers - 1 || theme.t < 0.5)) sunX = painted;
                }
                var coast = assets.coasts[leg];
                var move = ((-heading * 420 - leg * 171) % coast.width + coast.width) % coast.width;
                g.imageSmoothingEnabled = false;
                g.drawImage(coast, Math.round(move - coast.width), Math.round(h + 2 - coast.height));
                if (move < W + 60) g.drawImage(coast, Math.round(move), Math.round(h + 2 - coast.height));
                g.imageSmoothingEnabled = true;
                g.globalAlpha = 1;
            }
            // a thin bright seam where sea meets sky
            g.fillStyle = css(haze, 0.8);
            g.fillRect(-60, Math.round(h) - 1, W + 120, 5);
            return { sunX: sunX, night: night };
        }

        function drawSun(g, s, x, y, T) {
            var r = s.r;
            var halo = g.createRadialGradient(x, y, r * 0.8, x, y, r * 2.4);
            var c1 = hex(s.c[0]);
            halo.addColorStop(0, css(c1, 0.38));
            halo.addColorStop(1, css(c1, 0));
            g.fillStyle = halo;
            g.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
            var c2 = hex(s.c[1]);
            for (var row = -r; row < r; row += 2) {
                var half = Math.round(Math.sqrt(r * r - (row + 1) * (row + 1)) / 2) * 2;
                var t = (row + r) / (2 * r);
                if (s.stripes && t > 0.55 && ((row + r) % 10) < 2 + (t - 0.55) * 9) continue;
                g.fillStyle = css([lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)]);
                g.fillRect(Math.round(x - half), Math.round(y + row), half * 2, 2);
            }
            if (s.moon) {
                g.fillStyle = 'rgba(120,136,190,0.45)';
                g.fillRect(x - 10, y - 9, 8, 8);
                g.fillRect(x + 3, y + 2, 10, 8);
                g.fillRect(x - 6, y + 10, 6, 4);
                g.fillRect(x + 8, y - 12, 4, 4);
            }
        }

        function glow(g, img, x, y, radius, alpha) {
            g.globalCompositeOperation = 'lighter';
            g.globalAlpha = alpha;
            g.drawImage(img, x - radius, y - radius, radius * 2, radius * 2);
            g.globalAlpha = 1;
            g.globalCompositeOperation = 'source-over';
        }

        // lamps of the night: a halo at the light and a broken streak on the water below
        function lamp(g, img, colour, x, y, waterY, size, clip, time, strength) {
            if (y > clip || size < 0.6) return;
            glow(g, img, x, y, size * 3.2, strength);
            g.globalCompositeOperation = 'lighter';
            g.fillStyle = colour;
            var reach = Math.min(70, (waterY - y) * 0.9 + size * 4);
            for (var k = 0; k < 9; k++) {
                var py = waterY + 2 + k * reach / 9;
                if (py > clip) break;
                var wobble = Math.sin(time * 6 + k * 2.1 + x * 0.05) * (1 + k * 0.6);
                g.globalAlpha = strength * 0.5 * (1 - k / 10);
                g.fillRect(x - size * 0.6 + wobble, py, size * 1.2 + (k % 3), 2);
            }
            g.globalAlpha = 1;
            g.globalCompositeOperation = 'source-over';
        }

        function drawBanner(g, object, x, y, width, clip, info) {
            var height = width * 233 / 321;
            var top = y - height * 0.95;
            var by = top + height * 0.2;
            if (width < 60 || by + 8 > clip) return;
            var room = width * 0.5;
            if (object.banner === 'start' && info.phase !== 'race') {
                var lit = info.phase === 'count' ? clamp(4 - Math.ceil(info.count - 0.4), 0, 3) : info.phase === 'ready' ? 0 : 3;
                var green = info.phase === 'count' && info.count <= 0.4;
                for (var i = 0; i < 3; i++) {
                    var cx = x + (i - 1) * width * 0.13;
                    var r = width * 0.042;
                    g.fillStyle = '#14082e';
                    g.beginPath(); g.arc(cx, by, r + 3, 0, TAU); g.fill();
                    g.fillStyle = green ? '#4dff6a' : i < lit ? '#ff3344' : '#5a2a3c';
                    g.beginPath(); g.arc(cx, by, r, 0, TAU); g.fill();
                    g.fillStyle = 'rgba(255,255,255,0.7)';
                    g.fillRect(cx - r * 0.45, by - r * 0.5, Math.max(1, r * 0.35), Math.max(1, r * 0.35));
                    if (green || i < lit) glow(g, info.assets.glow[green ? 'cool' : 'red'], cx, by, r * 3, 0.55);
                }
                return;
            }
            var label = object.banner === 'finish' ? info.labels.finish : object.banner === 'leg' ? info.labels.legShort[object.leg] : info.labels.start;
            var scale = Math.max(1, Math.min(8, Math.floor(room / Math.max(1, textWidth(label, 1)))));
            if (textWidth(label, scale) > room * 1.1) return;
            drawText(g, label, x, by - 3.5 * scale, scale, '#c4142c', 0.5, null);
        }

        // hull shadow and a rippled mirror image keep a boat sitting in the water
        function contact(g, sprite, x, waterY, width, clip, air, alpha, time) {
            if (waterY > clip + 2) return;
            g.fillStyle = '#05061c';
            g.globalAlpha = alpha * (0.42 - Math.min(0.24, air * 0.0025));
            g.beginPath();
            g.ellipse(x, waterY - width * 0.04, width * (0.5 - Math.min(0.14, air * 0.001)), width * 0.13, 0, 0, TAU);
            g.fill();
            if (width > 16) {
                var img = spriteLevels(sprite, theme.a)[width > sprite.w * 0.5 ? 1 : 2];
                var height = width * sprite.h / sprite.w * 0.3;
                var slices = 6;
                g.save();
                g.translate(0, waterY * 2 + air);
                g.scale(1, -1);
                for (var i = 0; i < slices; i++) {
                    var h = height / slices;
                    var wobble = Math.sin(time * 9 + i * 1.9) * (1 + i * 0.5) * width / 180;
                    g.globalAlpha = alpha * 0.2 * (1 - i / slices);
                    g.drawImage(img, 0, img.height * (1 - (i + 1) * 0.5 / slices), img.width, img.height * 0.5 / slices,
                        x - width / 2 + wobble, waterY - (i + 1) * h, width, h + 0.5);
                }
                g.restore();
            }
            g.globalAlpha = 1;
        }

        var seen = [];                          // rival screen positions, for slipstream and names

        function render(g, sim, assets, scene) {
            var course = sim.course, s = sim.state, p = s.player;
            var dt = scene.dt, time = scene.time, reduced = scene.reduced;
            var a = s.alpha;
            var pz = lerp(p.pz, p.z, a), px = lerp(p.px, p.x, a), py = lerp(p.py, p.y, a);
            var camZ = pz - CAM_BACK;
            var ground = sim.heightAt(pz);
            var rise = sim.heightAt(pz + 7) - sim.heightAt(pz - 7);
            if (!cam.ready || Math.abs(camZ - cam.z) > 60) {
                cam.ready = true; cam.x = px * 12; cam.h = ground; cam.horizon = HORIZON; cam.roll = 0;
            }
            cam.z = camZ;
            var follow = 1 - Math.exp(-dt * 9);
            cam.x += (px * 12 - cam.x) * follow;
            // the camera rides the swell and only half follows a jump
            cam.h += (lerp(ground, py, 0.45) - cam.h) * (1 - Math.exp(-dt * 12));
            var wantHorizon = HORIZON + clamp(rise / 14 * 250, -36, 36) + Math.max(0, py - ground) * 5;
            cam.horizon += (wantHorizon - cam.horizon) * (1 - Math.exp(-dt * 7));
            var camX = cam.x;
            var camY = CAM_UP + cam.h;
            var shake = reduced ? 0 : scene.shake;

            mixTheme(course, pz);

            // boats on the water this frame
            var b = boats[0];
            b.on = true; b.z = pz; b.x = px; b.y = py; b.v = p.v; b.lean = p.lean; b.player = true; b.air = py - ground > 0.4;
            for (var i = 0; i < s.rivals.length; i++) {
                var r = s.rivals[i];
                var t = boats[i + 1];
                t.z = lerp(r.pz, r.z, a); t.x = lerp(r.px, r.x, a); t.y = lerp(r.py, r.y, a); t.v = r.v; t.lean = r.lean; t.id = r.id;
                t.on = t.z - camZ > 4.5 && t.z - camZ < depth * course.seg * 0.92; t.air = false; t.player = false;
            }

            g.save();
            var roll = 0;
            if (!reduced) {
                cam.roll += (-p.lean * 0.028 * clamp(p.v / 60, 0, 1) - cam.roll) * (1 - Math.exp(-dt * 6));
                roll = cam.roll;
            }
            if (roll || shake) {
                var grow = 1 + Math.abs(roll) * 1.5 + (shake ? 0.025 : 0);
                g.translate(W / 2 + Math.sin(time * 71) * shake * 7, H * 0.62 + Math.cos(time * 53) * shake * 6);
                g.rotate(roll);
                g.scale(grow, grow);
                g.translate(-W / 2, -H * 0.62);
            }

            var sky = drawSky(g, assets, course, pz, time);
            var first = paintSea(course, camZ, camY, camX, time, sky.sunX, sky.night > 0.5);
            g.imageSmoothingEnabled = false;
            var fy = Math.floor(first * q);
            if (bh - fy > 0) g.drawImage(water, 0, fy, bw, bh - fy, 0, fy / q, W, (bh - fy) / q);
            g.imageSmoothingEnabled = true;
            if (roll || shake) {
                // the tilted picture must not show bare corners below
                g.fillStyle = css(palette[1]);
                g.fillRect(-60, H - 0.5, W + 120, 40);
            }

            var base = Math.floor(camZ / course.seg);
            var night = sky.night;
            var farthest = depth * course.seg;
            seen.length = 0;
            var info = scene.info;
            info.phase = s.phase; info.count = s.count; info.assets = assets;

            for (i = 1; i < boats.length; i++) {
                boats[i].seg = boats[i].on ? Math.floor(boats[i].z / course.seg) - base : -1;
                // insertion sort, farthest first; the order hardly changes between frames
                var moving = boats[i];
                for (var at = i - 1; at > 0 && order[at - 1].z < moving.z; at--) order[at] = order[at - 1];
                order[at] = moving;
            }

            var drawRival = function (boat) {
                if (!project(course, camZ, camY, camX, boat.z, boat.x * 12, boat.y)) return;
                var dz = spot.dz;
                var fog = smooth((dz - 110) / (farthest - 200)) * 0.85;
                var alpha = clamp((dz - 5.2) / 1.3, 0, 1);
                if (boat.z < pz && Math.abs(boat.x - px) < 0.3) alpha *= 0.7;
                var crew = assets.sprites['crew-' + boat.id];
                var w = BOAT_W * 0.95 * spot.scale;
                var bob = Math.sin(time * 11 + boat.id * 2) * spot.scale * 0.05;
                var x = spot.x, y = spot.y, clip = spot.clip;
                contact(g, crew, x, y + w * 0.05, w, clip, 0, alpha, time);
                g.save();
                g.translate(x, y + bob + w * 0.06);
                g.rotate(boat.lean * 0.11);
                drawSprite(g, crew, 0, 0, w, clip - y - bob - w * 0.06, fog, alpha, false);
                g.restore();
                if (night > 0.2) glow(g, assets.glow.cool, x, y - w * 0.12, w * 0.6, night * 0.35 * alpha);
                if (dz < 170 && y - w < clip) seen.push(x, y - w * sprite0(crew), dz, boat.id, boat.z - pz);
            };

            for (var n = depth - 1; n >= 0; n--) {
                var index = base + n;
                var list = course.objects[index];
                var k, o, dz, fog, alpha;
                if (list) {
                    for (k = 0; k < list.length; k++) {
                        o = list[k];
                        if (!project(course, camZ, camY, camX, o.z, o.x * 12, null)) continue;
                        dz = spot.dz;
                        fog = smooth((dz - 90) / (farthest - 190)) * 0.9;
                        alpha = clamp((farthest - 12 - dz) / (farthest * 0.16), 0, 1);
                        // things about to pass the camera give way instead of filling the screen
                        if (o.sprite !== 'arch' && o.sprite !== 'start') alpha *= clamp((dz - 4.5) / 4, 0, 1);
                        if (!o.sprite || alpha <= 0.01) continue;
                        var sprite = assets.sprites[o.sprite];
                        var width = o.w * spot.scale;
                        var x = spot.x, y = spot.y, clip = spot.clip;
                        if (x + width / 2 < -40 || x - width / 2 > W + 40) continue;
                        if (o.sprite === 'buoy' || o.sprite === 'mark' || o.sprite === 'yacht' || o.sprite === 'fisher') {
                            y += Math.sin(time * 2.6 + o.z) * spot.scale * 0.14;
                        }
                        if (o.hit && s.t - o.hit < 1.2) {
                            g.save();
                            g.translate(x, y);
                            g.rotate(Math.sin((s.t - o.hit) * 14) * (1.2 - (s.t - o.hit)) * 0.5);
                            drawSprite(g, sprite, 0, 0, width, clip - y, fog, alpha, o.flip);
                            g.restore();
                        } else drawSprite(g, sprite, x, y, width, clip, fog, alpha, o.flip);
                        var height = width * sprite.h / sprite.w;
                        var top = y - height * 0.95;
                        if (night > 0.2) {
                            var strength = night * alpha * (1 - fog * 0.5);
                            if (o.sprite === 'buoy') lamp(g, assets.glow.red, '#ff4a5c', x, top + height * 0.08, y, width * 0.14, clip, time, strength * (0.7 + 0.3 * Math.sin(time * 4 + o.z)));
                            else if (o.sprite === 'lighthouse') lamp(g, assets.glow.warm, '#ffd27a', x, top + height * 0.19, y, width * 0.09, clip, time, strength);
                            else if (o.sprite === 'bar') {
                                for (var j = -1; j <= 1; j++) lamp(g, assets.glow.warm, '#ffb060', x + j * width * 0.19 * (o.flip ? -1 : 1), top + height * 0.4, y, width * 0.035, clip, time, strength);
                            } else if (o.sprite === 'fisher' || o.sprite === 'yacht') lamp(g, assets.glow.cool, '#9fe4ff', x, top + height * 0.42, y, width * 0.05, clip, time, strength * 0.8);
                        }
                        if (o.gate && !o.gate.done && o.x < o.gate.x && width > 5) {
                            // a chevron between the two flags says: through here
                            var mx = x + 0.44 * 12 * spot.scale;
                            var bob = Math.sin(time * 6) * 2;
                            var cs = Math.max(2, Math.min(6, width / 9));
                            if (top + bob < clip) {
                                g.fillStyle = '#ffe04a';
                                g.globalAlpha = alpha * (0.55 + 0.45 * Math.sin(time * 9));
                                for (var c = 0; c < 3; c++) g.fillRect(mx - (3 - c) * cs, top + bob + c * cs, (3 - c) * 2 * cs, cs);
                                g.globalAlpha = 1;
                            }
                        }
                        if (o.banner) drawBanner(g, o, x, y, width, clip, info);
                    }
                }
                // farthest first within a segment as well
                for (k = 0; k < order.length; k++) if (order[k].seg === n && order[k].z >= pz) drawRival(order[k]);
            }

            drawPlayer(g, sim, assets, scene, camY, camX, px, py, ground);
            for (i = 0; i < order.length; i++) if (order[i].seg >= 0 && order[i].z < pz) drawRival(order[i]);
            drawParticles(g, dt);
            g.restore();
            drawSpeed(g, p, time, reduced);
        }

        function sprite0(sprite) { return sprite.h / sprite.w * 0.93; }

        var playerSpot = { x: W / 2, y: 400, width: 160 };

        function drawPlayer(g, sim, assets, scene, camY, camX, px, py, ground) {
            var s = sim.state, p = s.player, time = scene.time, dt = scene.dt;
            var scale = FOCAL / CAM_BACK;
            var x = W / 2 + scale * (px * 12 - camX);
            var waterY = cam.horizon + scale * (camY - ground);
            var y = cam.horizon + scale * (camY - py);
            // the hull never leaves the frame, whatever the swell does
            var lift = waterY - y;
            waterY = clamp(waterY, 360, 432);
            y = waterY - lift;
            var fraction = clamp(p.v / 80, 0, 1);
            var bounce = p.air ? 0 : Math.sin(time * 23) * 1.6 * fraction + (p.off ? Math.sin(time * 41) * 4 * fraction : 0);
            var pose = clamp(Math.round(p.lean * 2.3) + 2, 0, 4);
            var spin = 0, blink = 1;
            if (p.crash > 0) {
                var turn = (1.35 - p.crash) / 1.35;
                pose = [2, 3, 4, 4, 3, 2, 1, 0, 0, 1][Math.floor(turn * 20) % 10];
                spin = Math.sin(turn * TAU * 2) * (1 - turn) * 0.75 * p.spin;
                y -= Math.abs(Math.sin(turn * Math.PI * 2.5)) * 26 * (1 - turn);
            } else if (p.inv > 0 && !scene.reduced) {
                blink = Math.sin(time * 24) > 0 ? 1 : 0.45;
            }
            var sprite = assets.sprites['boat-' + pose];
            // every pose is drawn at one scale so the boat does not breathe while steering
            var width = BOAT_W * scale * sprite.w / 185;
            var foot = y + 14 + bounce;
            playerSpot.x = x; playerSpot.y = foot - width * sprite.h / sprite.w * 0.55; playerSpot.width = width;

            if (s.phase !== 'ready' && p.v > 6 && !p.air) {
                var amount = fraction * (p.turbo > 0 ? 9 : 5) + (p.off ? 6 : 0);
                if (dt > 0) {
                    for (var i = 0; i < amount; i++) {
                        var side = i % 2 ? 1 : -1;
                        emit(x + side * (width * 0.34 + prng() * 14) + p.vx * 0.6, waterY + 4 + prng() * 10,
                            side * (40 + prng() * 150) * fraction - p.vx * 2, -(60 + prng() * (p.off ? 260 : 150)) * fraction,
                            0.22 + prng() * 0.3, 2 + ((prng() * 3) | 0), prng() < 0.65 ? '#ffffff' : css(palette[4]));
                    }
                }
            }
            contact(g, sprite, x, waterY + 12, width * 0.98, H + 50, lift, 1, time);

            // twin jets
            if (p.v > 12 && !p.air && p.crash <= 0) {
                var len = 10 + fraction * 22 + (p.turbo > 0 ? 34 : 0);
                g.globalCompositeOperation = 'lighter';
                for (var k = -1; k <= 1; k += 2) {
                    var jx = x + k * width * 0.17 + p.lean * width * 0.05;
                    for (var seg = 0; seg < 5; seg++) {
                        var t = seg / 5;
                        g.globalAlpha = 0.42 * (1 - t);
                        g.fillStyle = p.turbo > 0 ? (seg < 2 ? '#fff2a8' : '#ff7a2a') : '#bfeeff';
                        var w = 9 + seg * 4 + Math.sin(time * 43 + seg + k) * 2;
                        g.fillRect(jx - w / 2 + k * seg * 2, foot - 16 + t * len, w, len / 5 + 1);
                    }
                }
                g.globalAlpha = 1;
                g.globalCompositeOperation = 'source-over';
            }

            g.save();
            g.translate(x, foot - width * 0.45);
            g.rotate(spin + (scene.reduced ? 0 : p.lean * 0.035) + (p.air ? clamp(-p.vy * 0.006, -0.09, 0.09) : 0));
            drawSprite(g, sprite, 0, width * 0.45, width, H, 0, blink, false);
            g.restore();
            if (nightness() > 0.2) glow(g, assets.glow.warm, x, foot - width * 0.62, width * 0.5, nightness() * 0.22);
        }

        // turbo and slipstream: streaks that leave the vanishing point
        function drawSpeed(g, p, time, reduced) {
            var turbo = clamp(p.turbo / 0.5, 0, 1), slip = p.slip;
            if (reduced) return;
            var cx = W / 2, cy = cam.horizon + 30;
            if (turbo > 0) {
                g.strokeStyle = '#ffffff';
                g.lineWidth = 2;
                for (var i = 0; i < 26; i++) {
                    var ang = i * 2.399;
                    var t = (time * 2.6 + i * 0.137) % 1;
                    var r0 = 150 + t * 330, r1 = r0 + 26 + t * 70;
                    var dx = Math.cos(ang), dy = Math.sin(ang) * 0.62;
                    g.globalAlpha = turbo * 0.55 * t;
                    g.beginPath();
                    g.moveTo(cx + dx * r0, cy + dy * r0);
                    g.lineTo(cx + dx * r1, cy + dy * r1);
                    g.stroke();
                }
            }
            if (slip > 0.05) {
                // air rushing past: short strokes away from the boat ahead, past both sides of the hull
                g.strokeStyle = '#d8fbff';
                g.lineWidth = 2;
                for (var k = 0; k < 16; k++) {
                    var u = (time * 2.8 + k * 0.173) % 1;
                    var side = k % 2 ? 1 : -1;
                    var sx = side * (26 + (k % 4) * 17), sy = -46 + (k % 5) * 17;
                    var from = 1 + u * 1.9, to = from + 0.28 + u * 0.3;
                    g.globalAlpha = slip * Math.sin(u * Math.PI) * 0.7;
                    g.beginPath();
                    g.moveTo(playerSpot.x + sx * from, playerSpot.y - 40 + sy * from * 0.6 + u * 50);
                    g.lineTo(playerSpot.x + sx * to, playerSpot.y - 40 + sy * to * 0.6 + u * 66);
                    g.stroke();
                }
            }
            g.globalAlpha = 1;
        }

        return {
            render: render, burst: burst, seen: seen, playerSpot: playerSpot,
            reset: function () { cam.ready = false; for (var i = 0; i < particles.length; i++) particles[i].life = 0; }
        };
    }

    // ---------------------------------------------------------------- words

    function words(ctx) {
        var t = function (key, fallback) { return ctx.t('sysworld.regatta.' + key, fallback); };
        var legs = [t('leg_bay', 'Morning Bay'), t('leg_atolls', 'Noon Atolls'), t('leg_cliffs', 'Red Cliffs'), t('leg_night', 'Night Harbour'), t('leg_dawn', 'Dawn Finish')];
        var stage = t('stage', 'Stage');
        return {
            legs: legs, legShort: legs.map(function (_, i) { return stage + ' ' + (i + 1); }), stage: stage,
            start: t('start', 'Start'), finish: t('finish', 'Finish'), loading: t('loading', 'Loading'), failed: t('failed', 'Pictures could not be loaded'),
            score: t('score', 'Score'), time: t('time', 'Time'), place: t('place', 'Place'), turbo: t('turbo', 'Turbo'), kmh: t('kmh', 'km/h'),
            press: t('press', 'Press space or tap'), best: t('best', 'Best'), keys: t('keys', 'Arrows or WASD steer and drive'),
            keys2: t('keys2', 'Space: turbo · P: pause'), hint: t('hint', 'Drive through the flags to refill turbo'),
            touch: t('touch', 'Drag to steer, second finger: turbo'),
            go: t('go', 'Go!'), extended: t('extended', 'Extended play'), gate: t('gate', 'Clean gate'), jump: t('jump', 'Big air'),
            overtake: t('overtake', 'Overtaken'), crash: t('crash', 'Crash!'), refill: t('refill', 'Turbo ready'),
            paused: t('paused', 'Pause'), resume: t('resume', 'P or tap to continue'), timeup: t('timeup', 'Time is up'), over: t('over', 'Game over'),
            reached: t('reached', 'You reached'), finished: t('finished', 'Finish!'), you: t('you', 'You'), timeBonus: t('time_bonus', 'Time bonus'),
            placeBonus: t('place_bonus', 'Place bonus'), record: t('record', 'New record!'), again: t('again', 'Space: try again'),
            next: t('next', 'Space: round 2, faster'), round: t('round', 'Round'), ride: t('ride', 'Jump in!')
        };
    }

    var numberCache = new Map();
    function digits(n) {
        var v = Math.max(0, Math.floor(n));
        var s = numberCache.get(v);
        if (s === undefined) {
            s = String(v);
            if (numberCache.size > 2000) numberCache.clear();
            numberCache.set(v, s);
        }
        return s;
    }

    // ---------------------------------------------------------------- head-up display

    function drawHud(g, sim, L, time, compact) {
        var s = sim.state, p = s.player, course = sim.course;
        var k = compact ? 1 : 0;
        var label = 2 + k, big = 3 + k;
        drawText(g, L.score, 14, 12, label, '#ffd83a');
        drawText(g, digits(s.score), 14, 12 + label * 10, big, '#ffffff');
        drawText(g, L.place, W - 14, 12, label, '#ffd83a', 1);
        var total = drawText(g, '/8', W - 14, 12 + label * 10 + big * 2, label, '#8fe8ff', 1);
        drawText(g, digits(s.position), W - 18 - total, 12 + label * 10, big + 2, s.position === 1 ? '#ffe04a' : '#ffffff', 1);

        var low = s.phase === 'race' && s.time < 10;
        drawText(g, L.time, W / 2, 10, label, low ? '#ff6a5a' : '#8fe8ff', 0.5);
        var colour = low ? (Math.sin(time * 12) > 0 ? '#ff4a4a' : '#ffffff') : '#ffe04a';
        drawText(g, digits(Math.ceil(s.time)), W / 2, 10 + label * 10, (low ? 6 : 5) + k, colour, 0.5);

        // course strip: five stretches and every boat on them
        var sx = 14, sy = 12 + label * 10 + big * 10 + 4, sw = compact ? 190 : 150;
        var colours = ['#2fb4c8', '#38d8d0', '#ff8a5c', '#5a62c8', '#ffb46a'];
        g.fillStyle = '#14082e';
        g.fillRect(sx - 2, sy - 2, sw + 4, 9);
        for (var i = 0; i < 5; i++) {
            g.fillStyle = colours[i];
            var a = course.legStart[i] / course.finishZ, b = course.legStart[i + 1] / course.finishZ;
            g.fillRect(sx + a * sw, sy, (b - a) * sw - 2, 5);
        }
        for (i = 0; i < s.rivals.length; i++) {
            g.fillStyle = RIVAL_HUES[s.rivals[i].id];
            g.fillRect(sx + clamp(s.rivals[i].z / course.finishZ, 0, 1) * sw - 1, sy - 4, 3, 5);
        }
        var me = sx + clamp(p.z / course.finishZ, 0, 1) * sw;
        g.fillStyle = '#14082e';
        g.fillRect(me - 4, sy - 3, 9, 12);
        g.fillStyle = '#ff3344';
        g.fillRect(me - 2, sy - 1, 5, 8);
        g.fillStyle = '#ffffff';
        g.fillRect(me - 1, sy, 3, 3);
        drawText(g, L.stage + ' ' + (s.leg + 1) + '/5' + (s.round ? '  ' + L.round + ' ' + (s.round + 1) : ''), sx, sy + 13, 2, '#ffffff');

        // speed with its row of lamps
        var bottom = H - 14;
        var kmh = digits(p.v * 3.1);
        var unit = textWidth(L.kmh, label);
        drawText(g, L.kmh, W - 14, bottom - 7 * label - 16, label, '#8fe8ff', 1);
        drawText(g, kmh, W - 22 - unit, bottom - 7 * (big + 1) - 16, big + 1, '#ffffff', 1);
        var cells = 20;
        for (i = 0; i < cells; i++) {
            var on = i < Math.round(clamp(p.v / 105, 0, 1) * cells);
            var tall = 5 + i * 0.45;
            g.fillStyle = '#14082e';
            g.fillRect(W - 14 - (cells - i) * 8 - 1, bottom - tall - 1, 8, tall + 2);
            g.fillStyle = on ? (i < 12 ? '#44e06a' : i < 16 ? '#ffd83a' : '#ff4a4a') : '#3a3060';
            g.fillRect(W - 14 - (cells - i) * 8, bottom - tall, 6, tall);
        }

        drawText(g, L.turbo, 14, bottom - 26 - 7 * label, label, '#ff9a3a');
        for (i = 0; i < 3; i++) {
            var bx = 14 + i * 36, by = bottom - 18;
            var full = i < s.charges;
            g.fillStyle = '#14082e';
            g.fillRect(bx - 2, by - 2, 34, 22);
            g.fillStyle = full ? '#ff7a2a' : '#3a3060';
            g.fillRect(bx, by, 30, 18);
            if (full) {
                g.fillStyle = '#ffe04a';
                g.fillRect(bx, by, 30, 5);
                g.fillStyle = '#ffffff';
                g.fillRect(bx + 13, by + 4, 7, 3); g.fillRect(bx + 11, by + 7, 7, 3); g.fillRect(bx + 9, by + 10, 10, 2); g.fillRect(bx + 12, by + 12, 5, 3);
            } else if (i === s.charges && s.chargeProgress > 0) {
                g.fillStyle = '#c8601c';
                g.fillRect(bx, by + 18 * (1 - s.chargeProgress), 30, 18 * s.chargeProgress);
            }
        }
    }

    function panel(g, x, y, w, h, alpha) {
        g.fillStyle = 'rgba(20,8,46,' + (alpha == null ? 0.82 : alpha) + ')';
        g.fillRect(x, y, w, h);
        g.fillStyle = '#ff5a6c';
        g.fillRect(x, y, w, 3);
        g.fillRect(x, y + h - 3, w, 3);
        g.fillStyle = '#ffd83a';
        g.fillRect(x, y + 4, w, 1);
        g.fillRect(x, y + h - 5, w, 1);
    }

    // one line that shrinks, and if need be splits, to stay inside the picture
    function fitted(g, text, x, y, scale, colour, max) {
        while (scale > 1 && textWidth(text, scale) > max) scale--;
        if (textWidth(text, scale) > max) {
            var cut = text.lastIndexOf(' ', Math.ceil(text.length / 2) + 3);
            if (cut > 0) {
                drawText(g, text.slice(0, cut), x, y - 5 * scale, scale, colour, 0.5);
                drawText(g, text.slice(cut + 1), x, y + 6 * scale, scale, colour, 0.5);
                return;
            }
        }
        drawText(g, text, x, y, scale, colour, 0.5);
    }

    function drawMarquee(g, assets, x, y, width) {
        var height = width * assets.marquee.height / assets.marquee.width;
        g.fillStyle = '#14082e';
        g.fillRect(x - width / 2 - 8, y - 8, width + 16, height + 16);
        g.fillStyle = '#ffd83a';
        g.fillRect(x - width / 2 - 5, y - 5, width + 10, height + 10);
        g.fillStyle = '#c4142c';
        g.fillRect(x - width / 2 - 2, y - 2, width + 4, height + 4);
        g.drawImage(assets.marquee, x - width / 2, y, width, height);
        return height;
    }

    function drawTitleScreen(g, inst, time) {
        var L = inst.words, compact = inst.compact;
        var y = 26 + Math.sin(time * 1.6) * 3;
        var height = drawMarquee(g, inst.assets, W / 2, y, 500);
        var base = 26 + height + 46;
        drawTitle(g, L.press, W / 2, base, compact ? 4 : 3, '#ffffff', Math.sin(time * 5) > 0 ? '#ffd83a' : '#ff8a5a', W - 40);
        var best = inst.ctx.best.get() || 0;
        if (best) fitted(g, L.best + '  ' + digits(best), W / 2, base + 40, compact ? 3 : 2, '#8fe8ff', W - 40);
        panel(g, 40, H - 100, W - 80, 92, 0.8);
        fitted(g, inst.touching ? L.touch : L.keys, W / 2, H - 86, 2, '#ffffff', W - 100);
        if (!inst.touching) fitted(g, L.keys2, W / 2, H - 61, 2, '#ffffff', W - 100);
        fitted(g, L.hint, W / 2, H - 36, 2, '#ffd83a', W - 100);
    }

    function drawOver(g, inst, since, time) {
        var L = inst.words, s = inst.sim.state, c = inst.compact ? 1 : 0;
        g.fillStyle = 'rgba(20,8,46,' + clamp(since * 0.5, 0, 0.45) + ')';
        g.fillRect(0, 0, W, H);
        if (since < 1.6) {
            drawTitle(g, L.timeup, W / 2, 190, 7, '#ffe04a', '#ff5a4a');
            return;
        }
        drawTitle(g, L.over, W / 2, 96, 9, '#ffe04a', '#ff3a6a');
        panel(g, 100, 188, W - 200, 150);
        fitted(g, L.reached + ' ' + L.stage + ' ' + (s.leg + 1) + ': ' + L.legs[s.leg], W / 2, 206, 2 + c, '#8fe8ff', W - 220);
        fitted(g, L.score, W / 2, 242, 2 + c, '#ffd83a', W - 220);
        drawText(g, digits(s.score), W / 2, 266, 5, '#ffffff', 0.5);
        if (inst.record) {
            if (Math.sin(time * 9) > -0.3) fitted(g, L.record, W / 2, 312, 2 + c, '#ff8ad0', W - 220);
        } else fitted(g, L.best + '  ' + digits(inst.ctx.best.get() || 0), W / 2, 312, 2, '#b8a8e8', W - 220);
        if (since > 2.3 && Math.sin(time * 5) > -0.35) fitted(g, L.again, W / 2, 372, 3, '#ffffff', W - 40);
    }

    function drawFinish(g, inst, since, time) {
        var L = inst.words, s = inst.sim.state, res = s.result, c = inst.compact ? 1 : 0;
        if (since < 2) {
            drawTitle(g, L.finished, W / 2, 120, 9, '#ffffff', '#ffd83a');
            drawTitle(g, L.place + ' ' + res.place + '/8', W / 2, 220, 5, '#8fe8ff', '#4aa8ff');
            return;
        }
        g.fillStyle = 'rgba(20,8,46,0.35)';
        g.fillRect(0, 0, W, H);
        drawTitle(g, L.finished, W / 2, 24, 5, '#ffffff', '#ffd83a');
        // the ranking with every boat's own picture
        panel(g, 30, 72, 270, 318);
        var rows = res.table;
        var shown = Math.floor((since - 2) * 9);
        for (var i = 0; i < rows.length && i < shown; i++) {
            var y = 86 + i * 37;
            var id = rows[i];
            if (id < 0) {
                g.fillStyle = 'rgba(255,216,58,0.28)';
                g.fillRect(36, y - 4, 258, 35);
            }
            drawText(g, digits(i + 1), 62, y + 6, 3, i === 0 ? '#ffe04a' : '#ffffff', 1);
            var sprite = inst.assets.sprites[id < 0 ? 'boat-2' : 'crew-' + id];
            g.drawImage(spriteLevels(sprite, 0)[2], 76, y - 3, 33 * sprite.w / sprite.h, 33);
            drawText(g, id < 0 ? L.you : s.rivals[id].name, 122, y + 6, 3, id < 0 ? '#ffe04a' : '#8fe8ff');
        }
        panel(g, 320, 72, 290, 318);
        var count = clamp((since - 2.8) / 1.6, 0, 1);
        fitted(g, L.time, 465, 92, 2 + c, '#8fe8ff', 270);
        var mm = Math.floor(res.raceTime / 60), ss = res.raceTime - mm * 60;
        drawText(g, mm + ':' + (ss < 10 ? '0' : '') + ss.toFixed(1), 465, 114, 4, '#ffffff', 0.5);
        fitted(g, L.timeBonus, 465, 162, 2 + c, '#ffd83a', 270);
        drawText(g, '+' + digits(res.timeBonus * count), 465, 184, 3, '#ffffff', 0.5);
        fitted(g, L.placeBonus, 465, 222, 2 + c, '#ffd83a', 270);
        drawText(g, '+' + digits(res.placeBonus * count), 465, 244, 3, '#ffffff', 0.5);
        fitted(g, L.score, 465, 290, 2 + c, '#ff8ad0', 270);
        drawText(g, digits(s.score - (res.timeBonus + res.placeBonus) * (1 - count)), 465, 312, 5, '#ffffff', 0.5);
        if (inst.record && Math.sin(time * 9) > -0.3) fitted(g, L.record, 465, 362, 2 + c, '#ff8ad0', 270);
        if (since > 4.2 && Math.sin(time * 5) > -0.35) fitted(g, L.next, W / 2, 420, 3, '#ffffff', W - 40);
    }

    // ---------------------------------------------------------------- sound

    function createSound(ctx) {
        var synth = ctx.synth || null, audio = ctx.audio || null;
        var engine = null, loop = null, own = null, buffer = null, loading = false, wanted = false, dead = false, muted = false;

        function startLoop() {
            if (dead || !buffer || loop || own || !wanted) return;
            if (synth && synth.loop) loop = synth.loop(buffer, { gain: 0.5 });
            else if (audio && audio.context) {
                var source = audio.context.createBufferSource();
                var gain = audio.context.createGain();
                source.buffer = buffer;
                source.loop = true;
                gain.gain.value = 0.45;
                source.connect(gain);
                gain.connect(audio.out);
                source.start();
                own = { source: source, gain: gain };
            }
            // the music may arrive while the race is paused
            if (muted) level(false);
        }
        function level(on) {
            if (loop) loop.fade(on ? 0.5 : 0, 0.25);
            if (own) own.gain.gain.setTargetAtTime(on ? 0.45 : 0, audio.context.currentTime, 0.08);
        }
        function stopLoop(seconds) {
            if (loop) { loop.stop(seconds); loop = null; }
            if (own) {
                var at = audio.context.currentTime;
                own.gain.gain.setTargetAtTime(0, at, Math.max(0.01, seconds / 3));
                own.source.stop(at + seconds);
                var gone = own;
                own.source.onended = function () { gone.source.disconnect(); gone.gain.disconnect(); };
                own = null;
            }
        }
        var tone = function (o) { if (synth) synth.tone(o); };
        var noise = function (o) { if (synth) synth.noise(o); };
        var duck = function (amount, seconds) { if (synth && synth.duck) synth.duck(amount, seconds); };
        // the sound chip's voices: an FM lead, doubled a hair sharp for width; bells for pickups
        var chip = function (freq, time, delay, gain, type) {
            tone({ type: type || 'fm', from: freq, to: freq, time: time, gain: gain, attack: 0.004, release: time * 0.6, delay: delay });
            tone({ type: 'thin', from: freq * 1.006, to: freq * 1.006, time: time * 0.8, gain: gain * 0.35, attack: 0.002, release: time * 0.5, delay: delay });
        };
        var tune = function (notes, step, gain, type) {
            for (var i = 0; i < notes.length; i++) if (notes[i]) chip(notes[i], i === notes.length - 1 ? step * 3 : step * 1.1, i * step, gain, type);
        };

        return {
            unlock: function () {
                if (audio && audio.context && audio.context.state === 'suspended') audio.context.resume();
            },
            music: function () {
                wanted = true;
                if (audio && audio.load && !buffer && !loading) {
                    loading = true;
                    audio.load('music-regatta').then(function (b) { loading = false; buffer = b; startLoop(); }, function () { loading = false; });
                }
                startLoop();
            },
            musicOff: function (seconds) { wanted = false; stopLoop(seconds == null ? 0.6 : seconds); },
            engine: function (speed, load, gain) {
                if (!synth) return;
                if (!engine) {
                    if (gain <= 0) return;
                    engine = synth.engine();
                }
                engine.set({ revs: speed, load: load, gain: gain });
            },
            quiet: function (on) {
                if (engine && on) engine.set({ revs: 0.1, load: 0, gain: 0 });
                if (on === muted) return;
                muted = on;
                level(!on);
            },
            event: function (type, value) {
                if (type === 'count') chip(440, 0.18, 0, 0.16);
                else if (type === 'go') {
                    chip(880, 0.5, 0, 0.18);
                    // the starter's horn
                    [196, 247, 294].forEach(function (f) { tone({ type: 'brass', from: f * 0.97, to: f, time: 1.1, gain: 0.09, attack: 0.03, release: 0.3 }); });
                } else if (type === 'gate') tune([988, 1319, 1976], 0.07, 0.11, 'bell');
                else if (type === 'refill') tune([659, 988], 0.06, 0.09, 'bell');
                else if (type === 'turbo') {
                    noise({ from: 400, to: 5200, q: 1.2, time: 0.9, gain: 0.3, attack: 0.02, release: 0.4 });
                    tone({ type: 'sawtooth', from: 110, to: 660, time: 0.7, gain: 0.12, attack: 0.01, release: 0.25 });
                } else if (type === 'lift') noise({ from: 900, to: 3000, q: 0.8, time: 0.35, gain: 0.1, attack: 0.05, release: 0.2 });
                else if (type === 'land') {
                    noise({ from: 700, to: 120, q: 0.6, time: 0.32, gain: 0.2 + value * 0.3, attack: 0.002, release: 0.25 });
                    tone({ type: 'sine', from: 90, to: 38, time: 0.22, gain: 0.25 + value * 0.2, attack: 0.002, release: 0.15 });
                } else if (type === 'jump') tune([784, 988, 1175, 1568], 0.05, 0.08);
                else if (type === 'crash') {
                    noise({ from: 2400, to: 140, q: 0.7, time: 0.75, gain: 0.5, attack: 0.002, release: 0.5 });
                    tone({ type: 'square', from: 220, to: 45, time: 0.5, gain: 0.18, attack: 0.002, release: 0.25, vibrato: 18 });
                    duck(0.5, 0.8);
                } else if (type === 'bump' || type === 'rub') {
                    noise({ from: 1200, to: 300, q: 1.4, time: 0.14, gain: 0.22, attack: 0.002, release: 0.1 });
                    tone({ type: 'triangle', from: 150, to: 70, time: 0.12, gain: 0.2, attack: 0.002, release: 0.08 });
                } else if (type === 'overtake') tune([1047, 1568], 0.05, 0.07);
                else if (type === 'leg') { duck(0.55, 1.4); tune([523, 659, 784, 0, 784, 1047], 0.11, 0.13, 'brass'); }
                else if (type === 'warn') chip(value <= 3 ? 1568 : 1175, 0.11, 0, 0.13);
                else if (type === 'over') tune([392, 370, 349, 262], 0.22, 0.14);
                else if (type === 'finish') { duck(0.3, 2.6); tune([523, 523, 523, 659, 784, 659, 784, 1047], 0.13, 0.15, 'brass'); }
                else if (type === 'start') tune([659, 880, 1319], 0.07, 0.13);
                else if (type === 'pause') tune([880, 660], 0.06, 0.09);
            },
            dispose: function () {
                dead = true;
                wanted = false;
                stopLoop(0.05);
                if (engine) { engine.stop(); engine = null; }
                buffer = null;
            }
        };
    }

    // ---------------------------------------------------------------- the running cabinet

    var KEYS = {
        ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up',
        ArrowDown: 'down', KeyS: 'down', Space: 'space', Enter: 'enter', NumpadEnter: 'enter', KeyP: 'pause'
    };

    function render(host, windowId, ctx) {
        dispose(windowId);
        var canvas = document.createElement('canvas');
        canvas.tabIndex = 0;
        canvas.className = 'sysworld-regatta';
        canvas.setAttribute('role', 'application');
        canvas.setAttribute('aria-label', 'Regatta 88');
        canvas.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain;background:#14082e;touch-action:none;user-select:none;outline:none;cursor:pointer';
        host.appendChild(canvas);

        var inst = {
            host: host, canvas: canvas, ctx: ctx, g: canvas.getContext('2d', { alpha: false }),
            words: words(ctx), view: createView({ q: 1, depth: 230 }), sound: createSound(ctx),
            assets: loadAssets(ctx), sim: null, drive: null, mode: 'title', seed: (Date.now() % 100000) | 1,
            keys: { left: false, right: false, up: false, down: false, space: false, enter: false },
            tap: false, taps: 0, touching: false, pointers: new Map(), steerId: null, anchor: 0, touchSteer: 0,
            pad: { pause: false }, raf: 0, last: 0, time: 0, resume: 0, shake: 0, record: false,
            banner: null, bannerTime: 0, note: '', noteTime: 0, noteColour: '#fff', scale: 0, compact: false,
            info: null, observer: null, listeners: [], cap: 2, slow: 0, frames: 0, spent: 0,
            input: { steer: 0, throttle: false, brake: false, turbo: false, start: false },
            scene: { dt: 0, time: 0, reduced: !!ctx.reduced, shake: 0, info: null }
        };
        inst.info = inst.scene.info = { labels: inst.words, phase: 'ready', count: 0, assets: null };
        instances.set(windowId, inst);
        newDemo(inst);

        var listen = function (target, type, fn, options) {
            target.addEventListener(type, fn, options);
            inst.listeners.push([target, type, fn, options]);
        };

        listen(host, 'keydown', function (event) {
            var key = KEYS[event.code];
            if (!key || event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            event.stopPropagation();
            inst.touching = false;
            inst.sound.unlock();
            if (key === 'pause') { if (!event.repeat) togglePause(inst); return; }
            if (!event.repeat && (key === 'space' || key === 'enter')) press(inst);
            inst.keys[key] = true;
        });
        listen(host, 'keyup', function (event) {
            var key = KEYS[event.code];
            if (!key || key === 'pause') return;
            event.preventDefault();
            event.stopPropagation();
            inst.keys[key] = false;
        });
        var release = function () {
            for (var k in inst.keys) inst.keys[k] = false;
            inst.pointers.clear();
            inst.steerId = null;
            inst.touchSteer = 0;
        };
        listen(host, 'focusout', function (event) { if (!host.contains(event.relatedTarget)) release(); });
        listen(host, 'pointerdown', function (event) {
            event.preventDefault();
            canvas.focus({ preventScroll: true });
            inst.sound.unlock();
            var touch = event.pointerType !== 'mouse';
            if (inst.mode === 'paused') { togglePause(inst); return; }
            if (touch) {
                inst.touching = true;
                inst.pointers.set(event.pointerId, event.clientX);
                try { canvas.setPointerCapture(event.pointerId); } catch (_) { /* the pointer is already gone */ }
                if (inst.steerId == null) { inst.steerId = event.pointerId; inst.anchor = event.clientX; inst.touchSteer = 0; }
                else inst.taps++;
            }
            press(inst);
        });
        listen(host, 'pointermove', function (event) {
            if (event.pointerId !== inst.steerId) return;
            var reach = Math.max(36, canvas.clientWidth * 0.14);
            var dx = event.clientX - inst.anchor;
            // the anchor trails a finger that goes further, so turning back answers at once
            if (dx > reach) inst.anchor = event.clientX - reach;
            else if (dx < -reach) inst.anchor = event.clientX + reach;
            inst.touchSteer = clamp((event.clientX - inst.anchor) / reach, -1, 1);
        });
        var lift = function (event) {
            inst.pointers.delete(event.pointerId);
            if (event.pointerId === inst.steerId) { inst.steerId = null; inst.touchSteer = 0; }
        };
        listen(host, 'pointerup', lift);
        listen(host, 'pointercancel', lift);
        listen(host, 'contextmenu', function (event) { event.preventDefault(); });

        var resize = function () {
            var css = canvas.clientWidth || host.clientWidth || W;
            var ratio = Math.min(2, window.devicePixelRatio || 1);
            var wide = Math.min(css, (canvas.clientHeight || css * 0.75) * 4 / 3);
            var scale = clamp(Math.ceil(wide * ratio / W * 4) / 4, 1, inst.cap);
            inst.compact = wide < 520;
            if (scale !== inst.scale) {
                inst.scale = scale;
                canvas.width = Math.round(W * scale);
                canvas.height = Math.round(H * scale);
            }
        };
        resize();
        if (window.ResizeObserver) {
            inst.observer = new ResizeObserver(resize);
            inst.observer.observe(host);
        }

        var frame = function (now) {
            if (instances.get(windowId) !== inst) return;
            inst.raf = requestAnimationFrame(frame);
            var dt = inst.last ? Math.min(0.1, Math.max(0, (now - inst.last) / 1000)) : 1 / 60;
            inst.last = now;
            // a machine that cannot fill the sharp picture in time gets the plain one, once and for good
            if (inst.scale > 1 && dt < 0.1 && inst.mode !== 'paused' && inst.assets.ready) {
                inst.spent += dt;
                if (++inst.frames === 90) {
                    inst.slow = inst.spent / 90 > 0.024 ? inst.slow + 1 : 0;
                    inst.frames = 0;
                    inst.spent = 0;
                    if (inst.slow >= 2) { inst.cap = 1; resize(); }
                }
            }
            advance(inst, dt);
        };
        inst.raf = requestAnimationFrame(frame);
        canvas.focus({ preventScroll: true });
        return inst;
    }

    function newDemo(inst) {
        var Sim = window.SysWorldRegattaSim;
        inst.sim = Sim.create(inst.seed);
        inst.drive = Sim.driver(inst.sim, 'ace');
        inst.sim.step(Sim.STEP, { start: true });
        inst.sim.warp(520 + (inst.seed % 5) * 260, 64);
        inst.view.reset();
    }

    function startRace(inst) {
        inst.sim = window.SysWorldRegattaSim.create(inst.seed++);
        inst.drive = null;
        inst.sim.step(window.SysWorldRegattaSim.STEP, { start: true });
        inst.sim.step(0, {});
        inst.mode = 'play';
        inst.record = false;
        inst.banner = null;
        inst.noteTime = 0;
        inst.view.reset();
        inst.sound.event('start');
        inst.sound.music();
    }

    // space, enter, click or tap: what it means depends on the screen
    function press(inst) {
        if (inst.mode === 'title') { if (inst.assets.ready) startRace(inst); return; }
        if (inst.mode === 'paused') { togglePause(inst); return; }
        inst.tap = true;
    }

    function togglePause(inst) {
        if (inst.mode === 'play') {
            var phase = inst.sim.state.phase;
            if (phase !== 'race' && phase !== 'count') return;
            inst.mode = 'paused';
            inst.sound.event('pause');
            inst.sound.quiet(true);
        } else if (inst.mode === 'paused') {
            inst.mode = 'play';
            inst.resume = 1.5;
            inst.sound.quiet(false);
        }
    }

    function readPad(inst, input) {
        var pads = navigator.getGamepads ? navigator.getGamepads() : null;
        if (!pads) return;
        for (var i = 0; i < pads.length; i++) {
            var pad = pads[i];
            if (!pad || !pad.connected) continue;
            var b = function (n) { return !!(pad.buttons[n] && pad.buttons[n].pressed); };
            var x = pad.axes[0] || 0;
            if (Math.abs(x) > 0.18) input.steer = clamp((x - Math.sign(x) * 0.18) / 0.72, -1, 1);
            if (b(14)) input.steer = -1;
            if (b(15)) input.steer = 1;
            if (b(7) || b(0)) input.throttle = true;
            if (b(6) || b(1)) input.brake = true;
            var turbo = b(2) || b(5) || b(3);
            var go = b(9) || b(0);
            if (turbo) input.turbo = true;
            if (go && !inst.pad.go) press(inst);
            if (b(9) && !inst.pad.pause && inst.mode !== 'title') togglePause(inst);
            inst.pad.go = go;
            inst.pad.pause = b(9);
            return;
        }
    }

    function note(inst, text, colour) {
        inst.note = text;
        inst.noteColour = colour;
        inst.noteTime = 1.3;
    }

    function handleEvents(inst) {
        var events = inst.sim.state.events, L = inst.words, s = inst.sim.state, view = inst.view;
        for (var i = 0; i < events.length; i++) {
            var e = events[i];
            if (e.type === 'land') view.burst(view.playerSpot.x, 420, 30 + e.value * 50, 120 + e.value * 130);
            else if (e.type === 'crash') view.burst(view.playerSpot.x, 400, 90, 260);
            else if (e.type === 'rub') view.burst(view.playerSpot.x - e.value * 80, 380, 18, 110);
            if (e.type === 'land') inst.shake = Math.max(inst.shake, 0.25 + e.value * 0.5);
            if (e.type === 'crash') inst.shake = 1;
            if (e.type === 'bump' || e.type === 'rub') inst.shake = Math.max(inst.shake, 0.3);
            if (inst.mode !== 'play') continue;
            inst.sound.event(e.type, e.value);
            if (e.type === 'go') { inst.banner = 'go'; inst.bannerTime = 1.2; }
            else if (e.type === 'leg') { inst.banner = 'leg'; inst.bannerTime = 3.2; inst.extra = e.value; }
            else if (e.type === 'gate') note(inst, L.gate + ' +' + e.value, '#ffe04a');
            else if (e.type === 'jump') note(inst, L.jump + ' +' + e.value, '#8fe8ff');
            else if (e.type === 'overtake') note(inst, L.overtake + ' +' + e.value, '#8fff9a');
            else if (e.type === 'crash') note(inst, L.crash, '#ff6a5a');
            else if (e.type === 'refill') note(inst, L.refill, '#ff9a3a');
            else if (e.type === 'over' || e.type === 'finish') {
                var score = Math.floor(s.score);
                inst.record = score > (inst.ctx.best.get() || 0);
                if (inst.record) inst.ctx.best.set(score);
                inst.sound.musicOff(e.type === 'finish' ? 2.5 : 1);
                inst.banner = null;
                inst.noteTime = 0;
            }
        }
        events.length = 0;
    }

    function advance(inst, dt) {
        var canvas = inst.canvas, g = inst.g;
        if (!canvas.isConnected) return;
        var active = !inst.ctx.isActive || inst.ctx.isActive();
        if (!active && inst.mode === 'play') togglePause(inst);
        if (!active && inst.wasIdle) return;        // one last picture, then rest
        inst.wasIdle = !active;
        inst.time += dt;
        g.setTransform(inst.scale, 0, 0, inst.scale, 0, 0);
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';

        if (!inst.assets.ready) {
            g.fillStyle = '#14082e';
            g.fillRect(0, 0, W, H);
            var message = inst.assets.failed ? inst.words.failed : inst.words.loading + '.'.repeat(1 + (Math.floor(inst.time * 3) % 3));
            fitted(g, message, W / 2, H / 2 - 10, 3, '#ffd83a', W - 40);
            return;
        }

        var sim = inst.sim, s = sim.state, input = inst.input, keys = inst.keys;
        input.steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        input.throttle = keys.up;
        input.brake = keys.down;
        input.turbo = keys.space;
        if (inst.steerId != null) { input.steer = inst.touchSteer; }
        if (inst.touching) input.throttle = true;
        if (inst.taps > 0) { input.turbo = true; inst.taps = 0; }
        input.start = inst.tap;
        inst.tap = false;
        readPad(inst, input);
        sim = inst.sim;
        s = sim.state;

        var step = dt;
        if (inst.mode === 'title') {
            sim.step(dt, inst.drive(dt));
            if (s.phase !== 'race' || s.raceTime > 45) newDemo(inst);
        } else if (inst.mode === 'paused') {
            step = 0;
        } else if (inst.resume > 0) {
            inst.resume -= dt;
            step = 0;
        } else {
            var wasPhase = s.phase;
            sim.step(dt, input);
            // a new round from the result screens brings the music back
            if ((wasPhase === 'over' || wasPhase === 'finish') && s.phase === 'count') {
                inst.record = false;
                inst.view.reset();
                inst.sound.event('start');
                inst.sound.music();
            }
        }
        sim = inst.sim;
        s = sim.state;
        handleEvents(inst);

        inst.shake = Math.max(0, inst.shake - step * 2.2);
        inst.scene.dt = step;
        inst.scene.time = inst.time;
        inst.scene.shake = inst.shake + (s.player.off && !s.player.air ? clamp(s.player.v / 60, 0, 1) * 0.22 : 0);
        inst.view.render(g, sim, inst.assets, inst.scene);

        if (inst.mode === 'play' || inst.mode === 'paused') {
            var p = s.player;
            var gain = inst.mode === 'play' && active ? (s.phase === 'over' ? 0.06 : s.phase === 'finish' ? 0.11 : p.air ? 0.15 : 0.24) : 0;
            var revs = s.phase === 'count' ? 0.14 + (input.throttle ? 0.35 : 0) : clamp(p.v / 98 + (p.air ? 0.18 : 0), 0, 1.2);
            inst.sound.engine(revs, input.throttle || p.turbo > 0 ? 1 : 0.25, gain);
        }

        // with reduced motion every blinking line stands still and lit
        var blink = inst.scene.reduced ? 0.1 : inst.time;
        if (inst.mode === 'title') {
            drawTitleScreen(g, inst, blink);
            return;
        }
        var since = s.t - s.finishedAt;
        if (s.phase === 'over') { drawOver(g, inst, since, blink); return; }
        if (s.phase === 'finish') { drawFinish(g, inst, since, blink); return; }

        drawHud(g, sim, inst.words, blink, inst.compact);
        drawMessages(g, inst, dt, step);
        if (inst.mode === 'paused') {
            g.fillStyle = 'rgba(20,8,46,0.62)';
            g.fillRect(0, 0, W, H);
            g.fillStyle = 'rgba(0,0,0,0.22)';
            for (var y = 0; y < H; y += 4) g.fillRect(0, y, W, 2);
            panel(g, 120, 168, W - 240, 132, 0.95);
            drawTitle(g, inst.words.paused, W / 2, 190, 8, '#ffffff', '#8fe8ff', W - 270);
            fitted(g, inst.words.resume, W / 2, 268, 2, '#ffd83a', W - 270);
        } else if (inst.resume > 0) {
            drawTitle(g, digits(Math.ceil(inst.resume * 2)), W / 2, 180, 12, '#ffffff', '#ffd83a');
        }
    }

    function drawMessages(g, inst, dt, step) {
        var s = inst.sim.state, L = inst.words;
        if (s.phase === 'count') {
            var n = Math.ceil(s.count - 0.4);
            if (n >= 1 && n <= 3) drawTitle(g, digits(n), W / 2, 158, 10, '#ffffff', '#ff5a4a');
            var name = L.legShort[0] + ': ' + L.legs[0];
            var plate = Math.min(W - 40, textWidth(name, 2) + 28);
            panel(g, (W - plate) / 2, 114, plate, 28, 0.7);
            fitted(g, name, W / 2, 121, 2, '#ffffff', W - 60);
        }
        if (inst.banner) {
            inst.bannerTime -= step;
            if (inst.bannerTime <= 0) inst.banner = null;
            else if (inst.banner === 'go') drawTitle(g, L.go, W / 2, 142, 11, '#ffffff', '#4dff6a');
            else {
                var age = 3.2 - inst.bannerTime;
                var slide = (1 - smooth(age / 0.3)) * W;
                g.save();
                g.translate(slide, 0);
                panel(g, -10, 98, W + 20, 104, 0.6);
                fitted(g, L.legShort[s.leg] + ': ' + L.legs[s.leg], W / 2, 111, 2, '#8fe8ff', W - 40);
                drawTitle(g, L.extended, W / 2, 137, 5, '#ffe04a', '#ff6a3a');
                if (inst.scene.reduced || Math.sin(inst.time * 11) > -0.4) drawText(g, L.time + ' +' + inst.extra, W / 2, 178, 2, '#ffffff', 0.5);
                g.restore();
            }
        }
        if (inst.noteTime > 0 && !(inst.banner === 'leg')) {
            inst.noteTime -= step;
            var rise = (1.3 - inst.noteTime) * 16;
            fitted(g, inst.note, W / 2, 214 - rise, inst.compact ? 3 : 2, inst.noteColour, W - 60);
        }
    }

    function dispose(windowId) {
        var inst = instances.get(windowId);
        if (!inst) return;
        instances.delete(windowId);
        cancelAnimationFrame(inst.raf);
        inst.raf = 0;
        if (inst.observer) inst.observer.disconnect();
        inst.listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
        inst.listeners.length = 0;
        inst.sound.dispose();
        inst.pointers.clear();
        if (inst.canvas.parentNode) inst.canvas.parentNode.removeChild(inst.canvas);
        inst.canvas.width = inst.canvas.height = 1;
        inst.sim = inst.drive = inst.view = inst.assets = null;
        if (!instances.size) {
            assetCache = null;
            atlases.clear();
            fallbackCache.clear();
            glyphCache.clear();
            prepared.clear();
            numberCache.clear();
            waveMips = classOf = null;
        }
    }

    // ---------------------------------------------------------------- attract screen

    // The idle cabinet: the computer drives the real race. Half-resolution water and a shorter view keep
    // a frame cheap; no sound.
    function attract(canvas, dt, ctx) {
        var a = attracts.get(canvas);
        if (!a) {
            var Sim = window.SysWorldRegattaSim;
            a = {
                sim: Sim.create(88), drive: null, view: createView({ q: 0.45, depth: 110 }), assets: loadAssets(ctx),
                time: 0, words: words(ctx), g: canvas.getContext('2d'), spot: 0,
                scene: { dt: 0, time: 0, reduced: true, shake: 0, info: null }
            };
            a.scene.info = { labels: a.words, phase: 'race', count: 0, assets: null };
            a.drive = Sim.driver(a.sim, 'ace');
            a.sim.step(Sim.STEP, { start: true });
            a.sim.warp(520, 66);
            attracts.set(canvas, a);
        }
        a.wait = (a.wait || 0) + clamp(+dt || 0, 0, 0.1);
        // thirty pictures a second are plenty for a screen across the hall
        if (a.drawn && a.wait < 0.031) return;
        a.drawn = true;
        dt = Math.min(0.1, a.wait);
        a.wait = 0;
        a.time += dt;
        var g = a.g;
        var k = canvas.width / W;
        g.setTransform(k, 0, 0, canvas.height / H, 0, 0);
        if (!a.assets.ready) {
            a.drawn = false;
            g.fillStyle = '#14082e';
            g.fillRect(0, 0, W, H);
            buildWaves();
            drawTitle(g, 'REGATTA 88', W / 2, 200, 8, '#ffe04a', '#ff5a4a');
            return;
        }
        buildWaves();
        a.sim.step(dt, a.drive(dt));
        a.sim.state.events.length = 0;
        // every few seconds the show moves on to another place
        a.spot += dt;
        if (a.spot > 9 || a.sim.state.phase !== 'race') {
            a.spot = 0;
            var course = a.sim.course;
            a.next = ((a.next || 0) + 1) % 5;
            a.sim.state.time = 90;
            if (a.sim.state.phase === 'race') a.sim.warp(course.legStart[a.next] + 420, 66);
            else { a.sim = window.SysWorldRegattaSim.create(88); a.drive = window.SysWorldRegattaSim.driver(a.sim, 'ace'); a.sim.step(window.SysWorldRegattaSim.STEP, { start: true }); a.sim.warp(520, 66); }
            a.view.reset();
        }
        a.scene.dt = dt;
        a.scene.time = a.time;
        g.imageSmoothingEnabled = true;
        a.view.render(g, a.sim, a.assets, a.scene);
        drawMarquee(g, a.assets, W / 2, 18, 420);
        if (Math.sin(a.time * 4) > -0.3) drawTitle(g, a.words.ride, W / 2, 440, 3, '#ffffff', '#ffd83a');
    }

    window.SysWorldGames = window.SysWorldGames || {};
    window.SysWorldGames.regatta = {
        width: W,
        height: H,
        render: render,
        dispose: dispose,
        attract: attract
    };
})();
