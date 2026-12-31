// Cloud map of the Orbit gas giant: node planet.mjs <out dir> [width]
//
// The map covers half the globe (it repeats after 180 degrees of longitude, and never both halves face the camera) and
// the latitudes the camera can see, LAT0 to LAT1. That puts every pixel where the picture needs it.
//
// A field of jet streams, curl noise and vortices carries the cloud bands. Every map pixel is traced backwards through the
// field and then reads the undisturbed bands at the place it came from, so filaments stay sharp however long they are
// stretched. Writes <out>/planet.rgb (albedo, 8 bit sRGB) and <out>/flow.rg (the velocity, 512 x 320, 8 bit) for pack.py.
// Deterministic: one seed, no clock, no dependency. Work is split over worker threads by rows.
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const SEED = 20261231;
const TAU = Math.PI * 2, PERIOD = Math.PI;
const LAT0 = -0.99, LAT1 = 1.27, SPAN = LAT1 - LAT0;   // south and north edge in radians; orbit-shaders.js uses the same numbers
const VW = 2048, VH = 1280;            // the velocity grid
const STEPS = 150, DT = 0.0105;       // the way back; the small eddies act on the last CURL steps only
const CURL = 46;

// ---- Noise -------------------------------------------------------------------------------------------
function mulberry(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const PERM = new Uint8Array(512);
{ const rng = mulberry(SEED), p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
function grad(h, x, y, z) { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); }
function noise(x, y, z) {
    const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
    const X = fx & 255, Y = fy & 255, Z = fz & 255;
    x -= fx; y -= fy; z -= fz;
    const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
    const A = PERM[X] + Y, AA = PERM[A] + Z, AB = PERM[A + 1] + Z, B = PERM[X + 1] + Y, BA = PERM[B] + Z, BB = PERM[B + 1] + Z;
    const a = grad(PERM[AA], x, y, z), b = grad(PERM[BA], x - 1, y, z), c = grad(PERM[AB], x, y - 1, z), d = grad(PERM[BB], x - 1, y - 1, z);
    const e = grad(PERM[AA + 1], x, y, z - 1), f = grad(PERM[BA + 1], x - 1, y, z - 1), g = grad(PERM[AB + 1], x, y - 1, z - 1), h = grad(PERM[BB + 1], x - 1, y - 1, z - 1);
    const x1 = a + u * (b - a), x2 = c + u * (d - c), x3 = e + u * (f - e), x4 = g + u * (h - g);
    const y1 = x1 + v * (x2 - x1), y2 = x3 + v * (x4 - x3);
    return y1 + w * (y2 - y1);
}
function fbm(x, y, z, octaves, gain) { let sum = 0, amp = 1, norm = 0; for (let i = 0; i < octaves; i++) { sum += amp * noise(x + i * 17.3, y - i * 9.1, z + i * 5.7); norm += amp; amp *= gain; x *= 2.03; y *= 2.03; z *= 2.03; } return sum / norm; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

// ---- Field -------------------------------------------------------------------------------------------
// Latitudes in radians, north positive. Jets alternate; the shear between them is where the festoons grow.
const JETS = [[0.0, 0.10, 1.25], [0.21, 0.055, -0.72], [0.36, 0.06, 0.95], [0.53, 0.055, -0.55], [0.70, 0.06, 0.62], [0.90, 0.07, -0.36], [1.12, 0.08, 0.30],
    [-0.16, 0.05, -0.62], [-0.31, 0.055, 0.70], [-0.47, 0.055, -0.80], [-0.64, 0.06, 0.70], [-0.83, 0.06, -0.42], [-1.05, 0.08, 0.34]];
// lon, lat, radius (rad), strength (positive turns counter-clockwise on the map). The great storm first.
const VORTICES = [[1.02, -0.385, 0.150, 1.9], [0.50, -0.575, 0.050, 0.62], [0.24, -0.565, 0.046, 0.60], [1.62, -0.580, 0.050, 0.62], [2.05, -0.570, 0.046, 0.55], [2.62, -0.565, 0.052, 0.60],
    [0.38, 0.440, 0.060, -0.62], [1.18, 0.445, 0.050, -0.55], [1.95, 0.435, 0.062, -0.66], [2.66, 0.450, 0.044, -0.50], [2.45, -0.390, 0.070, 0.85], [2.95, -0.740, 0.050, 0.45], [0.85, 0.615, 0.050, -0.45], [2.25, 0.620, 0.055, -0.50],
    [0.16, 0.140, 0.040, -0.30], [0.98, 0.150, 0.036, -0.28], [1.72, 0.145, 0.040, -0.30], [2.52, 0.150, 0.036, -0.28]];

// Chains of eddies along the shear lines between two jets, the way they roll up on Jupiter.
{ const rng = mulberry(SEED ^ 0x51ED);
    for (let k = 0; k < JETS.length; k++) for (let m = 0; m < JETS.length; m++) {
        if (JETS[m][0] <= JETS[k][0] || JETS.some(j => j[0] > JETS[k][0] && j[0] < JETS[m][0])) continue;
        const lat = (JETS[k][0] + JETS[m][0]) / 2, gap = JETS[m][0] - JETS[k][0], turn = JETS[k][2] > JETS[m][2] ? 1 : -1, count = Math.round(6.5 * Math.cos(lat) / (gap * 5));
        for (let i = 0; i < count; i++) { if (rng() < 0.28) continue; const lon = (i + 0.15 + 0.7 * rng()) / count * PERIOD, r = gap * (0.13 + 0.17 * rng());
            if (VORTICES.slice(0, 18).some(v => Math.hypot((v[0] - lon) * Math.cos(lat) / 1.6, v[1] - lat) < v[2] * 2.4 + r)) continue;
            VORTICES.push([lon, lat + (rng() - 0.5) * gap * 0.30, r, turn * (0.35 + 0.45 * rng())]); }
    }
}

function jet(lat) { let u = 0; for (const [c, w, s] of JETS) { const d = (lat - c) / w; u += s * Math.exp(-0.5 * d * d); } return u; }

function buildField() {
    const psi = new Float32Array(VW * (VH + 1)), curl = new Float32Array(VW * (VH + 1));
    for (let j = 0; j <= VH; j++) {
        const lat = LAT1 - j / VH * SPAN, cl = Math.cos(lat), y = Math.sin(lat);
        const shear = Math.min(1.6, Math.abs(jet(lat + 0.02) - jet(lat - 0.02)) / 0.45);
        for (let i = 0; i < VW; i++) {
            const lon = i / VW * PERIOD, x = cl * 0.5 * Math.cos(2 * lon), z = cl * 0.5 * Math.sin(2 * lon);
            let s = 0.017 * fbm(x * 1.9, y * 9, z * 1.9, 2, 0.45) + (0.0040 + 0.0062 * shear) * fbm(x * 5.2 + 40, y * 20, z * 5.2, 2, 0.5);
            curl[j * VW + i] = (0.0026 + 0.0034 * shear) * fbm(x * 12 + 9, y * 42, z * 12, 2, 0.5) + 0.0007 * fbm(x * 30 + 9, y * 96, z * 30, 2, 0.5);
            for (const [vl, va, r, k] of VORTICES) {
                if (Math.abs(lat - va) > r * 4) continue;
                let dl = lon - vl; if (dl > PERIOD / 2) dl -= PERIOD; if (dl < -PERIOD / 2) dl += PERIOD;
                const ex = dl * Math.cos(va) / 1.55, ey = lat - va, d2 = (ex * ex + ey * ey) / (r * r);
                if (d2 < 14) s += k * r * 0.52 * Math.exp(-0.5 * d2) * (1 + 0.10 * noise(ex * 30 / r * 0.1, ey * 30 / r * 0.1, vl));
            }
            psi[j * VW + i] = s;
        }
    }
    const u = new Float32Array(VW * VH), v = new Float32Array(VW * VH), su = new Float32Array(VW * VH), sv = new Float32Array(VW * VH);
    for (let j = 0; j < VH; j++) {
        const lat = LAT1 - (j + 0.5) / VH * SPAN, cl = Math.max(0.12, Math.cos(lat)), cap = smooth(1.52, 1.30, Math.abs(lat));
        // the jets weaken next to the big vortices, as the flow goes around them
        for (let i = 0; i < VW; i++) {
            const a = j * VW + i, b = (j + 1) * VW + i, r = j * VW + (i + 1) % VW, br = (j + 1) * VW + (i + 1) % VW;
            const slope = f => [-((f[b] + f[br]) - (f[a] + f[r])) * 0.5 / (SPAN / VH), ((f[r] + f[br]) - (f[a] + f[b])) * 0.5 / (PERIOD / VW)];
            const [cLat, cLon] = slope(curl); su[a] = -cLat / cl * cap; sv[a] = cLon / cl * cap;
            const dLat = -((psi[b] + psi[br]) - (psi[a] + psi[r])) * 0.5 / (SPAN / VH), dLon = ((psi[r] + psi[br]) - (psi[a] + psi[b])) * 0.5 / (PERIOD / VW);
            let calm = 1;
            for (let k = 0; k < 2; k++) { const [vl, va, rad] = VORTICES[k === 0 ? 0 : 10]; const lon = (i + 0.5) / VW * PERIOD; const ex = (lon - vl) * Math.cos(va) / 1.7, ey = lat - va; calm -= 0.85 * Math.exp(-0.5 * (ex * ex + ey * ey) / (rad * rad * 1.3)); }
            u[a] = ((-dLat) + jet(lat) * 0.60 * calm) / cl * cap;       // d lon / dt
            v[a] = dLon / cl * cap;                                     // d lat / dt
        }
    }
    return { u, v, su, sv };
}

// ---- Colour ------------------------------------------------------------------------------------------
// Bands from the south pole to the north pole: latitude, linear-looking sRGB triplet. Zones are ivory, belts copper.
const BANDS = [[-1.57, 118, 112, 116], [-1.20, 134, 124, 122], [-1.02, 158, 142, 132], [-0.90, 178, 158, 142], [-0.78, 146, 116, 98], [-0.70, 196, 174, 152], [-0.62, 214, 196, 172], [-0.54, 176, 138, 110],
    [-0.47, 206, 180, 150], [-0.40, 226, 208, 182], [-0.33, 232, 216, 192], [-0.27, 168, 112, 82], [-0.20, 140, 84, 62], [-0.13, 182, 128, 96], [-0.08, 228, 206, 176], [0.0, 240, 226, 202], [0.09, 234, 214, 184],
    [0.14, 176, 122, 90], [0.20, 134, 80, 60], [0.26, 158, 100, 74], [0.31, 218, 188, 156], [0.40, 230, 210, 184], [0.48, 192, 154, 126], [0.54, 158, 118, 98], [0.61, 212, 188, 162], [0.72, 198, 178, 160], [0.80, 154, 132, 124],
    [0.92, 176, 160, 150], [1.05, 148, 140, 138], [1.25, 126, 124, 130], [1.57, 112, 114, 124]];
function band(lat, out) {
    let k = 0; while (k < BANDS.length - 2 && lat > BANDS[k + 1][0]) k++;
    const a = BANDS[k], b = BANDS[k + 1], t = smooth(0, 1, (lat - a[0]) / (b[0] - a[0]));
    out[0] = a[1] + (b[1] - a[1]) * t; out[1] = a[2] + (b[2] - a[2]) * t; out[2] = a[3] + (b[3] - a[3]) * t;
}

function traceRows({ W, H, from, to, u, v, su, sv, height, rgb }) {
    const c = [0, 0, 0];
    for (let j = from; j < to; j++) {
        const lat0 = LAT1 - (j + 0.5) / H * SPAN;
        for (let i = 0; i < W; i++) {
            let lon = (i + 0.5) / W * PERIOD, lat = lat0;
            for (let n = 0; n < STEPS; n++) {
                let gx = lon / PERIOD * VW - 0.5, gy = (LAT1 - lat) / SPAN * VH - 0.5;
                gy = clamp(gy, 0, VH - 1.001);
                const ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
                const x0 = ((ix % VW) + VW) % VW, x1 = (x0 + 1) % VW, r0 = iy * VW, r1 = r0 + VW;
                const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
                let du = u[r0 + x0] * w00 + u[r0 + x1] * w10 + u[r1 + x0] * w01 + u[r1 + x1] * w11, dv = v[r0 + x0] * w00 + v[r0 + x1] * w10 + v[r1 + x0] * w01 + v[r1 + x1] * w11;
                if (n < CURL) { const k = 1 - n / CURL; du += k * (su[r0 + x0] * w00 + su[r0 + x1] * w10 + su[r1 + x0] * w01 + su[r1 + x1] * w11); dv += k * (sv[r0 + x0] * w00 + sv[r0 + x1] * w10 + sv[r1 + x0] * w01 + sv[r1 + x1] * w11); }
                lon -= DT * du; lat -= DT * dv;
            }
            lon = ((lon % PERIOD) + PERIOD) % PERIOD;
            const cl = Math.cos(lat), x = cl * 0.5 * Math.cos(2 * lon), y = Math.sin(lat), z = cl * 0.5 * Math.sin(2 * lon);
            // undisturbed bands with wavy borders, fine streaks along the flow and small puffs
            const wave = 0.050 * fbm(x * 2.6, y * 5, z * 2.6, 3, 0.55);
            const streak = fbm(x * 2.2 + 3, y * 44, z * 2.2, 3, 0.62), fine = fbm(x * 5 + 7, y * 128, z * 5, 3, 0.66), puff = fbm(x * 9, y * 26 + 11, z * 9, 3, 0.5);
            band(lat + wave + 0.030 * streak, c);
            const turb = 0.62 + 0.5 * smooth(1.25, 0.7, Math.abs(lat));
            const tone = 1 + turb * (0.38 * streak + 0.30 * fine + 0.16 * puff);
            const warm = 0.5 + fbm(x * 3 + 20, y * 26, z * 3, 3, 0.5);
            const k = (j * W + i);
            height[k] = streak * 0.55 + fine * 0.75 + puff * 0.55 + (c[0] + c[1]) / 510 * 0.9;
            // darker filaments turn redder, brighter ones cooler
            const t = tone - 1;
            rgb[k * 3] = clamp(c[0] * (1 + t * 0.90 + 0.035 * (warm - 0.5)), 0, 255) ;
            rgb[k * 3 + 1] = clamp(c[1] * (1 + t * 1.10), 0, 255);
            rgb[k * 3 + 2] = clamp(c[2] * (1 + t * 1.26 - 0.07 * (warm - 0.5)), 0, 255);
        }
    }
}

// The storms get their colours after the bands: a brick core with an ivory collar, pearls in white.
function paintStorms(W, H, from, to, rgb, height) {
    for (let j = from; j < to; j++) {
        const lat = LAT1 - (j + 0.5) / H * SPAN;
        for (let n = 0; n < VORTICES.length; n++) {
            const [vl, va, r, s] = VORTICES[n];
            if (Math.abs(lat - va) > r * 3) continue;
            for (let i = 0; i < W; i++) {
                const lon = (i + 0.5) / W * PERIOD; let dl = lon - vl; if (dl > PERIOD / 2) dl -= PERIOD; if (dl < -PERIOD / 2) dl += PERIOD;
                const ex = dl * Math.cos(va) / 1.55 / r, ey = (lat - va) / r, d = Math.hypot(ex, ey);
                if (d > 2.4) continue;
                const k = j * W + i, spiral = 0.5 + 0.5 * Math.sin(Math.atan2(ey, ex) * 2 + d * 7.5 * Math.sign(s) + 3 * fbm(ex * 2.2, ey * 2.2, n, 3, 0.5)), h = clamp(height[k], -1, 2);
                const core = smooth(1.12, 0.62, d + 0.10 * fbm(ex * 3, ey * 3, n + 5, 3, 0.55)), collar = smooth(1.72, 1.22, d) * (1 - core);
                const main = n === 0 || n === 10;
                const cr = main ? 178 : 226, cg = main ? 96 : 212, cb = main ? 68 : 192;
                const small = n > 17, a = core * (main ? 0.72 : small ? 0.16 : 0.46), b = collar * (main ? 0.42 : small ? 0 : 0.16), tone = 0.84 + 0.22 * spiral + 0.10 * h;
                rgb[k * 3] = clamp((rgb[k * 3] * (1 - a) + cr * tone * a) * (1 - b) + 238 * (0.92 + 0.08 * h) * b, 0, 255);
                rgb[k * 3 + 1] = clamp((rgb[k * 3 + 1] * (1 - a) + cg * tone * a) * (1 - b) + 222 * (0.92 + 0.08 * h) * b, 0, 255);
                rgb[k * 3 + 2] = clamp((rgb[k * 3 + 2] * (1 - a) + cb * tone * a) * (1 - b) + 198 * (0.92 + 0.08 * h) * b, 0, 255);
            }
        }
    }
}

if (!isMainThread) {
    const d = workerData, view = (Type, buffer) => new Type(buffer);
    const job = { W: d.W, H: d.H, from: d.from, to: d.to, u: view(Float32Array, d.u), v: view(Float32Array, d.v), su: view(Float32Array, d.su), sv: view(Float32Array, d.sv), height: view(Float32Array, d.height), rgb: view(Float32Array, d.rgb) };
    traceRows(job);
    paintStorms(d.W, d.H, d.from, d.to, job.rgb, job.height);
    parentPort.postMessage('done');
} else {
    const out = path.resolve(process.argv[2] || '.'), W = Number(process.argv[3]) || 4096, H = Math.round(W * 0.625);
    const started = Date.now(), field = buildField();
    const share = array => { const buffer = new SharedArrayBuffer(array.byteLength); new Float32Array(buffer).set(array); return buffer; };
    const u = share(field.u), v = share(field.v), su = share(field.su), sv = share(field.sv), height = new SharedArrayBuffer(W * H * 4), rgb = new SharedArrayBuffer(W * H * 12);
    const jobs = 64, threads = Math.max(2, Math.min(12, availableParallelism() - 4));
    let next = 0;
    const run = () => next >= jobs ? null : new Promise((resolve, reject) => {
        const k = next++, worker = new Worker(fileURLToPath(import.meta.url), { workerData: { W, H, from: Math.floor(H * k / jobs), to: Math.floor(H * (k + 1) / jobs), u, v, su, sv, height, rgb } });
        worker.on('message', resolve); worker.on('error', reject);
    }).then(run);
    await Promise.all(Array.from({ length: threads }, run));
    // relief: the sun stands to the left of the picture, so cloud tops are bright on their left flank
    const hgt = new Float32Array(height), col = new Float32Array(rgb), bytes = Buffer.alloc(W * H * 3), step = Math.max(1, Math.round(W / 4096));
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const k = j * W + i, l = j * W + (i - step + W) % W, l3 = j * W + (i - 3 * step + W) % W, t = Math.max(0, j - step) * W + i;
        const relief = clamp((hgt[k] - hgt[l]) * 0.16 + (hgt[k] - hgt[l3]) * 0.12 + (hgt[k] - hgt[t]) * 0.05, -0.12, 0.12);
        for (let c = 0; c < 3; c++) bytes[k * 3 + c] = clamp(col[k * 3 + c] * (1 + relief) + 0.5, 0, 255);
    }
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'planet.rgb'), bytes);
    const FW = 512, FH = 320, flow = Buffer.alloc(FW * FH * 2);
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) { const k = (j * 4 + 2) * VW + i * 4 + 2; flow[(j * FW + i) * 2] = clamp(127.5 + field.u[k] * 60, 0, 255); flow[(j * FW + i) * 2 + 1] = clamp(127.5 + field.v[k] * 60, 0, 255); }
    fs.writeFileSync(path.join(out, 'flow.rg'), flow);
    console.log(`planet ${W}x${H} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
