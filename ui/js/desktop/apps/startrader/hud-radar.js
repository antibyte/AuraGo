/* StarTrader hud-radar: the round radar scope of the flight HUD (role shapes, stance colours, rim markers). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SHAPES = { trader: 'square', police: 'diamond', pirate: 'triangle', navy: 'hexagon', hunter: 'cross', civ: 'circle', player: 'chevron' };
    const STANCE = { hostile: '#ff5b45', neutral: '#ffcf6e', friendly: '#64e0a0' };
    const RANGE = 4000;
    const SIZE = 168;

    function shape(c, kind, x, y, s) {
        c.beginPath();
        switch (kind) {
        case 'square':
            c.rect(x - s * 0.8, y - s * 0.8, s * 1.6, s * 1.6);
            break;
        case 'diamond':
            c.moveTo(x, y - s * 1.2);
            c.lineTo(x + s, y);
            c.lineTo(x, y + s * 1.2);
            c.lineTo(x - s, y);
            c.closePath();
            break;
        case 'triangle':
            c.moveTo(x, y - s * 1.1);
            c.lineTo(x + s, y + s * 0.8);
            c.lineTo(x - s, y + s * 0.8);
            c.closePath();
            break;
        case 'hexagon':
            for (let k = 0; k < 6; k++) {
                const a = k * Math.PI / 3;
                const px = x + Math.cos(a) * s;
                const py = y + Math.sin(a) * s;
                if (k === 0) c.moveTo(px, py);
                else c.lineTo(px, py);
            }
            c.closePath();
            break;
        case 'cross':
            c.moveTo(x - s, y);
            c.lineTo(x + s, y);
            c.moveTo(x, y - s);
            c.lineTo(x, y + s);
            break;
        default:
            c.arc(x, y, s * 0.85, 0, Math.PI * 2);
        }
    }

    function draw(canvas, sim, p, tgt, viewKind) {
        const c = canvas.getContext('2d');
        if (!c) return null;
        const S = SIZE;
        const C = S / 2;
        const R = C - 5;
        const scale = R / RANGE;
        const north = viewKind !== '3d';
        const h = p.heading || 0;
        const a = north ? 0 : Math.PI / 2 - h;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const map = (x, y) => {
            const dx = x - p.x;
            const dy = y - p.y;
            return [dx * ca - dy * sa, dx * sa + dy * ca];
        };
        c.setTransform(canvas.width / S, 0, 0, canvas.height / S, 0, 0);
        c.clearRect(0, 0, S, S);
        c.beginPath();
        c.arc(C, C, R + 3, 0, Math.PI * 2);
        c.fillStyle = 'rgba(8,10,24,0.94)';
        c.fill();
        c.save();
        c.beginPath();
        c.arc(C, C, R, 0, Math.PI * 2);
        c.clip();
        c.strokeStyle = 'rgba(255,179,71,0.22)';
        c.lineWidth = 1;
        c.beginPath();
        [1 / 3, 2 / 3].forEach((f) => {
            c.moveTo(C + R * f, C);
            c.arc(C, C, R * f, 0, Math.PI * 2);
        });
        c.moveTo(C - R, C);
        c.lineTo(C + R, C);
        c.moveTo(C, C - R);
        c.lineTo(C, C + R);
        c.stroke();
        // bodies: rings, so planets show their true size
        c.strokeStyle = '#8a97b8';
        for (let i = 0; i < sim.bodies.length; i++) {
            const b = sim.bodies[i];
            const m = map(b.x, b.y);
            const rr = Math.max(2, (b.r || 0) * scale);
            const px = C + m[0] * scale;
            const py = C - m[1] * scale;
            if (Math.hypot(px - C, py - C) > R + rr) continue;
            c.beginPath();
            c.arc(px, py, rr, 0, Math.PI * 2);
            c.stroke();
        }
        // an ion storm (point of interest): a dashed violet ring at its true size
        const storm = sim.pois && sim.pois.storm;
        if (storm) {
            const sm = map(storm.x, storm.y);
            const sx = C + sm[0] * scale;
            const sy = C - sm[1] * scale;
            const sr = storm.r * scale;
            if (Math.hypot(sx - C, sy - C) <= R + sr) {
                c.save();
                c.strokeStyle = 'rgba(190,140,255,0.8)';
                c.setLineDash([4, 3]);
                c.beginPath();
                c.arc(sx, sy, Math.max(3, sr), 0, Math.PI * 2);
                c.stroke();
                c.restore();
            }
        }
        c.restore();
        let plotted = 0;
        let rim = 0;
        const rimMark = (m, color, size) => {
            const ang = Math.atan2(-m[1], m[0]);
            const x = C + Math.cos(ang) * (R - 2);
            const y = C + Math.sin(ang) * (R - 2);
            c.beginPath();
            c.moveTo(x + Math.cos(ang) * size, y + Math.sin(ang) * size);
            c.lineTo(x + Math.cos(ang + 2.5) * size, y + Math.sin(ang + 2.5) * size);
            c.lineTo(x + Math.cos(ang - 2.5) * size, y + Math.sin(ang - 2.5) * size);
            c.closePath();
            c.fillStyle = color;
            c.fill();
            rim++;
        };
        for (let i = 0; i < sim.pods.length; i++) {
            const m = map(sim.pods[i].x, sim.pods[i].y);
            const px = C + m[0] * scale;
            const py = C - m[1] * scale;
            if (Math.hypot(px - C, py - C) > R) continue;
            c.fillStyle = '#c9b8ff';
            c.fillRect(px - 1.5, py - 1.5, 3, 3);
        }
        // a crowd of ships in the middle of the scope gets smaller marks, so it does not melt into one bar
        let nearCount = 0;
        for (let i = 0; i < sim.ents.length; i++) {
            const q = sim.ents[i];
            if (q.id !== sim.playerId && Math.hypot(q.x - p.x, q.y - p.y) * scale < 14) nearCount++;
        }
        const blipSize = nearCount > 8 ? 2.0 : nearCount > 3 ? 2.6 : 3.6;
        for (let i = 0; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.id === sim.playerId || e.cloaked) continue;
            const color = STANCE[e.stance] || STANCE.neutral;
            const m = map(e.x, e.y);
            const px = C + m[0] * scale;
            const py = C - m[1] * scale;
            plotted++;
            if (Math.hypot(px - C, py - C) > R) {
                rimMark(m, color, 4);
                continue;
            }
            shape(c, SHAPES[e.role] || 'circle', px, py, blipSize);
            if (e.disabled) {
                c.strokeStyle = color;
                c.lineWidth = 1.2;
                c.stroke();
            } else {
                c.fillStyle = color;
                c.fill();
                c.strokeStyle = color;
                c.lineWidth = 1;
                c.stroke();
            }
            if (tgt && e.id === tgt.id) {
                c.strokeStyle = '#ffffff';
                c.lineWidth = 1;
                c.beginPath();
                [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((k) => {
                    c.moveTo(px + k[0] * 8, py + k[1] * 4);
                    c.lineTo(px + k[0] * 8, py + k[1] * 8);
                    c.lineTo(px + k[0] * 4, py + k[1] * 8);
                });
                c.stroke();
            }
        }
        const nv = sim.nav;
        if (nv && nv.kind && Number.isFinite(nv.x) && Number.isFinite(nv.y)) {
            const m = map(nv.x, nv.y);
            const px = C + m[0] * scale;
            const py = C - m[1] * scale;
            if (Math.hypot(px - C, py - C) > R) {
                rimMark(m, '#6fe3ff', 5);
            } else {
                c.beginPath();
                c.moveTo(px, py - 6);
                c.lineTo(px + 5, py);
                c.lineTo(px, py + 6);
                c.lineTo(px - 5, py);
                c.closePath();
                c.strokeStyle = '#6fe3ff';
                c.lineWidth = 1.4;
                c.stroke();
            }
        }
        // player chevron at the centre
        const pa = north ? -(h - Math.PI / 2) : 0;
        c.save();
        c.translate(C, C);
        c.rotate(pa);
        c.beginPath();
        c.moveTo(0, -6);
        c.lineTo(5, 5);
        c.lineTo(0, 2.5);
        c.lineTo(-5, 5);
        c.closePath();
        c.fillStyle = '#fff4ea';
        c.fill();
        c.restore();
        c.beginPath();
        c.arc(C, C, R + 3, 0, Math.PI * 2);
        c.strokeStyle = 'rgba(255,179,71,0.55)';
        c.lineWidth = 1.5;
        c.stroke();
        return { plotted, rim };
    }

    // draw(canvas, sim, player, targetEnt|null, viewKind) -> { plotted, rim } | null
    ST.hudRadar = { SHAPES, STANCE, RANGE, SIZE, draw };
})(typeof window !== 'undefined' ? window : globalThis);
