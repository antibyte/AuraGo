/* The rune road. Solid faces, permanent decks and small growths share the same
   light response. Never infer collision from artwork or change simulation data. */
(function (root) {
    'use strict';
    const F = root.RunenpfadPixelForms;
    const { ink, iron, leaves, brass, bark, amethyst, frost, sand, ivory } = F;
    const LICHEN = [leaves, amethyst, sand, frost, iron, ivory];
    const CORE = [0x67fbe1, 0x84e7ff, 0xffc15e, 0x79f6fc, 0xff9140, 0xffdb94];
    const HUES = ['65,241,209', '107,198,255', '255,174,60', '108,216,255', '255,110,41', '255,207,96'];
    const RUNES = { fire: '255,108,32', storm: '188,129,255', frost: '78,216,255', magnet: '255,202,48' };
    const MARKS = [
        [[0,-5,0,5],[-3,-2,0,1],[0,1,3,-2],[-3,-4,-3,-2],[3,-4,3,-2]],
        [[0,-5,3,-1],[3,-1,0,3],[0,3,-3,-1],[-3,-1,0,-5],[0,1,0,5]],
        [[-2,-5,-2,5],[-2,-5,2,-2],[2,-2,-2,1],[-2,1,3,5]],
        [[-3,-4,-3,4],[-3,-4,0,0],[0,0,3,-4],[3,-4,3,4]],
        [[3,-5,-2,0],[-2,0,2,0],[2,0,-3,5]],
        [[-3,-2,0,-5],[0,-5,3,-2],[0,-5,0,5],[-3,1,0,4],[0,4,3,1]]
    ];

    function eligible(p, size) {
        return p.kind === 'platform' && p.solid && !p.puzzle && p.w === size && !p.crumbleTimer;
    }

    // Only the stable wood/stone decks join up. Switches, bridges, traps and
    // moving platforms keep their own visual language and exact state changes.
    function indexStage(stage) {
        const size = stage.tileSize;
        const stable = new Map();
        for (const p of stage.platforms) if (eligible(p, size)) stable.set(p.x + ',' + p.y, p);
        const decks = new Map();
        for (const p of stable.values()) {
            if (stable.has((p.x - size) + ',' + p.y)) continue;
            const span = [];
            for (let x = p.x; stable.has(x + ',' + p.y); x += size) span.push(stable.get(x + ',' + p.y));
            for (let n = 0; n < span.length; n++) {
                const end = (n === 0 ? 1 : 0) | (n === span.length - 1 ? 2 : 0);
                decks.set(span[n], { end, inlay: Math.abs(2 * n - span.length + 1) <= 1 });
            }
        }
        const tops = [];
        const map = stage.solidMap || {};
        for (const tile of stage.tiles) {
            if (tile.kind !== 'solid' || tile.broken || !map[tile.tx + ',' + tile.ty] || map[tile.tx + ',' + (tile.ty - 1)]) continue;
            const x = tile.tx * size, y = tile.ty * size;
            const seed = tile.tx * 379 + tile.ty * 23 + stage.worldIndex * 1831;
            const random = F.random(seed);
            const below = !!map[tile.tx + ',' + (tile.ty + 1)];
            tops.push({ tile, x, y, below, mark: random(MARKS.length), offset: random(5) * 2 - 4, patch: random(12) });
        }
        return { decks, tops };
    }

    function deck(p, world, end, inlay) {
        const { box, oval, dot, line, shard, rng, lamp, w } = p;
        const rock = LICHEN[world];
        const metal = world === 3 ? frost : brass;
        const face = world === 0 ? bark : rock;
        const cap = world === 0 ? leaves : world === 1 ? frost : rock;
        const edge = CORE[world];
        box(0, 2, w, 7, ink, 2);
        if (world === 0) {
            // A split log with bronze ferrules and overhanging moss.
            for (let x = 0; x < w; x++) {
                for (let j = 0; j < 5; j++) dot(x, 8 + j, bark, 2 + Math.sin(j * 0.8) * 2, rng(8) ? -1 : 0);
            }
            for (let i = 0; i < 4; i++) {
                const x = 1 + rng(w - 3);
                let a = x;
                const tip = 12 + rng(9);
                for (let y = 8; y < tip; y++) {
                    if (y % 3 === 0) a += rng(3) - 1;
                    dot(a, y, leaves, 3, -1);
                    if (y % 2 === 0) oval(a + (y % 4 ? 1 : -1), y, 1, 1, leaves, 3);
                }
            }
        } else if (world === 1 || world === 3) {
            for (let x = 2; x < w; x += 2 + rng(5)) {
                shard(x, 7, 2 + rng(3), 5 + rng(10), rng(5) - 2, rock, 3, -1);
            }
            shard(12, 7, 4, 9 + rng(5), 1, world === 1 ? amethyst : frost, 4);
        } else if (world === 4) {
            box(1, 7, w - 2, 6, iron, 2, -1);
            for (let x = 2; x < w; x += 4) {
                box(x, 9, 2, 3, ink, 1);
                line(x, 9, x, 11, 0xed612b);
            }
            box(0, 12, w, 2, brass, 3);
        } else {
            box(0, 8, w, 2, brass, 2);
            for (let x = 0; x < w; x++) {
                const d = Math.abs(x - 11.5);
                const n = Math.round((world === 5 ? 7 : 5) - d / 2);
                for (let y = 0; y < n; y++) dot(x, y + 9, world === 5 ? ivory : sand, 3, -1);
                dot(x, 9 + n, metal, 4);
            }
        }
        // The collision line is row zero. Bands run across the joints.
        box(0, 0, w, 8, face, 3);
        for (let i = 0; i < 10; i++) {
            const x = rng(w);
            line(x, 2 + rng(5), x + 3 + rng(7), 3 + rng(4), face, 3, rng(2) - 1);
        }
        for (let x = 0; x < w; x++) {
            dot(x, 0, cap[5 + rng(2)]);
            dot(x, 1, cap, 5, 1);
            dot(x, 2, cap, 4);
            dot(x, 7, metal, 4, -1);
            if (world === 0 && rng(5) === 0) line(x, 1, x - 1, 2 + rng(3), cap, 6);
        }
        for (const x of [1, w - 2]) {
            if (x === 1 ? !(end & 1) : !(end & 2)) continue;
            box(x - 1, 1, 3, 10, metal, 5);
            dot(x, 4, ink, 2);
            dot(x, 5, brass[5]);
        }
        if (!inlay) {
            line(5, 4, w - 5, 4, face, 3, 1);
            for (const x of [6, 17]) {
                dot(x, 4, metal[4]);
                dot(x, 5, metal[1]);
            }
            return;
        }
        for (let j = -3; j <= 3; j++) {
            const n = 3 - Math.abs(j);
            box(12 - n, 5 + j, 2 * n + 1, metal, 5);
            if (n) box(13 - n, 5 + j, 2 * n - 1, ink, 3);
        }
        box(12, 4, 1, 3, edge, 6);
        lamp(12, 5, 5, (edge >> 1) & 0x7f7f7f);
    }

    function growth(p, world) {
        const { h, w, rng, line, dot, shard, oval } = p;
        const y = h - 1, mat = LICHEN[world];
        const density = 3 + rng(6);
        for (let j = 0; j < density; j++) {
            const x = 2 + rng(w - 4);
            const len = 2 + rng(6);
            const lean = rng(7) - 3;
            if (world === 1 || world === 3) {
                shard(x, y, 1 + rng(2), -len, lean, mat, 3);
            } else if (world === 4) {
                oval(x, y, rng(3) + 1, 1 + rng(2), iron, 1);
                if (rng(3) === 0) dot(x, y - 2, 0xff7235);
            } else {
                const grass = world === 5 ? leaves : mat;
                line(x, y, x + lean, y - len, grass, 2);
                line(x + 1, y, x + lean, y - len, grass, 3);
                if (rng(5) === 0) {
                    const petal = [0x8be8d5, 0, 0xffb255, 0, 0, 0xffaebf][world];
                    oval(x + lean, y - len, 1, 1, petal, 4);
                    dot(x + lean, y - len, 0xfff9c4);
                }
            }
        }
    }

    // Rune incisions are actual grooves. Relight their inlay on a second pass.
    function carving(p, index) {
        const { line } = p;
        for (const [a, b, x, y] of MARKS[index]) {
            line(a + 5, b + 8, x + 5, y + 8, brass, 2, -2);
            line(a + 6, b + 7, x + 6, y + 7, ink, 2);
            line(a + 5, b + 7, x + 5, y + 7, ink, 1);
        }
    }

    // The shafts narrow at the head of the actual lift zone. Swept fins read as
    // an upward current even when time is held at zero for reduced motion.
    function updraft(g, zone, sim, v) {
        const { x, y, w } = zone;
        const h = Math.min(zone.h, sim.stage.groundY + sim.stage.tileSize - y);
        const t = F.clock(sim, v);
        g.save();
        g.translate(x, y);
        const air = g.createLinearGradient(0, 0, 0, h);
        air.addColorStop(0, '#9defff00');
        air.addColorStop(0.35, '#9defff1a');
        air.addColorStop(0.82, '#aaffff2d');
        air.addColorStop(1, '#acdcff00');
        g.fillStyle = air;
        for (let i = 0; i < 5; i++) {
            const a = w * (0.1 + 0.2 * i);
            const lift = a + 8 * F.wind(x + i * 36, t);
            g.beginPath();
            g.moveTo(a - w * 0.1, h);
            g.lineTo(lift - 4, 0);
            g.lineTo(lift + 5, 0);
            g.lineTo(a + w * 0.1, h);
            g.fill();
        }
        for (let i = 0; i < 21; i++) {
            const fin = !(i % 3);
            const u = (0.38197 * i + t * (0.37 + i % 4 * 0.076)) % 1;
            const dx = 6 * Math.sin(i + 8 * u);
            const px = Math.round(14 + (i * 37 % (w - 28)) + dx);
            const py = Math.round((h - 36) * (1 - u)) + 2;
            const k = Math.sin(Math.PI * u);
            for (let j = 0; j < 5; j++) {
                g.globalAlpha = k * (1 - j / 5) * (fin ? 0.78 : 0.48);
                g.fillStyle = j ? '#a4f6ff' : '#f0ffff';
                g.fillRect(px + Math.round(dx * j * 0.11), py + j * 6, 2, 6);
            }
            if (!fin) continue;
            g.globalAlpha = k * 0.88;
            g.fillStyle = '#e5ffff';
            for (let j = 1; j <= 4; j++) {
                g.fillRect(px - 2 * j, py + j * 2, 2, 3);
                g.fillRect(px + 2 * j, py + j * 2, 2, 3);
            }
        }
        g.restore();
    }

    function create(h) {
        const g = h.ctx;
        const cache = F.cache(g);
        let stage = null;
        let surfaces = null;
        const waves = [];
        function prepare(s) {
            if (stage === s) return;
            if (s.worldIndex !== stage?.worldIndex) cache.clear();
            stage = s;
            surfaces = indexStage(stage);
            waves.length = 0;
        }

        function onEvent(e, sim) {
            if (sim.interior || sim.encounter || !['land', 'slam_land', 'resonance_complete', 'checkpoint'].includes(e.type)) return;
            if (e.type === 'land' && e.detail?.slam) return;
            prepare(sim.stage);
            const big = e.type !== 'land';
            waves.push({ x: sim.player.x, y: sim.player.y, age: sim.elapsed, big });
            if (waves.length > 4) waves.shift();
        }
        function strength(p, x, y, time, steady) {
            const dx = x - p.x, dy = Math.abs(y - p.y);
            const k = Math.max(0, 1 - (dx / 122) ** 2 - (dy / 96) ** 2);
            let value = k * k;
            if (steady) return value;
            for (const wave of waves) {
                const f = (time - wave.age) / (wave.big ? 1.1 : 0.62);
                const d = Math.abs(x - wave.x) + Math.abs(y - wave.y);
                const spread = Math.max(0, 1 - Math.abs(d - f * (wave.big ? 440 : 206)) / 66);
                value = Math.max(value, spread * (1 - f));
            }
            return value;
        }

        function colour(sim) {
            const r = sim.player.rune;
            return (r?.timeLeft > 0 && RUNES[r.kind]) || HUES[sim.stage.worldIndex];
        }

        function illuminate(x, y, radius, hue, k) {
            g.save();
            g.globalCompositeOperation = 'lighter';
            h.drawGlow(x, y, radius, 'rgba(' + hue + ',1)', k);
            g.restore();
        }

        function fireflies(x, y, k, t) {
            g.save();
            g.globalCompositeOperation = 'lighter';
            const breeze = F.wind(x, t);
            for (let i = 0; i < 3; i++) {
                const phase = i * 2.4 + x + t * 1.7;
                const px = Math.round(x + Math.sin(phase) * (12 + k * 22) + 10 * breeze);
                const py = Math.round(y - 12 - i * 5 - (28 + 9 * i) * k - Math.cos(phase * 2) * 5);
                const a = 0.42 + Math.sin(phase * 2) * 0.24;
                h.drawGlow(px, py, 8 + 5 * k, 'rgba(255,195,66,1)', a * 0.6);
                g.globalAlpha = a + 0.21;
                g.fillStyle = '#fff399';
                g.fillRect(px, py, 2, 2);
                if (Math.sin(phase * 6) > 0) g.fillRect(px - 1, py - 1, 4, 1);
            }
            g.restore();
        }

        function drawSurface(sim, v) {
            prepare(sim.stage);
            const world = stage.worldIndex;
            const size = stage.tileSize, t = F.clock(sim, v);
            const hue = colour(sim);
            if (v.reducedMotion) waves.length = 0;
            while (waves.length && sim.elapsed - waves[0].age > 1.1) waves.shift();
            g.save();
            g.imageSmoothingEnabled = false;
            for (const top of surfaces.tops) {
                const { tile, x, y, patch, mark, offset } = top;
                if (tile.broken || x + size < v.sx || x > v.sx + v.viewW || y > v.sy + v.viewH || y + size * 2 < v.sy) continue;
                const cx = x + size / 2;
                const k = strength(sim.player, cx, y, sim.elapsed, v.reducedMotion);
                if ((world === 0 || world === 5) && patch === 3) fireflies(cx, y, v.reducedMotion ? 0 : k, t);
                if (patch < 8) {
                    const tuft = cache.get('grass' + patch, 18, 11, patch * 1349 + 1, p => growth(p, world));
                    if (tuft) {
                        const sway = v.reducedMotion || (world >= 1 && world <= 4) ? 0 : F.wind(cx, t) * 2.5;
                        const push = v.reducedMotion ? 0 : k * Math.sign(cx - sim.player.x) * Math.min(5, Math.abs(sim.player.vx) * 0.02);
                        const a = Math.round(sway + push);
                        g.save();
                        g.translate(cx + offset, y + 2);
                        g.transform(1, 0, -a / 22, 1, 0, 0);
                        g.drawImage(tuft, -18, -22, 36, 22);
                        g.restore();
                    }
                }
                if (sim.player.x >= x && sim.player.x < x + size) {
                    // Draw a single continuous pool under the feet, never a clipped square per tile.
                    const height = Math.abs(sim.player.y - y);
                    if (height < 72) illuminate(sim.player.x, y + 5, 51, hue, (1 - height / 72) * 0.39);
                }
                if (!top.below || k < 0.02) continue;
                const cy = y + size + offset;
                const carve = cache.get('mark' + mark, 12, 15, 11, p => carving(p, mark));
                if (!carve) continue;
                g.globalAlpha = Math.min(1, k * 3);
                g.drawImage(carve, cx - 10, cy - 14, 24, 30);
                g.globalAlpha = 1;
                illuminate(cx, cy, 47, hue, k * 0.72);
                g.save();
                g.globalCompositeOperation = 'lighter';
                g.globalAlpha = Math.min(1, k * 1.35);
                g.fillStyle = 'rgb(' + hue + ')';
                for (const [a, b, c, d] of MARKS[mark]) {
                    const n = Math.max(Math.abs(a - c), Math.abs(b - d));
                    for (let i = 0; i <= n; i++) {
                        const u = Math.round(a + (c - a) * i / n);
                        const q = Math.round(b + (d - b) * i / n);
                        g.fillRect(cx + u * 2, cy + q * 2, 2, 2);
                    }
                }
                g.restore();
            }
            g.restore();
        }

        function drawDeck(p, sim, v) {
            if (sim.stage !== stage || !surfaces.decks.has(p) || !eligible(p, stage.tileSize)) return false;
            const { end, inlay } = surfaces.decks.get(p);
            const seed = ((p.x / stage.tileSize) | 0) & 3;
            const key = (inlay ? 'inlay' : 'deck') + end + seed;
            const cv = cache.get(key, 24, 22, 199 * seed + 17, pen => deck(pen, stage.worldIndex, end, inlay));
            if (!cv) return false;
            const size = stage.tileSize;
            g.save();
            g.imageSmoothingEnabled = false;
            g.drawImage(cv, p.x, p.y, size, 44);
            g.restore();
            const k = strength(sim.player, p.x + size / 2, p.y, sim.elapsed, v.reducedMotion);
            if (k > 0.02) illuminate(p.x + size / 2, p.y + 10, 39, colour(sim), k * 0.52);
            return true;
        }

        // Narrow specular crosses sweep through treasure in order along a jump.
        function glint(item, sim, v, bob) {
            if (item.kind !== 'coin' && item.kind !== 'gem' && item.kind !== 'star') return;
            const coin = item.kind === 'coin';
            const x = item.x, y = item.y + (item.animated ? bob * 0.5 : bob);
            const hue = item.kind === 'gem' ? ['255,58,87', '86,195,255', '67,255,162'][item.gemIndex] : '255,174,39';
            const phase = F.clock(sim, v) * 4.8 - x * 0.012;
            const k = v.reducedMotion ? 0 : Math.max(0, Math.cos(phase)) ** 6;
            if (coin) illuminate(x, y, 23, hue, 0.18 + 0.15 * k);
            if (k < 0.1) return;
            const cx = Math.round(x + 5), cy = Math.round(y - 6);
            const len = Math.ceil(6 * k);
            g.save();
            g.globalCompositeOperation = 'lighter';
            g.globalAlpha = k;
            g.fillStyle = '#fff5c3';
            g.fillRect(cx, cy - len, 1, len * 2 + 1);
            g.fillRect(cx - len, cy, len * 2 + 1, 1);
            g.fillRect(cx - 1, cy - 1, 3, 3);
            g.restore();
        }

        // Let pickup notices rise with a jumping hero, then keep drifting up
        // from their high point. Do not write presentation state into the sim.
        const notices = new WeakMap();
        function pickupPosition(ft, p, v, halfWidth, placed) {
            if (!ft.icon && ft.key !== 'runenpfad.hud_gems' && ft.key !== 'runenpfad.hud_key_on') return ft;
            let pos = notices.get(ft);
            if (!pos) {
                pos = { x: ft.x, y: ft.y, lift: 0 };
                notices.set(ft, pos);
            }
            const gap = halfWidth + 34;
            if (Math.abs(ft.x - p.x) < gap && ft.y - pos.lift < p.y + 32) {
                pos.lift = Math.max(pos.lift, ft.y - p.y + 84);
            }
            const top = v.sy + Math.min(v.viewH * 0.26, 116 / v.zoom);
            pos.y = Math.min(ft.y, Math.max(top, ft.y - pos.lift));
            // A key and gem can share the same platform and pickup tick.
            if (placed) {
                pos.half = halfWidth;
                for (const other of placed) {
                    if (Math.abs(other.x - pos.x) < halfWidth + other.half + 4 && Math.abs(other.y - pos.y) < 22) {
                        const above = other.y - 22;
                        pos.y = above >= v.sy + Math.min(0.21 * v.viewH, 90 / v.zoom) ? above : other.y + 22;
                        pos.lift = Math.max(pos.lift, ft.y - pos.y);
                    }
                }
                placed.push(pos);
            }
            // In short windows the HUD can occupy the space above a jump.
            // Leave the notice beside the hero on the trailing side when it fits.
            if (pos.y > p.y - 78 && pos.y < p.y + 32 && Math.abs(pos.x - p.x) < gap) {
                const left = p.x - v.sx, right = v.viewW - left;
                const room = gap + halfWidth + 4;
                const behind = right < room || (left >= room && !(p.vx < 0));
                pos.x = p.x + (behind ? -gap : gap);
            }
            return pos;
        }

        function dispose() {
            cache.clear();
            surfaces = stage = null;
            waves.length = 0;
        }
        return { drawSurface, drawDeck, glint, pickupPosition, onEvent, dispose };
    }

    root.RunenpfadRuneLight = { create, updraft };
})(typeof window !== 'undefined' ? window : globalThis);
