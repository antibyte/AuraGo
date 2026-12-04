/* Runenpfad sky art: the sky eagle's arena dressing, drawn through the view hook (same makeHook/callHook mechanism as stage-art.js).
   drawWorld paints the rune pillars (shelter from the gust, not solid) with glowing runes on their lee side; drawOverlay paints the
   gust telegraph (streaks and arrows across the arena plus the lit lee zones), the lightning telegraph (pulsing columns and ground marks)
   and the lightning hazards themselves (a jagged bolt from the top of the view to the ground, with a flash). Canvas-facing, deterministic
   (hash-based jitter, no clock reads), reduced motion removes flicker, flash and drifting. */
(function (root) {
    'use strict';

    const SHELTER_REACH = 40; // matches variety.windPush: a pillar shelters the hero within w / 2 + 40 downwind of it
    const RUNES = [[[-3, -5], [0, -1], [3, -5]], [[-3, 2], [3, 2], [0, 6]], [[-3, 9], [-3, 13], [3, 13], [3, 9]]];

    function hash(i, k) {
        const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
        return s - Math.floor(s);
    }

    function create(h) {
        if (!h || !h.ctx) return null;
        const ctx = h.ctx;

        function visible(view, x0, x1) {
            return x1 >= view.sx - 80 && x0 <= view.sx + view.viewW + 80;
        }

        function pulse(view, t, rate) {
            return 0.5 + 0.5 * Math.sin((view.reducedMotion ? 0.6 : t) * (rate || 10));
        }

        function bossTelegraph(sim, kind) {
            const list = (sim.stage && sim.stage.enemies) || [];
            for (let i = 0; i < list.length; i++) {
                const e = list[i];
                if (e && !e.dead && e.def && e.def.boss && e.telegraph && e.telegraph.kind === kind) return e.telegraph;
            }
            return null;
        }

        // Wind direction while the eagle's gust is warned or blowing (0 otherwise).
        function gustDir(sim) {
            const tg = bossTelegraph(sim, 'gust');
            if (tg) return tg.dir < 0 ? -1 : 1;
            const w = sim.wind;
            return w && w.boss && (w.state === 'warn' || w.state === 'gust') ? (w.dir < 0 ? -1 : 1) : 0;
        }

        function groundOf(sim, tg) {
            return tg && typeof tg.y === 'number' ? tg.y : (sim.stage && sim.stage.groundY) || 0;
        }

        // ---- rune pillars ----
        function drawPillar(sim, view, pl, dir) {
            const w = pl.w || 30;
            const hgt = pl.h || 84;
            const x = pl.x;
            const base = pl.y;
            const top = base - hgt;
            ctx.save();
            // plinth, shaft, capital in pale rune stone
            const grad = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
            grad.addColorStop(0, '#dfe7fb');
            grad.addColorStop(0.55, '#b4c1e8');
            grad.addColorStop(1, '#8c9bcf');
            ctx.fillStyle = grad;
            ctx.fillRect(x - w / 2 - 5, base - 9, w + 10, 9);
            ctx.fillRect(x - w / 2, top + 8, w, hgt - 17);
            ctx.fillStyle = '#e8eefc';
            ctx.fillRect(x - w / 2 - 4, top, w + 8, 8);
            ctx.strokeStyle = 'rgba(70, 82, 150, 0.55)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x - w / 2, top + 8, w, hgt - 17);
            ctx.strokeRect(x - w / 2 - 4, top, w + 8, 8);
            // stone: block courses, a shaded edge on each side and a pale top light
            ctx.strokeStyle = 'rgba(70, 82, 150, 0.28)';
            ctx.lineWidth = 1;
            for (let c = 1; c < 5; c++) {
                const cy = top + 8 + ((hgt - 17) * c) / 5;
                ctx.beginPath();
                ctx.moveTo(x - w / 2, cy + (c % 2) * 1.5);
                ctx.lineTo(x + w / 2, cy + (c % 2) * 1.5);
                ctx.stroke();
            }
            ctx.fillStyle = 'rgba(52, 62, 130, 0.3)';
            ctx.fillRect(x - w / 2, top + 8, 3, hgt - 17);
            ctx.fillRect(x + w / 2 - 4, top + 8, 4, hgt - 17);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
            ctx.fillRect(x - w / 2 - 4, top, w + 8, 2);
            // runes: dim on the windward face, glowing on the lee face (the side the gust blows towards) while a gust is coming
            const lit = dir !== 0;
            const lee = dir || 1;
            const glow = lit ? 0.55 + 0.4 * pulse(view, view.nowSec || 0, 7) : 0.45;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            [-1, 1].forEach(function (side) {
                const isLee = side === lee;
                const cx = x + side * w * 0.22;
                const a = isLee ? glow : 0.3;
                if (isLee && lit) {
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.fillStyle = 'rgba(126, 232, 250, ' + (a * 0.22).toFixed(3) + ')';
                    ctx.fillRect(x + (lee > 0 ? 0 : -w / 2), top + 8, w / 2, hgt - 17);
                    ctx.globalCompositeOperation = 'source-over';
                }
                ctx.strokeStyle = (isLee ? 'rgba(126, 232, 250, ' : 'rgba(90, 104, 170, ') + a.toFixed(3) + ')';
                ctx.lineWidth = isLee ? 2 : 1.4;
                RUNES.forEach(function (rune, k) {
                    const cy = top + 22 + k * 17;
                    ctx.beginPath();
                    rune.forEach(function (pt, i) {
                        if (i === 0) ctx.moveTo(cx + pt[0] * 0.9, cy + pt[1] * 0.9);
                        else ctx.lineTo(cx + pt[0] * 0.9, cy + pt[1] * 0.9);
                    });
                    ctx.stroke();
                });
            });
            ctx.restore();
        }

        function drawWorld(sim, view) {
            const pillars = sim.stage && sim.stage.skyPillars;
            if (!pillars || !pillars.length) return;
            const dir = gustDir(sim);
            pillars.forEach(function (pl) {
                if (visible(view, pl.x - 30, pl.x + 30)) drawPillar(sim, view, pl, dir);
            });
        }

        // ---- gust telegraph: bold arrows sweeping across the arena in the wind direction, alpha rising over the warn, lit lee zones ----
        function drawGustTelegraph(sim, view, tg) {
            const dir = tg.dir < 0 ? -1 : 1;
            const prog = Math.max(0, Math.min(1, tg.t / (tg.dur || 1)));
            const ground = groundOf(sim, tg);
            const reduced = !!view.reducedMotion;
            const top = view.sy + 10;
            const rows = 6;
            const gap = 150;
            const x0 = view.sx;
            const W = view.viewW;
            const rise = 0.35 + 0.6 * prog;
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.fillStyle = 'rgba(190, 215, 255, ' + (0.04 + 0.1 * prog).toFixed(3) + ')'; // the whole arena dims towards the blow
            ctx.fillRect(x0, top, W, ground - top);
            for (let r = 0; r < rows; r++) {
                const y = top + ((ground - top - 24) * (r + 0.5)) / rows;
                const a = rise * (0.7 + 0.3 * hash(r, 3));
                const shift = reduced ? 0 : ((tg.t * (300 + hash(r, 4) * 200)) % gap) * dir; // marching with the wind, wraps seamlessly
                const lean = r % 2 ? 4 : -4;
                ctx.strokeStyle = 'rgba(226, 240, 255, ' + a.toFixed(3) + ')';
                ctx.fillStyle = 'rgba(226, 240, 255, ' + a.toFixed(3) + ')';
                ctx.lineWidth = 4.5;
                for (let x = x0 - gap; x < x0 + W + gap; x += gap) {
                    const hx = x + hash(r, 5) * 60 + shift;
                    ctx.beginPath();
                    ctx.moveTo(hx - dir * 40, y - lean);
                    ctx.lineTo(hx + dir * 46, y + lean);
                    ctx.stroke();
                    ctx.beginPath(); // solid arrow head at the downwind end
                    ctx.moveTo(hx + dir * 66, y + lean);
                    ctx.lineTo(hx + dir * 40, y + lean - 13);
                    ctx.lineTo(hx + dir * 40, y + lean + 13);
                    ctx.closePath();
                    ctx.fill();
                }
            }
            // the lee zones of the pillars: this is where the hero finds shelter (a soft glow band fading away from the stone)
            const pillars = (sim.stage && sim.stage.skyPillars) || [];
            const p = reduced ? 0.7 : 0.5 + 0.5 * pulse(view, tg.t, 7);
            pillars.forEach(function (pl) {
                const reach = (pl.w || 30) / 2 + SHELTER_REACH;
                const hgt = (pl.h || 84) + 6;
                const y = pl.y - hgt;
                const near = pl.x;
                const far = pl.x + dir * reach;
                const grad = ctx.createLinearGradient(near, 0, far, 0);
                const k = (0.3 + 0.35 * p) * (0.5 + 0.5 * prog);
                grad.addColorStop(0, 'rgba(126, 240, 255, ' + k.toFixed(3) + ')');
                grad.addColorStop(1, 'rgba(126, 240, 255, ' + (k * 0.2).toFixed(3) + ')');
                ctx.fillStyle = grad;
                ctx.fillRect(Math.min(near, far), y, reach, hgt);
                ctx.fillStyle = 'rgba(190, 250, 255, ' + (0.4 + 0.4 * p).toFixed(3) + ')'; // lit ground strip
                ctx.fillRect(Math.min(near, far), pl.y - 3, reach, 3);
                ctx.strokeStyle = 'rgba(160, 245, 255, ' + (0.55 + 0.35 * p).toFixed(3) + ')';
                ctx.lineWidth = 2;
                ctx.setLineDash([8, 6]);
                ctx.strokeRect(Math.min(near, far), y, reach, hgt);
                ctx.setLineDash([]);
            });
            ctx.restore();
        }

        // ---- lightning telegraph: a pulsing column and a ground ring at each strike position ----
        function drawLightningTelegraph(sim, view, tg) {
            const prog = Math.max(0, Math.min(1, tg.t / (tg.dur || 1)));
            const ground = groundOf(sim, tg);
            const top = view.sy;
            const xs = tg.xs || [];
            ctx.save();
            xs.forEach(function (bx, i) {
                const p = pulse(view, tg.t + i * 0.3, 8 + prog * 14);
                const half = 18;
                ctx.fillStyle = 'rgba(224, 242, 255, ' + (0.08 + 0.2 * prog * p).toFixed(3) + ')';
                ctx.fillRect(bx - half, top, half * 2, ground - top);
                ctx.strokeStyle = 'rgba(190, 220, 255, ' + (0.4 + 0.45 * p).toFixed(3) + ')';
                ctx.lineWidth = 2;
                ctx.setLineDash([10, 8]);
                ctx.strokeRect(bx - half, top, half * 2, ground - top);
                ctx.setLineDash([]);
                ctx.strokeStyle = 'rgba(255, 238, 150, ' + (0.5 + 0.4 * p).toFixed(3) + ')';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.ellipse(bx, ground - 3, 26 + 12 * (1 - prog), 8 + 3 * (1 - prog), 0, 0, Math.PI * 2);
                ctx.stroke();
            });
            ctx.restore();
        }

        // ---- lightning hazard: a jagged bolt from the top of the view down to the ground ----
        function drawBolt(sim, view, th) {
            const life = Math.max(0, Math.min(1, th.t / (th.dur || 1)));
            const cx = th.x + th.w / 2;
            const yBottom = th.y + th.h;
            const yTop = Math.min(view.sy, th.y);
            const reduced = !!view.reducedMotion;
            const flick = reduced ? 1 : (Math.floor((view.nowSec || 0) * 40) % 2 ? 0.7 : 1);
            const a = Math.min(1, 0.35 + life) * flick;
            const seed = Math.round(th.x);
            const pts = [[cx, yTop]];
            const steps = 9;
            for (let i = 1; i < steps; i++) {
                const k = i / steps;
                pts.push([cx + (hash(seed, i) - 0.5) * 46 * Math.sin(k * Math.PI), yTop + (yBottom - yTop) * k]);
            }
            pts.push([cx, yBottom]);
            function trace() {
                ctx.beginPath();
                pts.forEach(function (pt, i) { if (i === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]); });
            }
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            if (!reduced) {
                ctx.fillStyle = 'rgba(235, 244, 255, ' + (0.2 * life * life).toFixed(3) + ')';
                ctx.fillRect(view.sx, view.sy, view.viewW, view.viewH);
            }
            ctx.globalCompositeOperation = 'lighter';
            ctx.strokeStyle = 'rgba(150, 190, 255, ' + (0.45 * a).toFixed(3) + ')';
            ctx.lineWidth = 16;
            trace();
            ctx.stroke();
            ctx.strokeStyle = 'rgba(224, 240, 255, ' + (0.85 * a).toFixed(3) + ')';
            ctx.lineWidth = 6;
            trace();
            ctx.stroke();
            ctx.globalCompositeOperation = 'source-over';
            ctx.strokeStyle = 'rgba(255, 255, 255, ' + a.toFixed(3) + ')';
            ctx.lineWidth = 2.5;
            trace();
            ctx.stroke();
            // a short side branch and the ground flash
            const br = pts[4];
            ctx.lineWidth = 2;
            ctx.strokeStyle = 'rgba(224, 240, 255, ' + (0.6 * a).toFixed(3) + ')';
            ctx.beginPath();
            ctx.moveTo(br[0], br[1]);
            ctx.lineTo(br[0] + (hash(seed, 20) > 0.5 ? 30 : -30), br[1] + 40);
            ctx.lineTo(br[0] + (hash(seed, 21) - 0.5) * 50, br[1] + 76);
            ctx.stroke();
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = 'rgba(200, 225, 255, ' + (0.4 * life).toFixed(3) + ')';
            ctx.beginPath();
            ctx.ellipse(cx, yBottom - 2, 44 * (0.5 + life * 0.5), 10, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        function drawOverlay(sim, view) {
            const gust = bossTelegraph(sim, 'gust');
            if (gust) drawGustTelegraph(sim, view, gust);
            const strike = bossTelegraph(sim, 'lightning');
            if (strike) drawLightningTelegraph(sim, view, strike);
            (sim.tempHazards || []).forEach(function (th) {
                if (th.kind === 'lightning' && visible(view, th.x, th.x + th.w)) drawBolt(sim, view, th);
            });
        }

        return { drawWorld: drawWorld, drawOverlay: drawOverlay };
    }

    root.RunenpfadSkyArt = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
