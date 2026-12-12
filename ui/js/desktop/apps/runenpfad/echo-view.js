/* Distant paintings, terrain cross-sections, and the light cast by the Seventh Echo.
   All positions use the existing camera and collision grid. Rendering never writes to the stage. */
(function (root) {
    'use strict';
    const TAU = Math.PI * 2;
    const pending = new WeakMap();
    const colours = ['#9dffe2', '#d2abff', '#ffbc68', '#8aeaff', '#ff8461', '#fff1aa'];

    function sheet(id) {
        const art = root.RunenpfadArt;
        const atlas = art?.current();
        if (!atlas) return null;
        const key = 'cut-vista-' + id;
        if (atlas.sheets[key]) return atlas.sheets[key].img;
        if (!pending.has(atlas)) pending.set(atlas, new Set());
        const requested = pending.get(atlas);
        if (!requested.has(key)) {
            requested.add(key);
            art.loadSheet(atlas, key);
        }
        return null;
    }

    function glow(g, x, y, radius, colour, opacity) {
        const grad = g.createRadialGradient(x, y, 0, x, y, radius);
        grad.addColorStop(0, colour);
        grad.addColorStop(1, colour + '00');
        g.fillStyle = grad;
        g.globalAlpha = opacity;
        g.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
        g.globalAlpha = 1;
    }

    // One uninterrupted vista along the whole stage. Near trees and ruins travel independently above it.
    function vista(g, biome, cam, w, h, ground, t, alpha) {
        const img = sheet(biome.id);
        if (!img) return false;
        const width = Math.max(w * 1.12, h * 16 / 9);
        const height = width * 9 / 16;
        const x = -(width - w) * (0.32 + 0.6 * Math.min(1, cam / 8000));
        const y = Math.min(h * 0.06, 42) + Math.min(0, (ground - h * 0.78) * 0.13) - (height - h) * 0.07;
        g.save();
        g.globalAlpha = alpha;
        if (y > 0) g.drawImage(img, 0, 0, img.width, 1, x, 0, width, y + 1);
        g.drawImage(img, x, y, width, height);
        // Keep the walkable plane high contrast against the bright horizons.
        const haze = g.createLinearGradient(0, 0, 0, h);
        haze.addColorStop(0, '#0b132b44');
        haze.addColorStop(0.31, '#10132706');
        haze.addColorStop(0.78, '#1113279d');
        haze.addColorStop(1, '#0b0d1ee8');
        g.fillStyle = haze;
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'lighter';
        const colour = biome.light.color;
        // Narrow drifting shafts and suspended dust. Reduced motion supplies a stationary time.
        for (let i = 0; i < 7; i++) {
            const u = ((i * 0.163 + 1 - (cam * 0.00006) % 1 + 0.014 * Math.sin(t * 0.25 + i)) % 1.2) * w;
            const beam = g.createLinearGradient(u, 0, u - h * 0.36, h * 0.78);
            beam.addColorStop(0, colour);
            beam.addColorStop(1, colour + '00');
            g.fillStyle = beam;
            g.globalAlpha = alpha * (0.042 + Math.sin(i * 19 + t * 0.42) * 0.018);
            g.beginPath();
            g.moveTo(u, 0);
            g.lineTo(u + 10 + (i % 3) * 22, 0);
            g.lineTo(u - h * 0.25, h * 0.78);
            g.lineTo(u - h * 0.4, h * 0.78);
            g.fill();
        }
        for (let i = 0; i < Math.min(52, w / 20); i++) {
            const px = ((i * 137 + Math.sin(i + 0.5 * t) * 22 - cam * (0.17 + i % 4 * 0.1)) % w + w) % w;
            const py = (((i * 73 - t * (7 + i % 9)) % h + h) % h) * 0.78;
            const k = Math.max(0, Math.sin(i * 17 + 1.6 * t)) * alpha;
            if (k < 0.04) continue;
            glow(g, px, py, 5 + i % 5, colour, 0.23 * k);
            g.globalAlpha = k;
            g.fillStyle = '#fff9d6';
            g.fillRect(px, py, 2, 2);
            if (!(i % 4)) g.fillRect(px + 0.5, py - 2, 1, 6);
        }
        g.restore();
        return true;
    }

    // Each strip covers sixteen tiles. Mirror alternate repeats to join the same rock at both edges.
    // The lip offset trims off empty pixels above the painted walkable surface.
    const strips = [[27, 204], [258, 207], [492, 219], [3, 228], [241, 223], [494, 220]];
    function terrain(g, stage) {
        const world = stage.worldIndex;
        const image = sheet(world < 3 ? 'strata-wild' : 'strata-high');
        if (!image || !strips[world]) return null;
        const [start, height] = strips[world];
        const tile = stage.tileSize;
        const map = stage.solidMap;
        return function paint(tx, ty, x, y) {
            // Preserve the grass lip. Spread the rock face over the full depth of raised ledges.
            let sy = start, slice = height / 3;
            if (map[tx + ',' + (ty - 1)]) {
                let top = ty - 1, bottom = ty;
                while (map[tx + ',' + (top - 1)]) top--;
                while (map[tx + ',' + (bottom + 1)]) bottom++;
                slice = 2 * height / 3 / Math.max(2, bottom - top);
                sy += height / 3 + (ty - top - 1) * slice;
            }
            const reverse = !!(tx & 16);
            const sx = (reverse ? 15 - (tx & 15) : (tx & 15)) * 80;
            if (reverse) { g.save(); g.translate(x + tile + 1, y); g.scale(-1, 1); }
            g.drawImage(image, sx, sy, 80, slice, reverse ? 0 : x, reverse ? 0 : y, tile + 1, tile + 1);
            if (reverse) g.restore();
        };
    }

    function gem(g, x, y, r, colour) {
        g.beginPath();
        g.moveTo(x, y - r);
        g.lineTo(x + r * 0.63, y);
        g.lineTo(x, y + r);
        g.lineTo(x - r * 0.63, y);
        g.closePath();
        g.fillStyle = colour;
        g.fill();
        g.stroke();
    }

    function arc(g, r, a, b, colour, width) {
        g.strokeStyle = colour;
        g.lineWidth = width;
        g.beginPath();
        g.arc(0, 0, r, a, b);
        g.stroke();
    }

    // Brass astrolabe with one inset per recovered memory. Its centre mirrors the last ending.
    function astrolabe(g, x, y, t, count, colour) {
        g.save();
        g.translate(x, y + Math.sin(t * 1.7) * 3);
        glow(g, 0, 0, 81, colour, 0.48);
        const glass = g.createRadialGradient(-4, -5, 0, 0, 0, 33);
        glass.addColorStop(0, '#254773');
        glass.addColorStop(0.7, '#11182e');
        glass.addColorStop(1, '#4ddad9');
        g.fillStyle = glass;
        g.beginPath(); g.arc(0, 0, 32, 0, TAU); g.fill();
        arc(g, 35, 0, TAU, '#241328', 7);
        arc(g, 36, 0, TAU, '#ba8045', 3);
        arc(g, 33, 0, TAU, '#ffe4a2', 1.6);
        arc(g, 27, 0, TAU, colour, 0.8);
        for (let i = 0; i < 36; i++) {
            const a = i * TAU / 36 - 0.18 * t;
            arc(g, 24, a, a + 0.065, '#e1c287', i % 3 ? 1 : 3);
        }
        for (let i = 0; i < 6; i++) {
            g.save();
            g.rotate(i * TAU / 6);
            arc(g, 41, -1.95, -1.19, '#dbad61', 1.3);
            g.lineWidth = 2;
            g.strokeStyle = '#462e2b';
            gem(g, 0, -37, 10, '#ffd684');
            g.lineWidth = 1;
            gem(g, 0, -37, 6, i < count ? '#ffec9b' : '#2d4455');
            g.restore();
        }
        g.globalCompositeOperation = 'lighter';
        glow(g, 0, 0, 28, colour, 0.65);
        g.strokeStyle = colour;
        g.lineWidth = 1.8;
        gem(g, 0, 0, 16, '#173043');
        gem(g, 0, 0, 9 + Math.cos(t * 3), '#faffff');
        for (let i = 0; i < 15; i++) {
            const a = i * 2.4 + t * 0.64;
            const r = 43 + (i * 7) % 27;
            g.globalAlpha = 0.5 + 0.48 * Math.cos(i * 17 + t * 2);
            g.fillStyle = colour;
            g.fillRect(Math.cos(a) * r, Math.sin(a) * r, 2, 2);
        }
        g.restore();
    }

    function comet(g, sim, t, reduced) {
        const r = sim.echoRace;
        if (!r || r.finished) return;
        const target = sim.stage.checkpoints[0];
        const f = 1 - (r.deadline - sim.elapsed) / r.duration;
        const x = r.start + (target.x - r.start) * f;
        const y = target.y - 149 - 53 * Math.sin(Math.PI * f) + 10 * Math.sin(t * 3);
        g.save();
        if (!reduced) {
            for (let i = 1; i < 19; i++) {
                const dy = Math.sin(i * 0.37 - t * 5) * (2 + i * 0.41);
                glow(g, x - i * 5, y + dy, 19 - i * 0.7, '#ff863d', 0.45 - i * 0.022);
                g.fillStyle = '#ffdb83';
                g.fillRect(x - i * 6, y + dy * 2, 2, 2);
            }
        }
        glow(g, x, y, 42, '#ffc14c', 0.85);
        g.lineWidth = 2; g.strokeStyle = '#ffbb61';
        gem(g, x, y, 15, '#fffacc');
        g.restore();
    }

    function create(g) {
        const bursts = [];
        const ribbon = [];
        let last = null;
        const E = root.RunenpfadEcho;
        function reset() { bursts.length = ribbon.length = 0; last = null; }
        function onEvent(e, sim) {
            if (sim.interior || sim.encounter || !['pickup_gem', 'pickup_key', 'enemy_kill', 'boss_defeat',
                'checkpoint', 'echo_gift', 'echo_win', 'resonance_complete', 'slam_land', 'stomp', 'rune_pickup', 'blink'].includes(e.type)) return;
            const d = e.detail || {};
            const gold = /key|checkpoint|boss|resonance|echo_win/.test(e.type) || d.kind === 'gold';
            const x = d.x ?? sim.player.x;
            const y = d.y ?? sim.player.y - 24;
            bursts.push({ x, y, age: 0, colour: gold ? '#ffe393' : '#8efbff', large: gold || e.type === 'echo_gift' });
            if (bursts.length > 10) bursts.shift();
        }
        function draw(sim, v) {
            if (last !== sim.stage) { reset(); last = sim.stage; }
            const p = sim.player;
            const s = sim.stage.spawn;
            const t = v.reducedMotion ? 0 : v.nowSec;
            const count = sim.mode === 'campaign' && sim.levelId ? E.progress(sim) : 0;
            const colour = count === E.FREE ? '#ffda87' : '#74f6ff';
            if (sim.mode === 'campaign' && sim.levelId && s.x + 145 > v.sx) {
                astrolabe(g, s.x + 56, s.y - 162, t, count, colour);
            }
            g.save();
            g.globalCompositeOperation = 'lighter';
            if (count === E.STAY) {
                const px = p.x - p.facing * 28 + Math.cos(t * 1.9) * 4;
                const py = p.y - 63 + Math.sin(t * 2.5) * 6;
                glow(g, px, py, 23, colour, 0.61);
                g.strokeStyle = '#e6ffff';
                gem(g, px, py, 5, colour);
            }
            comet(g, sim, t, v.reducedMotion);
            if (v.reducedMotion) { bursts.length = ribbon.length = 0; g.restore(); return; }
            const hue = colours[sim.stage.worldIndex] || colour;
            // Keep a short tapering path of actual player positions, never bridge a teleport.
            if (ribbon.length && Math.abs(ribbon[0].x - p.x) > 160) ribbon.length = 0;
            if (Math.abs(p.vy) > 160 || p.dashTimer > 0 || p.blinkTimer > 0 || p.swing) {
                ribbon.unshift({ x: p.x, y: p.y - 24, age: 0 });
            }
            for (let i = ribbon.length - 1; i >= 0; i--) {
                const a = ribbon[i];
                a.age += v.dt;
                if (a.age >= 0.22 || i >= 18) { ribbon.pop(); continue; }
                if (!i) continue;
                const b = ribbon[i - 1];
                const k = 1 - a.age / 0.22;
                g.strokeStyle = hue;
                g.lineWidth = 5 * k;
                g.globalAlpha = k * 0.45;
                g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
                g.fillStyle = '#fffaca';
                g.fillRect(a.x + 7 * Math.sin(i + t), a.y - 4, 2, 2);
            }
            g.globalAlpha = 1;
            for (let i = bursts.length - 1; i >= 0; i--) {
                const b = bursts[i];
                b.age += v.dt;
                const k = b.age / (b.large ? 0.9 : 0.48);
                if (k >= 1) { bursts.splice(i, 1); continue; }
                const r = (b.large ? 99 : 55) * (1 - (1 - k) ** 3);
                g.save();
                g.translate(b.x, b.y);
                glow(g, 0, 0, r + 18, b.colour, (1 - k) * 0.31);
                g.globalAlpha = (1 - k) ** 1.5;
                arc(g, r * 0.82, 0, TAU, b.colour, 2.4);
                for (let j = 0; j < 12; j++) {
                    g.rotate(TAU / 12);
                    arc(g, r, k, k + 0.26, '#fff4bd', 1.2);
                    gem(g, 0, -r * (1.1 + (j % 3) * 0.14), 5 - 4 * k, b.colour);
                }
                g.restore();
            }
            g.restore();
        }
        return { onEvent, draw };
    }

    root.RunenpfadEchoView = { create, terrain, vista, astrolabe, sheet };
})(typeof window !== 'undefined' ? window : globalThis);
