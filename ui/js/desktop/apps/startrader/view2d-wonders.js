/* StarTrader view2d-wonders: mining rocks, the space whale and lairs in the tactical view. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TAU = Math.PI * 2;
    const FUSE = 1.6;               // seconds from the warning to the blast (ST.simMining), when the event names no time
    const REACH = 170;              // radius of the blast, the same fallback
    const LEVELS = 6;               // steps in which the cracks grow
    const MAX_BITS = { low: 90, medium: 170, high: 260, ultra: 320 };
    const HOT = '#ff4326';
    const WHALE_COLS = 11;          // strips of one fin
    const WHALE_ROWS = 26;

    function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    function smooth(a, b, v) {
        const t = clamp((v - a) / (b - a), 0, 1);
        return t * t * (3 - 2 * t);
    }

    function mkCanvas(w, h) {
        const c = root.document.createElement('canvas');
        c.width = Math.max(1, Math.round(w));
        c.height = Math.max(1, Math.round(h));
        return c;
    }

    function rgba(hex, a) {
        const n = parseInt(String(hex).slice(1, 7), 16) || 0;
        return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + clamp(a, 0, 1).toFixed(3) + ')';
    }

    // env = { ctx, cam, R } as for the scene and the ships: cam carries x, y, zoom, W, H, quality of the frame, R the sim of the frame.
    // The view calls events() first, then under() below the shots and ships and over() above them.
    function create(env) {
        const ctx = env.ctx;
        const cam = env.cam;
        const R = env.R;
        const glows = new Map();
        const rockArt = new Map();  // rock id -> { lines, level, base, pic, hitAt, seen }
        const bits = [];            // what flies for a moment: shards, dust, sparks, rings, glows
        const queue = [];           // explosions that come a little later: { at, ev }
        const stat = { rocks: 0, whale: 0, lair: 0, bits: 0 };
        let whaleA = null;
        let whaleB = null;
        let wispAt = 0;
        let fireAt = 0;
        let simOf = null;

        function art() { return ST.propArt || null; }
        function low() { return cam.quality === 'low'; }
        function clock() { return R.sim && Number.isFinite(R.sim.t) ? R.sim.t : 0; }
        function wave(hz, shift) { return cam.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(clock() * hz * TAU + (shift || 0)); }

        function inView(s, r) {
            return s[0] + r > 0 && s[0] - r < cam.W && s[1] + r > 0 && s[1] - r < cam.H;
        }

        function glowOf(color) {
            let g = glows.get(color);
            if (!g) {
                g = mkCanvas(128, 128);
                const c = g.getContext('2d');
                const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
                gr.addColorStop(0, 'rgba(255,255,255,1)');
                gr.addColorStop(0.12, rgba(color, 0.95));
                gr.addColorStop(0.42, rgba(color, 0.34));
                gr.addColorStop(1, rgba(color, 0));
                c.fillStyle = gr;
                c.fillRect(0, 0, 128, 128);
                if (glows.size > 24) glows.delete(glows.keys().next().value);
                glows.set(color, g);
            }
            return g;
        }

        function glow(sx, sy, size, color, a) {
            if (a <= 0.01 || !(size > 0.5)) return;
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = Math.min(1, a);
            ctx.drawImage(glowOf(color), sx - size / 2, sy - size / 2, size, size);
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
        }

        function circle(sx, sy, r, color, a, width, dash, shift) {
            if (!(r > 0.5) || a <= 0.01) return;
            ctx.strokeStyle = color;
            ctx.globalAlpha = Math.min(1, a);
            ctx.lineWidth = width;
            if (dash) {
                ctx.setLineDash(dash);
                ctx.lineDashOffset = shift || 0;
            }
            ctx.beginPath();
            ctx.arc(sx, sy, r, 0, TAU);
            ctx.stroke();
            if (dash) ctx.setLineDash([]);
            ctx.globalAlpha = 1;
        }

        function disc(sx, sy, r, color, inner, outer) {
            if (!(r > 0.5)) return;
            const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
            g.addColorStop(0, rgba(color, inner));
            g.addColorStop(0.72, rgba(color, (inner + outer) / 2));
            g.addColorStop(1, rgba(color, outer));
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(sx, sy, r, 0, TAU);
            ctx.fill();
        }

        function add(b) {
            b.t0 = R.now + (b.wait || 0);
            if (bits.length >= (MAX_BITS[cam.quality] || 260)) bits.shift();
            bits.push(b);
        }

        // ---- rocks ------------------------------------------------------------------------------------------------------

        // A rock is made of ten pieces: the cells around ten points drawn from its own stream, with ragged borders. The borders are the cracks that
        // open while it is shot at, from the vein outwards, and it falls apart along them. Units: 1 = the radius of the rock, up = the vein.
        function piecesOf(rock) {
            const r = ST.rng.stream('rock-pieces', rock.id, Math.round(rock.x), Math.round(rock.y));
            const seeds = [];
            for (let i = 0; i < 10; i++) {
                const a = i * 2.39996 + r.range(-0.35, 0.35);
                const q = 0.92 * Math.sqrt((i + 0.35) / 10);
                seeds.push([Math.cos(a) * q, Math.sin(a) * q]);
            }
            const B = 1.3;
            const cracks = new Map();
            // both neighbours of a border get the same ragged line, because it depends on its two ends only
            const ragged = function (p, q) {
                const turn = p[0] > q[0] || (p[0] === q[0] && p[1] > q[1]);
                const u = turn ? q : p;
                const v = turn ? p : q;
                const l = Math.hypot(v[0] - u[0], v[1] - u[1]);
                const n = Math.max(1, Math.round(l / 0.13));
                const pts = [];
                for (let i = 0; i <= n; i++) {
                    const h = Math.sin((u[0] + v[0]) * 127.1 + (u[1] + v[1]) * 311.7 + i * 74.7) * 43758.5;
                    const off = i && i < n ? (h - Math.floor(h) - 0.5) * 0.13 : 0;
                    pts.push([u[0] + (v[0] - u[0]) * i / n - (v[1] - u[1]) / (l || 1) * off, u[1] + (v[1] - u[1]) * i / n + (v[0] - u[0]) / (l || 1) * off]);
                }
                if (l > 0.02 && !(Math.abs(u[0]) > B - 0.01 && u[0] === v[0]) && !(Math.abs(u[1]) > B - 0.01 && u[1] === v[1])) {
                    cracks.set(pts[0].concat(pts[n]).map((c) => c.toFixed(3)).join(), pts);
                }
                return turn ? pts.reverse().slice() : pts;
            };
            const cells = seeds.map((s, i) => {
                let poly = [[-B, -B], [B, -B], [B, B], [-B, B]];
                seeds.forEach((o, j) => {
                    if (j === i) return;
                    const nx = o[0] - s[0];
                    const ny = o[1] - s[1];
                    const c = (o[0] * o[0] + o[1] * o[1] - s[0] * s[0] - s[1] * s[1]) / 2;
                    const next = [];
                    poly.forEach((p, k) => {
                        const q = poly[(k + 1) % poly.length];
                        const dp = p[0] * nx + p[1] * ny - c;
                        const dq = q[0] * nx + q[1] * ny - c;
                        if (dp <= 0) next.push(p);
                        if (dp * dq < 0) next.push([p[0] + (q[0] - p[0]) * dp / (dp - dq), p[1] + (q[1] - p[1]) * dp / (dp - dq)]);
                    });
                    poly = next;
                });
                const line = [];
                poly.forEach((p, k) => { ragged(p, poly[(k + 1) % poly.length]).forEach((v, n) => { if (n) line.push(v); }); });
                return { x: s[0], y: s[1], line: line };
            });
            // a crack runs away from the vein and opens the later the farther out it lies
            const lines = Array.from(cracks.values()).map((pts) => {
                const far = (p) => Math.hypot(p[0], p[1] + 0.55);
                const run = far(pts[0]) > far(pts[pts.length - 1]) ? pts.slice().reverse() : pts;
                return { pts: run, from: clamp(far(run[0]) / 1.6, 0, 0.85) };
            });
            return { cells: cells, lines: lines };
        }

        function paintCracks(c, w, h, k, lines, dmg, color) {
            c.save();
            c.translate(w / 2, h / 2);
            c.scale(k, k);
            c.lineCap = 'round';
            c.globalCompositeOperation = 'source-atop';
            const pass = function (style, width, off) {
                c.strokeStyle = style;
                lines.forEach((l) => {
                    const part = clamp((dmg - l.from * 0.75) / 0.3, 0, 1) * (l.pts.length - 1);
                    for (let i = 1; i < l.pts.length && i - 1 < part; i++) {
                        const f = Math.min(1, part - i + 1);
                        const p = l.pts[i - 1];
                        c.lineWidth = width * (0.35 + 0.95 * dmg) * clamp((part - i + 1) / 2.5, 0.16, 1);
                        c.beginPath();
                        c.moveTo(p[0] + off, p[1] + off);
                        c.lineTo(p[0] + (l.pts[i][0] - p[0]) * f + off, p[1] + (l.pts[i][1] - p[1]) * f + off);
                        c.stroke();
                    }
                });
            };
            pass('rgba(255,236,214,0.3)', 0.05, 0.02);
            pass('rgba(10,7,12,0.95)', 0.075, 0);
            pass(rgba(color, 0.15 + 0.8 * dmg), 0.026, 0);
            c.restore();
        }

        function recordOf(rock) {
            let rec = rockArt.get(rock.id);
            if (!rec || rec.x !== rock.x || rec.y !== rock.y) {
                rec = { x: rock.x, y: rock.y, made: null, level: 0, base: null, pic: null, hitAt: -1e9, veinAt: -1e9, seen: 0, rock: null };
                rockArt.set(rock.id, rec);
            }
            return rec;
        }

        // The picture of a rock with its cracks, or null while the picture loads.
        function picOf(rock, rec, look) {
            const P = art();
            const inf = P.info(look.prop);
            const base = inf && inf.top ? P.sprite(look.prop, null) : null;
            if (!base) return null;
            const level = Math.ceil((1 - rock.hp / rock.maxHp) * LEVELS - 0.01);
            if (level <= 0) return base;
            if (rec.pic && rec.level === level && rec.base === base) return rec.pic;
            if (!rec.made) rec.made = piecesOf(rock);
            const c = rec.pic || mkCanvas(base.width, base.height);
            const g = c.getContext('2d');
            g.clearRect(0, 0, c.width, c.height);
            g.drawImage(base, 0, 0);
            paintCracks(g, c.width, c.height, inf.radius / inf.top.mpp * (base.width / inf.top.w), rec.made.lines, level / LEVELS, look.glow);
            rec.pic = c;
            rec.level = level;
            rec.base = base;
            return c;
        }

        function stone(sx, sy, r, angle, color) {
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(angle);
            ctx.beginPath();
            for (let i = 0; i < 9; i++) {
                const a = i * TAU / 9;
                const q = r * (0.86 + 0.13 * Math.sin(i * 2.7));
                ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
            }
            ctx.closePath();
            ctx.fillStyle = '#6f655c';
            ctx.fill();
            ctx.restore();
            glow(sx + Math.sin(angle) * r * 0.5, sy - Math.cos(angle) * r * 0.5, Math.max(5, r), color, 0.7);
        }

        function drawRock(rock) {
            const P = art();
            const s = cam.toScreen(rock.x, rock.y);
            const rp = rock.r * cam.zoom;
            const rec = recordOf(rock);
            rec.seen = R.now;
            rec.rock = rock;
            if (!inView(s, rp * 1.6 + 8)) return;
            stat.rocks++;
            const look = P.rockLook(rock);
            const dir = rock.rot + rock.vein;
            const angle = Math.PI / 2 - dir;
            const dmg = clamp(1 - rock.hp / rock.maxHp, 0, 1);
            const fuse = rock.state === 'fuse';
            const burnt = fuse ? 1 - clamp(rock.fuse / FUSE, 0, 1) : 0;
            const beat = fuse ? (cam.reduced ? 0.8 : 0.5 + 0.5 * Math.sin(burnt * burnt * 46)) : rock.volatile ? wave(0.55, rock.rot) : 0;
            let sx = s[0];
            let sy = s[1];
            if (fuse && !cam.reduced) {
                sx += Math.sin(R.now * 0.071) * rp * 0.035 * burnt;
                sy += Math.cos(R.now * 0.093) * rp * 0.035 * burnt;
            }
            if (rock.volatile) glow(sx, sy, rp * (fuse ? 3.6 + burnt : 2.7), HOT, fuse ? 0.35 + 0.55 * beat : 0.12 + 0.2 * beat);
            const pic = rp >= 4 ? picOf(rock, rec, look) : null;
            if (!pic) {
                stone(sx, sy, Math.max(rp, 3.5), angle, look.glow);
                return;
            }
            const inf = P.info(look.prop);
            const dw = inf.top.w * inf.top.mpp / inf.radius * rp;
            const dh = inf.top.h * inf.top.mpp / inf.radius * rp;
            const flash = clamp(1 - (R.now - rec.hitAt) / 110, 0, 1);
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(angle);
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(pic, -dw / 2, -dh / 2, dw, dh);
            const hot = Math.max(fuse ? 0.25 + 0.6 * beat : rock.volatile ? 0.18 * beat : 0, 0.45 * flash);
            if (hot > 0.02) {
                ctx.globalCompositeOperation = 'lighter';
                ctx.globalAlpha = hot;
                ctx.drawImage(pic, -dw / 2, -dh / 2, dw, dh);
            }
            ctx.restore();
            // what glows is the vein: the light sits where a shot counts most
            const vx = sx + Math.cos(dir) * rp * 0.52;
            const vy = sy - Math.sin(dir) * rp * 0.52;
            const lit = clamp(1 - (R.now - rec.veinAt) / 260, 0, 1);
            const far = 1 - smooth(10, 34, rp);
            glow(vx, vy, Math.max(12, rp * (1.15 + 0.5 * dmg + 0.6 * lit)), look.glow, 0.2 + 0.1 * wave(0.22, rock.vein) + 0.34 * dmg + 0.6 * lit + 0.4 * far);
        }

        // The warning in front of a blast: a red circle as wide as the blast that fills while an inner ring closes on the rock.
        function drawBlastWarning(rock) {
            const s = cam.toScreen(rock.x, rock.y);
            const reach = REACH * cam.zoom;
            if (!inView(s, reach + 20)) return;
            const k = 1 - clamp(rock.fuse / FUSE, 0, 1);
            const beat = cam.reduced ? 0.7 : 0.5 + 0.5 * Math.sin(k * k * 46);
            disc(s[0], s[1], reach, HOT, 0.03 + 0.12 * k * beat, 0.12 + 0.18 * k);
            circle(s[0], s[1], reach, '#ff6a4a', 0.65 + 0.35 * beat, 2.5);
            circle(s[0], s[1], reach + 5, HOT, 0.5, 3, [10, 12], cam.reduced ? 0 : -clock() * 40);
            circle(s[0], s[1], Math.max(rock.r * cam.zoom, reach * (1 - k)), '#ffd2b0', 0.85, 2);
        }

        function chip(ev, look) {
            const a = Math.atan2(ev.y - ev.ry, ev.x - ev.rx);
            const n = Math.round((ev.vein ? 12 : 6) * (low() ? 0.5 : 1));
            const color = ev.vein ? look.glow : '#ffd9a4';
            for (let i = 0; i < n; i++) {
                const q = a + (Math.random() - 0.5) * 1.9;
                const v = 50 + Math.random() * (ev.vein ? 190 : 120);
                add({ kind: 'spark', x: ev.x, y: ev.y, vx: Math.cos(q) * v, vy: Math.sin(q) * v, dur: 220 + Math.random() * 260, size: ev.vein ? 2.4 : 1.7, color: color });
            }
            for (let i = 0; i < (ev.vein ? 3 : 2); i++) {
                const q = a + (Math.random() - 0.5) * 1.5;
                const v = 14 + Math.random() * 26;
                add({ kind: 'dust', x: ev.x, y: ev.y, vx: Math.cos(q) * v, vy: Math.sin(q) * v, dur: 620, size: 7, grow: 20, a: 0.42, color: '#8b7d70', rot: Math.random() * TAU });
            }
            add({ kind: 'glow', x: ev.x, y: ev.y, dur: ev.vein ? 210 : 120, size: ev.vein ? 54 : 26, color: color, a: ev.vein ? 0.95 : 0.7 });
        }

        // Cuts the picture of a rock along its cracks; every piece gets a dark side, so it reads as a lump and not as a splinter of glass.
        function shardsOf(pic, k, cells) {
            return cells.map((cell) => {
                const c = mkCanvas(pic.width, pic.height);
                const g = c.getContext('2d');
                const cut = function (dx, dy) {
                    g.save();
                    g.translate(dx, dy);
                    g.beginPath();
                    cell.line.forEach((p) => { g.lineTo(pic.width / 2 + p[0] * k, pic.height / 2 + p[1] * k); });
                    g.closePath();
                    g.clip();
                    g.drawImage(pic, 0, 0);
                    g.restore();
                };
                cut(k * 0.05, k * 0.09);
                g.globalCompositeOperation = 'source-atop';
                g.fillStyle = 'rgba(16,10,12,0.78)';
                g.fillRect(0, 0, c.width, c.height);
                g.globalCompositeOperation = 'source-over';
                cut(0, 0);
                return { pic: c, mx: cell.x * k, my: cell.y * k, a: Math.atan2(cell.y, cell.x), d: Math.hypot(cell.x, cell.y) };
            });
        }

        function burst(ev, rec, blast) {
            const P = art();
            const rock = rec && rec.rock ? rec.rock : { kind: ev.kind, volatile: blast, rot: 0, vein: 0, r: ev.r, hp: 0, maxHp: 1, id: ev.id, x: ev.x, y: ev.y };
            const look = P.rockLook(rock);
            const own = rec || recordOf(rock);
            const pic = picOf(Object.assign({}, rock, { hp: 0.01 }), own, look);
            const few = low() ? 0.5 : 1;
            if (pic) {
                const inf = P.info(look.prop);
                const angle = Math.PI / 2 - rock.rot - rock.vein;
                shardsOf(pic, inf.radius / inf.top.mpp * (pic.width / inf.top.w), own.made.cells).forEach((s, i) => {
                    if (few < 1 && i % 2) return;
                    const out = angle + s.a;
                    const v = (blast ? 120 : 46) * (0.25 + s.d) * (0.8 + Math.random() * 0.5);
                    add({
                        kind: 'shard', x: ev.x, y: ev.y, vx: Math.cos(out) * v, vy: -Math.sin(out) * v, dur: 1500 + Math.random() * 500, pic: s.pic, mx: s.mx, my: s.my,
                        k: inf.top.mpp / inf.radius * ev.r * (inf.top.w / pic.width), rot: angle, spin: (Math.random() - 0.5) * 2.6, hot: blast ? HOT : look.glow
                    });
                });
            }
            for (let i = 0; i < Math.round((blast ? 16 : 11) * few); i++) {
                const a = Math.random() * TAU;
                const v = 8 + Math.random() * (blast ? 70 : 34);
                add({
                    kind: 'dust', x: ev.x + Math.cos(a) * ev.r * 0.5 * Math.random(), y: ev.y + Math.sin(a) * ev.r * 0.5 * Math.random(), vx: Math.cos(a) * v, vy: Math.sin(a) * v,
                    dur: 1100 + Math.random() * 900, size: ev.r * 0.7, grow: ev.r * 0.9, a: 0.4, color: blast ? '#5a4238' : '#8d8073', rot: a
                });
            }
            for (let i = 0; i < Math.round((blast ? 40 : 24) * few); i++) {
                const a = Math.random() * TAU;
                const v = 60 + Math.random() * (blast ? 330 : 170);
                add({ kind: 'spark', x: ev.x, y: ev.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, dur: 420 + Math.random() * 600, size: 2.2, color: i % 3 ? look.glow : '#ffe6c0' });
            }
            add({ kind: 'glow', x: ev.x, y: ev.y, dur: blast ? 460 : 300, size: ev.r * (blast ? 9 : 4.4), color: blast ? '#ff9a4a' : look.glow, a: cam.reduced ? 0.45 : 0.95 });
            if (blast) {
                const reach = Number(ev.reach) || REACH;
                add({ kind: 'ring', x: ev.x, y: ev.y, dur: 520, r0: ev.r, r1: reach, color: '#ffb27a', w: 9 });
                add({ kind: 'ring', x: ev.x, y: ev.y, dur: 760, wait: 90, r0: ev.r * 0.6, r1: reach * 0.92, color: HOT, w: 4 });
            } else add({ kind: 'ring', x: ev.x, y: ev.y, dur: 420, r0: ev.r * 0.8, r1: ev.r * 2.3, color: look.glow, w: 3 });
        }

        function onRock(ev, out) {
            const rec = rockArt.get(ev.id) || null;
            if (ev.state === 'hit') {
                const rock = rec && rec.rock;
                if (!rock) return;
                rec.hitAt = R.now;
                if (ev.vein) rec.veinAt = R.now;
                chip({ x: ev.x, y: ev.y, rx: rock.x, ry: rock.y, vein: ev.vein }, art().rockLook(rock));
            } else if (ev.state === 'break' || ev.state === 'blast') {
                burst(ev, rec, ev.state === 'blast');
                if (ev.state === 'blast') {
                    out.push({ type: 'blast', x: ev.x, y: ev.y, r: ev.r * 2.1 });
                    for (let i = 0; i < 3; i++) {
                        const a = i * 2.1 + ev.r;
                        queue.push({ at: R.now + 90 + i * 80, ev: { type: 'blast', x: ev.x + Math.cos(a) * ev.r * 1.6, y: ev.y + Math.sin(a) * ev.r * 1.6, r: ev.r * 1.1 } });
                    }
                }
                rockArt.delete(ev.id);
            }
        }

        // ---- the whale -----------------------------------------------------------------------------------------------------

        // The top picture bent like the 3D model: strips of the fins row, then rows of the tail beat (shorter and longer) and sway.
        function whalePicture(base, t, size) {
            const w = Math.round(base.width * size);
            const h = Math.round(base.height * size);
            if (!whaleA || whaleA.width !== w) {
                whaleA = mkCanvas(w, h * 1.12);
                whaleB = mkCanvas(w * 1.12, h * 1.12);
            }
            const a = whaleA.getContext('2d');
            const b = whaleB.getContext('2d');
            const top = Math.round(h * 0.06);
            const bw = base.width;
            const body = 0.15;
            a.clearRect(0, 0, whaleA.width, whaleA.height);
            const mid0 = Math.round((0.5 - body) * w);
            const mid1 = Math.round((0.5 + body) * w);
            a.drawImage(base, mid0 / size, 0, (mid1 - mid0) / size, base.height, mid0, top, mid1 - mid0, h);
            for (let side = 0; side < 2; side++) {
                for (let i = 0; i < WHALE_COLS; i++) {
                    const x0 = Math.round(mid0 * i / WHALE_COLS);
                    const x1 = Math.round(mid0 * (i + 1) / WHALE_COLS);
                    const out = 1 - (i + 0.5) / WHALE_COLS;
                    const dy = Math.pow(out, 1.5) * h * 0.045 * Math.sin(1.1 * t + 0.5 - out * 0.9);
                    const x = side ? w - x1 : x0;
                    a.drawImage(base, Math.min(bw - 1, x / size), 0, (x1 - x0) / size, base.height, x, top + dy, x1 - x0 + 0.5, h);
                }
            }
            b.clearRect(0, 0, whaleB.width, whaleB.height);
            const rows = low() ? WHALE_ROWS / 2 : WHALE_ROWS;
            const src = whaleA.height;
            let y = 0;
            for (let i = 0; i < rows; i++) {
                const s0 = Math.round(src * i / rows);
                const s1 = Math.round(src * (i + 1) / rows);
                const z = 0.56 - 1.12 * (i + 0.5) / rows;
                const k = 1 - smooth(-0.5, 0.15, z);
                const slope = 0.1 * k * k * 3.5 * Math.cos(1.1 * t + 3.5 * z) - 0.1 * k * 3 * Math.sin(1.1 * t + 3.5 * z);
                const len = (s1 - s0) / Math.hypot(1, slope);
                const dx = w * 0.06 + 0.04 * h * k * k * Math.sin(1.1 * t + 2.6 * z);
                b.drawImage(whaleA, 0, s0, w, s1 - s0, dx, y, w, len + 0.8);
                y += len;
            }
            return whaleB;
        }

        function drawWhale(world) {
            const P = art();
            const w = P.whale ? P.whale(R.sim, world) : null;
            stat.whale = 0;
            if (!w) return;
            const b = (1 - R.alpha) / 60 * P.WHALE.SPEED;
            const s = cam.toScreen(w.x - Math.cos(w.heading) * b, w.y - Math.sin(w.heading) * b);
            const L = P.WHALE.LENGTH * cam.zoom;
            if (!inView(s, L)) return;
            stat.whale = 1;
            const t = cam.reduced ? 0 : w.t;
            const breath = cam.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(w.t * 0.75);
            glow(s[0], s[1], L * 2.4, '#5a4bd8', 0.34 + 0.14 * breath);
            glow(s[0], s[1], L * 1.5, '#38c8e8', 0.16 + 0.16 * breath);
            const base = P.sprite('whale', null);
            const angle = Math.PI / 2 - w.heading;
            const come = clamp(w.t / 2.5, 0, 1);
            const inf = P.info('whale');
            if (base && L >= 10) {
                const size = clamp(L * 1.1 / base.height, 0.25, 1);
                const pic = whalePicture(base, t, Math.ceil(size * 4) / 4);
                const k = L * (inf.top.h * inf.top.mpp / inf.length) / (pic.height / 1.12);
                ctx.save();
                ctx.translate(s[0], s[1]);
                ctx.rotate(angle);
                ctx.imageSmoothingQuality = 'high';
                ctx.globalAlpha = come;
                ctx.drawImage(pic, -pic.width * k / 2, -pic.height * k / 2, pic.width * k, pic.height * k);
                ctx.globalCompositeOperation = 'lighter';
                ctx.globalAlpha = come * (0.1 + 0.26 * breath);
                ctx.drawImage(pic, -pic.width * k / 2, -pic.height * k / 2, pic.width * k, pic.height * k);
                ctx.restore();
            }
            // light that falls from the flukes and drifts away behind it
            const n = low() ? 10 : 26;
            const ux = Math.cos(w.heading);
            const uy = Math.sin(w.heading);
            for (let i = 0; i < n; i++) {
                const ph = cam.reduced ? (i * 0.618) % 1 : (w.t * 0.055 + i * 0.618) % 1;
                const back = P.WHALE.LENGTH * (0.36 + 0.95 * ph);
                const side = P.WHALE.LENGTH * (0.05 + 0.24 * ph) * Math.sin(i * 1.7 + ph * 3);
                const q = cam.toScreen(w.x - ux * back - uy * side, w.y - uy * back + ux * side);
                glow(q[0], q[1], clamp((9 + 14 * ((i * 0.37) % 1)) * cam.zoom, 7, 60), i % 3 ? '#7fe6ff' : '#c79bff', 0.95 * Math.sin(Math.PI * ph) * come);
            }
        }

        // ---- lairs and the tricks of the legends -----------------------------------------------------------------------------

        function legendGlow() {
            const nest = art().lairNest ? art().lairNest(R.sim) : null;
            return nest ? nest.glow : '#ffb050';
        }

        function drawNest() {
            const L = R.sim.lair;
            const P = art();
            stat.lair = 0;
            if (!L || !P.lairNest) return;
            const c = cam.toScreen(L.x, L.y);
            if (!inView(c, L.r * 1.6 * cam.zoom)) return;
            const nest = P.lairNest(R.sim);
            if (!nest) return;
            stat.lair = 1;
            const dead = L.state === 'dead';
            const t = cam.reduced ? 0 : clock();
            disc(c[0], c[1], L.r * 1.45 * cam.zoom, nest.glow, dead ? 0.05 : 0.15 + 0.03 * wave(0.12), 0);
            nest.pieces.forEach((p) => {
                const s = cam.toScreen(p.x, p.y);
                const len = 2 * p.r * cam.zoom;
                if (!inView(s, len) || len < 3) return;
                const id = p.node || p.prop;
                const inf = P.info(id);
                if (!inf) return;
                P.draw(ctx, id, s[0], s[1], { length: len * inf.length / (2 * inf.radius), angle: P.topAngle(p.rot + p.spin * t), alpha: 0.72 });
            });
            if (dead) return;
            const quick = L.state === 'awake' ? 1.1 : 0.32;
            nest.lamps.forEach((l) => {
                const s = cam.toScreen(l.x, l.y);
                glow(s[0], s[1], clamp(l.size * 2.6 * cam.zoom, 7, 70), nest.glow, 0.35 + 0.65 * Math.pow(wave(quick, l.phase * TAU), 2));
            });
        }

        // Jagged light between two points of the screen; it changes twelve times a second.
        function bolt(x0, y0, x1, y1, seed, color, a) {
            let n = (seed * 7919 + (cam.reduced ? 0 : Math.floor(R.now / 80)) * 104729) >>> 0;
            const rnd = function () { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
            const l = Math.hypot(x1 - x0, y1 - y0);
            const steps = clamp(Math.round(l / 26), 3, 12);
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            for (let i = 1; i < steps; i++) {
                const k = i / steps;
                const off = (rnd() - 0.5) * Math.min(34, l * 0.3);
                ctx.lineTo(x0 + (x1 - x0) * k - (y1 - y0) / l * off, y0 + (y1 - y0) * k + (x1 - x0) / l * off);
            }
            ctx.lineTo(x1, y1);
            ctx.globalCompositeOperation = 'lighter';
            ctx.strokeStyle = color;
            ctx.globalAlpha = a * 0.35;
            ctx.lineWidth = 5;
            ctx.stroke();
            ctx.globalAlpha = a;
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
        }

        // Where he is going to charge: a lane with arrows that fills up to its end while he aims.
        function drawLane(k, ship, color) {
            const wide = ((ship && ship.stats && ship.stats.radius) || 24) + 12;
            const s = cam.toScreen(k.x, k.y);
            const L = k.r * cam.zoom;
            const w = wide * cam.zoom;
            const warn = k.phase === 'warn';
            const left = clamp(k.until - clock(), 0, 2);
            const full = warn ? 1 - clamp(left, 0, 1) : 1;
            const a = warn ? 0.65 + 0.35 * wave(4) : clamp(left / 1.6, 0, 1) * 0.6;
            ctx.save();
            ctx.translate(s[0], s[1]);
            ctx.rotate(-k.a);
            const g = ctx.createLinearGradient(0, 0, L, 0);
            g.addColorStop(0, rgba(color, 0.34 * a));
            g.addColorStop(clamp(full, 0.02, 0.98), rgba(color, 0.3 * a));
            g.addColorStop(Math.min(1, clamp(full, 0.02, 0.98) + 0.02), rgba(color, 0.1 * a));
            g.addColorStop(1, rgba(color, 0.04 * a));
            ctx.fillStyle = g;
            ctx.fillRect(0, -w, L, 2 * w);
            ctx.strokeStyle = '#ffd0a0';
            ctx.globalAlpha = a;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, -w); ctx.lineTo(L, -w);
            ctx.moveTo(0, w); ctx.lineTo(L, w);
            ctx.stroke();
            const step = Math.max(34, 74 * cam.zoom);
            const move = cam.reduced ? 0.5 : (clock() * 2.6) % 1;
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(3, 7 * cam.zoom);
            ctx.lineJoin = 'round';
            for (let x = step * move; x < L; x += step) {
                ctx.globalAlpha = a * (x / L <= full ? 0.95 : 0.35) * smooth(0, 0.08, x / L) * (1 - smooth(0.86, 1, x / L));
                ctx.beginPath();
                ctx.moveTo(x - w * 0.36, -w * 0.62);
                ctx.lineTo(x, 0);
                ctx.lineTo(x - w * 0.36, w * 0.62);
                ctx.stroke();
            }
            ctx.restore();
        }

        function drawStorm(k, color) {
            const s = cam.toScreen(k.x, k.y);
            const r = k.r * cam.zoom;
            if (!inView(s, r + 20)) return;
            const warn = k.phase === 'warn';
            const left = Math.max(0, k.until - clock());
            const t = cam.reduced ? 0 : clock();
            if (warn) {
                const f = 1 - clamp(left / 1.8, 0, 1);
                disc(s[0], s[1], r, color, 0.04, 0.1 + 0.12 * wave(3));
                disc(s[0], s[1], r * f, color, 0.03, 0.26);
                circle(s[0], s[1], r, color, 0.6 + 0.4 * wave(3), 3, [18, 12], -t * 60);
                circle(s[0], s[1], r * f, '#ffffff', 0.7, 1.5);
                return;
            }
            const a = clamp(left / 0.5, 0, 1);
            disc(s[0], s[1], r, color, 0.1 * a, 0.34 * a);
            circle(s[0], s[1], r, '#e8f6ff', 0.9 * a, 2.5);
            circle(s[0], s[1], r * 0.985, color, 0.5 * a, 7);
            const n = low() ? 30 : 80;
            ctx.strokeStyle = '#e8f6ff';
            ctx.lineWidth = 1.3;
            ctx.globalAlpha = 0.5 * a;
            ctx.beginPath();
            for (let i = 0; i < n; i++) {
                const q = r * Math.sqrt((i + 0.5) / n);
                const p = i * 2.39996 + t * (1.5 - 0.9 * q / r);
                const x = s[0] + Math.cos(p) * q;
                const y = s[1] - Math.sin(p) * q;
                ctx.moveTo(x, y);
                ctx.lineTo(x + Math.sin(p) * 9, y + Math.cos(p) * 9);
            }
            ctx.stroke();
            ctx.globalAlpha = 1;
            const flashes = low() ? 3 : 6;
            for (let i = 0; i < flashes; i++) {
                const p = i * TAU / flashes + (cam.reduced ? 0 : Math.floor(R.now / 240 + i * 0.37)) * 1.7;
                bolt(s[0] + Math.cos(p) * r * 0.12, s[1] + Math.sin(p) * r * 0.12, s[0] + Math.cos(p + 0.3) * r * 0.97, s[1] + Math.sin(p + 0.3) * r * 0.97, i + 3, '#bfe6ff', 0.8 * a);
            }
        }

        // Her mines: a dashed ring while they fly, a full one as wide as their trigger as soon as they can burst.
        function drawBrood(k, L, color) {
            if (k) {
                const s = cam.toScreen(k.x, k.y);
                const left = clamp((k.until - clock()) / 1.5, 0, 1);
                disc(s[0], s[1], k.r * cam.zoom, color, 0.1, 0.24);
                circle(s[0], s[1], k.r * cam.zoom, color, 0.95, 2.5, [12, 8], cam.reduced ? 0 : -clock() * 40);
                circle(s[0], s[1], k.r * cam.zoom * (0.15 + 0.85 * left), '#f3d9ff', 0.8, 1.5);
            }
            R.sim.shots.forEach((m) => {
                if (m.kind !== 'mine' || m.owner !== L.ent || !(m.hp > 0)) return;
                const s = cam.toScreen(m.x, m.y);
                const r = ST.legends.TRICKS.sszil.TRIGGER * cam.zoom;
                if (!inView(s, r)) return;
                if (m.armed) {
                    disc(s[0], s[1], r, color, 0.2 + 0.1 * wave(1.4, m.id), 0.08);
                    circle(s[0], s[1], r, color, 0.55 + 0.35 * wave(1.4, m.id), 2);
                } else circle(s[0], s[1], r, color, 0.45, 1.3, [5, 7]);
                glow(s[0], s[1], Math.max(12, 22 * cam.zoom), color, 0.85);
            });
        }

        function shipOf(L) {
            const e = L.ent ? R.sim.ents.find((q) => q.id === L.ent) : null;
            return e && e.hp > 0 ? e : null;
        }

        function tricksUnder() {
            const L = R.sim.lair;
            if (!L || L.state !== 'awake') return;
            const k = L.trick;
            const color = legendGlow();
            if (L.legend === 'sszil') drawBrood(k, L, color);
            else if (k && L.legend === 'rustjaw') {
                const e = shipOf(L);
                drawLane(k, e, color);
                if (e && k.phase === 'on' && R.now - fireAt > 28) {
                    fireAt = R.now;
                    const r = e.stats.radius;
                    const side = (Math.random() - 0.5) * r;
                    const x = e.x - Math.cos(e.heading) * r * 0.8 - Math.sin(e.heading) * side;
                    const y = e.y - Math.sin(e.heading) * r * 0.8 + Math.cos(e.heading) * side;
                    add({ kind: 'glow', x: x, y: y, vx: -e.vx * 0.12, vy: -e.vy * 0.12, dur: 620, size: r * 1.6, color: Math.random() < 0.4 ? '#ffd27a' : color, a: 0.8 });
                }
            } else if (k && L.legend === 'iikra') drawStorm(k, color);
        }

        function tricksOver() {
            const L = R.sim.lair;
            const e = L && L.state === 'awake' && L.trick ? shipOf(L) : null;
            if (!e) return;
            const color = legendGlow();
            const b = (1 - R.alpha) / 60;
            const s = cam.toScreen(e.x - e.vx * b, e.y - e.vy * b);
            const r = (e.stats.radius || 20) * cam.zoom;
            const t = cam.reduced ? 0 : clock();
            if (L.legend === 'vesper') {
                // three drones on a golden ring sew: threads to the hull, light that runs inwards
                circle(s[0], s[1], r * 1.75, color, 0.85, 2);
                circle(s[0], s[1], r * 2.05, color, 0.5, 5, [r * 0.24, r * 0.3], t * 26);
                glow(s[0], s[1], r * 5, color, 0.3 + 0.16 * wave(0.8));
                for (let i = 0; i < 3; i++) {
                    const a = t * 1.3 + i * TAU / 3;
                    const x = s[0] + Math.cos(a) * r * 1.75;
                    const y = s[1] + Math.sin(a) * r * 1.75;
                    ctx.strokeStyle = '#fff3cf';
                    ctx.globalAlpha = 0.85;
                    ctx.lineWidth = 1.2;
                    ctx.beginPath();
                    for (let j = 0; j < 4; j++) {
                        const q = a * 0.4 + i * 2 + j * 1.4 + Math.floor(t * 3) * 0.7;
                        ctx.moveTo(x, y);
                        ctx.lineTo(s[0] + Math.cos(q) * r * 0.55, s[1] + Math.sin(q) * r * 0.55);
                    }
                    ctx.stroke();
                    ctx.globalAlpha = 1;
                    glow(x, y, Math.max(12, r * 0.55), color, 1);
                }
                for (let i = 0; i < 14; i++) {
                    const ph = (t * 0.6 + i * 0.618) % 1;
                    const a = i * 2.4 + t * 0.3;
                    glow(s[0] + Math.cos(a) * r * (3.6 - 3 * ph), s[1] + Math.sin(a) * r * (3.6 - 3 * ph), 9, color, Math.sin(Math.PI * ph));
                }
            } else if (L.legend === 'kettle') {
                R.sim.ents.forEach((o) => {
                    if (!o.flags.legendMate || !(o.hp > 0) || o.flags.fleeing) return;
                    const q = cam.toScreen(o.x, o.y);
                    ctx.strokeStyle = color;
                    ctx.globalAlpha = 0.5;
                    ctx.lineWidth = 1.6;
                    ctx.setLineDash([3, 9]);
                    ctx.lineDashOffset = -t * 40;
                    ctx.beginPath();
                    ctx.moveTo(s[0], s[1]);
                    ctx.lineTo(q[0], q[1]);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.globalAlpha = 1;
                    glow(q[0], q[1], Math.max(26, 60 * cam.zoom), color, 0.35);
                });
            } else if (L.legend === 'abbot') {
                // he is gone, but the smoke of his lantern stays behind for a moment, and it flares up before he returns
                const left = L.trick.until - clock();
                if (R.now - wispAt > 200) {
                    wispAt = R.now;
                    add({ kind: 'glow', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 12, vy: 8 + Math.random() * 10, dur: 1500, size: 46 / Math.max(0.3, cam.zoom) * 0.7, color: color, a: 0.85 });
                }
                if (left < 1.4) glow(s[0], s[1], Math.max(30, r * 4 * (1.4 - left)), color, 0.75 * (1 - left / 1.4) * (0.6 + 0.4 * wave(5)));
            }
        }

        function rings(x, y, color, list) {
            list.forEach((q) => add({ kind: 'ring', x: x, y: y, wait: q[0], dur: q[1], r0: q[2], r1: q[3], w: q[4], color: q[5] || color }));
        }

        function embers(x, y, n, speed, colors) {
            const few = low() ? 0.4 : 1;
            for (let i = 0; i < Math.round(n * few); i++) {
                const a = Math.random() * TAU;
                const v = speed * (0.15 + Math.random());
                add({ kind: i % 2 ? 'spark' : 'glow', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.1, dur: 900 + Math.random() * 1900, size: i % 2 ? 2.4 : 9 + Math.random() * 9, color: colors[i % colors.length], a: 0.9 });
            }
        }

        function onLegend(ev) {
            const color = legendGlow();
            const x = ev.x;
            const y = ev.y;
            if (ev.state === 'spawn') {
                // the entrance: space tears open at her place, three rings and a cross of light
                add({ kind: 'star', x: x, y: y, dur: 1500, size: 520, color: color, a: cam.reduced ? 0.5 : 1 });
                add({ kind: 'glow', x: x, y: y, dur: 1700, size: 460, color: color, a: cam.reduced ? 0.4 : 0.85 });
                rings(x, y, color, [[0, 900, 20, 420, 6], [180, 1000, 20, 320, 3, '#ffffff'], [420, 1300, 20, 480, 3]]);
                embers(x, y, 46, 210, [color, '#ffffff']);
            } else if (ev.state === 'down') {
                rings(x, y, color, [[0, 900, 30, 360, 9, '#ffffff'], [260, 1200, 30, 520, 7], [720, 1700, 30, 680, 4]]);
                add({ kind: 'star', x: x, y: y, dur: 1300, size: 760, color: '#ffffff', a: cam.reduced ? 0.4 : 0.9 });
                add({ kind: 'glow', x: x, y: y, dur: 3200, size: 620, color: color, a: cam.reduced ? 0.35 : 0.75 });
                embers(x, y, 110, 260, [color, '#ffd9a0', '#ffffff']);
                [[120, 24, 40], [330, -36, 20], [560, 14, -38], [860, -10, -8]].forEach((q) => queue.push({ at: R.now + q[0], ev: { type: 'blast', x: x + q[1], y: y + q[2], r: 44 } }));
            } else if (ev.state === 'warn') {
                rings(x, y, color, [[0, 420, 14, 110, 4], [220, 420, 14, 110, 3]]);
            } else if (ev.state === 'trick' && ev.trick === 'kettle' && ev.on) {
                rings(x, y, color, [[0, 1100, 20, 720, 4], [240, 1100, 20, 720, 3], [480, 1100, 20, 720, 2]]);
            } else if (ev.state === 'trick' && ev.trick === 'abbot') {
                if (ev.on) add({ kind: 'ring', x: x, y: y, dur: 600, r0: 150, r1: 12, w: 4, color: color });
                else {
                    rings(x, y, color, [[0, 700, 12, 240, 6], [140, 700, 12, 170, 3, '#ffffff']]);
                    embers(x, y, 24, 150, [color, '#d8ffe8']);
                }
                add({ kind: 'glow', x: x, y: y, dur: 700, size: 240, color: color, a: 0.9 });
            }
        }

        // ---- what flies for a moment -----------------------------------------------------------------------------------------

        function drawBit(b, k, t) {
            const slow = b.drag ? (1 - Math.exp(-b.drag * t)) / b.drag : t;
            const s = cam.toScreen(b.x + (b.vx || 0) * slow, b.y + (b.vy || 0) * slow);
            const z = cam.zoom;
            if (b.kind === 'ring') {
                const e = 1 - Math.pow(1 - k, 2.6);
                const r = (b.r0 + (b.r1 - b.r0) * e) * z;
                if (!inView(s, r)) return;
                const w = Math.max(1, b.w * (1 - k) * clamp(z, 0.6, 2));
                ctx.globalCompositeOperation = 'lighter';
                circle(s[0], s[1], r, b.color, (1 - k) * 0.35, w * 3.4);
                ctx.globalCompositeOperation = 'lighter';
                circle(s[0], s[1], r, b.color, (1 - k) * 0.95, w);
                ctx.globalCompositeOperation = 'source-over';
            } else if (b.kind === 'glow') {
                if (inView(s, b.size * z)) glow(s[0], s[1], Math.max(4, b.size * z * (0.7 + 0.5 * k)), b.color, b.a * (1 - k) * (1 - k * 0.4));
            } else if (b.kind === 'star') {
                const l = b.size * z * (0.35 + 0.65 * Math.sin(Math.PI * Math.pow(k, 0.45)));
                if (!inView(s, l)) return;
                ctx.globalCompositeOperation = 'lighter';
                ctx.globalAlpha = b.a * (1 - k) * (1 - k);
                ctx.drawImage(glowOf(b.color), s[0] - l, s[1] - l * 0.035, 2 * l, l * 0.07);
                ctx.drawImage(glowOf(b.color), s[0] - l * 0.03, s[1] - l * 0.6, l * 0.06, 1.2 * l);
                ctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = 1;
            } else if (b.kind === 'spark') {
                if (!inView(s, 30)) return;
                const v = Math.hypot(b.vx, b.vy) || 1;
                const l = clamp(v * z * 0.05 * (1 - k), 2, 26);
                ctx.globalCompositeOperation = 'lighter';
                ctx.strokeStyle = b.color;
                ctx.globalAlpha = 1 - k;
                ctx.lineWidth = b.size * (1 - 0.5 * k);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(s[0], s[1]);
                ctx.lineTo(s[0] - b.vx / v * l, s[1] + b.vy / v * l);
                ctx.stroke();
                ctx.lineCap = 'butt';
                ctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = 1;
            } else if (b.kind === 'dust') {
                const size = (b.size + b.grow * (1 - Math.pow(1 - k, 2))) * z;
                if (!inView(s, size) || !ST.art || !ST.art.draw || !ST.art.FX) return;
                ST.art.draw(ctx, ST.art.FX.particles, b.rot > Math.PI ? ST.art.FX.smokeA : ST.art.FX.smokeB, s[0] - size / 2, s[1] - size / 2, size, size,
                    { alpha: b.a * (1 - k) * Math.min(1, k * 8), rot: b.rot + k, fallback: 'none', tint: b.color });
            } else if (b.kind === 'shard') {
                const q = b.k * z * (1 - 0.35 * k);
                if (!inView(s, b.pic.width * q)) return;
                ctx.save();
                ctx.translate(s[0], s[1]);
                ctx.rotate(b.rot);
                ctx.translate(b.mx * b.k * z, b.my * b.k * z);
                ctx.rotate(b.spin * t);
                ctx.scale(q, q);
                ctx.globalAlpha = 1 - smooth(0.62, 1, k);
                ctx.drawImage(b.pic, -b.pic.width / 2 - b.mx, -b.pic.height / 2 - b.my);
                if (k < 0.4) {
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.globalAlpha = 0.7 * (1 - k / 0.4);
                    ctx.drawImage(b.pic, -b.pic.width / 2 - b.mx, -b.pic.height / 2 - b.my);
                }
                ctx.restore();
            }
        }

        function drawBits(kind) {
            for (let i = 0; i < bits.length; i++) {
                const b = bits[i];
                const age = R.now - b.t0;
                if (age < 0 || age >= b.dur || (b.kind === 'shard' || b.kind === 'dust') !== kind) continue;
                drawBit(b, age / b.dur, age / 1000);
            }
        }

        function sweep() {
            for (let i = bits.length - 1; i >= 0; i--) if (R.now - bits[i].t0 >= bits[i].dur) bits.splice(i, 1);
            rockArt.forEach((rec, id) => { if (R.now - rec.seen > 6000) rockArt.delete(id); });
        }

        function ready() {
            const P = art();
            return !!(P && P.rockLook && R.sim);
        }

        return {
            // The events of the frame; gives back explosions for the shared effects of the tactical view.
            events(list) {
                const out = [];
                if (!ready()) return out;
                if (simOf !== R.sim) {
                    simOf = R.sim;
                    bits.length = 0;
                    queue.length = 0;
                    rockArt.clear();
                }
                ((R.sim.field && R.sim.field.rocks) || []).forEach((k) => { const rec = recordOf(k); rec.rock = k; rec.seen = R.now; });
                (list || []).forEach((ev) => {
                    if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return;
                    if (ev.type === 'rock') onRock(ev, out);
                    else if (ev.type === 'legend') onLegend(ev);
                });
                for (let i = queue.length - 1; i >= 0; i--) if (R.now >= queue[i].at) out.push(queue.splice(i, 1)[0].ev);
                return out;
            },
            // Everything the ships fly over: whale, nest, zones on the plane, rocks.
            under(world) {
                if (!ready()) return;
                stat.rocks = 0;
                drawWhale(world);
                drawNest();
                tricksUnder();
                const rocks = R.sim.field ? R.sim.field.rocks : [];
                rocks.forEach((k) => { if (k.state === 'fuse') drawBlastWarning(k); });
                rocks.forEach(drawRock);
                drawBits(true);
            },
            over() {
                if (!ready()) return;
                drawBits(false);
                tricksOver();
                sweep();
                stat.bits = bits.length;
            },
            stats: () => stat,
            reset() {
                bits.length = 0;
                queue.length = 0;
                rockArt.clear();
                glows.clear();
                whaleA = whaleB = null;
                simOf = null;
            }
        };
    }

    ST.view2dWonders = { create };
}(typeof window !== 'undefined' ? window : globalThis));
