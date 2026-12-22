// Generates ui/img/wallpapers/themes/paper-waves-candy.webp - the Lollipop theme's candy version of the
// "paper waves" wallpaper: layered cut paper as a confectionery landscape under a cream and blush sky.
// Usage: node assets/desktop-wallpaper-lollipop/generate.mjs [--svg <file>]
// The picture is drawn as SVG (deterministic, fixed seed, no external references, no filters) and shipped as a
// 2560x1600 WebP, because the layered SVG takes about 250 ms to paint at 1440p. Headless Chrome does the
// rasterising (set CHROME to its path if it is not found); there are no package dependencies.
// --svg also keeps the vector source, for work on the drawing.
//
// Composition notes (viewBox 2560x1600, used with center/cover): the left 22 % stays calm for desktop icons,
// the middle 28 % is all a portrait phone sees, the big lollipops stand in the right third (inside x 2340, so a
// 4:3 crop keeps them), and the lowest 160 units sit behind the dock.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../../ui/img/wallpapers/themes/paper-waves-candy.webp');

function mulberry32(a) {
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const rnd = mulberry32(0x1011b0);
const rr = (a, b) => a + (b - a) * rnd();
const n = (v) => String(Math.round(v));
const f = (v) => String(+v.toFixed(1));
const W = 2560, H = 1600;

const defs = [];
const body = [];
const add = (s) => body.push(s);

const lin = (id, stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1, extra = '') =>
    defs.push(`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${extra}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`);
const rad = (id, stops, attrs = '') =>
    defs.push(`<radialGradient id="${id}" ${attrs}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('')}</radialGradient>`);

// ---- Paper textures (small repeated tiles; cheap to paint at any size). ----
{
    let light = '', dark = '';
    for (let i = 0; i < 260; i++) {
        const d = `M${n(rr(1, 239))} ${n(rr(1, 239))}h${rnd() < 0.3 ? 2 : 1.4}v1.6h-1.6z`;
        if (i % 2) light += d; else dark += d;
    }
    defs.push(`<pattern id="grain" width="240" height="240" patternUnits="userSpaceOnUse"><path d="${light}" fill="#fff" opacity=".55"/><path d="${dark}" fill="#7a2a5c" opacity=".13"/></pattern>`);
    defs.push('<pattern id="dots" width="46" height="46" patternUnits="userSpaceOnUse"><circle cx="11" cy="11" r="4.2" fill="#fff" opacity=".42"/><circle cx="34" cy="34" r="4.2" fill="#fff" opacity=".42"/></pattern>');
    defs.push('<pattern id="pins" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><rect width="7" height="26" fill="#fff" opacity=".2"/></pattern>');
    defs.push('<pattern id="ging" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)"><rect width="22" height="44" fill="#fff" opacity=".13"/><rect width="44" height="22" fill="#fff" opacity=".13"/></pattern>');
    defs.push('<pattern id="confetti" width="90" height="78" patternUnits="userSpaceOnUse"><path d="M10 14l9 4M52 9l2 10M76 36l-9 5M30 46l10 2M60 62l5-8M12 66l8-6" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".3"/></pattern>');
}

// ---- Smooth wave contours. A layer is a list of [x, y] knots joined as a Catmull-Rom spline. ----
function contour(knots) {
    const p = [knots[0], ...knots, knots[knots.length - 1]];
    const segs = [];
    for (let i = 1; i < p.length - 2; i++) {
        const [a, b, c, d] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
        segs.push([b, [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6], c]);
    }
    const line = `M${n(knots[0][0])} ${n(knots[0][1])}` + segs.map(([, c1, c2, e]) => `C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(e[0])} ${n(e[1])}`).join('');
    const yAt = (x) => {
        for (const [a, b, c, d] of segs) {
            if (x > d[0]) continue;
            let lo = 0, hi = 1;
            const at = (t, k) => (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t * t * c[k] + t ** 3 * d[k];
            for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (at(m, 0) < x) lo = m; else hi = m; }
            return at(lo, 1);
        }
        return knots[knots.length - 1][1];
    };
    return { line, yAt };
}

// One sheet of cut paper: a soft shadow above its edge (three stacked translucent strokes), the sheet with a
// gentle top-lit gradient, an optional print, paper grain and the bright cut edge.
let sheetNo = 0;
function sheet(knots, top, bottom, opts = {}) {
    const c = contour(knots);
    const id = `s${sheetNo++}`;
    const minY = Math.min(...knots.map((k) => k[1]));
    lin(id, [[0, top], [1, bottom]], 0, n(minY), 0, n(minY + (opts.depth || 420)), ' gradientUnits="userSpaceOnUse"');
    defs.push(`<path id="${id}p" d="${c.line}V${H + 40}H${n(knots[0][0])}Z"/>`);
    const sh = opts.shadow || '#8a2a66';
    const k = opts.lift === undefined ? 1 : opts.lift;
    add(`<g fill="none" stroke="${sh}">` + [[30, 0.045], [18, 0.06], [8, 0.085]].map(([w, a]) =>
        `<path d="${c.line}" transform="translate(0 ${f(-w * 0.32 * k)})" stroke-width="${f(w * k)}" stroke-opacity="${f(a * 1)}"/>`.replace(/stroke-opacity="[^"]*"/, `stroke-opacity="${a}"`)).join('') + '</g>');
    add(`<use href="#${id}p" fill="url(#${id})"/>`);
    if (opts.print) add(`<use href="#${id}p" fill="url(#${opts.print})" opacity="${opts.printAlpha || 1}"/>`);
    add(`<use href="#${id}p" fill="url(#grain)" opacity="${opts.grain || 0.7}"/>`);
    add(`<path d="${c.line}" fill="none" stroke="#fff" stroke-opacity="${opts.edge || 0.8}" stroke-width="${opts.edgeW || 4}" transform="translate(0 2)"/>`);
    return c;
}

// ---- Candy. ----
rad('gloss', [[0, '#fff', 0], [0.62, '#fff', 0], [0.86, '#7a0f50', 0.1], [1, '#7a0f50', 0.34]], 'cx=".44" cy=".4" r=".6"');
rad('shine', [[0, '#fff', 0.75], [1, '#fff', 0]], 'cx=".5" cy=".5" r=".5"');
lin('stick', [[0, '#f3d5e4'], [0.35, '#ffffff'], [1, '#e2b9d0']], 0, 0, 1, 0);

// A spiral swirl lollipop: `arms` colour bands wound `turns` times, a rim, a shaded edge and two highlights.
function lolly(x, y, r, cols, stickTo, opts = {}) {
    const tilt = opts.tilt || 0;
    const sw = Math.max(8, r * 0.15);
    add(`<g transform="rotate(${tilt} ${n(x)} ${n(y)})">`);
    add(`<rect x="${n(x - sw / 2)}" y="${n(y)}" width="${n(sw)}" height="${n(stickTo - y)}" rx="${n(sw / 2)}" fill="url(#stick)"/>`);
    add(`<path d="M${n(x - sw / 2)} ${n(y + r + 4)}h${n(sw)}v${n(r * 0.14)}l${n(-sw)} ${n(sw * 0.5)}z" fill="#8a2a66" opacity=".14"/>`);
    for (const [g, a] of [[1.1, 0.05], [1.06, 0.07], [1.025, 0.09]]) add(`<circle cx="${n(x - r * 0.04)}" cy="${n(y + r * 0.09)}" r="${n(r * g)}" fill="#8a2a66" opacity="${a}"/>`);
    add(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${cols[0]}"/>`);
    const arms = opts.arms || 4, turns = opts.turns || 0.85, steps = 26;
    const pt = (t, off) => {
        const a = off + t * turns * Math.PI * 2;
        return `${f(x + Math.cos(a) * r * t)} ${f(y + Math.sin(a) * r * t)}`;
    };
    for (let k = 0; k < arms; k++) {
        const a0 = (k / arms) * Math.PI * 2 + (opts.spin || 0);
        const span = (Math.PI * 2) / arms * (cols.length > 2 && k % 2 ? 0.34 : 0.5);
        if (cols.length === 2 || k % 2 === 0 || cols.length > 2) {
            const fill = cols.length > 2 ? cols[1 + (k % (cols.length - 1))] : cols[1];
            let d = `M${pt(0, a0)}`;
            for (let i = 1; i <= steps; i++) d += `L${pt(i / steps, a0)}`;
            const end = a0 + turns * Math.PI * 2 + span;
            d += `A${n(r)} ${n(r)} 0 0 1 ${f(x + Math.cos(end) * r)} ${f(y + Math.sin(end) * r)}`;
            for (let i = steps - 1; i >= 0; i--) d += `L${pt(i / steps, a0 + span)}`;
            add(`<path d="${d}Z" fill="${fill}"/>`);
        }
    }
    add(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="url(#gloss)"/>`);
    add(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r - r * 0.025)}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="${f(r * 0.05)}"/>`);
    add(`<ellipse cx="${n(x - r * 0.34)}" cy="${n(y - r * 0.42)}" rx="${n(r * 0.46)}" ry="${n(r * 0.3)}" transform="rotate(-38 ${n(x - r * 0.34)} ${n(y - r * 0.42)})" fill="url(#shine)"/>`);
    const arc = (deg) => `${n(x + Math.cos(deg * Math.PI / 180) * r * 0.8)} ${n(y + Math.sin(deg * Math.PI / 180) * r * 0.8)}`;
    add(`<path d="M${arc(196)}A${n(r * 0.8)} ${n(r * 0.8)} 0 0 1 ${arc(250)}" fill="none" stroke="#fff" stroke-opacity=".88" stroke-width="${f(r * 0.085)}" stroke-linecap="round"/>`);
    add(`<circle cx="${arc(266).split(' ')[0]}" cy="${arc(266).split(' ')[1]}" r="${f(r * 0.042)}" fill="#fff" opacity=".88"/>`);
    add('</g>');
}

// A bow tied to a lollipop stick.
function bow(x, y, s, fill, dark) {
    add(`<g transform="translate(${n(x)} ${n(y)}) scale(${s})"><path d="M0 0C-14 6-30 40-40 62l18-6 8 18C-6 50 2 22 4 4zM0 0C14 8 24 34 30 60l-16-8-12 16C0 46-4 20-4 4z" fill="${dark}"/><path d="M0 0C-24-30-66-34-64-4s40 20 64 4zM0 0C24-30 66-34 64-4S24 16 0 0z" fill="${fill}"/><path d="M-52-12c10-8 26-4 38 6M52-12c-10-8-26-4-38 6" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="5" stroke-linecap="round"/><ellipse rx="13" ry="12" fill="${dark}"/><ellipse cx="-3" cy="-3" rx="6" ry="4" fill="#fff" opacity=".45"/></g>`);
}

lin('caneShade', [[0, '#fff', 0], [1, '#7a0f50', 0.2]], 0, 0, 1, 0);
defs.push('<pattern id="cane" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="44" height="44" fill="#fffafd"/><rect width="44" height="19" fill="#e2457f"/><rect y="25" width="44" height="6" fill="#ffa6cb"/></pattern>');
function cane(x, y, h, s, flip, rot) {
    const d = `M0 ${n(h)}V0C0-54 34-86 76-86S150-54 150 0V22`;
    add(`<g transform="translate(${n(x)} ${n(y)}) rotate(${rot}) scale(${flip ? -s : s} ${s})" fill="none" stroke-linecap="round">`);
    add(`<path d="${d}" stroke="#8a2a66" stroke-opacity=".13" stroke-width="54" transform="translate(-6 10)"/>`);
    add(`<path d="${d}" stroke="#e58db9" stroke-width="44"/><path d="${d}" stroke="url(#cane)" stroke-width="40"/>`);
    add(`<path d="${d}" stroke="#8a2a66" stroke-opacity=".12" stroke-width="12" transform="translate(11 3)"/>`);
    add(`<path d="M-9 ${n(h - 16)}V0C-9-58 26-95 76-95c38 0 66 22 78 52" stroke="#fff" stroke-opacity=".85" stroke-width="7"/></g>`);
}

let dropNo = 0;
function gumdrop(x, y, s, top, bottom) {
    const id = `g${dropNo++}`;
    lin(id, [[0, top], [1, bottom]]);
    add(`<g transform="translate(${n(x)} ${n(y)}) scale(${s})">`);
    add('<ellipse cx="-6" cy="4" rx="66" ry="14" fill="#8a2a66" opacity=".16"/>');
    add(`<path d="M-56 0C-58-52-36-92 0-92s58 40 56 92C40 10-40 10-56 0Z" fill="url(#${id})"/>`);
    let sugar = '';
    for (let i = 0; i < 34; i++) {
        const t = rr(0, 1), u = rr(-1, 1);
        sugar += `M${n(u * 46 * Math.sqrt(0.25 + t * 0.75))} ${n(-82 + t * 80)}h3v3h-3z`;
    }
    add(`<path d="${sugar}" fill="#fff" opacity=".75"/>`);
    add('<path d="M-36-36C-32-60-20-74-6-78" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="10" stroke-linecap="round"/></g>');
}

function macaron(x, y, s, shell, shade, cream, rot) {
    add(`<g transform="translate(${n(x)} ${n(y)}) rotate(${rot}) scale(${s})">`);
    add('<ellipse cx="-8" cy="3" rx="88" ry="15" fill="#8a2a66" opacity=".16"/>');
    add(`<path d="M-72-18C-72 4-44 4 0 4s72 0 72-22z" fill="${shade}"/>`);
    add(`<path d="M-74-19q9 11 19 2 9 10 19 0 9 11 19 1 9 10 18 0 9 10 19-1 9 10 19 0 10 9 19-1 10 8 16-4v-7h-148z" fill="${shell}"/>`);
    add(`<rect x="-70" y="-38" width="140" height="20" rx="10" fill="${cream}"/>`);
    add(`<path d="M-72-40C-72-98 72-98 72-40l-6 4q-9-9-18 1-9-10-19 0-9-10-19 0-10-10-19 0-10-10-20 0-9-10-19 0-9-10-18-1z" fill="${shell}"/>`);
    add('<path d="M-52-60C-38-76-12-82 8-80" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="9" stroke-linecap="round"/></g>');
}

// A cut-paper cream cloud: scalloped top, soft flat base, its own shadow and a second inner sheet.
lin('cloud', [[0, '#ffffff'], [1, '#ffeaf3']]);
const CLOUDS = [
    ['M-190 40C-236 40-240-22-188-28C-196-80-118-104-90-62C-78-138 44-152 70-72C98-112 172-94 164-38C226-44 240 40 180 40Z',
        'M-150 40C-176 10-130-22-96 2C-90-44-6-54 16-4C44-34 108-22 104 14C140 0 168 20 158 40Z'],
    ['M-250 30C-280 0-240-34-196-24C-196-62-130-80-100-50C-84-96-6-100 18-58C40-84 92-78 100-42C130-92 212-76 206-18C250-30 296 2 262 30C200 52 120 30 60 44C-10 58-70 32-130 42C-180 50-228 48-250 30Z',
        'M-190 34C-170 8-126 6-106 18C-86-20-20-22 6 8C30-12 78-8 90 14C130-10 196 2 214 30C150 40 110 30 60 40C-10 52-70 30-130 38Z'],
    ['M-130 44C-182 44-184-18-132-22C-150-70-84-100-48-72C-60-118 2-132 14-160C22-128 74-126 62-80C106-104 160-62 132-22C182-20 184 44 128 44Z',
        'M-112 44C-128 8-80-10-54 8C-44-26 22-30 40 2C70-18 122 4 112 44Z'],
];
function cloud(x, y, s, alpha = 1, shape = 0) {
    const [d, inner] = CLOUDS[shape];
    add(`<g transform="translate(${n(x)} ${n(y)}) scale(${s})" opacity="${alpha}">`);
    for (const [dy, a] of [[22, 0.04], [13, 0.055], [6, 0.075]]) add(`<path d="${d}" transform="translate(${-dy * 0.3} ${dy})" fill="#c2186b" opacity="${a}"/>`);
    add(`<path d="${d}" fill="url(#cloud)"/>`);
    add(`<path d="${inner}" fill="#ffd9ea" opacity=".55"/></g>`);
}

function star(x, y, r, fill, alpha) {
    add(`<path d="M${n(x)} ${n(y - r)}Q${n(x + r * 0.16)} ${n(y - r * 0.16)} ${n(x + r)} ${n(y)}Q${n(x + r * 0.16)} ${n(y + r * 0.16)} ${n(x)} ${n(y + r)}Q${n(x - r * 0.16)} ${n(y + r * 0.16)} ${n(x - r)} ${n(y)}Q${n(x - r * 0.16)} ${n(y - r * 0.16)} ${n(x)} ${n(y - r)}Z" fill="${fill}" opacity="${alpha}"/>`);
}
const SPRINKLES = ['#e65ca5', '#69cfa8', '#9f82ff', '#f3b563', '#c2186b', '#ffffff'];
function sprinkle(x, y, len, col, alpha) {
    const a = rr(0, Math.PI);
    add(`<path d="M${n(x)} ${n(y)}l${n(Math.cos(a) * len)} ${n(Math.sin(a) * len)}" stroke="${col}" stroke-width="${f(len * 0.42)}" stroke-linecap="round" opacity="${alpha}"/>`);
}

// ======== Sky. ========
lin('sky', [[0, '#fff8ee'], [0.2, '#fff0ee'], [0.4, '#ffdfec'], [0.62, '#f3dcf6']]);
add(`<rect width="${W}" height="${H}" fill="url(#sky)"/>`);
rad('sun', [[0, '#ffd9b0', 0.95], [0.3, '#ffc9bd', 0.55], [1, '#ffc4d6', 0]], 'cx=".5" cy=".5" r=".5"');
add('<ellipse cx="1500" cy="520" rx="900" ry="620" fill="url(#sun)"/>');
lin('disc', [[0, '#fffdf4'], [1, '#ffe2c2']]);
for (const [r, a] of [[292, 0.2], [226, 0.3]]) add(`<circle cx="1500" cy="500" r="${r}" fill="#fff4e6" opacity="${a}"/>`);
for (const [dy, a] of [[20, 0.04], [11, 0.06], [5, 0.08]]) add(`<circle cx="1500" cy="${500 + dy}" r="164" fill="#e0607a" opacity="${a}"/>`);
add('<circle cx="1500" cy="500" r="162" fill="url(#disc)"/><circle cx="1500" cy="500" r="160" fill="none" stroke="#fff" stroke-width="4" opacity=".9"/>');
// Broad sun rays, barely there.
{
    let rays = '';
    for (let i = 0; i < 18; i++) {
        const a = Math.PI + (i + 0.2) * (Math.PI / 18), b = a + Math.PI / 40, R = 1100;
        rays += `M1500 500L${n(1500 + Math.cos(a) * R)} ${n(500 + Math.sin(a) * R)}L${n(1500 + Math.cos(b) * R)} ${n(500 + Math.sin(b) * R)}Z`;
    }
    rad('rayfade', [[0, '#fff', 0.55], [1, '#fff', 0]], 'gradientUnits="userSpaceOnUse" cx="1500" cy="500" r="1100"');
    add(`<path d="${rays}" fill="url(#rayfade)" opacity=".4"/>`);
}
// Bokeh and tiny stars in the light.
for (let i = 0; i < 30; i++) {
    const x = rr(620, 2440), y = rr(70, 560), r = rr(5, 22);
    if (Math.hypot(x - 1500, y - 500) < 200) continue;
    add(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${['#ffffff', '#ffc6e2', '#e6dcff', '#ffe0bd'][i % 4]}" opacity="${f(rr(0.3, 0.75))}"/>`);
}
for (const [x, y, r] of [[760, 250, 17], [1010, 130, 11], [1280, 270, 13], [1710, 185, 20], [1915, 390, 12], [2290, 470, 16], [2120, 120, 10], [640, 500, 10], [1590, 90, 9]]) {
    star(x, y, r * 1.25, '#f08fc0', 0.75);
    star(x, y, r * 0.55, '#ffffff', 1);
}

cloud(1105, 380, 1.05, 1, 2);
cloud(2075, 285, 1.3, 1, 0);
cloud(575, 240, 0.8, 0.9, 1);
cloud(1785, 520, 0.6, 0.9, 1);
cloud(215, 500, 0.72, 0.75, 0);
cloud(1470, 120, 0.42, 0.8, 0);

// ======== Waves, back to front. ========
// 1: far blush ridge, hazy.
const l1 = sheet([[-40, 650], [260, 610], [620, 705], [940, 560], [1240, 650], [1600, 715], [1980, 540], [2280, 615], [2600, 500]], '#ffd7e6', '#ffc9dc', { lift: 0.7, edge: 0.9, print: 'pins', printAlpha: 0.6 });
// 2: peach cream.
const l2 = sheet([[-40, 735], [270, 790], [600, 745], [900, 690], [1220, 745], [1500, 800], [1800, 690], [2150, 745], [2600, 660]], '#ffe6d6', '#ffd3cf', { lift: 0.8 });

// Far lollipop grove, faded by distance (a veil of sky colour follows).
add('<g opacity=".82">');
lolly(1168, 668, 46, ['#fff0f7', '#f59ac6'], 1010, { tilt: -7, arms: 4 });
lolly(1262, 706, 31, ['#f6efff', '#b7a0f6'], 1010, { tilt: 8, arms: 3 });
lolly(1096, 728, 25, ['#f1fff9', '#8fd9bd'], 1010, { tilt: -14, arms: 3 });
lolly(1668, 690, 36, ['#fff6ea', '#f7c48a'], 1010, { tilt: 6, arms: 4 });
add('</g>');

// 3: lilac.
const l3 = sheet([[-40, 880], [320, 825], [690, 885], [1030, 835], [1330, 785], [1650, 905], [1950, 830], [2260, 760], [2600, 815]], '#e6d8fd', '#d5c2f8', { print: 'dots', printAlpha: 0.75 });
gumdrop(880, l3.yAt(880) + 10, 0.55, '#ffc3df', '#ee79b2');
gumdrop(946, l3.yAt(946) + 12, 0.4, '#c9f2e0', '#72ccaa');
// 4: periwinkle.
const l4 = sheet([[-40, 915], [260, 955], [600, 905], [900, 955], [1240, 945], [1520, 875], [1850, 985], [2150, 910], [2400, 850], [2600, 925]], '#d3c4f7', '#c2b4f2', { print: 'pins', printAlpha: 0.5 });
macaron(1425, l4.yAt(1425) + 12, 0.66, '#ffb9d8', '#ee8fbb', '#fff3e2', -6);
macaron(1520, l4.yAt(1520) + 16, 0.46, '#ffe0ad', '#efbd74', '#fff8ee', 9);

cane(1018, 925, 260, 0.6, false, -10);

// 5: mint.
const l5 = sheet([[-40, 1075], [300, 1000], [660, 1055], [980, 1055], [1330, 970], [1650, 1060], [1960, 1080], [2280, 975], [2600, 1035]], '#d3f4e5', '#b4e7d2', { print: 'ging' , shadow: '#5b2f7a' });
gumdrop(1205, l5.yAt(1205) + 14, 0.74, '#e0d2ff', '#a589ee');
gumdrop(1284, l5.yAt(1284) + 20, 0.52, '#ffe4b0', '#f2ae55');
gumdrop(700, l5.yAt(700) + 12, 0.42, '#ffd0e6', '#ee83b8');

// The back lollipop of the big group stands behind the baby blue sheet.
lolly(2262, 668, 96, ['#f7f1ff', '#a68cf4'], 1260, { tilt: 9, arms: 4, spin: 0.6 });

lolly(2420, 960, 54, ['#fff0f7', '#f27bb4'], 1200, { tilt: 14, arms: 4, spin: 1.1 });

// 6: baby blue.
const l6 = sheet([[-40, 1100], [260, 1145], [620, 1105], [960, 1110], [1290, 1165], [1620, 1085], [1920, 1110], [2200, 1170], [2420, 1085], [2600, 1105]], '#d5ecfd', '#b9dbf6', { print: 'dots', printAlpha: 0.6, shadow: '#4b3585' });
macaron(1090, l6.yAt(1090) + 16, 0.82, '#d9c8ff', '#b39cf0', '#fff6fb', 5);
cane(1668, 1000, 370, 0.78, false, -11);

// The two big lollipops.
lolly(1935, 762, 188, ['#fff4f9', '#ee5fa4'], 1420, { tilt: -6, arms: 6, turns: 0.9 });
lolly(2192, 990, 112, ['#fffaf0', '#56c6a0', '#f6a94d', '#56c6a0'], 1420, { tilt: 8, arms: 6, turns: 0.8, spin: 0.3 });
bow(1968, 1060, 1.1, '#ff9cc8', '#e65ca5');

// 7: candy floss pink.
const l7 = sheet([[-40, 1270], [300, 1195], [720, 1220], [1060, 1250], [1400, 1190], [1720, 1280], [2030, 1215], [2320, 1265], [2600, 1165]], '#ffcfe3', '#ffb2d1', { print: 'confetti' });
gumdrop(1795, l7.yAt(1795) + 18, 0.86, '#d2f6e6', '#5fc59f');
gumdrop(2292, l7.yAt(2230) + 16, 0.7, '#e2d4ff', '#9f82ff');
macaron(1392, l7.yAt(1392) + 20, 0.9, '#c4eedc', '#93d4ba', '#fffaf2', -4);

// 8: strawberry.
const l8 = sheet([[-40, 1325], [300, 1290], [620, 1335], [960, 1300], [1250, 1345], [1560, 1305], [1880, 1350], [2180, 1310], [2420, 1345], [2600, 1315]], '#fa9bc4', '#ef72aa', { print: 'pins', printAlpha: 0.7 });
gumdrop(1135, l8.yAt(1135) + 18, 0.9, '#fff0d2', '#f3b563');
gumdrop(1226, l8.yAt(1226) + 24, 0.62, '#ffd3e8', '#d9468f');
// Sprinkles scattered over the strawberry and floss sheets.
for (let i = 0; i < 62; i++) {
    const x = rr(560, 2520);
    const y = l8.yAt(x) + rr(20, 150);
    if (x > 1050 && x < 1290 && y < l8.yAt(x) + 70) continue;
    sprinkle(x, y, rr(9, 17), SPRINKLES[(i * 5) % SPRINKLES.length], 0.9);
}
// 9: raspberry.
sheet([[-40, 1405], [340, 1440], [700, 1395], [1020, 1435], [1330, 1400], [1650, 1450], [1980, 1405], [2300, 1430], [2600, 1385]], '#de5592', '#c93b7d', { print: 'dots', printAlpha: 0.45, edge: 0.6 });
// 10: berry.
const l10 = sheet([[-40, 1485], [280, 1465], [620, 1500], [960, 1470], [1280, 1505], [1600, 1475], [1940, 1510], [2260, 1470], [2600, 1490]], '#ad2a6f', '#8f1f60', { print: 'ging', printAlpha: 0.5, edge: 0.45, shadow: '#3d0a30' });
// 11: plum foreground.
const l11 = sheet([[-40, 1550], [360, 1565], [720, 1535], [1100, 1572], [1460, 1540], [1820, 1575], [2150, 1542], [2600, 1560]], '#6d1d55', '#4a1f3d', { edge: 0.35, shadow: '#2a0520', lift: 0.8 });
for (let i = 0; i < 24; i++) {
    const x = rr(520, 2540);
    sprinkle(x, l10.yAt(x) + rr(16, 46), rr(8, 14), SPRINKLES[(i * 7) % SPRINKLES.length], 0.8);
}

// A few loose sprinkles and petals floating in the sky.
for (let i = 0; i < 30; i++) {
    const x = rr(640, 2480), y = rr(60, 620);
    sprinkle(x, y, rr(7, 14), ['#f59ac6', '#8fd9bd', '#b7a0f6', '#f7c48a'][i % 4], f(rr(0.45, 0.8)));
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"><defs>${defs.join('')}</defs>${body.join('')}</svg>\n`;
const svgArg = process.argv.indexOf('--svg');
if (svgArg > 0) writeFileSync(resolve(process.argv[svgArg + 1]), svg);

const chrome = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
].find((c) => c && existsSync(c));
if (!chrome) throw new Error('Chrome not found: set CHROME to the browser executable');

const work = mkdtempSync(join(tmpdir(), 'lollipop-wall-'));
try {
    const page = join(work, 'raster.html');
    writeFileSync(page, `<body><pre id="o"></pre><script>const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}; c.getContext('2d').drawImage(i, 0, 0, ${W}, ${H}); o.textContent = c.toDataURL('image/webp', 0.84); }; i.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';</script>`);
    const run = spawnSync(chrome, ['--headless=new', '--disable-gpu', `--user-data-dir=${join(work, 'profile')}`, '--timeout=30000', '--dump-dom', pathToFileURL(page).href], { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 90000 });
    const data = /data:image\/webp;base64,([A-Za-z0-9+/=]+)/.exec(run.stdout || '');
    if (!data) throw new Error(`Chrome returned no picture (status ${run.status})`);
    const webp = Buffer.from(data[1], 'base64');
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, webp);
    console.log(`${out}: ${(webp.length / 1024).toFixed(1)} KB`);
} finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 5 });
}
