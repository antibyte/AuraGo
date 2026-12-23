// Generative covers: every Kaggle resource gets its own picture, drawn locally from its reference.
// Each resource type has its own visual grammar: datasets = value matrix, models = layered network,
// notebooks = ridge plot, competitions = contour map with a summit, benchmarks = polar bars,
// forums = conversation rows. No image is loaded from the network. The palettes live only in this artwork.
(function () {
    'use strict';

    const PALETTES = [
        ['#06222f', '#0b4a63', '#4cc9f0', '#ffe08a'], // current
        ['#0a2a26', '#14564a', '#6fe0bf', '#ffb86b'], // lagoon
        ['#2a130f', '#6a2a1a', '#ff9a6b', '#ffe3a8'], // ember
        ['#17240f', '#3a5522', '#b5dd74', '#fff0a6'], // moss
        ['#27101f', '#5d2142', '#f58fb4', '#ffd6a0'], // beet
        ['#151b22', '#34465a', '#b4c8dd', '#ff8a5c'], // slate
        ['#2a2110', '#6b5120', '#f2cb78', '#8fe0d0'], // sand
        ['#0c1f3a', '#1b4a86', '#86b8ff', '#ffcf70']  // harbour
    ];

    // FNV-1a.
    function hash(text) {
        let value = 2166136261;
        for (let index = 0; index < text.length; index++) {
            value ^= text.charCodeAt(index);
            value = Math.imul(value, 16777619);
        }
        return value >>> 0;
    }

    // mulberry32.
    function random(seed) {
        let state = seed >>> 0;
        return () => {
            state = (state + 0x6D2B79F5) >>> 0;
            let value = state;
            value = Math.imul(value ^ (value >>> 15), value | 1);
            value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
            return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
        };
    }

    // Smooth value noise on a small lattice, enough for calm shapes.
    function field(rnd, size) {
        const grid = Array.from({ length: (size + 1) * (size + 1) }, rnd);
        const ease = t => t * t * (3 - 2 * t);
        const at = (column, row) => grid[row * (size + 1) + column];
        const clamp = value => Math.max(0, Math.min(size - 1e-6, value * size));
        return (x, y) => {
            const fx = clamp(x);
            const fy = clamp(y);
            const column = Math.floor(fx);
            const row = Math.floor(fy);
            const tx = ease(fx - column);
            const ty = ease(fy - row);
            const top = at(column, row) * (1 - tx) + at(column + 1, row) * tx;
            const bottom = at(column, row + 1) * (1 - tx) + at(column + 1, row + 1) * tx;
            return top * (1 - ty) + bottom * ty;
        };
    }

    const alpha = (hex, opacity) => hex + Math.round(Math.max(0, Math.min(1, opacity)) * 255).toString(16).padStart(2, '0');

    function disc(g, x, y, radius, color) {
        g.fillStyle = color;
        g.beginPath();
        g.arc(x, y, radius, 0, 7);
        g.fill();
    }

    function box(g, x, y, width, height, radius) {
        g.beginPath();
        g.roundRect(x, y, width, height, radius);
        g.fill();
    }

    function datasets(g, w, h, rnd, palette) {
        const step = Math.max(9, Math.round(h / 11));
        const coarse = field(rnd, 4);
        const fine = field(rnd, 9);
        const hot = Math.floor(rnd() * 5) + 3;
        for (let y = step / 2; y < h + step; y += step) {
            for (let x = step / 2, column = 0; x < w + step; x += step, column++) {
                const value = coarse(x / w, y / h) * 0.7 + fine(x / w, y / h) * 0.3;
                const side = step * (0.12 + 0.78 * Math.max(0, value - 0.2));
                g.fillStyle = alpha(column % 13 === hot && value > 0.42 ? palette[3] : palette[2], 0.18 + value * 0.8);
                box(g, x - side / 2, y - side / 2, side, side, side * 0.22);
            }
        }
    }

    function networkLink(g, from, to, value, palette) {
        const strong = value > 0.9;
        const middle = (from.x + to.x) / 2;
        g.strokeStyle = alpha(strong ? palette[3] : palette[2], strong ? 0.75 : 0.08 + value * 0.3);
        g.lineWidth = strong ? 1.6 : 0.9;
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.bezierCurveTo(middle, from.y, middle, to.y, to.x, to.y);
        g.stroke();
    }

    function models(g, w, h, rnd, palette) {
        const count = 5 + Math.floor(rnd() * 2);
        const layers = [];
        for (let layer = 0; layer < count; layer++) {
            const size = 3 + Math.floor(rnd() * 5);
            layers.push(Array.from({ length: size }, (_, node) => ({
                x: w * (0.06 + 0.88 * layer / (count - 1)),
                y: h * (0.5 + (node - (size - 1) / 2) * 0.86 / 7 * (1 + rnd() * 0.05)),
                weight: rnd()
            })));
        }
        for (let layer = 0; layer < count - 1; layer++) {
            for (const from of layers[layer]) {
                for (const to of layers[layer + 1]) networkLink(g, from, to, rnd(), palette);
            }
        }
        for (const node of layers.flat()) {
            const radius = h * (0.022 + node.weight * 0.026);
            disc(g, node.x, node.y, radius + 2.5, palette[0]);
            disc(g, node.x, node.y, radius, node.weight > 0.86 ? palette[3] : palette[2]);
        }
    }

    function notebooks(g, w, h, rnd, palette) {
        const rows = 9;
        const fine = field(rnd, 14);
        const broad = field(rnd, 5);
        const accent = 2 + Math.floor(rnd() * 5);
        for (let row = 0; row < rows; row++) {
            const base = h * (0.34 + row * 0.082);
            const amplitude = h * 0.42;
            g.beginPath();
            g.moveTo(-2, base);
            for (let x = 0; x <= w; x += 3) {
                const u = x / w;
                const bell = Math.exp(-Math.pow((u - 0.5) * 2.5, 2));
                g.lineTo(x, base - amplitude * bell * Math.pow(broad(u, row / rows), 1.7) * (0.55 + fine(u, row / rows) * 0.75));
            }
            g.lineTo(w + 2, base);
            g.lineTo(w + 2, h + 4);
            g.lineTo(-2, h + 4);
            g.closePath();
            g.fillStyle = alpha(palette[0], 0.9);
            g.fill();
            g.strokeStyle = alpha(row === accent ? palette[3] : palette[2], 0.45 + row * 0.055);
            g.lineWidth = row === accent ? 2 : 1.3;
            g.stroke();
        }
    }

    // One contour level by marching squares.
    function contour(g, w, h, height, level, step) {
        g.beginPath();
        for (let y = 0; y < h; y += step) {
            for (let x = 0; x < w; x += step) {
                const a = height(x, y);
                const b = height(x + step, y);
                const c = height(x + step, y + step);
                const d = height(x, y + step);
                const points = [];
                if ((a > level) !== (b > level)) points.push([x + step * (level - a) / (b - a), y]);
                if ((b > level) !== (c > level)) points.push([x + step, y + step * (level - b) / (c - b)]);
                if ((d > level) !== (c > level)) points.push([x + step * (level - d) / (c - d), y + step]);
                if ((a > level) !== (d > level)) points.push([x, y + step * (level - a) / (d - a)]);
                if (points.length >= 2) {
                    g.moveTo(...points[0]);
                    g.lineTo(...points[1]);
                }
            }
        }
        g.stroke();
    }

    function competitions(g, w, h, rnd, palette, at) {
        const noise = field(rnd, 4);
        const rx = rnd();
        const ry = rnd();
        const px = at ? at[0] : 0.58 + rx * 0.24;
        const py = at ? at[1] : 0.36 + ry * 0.16;
        const height = (x, y) => {
            const dx = (x / w - px) * 1.5;
            const dy = (y / h - py) * 0.95;
            return noise(x / w, y / h) * 0.46 + Math.exp(-(dx * dx + dy * dy) * 6.5) * 0.92;
        };
        for (let level = 0.16, index = 0; level < 1.3; level += 0.088, index++) {
            g.strokeStyle = alpha(palette[2], 0.2 + Math.min(0.7, level * 0.55));
            g.lineWidth = index % 4 === 0 ? 1.7 : 0.95;
            contour(g, w, h, height, level, 4);
        }
        const fx = px * w;
        const fy = py * h;
        g.strokeStyle = palette[3];
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(fx, fy);
        g.lineTo(fx, fy - h * 0.2);
        g.stroke();
        g.fillStyle = palette[3];
        g.beginPath();
        g.moveTo(fx, fy - h * 0.2);
        g.lineTo(fx + h * 0.15, fy - h * 0.15);
        g.lineTo(fx, fy - h * 0.1);
        g.closePath();
        g.fill();
        disc(g, fx, fy, 3, palette[3]);
    }

    function benchmarks(g, w, h, rnd, palette) {
        const cx = w * 0.68;
        const cy = h * 0.56;
        const count = 30;
        const inner = h * 0.17;
        for (let index = 0; index < count; index++) {
            const angle = index / count * Math.PI * 2 - Math.PI / 2;
            const value = 0.2 + rnd() * 0.8;
            const outer = inner + value * h * 0.5;
            g.strokeStyle = alpha(index % 9 === 0 ? palette[3] : palette[2], 0.35 + value * 0.6);
            g.lineWidth = Math.max(3, h * 0.036);
            g.lineCap = 'round';
            g.beginPath();
            g.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
            g.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
            g.stroke();
        }
        g.strokeStyle = alpha(palette[2], 0.28);
        g.lineWidth = 1;
        for (const radius of [0.34, 0.5, 0.66]) {
            g.beginPath();
            g.arc(cx, cy, h * radius, 0, 7);
            g.stroke();
        }
    }

    function forums(g, w, h, rnd, palette) {
        const rowHeight = h / 6.4;
        let depth = 0;
        for (let y = rowHeight * 0.5, index = 0; y < h; y += rowHeight, index++) {
            depth = index === 0 ? 0 : Math.max(0, Math.min(3, depth + (rnd() > 0.55 ? 1 : rnd() > 0.5 ? -1 : 0)));
            const x = w * 0.08 + depth * h * 0.17;
            const length = w * (0.25 + rnd() * 0.42);
            const own = index % 4 === 2;
            const color = alpha(own ? palette[3] : palette[2], own ? 0.9 : 0.35 + rnd() * 0.45);
            disc(g, x, y + rowHeight * 0.26, rowHeight * 0.25, color);
            g.globalAlpha = 0.75;
            box(g, x + rowHeight * 0.5, y, length, rowHeight * 0.52, rowHeight * 0.18);
            g.globalAlpha = 1;
        }
    }

    const DRAW = { datasets, models, notebooks, competitions, benchmarks, forums };

    function paint(canvas, kind, seed, at) {
        const width = canvas.clientWidth || 320;
        const height = canvas.clientHeight || 140;
        const scale = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const g = canvas.getContext('2d');
        const key = hash(kind + ':' + seed);
        const palette = PALETTES[key % PALETTES.length];
        const rnd = random(key);
        g.scale(scale, scale);
        const sky = g.createLinearGradient(0, 0, width * 0.35, height);
        sky.addColorStop(0, palette[1]);
        sky.addColorStop(1, palette[0]);
        g.fillStyle = sky;
        g.fillRect(0, 0, width, height);
        const glow = g.createRadialGradient(width * (0.3 + rnd() * 0.5), height * 0.1, 0, width * 0.5, height * 0.2, width * 0.6);
        glow.addColorStop(0, alpha(palette[2], 0.22));
        glow.addColorStop(1, alpha(palette[2], 0));
        g.fillStyle = glow;
        g.fillRect(0, 0, width, height);
        (DRAW[kind] || datasets)(g, width, height, rnd, palette, at);
        return palette;
    }

    window.KaggleCovers = { paint, PALETTES, hash };
})();
