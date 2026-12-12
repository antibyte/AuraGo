/* Aura Drift - in-race HUD on a 2D overlay canvas (premium arcade layout).
   Drawing primitives, weapon glyphs, portraits, minimap and call-outs live in
   aura-drift-hud-fx.js. This file owns layout, state and the reaction to events.
   Everything is laid out in a virtual space scaled by min(w/1280, h/720); static layers
   are cached and a frame allocates no gradients. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const TICKS = 40, A0 = Math.PI * 0.78, A1 = Math.PI * 2.22;
    const TCOL = [];
    for (let i = 0; i < TICKS; i++) {
        const f = i / (TICKS - 1);
        TCOL.push(f < 0.6 ? '#3ee6ff' : f < 0.78 ? '#c4f7ff' : f < 0.9 ? '#ffc233' : '#ff4d4d');
    }
    const TURBO = ['#38bdf8', '#fb923c', '#f472b6'];
    const TURBO_AT = [0, 1.0, 2.2], TURBO_LEN = [1.0, 1.2, 1.4];
    const TRICK_COL = {
        barrel_roll: '#a78bfa', double_barrel: '#c084fc', front_flip: '#5eead4', back_flip: '#5eead4', flat_spin: '#f9a8d4',
        spin_720: '#f472b6', corkscrew: '#fde047', cow_vault: '#f8fafc', air_time: '#7dd3fc',
        drift_blue: '#38bdf8', drift_orange: '#fb923c', drift_pink: '#f472b6'
    };
    const LAND_COL = { perfect: '#3ee6ff', good: '#8cff6b', wobble: '#ffc233', crash: '#ff5d5d' };
    const WARN_RED = '#ff4d4d', WARN_AMBER = '#ffc233';

    function noopHud(canvas) {
        const c = canvas.getContext('2d');
        return {
            resize(w, h) { canvas.width = Math.round(w); canvas.height = Math.round(h); }, setInset() {},
            event() {}, radio() {}, showMessage() {}, popup() {}, clear() { c.clearRect(0, 0, canvas.width, canvas.height); },
            render() { c.clearRect(0, 0, canvas.width, canvas.height); }, dispose() {}
        };
    }

    AD.createHud = function (canvas, labels, t) {
        const kit = AD.hudKit;
        if (!kit || typeof AD.drawMinimap !== 'function') return noopHud(canvas);
        const tr = kit.makeTr(t);
        const factorFormat = new Intl.NumberFormat(document.documentElement.lang || undefined, { maximumFractionDigits: 2 });
        const c = canvas.getContext('2d');
        const callouts = kit.createCallouts(3);
        const up = s => String(s).toUpperCase();

        let cw = 960, ch = 540, dpr = 1, k = 1, W = 1280, H = 720, Hb = 720, inset = 0, M = 24, compact = false;
        let G = null, layer = null;
        let time = 0, reduced = false, mqAt = -9;
        let comms = null;
        const queue = [];
        let posPulse = 0, posDir = 0, slotPulse = 0, hitFlash = 0, goT = 0, clockBig = null, turboFlash = null, blast = 0;
        let lastWeaponId = null, lastWeaponLock = 0, hintWeapon = null, hintTimer = 0, hitConfirmT = 0, hitConfirmStreak = 0;
        let slingAt = -Infinity;
        let wrongWay = 0, curRace = null, commsGrad = null;
        const splits = [null, null, null], prevBest = [Infinity, Infinity, Infinity];
        const animalWarn = [];
        const stripGrad = new Map();

        /* ---- time-trial delta -------------------------------------------------------
           Presentation only: both traces are sampled from live state and never written back.
           `pos` is the distance into the current lap (negative on the run to the first line),
           `time` the race clock since that lap began. */
        function makeTrace() { return { pos: new Float64Array(512), time: new Float64Array(512), n: 0, max: -Infinity }; }
        function traceAdd(tr, pos, time) {
            if (tr.n && pos <= tr.pos[tr.n - 1]) return;          /* keep it monotonic */
            if (tr.n === tr.pos.length) {
                const p = new Float64Array(tr.n * 2), t = new Float64Array(tr.n * 2);
                p.set(tr.pos); t.set(tr.time); tr.pos = p; tr.time = t;
            }
            tr.pos[tr.n] = pos; tr.time[tr.n] = time; tr.n++;
            if (pos > tr.max) tr.max = pos;
        }
        /* When the trace first reached `pos`, interpolated between the two samples around it. */
        function traceTimeAt(tr, pos) {
            if (!tr.n || pos > tr.max) return NaN;
            let lo = 0, hi = tr.n - 1;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (tr.pos[mid] < pos) lo = mid + 1; else hi = mid; }
            if (lo === 0) return tr.time[0];
            const p0 = tr.pos[lo - 1], p1 = tr.pos[lo];
            return tr.time[lo - 1] + (tr.time[lo] - tr.time[lo - 1]) * (p1 > p0 ? (pos - p0) / (p1 - p0) : 1);
        }
        function newDelta() {
            return {
                player: makeTrace(), best: makeTrace(), ghost: makeTrace(),
                lap: -1, bestLap: Infinity, ghostLap: 0, ghostS: null, ghostLapStart: 0, value: NaN
            };
        }
        let delta = newDelta();

        /* Live gap to the reference lap in seconds: the ghost while one runs, otherwise the
           player's own fastest lap of this race. */
        function updateDelta(race, car) {
            const d = delta;
            if (race.mode !== 'time_trial' || race.state !== 'running') { d.value = NaN; return; }
            const L = race.track.length, s = car.lastS;
            /* car.progress counts whole laps only, so the first lap needs its own offset:
               the grid sits behind the line and the lap itself starts at the crossing. */
            const lapPos = car.lap === 0 ? (car.started ? s : s - L) : car.progress - car.lap * L;
            const lapTime = race.time - car.lapStart;
            if (car.lap !== d.lap) {
                /* A completed lap becomes the reference as soon as it is the fastest one so far.
                   car.lap only counts full laps, so the run from the grid to the first line
                   stays part of lap one. */
                if (car.lastLap > 0 && car.lastLap < d.bestLap && d.player.n > 8) { d.best = d.player; d.bestLap = car.lastLap; }
                d.player = makeTrace();
                d.lap = car.lap;
            }
            traceAdd(d.player, lapPos, lapTime);
            const g = race.ghost;
            if (g && g.active !== false && !g.v.out) {
                const s = AD.sampleTrack(race.track, g.v.x, g.v.y).s;
                if (d.ghostS !== null && s < d.ghostS - L * 0.5) { d.ghostLap++; d.ghostLapStart = race.time; d.ghost = makeTrace(); }
                d.ghostS = s;
                traceAdd(d.ghost, d.ghostLap ? s : s - L, race.time - d.ghostLapStart);
            }
            const ref = d.ghost.n > 8 ? d.ghost : (d.best.n > 8 ? d.best : null);
            if (!ref || lapPos < 0) { d.value = NaN; return; }
            /* Compare where both have been: at the player's position while the reference is still
               ahead of it, otherwise at the furthest point the reference reached. Both sides are
               measured from their own line crossing, so the standing start of lap one cancels. */
            const at = Math.min(lapPos, ref.max);
            const mine = at >= lapPos ? lapTime : traceTimeAt(d.player, at);
            const theirs = traceTimeAt(ref, at);
            const mineZero = traceTimeAt(d.player, 0), refZero = traceTimeAt(ref, 0);
            if (!isFinite(mine) || !isFinite(theirs) || !isFinite(mineZero) || !isFinite(refZero)) { d.value = NaN; return; }
            d.value = (mine - mineZero) - (theirs - refZero);
        }

        /* Green while ahead of the reference lap, red while behind it. */
        function drawDelta(x, y) {
            const v = delta.value, ahead = v <= 0, col = ahead ? '#8cff6b' : '#ff6b6b';
            const labelW = compact ? 54 : 66, barW = compact ? 62 : 96;
            kit.text(c, up(tr('hud.delta')), x + 2, y, 11, '#9fb9d8', { spacing: 2, weight: 800, sw: 2.5 });
            kit.text(c, (ahead ? '-' : '+') + Math.abs(v).toFixed(2), x + labelW, y + 1, compact ? 17 : 21, col, { mono: true, weight: 900, sw: 3 });
            const bx = x + labelW + (compact ? 62 : 84), mid = bx + barW / 2, f = clamp(Math.abs(v) / 1.5, 0, 1) * barW / 2;
            kit.para(c, bx, y - 9, barW, 6, 3); c.fillStyle = 'rgba(255,255,255,0.14)'; c.fill();
            c.fillStyle = col;
            if (f > 0.5) {
                kit.para(c, ahead ? mid - f : mid, y - 9, f, 6, 2); c.fill();
            }
        }

        function nameOf(race, slot) {
            const car = race.cars[slot];
            if (!car) return '';
            return car.driver ? car.driver.name : car.v.car.name;
        }
        function initials(car) {
            if (!car.driver) return up(car.v.car.name.slice(0, 3));
            return car.driver.name.split(/\s+/).map(w => w.charAt(0)).join('').slice(0, 3).toUpperCase();
        }
        function weaponName(id) { return tr('weapon.' + id + '.name', null, kit.humanise(id)); }
        function clockText(sec) {
            sec = Math.max(0, Math.ceil(sec - 1e-6));
            return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
        }

        /* ---- layout, cached gradients and the static layer ------------------------------ */
        function layout() {
            compact = cw < 660;
            k = compact ? clamp(cw / 780, 0.5, 1) : clamp(Math.min(cw / 1280, ch / 720), 0.55, 1.6);
            W = cw / k; H = ch / k;
            /* Hb is the bottom anchor: the touch pads own the lowest `inset` px, so the gauges sit above them. */
            Hb = H - inset / k;
            M = compact ? 14 : 24;
            const R = compact ? 62 : 92;
            const g = G = { R: R };
            g.ACx = M + R + 14;
            g.ACy = Hb - M - R * 0.72 - 20;
            g.BX = g.ACx + R + (compact ? 6 : 18);
            g.BW = compact ? 118 : 200;
            g.BH = compact ? 11 : 15;
            g.BS = compact ? 7 : 11;
            g.gap = compact ? 30 : 38;
            const bottom = g.ACy + R * 0.72;
            g.turboY = bottom - g.BH;
            g.nitroY = g.turboY - g.gap;
            g.dmgY = g.nitroY - g.gap + 6;
            g.SW = compact ? 92 : 124; g.SH = compact ? 78 : 104;
            g.WX = W - M - g.SW / 2 - 12; g.WY = Hb - M - g.SH / 2 - 12;
            g.MS = compact ? 108 : 160;
            g.MX = W - M - g.MS - 4; g.MY = M + 4;
            g.RW = compact ? 150 : 196; g.RH = compact ? 22 : 29;
            g.TY = M + (compact ? 76 : 112);
            g.cw = compact ? 290 : 400; g.ch = compact ? 56 : 76;
            g.WYs = M + g.ch + (compact ? 14 : 20);
            g.nitro = c.createLinearGradient(g.BX, 0, g.BX + g.BW, 0);
            g.nitro.addColorStop(0, '#0891b2'); g.nitro.addColorStop(0.6, '#3ee6ff'); g.nitro.addColorStop(1, '#ffffff');
            g.tower = c.createLinearGradient(M, 0, M + g.RW, 0);
            g.tower.addColorStop(0, 'rgba(6,10,24,0.8)'); g.tower.addColorStop(0.7, 'rgba(6,10,24,0.5)'); g.tower.addColorStop(1, 'rgba(6,10,24,0)');
            g.towerMe = c.createLinearGradient(M, 0, M + g.RW, 0);
            g.towerMe.addColorStop(0, 'rgba(70,140,255,0.75)'); g.towerMe.addColorStop(0.7, 'rgba(70,140,255,0.4)'); g.towerMe.addColorStop(1, 'rgba(70,140,255,0)');
            g.hit = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.95);
            g.hit.addColorStop(0, 'rgba(255,40,40,0)'); g.hit.addColorStop(1, 'rgba(255,40,40,0.6)');
            stripGrad.clear();
            commsGrad = null;
            /* Static layer: soft corner scrims, gauge plates and slot frames. */
            if (!layer) layer = document.createElement('canvas');
            layer.width = Math.max(1, Math.round(cw * dpr));
            layer.height = Math.max(1, Math.round(ch * dpr));
            const s = layer.getContext('2d');
            s.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
            const scrim = (x, y, r, a) => {
                const gr = s.createRadialGradient(x, y, 0, x, y, r);
                gr.addColorStop(0, 'rgba(3,6,16,' + a + ')'); gr.addColorStop(0.55, 'rgba(3,6,16,' + a * 0.45 + ')'); gr.addColorStop(1, 'rgba(3,6,16,0)');
                s.fillStyle = gr; s.fillRect(x - r, y - r, r * 2, r * 2);
            };
            scrim(g.ACx + 70, g.ACy + 40, compact ? 280 : 400, 0.55);
            scrim(g.WX, Hb, compact ? 220 : 320, 0.5);
            scrim(0, 0, compact ? 220 : 320, 0.36);
            scrim(W, 0, compact ? 170 : 240, 0.3);
            s.lineCap = 'round';
            s.beginPath(); s.arc(g.ACx, g.ACy, R - 8, A0, A1);
            s.lineWidth = R * 0.34; s.strokeStyle = 'rgba(5,9,20,0.55)'; s.stroke();
            for (let i = 0; i < TICKS; i++) {
                const a = A0 + (A1 - A0) * i / (TICKS - 1), long = i % 6 === 0, r2 = R - (long ? 20 : 14);
                s.beginPath(); s.moveTo(g.ACx + Math.cos(a) * R, g.ACy + Math.sin(a) * R); s.lineTo(g.ACx + Math.cos(a) * r2, g.ACy + Math.sin(a) * r2);
                s.lineWidth = long ? 4.5 : 3.2; s.strokeStyle = 'rgba(255,255,255,0.15)'; s.stroke();
            }
            const plate = (x, y, w, h, sk) => {
                kit.para(s, x - 3, y - 3, w + 6, h + 6, sk); s.fillStyle = 'rgba(4,8,18,0.78)'; s.fill();
                s.lineWidth = 1.5; s.strokeStyle = 'rgba(255,255,255,0.2)'; s.stroke();
            };
            plate(g.BX, g.nitroY, g.BW, g.BH, g.BS);
            plate(g.BX, g.turboY, g.BW, g.BH, g.BS);
            plate(g.BX, g.dmgY, g.BW * 0.55, g.BH * 0.55, g.BS * 0.6);
        }

        function resize(w, h, ratio) {
            cw = Math.max(320, Math.round(w));
            ch = Math.max(240, Math.round(h));
            dpr = clamp(ratio || 1, 1, 2);
            canvas.width = Math.round(cw * dpr);
            canvas.height = Math.round(ch * dpr);
            /* The canvas is absolute and fills the app root by itself (stylesheet:
               inset 0, width/height 100% so HiDPI backing stores do not overflow).
               An inline pixel size would make the window content overflow,
               which brings a scrollbar and a resize loop with it. */
            layout();
        }

        /* ---- widgets -------------------------------------------------------------------------- */
        function bar(x, y, w, h, sk, frac, fill) {
            if (frac <= 0.001) return;
            kit.para(c, x, y, w * clamp(frac, 0, 1), h, sk);
            c.fillStyle = fill; c.fill();
        }

        function drawSpeed(race, car) {
            const v = car.v, g = G, R = g.R;
            const rpm = clamp(v.rpm / 7200, 0, 1);
            const lit = Math.round(rpm * TICKS);
            const limiter = rpm > 0.9;
            const flick = limiter && !reduced && Math.floor(time * 16) % 2 === 0;
            c.beginPath(); c.arc(g.ACx, g.ACy, R * .76, 0, kit.TAU);
            c.fillStyle = 'rgba(7,15,28,.84)'; c.fill();
            c.lineWidth = 2; c.strokeStyle = '#b2ecff42'; c.stroke();
            c.beginPath(); c.arc(g.ACx, g.ACy, R + 7, A0, A1);
            c.strokeStyle = '#b2ecff59'; c.stroke();
            if (rpm > .01) {
                c.beginPath(); c.arc(g.ACx, g.ACy, R + 7, A0, A0 + (A1 - A0) * rpm);
                c.lineWidth = 3; c.strokeStyle = TCOL[Math.max(0, lit - 1)]; c.stroke();
            }
            if (limiter) {
                c.beginPath(); c.arc(g.ACx, g.ACy, R - 8, A0 + (A1 - A0) * 0.86, A1);
                c.lineWidth = R * 0.22; c.lineCap = 'butt'; c.strokeStyle = 'rgba(255,70,70,' + (flick ? 0.32 : 0.12) + ')'; c.stroke();
            }
            c.lineCap = 'round';
            for (let i = 0; i < lit; i++) {
                const a = A0 + (A1 - A0) * i / (TICKS - 1), long = i % 6 === 0, r2 = R - (long ? 20 : 14);
                c.beginPath(); c.moveTo(g.ACx + Math.cos(a) * R, g.ACy + Math.sin(a) * R); c.lineTo(g.ACx + Math.cos(a) * r2, g.ACy + Math.sin(a) * r2);
                c.lineWidth = long ? 4.5 : 3.2; c.strokeStyle = flick && i > TICKS * 0.8 ? '#ffffff' : TCOL[i]; c.stroke();
            }
            const boosting = v.burst > 0 || v.boost || v.overdrive > 0;
            if (boosting || v.slipstream > 0.35) {
                const gr = c.createRadialGradient(g.ACx, g.ACy + R * 0.1, R * 0.05, g.ACx, g.ACy + R * 0.1, R * 0.72);
                gr.addColorStop(0, v.overdrive > 0 ? 'rgba(255,138,43,0.28)' : boosting ? 'rgba(72,229,255,0.24)' : 'rgba(255,194,51,0.18)');
                gr.addColorStop(1, 'rgba(0,0,0,0)');
                c.fillStyle = gr; c.beginPath(); c.arc(g.ACx, g.ACy + R * 0.1, R * 0.72, 0, kit.TAU); c.fill();
            }
            const speed = Math.max(0, Math.round(AD.vehicleSpeedKmh(v)));
            kit.text(c, String(speed), g.ACx, g.ACy + R * .28, R * (speed >= 100 ? .61 : .71), boosting ? '#ffd66b' : '#ffffff', { align: 'center', weight: 900 });
            kit.text(c, 'km/h', g.ACx, g.ACy + R * .55, R * .16, '#a9d6ff', { align: 'center', weight: 700, spacing: 2, sw: 2 });
            const gear = v.gear === 0 ? 'R' : String(v.gear);
            kit.para(c, g.ACx - R * .18, g.ACy - R * .65, R * .36, R * .31, 5);
            c.fillStyle = flick ? 'rgba(255,77,77,0.42)' : 'rgba(255,194,51,0.18)'; c.fill();
            c.lineWidth = 1.8; c.strokeStyle = flick ? '#ff6b6b' : '#ffc233'; c.stroke();
            kit.text(c, gear, g.ACx + 2, g.ACy - R * .40, R * .26, flick ? '#ffffff' : '#ffc233', { align: 'center', weight: 900, sw: 0 });
            /* Bars: nitro, drift turbo with blue/orange/pink segments, damage pips. */
            const small = compact ? 9 : 11;
            kit.text(c, up(labels.nitro) + '  ' + Math.round(v.nitro * 100), g.BX + g.BS, g.nitroY - 5, small, '#bfeaff', { spacing: 2, weight: 800, sw: 2.5 });
            bar(g.BX, g.nitroY, g.BW, g.BH, g.BS, v.nitro, g.nitro);
            if (v.nitro > 0.98) { kit.para(c, g.BX, g.nitroY, g.BW, g.BH, g.BS); c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.stroke(); }
            const level = v.driftLevel | 0;
            const sling = AD.TRICKS.slingshot, drafting = v.draftTime > 0 && !v.driftCharge && !v.airborne && !v.out;
            const ready = drafting && v.draftTime >= sling.charge && v.vx > sling.minSpeed;
            const tlab = drafting ? tr('trick.slingshot', null, 'Slingshot') : level > 0 ? tr('hud.drift' + level) : tr('controls.drift_turbo');
            kit.text(c, up(tlab) + (ready ? '  »' : ''), g.BX + g.BS, g.turboY - 5, small, ready ? '#ffdc86' : level > 0 ? TURBO[level - 1] : '#bfeaff', { spacing: 2, weight: 800, sw: 2.5 });
            const total = 3.6, gap = 4;
            let sx = g.BX;
            for (let i = 0; i < 3; i++) {
                const w = (g.BW - gap * 2) * (drafting ? 1 / 3 : TURBO_LEN[i] / total);
                const f = clamp(drafting ? 3 * v.draftTime / sling.charge - i : (v.driftCharge - TURBO_AT[i]) / TURBO_LEN[i], 0, 1);
                kit.para(c, sx, g.turboY, w, g.BH, g.BS); c.fillStyle = 'rgba(255,255,255,0.07)'; c.fill();
                if (f > 0) { kit.para(c, sx, g.turboY, w * f, g.BH, g.BS); c.fillStyle = drafting ? (ready ? '#ffcd60' : '#73d8e7') : TURBO[i]; c.fill(); }
                if (ready || level > i) {
                    kit.para(c, sx, g.turboY, w, g.BH, g.BS);
                    if (!reduced && level > i) { c.lineWidth = 4.5; c.strokeStyle = TURBO[i] + '55'; c.stroke(); }
                    c.lineWidth = 2; c.strokeStyle = '#ffffff'; c.stroke();
                }
                sx += w + gap;
            }
            if (turboFlash) {
                const f = turboFlash.t / 0.5;
                c.globalAlpha = f * 0.7;
                kit.para(c, g.BX - 4, g.turboY - 4, g.BW + 8, g.BH + 8, g.BS); c.fillStyle = TURBO[turboFlash.level - 1] || '#fff'; c.fill();
                c.globalAlpha = 1;
            }
            /* Damage as ten pips with a number: green, amber, red. */
            const hp = clamp(1 - v.damage / 100, 0, 1);
            const hcol = hp > 0.6 ? '#8cff6b' : hp > 0.3 ? '#ffc233' : '#ff4d4d';
            const pw = g.BW * 0.55 / 10;
            for (let i = 0; i < 10; i++) {
                if (hp * 10 > i + 0.2 && !(hp < 0.3 && !reduced && Math.floor(time * 6) % 2)) {
                    kit.para(c, g.BX + i * pw, g.dmgY, pw - 2, g.BH * 0.55, g.BS * 0.6); c.fillStyle = hcol; c.fill();
                }
            }
            kit.text(c, String(Math.round(hp * 100)), g.BX + g.BW * 0.55 + 14, g.dmgY + g.BH * 0.55 + 1, small + 1, hcol, { mono: true, weight: 800, sw: 2.5 });
            const ix = g.BX - 9, iy = g.dmgY + g.BH * 0.27;
            c.fillStyle = hcol; c.fillRect(ix - 5, iy - 1.5, 10, 3); c.fillRect(ix - 1.5, iy - 5, 3, 10);
            const factor = AD.earnedDriftZone?.(car);
            if (factor > 1) {
                const x = g.BX, y = g.dmgY - (compact ? 10 : 12);
                kit.para(c, x - 3, y - 20, 86, 25, 7); c.fillStyle = '#38254b'; c.fill();
                kit.para(c, x + 1, y - 16, 4, 16, 5); c.fillStyle = '#ac78e6'; c.fill();
                kit.text(c, '×' + factorFormat.format(factor), x + 17, y, 18, '#eee2ff', { weight: 900, sw: 0 });
            }
        }

        function drawWeapon(race, car) {
            if (!race.weapons) return;
            const g = G, def = car.weapon ? AD.WEAPONS[car.weapon] : null;
            const x0 = g.WX - g.SW / 2, y0 = g.WY - g.SH / 2;
            const rolling = !!def && car.weaponLock > 0;
            const ready = def && !rolling && car.cooldown <= 0.001 && (car.ammo > 0 || car.fuel > 0);
            const col = def ? def.colour : '#6b7a99';
            const pulse = slotPulse > 0 && !reduced ? 1 + slotPulse * 0.1 : 1;
            c.save();
            c.translate(g.WX, g.WY); c.scale(pulse, pulse); c.translate(-g.WX, -g.WY);
            kit.para(c, x0, y0, g.SW, g.SH, 14);
            c.fillStyle = 'rgba(4,8,20,0.7)'; c.fill();
            if (ready) { c.lineWidth = 7; c.strokeStyle = col; c.globalAlpha = 0.28; c.stroke(); c.globalAlpha = 1; }
            c.lineWidth = ready ? 3 : 2; c.strokeStyle = def ? col : 'rgba(150,170,210,0.34)';
            c.stroke();
            const gs = g.SH * 0.66;
            const cx = g.WX + 7, cy = g.WY;
            if (rolling) {
                const ids = AD.WEAPON_IDS, n = ids.length, fi = Math.max(0, ids.indexOf(car.weapon));
                const p = clamp(1 - car.weaponLock / 1.1, 0, 1);
                const q = fi - Math.pow(1 - p, 2.2) * 16;
                const sp = gs * 0.95;
                c.save();
                c.beginPath(); c.rect(x0 + 8, y0 + 3, g.SW - 4, g.SH - 6); c.clip();
                const base = Math.floor(q);
                for (let j = base - 1; j <= base + 2; j++) {
                    const off = (j - q) * sp;
                    c.globalAlpha = clamp(1 - Math.abs(off) / (sp * 0.95), 0, 1);
                    AD.drawWeaponGlyph(c, ids[((j % n) + n) % n], cx, cy + off, gs, dpr * k);
                }
                c.restore();
                c.globalAlpha = 1;
            } else if (def) {
                const frac = def.cooldown > 0 ? clamp(1 - car.cooldown / def.cooldown, 0, 1) : 1;
                const rr = g.SH * 0.46;
                c.beginPath(); c.arc(cx, cy, rr, 0, kit.TAU); c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,0.14)'; c.stroke();
                c.beginPath(); c.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + kit.TAU * frac);
                c.lineWidth = 3.5; c.strokeStyle = frac >= 1 ? col : 'rgba(255,255,255,0.8)'; c.stroke();
                c.globalAlpha = frac >= 1 ? 1 : 0.55;
                AD.drawWeaponGlyph(c, def.id, cx, cy, gs, dpr * k);
                c.globalAlpha = 1;
            } else {
                /* An empty slot is the normal state for most of a race, so it reads as a quiet
                   "collect a crate" plate rather than as an unfinished placeholder. */
                const r = g.SH * 0.27;
                kit.para(c, cx - r, cy - r, r * 2, r * 2, 4);
                c.fillStyle = 'rgba(150,170,210,0.14)'; c.fill();
                c.lineWidth = 2; c.strokeStyle = 'rgba(175,195,235,0.55)'; c.stroke();
                c.beginPath();
                c.moveTo(cx - r * 0.62, cy - r * 0.34); c.lineTo(cx + r * 0.62, cy - r * 0.34);
                c.moveTo(cx - r * 0.62, cy + r * 0.34); c.lineTo(cx + r * 0.62, cy + r * 0.34);
                c.lineWidth = 1.5; c.strokeStyle = 'rgba(175,195,235,0.32)'; c.stroke();
            }
            c.restore();
            if (def && !rolling) {
                kit.text(c, up(weaponName(def.id)), x0 + g.SW + 10, y0 - 9, compact ? 14 : 19, col, { align: 'right', spacing: 1 });
                const n = Math.min(8, def.ammo);
                if (def.ammo > 1) {
                    for (let i = 0; i < n; i++) {
                        kit.para(c, x0 + 14 + i * 9, y0 + g.SH - 11, 6, 7, 3);
                        c.fillStyle = i < car.ammo ? col : 'rgba(255,255,255,0.18)'; c.fill();
                    }
                }
                if (car.fuel > 0) {
                    kit.para(c, x0 + 14, y0 + g.SH - 11, (g.SW - 30) * clamp(car.fuel / 2.5, 0, 1), 6, 3);
                    c.fillStyle = col; c.fill();
                }
                if (hintTimer > 0 && car.weapon === hintWeapon) {
                    const hintText = tr('weapon.' + def.id + '.hint', null, '');
                    if (hintText) {
                        const pw = Math.min(compact ? 190 : 250, Math.max(110, hintText.length * (compact ? 6.2 : 7.4) + 20));
                        const px = x0 + g.SW + 6 - pw, py = y0 + g.SH + 6;
                        c.save();
                        c.globalAlpha = clamp(hintTimer / 0.4, 0, 1);
                        kit.para(c, px, py, pw, compact ? 18 : 22, 6);
                        c.fillStyle = 'rgba(6,10,24,0.84)'; c.fill();
                        c.lineWidth = 1.4; c.strokeStyle = col; c.stroke();
                        kit.text(c, hintText, px + pw / 2 + 2, py + (compact ? 13 : 15), compact ? 10 : 12, '#e2e8f0', { align: 'center', italic: false, weight: 700, sw: 0 });
                        c.restore();
                    }
                }
            }
        }

        /* Style meter above the weapon slot (everything except drift attack). */
        function drawStyle(race, car) {
            const st = car.style;
            if (!st) return;
            const pending = st.raw * st.multiplier, total = st.banked + pending;
            const active = st.drifting || st.timer > 0;
            if (total < 1 && !active) return;
            const g = G, x = g.WX + g.SW / 2 + 8, y = race.weapons ? g.WY - g.SH / 2 - (compact ? 34 : 50) : Hb - M - (compact ? 16 : 22);
            kit.text(c, kit.number(total), x, y, compact ? 26 : 38, active ? '#ffffff' : '#c5d6ee', { align: 'right', weight: 900 });
            if (st.multiplier > 1.01) {
                const m = 'x' + st.multiplier.toFixed(1);
                kit.text(c, m, x - (compact ? 90 : 128), y - 2, compact ? 17 : 22, st.multiplier > 2 ? '#ffc233' : '#3ee6ff', { align: 'right', weight: 900 });
            }
            const link = clamp(st.timer / (AD.STYLE ? AD.STYLE.comboWindow : 1.5), 0, 1);
            kit.text(c, up(labels.style), x, y - (compact ? 24 : 34), 11, '#9fb9d8', { align: 'right', spacing: 2, weight: 800, sw: 2.5 });
            if (active) {
                const w = compact ? 120 : 170;
                kit.para(c, x - w, y + 6, w * (st.drifting ? 1 : link), 5, 5);
                c.fillStyle = st.multiplier > 2 ? '#ffc233' : '#3ee6ff'; c.fill();
            }
        }

        function drawTopLeft(race, car) {
            const x = M, y = M, mode = race.mode;
            const solo = race.cars.length < 2;
            const big = compact ? 44 : 66;
            let tx = x;
            if (!solo && mode !== 'hot_potato' && mode !== 'elimination') {
                const pos = AD.playerPosition(race);
                const pulse = posPulse > 0 && !reduced ? 1 + posPulse * 0.35 : 1;
                kit.text(c, up(labels.position), x + 2, y + 8, 11, '#9fb9d8', { spacing: 2, weight: 800, sw: 2.5 });
                c.save(); c.translate(x, y + big * 1.02 + 4); c.scale(pulse, pulse);
                kit.text(c, String(pos), 0, 0, big, posPulse > 0 ? (posDir > 0 ? '#8cff6b' : '#ff6b6b') : '#ffffff', { weight: 900 });
                const wpos = (() => { c.font = 'italic 900 ' + big + 'px ' + kit.FAM; return c.measureText(String(pos)).width; })();
                kit.text(c, '/' + race.cars.length, wpos + 4, 0, big * 0.4, '#a9c4e4', { weight: 800 });
                c.restore();
                if (posPulse > 0) kit.text(c, posDir > 0 ? '▲' : '▼', x + big * 1.5, y + big * 0.5, big * 0.3, posDir > 0 ? '#8cff6b' : '#ff6b6b', { weight: 900, sw: 3 });
                tx = x + (compact ? 88 : 128);
            }
            const sizeA = compact ? 20 : 27, sizeB = compact ? 18 : 24;
            const timeCol = '#ffffff';
            if (mode === 'drift_attack') {
                const left = race.clock === null ? 0 : race.clock;
                const hot = left <= 10;
                kit.text(c, up(tr('hud.clock')), x + 2, y + 8, 11, '#9fb9d8', { spacing: 2, weight: 800, sw: 2.5 });
                kit.text(c, clockText(left), x, y + (compact ? 48 : 68), compact ? 46 : 68, hot && Math.floor(time * 4) % 2 ? '#ff6b6b' : '#ffffff', { weight: 900, mono: false });
                const st = car.style, score = st ? st.banked + st.raw * st.multiplier : 0;
                const sy = y + (compact ? 90 : 122);
                kit.text(c, up(tr('hud.score')), x + 2, sy - (compact ? 24 : 34), 11, '#9fb9d8', { spacing: 2, weight: 800, sw: 2.5 });
                kit.text(c, kit.number(score), x, sy, compact ? 28 : 40, '#ffd66b', { weight: 900 });
                const medals = race.rules.medals;
                if (medals) {
                    const top = medals.gold * 1.1, w = compact ? 170 : 230, my = sy + 12;
                    kit.para(c, x, my, w, 7, 6); c.fillStyle = 'rgba(255,255,255,0.14)'; c.fill();
                    kit.para(c, x, my, w * clamp(score / top, 0, 1), 7, 6); c.fillStyle = '#ffd66b'; c.fill();
                    let medal = 'none';
                    for (const key of ['bronze', 'silver', 'gold']) {
                        const mx = x + w * medals[key] / top;
                        c.fillStyle = score >= medals[key] ? '#ffffff' : 'rgba(255,255,255,0.5)'; c.fillRect(mx - 1, my - 4, 3, 15);
                        if (score >= medals[key]) medal = key;
                    }
                    kit.text(c, up(tr('medal.' + medal)), x + w + 12, my + 8, 13, medal === 'none' ? '#9fb9d8' : '#ffd66b', { weight: 800, sw: 3 });
                }
                return;
            }
            if (mode === 'elimination') {
                let alive = 0;
                for (const e of race.cars) if (!e.v.out) alive++;
                kit.text(c, up(tr('hud.next_out')), x + 2, y + 8, 11, '#9fb9d8', { spacing: 2, weight: 800, sw: 2.5 });
                const left = race.clock === null ? 0 : race.clock;
                kit.text(c, clockText(left), x, y + (compact ? 46 : 66), compact ? 44 : 64, left <= 10 && Math.floor(time * 4) % 2 ? '#ff6b6b' : '#ffffff', { weight: 900 });
                kit.text(c, alive + '/' + race.cars.length, x + (compact ? 120 : 170), y + (compact ? 44 : 62), compact ? 26 : 36, '#a9c4e4', { weight: 900 });
                return;
            }
            if (mode === 'hot_potato') {
                const b = race.bomb;
                kit.bomb(c, x + 18, y + 26, 16, time);
                if (b.holder >= 0) {
                    kit.text(c, tr('hud.bomb', { name: nameOf(race, b.holder) }), x + 44, y + 22, compact ? 15 : 19, '#ffffff', { weight: 800 });
                    const hot = b.fuse < 4;
                    kit.text(c, Math.max(0, b.fuse).toFixed(1), x + 2, y + (compact ? 70 : 82), compact ? 42 : 60, hot && Math.floor(time * 6) % 2 ? '#ff6b6b' : '#ffc233', { weight: 900 });
                    kit.para(c, x, y + (compact ? 78 : 92), 190, 6, 6); c.fillStyle = 'rgba(255,255,255,0.15)'; c.fill();
                    kit.para(c, x, y + (compact ? 78 : 92), 190 * clamp(b.fuse / Math.max(10, 16 - b.round), 0, 1), 6, 6); c.fillStyle = hot ? '#ff4d4d' : '#ffc233'; c.fill();
                } else {
                    kit.text(c, String(Math.max(0, Math.ceil(b.delay))), x + 2, y + (compact ? 70 : 82), compact ? 42 : 60, '#9fb9d8', { weight: 900 });
                }
                return;
            }
            kit.text(c, tr('hud.lap_of', { lap: Math.min(car.lap + 1, race.laps), total: race.laps }), tx, y + (compact ? 22 : 30), sizeA, '#ffffff', { weight: 900 });
            kit.text(c, AD.formatTime(race.time), tx, y + (compact ? 44 : 60), sizeB, timeCol, { mono: true, weight: 800 });
            if (!compact) {
                kit.text(c, labels.bestLap + ' ' + (isFinite(car.bestLap) ? AD.formatTime(car.bestLap) : '--:--.---'), tx, y + 80, 12, '#9fb9d8', { mono: true, weight: 700, sw: 2.5 });
                /* Sector splits: colour plus a text mark. */
                for (let i = 0; i < 3; i++) {
                    const sx = x + i * 70, sy = y + 90, s = splits[i];
                    const cur = car.sector === i;
                    kit.para(c, sx, sy, 64, 17, 6);
                    c.fillStyle = s ? 'rgba(6,10,24,0.78)' : 'rgba(6,10,24,0.55)'; c.fill();
                    c.lineWidth = cur ? 2 : 1.2; c.strokeStyle = s ? s.colour : (cur ? '#ffffff' : 'rgba(255,255,255,0.25)'); c.stroke();
                    kit.text(c, 'S' + (i + 1) + (s ? ' ' + s.text : ''), sx + 8, sy + 13, 11, s ? s.colour : '#9fb9d8', { weight: 800, sw: 0, mono: true });
                }
            }
            if (mode === 'time_trial' && isFinite(delta.value)) drawDelta(x, y + (compact ? 70 : 126));
        }

        function drawTower(race, car) {
            const order = race.standings && race.standings.length ? race.standings : race.cars;
            if (order.length < 2 || race.mode === 'time_trial') return;
            const g = G, mi = order.indexOf(car);
            const maxRows = compact ? 4 : 6;
            let from = 0;
            if (order.length > maxRows) from = clamp(mi - 1, 0, order.length - maxRows);
            const rows = Math.min(maxRows, order.length);
            for (let r = 0; r < rows; r++) {
                const e = order[from + r], me = e === car, y = g.TY + r * g.RH, h = g.RH - 4;
                const out = e.v.out;
                c.globalAlpha = out ? 0.5 : 1;
                kit.para(c, M, y, g.RW, h, 8); c.fillStyle = me ? g.towerMe : g.tower; c.fill();
                if (race.nextOut === e.index && !out) {
                    kit.para(c, M, y, g.RW, h, 8); c.lineWidth = 2; c.strokeStyle = reduced || Math.floor(time * 5) % 2 ? WARN_RED : '#ffffff'; c.stroke();
                }
                kit.para(c, M + 30, y + 3, 5, h - 6, 3); c.fillStyle = e.v.car.colour; c.fill();
                kit.text(c, String(from + r + 1), M + 14, y + h - 5, compact ? 12 : 15, me ? '#ffffff' : '#c5d6ee', { align: 'center', mono: true, weight: 900, sw: 2.5 });
                kit.text(c, initials(e), M + 42, y + h - 5, compact ? 13 : 16, me ? '#ffffff' : '#dbe7f7', { weight: 800, sw: 2.5 });
                if (out) { c.fillStyle = '#ff6b6b'; c.fillRect(M + 40, y + h * 0.55, 34, 2); }
                if (!me && !out) {
                    /* The grid sits across the line: wrap the gap into half a lap either way. */
                    const L = race.track.length, raw = e.progress - car.progress;
                    const diff = ((raw + L / 2) % L + L) % L - L / 2;
                    const d = Math.round(Math.abs(diff));
                    kit.text(c, (diff > 0 ? '▲' : '▼') + d + 'm', M + g.RW - 4, y + h - 5, compact ? 11 : 13, '#c5d6ee', { align: 'right', mono: true, weight: 700, sw: 2.5 });
                }
                if (e.finished) kit.flag(c, M + g.RW - 12, y + h / 2, 6);
                else if (race.bomb && race.bomb.holder === e.index) kit.bomb(c, M + g.RW - 14, y + h / 2 + 1, 7, time);
                c.globalAlpha = 1;
            }
        }

        function drawCountdown(race) {
            const green = race.state !== 'countdown';
            if (green && goT <= 0) return;
            const cx = W / 2, cy = compact ? 40 : 56;
            const lit = green ? 5 : clamp(Math.floor((3.2 - race.countdown) / 0.64) + 1, 0, 5);
            const sp = compact ? 34 : 50, rr = compact ? 11 : 17;
            const edge = 2 * sp + rr + 14;
            c.save();
            if (green) c.globalAlpha = clamp(goT, 0, 1);
            kit.para(c, cx - edge, cy - rr - 9, 2 * edge, 2 * rr + 18, 5);
            c.fillStyle = '#0a1422ee'; c.fill();
            c.lineWidth = 2; c.strokeStyle = '#a0b7d5'; c.stroke();
            c.fillStyle = '#b7b1a5';
            for (const side of [-1, 1]) c.fillRect(cx + side * (edge - 5), cy - 1.5, 3, 3);
            for (let i = 0; i < 5; i++) {
                const x = cx + (i - 2) * sp, on = i < lit;
                c.beginPath(); c.arc(x, cy + 1, rr + 5, 0, kit.TAU); c.fillStyle = '#080d14'; c.fill();
                if (on) {
                    c.beginPath(); c.arc(x, cy, rr + 4, 0, kit.TAU);
                    c.fillStyle = green ? '#31ff7a50' : '#ff493d50'; c.fill();
                }
                c.beginPath(); c.arc(x, cy, rr, 0, kit.TAU);
                c.fillStyle = on ? (green ? '#23ce71' : '#e63743') : '#28323d'; c.fill();
                c.fillStyle = on ? (green ? '#c1ffcf' : '#ffc3ad') : '#454e58';
                for (let row = -1; row <= 1; row++) for (let col = -1; col <= 1; col++) {
                    c.fillRect(x + col * rr * .46 - 1.5, cy + row * rr * .46 - 1.5, 3, 3);
                }
                c.beginPath(); c.arc(x, cy, rr - 2, Math.PI * 1.14, Math.PI * 1.8);
                c.strokeStyle = on ? '#ffffffb0' : '#636d78'; c.stroke();
            }
            const n = Math.ceil(race.countdown);
            const accent = green ? '#78ffb4' : '#ff6045';
            c.fillStyle = accent; c.fillRect(cx - edge, cy + rr + 8, 2 * edge * lit / 5, 3);
            if (green || (n >= 1 && n <= 3)) {
                const s = green || reduced ? 1 : 1 + .18 * Math.exp((race.countdown - n) * 7);
                c.translate(cx, cy + rr + (compact ? 47 : 66)); c.scale(s, s);
                kit.text(c, green ? labels.ready || 'GO!' : String(n), 0, 0, compact ? 38 : 56,
                    green ? accent : '#fff', { align: 'center', weight: 900, stroke: '#09121e', sw: 8 });
            }
            c.restore();
        }

        function strip(y, text, sub, col, icon, angle) {
            let gr = stripGrad.get(col);
            if (!gr) {
                gr = c.createLinearGradient(W / 2 - 230, 0, W / 2 + 230, 0);
                gr.addColorStop(0, 'rgba(6,10,22,0)'); gr.addColorStop(0.2, 'rgba(6,10,22,0.82)'); gr.addColorStop(0.8, 'rgba(6,10,22,0.82)'); gr.addColorStop(1, 'rgba(6,10,22,0)');
                stripGrad.set(col, gr);
            }
            const h = compact ? 26 : 34;
            c.fillStyle = gr; c.fillRect(W / 2 - 230, y, 460, h);
            c.fillStyle = col; c.fillRect(W / 2 - 150, y, 300, 2); c.fillRect(W / 2 - 150, y + h - 2, 300, 2);
            const r = h * 0.38;
            if (icon === 'bomb') kit.bomb(c, W / 2 - 170, y + h / 2, r, time);
            else if (icon === 'arrow') kit.arrow(c, W / 2 - 170, y + h / 2, r, angle || 0, col);
            else kit.warn(c, W / 2 - 170, y + h / 2, r, col);
            kit.text(c, text, W / 2 - 138, y + h - (compact ? 7 : 9), compact ? 15 : 19, '#ffffff', { weight: 900, sw: 3.5, stroke: 'rgba(4,8,18,0.9)' });
            if (sub) kit.text(c, sub, W / 2 + 190, y + h - (compact ? 7 : 9), compact ? 13 : 16, col, { align: 'right', mono: true, weight: 800, sw: 3 });
            return y + h + 6;
        }

        function bearing(race, tx, ty, pose) {
            const me = race.cars[0].v, th = AD.screenRotation(pose ? pose.heading : me.psi);
            const dx = tx - me.x, dy = ty - me.y;
            return Math.atan2(dx * Math.cos(th) - dy * Math.sin(th), -(dx * Math.sin(th) + dy * Math.cos(th)));
        }

        /* Warnings come straight from live state so they vanish the moment the threat does. */
        function drawWarnings(race, car, pose) {
            let y = G.WYs, count = 0;
            const me = car.v, blink = reduced || Math.floor(time * 6) % 2 === 0;
            const add = (text, sub, col, icon, angle) => { if (count < 2) { y = strip(y, text, sub, col, icon, angle); count++; } };
            if (race.bomb && race.bomb.holder === 0) add(up(tr('hud.have_bomb')), me.hasBomb ? Math.max(0, race.bomb.fuse).toFixed(1) + ' s' : '', blink ? WARN_RED : WARN_AMBER, 'bomb');
            for (const p of race.projectiles) {
                if ((p.type === 'rocket' || p.type === 'shrink_bolt' || (p.type === 'sticky' && p.stuck < 0)) && p.target === 0 && p.owner !== 0) {
                    const wId = p.type === 'shrink_bolt' ? 'shrink_ray' : p.type === 'sticky' ? 'sticky_bomb' : 'rocket';
                    const col = p.type === 'shrink_bolt' ? '#e879f9' : (blink ? WARN_RED : WARN_AMBER);
                    add(up(weaponName(wId)), Math.round(Math.hypot(p.x - me.x, p.y - me.y)) + ' m', col, 'arrow', bearing(race, p.x, p.y, pose));
                    break;
                }
            }
            for (const b of race.beams) {
                if (b.type !== 'rail_aim' || b.car === 0) continue;
                const dx = b.x2 - b.x, dy = b.y2 - b.y, len2 = dx * dx + dy * dy || 1;
                const u = clamp(((me.x - b.x) * dx + (me.y - b.y) * dy) / len2, 0, 1);
                if (Math.hypot(b.x + dx * u - me.x, b.y + dy * u - me.y) < 9) { add(up(weaponName('railgun')), '', WARN_RED, 'arrow', bearing(race, b.x, b.y, pose)); break; }
            }
            for (const h of race.hazards) {
                if ((h.type === 'cow_shadow' || h.type === 'anvil_shadow') && h.owner !== 0 && h.land > 0 && Math.hypot(h.x - me.x, h.y - me.y) < 90) {
                    add(up(weaponName(h.type === 'anvil_shadow' ? 'anvil' : 'cow')), h.land.toFixed(1) + ' s', h.type === 'anvil_shadow' && blink ? WARN_RED : WARN_AMBER, 'arrow', bearing(race, h.x, h.y, pose));
                    break;
                }
            }
            if (me.towedBy >= 0) add(up(weaponName('harpoon')), '', WARN_RED, 'warn');
            if (race.mode === 'elimination' && race.nextOut >= 0 && race.elimination && race.elimination.warned) {
                add(up(tr('hud.next_out')) + ' ' + (race.nextOut === 0 ? '' : initials(race.cars[race.nextOut])), race.clock !== null ? Math.ceil(race.clock) + ' s' : '', race.nextOut === 0 && blink ? WARN_RED : WARN_AMBER, 'warn');
            }
            if (race.sweeper && race.clock !== null && race.mode !== 'drift_attack') {
                add(tr('hud.sweeper', { seconds: Math.ceil(race.clock) }), '', WARN_AMBER, 'warn');
            }
            if (wrongWay > 1.0) add(up(tr('hud.wrong_way')), '', WARN_RED, 'warn');
            for (let i = animalWarn.length - 1; i >= 0 && count < 2; i--) {
                const a = animalWarn[i], d = Math.round(Math.hypot(a.x - me.x, a.y - me.y));
                if (d < 260) add(up(tr(a.spider ? 'hud.spider_ahead' : 'hud.animals_ahead')), d + ' m', a.spider ? WARN_RED : WARN_AMBER, 'warn');
            }
        }

        function drawStatus(car) {
            const v = car.v, items = [];
            if (v.shield > 0) items.push([tr('hud.shield'), v.shield / 4, '#5eead4']);
            if (v.disabled > 0) items.push([weaponName('emp'), v.disabled / 2.0, '#38bdf8']);
            if (v.frozen > 0) items.push([tr('hud.frozen'), v.frozen / 1.35, '#bae6fd']);
            if (v.toast > 0) items.push([tr('hud.toast'), v.toast / 1.8, '#fb923c']);
            if (v.steerWobble > 0) items.push([tr('hud.disco'), v.steerWobble / 0.5, '#f472b6']);
            if (v.cloak > 0) items.push([tr('hud.cloak'), v.cloak / 3, '#99f6e4']);
            if (v.overdrive > 0) items.push([tr('hud.overdrive'), v.overdrive / 3, '#f97316']);
            if (v.webbed > 0) items.push([tr('hud.webbed'), 1 - v.webbed, '#e2e8f0']);
            if (v.shrunk > 0) items.push([tr('hud.mini'), v.shrunk / 4.5, '#e879f9']);
            if (v.squashed > 0) items.push([tr('hud.squashed'), v.squashed / 1.6, '#94a3b8']);
            if (!items.length) return;
            const w = compact ? 86 : 118, gap = 8, total = items.length * (w + gap) - gap;
            let x = W / 2 - total / 2;
            const y = Hb - M - (compact ? 14 : 18);
            for (const it of items) {
                kit.para(c, x, y, w, compact ? 18 : 22, 7); c.fillStyle = 'rgba(6,10,24,0.78)'; c.fill();
                c.lineWidth = 1.6; c.strokeStyle = it[2]; c.stroke();
                kit.para(c, x, y + (compact ? 15 : 19), w * clamp(it[1], 0, 1), 3, 3); c.fillStyle = it[2]; c.fill();
                kit.text(c, up(it[0]), x + w / 2 + 3, y + (compact ? 13 : 16), compact ? 10 : 12, '#ffffff', { align: 'center', weight: 800, sw: 0, spacing: 1 });
                x += w + gap;
            }
        }

        function drawComms(dt) {
            if (!comms && queue.length) {
                comms = queue.shift();
            }
            if (!comms) return;
            comms.age += dt;
            if (comms.age >= comms.life) { comms = null; return; }
            const g = G, w = g.cw, h = g.ch, x = W / 2 - w / 2;
            const inP = clamp(comms.age / 0.28, 0, 1), out = clamp((comms.life - comms.age) / 0.3, 0, 1);
            const e = 1 - Math.pow(1 - inP, 3);
            const oy = reduced ? 0 : -(1 - e) * (h + M);
            c.save();
            c.globalAlpha = Math.min(reduced ? inP : 1, out);
            c.translate(0, oy);
            const y = M;
            const accent = comms.accent;
            kit.para(c, x, y, w, h, 14);
            if (!commsGrad) {
                commsGrad = c.createLinearGradient(x, 0, x + w, 0);
                commsGrad.addColorStop(0, 'rgba(8,12,30,0.9)'); commsGrad.addColorStop(1, 'rgba(8,12,30,0.55)');
            }
            c.fillStyle = commsGrad; c.fill();
            c.fillStyle = accent; c.fillRect(x + 14, y, w - 14, 3);
            const ps = h + 8, bob = reduced || comms.age > comms.life - 0.5 ? 0 : Math.sin(comms.age * 15) * 1.4;
            AD.drawPortrait(c, comms.driverId, x - 8, y - 4 + bob, ps, dpr * k);
            const tx = x + ps + 6;
            let ty = y + (compact ? 18 : 22);
            if (comms.name) { kit.text(c, up(comms.name), tx, ty, compact ? 11 : 13, accent, { weight: 900, spacing: 1.5, sw: 2.5 }); ty += compact ? 16 : 20; }
            for (let i = 0; i < comms.lines.length; i++) {
                kit.text(c, comms.lines[i], tx, ty + i * (compact ? 15 : 19), compact ? 13 : 16, '#ffffff', { italic: false, weight: 700, sw: 0 });
            }
            c.restore();
        }

        function drawChain(car) {
            const v = car.v, st = car.tricks;
            if (!v.airborne || !st || !(st.chainPoints > 0)) return;
            kit.text(c, '+' + kit.number(st.chainPoints) + (st.chain > 1 ? '  x' + st.chain : ''), W / 2, H * 0.64, compact ? 22 : 30, '#ffffff', { align: 'center', weight: 900 });
        }

        /* ---- render --------------------------------------------------------------------------- */
        function drawSpeedLines(race, v) {
            if (reduced || race.state !== 'running' || v.out) return;
            const speedK = clamp((AD.vehicleSpeedKmh(v) - 185) / 110, 0, 1) * 0.65;
            const over = v.overdrive > 0, boost = v.boost || v.burst > 0;
            const k = Math.max(speedK, boost ? 0.8 : 0, over ? 0.95 : 0) * (v.airborne ? 0.85 : 1);
            if (k <= 0.04) return;
            const cx = W * 0.5, cy = H * 0.46, n = 22, col = over ? '#ffb347' : boost ? '#70e8ff' : '#ffffff';
            c.save(); c.strokeStyle = col; c.lineCap = 'round';
            for (let i = 0; i < n; i++) {
                const a = (i / n) * kit.TAU + Math.sin(i * 4.7) * 0.08;
                const u = (race.time * (3.2 + (i % 3) * 0.9) + i * 0.41) % 1;
                const r0 = Math.max(W, H) * (0.37 + u * 0.14), r1 = r0 + Math.max(W, H) * (0.045 + k * 0.065);
                c.globalAlpha = Math.sin(Math.PI * u) * 0.24 * k;
                c.lineWidth = 1.2 + (i % 2) * 1.0 * k;
                c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.68); c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.68); c.stroke();
            }
            c.restore();
        }

        function drawDraftWind(race, v) {
            if (reduced || race.state !== 'running' || v.airborne || v.out) return;
            const release = Math.max(0, 1 - (race.time - slingAt) / .55);
            const wake = Math.min(1, v.draftTime / AD.TRICKS.slingshot.charge) * v.slipstream;
            if (wake < .05 && !release) return;
            c.save();
            c.fillStyle = release ? '#ffe2a2' : '#b9eafa';
            for (let i = 0; i < 8; i++) {
                const side = i % 2 ? 1 : -1;
                const u = (race.time * 1.7 + i * .381) % 1;
                const x = W * (.5 + side * (.30 + .24 * u));
                const y = H * (.30 + .092 * Math.floor(i / 2) + .026 * (i % 2));
                const dx = side * W * (.032 + .060 * release), dy = (y - H * .46) * .27;
                c.globalAlpha = Math.sin(Math.PI * u) * (.34 * wake + .62 * release);
                c.beginPath(); c.moveTo(x - dx, y - dy);
                c.quadraticCurveTo(x, y + 1.4, x + dx, y + dy);
                c.lineTo(x, y - 1.4); c.closePath(); c.fill();
            }
            c.restore();
        }

        function drawTargetReticle(race, car, pose, opts) {
            if (!pose || race.state !== 'running' || typeof AD.lockTarget !== 'function') return;
            const lock = AD.lockTarget(race, car);
            if (!lock || !lock.car || !lock.car.v) return;
            const tv = lock.car.v;
            let sx, sy;
            if (opts && opts.is2D && typeof AD.project2D === 'function') {
                const p = AD.project2D(pose, tv.x, tv.y, W, H);
                sx = p[0]; sy = p[1];
                if (sx < 18 || sx > W - 18 || sy < 18 || sy > H - 18) return;
            } else if (typeof AD.projectToScreen === 'function') {
                const ndc = AD.projectToScreen(pose, tv.x, (tv.roadZ || 0) + (tv.z || 0) + 1.0, tv.y, W / Math.max(1, H));
                if (!ndc.visible || ndc.depth <= 1) return;
                sx = (ndc.x * 0.5 + 0.5) * W;
                sy = (-ndc.y * 0.5 + 0.5) * H;
            } else return;
            const pulse = reduced ? 1 : 1 + 0.08 * Math.sin(time * 16);
            const r = (compact ? 18 : 24) * pulse, seg = 7;
            const col = lock.weapon === 'shrink_ray' ? '#e879f9' : '#fb7185';
            c.save();
            c.strokeStyle = col; c.lineWidth = 2.4; c.lineCap = 'round';
            for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
                c.beginPath();
                c.moveTo(sx + dx * (r - seg), sy + dy * r);
                c.lineTo(sx + dx * r, sy + dy * r);
                c.lineTo(sx + dx * r, sy + dy * (r - seg));
                c.stroke();
            }
            kit.text(c, up(tr('hud.lock')) + ' ' + lock.dist + 'M', sx, sy - r - 6, compact ? 9 : 11, col, { align: 'center', mono: true, weight: 900, sw: 3 });
            c.restore();
        }

        function drawHitConfirm() {
            if (hitConfirmT <= 0) return;
            const cx = W / 2, cy = H * 0.44, a = clamp(hitConfirmT / 0.2, 0, 1);
            const r0 = 7, r1 = 16;
            c.save();
            c.globalAlpha = a;
            c.strokeStyle = hitConfirmStreak >= 2 ? '#ffd23c' : '#ffffff';
            c.lineWidth = 3; c.lineCap = 'round';
            for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
                c.beginPath(); c.moveTo(cx + dx * r0, cy + dy * r0); c.lineTo(cx + dx * r1, cy + dy * r1); c.stroke();
            }
            kit.text(c, up(hitConfirmStreak >= 2 ? tr('hud.hit_streak', { n: hitConfirmStreak }) : tr('hud.hit_confirm')),
                cx, cy + 28, compact ? 11 : 13, hitConfirmStreak >= 2 ? '#ffd23c' : '#ffffff', { align: 'center', weight: 900, sw: 3 });
            c.restore();
        }

        /* A new race (restart, next cup track) starts with a clean slate. */
        function adopt(race) {
            if (race === curRace) return;
            curRace = race;
            slingAt = -Infinity;
            lastWeaponId = null; lastWeaponLock = 0; hintWeapon = null; hintTimer = 0; hitConfirmT = 0; hitConfirmStreak = 0;
            for (let i = 0; i < 3; i++) { splits[i] = null; prevBest[i] = Infinity; }
            callouts.clear(); queue.length = 0; comms = null; animalWarn.length = 0;
            delta = newDelta();
            posPulse = 0; slotPulse = 0; hitFlash = 0; goT = 0; clockBig = null; turboFlash = null; blast = 0; wrongWay = 0;
        }

        function render(race, dt, settings, pose, opts) {
            adopt(race);
            if (!layer) layout();
            time += dt;
            if (time - mqAt > 1) {
                mqAt = time;
                reduced = !!(settings && settings.reducedMotion) ||
                    !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            }
            const car = race.cars[0], v = car.v;
            updateDelta(race, car);
            posPulse = Math.max(0, posPulse - dt * 1.4);
            slotPulse = Math.max(0, slotPulse - dt * 3);
            hitFlash = Math.max(0, hitFlash - dt * 2.6);
            blast = Math.max(0, blast - dt * 1.6);
            goT = Math.max(0, goT - dt);
            hintTimer = Math.max(0, hintTimer - dt);
            hitConfirmT = Math.max(0, hitConfirmT - dt);
            if (car.weapon && (car.weaponLock || 0) <= 0 && (car.weapon !== lastWeaponId || lastWeaponLock > 0)) {
                hintWeapon = car.weapon;
                hintTimer = 2.8;
            }
            lastWeaponId = car.weapon || null;
            lastWeaponLock = car.weaponLock || 0;
            if (turboFlash && (turboFlash.t -= dt) <= 0) turboFlash = null;
            if (clockBig && (clockBig.t += dt) > 0.95) clockBig = null;
            for (let i = animalWarn.length - 1; i >= 0; i--) if ((animalWarn[i].t -= dt) <= 0) animalWarn.splice(i, 1);
            callouts.update(dt);
            /* Wrong way: moving against the track direction for a moment. */
            if (race.state === 'running' && Math.abs(v.vx) > 5) {
                const p = AD.pointAt(race.track, car.lastS || 0);
                const dir = v.psi + (v.vx < 0 ? Math.PI : 0);
                wrongWay = Math.cos(dir) * p.tx + Math.sin(dir) * p.ty < -0.3 ? wrongWay + dt : 0;
            } else wrongWay = 0;

            c.setTransform(dpr, 0, 0, dpr, 0, 0);
            c.clearRect(0, 0, cw, ch);
            c.drawImage(layer, 0, 0, cw, ch);
            c.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);

            if (hitFlash > 0) { c.globalAlpha = hitFlash; c.fillStyle = G.hit; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
            if (blast > 0) { c.globalAlpha = blast * 0.5; c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
            drawSpeedLines(race, v);
            drawDraftWind(race, v);
            drawTargetReticle(race, car, pose, opts);
            drawHitConfirm();
            drawSpeed(race, car);
            drawWeapon(race, car);
            if (race.mode !== 'drift_attack') drawStyle(race, car);
            drawTopLeft(race, car);
            drawTower(race, car);
            if (opts && opts.lookBack) {
                kit.para(c, W / 2 - 74, M + 2, 148, compact ? 20 : 24, 6);
                c.fillStyle = 'rgba(6,10,24,0.82)'; c.fill();
                c.lineWidth = 1.6; c.strokeStyle = '#3ee6ff'; c.stroke();
                kit.text(c, '◀ ' + up(tr('hud.rear_view')) + ' ▶', W / 2 + 3, M + (compact ? 16 : 19), compact ? 10 : 12, '#3ee6ff', { align: 'center', weight: 900, sw: 0, spacing: 1 });
            }
            AD.drawMinimap(c, race, G.MX, G.MY, G.MS, pose ? pose.heading : v.psi, time);
            const cond = race.conditions && race.conditions.state;
            if (cond && cond.kind !== 'clear' && cond.intensity > 0.05) {
                kit.text(c, up(tr('weather.' + cond.kind)) + ' ' + Math.round(cond.intensity * 100) + '%', G.MX + G.MS, G.MY + G.MS + 20, compact ? 11 : 13, '#bfeaff', { align: 'right', spacing: 1.5, weight: 800, sw: 3 });
            }
            drawCountdown(race);
            drawComms(dt);
            if (race.state !== 'countdown') drawWarnings(race, car, pose);
            if (clockBig && race.state === 'running') {
                const s = reduced ? 1 : 1 + 0.5 * Math.exp(-clockBig.t * 8);
                c.save(); c.translate(W / 2, H * 0.3); c.scale(s, s);
                c.globalAlpha = clamp(1 - (clockBig.t - 0.6) / 0.35, 0, 1);
                kit.text(c, String(clockBig.sec), 0, 0, compact ? 80 : 130, '#ff6b6b', { align: 'center', weight: 900, sw: 12 });
                c.restore();
            }
            callouts.draw(c, W / 2, H * 0.54, reduced);
            drawChain(car);
            drawStatus(car);
            c.setTransform(1, 0, 0, 1, 0, 0);
        }

        /* ---- events ------------------------------------------------------------------------------ */
        function event(evt, race) {
            if (race) adopt(race);
            const me = evt.car === 0, sz = compact ? 0.72 : 1;
            const say = (text, colour, size, sub, life) => callouts.push({ text: text, colour: colour, size: Math.round(size * sz), sub: sub, life: life });
            switch (evt.type) {
                case 'go': goT = 1.1; break;
                case 'perfect_start': if (me) say(tr('hud.perfect_start'), '#3ee6ff', 58, '+' + kit.number(evt.points || 0)); break;
                case 'wheelspin': if (me) say(tr('hud.wheelspin'), '#ffb066', 44); break;
                case 'lap': {
                    for (let i = 0; i < 3; i++) splits[i] = null;
                    const best = race.cars[0].bestLap;
                    say(tr('hud.lap_of', { lap: Math.min(evt.lap + 1, race.laps), total: race.laps }), '#ffffff', 56,
                        AD.formatTime(evt.time) + (evt.time <= best + 1e-6 ? '  ★ ' + labels.bestLap : ''), 2.2);
                    break;
                }
                case 'final_lap': say(tr('hud.final_lap'), WARN_AMBER, 68, '', 2.4); break;
                case 'sector': {
                    const i = evt.index, prev = prevBest[i];
                    let text, colour;
                    if (!isFinite(prev)) { text = evt.time.toFixed(1); colour = '#7dd3fc'; }
                    else if (evt.time <= prev) { text = '-' + (prev - evt.time).toFixed(2); colour = '#c084fc'; }
                    else { text = '+' + (evt.time - prev).toFixed(2); colour = '#ffb066'; }
                    prevBest[i] = Math.min(prev, evt.time);
                    splits[i] = { text: text, colour: colour };
                    break;
                }
                case 'position': posPulse = 1; posDir = evt.to < evt.from ? 1 : -1; break;
                case 'respawn': if (me) say(tr('hud.respawn'), '#bfeaff', 38); break;
                case 'drift_level': if (me) turboFlash = { level: evt.level, t: 0.5 }; break;
                case 'style_bank': if (me) say('+' + kit.number(evt.points), evt.multiplier > 2 ? WARN_AMBER : '#3ee6ff', 44, 'x' + evt.multiplier.toFixed(1)); break;
                case 'near_miss': if (me) say(tr('hud.near_miss'), '#ffb066', 38, '+' + kit.number(evt.bonus || 0)); break;
                case 'slingshot':
                    if (me) { slingAt = curRace?.time ?? -Infinity; say(tr('hud.slingshot'), '#ffdc86', 52, '+' + kit.number(evt.points || 0)); }
                    break;
                case 'trick': if (me) say(tr('trick.' + evt.id), TRICK_COL[evt.id] || '#a78bfa', 54, '+' + kit.number(evt.points), 1.7); break;
                case 'landing':
                    if (me) { const q = evt.quality; say(tr('landing.' + (q === 'crash' ? 'pancake' : q)), LAND_COL[q] || '#fff', q === 'perfect' ? 62 : 50, evt.points ? '+' + kit.number(evt.points) : '', 1.6); }
                    break;
                case 'reverse_hero': if (me) say(tr('trick.reverse_hero'), '#fde047', 46, '+' + kit.number(evt.points || 0)); break;
                case 'j_turn': if (me) say(tr('trick.j_turn'), '#fde047', 50, '+' + kit.number(evt.points || 0)); break;
                case 'boost_pad':
                    if (me) say(tr(evt.superTurbo ? 'hud.super_turbo' : 'hud.boost'), WARN_AMBER, evt.superTurbo ? 58 : 42,
                        evt.points ? '+' + kit.number(evt.points) : '', 1.0);
                    break;
                case 'gift': if (me) say(tr('gift.' + evt.bonus), '#ffd879', 44, '', 1.4); break;
                case 'animal_cross': {
                    /* One row per crossing: a repeat of the same crossing, or a neighbour within 14 m, only refreshes it. */
                    const same = animalWarn.find(a => (evt.crossing !== undefined && a.id === evt.crossing) || Math.hypot(a.x - evt.x, a.y - evt.y) < 14);
                    if (same) same.t = 4; else animalWarn.push({ x: evt.x, y: evt.y, t: 4, id: evt.crossing });
                    if (animalWarn.length > 4) animalWarn.shift();
                    break;
                }
                case 'spider_cross': {
                    const row = animalWarn.find(a => a.spider);
                    if (row) { row.x = evt.x; row.y = evt.y; row.t = 4; } else animalWarn.push({ x: evt.x, y: evt.y, t: 4, spider: true });
                    if (animalWarn.length > 4) animalWarn.shift();
                    break;
                }
                case 'zombie_hit': if (me) say(tr('hud.zombie_hit'), '#a3e635', 52, '+' + kit.number(evt.points || 0)); break;
                case 'spider_hit': if (me) { hitFlash = 0.8; say(tr('hud.spider_hit'), '#f87171', 56, '', 1.6); } break;
                case 'spider_web': if (me) { hitFlash = 0.35; say(tr('hud.spider_web'), '#e2e8f0', 46, '', 1.4); } break;
                case 'spider_web_snap': if (me) say(tr('hud.spider_web_snap'), '#8cff6b', 38, '', 1.0); break;
                case 'animal_hit': if (me) say(tr('hud.cow_bowling'), '#f8fafc', 52, '+' + kit.number(evt.points || 0)); break;
                case 'strike': if (me) say(tr('hud.strike'), '#ffd66b', 78, 'x' + evt.count, 2.0); break;
                case 'pickup': if (me) slotPulse = 1; break;
                case 'hit':
                    if (evt.car === 0) {
                        hitFlash = evt.heavy ? 0.9 : 0.55;
                        if (evt.weapon && AD.WEAPONS[evt.weapon] && evt.by !== 0) say(weaponName(evt.weapon), '#ff7a7a', 40, '', 1.2);
                    } else if (evt.by === 0) {
                        hitConfirmT = 0.45;
                        if (race && race.cars && race.cars[0] && (race.cars[0].hitStreak || 0) < 2) hitConfirmStreak = 1;
                    }
                    break;
                case 'hit_streak':
                    if (me) {
                        hitConfirmT = 0.65;
                        hitConfirmStreak = evt.streak || 2;
                        say(tr('hud.hit_streak', { n: hitConfirmStreak }), '#ffd23c', 48, evt.bonus ? '+' + kit.number(evt.bonus) : '', 1.6);
                    }
                    break;
                case 'clean_lap':
                    if (me) say(tr('hud.clean_lap'), '#5eead4', 48, evt.bonus ? '+' + kit.number(evt.bonus) : '', 1.8);
                    break;
                case 'banana_slip':
                    if (me) { hitFlash = 0.45; say(weaponName('banana'), '#fde047', 44, '', 1.2); }
                    break;
                case 'shrink_hit':
                    if (me) { hitFlash = 0.6; say(weaponName('shrink_ray'), '#e879f9', 46, '', 1.4); }
                    break;
                case 'trampoline_bounce':
                    if (me) say(weaponName('trampoline'), '#fb7185', 44, '', 1.1);
                    break;
                case 'emp_hit':
                    if (evt.car === 0 && evt.by !== 0) {
                        hitFlash = 0.65;
                        say(weaponName('emp'), '#38bdf8', 42, '', 1.2);
                    }
                    break;
                case 'frost_burst':
                    if (evt.frozen > 0 && evt.by !== 0 && race && race.cars[0] && race.cars[0].v.frozen > 0 &&
                        AD.distance(evt.x, evt.y, race.cars[0].v.x, race.cars[0].v.y) < (evt.r || 8) + 0.5) {
                        hitFlash = 0.55;
                        say(tr('hud.frozen'), '#bae6fd', 42, '', 1.2);
                    }
                    break;
                case 'horn':
                    if (Array.isArray(evt.victims) && evt.victims.includes(0) && evt.car !== 0) {
                        hitFlash = 0.65;
                        say(weaponName('air_horn'), '#fbbf24', 42, '', 1.1);
                    }
                    break;
                case 'harpoon_attach':
                    if (evt.target === 0 && evt.car !== 0) {
                        hitFlash = 0.45;
                        say(weaponName('harpoon'), '#94a3b8', 38, '', 1.1);
                    }
                    break;
                case 'toast': if (me) say(tr('hud.toast'), '#fb923c', 50); break;
                case 'elimination_warn': if (race) say(tr('hud.next_out'), evt.car === 0 ? WARN_RED : WARN_AMBER, evt.car === 0 ? 62 : 40, nameOf(race, evt.car), 2.0); break;
                case 'eliminated': if (race) say(tr('hud.eliminated', { name: nameOf(race, evt.car) }), evt.car === 0 ? WARN_RED : '#ffffff', evt.car === 0 ? 62 : 40, 'P' + evt.position, 2.2); break;
                case 'bomb_given': if (race) say(evt.car === 0 ? tr('hud.have_bomb') : tr('hud.bomb', { name: nameOf(race, evt.car) }), evt.car === 0 ? WARN_RED : WARN_AMBER, evt.car === 0 ? 58 : 38, evt.car === 0 ? tr('hud.pass_it') : '', 2.2); break;
                case 'bomb_pass': if (evt.to === 0) say(tr('hud.have_bomb'), WARN_RED, 54, tr('hud.pass_it'), 1.8); break;
                case 'bomb_blast': blast = 1; break;
                case 'clock': clockBig = { sec: evt.seconds, t: 0 }; break;
                case 'sweeper': say(tr('hud.sweeper', { seconds: (race && race.rules && race.rules.sweeper) || 45 }), WARN_AMBER, 40, '', 2.4); break;
                default: break;
            }
        }

        function radio(msg) {
            if (!msg || !msg.text) return;
            const d = AD.DRIVERS.find(e => e.id === msg.driverId) || null;
            c.font = '700 ' + (compact ? 13 : 16) + 'px ' + kit.FAM;
            const lines = kit.wrap(c, msg.text, G.cw - G.ch - 28, 2);
            const item = {
                driverId: msg.driverId || 'marshal', name: d ? d.name : (msg.name || ''), lines: lines, age: 0,
                life: 4, accent: d ? d.portrait.helmet : '#facc15'
            };
            if (comms && comms.age < comms.life - 0.5) { queue.length = 0; queue.push(item); } else { comms = item; }
        }

        return {
            resize: resize,
            /* Reserve the lowest px of the canvas for on-screen touch controls. */
            setInset(px) { px = Math.max(0, px | 0); if (px !== inset) { inset = px; layout(); } },
            event: event,
            radio: radio,
            showMessage(value, seconds) { callouts.push({ text: value, colour: '#ffe6a8', size: 38, life: seconds || 1.6 }); },
            popup(value, colour) { callouts.push({ text: value, colour: colour || '#ffffff', size: 34, life: 1.4 }); },
            clear() { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); },
            render: render,
            dispose() {
                callouts.clear(); queue.length = 0; comms = null; animalWarn.length = 0; stripGrad.clear();
                delta = newDelta();
                layer = null; curRace = null;
            }
        };
    };
})();
