/* The world of the 8-bit chat theme: pictures with one common palette, the light of the hour and everything that stands still.
   Every pixel is a place in the palette; the colours are mixed here, so that night, windows and water need no second picture.
   What lives in it and what the chat sets off: 8bit-scene.js. Pictures and world.json: assets/chat-8bit. */
window.AuraBitWorld = (() => {
    'use strict';

    const PATH = '/img/8bit/', LAYERS = ['far', 'hills', 'village', 'near', 'ground', 'sprites'];
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const asset = path => PATH + path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const mix = (a, b, t) => a + (b - a) * t;
    const mixed = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
    const css = c => `rgb(${c.map(Math.round).join()})`;
    const wrap = (v, n) => ((v % n) + n) % n;

    /* ── Hours ───────────────────────────────────────────────────────────────
       sky from the zenith to the horizon | cloud: shade, body, lit side, edge | sun: core and three rings
       mul, add, sat: light on the land | haze: air in front of distant things | lamp: how many windows are lit | alt: height of the sun */
    const HOURS = [
        { at: 0, sky: ['#070a26', '#0c1238', '#121d4c', '#1a2b62', '#254078', '#35588c'], cloud: ['#141d4a', '#1d2b60', '#2a3d78', '#405a94'], sun: ['#fdf3d0', '#53639c', '#344a86', '#22356c'],
          mul: [0.34, 0.45, 0.80], add: [2, 5, 20], sat: 0.80, haze: [26, 46, 104], lamp: 1, stars: 1, alt: 0.74 },
        { at: 5, as: 0 },
        { at: 6.2, sky: ['#2b2f6e', '#51468a', '#8a5c9c', '#cf7c98', '#f5a184', '#ffd08c'], cloud: ['#7d5a94', '#c97898', '#f5a084', '#ffe0a4'], sun: ['#fff4c4', '#ffce66', '#f8a868', '#ee8f7c'],
          mul: [0.80, 0.70, 0.86], add: [10, 4, 14], sat: 0.92, haze: [178, 120, 158], lamp: 0.8, stars: 0.25, alt: 0.40 },
        { at: 8, sky: ['#4f9be0', '#6fb2ea', '#92c8f0', '#b8dcf2', '#dcecec', '#fdf0d0'], cloud: ['#a9b8dc', '#d9dcf0', '#fbf3ec', '#ffffff'], sun: ['#fffbe0', '#fff0a8', '#e8eec0', '#c8e4d8'],
          mul: [0.98, 1.00, 1.03], add: [2, 6, 10], sat: 1.00, haze: [168, 200, 228], lamp: 0, stars: 0, alt: 0.70 },
        { at: 12, sky: ['#2f86dc', '#4a9ce6', '#68b2ee', '#8cc8f4', '#b2dcf8', '#d6eefa'], cloud: ['#9db4e0', '#d4def4', '#f6f8ff', '#ffffff'], sun: ['#fffde8', '#fff6b4', '#c4e8e0', '#94d0f0'],
          mul: [1.00, 1.04, 1.06], add: [4, 8, 12], sat: 1.06, haze: [150, 196, 236], lamp: 0, stars: 0, alt: 0.80 },
        { at: 16, as: 12 },
        { at: 18, sky: ['#6f78d8', '#8f86d8', '#b592d0', '#dc9cba', '#f6a894', '#ffc684'], cloud: ['#b678b4', '#ec8c9c', '#fcae88', '#ffe6a8'], sun: ['#fff4b4', '#ffd84e', '#f9ac50', '#ef9a7e'],
          mul: [1.02, 0.98, 0.97], add: [2, 0, 4], sat: 1.04, haze: [186, 134, 190], lamp: 0.75, stars: 0, alt: 0.72 },
        { at: 19.3, as: 18, alt: 0.56 },
        { at: 20.4, sky: ['#1a1e5c', '#2f2c76', '#52408c', '#824f94', '#c06a8c', '#f09478'], cloud: ['#43357c', '#6d4688', '#a85c8c', '#e88a80'], sun: ['#ffe0a0', '#f8a85c', '#e0806c', '#b0607c'],
          mul: [0.60, 0.56, 0.82], add: [6, 3, 18], sat: 0.92, haze: [92, 66, 138], lamp: 1, stars: 0.4, alt: 0.34 },
        { at: 22, as: 0 }, { at: 24, as: 0 }
    ].map((hour, i, all) => {
        const full = hour.as === undefined ? hour : { ...all.find(one => one.at === hour.as), ...hour };
        return { ...full, sky: full.sky.map(rgb), cloud: full.cloud.map(rgb), sun: full.sun.map(rgb) };
    });
    const isNight = clock => clock < 5.4 || clock >= 21.2;

    /* The light at a given hour, 0 to 24. */
    function lightAt(clock) {
        const next = Math.max(1, HOURS.findIndex(hour => hour.at > clock)), a = HOURS[next - 1], b = HOURS[next] || a, t = b.at > a.at ? clamp((clock - a.at) / (b.at - a.at), 0, 1) : 0;
        const list = key => a[key].map((colour, i) => mixed(colour, b[key][i], t));
        return { clock, night: isNight(clock), sky: list('sky'), cloud: list('cloud'), sun: list('sun'), mul: mixed(a.mul, b.mul, t), add: mixed(a.add, b.add, t), haze: mixed(a.haze, b.haze, t),
            sat: mix(a.sat, b.sat, t), lamp: mix(a.lamp, b.lamp, t), stars: mix(a.stars, b.stars, t), alt: mix(a.alt, b.alt, t) };
    }

    /* ── Pictures ────────────────────────────────────────────────────────────
       The browser may alter pixels it lets a page read, so the places in the palette are unpacked here. */
    async function indices(url) {
        const answer = await fetch(url);
        if (!answer.ok) throw new Error(url + ' ' + answer.status);
        const bytes = new Uint8Array(await answer.arrayBuffer()), view = new DataView(bytes.buffer), packed = [];
        let w = 0, h = 0;
        for (let at = 8; at < bytes.length;) {
            const size = view.getUint32(at), kind = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
            if (kind === 'IHDR') { w = view.getUint32(at + 8); h = view.getUint32(at + 12); if (bytes[at + 16] !== 8 || bytes[at + 17] !== 3 || bytes[at + 20]) throw new Error(url + ' is no 8 bit palette picture'); }
            else if (kind === 'IDAT') packed.push(bytes.subarray(at + 8, at + 8 + size));
            at += size + 12;
        }
        const raw = new Uint8Array(await new Response(new Blob(packed).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), out = new Uint8Array(w * h);
        for (let y = 0, at = 0; y < h; y++) {
            const filter = raw[at++], row = y * w;
            for (let x = 0; x < w; x++) {
                const left = x ? out[row + x - 1] : 0, up = y ? out[row + x - w] : 0, corner = x && y ? out[row + x - w - 1] : 0;
                let guess = 0;
                if (filter === 1) guess = left;
                else if (filter === 2) guess = up;
                else if (filter === 3) guess = (left + up) >> 1;
                else if (filter === 4) { const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner); guess = a <= b && a <= c ? left : b <= c ? up : corner; }
                out[row + x] = raw[at++] + guess;
            }
        }
        return { w, h, data: out };
    }

    function sheet(w, h) {
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const pen = canvas.getContext('2d');
        pen.imageSmoothingEnabled = false;
        return { canvas, pen, w, h };
    }

    async function load() {
        const [answer, ...pictures] = await Promise.all([fetch(asset('world.json')), ...LAYERS.map(name => indices(asset(name + '.png')))]);
        if (!answer.ok) throw new Error('world.json ' + answer.status);
        const world = await answer.json();
        world.art = Object.fromEntries(LAYERS.map((name, i) => [name, { ...pictures[i], ...sheet(pictures[i].w, pictures[i].h) }]));
        world.air = sheet(world.art.sprites.w, world.art.sprites.h);        // the same sprites, seen far away in the sky
        for (const name of ['hills', 'village', 'sprites']) world.art[name].halo = halo(world, world.art[name]);
        world.falls = world.layers.village.falls.map(box => ({ box, picture: null }));
        world.lakes = world.layers.village.lakes.map(box => ({ box, picture: null }));
        return world;
    }

    /* Steps of light around lit windows: 3 beside them, then 2, then 1. */
    function halo(world, art) {
        const [first, count] = world.glow, out = new Uint8Array(art.w * art.h);
        for (let i = 0; i < art.data.length; i++) {
            if (art.data[i] < first || art.data[i] >= first + count) continue;
            const x = i % art.w, y = (i / art.w) | 0;
            for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
                const far = Math.hypot(dx, dy), step = far < 2.3 ? 3 : far < 3.8 ? 2 : far < 5.3 ? 1 : 0, k = (y + dy) * art.w + x + dx;
                if (step && x + dx >= 0 && x + dx < art.w && y + dy >= 0 && y + dy < art.h && art.data[k] && out[k] < step) out[k] = step;
            }
        }
        return out;
    }

    /* ── Colour ──────────────────────────────────────────────────────────────── */
    const DEPTH = { far: 0.30, hills: 0.14, village: 0.04, near: 0, ground: 0, sprites: 0, air: 0.24 };
    /* Nearer things keep more of their own colour at night, the hero most. */
    const OWN = { far: 0, hills: 0, village: 0.05, near: 0, ground: 0.12, sprites: 0.56, air: 0.12 };
    function colours(world, light, name) {
        const depth = DEPTH[name], own = OWN[name], [glow, glows] = world.glow, [fall] = world.fall, wet = glow - fall;
        return world.palette.map((colour, i) => {
            const grey = colour[0] * 0.3 + colour[1] * 0.59 + colour[2] * 0.11;
            const lit = c => c.map((v, k) => mix(mix(clamp((grey + (v - grey) * light.sat) * light.mul[k] + light.add[k], 0, 255), v, own), light.haze[k], depth));
            if (i >= glow && i < glow + glows) {
                // Panes are blue glass by day and burn at night; small dark openings stay dark by day.
                const glass = grey < 90 ? colour : [104, 146, 178].map(v => v * (0.48 + grey / 380));
                return mixed(lit(glass), grey < 90 ? [255, 206, 92] : [255, colour[1], colour[2] * 0.92], light.lamp);
            }
            if (i >= fall && i < fall + wet) return mixed(lit(colour), light.sky[3], 0.22);
            return lit(colour);
        });
    }
    const packed = colour => (255 << 24 | Math.round(colour[2]) << 16 | Math.round(colour[1]) << 8 | Math.round(colour[0])) >>> 0;

    function fill(world, target, art, table) {
        const { light } = world, painted = world.glow[0];
        const image = target.pen.createImageData(art.w, art.h), out = new Uint32Array(image.data.buffer), ink = Uint32Array.from(table, packed), warm = [];
        ink[0] = 0;
        if (art.halo && light.lamp > 0.05) for (let step = 1; step <= 3; step++) warm[step] = Uint32Array.from(table, colour => packed([26, 15, 3].map((v, k) => Math.min(255, colour[k] + v * step * light.lamp))));
        for (let i = 0; i < out.length; i++) { const step = warm.length ? art.halo[i] : 0; out[i] = step && art.data[i] < painted ? warm[step][art.data[i]] : ink[art.data[i]]; }
        target.pen.putImageData(image, 0, 0);
        return ink;
    }

    /* Gives every layer the colours of the hour. */
    function paint(world, light) {
        world.light = light;
        for (const name of LAYERS) { const ink = fill(world, world.art[name], world.art[name], colours(world, light, name)); if (name === 'village') world.ink = ink; }
        const table = colours(world, light, 'air'), art = world.art.sprites, { pen } = world.air;
        fill(world, world.air, { ...art, halo: null }, table);
        const face = world.sprites.moon, shining = pen.createImageData(face[2], face[3]), white = new Uint32Array(shining.data.buffer), pale = world.palette.map(colour => packed(mixed(colour, [255, 246, 214], 0.22)));
        for (let i = 0; i < white.length; i++) { const at = art.data[(face[1] + (i / face[2] | 0)) * art.w + face[0] + i % face[2]]; if (at) white[i] = pale[at]; }
        pen.putImageData(shining, face[0], face[1]);
        // Clouds have only four tones; each takes the tone of the hour that is as bright.
        const tones = world.palette.map(colour => { const grey = colour[0] * 0.3 + colour[1] * 0.59 + colour[2] * 0.11, t = clamp((grey - 138) / 82, 0, 1) * 3, k = Math.min(2, Math.floor(t)); return packed(light.cloud[Math.round(k + (t - k))]); });
        tones[0] = 0;
        for (const [name, [x, y, w, h]] of Object.entries(world.sprites)) {
            if (!name.startsWith('cloud')) continue;
            const image = pen.createImageData(w, h), out = new Uint32Array(image.data.buffer);
            for (let i = 0; i < out.length; i++) out[i] = tones[art.data[(y + (i / w | 0)) * art.w + x + i % w]];
            pen.putImageData(image, x, y);
        }
        world.streams = [0, 1, 3, 5, 7].map(i => css(colours(world, light, 'air')[world.fall[0] + i]));
    }

    /* The sky in steps with an ordered dither between them, the way a console with few colours did it. */
    function sky(world, w, h, horizon, sun) {
        const target = sheet(w, h), { light } = world, image = target.pen.createImageData(w, h), out = new Uint32Array(image.data.buffer), bands = light.sky.length - 1;
        const rings = [sun.r, sun.r * 1.42, sun.r * 1.95, sun.r * 2.6];
        for (let y = 0; y < h; y++) {
            const t = clamp(y / horizon, 0, 1) * bands, k = Math.min(bands - 1, Math.floor(t)), part = clamp((t - k - 0.22) / 0.56, 0, 1);
            const two = [packed(light.sky[k]), packed(light.sky[k + 1])];
            for (let x = 0; x < w; x++) out[y * w + x] = two[part * 16 > BAYER[(y & 3) * 4 + (x & 3)] + 0.5 ? 1 : 0];
        }
        const dim = light.night ? [0, 0.34, 0.22, 0.12] : [1, 0.96, 0.62, 0.34];
        for (let y = Math.max(0, Math.floor(sun.y - rings[3])); y < Math.min(h, sun.y + rings[3] + 1); y++) for (let x = Math.max(0, Math.floor(sun.x - rings[3])); x < Math.min(w, sun.x + rings[3] + 1); x++) {
            const far = Math.hypot(x + 0.5 - sun.x, y + 0.5 - sun.y), ring = rings.findIndex(r => far < r);
            if (ring < 0 || !dim[ring]) continue;
            const under = out[y * w + x], back = [under & 255, under >> 8 & 255, under >> 16 & 255];
            out[y * w + x] = packed(mixed(back, light.sun[ring], dim[ring]));
        }
        target.pen.putImageData(image, 0, 0);
        return target.canvas;
    }

    /* ── Water ───────────────────────────────────────────────────────────────
       Falling water runs down its own columns, foam jumps, a lake shifts its rows to and fro. */
    function flow(world, now) {
        const art = world.art.village, { data, w, pen } = art, { ink } = world, [fall, falls] = world.fall, [lake, lakes] = world.lake;
        for (const place of world.falls) {
            const [x0, y0, bw, bh] = place.box, image = place.picture || (place.picture = pen.createImageData(bw, bh)), out = new Uint32Array(image.data.buffer), foam = bh - 11, shift = Math.floor(now * 34);
            for (let x = 0; x < bw; x++) for (let y = 0; y < bh; y++) {
                const at = (y0 + y) * w + x0 + x, is = data[at];
                let from = is;
                if (is >= fall && is < fall + falls) {
                    if (y < foam) { const other = data[(y0 + 3 + wrap(y - 3 - shift, foam - 3)) * w + x0 + x]; if (other >= fall && other < fall + falls) from = other; }
                    else { const other = data[at + ((x * 7 + y * 5 + Math.floor(now * 9)) % 5 - 2)]; if (other >= fall && other < fall + falls) from = other; }
                }
                out[y * bw + x] = ink[from];
            }
            pen.putImageData(image, x0, y0);
        }
        for (const place of world.lakes) {
            const [x0, y0, bw, bh] = place.box, image = place.picture || (place.picture = pen.createImageData(bw, bh)), out = new Uint32Array(image.data.buffer);
            for (let y = 0; y < bh; y++) {
                const shift = Math.round(1.3 * Math.sin(y * 0.9 + now * 1.7) + 0.9 * Math.sin(y * 2.3 - now * 2.6));
                for (let x = 0; x < bw; x++) {
                    const at = (y0 + y) * w + x0 + x, is = data[at], other = is >= lake && is < lake + lakes ? data[at + shift] : is;
                    out[y * bw + x] = ink[other >= lake && other < lake + lakes ? other : is];
                }
            }
            pen.putImageData(image, x0, y0);
        }
    }

    return { load, paint, sky, flow, lightAt, isNight, sheet, wrap, css, asset, BAYER };
})();
