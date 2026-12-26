(function () {
    'use strict';
    const GC = window.GalaxaCore = window.GalaxaCore || {};

    // Tactical squadron synergies, special enemy projectiles, species telegraphs,
    // mirage decoys, martyr beacons, and attacker dive thrusters.
    // All visual randomness uses Math.random() so seeded ctx.random() stays
    // deterministic across 30/60/144 FPS replays.
    GC.createEnemyTactics = function (ctx) {
        const marks = [];
        const mirages = [];
        const martyrs = [];
        let hullSmokeT = 0;

        function caps() { return GC.FX_CAPS[ctx.settings.particles] || GC.FX_CAPS.high; }
        function reducedMotion() {
            if (ctx.settings.reducedMotion) return true;
            try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
        }
        function canEmit() {
            return !reducedMotion() && ctx.settings.particles !== 'low' && !!ctx.getParticle && !!(ctx.G && ctx.G.part);
        }
        function addMark(m) {
            const cap = caps().tactics || 16;
            if (marks.length >= cap) marks.shift();
            marks.push(m);
        }
        function emitSpark(x, y, vx, vy, col, life, size, shape) {
            if (!canEmit()) return;
            ctx.G.part.push(ctx.getParticle({
                x, y, vx, vy, life: life || 180, t: 0,
                col: col || '#ffffff', size: size || 1.3, spark: true, shape: shape || 'diamond'
            }));
        }
        function resetEnemyTactics() {
            marks.length = 0;
            mirages.length = 0;
            martyrs.length = 0;
            hullSmokeT = 0;
        }

        // --- Special enemy bullet physics ------------------------------------
        function stepSpecialEnemyBullet(b, eDt, _dtMs, ebSpd) {
            if (!b) return null;
            if (b.kind === 'boomerang') {
                const after = b.curveAfterMs != null ? b.curveAfterMs : 260;
                const maxMs = b.curveMaxMs != null ? b.curveMaxMs : 920;
                if (b.t >= after && b.t <= maxMs) {
                    b.vx = (b.vx || 0) + (b.curveDir || 0) * (b.curveForce || ebSpd * 0.5) * eDt;
                    b.vy = (b.vy || ebSpd * 0.4) + ebSpd * 0.28 * eDt;
                }
                return null;
            }
            if (b.kind === 'orb') {
                b.x += (b.vx || 0) * eDt;
                b.y += (b.vy || ebSpd * 0.36) * eDt;
                if (ctx.hitAsteroidEnemyShot && ctx.hitAsteroidEnemyShot(b)) return 'remove';
                if (b.t >= (b.splitMs || 760)) {
                    const splitSpd = b.splitSpeed || ebSpd * 0.44;
                    if (ctx.G && ctx.G.ebul && ctx.G.ebul.length < 210) {
                        const angles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
                        for (let i = 0; i < angles.length; i++) {
                            const a = angles[i];
                            ctx.G.ebul.push({
                                x: b.x, y: b.y, w: 3, h: 5,
                                vx: Math.cos(a) * splitSpd, vy: Math.sin(a) * splitSpd,
                                kind: 'plasma'
                            });
                        }
                    }
                    if (ctx.fxOrbSplit) ctx.fxOrbSplit(b.x, b.y);
                    else fxOrbSplit(b.x, b.y);
                    return 'remove';
                }
                return 'handled';
            }
            return null;
        }

        // --- Tactical FX producers -------------------------------------------
        function fxEscortLaunch(leader, escorts) {
            if (!leader) return;
            const targets = Array.isArray(escorts) ? escorts.map(o => ({ x: o.x, y: o.y })) : [];
            addMark({ kind: 'escortCrest', x: leader.x, y: leader.y, targets, t: 0, dur: 420, col: '#66f2ff', r: 24 });
            if (ctx.SFX && ctx.SFX.escortLaunch) ctx.SFX.escortLaunch(leader.x);
            if (!canEmit()) return;
            for (let i = 0; i < targets.length; i++) {
                const t = targets[i];
                emitSpark(t.x, t.y, (t.x - leader.x) * 1.1, -24 - Math.random() * 20, '#99f6ff', 190, 1.3, 'diamond');
            }
        }

        function fxLeaderBreak(x, y, escorts) {
            if (x == null || y == null) return;
            const targets = Array.isArray(escorts) ? escorts.map(o => ({ x: o.x, y: o.y })) : [];
            addMark({ kind: 'leaderBreak', x, y, targets, t: 0, dur: 420, col: '#66f2ff', r: 28 });
            if (ctx.SFX && ctx.SFX.leaderBreak) ctx.SFX.leaderBreak(x);
            if (!canEmit()) return;
            const n = ctx.settings.particles === 'medium' ? 4 : 6;
            for (let i = 0; i < n; i++) {
                const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
                const sp = 65 + Math.random() * 85;
                emitSpark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, i % 2 ? '#ffffff' : '#66f2ff', 220 + Math.random() * 100, 1.5, 'diamond');
            }
        }

        function fxAegisLink(guardian, ward) {
            if (!guardian || !ward) return;
            addMark({ kind: 'aegisPulse', x: ward.x, y: ward.y, x2: guardian.x, y2: guardian.y, t: 0, dur: 380, col: '#ffd86b', r: 20 });
            if (ctx.SFX && ctx.SFX.aegisLink) ctx.SFX.aegisLink(guardian.x);
        }

        function fxAegisBreak(gx, gy, wx, wy) {
            if (gx == null || gy == null) return;
            const tx = wx != null ? wx : gx;
            const ty = wy != null ? wy : gy;
            addMark({ kind: 'aegisBreak', x: gx, y: gy, x2: tx, y2: ty, t: 0, dur: 340, col: '#ffd86b', r: 22 });
            if (ctx.SFX && ctx.SFX.shieldGuard) ctx.SFX.shieldGuard(tx);
            if (!canEmit()) return;
            const n = ctx.settings.particles === 'medium' ? 3 : 6;
            for (let i = 0; i < n; i++) {
                const a = Math.random() * Math.PI * 2;
                const sp = 60 + Math.random() * 90;
                emitSpark(tx, ty, Math.cos(a) * sp, Math.sin(a) * sp, i % 2 ? '#ffd86b' : '#77eeff', 190 + Math.random() * 90, 1.4, 'diamond');
            }
        }

        function fxMirageClone(e, oldX, oldY) {
            if (!e || oldX == null || oldY == null) return;
            const cap = caps().mirage || 4;
            if (mirages.length >= cap) mirages.shift();
            const spRef = ctx.enemySpriteFor ? ctx.enemySpriteFor(e).sp : null;
            const dur = (GC.FLICKER && GC.FLICKER.decoyLifeMs) || 560;
            mirages.push({
                x: oldX, y: oldY,
                vx: (e.dPath && e.dPath.vx) || 0,
                vy: (ctx.DIVE_SPD || 180) * 0.85,
                rot: e.rot || 0,
                spKey: spRef ? spRef.key : null,
                spTime: e.animTime || 0,
                t: 0, dur, col: '#66f2ff'
            });
            addMark({ kind: 'mirageFlash', x: e.x, y: e.y, x2: oldX, y2: oldY, t: 0, dur: 260, col: '#66f2ff', r: 16 });
            if (ctx.SFX && ctx.SFX.mirageSplit) ctx.SFX.mirageSplit(e.x);
            if (!canEmit()) return;
            const n = ctx.settings.particles === 'medium' ? 3 : 5;
            for (let i = 0; i < n; i++) {
                const a = Math.random() * Math.PI * 2;
                const sp = 45 + Math.random() * 65;
                emitSpark(oldX, oldY, Math.cos(a) * sp, Math.sin(a) * sp, i % 2 ? '#ffffff' : '#66f2ff', 170 + Math.random() * 90, 1.2, 'rect');
            }
        }

        function fxMartyrWarn(x, y, delayMs) {
            if (x == null || y == null) return;
            const cap = caps().martyr || 4;
            if (martyrs.length >= cap) martyrs.shift();
            martyrs.push({ x, y, t: 0, dur: delayMs || (GC.MARTYR && GC.MARTYR.delayMs) || 320, col: '#ff55bb' });
            if (ctx.SFX && ctx.SFX.martyrWarn) ctx.SFX.martyrWarn(x);
        }

        function fxMartyrBurst(x, y) {
            if (x == null || y == null) return;
            addMark({ kind: 'martyrBurst', x, y, t: 0, dur: 360, col: '#ff66cc', r: 34 });
            if (ctx.SFX && ctx.SFX.martyrBurst) ctx.SFX.martyrBurst(x);
            if (!canEmit()) return;
            const angles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
            for (let i = 0; i < angles.length; i++) {
                const a = angles[i];
                const sp = 80 + Math.random() * 45;
                emitSpark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, i % 2 ? '#ffffff' : '#ff66cc', 210, 1.6, 'diamond');
            }
        }

        function fxTurnWhip(x, y, dirX, dirY, col) {
            if (x == null || y == null) return;
            const tint = col || '#ffaa44';
            addMark({ kind: 'turnWhip', x, y, dirX: dirX || 1, dirY: dirY || 0, t: 0, dur: 300, col: tint, r: 20 });
            if (ctx.SFX && ctx.SFX.turnWhip) ctx.SFX.turnWhip(x);
            if (!canEmit()) return;
            const baseA = Math.atan2(-(dirY || 0), -(dirX || 1));
            const n = ctx.settings.particles === 'medium' ? 2 : 4;
            for (let i = 0; i < n; i++) {
                const a = baseA + (Math.random() - 0.5) * 1.1;
                const sp = 55 + Math.random() * 65;
                emitSpark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, i % 2 ? '#ffffff' : tint, 150 + Math.random() * 80, 1.2, 'diamond');
            }
        }

        function fxOrbSplit(x, y) {
            if (x == null || y == null) return;
            addMark({ kind: 'orbSplit', x, y, t: 0, dur: 300, col: '#cc66ff', r: 26 });
            if (ctx.SFX && ctx.SFX.orbSplit) ctx.SFX.orbSplit(x);
            if (!canEmit()) return;
            const angles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
            for (let i = 0; i < angles.length; i++) {
                const a = angles[i];
                const sp = 60 + Math.random() * 50;
                emitSpark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, i % 2 ? '#f0ccff' : '#cc66ff', 180, 1.4, 'diamond');
            }
        }

        function fxSpeciesHit(e, x, y) {
            if (!e || x == null || y == null || reducedMotion()) return;
            let style = null, col = '#ffffff';
            if (e.type === 'shield_bee') { style = 'hex'; col = '#ffd86b'; }
            else if (e.type === 'teleporter' || e.type === 'stalker') { style = 'glitch'; col = '#66f2ff'; }
            else if (e.type === 'sniper' || e.type === 'spinner') { style = 'prism'; col = '#99eeff'; }
            else if (e.type === 'bomber' || e.type === 'kamikaze') { style = 'ember'; col = '#ff8844'; }
            if (!style) return;
            addMark({ kind: 'speciesHit', style, x, y, t: 0, dur: 200, col, r: 12 });
        }

        // --- Per-frame update ------------------------------------------------
        function updateEnemyTactics(dt) {
            const G = ctx.G;
            if (!G || (G.st !== 'PLAYING' && G.st !== 'STAGE_INTRO')) {
                if (marks.length || mirages.length || martyrs.length) resetEnemyTactics();
                return;
            }
            const dtMs = dt * 1000;
            let w = 0;
            for (let i = 0; i < marks.length; i++) {
                const m = marks[i]; m.t += dtMs;
                if (m.t < m.dur) marks[w++] = m;
            }
            marks.length = w;
            w = 0;
            for (let i = 0; i < mirages.length; i++) {
                const m = mirages[i]; m.t += dtMs;
                m.x += m.vx * dt; m.y += m.vy * dt;
                if (m.t < m.dur) mirages[w++] = m;
            }
            mirages.length = w;
            w = 0;
            for (let i = 0; i < martyrs.length; i++) {
                const m = martyrs[i]; m.t += dtMs;
                if (m.t < m.dur) martyrs[w++] = m;
            }
            martyrs.length = w;

            // Low-HP hull damage smoke / sparks on multi-HP regular enemies.
            if (canEmit() && G.st === 'PLAYING' && G.enemies) {
                hullSmokeT += dtMs;
                if (hullSmokeT >= 180) {
                    hullSmokeT = 0;
                    let budget = 4;
                    for (let i = 0; i < G.enemies.length && budget > 0; i++) {
                        const e = G.enemies[i];
                        if (e.st === 'DEAD' || e.st === 'SMOLDER' || e.sectorBoss) continue;
                        if ((e.maxHp || 1) < 2 || e.hp <= 0 || e.hp > e.maxHp * 0.5) continue;
                        budget--;
                        if (Math.random() < 0.65) {
                            G.part.push(ctx.getParticle({
                                x: e.x + (Math.random() - 0.5) * 10,
                                y: e.y + (Math.random() - 0.5) * 6,
                                vx: (Math.random() - 0.5) * 16,
                                vy: -18 - Math.random() * 14,
                                life: 320 + Math.random() * 180, t: 0,
                                col: '#4a5568', r: 3 + Math.random() * 2, smoke: true
                            }));
                        } else {
                            emitSpark(e.x + (Math.random() - 0.5) * 8, e.y + (Math.random() - 0.5) * 6,
                                (Math.random() - 0.5) * 65, -20 + (Math.random() - 0.5) * 40,
                                Math.random() < 0.5 ? '#ffe08a' : '#66eeff', 130, 1.1, 'diamond');
                        }
                    }
                }
            }
        }

        // --- Drawing helpers -------------------------------------------------
        function drawHex(c, x, y, r, rot) {
            c.beginPath();
            for (let s = 0; s < 6; s++) {
                const a = (rot || 0) + s * Math.PI / 3;
                const hx = x + Math.cos(a) * r, hy = y + Math.sin(a) * r;
                if (s === 0) c.moveTo(hx, hy); else c.lineTo(hx, hy);
            }
            c.closePath();
            c.stroke();
        }

        function drawWorldMark(c, m, time) {
            const p = Math.min(1, m.t / Math.max(1, m.dur));
            const a = (1 - p) * 0.88;
            if (a <= 0.02) return;
            if (m.kind === 'escortCrest') {
                c.globalAlpha = a * 0.78;
                c.strokeStyle = m.col;
                c.lineWidth = 1.6;
                const span = 12 + p * m.r;
                c.beginPath();
                c.moveTo(m.x - span, m.y - span * 0.45);
                c.lineTo(m.x, m.y + 8 + p * 4);
                c.lineTo(m.x + span, m.y - span * 0.45);
                c.stroke();
                if (m.targets) {
                    c.globalAlpha = a * 0.55;
                    c.lineWidth = 1.2;
                    for (let i = 0; i < m.targets.length; i++) {
                        const tg = m.targets[i];
                        c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(tg.x, tg.y); c.stroke();
                    }
                }
            } else if (m.kind === 'leaderBreak') {
                c.globalAlpha = a * 0.9;
                c.strokeStyle = m.col;
                c.lineWidth = 2.2 * (1 - p * 0.5);
                c.beginPath(); c.arc(m.x, m.y, 6 + p * m.r, 0, Math.PI * 2); c.stroke();
                if (m.targets) {
                    c.strokeStyle = '#ffffff';
                    c.lineWidth = 1.3;
                    for (let i = 0; i < m.targets.length; i++) {
                        const tg = m.targets[i];
                        const mx = (m.x + tg.x) * 0.5, my = (m.y + tg.y) * 0.5;
                        c.beginPath();
                        c.moveTo(m.x, m.y);
                        c.lineTo(mx + Math.sin(time * 0.04 + i) * 7, my - 5);
                        c.lineTo(tg.x, tg.y);
                        c.stroke();
                    }
                }
            } else if (m.kind === 'aegisPulse') {
                c.globalAlpha = a * 0.72;
                c.strokeStyle = m.col;
                c.lineWidth = 1.6;
                drawHex(c, m.x, m.y, 12 + p * 10, -Math.PI / 6);
                if (m.x2 != null && m.y2 != null) {
                    c.globalAlpha = a * 0.55;
                    c.beginPath(); c.moveTo(m.x2, m.y2); c.lineTo(m.x, m.y); c.stroke();
                }
            } else if (m.kind === 'aegisBreak') {
                c.globalAlpha = a * 0.9;
                c.strokeStyle = m.col;
                c.lineWidth = 1.8;
                const rad = 10 + p * m.r;
                for (let s = 0; s < 6; s++) {
                    const ang = s * Math.PI / 3 + p * 0.35;
                    const ox = m.x2 + Math.cos(ang) * p * 10, oy = m.y2 + Math.sin(ang) * p * 10;
                    c.beginPath();
                    c.moveTo(ox + Math.cos(ang - 0.35) * rad * 0.65, oy + Math.sin(ang - 0.35) * rad * 0.65);
                    c.lineTo(ox + Math.cos(ang + 0.35) * rad * 0.65, oy + Math.sin(ang + 0.35) * rad * 0.65);
                    c.stroke();
                }
                c.globalAlpha = a * 0.45;
                c.strokeStyle = '#77eeff';
                c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(m.x2, m.y2); c.stroke();
            } else if (m.kind === 'mirageFlash') {
                c.globalAlpha = a * 0.8;
                c.strokeStyle = m.col;
                c.lineWidth = 1.5;
                c.beginPath(); c.moveTo(m.x2, m.y2); c.lineTo(m.x, m.y); c.stroke();
                c.fillStyle = '#ffffff';
                c.globalAlpha = a * 0.55;
                c.fillRect(m.x - 10 * (1 - p), m.y - 1.5, 20 * (1 - p), 3);
            } else if (m.kind === 'martyrBurst') {
                c.globalAlpha = a * 0.9;
                c.strokeStyle = m.col;
                c.lineWidth = 2.4 * (1 - p * 0.5);
                c.beginPath(); c.arc(m.x, m.y, 5 + p * m.r, 0, Math.PI * 2); c.stroke();
                c.strokeStyle = '#fff0b8';
                c.lineWidth = 1.7;
                for (let k = 0; k < 4; k++) {
                    const ang = Math.PI * 0.25 + k * Math.PI * 0.5;
                    const r0 = 4 + p * 8, r1 = r0 + 10 + p * 14;
                    c.beginPath();
                    c.moveTo(m.x + Math.cos(ang) * r0, m.y + Math.sin(ang) * r0);
                    c.lineTo(m.x + Math.cos(ang) * r1, m.y + Math.sin(ang) * r1);
                    c.stroke();
                }
            } else if (m.kind === 'turnWhip') {
                const ang = Math.atan2(m.dirY, m.dirX);
                c.globalAlpha = a * 0.86;
                c.strokeStyle = m.col;
                c.lineWidth = 2.2 * (1 - p * 0.45);
                c.beginPath();
                c.arc(m.x, m.y, 8 + p * m.r, ang - 1.0, ang + 1.0);
                c.stroke();
            } else if (m.kind === 'orbSplit') {
                c.globalAlpha = a * 0.9;
                c.strokeStyle = m.col;
                c.lineWidth = 2.0 * (1 - p * 0.5);
                const d = 6 + p * m.r;
                c.beginPath();
                c.moveTo(m.x, m.y - d); c.lineTo(m.x + d, m.y); c.lineTo(m.x, m.y + d); c.lineTo(m.x - d, m.y);
                c.closePath(); c.stroke();
                c.strokeStyle = '#ffffff';
                c.lineWidth = 1.3;
                for (let k = 0; k < 4; k++) {
                    const ang = Math.PI * 0.25 + k * Math.PI * 0.5;
                    c.beginPath();
                    c.moveTo(m.x + Math.cos(ang) * 4, m.y + Math.sin(ang) * 4);
                    c.lineTo(m.x + Math.cos(ang) * (8 + p * 18), m.y + Math.sin(ang) * (8 + p * 18));
                    c.stroke();
                }
            } else if (m.kind === 'speciesHit') {
                c.globalAlpha = a * 0.78;
                c.strokeStyle = m.col;
                c.lineWidth = 1.4;
                if (m.style === 'hex') drawHex(c, m.x, m.y, 8 + p * m.r, p * 0.4);
                else if (m.style === 'glitch') {
                    const w = 10 + p * 10;
                    c.beginPath();
                    c.moveTo(m.x - w, m.y - 3); c.lineTo(m.x + w * 0.7, m.y - 3);
                    c.moveTo(m.x - w * 0.6, m.y + 3); c.lineTo(m.x + w, m.y + 3);
                    c.stroke();
                } else if (m.style === 'prism') {
                    const d = 6 + p * m.r;
                    c.beginPath();
                    c.moveTo(m.x, m.y - d); c.lineTo(m.x + d * 0.75, m.y); c.lineTo(m.x, m.y + d); c.lineTo(m.x - d * 0.75, m.y);
                    c.closePath(); c.stroke();
                } else {
                    c.beginPath(); c.arc(m.x, m.y, 5 + p * 9, 0, Math.PI * 2); c.stroke();
                }
            }
        }

        // --- World-space draw (after drawEnemyFxWorld, before renderDangers) -
        function drawEnemyTacticsWorld(c) {
            const G = ctx.G;
            if (!G || (G.st !== 'PLAYING' && G.st !== 'STAGE_INTRO')) return;
            const time = G.animTime || 0;
            const rm = reducedMotion();
            const enemies = G.enemies || [];

            c.save();
            c.globalCompositeOperation = 'lighter';

            // 1. Escort command tethers
            for (let i = 0; i < enemies.length; i++) {
                const e = enemies[i];
                if (e.st !== 'DIVING' || !e.escortOf || e.escortOf.st !== 'DIVING') continue;
                c.globalAlpha = 0.42;
                c.strokeStyle = '#66f2ff';
                c.lineWidth = 1.25;
                c.setLineDash([5, 5]);
                if (!rm) c.lineDashOffset = -(time * 0.03);
                c.beginPath(); c.moveTo(e.escortOf.x, e.escortOf.y); c.lineTo(e.x, e.y); c.stroke();
            }
            c.setLineDash([]);
            c.lineDashOffset = 0;

            // 2. Aegis barrier conduits and ward hex domes
            for (let i = 0; i < enemies.length; i++) {
                const e = enemies[i];
                if (e.st !== 'FORM' || !(e.guardT > 0) || !e.aegisWard) continue;
                const w = e.aegisWard;
                if (w.st === 'DEAD' || w.st === 'SMOLDER') continue;
                const pulse = rm ? 0.6 : 0.48 + 0.24 * Math.sin(time * 0.018 + i);
                c.globalAlpha = pulse * 0.7;
                c.strokeStyle = '#ffd86b';
                c.lineWidth = 1.5;
                c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(w.x, w.y); c.stroke();
                c.globalAlpha = pulse;
                c.strokeStyle = '#77eeff';
                c.lineWidth = 1.4;
                drawHex(c, w.x, w.y, 17, -Math.PI / 6);
            }

            // 3. Species-specific telegraphs & dive chevrons (NEVER use [3, 9] dash)
            for (let i = 0; i < enemies.length; i++) {
                const e = enemies[i];
                if (e.st === 'DEAD' || e.st === 'SMOLDER') continue;
                if (e.type === 'sniper' && e.shotPending && e.shotWarning > 0 && G.p && G.p.alive) {
                    const total = Math.max(1, e.shotWarnTotal || 500);
                    const p = Math.min(1, Math.max(0, 1 - e.shotWarning / total));
                    const dx = G.p.x - e.x, dy = G.p.y - e.y;
                    const len = Math.hypot(dx, dy) || 1;
                    const nx = -dy / len, ny = dx / len;
                    const spread = rm ? 6 : 16 * (1 - p * 0.78);
                    c.globalAlpha = 0.28 + p * 0.42;
                    c.strokeStyle = '#7ce8ff';
                    c.lineWidth = 1.1;
                    c.setLineDash([]);
                    c.beginPath();
                    c.moveTo(e.x, e.y + 8); c.lineTo(G.p.x + nx * spread, G.p.y + ny * spread);
                    c.moveTo(e.x, e.y + 8); c.lineTo(G.p.x - nx * spread, G.p.y - ny * spread);
                    c.stroke();
                    const br = rm ? 12 : 20 - p * 9;
                    c.globalAlpha = 0.55 + p * 0.35;
                    c.lineWidth = 1.5;
                    c.beginPath();
                    c.moveTo(G.p.x - br, G.p.y - br * 0.4); c.lineTo(G.p.x - br, G.p.y - br); c.lineTo(G.p.x - br * 0.4, G.p.y - br);
                    c.moveTo(G.p.x + br * 0.4, G.p.y - br); c.lineTo(G.p.x + br, G.p.y - br); c.lineTo(G.p.x + br, G.p.y - br * 0.4);
                    c.moveTo(G.p.x - br, G.p.y + br * 0.4); c.lineTo(G.p.x - br, G.p.y + br); c.lineTo(G.p.x - br * 0.4, G.p.y + br);
                    c.moveTo(G.p.x + br * 0.4, G.p.y + br); c.lineTo(G.p.x + br, G.p.y + br); c.lineTo(G.p.x + br, G.p.y + br * 0.4);
                    c.stroke();
                }
                if (e.divePending && e.shotWarning > 0) {
                    const pulse = rm ? 0.65 : 0.45 + 0.4 * Math.abs(Math.sin(time * 0.02));
                    const drop = rm ? 0 : (Math.sin(time * 0.025) + 1) * 2;
                    c.globalAlpha = pulse;
                    c.strokeStyle = '#ff9944';
                    c.lineWidth = 1.5;
                    for (let k = 0; k < 2; k++) {
                        const cy = e.y + 13 + k * 5 + drop;
                        c.beginPath();
                        c.moveTo(e.x - 6, cy - 3); c.lineTo(e.x, cy + 2); c.lineTo(e.x + 6, cy - 3);
                        c.stroke();
                    }
                }
                if (e.type === 'kamikaze' && e.st === 'DIVING' && e.surged) {
                    const sdx = e.surgeDx || 0, sdy = e.surgeDy || 1;
                    const sLen = Math.hypot(sdx, sdy) || 1;
                    const ux = sdx / sLen, uy = sdy / sLen;
                    const px = -uy, py = ux;
                    const tail = rm ? 14 : 18 + Math.sin(time * 0.05) * 6;
                    c.globalAlpha = 0.72;
                    c.fillStyle = '#ff4422';
                    c.beginPath();
                    c.moveTo(e.x + px * 5, e.y + py * 5);
                    c.lineTo(e.x - px * 5, e.y - py * 5);
                    c.lineTo(e.x - ux * tail, e.y - uy * tail);
                    c.closePath();
                    c.fill();
                    c.globalAlpha = 0.85;
                    c.strokeStyle = '#ffe08a';
                    c.lineWidth = 1.3;
                    const nx = e.x + ux * 12, ny = e.y + uy * 12;
                    c.beginPath();
                    c.moveTo(nx + ux * 5, ny + uy * 5);
                    c.lineTo(nx + px * 4, ny + py * 4);
                    c.lineTo(nx - ux * 4, ny - uy * 4);
                    c.lineTo(nx - px * 4, ny - py * 4);
                    c.closePath();
                    c.stroke();
                }
            }

            // 4. Attacker dive thruster plumes
            if (!rm && ctx.settings.particles !== 'low') {
                const thrustCap = caps().thruster || 8;
                const thrustCols = GC.ATTACKER_THRUST_COL || {};
                const headingDefs = GC.ENEMY_HEADING || {};
                let drawn = 0;
                for (let i = 0; i < enemies.length && drawn < thrustCap; i++) {
                    const e = enemies[i];
                    if (e.st !== 'DIVING' || e.mSkipDraw) continue;
                    drawn++;
                    const cfg = headingDefs[e.type];
                    let tx, ty;
                    if (cfg && cfg.face) {
                        const r = e.rot || 0;
                        tx = -Math.sin(r); ty = Math.cos(r);
                    } else if (e.dPath && e.dPath.uTurn) {
                        tx = -(e.dPath.turnDir || 1) * 0.6; ty = 0.8;
                    } else {
                        tx = -Math.sin(e.rot || 0) * 0.5; ty = -1;
                    }
                    const tLen = Math.hypot(tx, ty) || 1;
                    tx /= tLen; ty /= tLen;
                    const px = -ty, py = tx;
                    const len = 8 + Math.sin(time * 0.04 + i) * 3;
                    c.globalAlpha = 0.62;
                    c.fillStyle = thrustCols[e.type] || thrustCols.default || '#66ccff';
                    c.beginPath();
                    c.moveTo(e.x + tx * 8 + px * 2.5, e.y + ty * 8 + py * 2.5);
                    c.lineTo(e.x + tx * 8 - px * 2.5, e.y + ty * 8 - py * 2.5);
                    c.lineTo(e.x + tx * (8 + len), e.y + ty * (8 + len));
                    c.closePath();
                    c.fill();
                }
            }

            // 5. Holographic mirage decoys
            for (let i = 0; i < mirages.length; i++) {
                const m = mirages[i];
                const p = Math.min(1, m.t / Math.max(1, m.dur));
                const a = (1 - p) * 0.62;
                if (a <= 0.02) continue;
                c.save();
                c.translate(m.x, m.y);
                c.rotate(m.rot || 0);
                c.globalAlpha = a;
                if (m.spKey && ctx.drawAnimation) ctx.drawAnimation(c, m.spKey, 0, 0, m.spTime, undefined, m.col);
                else {
                    c.strokeStyle = m.col; c.lineWidth = 1.6;
                    c.beginPath(); c.moveTo(0, -9); c.lineTo(9, 0); c.lineTo(0, 9); c.lineTo(-9, 0); c.closePath(); c.stroke();
                }
                c.restore();
                c.globalAlpha = a * 0.85;
                c.fillStyle = '#99f6ff';
                const shift = rm ? 0 : p * 9;
                c.fillRect(m.x - 10 - shift, m.y - 4, 12, 1.5);
                c.fillRect(m.x - 2 + shift, m.y + 3, 12, 1.5);
            }

            // 6. Martyr core destabilization beacons
            for (let i = 0; i < martyrs.length; i++) {
                const m = martyrs[i];
                const p = Math.min(1, m.t / Math.max(1, m.dur));
                const r = rm ? 12 : 18 * (1 - p * 0.6) + 4;
                c.globalAlpha = 0.55 + p * 0.4;
                c.strokeStyle = m.col;
                c.lineWidth = 1.8;
                c.beginPath(); c.arc(m.x, m.y, r, 0, Math.PI * 2); c.stroke();
                c.strokeStyle = '#ffdd88';
                c.lineWidth = 1.5;
                for (let k = 0; k < 4; k++) {
                    const ang = Math.PI * 0.25 + k * Math.PI * 0.5;
                    const r0 = rm ? 8 : 5 + (1 - p) * 6, r1 = r0 + 8;
                    c.beginPath();
                    c.moveTo(m.x + Math.cos(ang) * r0, m.y + Math.sin(ang) * r0);
                    c.lineTo(m.x + Math.cos(ang) * r1, m.y + Math.sin(ang) * r1);
                    c.stroke();
                }
            }

            // 7. Tactical burst marks
            for (let i = 0; i < marks.length; i++) drawWorldMark(c, marks[i], time);

            c.restore();
            c.globalAlpha = 1;
        }

        ctx.stepSpecialEnemyBullet = stepSpecialEnemyBullet;
        ctx.resetEnemyTactics = resetEnemyTactics;
        ctx.updateEnemyTactics = updateEnemyTactics;
        ctx.drawEnemyTacticsWorld = drawEnemyTacticsWorld;
        ctx.fxEscortLaunch = fxEscortLaunch;
        ctx.fxLeaderBreak = fxLeaderBreak;
        ctx.fxAegisLink = fxAegisLink;
        ctx.fxAegisBreak = fxAegisBreak;
        ctx.fxMirageClone = fxMirageClone;
        ctx.fxMartyrWarn = fxMartyrWarn;
        ctx.fxMartyrBurst = fxMartyrBurst;
        ctx.fxTurnWhip = fxTurnWhip;
        ctx.fxOrbSplit = fxOrbSplit;
        ctx.fxSpeciesHit = fxSpeciesHit;
    };
})();
