/* Aura Drift - in-race HUD on a 2D overlay canvas (motorsport broadcast layout).
   This file owns state, layout and the reaction to events. The instruments (speed and rpm arc, drift charge,
   trick pop-ups, standings, warnings, banter) live in aura-drift-hud-widgets.js; glyphs, portraits and
   the minimap in aura-drift-hud-fx.js. Everything is laid out in a virtual space scaled by
   min(w/1280, h/720); static pieces are cached sprites and a frame allocates no gradients. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const TRICK_COL = {
        barrel_roll: '#a78bfa', double_barrel: '#c084fc', front_flip: '#5eead4', back_flip: '#5eead4', flat_spin: '#f9a8d4',
        spin_720: '#f472b6', corkscrew: '#fde047', cow_vault: '#f8fafc', air_time: '#7dd3fc',
        drift_blue: '#38bdf8', drift_orange: '#fb923c', drift_pink: '#f472b6'
    };
    const LAND_COL = { perfect: '#3ee6ff', good: '#8cff6b', wobble: '#ffc233', crash: '#ff5d5d' };
    const WARN_RED = '#ff4d4d', WARN_AMBER = '#ffc233';
    const HINT_KEY = 'aurago.desktop.aura-drift.hudhints.v1';
    const TURBO_HINT_UNTIL = 3, WEAPON_HINT_UNTIL = 5;

    function noopHud(canvas) {
        const c = canvas.getContext('2d');
        return {
            resize(w, h) { canvas.width = Math.round(w); canvas.height = Math.round(h); }, setInset() {},
            event() {}, radio() {}, showMessage() {}, popup() {}, clear() { c.clearRect(0, 0, canvas.width, canvas.height); },
            render() { c.clearRect(0, 0, canvas.width, canvas.height); }, dispose() {}
        };
    }

    function loadHints() {
        const base = { turbos: 0, weapons: 0 };
        try {
            const raw = window.localStorage && window.localStorage.getItem(HINT_KEY);
            if (raw) { const o = JSON.parse(raw); for (const k of Object.keys(base)) if (typeof o[k] === 'number') base[k] = o[k]; }
        } catch (_) { /* private mode or a corrupt value: hints simply start over */ }
        return base;
    }

    AD.createHud = function (canvas, labels, t) {
        const kit = AD.hudKit;
        if (!kit || typeof AD.drawMinimap !== 'function' || typeof AD.createHudGfx !== 'function') return noopHud(canvas);
        const tr = kit.makeTr(t);
        const c = canvas.getContext('2d');
        const up = s => String(s).toUpperCase();
        const RED = '#ff5a4e', AMBER = '#ffb020', ICE = '#d2eafb';

        /* The shared drawing context of the parts: scale, virtual size, margins and the clock. */
        const X = {
            c: c, k: 1, dpr: 1, W: 1280, H: 720, Hb: 720, M: 28, compact: false, reduced: false, time: 0, labels: labels, tr: tr,
            minPx: 12.5, fontEpoch: 0,
            factorFormat: new Intl.NumberFormat(document.documentElement.lang || undefined, { maximumFractionDigits: 2 }),
            fs(v) { return Math.max(v, X.minPx / X.k); },
            fs2(v) { return Math.max(v, (X.compact ? 11 : 14) / X.k); }
        };
        const gfx = AD.createHudGfx(X);
        const instrument = AD.createHudInstrument(X, gfx);
        const driftArc = AD.createHudDriftArc(X, gfx);
        const popups = AD.createHudPopups(X, gfx);
        const standings = AD.createHudStandings(X, gfx);

        let cw = 960, ch = 540, inset = 0;
        let mqAt = -9;
        let comms = null;
        const queue = [];
        let posAnim = 0, posDir = 0, posFrom = 0, slotPulse = 0, hitFlash = 0, goT = 0, goAt = -99, clockBig = null, blast = 0;
        let lastWeaponId = null, lastWeaponLock = 0, hintWeapon = null, hintTimer = 0, hitConfirmT = 0, hitConfirmStreak = 0;
        let slingAt = -Infinity, wrongWay = 0, curRace = null;
        let plate = null, banner = null;
        let rows = [], rowsAt = -9;
        const prevBest = [Infinity, Infinity, Infinity];
        const animalWarn = [];
        const hints = loadHints();
        let scrimTL = null, scrimTR = null;

        function saveHints() {
            if (curRace && curRace.readonly) return;
            try { if (window.localStorage) window.localStorage.setItem(HINT_KEY, JSON.stringify(hints)); } catch (_) { /* storage unavailable */ }
        }

        /* The menu faces come from the app stylesheet; once they are in, every cached text is repainted. */
        if (document.fonts && document.fonts.load) {
            Promise.all([document.fonts.load('600 24px "AD Display"'), document.fonts.load('600 16px "AD Text"'), document.fonts.load('700 16px "AD Text"')])
                .then(() => { X.fontEpoch++; gfx.reset(); standings.reset(); }, () => {});
        }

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

        /* ---- layout ---------------------------------------------------------------------------- */
        function layout() {
            X.compact = cw < 660;
            X.minPx = X.compact ? 9 : 12.5;
            X.k = X.compact ? clamp(cw / 980, 0.4, 1) : clamp(Math.min(cw / 1280, ch / 720), 0.6, 2.2);
            X.dpr = dpr;
            X.W = cw / X.k; X.H = ch / X.k;
            /* Hb is the bottom anchor: the touch pads own the lowest `inset` px. */
            X.Hb = X.H - inset / X.k;
            X.M = X.compact ? 14 : 28;
            gfx.reset(); standings.reset(); instrument.reset();
            scrimTL = scrimTR = null;
            rowsAt = -9;
        }
        let dpr = 1;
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

        /* ---- top left: position and lap, or the mode's own block -------------------------------- */
        function drawPosition(g, race, car, x, y) {
            const pos = AD.playerPosition(race), n = race.cars.length;
            gfx.tripleBar(g, x, y + 8, 84, 7, 3);
            const lx = x + 48;
            const hot = posAnim > 0 && !X.reduced;
            const col = hot ? (posDir > 0 ? '#8cff6b' : '#ff6b6b') : '#ffffff';
            const num = gfx.label(String(pos), X.fs(104), col, { sw: 5 });
            const e = posAnim * posAnim;
            g.save();
            g.translate(lx, y + 112 + (hot ? (posDir > 0 ? 1 : -1) * e * 12 : 0));
            if (hot) { const s = 1 + 0.1 * e; g.scale(s, s); g.globalAlpha = 1 - 0.45 * e; }
            gfx.put(g, num, 0, 0, 'left');
            g.restore();
            gfx.put(g, gfx.label(labels.position, X.fs(13), '#b4c6df', { font: 't', italic: false, weight: 700, spacing: 2, caps: true, sw: 2.5 }), lx, y + 12, 'left');
            const nw = num.tw;
            gfx.put(g, gfx.label('/' + n, X.fs(40), '#b4c6df', { sw: 3 }), lx + nw + 4, y + 112, 'left');
            if (posAnim > 0 && posFrom && !X.reduced) {
                const diff = Math.abs(pos - posFrom);
                gfx.put(g, gfx.label((posDir > 0 ? '▲ ' : '▼ ') + diff, X.fs(24), posDir > 0 ? '#8cff6b' : '#ff6b6b', { sw: 3 }), lx + nw + 8, y + 52, 'left', clamp(posAnim * 2, 0, 1));
            }
            return lx + nw + 4 + 74;
        }

        function drawLap(g, race, car, x, y, big) {
            const lap = Math.min(car.lap + 1, race.laps), final = lap === race.laps && race.laps > 1;
            const txt = tr('hud.lap_of', { lap: lap, total: race.laps });
            gfx.put(g, gfx.label(txt, X.fs(big ? 46 : 38), final ? AMBER : '#ffffff', { caps: true, spacing: 0.8, sw: 4 }), x, y + (big ? 52 : 46), 'left');
            if (final && race.state === 'running') gfx.put(g, gfx.label(tr('hud.final_lap'), X.fs(17), AMBER, { caps: true, spacing: 2, sw: 2.5, font: 't', italic: false, weight: 800 }), x + 2, y + (big ? 76 : 70), 'left');
        }

        function drawDelta(x, y, w) {
            const v = delta.value, ahead = v <= 0, col = ahead ? '#8cff6b' : '#ff6b6b';
            gfx.plate(c, x, y, w, 34, { skew: 10, accent: col });
            gfx.put(c, gfx.label(tr('hud.delta'), X.fs(13), '#b4c6df', { font: 't', italic: false, weight: 700, spacing: 2, caps: true, sw: 2 }), x + 20, y + 22, 'left');
            gfx.putDigits(c, gfx.digits(X.fs(24), col, { sw: 3 }), (ahead ? '-' : '+') + Math.abs(v).toFixed(2), x + w - 70, y + 26, 'right');
            const bx = x + w - 62, bw = 46, mid = bx + bw / 2, f = clamp(Math.abs(v) / 1.5, 0, 1) * bw / 2;
            c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(bx, y + 14, bw, 5);
            c.fillStyle = col; c.fillRect(ahead ? mid - f : mid, y + 14, f, 5);
        }

        /* Standings rows: positions, names, gaps in seconds; rebuilt a few times a second. */
        function buildRows(race, car) {
            const order = race.standings && race.standings.length ? race.standings : race.cars;
            const L = race.track.length, mySpeed = Math.max(12, Math.abs(car.v.vx));
            rows.length = 0;
            for (let i = 0; i < order.length; i++) {
                const e = order[i], me = e === car, out = e.v.out;
                let gap = '', gapColour = ICE;
                if (!me && !out && !e.finished && race.mode !== 'elimination' && race.mode !== 'hot_potato') {
                    /* The grid sits across the line: wrap the gap into half a lap either way. */
                    const raw = e.progress - car.progress, diff = ((raw + L / 2) % L + L) % L - L / 2;
                    const sec = Math.abs(diff) / (diff > 0 ? mySpeed : Math.max(12, Math.abs(e.v.vx)));
                    gap = (diff > 0 ? '▲ ' : '▼ ') + (sec >= 99.5 ? '99+' : sec.toFixed(1)) + ' s';
                    gapColour = diff > 0 ? '#ffb1a8' : '#a9dcff';
                }
                rows.push({
                    car: e, pos: i + 1, name: car.driver || e.driver || !me ? nameOf(race, e.index) : nameOf(race, 0), gap: gap, gapColour: gapColour, colour: e.v.car.colour,
                    me: me, out: out, finished: e.finished, bomb: !!(race.bomb && race.bomb.holder === e.index && !e.finished), next: race.nextOut === e.index && !out
                });
            }
        }

        function drawTopLeft(race, car) {
            const x = X.M, y = X.M, mode = race.mode;
            const solo = race.cars.length < 2;
            let by = y + 118, tx;
            if (mode === 'drift_attack') {
                const st = car.style, score = st ? st.banked + st.raw * st.multiplier : 0;
                gfx.tripleBar(c, x, y + 8, 70, 6, 3);
                gfx.put(c, gfx.label(tr('hud.score'), X.fs(13), '#b4c6df', { font: 't', italic: false, weight: 700, spacing: 2, caps: true, sw: 2.5 }), x + 34, y + 14, 'left');
                gfx.putDigits(c, gfx.digits(X.fs(72), AMBER, { sw: 4 }), kit.number(score), x + 34, y + 82, 'left');
                const medals = race.rules.medals;
                if (medals) {
                    const top = medals.gold * 1.1, w = 250, my = y + 98;
                    c.fillStyle = 'rgba(4,8,16,0.7)'; c.fillRect(x + 32, my - 2, w + 4, 11);
                    c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(x + 34, my, w, 7);
                    c.fillStyle = AMBER; c.fillRect(x + 34, my, w * clamp(score / top, 0, 1), 7);
                    let medal = 'none';
                    for (const key of ['bronze', 'silver', 'gold']) {
                        const mx = x + 34 + w * medals[key] / top;
                        c.fillStyle = score >= medals[key] ? '#ffffff' : 'rgba(255,255,255,0.5)'; c.fillRect(mx - 1, my - 4, 3, 15);
                        if (score >= medals[key]) medal = key;
                    }
                    gfx.put(c, gfx.label(tr('medal.' + medal), X.fs(18), medal === 'none' ? '#b4c6df' : AMBER, { caps: true, spacing: 1, sw: 3 }), x + 34 + w + 14, my + 9, 'left');
                }
                return y + 128;
            }
            if (mode === 'elimination') {
                let alive = 0;
                for (const e of race.cars) if (!e.v.out) alive++;
                gfx.tripleBar(c, x, y + 8, 70, 6, 3);
                gfx.putDigits(c, gfx.digits(X.fs(84), '#ffffff', { sw: 4 }), alive + '/' + race.cars.length, x + 34, y + 76, 'left');
                return y + 100;
            }
            if (mode === 'hot_potato') {
                const b = race.bomb;
                gfx.tripleBar(c, x, y + 8, 70, 6, 3);
                kit.bomb(c, x + 54, y + 36, 21, X.time);
                if (b.holder >= 0) {
                    const hot = b.fuse < 4;
                    gfx.put(c, gfx.label(tr('hud.bomb', { name: nameOf(race, b.holder) }), X.fs(22), '#ffffff', { caps: true, spacing: 0.6, sw: 3.5 }), x + 88, y + 30, 'left');
                    gfx.putDigits(c, gfx.digits(X.fs(60), hot && Math.floor(X.time * 6) % 2 ? '#ff6b6b' : AMBER, { sw: 4 }), Math.max(0, b.fuse).toFixed(1), x + 88, y + 86, 'left');
                    const bw = 220;
                    c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x + 90, y + 96, bw, 6);
                    c.fillStyle = hot ? WARN_RED : AMBER; c.fillRect(x + 90, y + 96, bw * clamp(b.fuse / Math.max(10, 16 - b.round), 0, 1), 6);
                } else {
                    gfx.putDigits(c, gfx.digits(X.fs(60), '#b4c6df', { sw: 4 }), String(Math.max(0, Math.ceil(b.delay))), x + 88, y + 70, 'left');
                }
                return y + 112;
            }
            /* position and lap only change now and then: one cached sprite while nothing animates */
            const lap = Math.min(car.lap + 1, race.laps), final = lap === race.laps && race.laps > 1 && race.state === 'running';
            const paint = (g, ox, oy) => {
                if (!solo) tx = drawPosition(g, race, car, ox, oy);
                else { gfx.tripleBar(g, ox, oy + 8, 56, 6, 3); tx = ox + 34; }
                drawLap(g, race, car, tx, oy + (solo ? 4 : 10), solo);
            };
            if (posAnim > 0 && !X.reduced) paint(c, x, y);
            else {
                const sp = gfx.sprite('TL|' + solo + '|' + (solo ? 0 : AD.playerPosition(race)) + '|' + race.cars.length + '|' + lap + '|' + race.laps + '|' + final, 540, 130, g => paint(g, 0, 0));
                c.drawImage(sp.cv, x, y, sp.w, sp.h);
            }
            by = y + (solo ? 90 : 118);
            return by;
        }

        /* A slanted band of light that crosses a plate once: `u` runs 0..1. */
        function sheen(x, y, w, h, u) {
            if (X.reduced || u <= 0 || u >= 1) return;
            const sp = gfx.sprite('sheen|' + h, 70, h, g => {
                const gr = g.createLinearGradient(0, 0, 70, 0);
                gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
                g.transform(1, 0, -0.25, 1, h * 0.25, 0); g.fillStyle = gr; g.fillRect(0, 0, 60, h);
            });
            c.save();
            kit.para(c, x, y, w, h, 12); c.clip();
            c.globalCompositeOperation = 'lighter';
            c.drawImage(sp.cv, x - 70 + u * (w + 90), y, sp.w, sp.h);
            c.restore();
        }

        /* ---- top centre: time, best lap, delta, sector and lap plates, banner ------------------- */
        function drawTopCentre(race, car, dt) {
            const mode = race.mode, cx = X.W / 2, w = 260;
            let y = X.M;
            const clockMode = mode === 'drift_attack' || mode === 'elimination';
            let head, text, col = '#ffffff';
            if (clockMode) {
                const left = race.clock === null ? 0 : race.clock;
                head = tr(mode === 'drift_attack' ? 'hud.clock' : 'hud.next_out');
                text = clockText(left);
                if (left <= 10 && (X.reduced || Math.floor(X.time * 4) % 2)) col = '#ff6b6b';
            } else if (mode === 'hot_potato') { head = ''; text = ''; } else { head = ''; text = AD.formatTime(race.time); }
            if (text) {
                const h = clockMode ? 78 : (isFinite(car.bestLap) || !X.compact ? 74 : 56);
                const best = clockMode ? '' : labels.bestLap + '  ' + (isFinite(car.bestLap) ? AD.formatTime(car.bestLap) : '--:--.---');
                /* plate and captions are one cached sprite; only the digits move */
                const sp = gfx.sprite('TC|' + w + '|' + h + '|' + head + '|' + best, w + 40, h + 30, g => {
                    gfx.plate(g, 20, 14, w, h, { skew: 12, accent: RED });
                    if (clockMode) gfx.put(g, gfx.label(head, X.fs(13), '#b4c6df', { font: 't', italic: false, weight: 700, spacing: 2, caps: true, sw: 2.5 }), 20 + w / 2 + 6, 14 + 19, 'center');
                    else gfx.put(g, gfx.label(best, X.fs(14), '#b4c6df', { font: 't', italic: false, weight: 700, spacing: 0.6, caps: true, sw: 2.5 }), 20 + w / 2 + 6, 14 + 62, 'center');
                });
                c.drawImage(sp.cv, cx - w / 2 - 20, y - 14, sp.w, sp.h);
                if (clockMode) gfx.putDigits(c, gfx.digits(X.fs(54), col, { sw: 4 }), text, cx + 6, y + 64, 'center');
                else gfx.putDigits(c, gfx.digits(X.fs(44), '#ffffff', { sw: 4 }), text, cx + 6, y + 40, 'center');
                y += h + 8;
            }
            if (mode === 'time_trial' && isFinite(delta.value)) { drawDelta(cx - w / 2 + 14, y, w - 28); y += 42; }
            /* the short plate that appears at the sector line and lap line */
            /* One thing at a time: while a banner is up, the lap or sector plate waits for its turn. */
            if (plate && (!banner || banner.hold)) {
                plate.t -= dt;
                if (plate.t <= 0) plate = null;
                else {
                    const a = clamp(Math.min(plate.t / 0.3, (3.2 - plate.t) / 0.15), 0, 1);
                    const lab = gfx.label(plate.head, X.fs(20), '#ffffff', { caps: true, spacing: 1, sw: 3 });
                    const val = gfx.label(plate.text, X.fs(26), plate.colour, { sw: 3.5 });
                    const sub = plate.sub ? gfx.label(plate.sub, X.fs(16), AMBER, { caps: true, spacing: 1.2, sw: 3, font: 't', italic: false, weight: 800 }) : null;
                    const pw = 40 + lab.tw + 16 + val.tw + (sub ? sub.tw + 16 : 0) + 14, px = cx - pw / 2, ph = 40;
                    c.save(); c.globalAlpha = a;
                    gfx.plate(c, px, y + (X.reduced ? 0 : (1 - a) * -10), pw, ph, { skew: 12, accent: plate.colour });
                    const bl = y + (X.reduced ? 0 : (1 - a) * -10) + 28;
                    gfx.put(c, lab, px + 28, bl, 'left');
                    gfx.put(c, val, px + 28 + lab.tw + 16, bl, 'left');
                    if (sub) {
                        gfx.put(c, sub, px + 28 + lab.tw + 16 + val.tw + 16, bl, 'left');
                        sheen(px, y, pw, ph, (3.2 - plate.t - 0.25) / 0.8);
                    }
                    c.restore();
                    y += ph + 8;
                }
            }
            if (banner) {
                banner.t -= dt;
                if (banner.t <= 0 && !banner.hold) banner = null;
                else {
                    const k2 = clamp(banner.t > 0 ? Math.min((2.6 - banner.t) / 0.22, banner.t / 0.3) : 1, 0, 1);
                    const lab = gfx.label(banner.text, X.fs(38), '#ffffff', { caps: true, spacing: 2, sw: 4 });
                    const pw = lab.tw + (banner.flags ? 150 : 90), ph = 56, px = cx - pw / 2;
                    c.save(); c.globalAlpha = k2;
                    const oy = X.reduced ? 0 : (1 - k2) * -14;
                    gfx.plate(c, px, y + oy, pw, ph, { skew: 14, accent: banner.colour, edge: banner.colour, glow: banner.colour + '66' });
                    gfx.put(c, lab, cx + 6, y + oy + 41, 'center');
                    if (banner.flags) {
                        const wave = X.reduced ? 0 : Math.sin(X.time * 9) * 2;
                        kit.flag(c, px + 36, y + oy + 28 + wave, 11);
                        kit.flag(c, px + pw - 30, y + oy + 28 - wave, 11);
                        sheen(px, y + oy, pw, ph, (2.6 - banner.t - 0.2) / 0.7);
                    }
                    c.restore();
                    y += ph + 8;
                }
            }
            return y;
        }

        /* ---- weapon slot (only while something is held or rolling) ------------------------------- */
        function drawWeapon(race, car, g) {
            if (!race.weapons) return g.top;
            const def = car.weapon ? AD.WEAPONS[car.weapon] : null;
            if (!def) return g.top;
            const w = 236, h = 70, x = g.xr - w, y = g.top - 16 - h;
            const rolling = car.weaponLock > 0;
            const ready = !rolling && car.cooldown <= 0.001 && (car.ammo > 0 || car.fuel > 0);
            const col = def.colour;
            const pulse = slotPulse > 0 && !X.reduced ? 1 + slotPulse * 0.08 : 1;
            c.save();
            c.translate(x + w / 2, y + h / 2); c.scale(pulse, pulse); c.translate(-(x + w / 2), -(y + h / 2));
            gfx.plate(c, x, y, w, h, { skew: 12, accent: col, edge: ready ? col : undefined, glow: ready ? col + '55' : undefined });
            const cx = x + 50, cy = y + h / 2, gs = 54;
            if (rolling) {
                const ids = AD.WEAPON_IDS, n = ids.length, fi = Math.max(0, ids.indexOf(car.weapon));
                const p = clamp(1 - car.weaponLock / 1.1, 0, 1);
                const q = fi - Math.pow(1 - p, 2.2) * 16, sp = gs * 0.95;
                c.save(); c.beginPath(); c.rect(x + 18, y + 4, 66, h - 8); c.clip();
                const base = Math.floor(q);
                for (let j = base - 1; j <= base + 2; j++) {
                    const off = (j - q) * sp;
                    c.globalAlpha = clamp(1 - Math.abs(off) / (sp * 0.95), 0, 1);
                    AD.drawWeaponGlyph(c, ids[((j % n) + n) % n], cx, cy + off, gs, X.dpr * X.k);
                }
                c.restore(); c.globalAlpha = 1;
            } else {
                const frac = def.cooldown > 0 ? clamp(1 - car.cooldown / def.cooldown, 0, 1) : 1, rr = 31;
                c.beginPath(); c.arc(cx, cy, rr, 0, kit.TAU); c.lineWidth = 3.5; c.strokeStyle = 'rgba(255,255,255,0.16)'; c.stroke();
                c.beginPath(); c.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + kit.TAU * frac);
                c.lineWidth = 3.5; c.strokeStyle = frac >= 1 ? col : 'rgba(255,255,255,0.85)'; c.stroke();
                c.globalAlpha = frac >= 1 ? 1 : 0.55;
                AD.drawWeaponGlyph(c, def.id, cx, cy, gs, X.dpr * X.k);
                c.globalAlpha = 1;
                const tx = x + 92;
                gfx.put(c, gfx.label(weaponName(def.id), X.fs(22), '#ffffff', { caps: true, spacing: 0.8, sw: 3.5 }), tx, y + 31, 'left');
                const n = Math.min(8, def.ammo);
                if (def.ammo > 1) {
                    for (let i = 0; i < n; i++) {
                        kit.para(c, tx + i * 14, y + 42, 9, 11, 3);
                        c.fillStyle = i < car.ammo ? col : 'rgba(255,255,255,0.2)'; c.fill();
                    }
                } else if (car.fuel > 0) {
                    c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(tx, y + 44, 120, 7);
                    c.fillStyle = col; c.fillRect(tx, y + 44, 120 * clamp(car.fuel / 2.5, 0, 1), 7);
                } else if (ready && !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) && hints.weapons <= WEAPON_HINT_UNTIL) {
                    gfx.plate(c, tx, y + 38, 74, 22, { skew: 6, edge: col, fill: 'rgba(255,255,255,0.1)' });
                    gfx.put(c, gfx.label('SPACE', X.fs(14), '#ffffff', { caps: true, spacing: 1.5, sw: 2, font: 't', italic: false, weight: 800 }), tx + 40, y + 54, 'center');
                }
            }
            c.restore();
            if (!rolling && hintTimer > 0 && car.weapon === hintWeapon && hints.weapons <= WEAPON_HINT_UNTIL + 1) {
                const hintText = tr('weapon.' + def.id + '.hint', null, '');
                if (hintText) {
                    c.save(); c.globalAlpha = clamp(hintTimer / 0.4, 0, 1);
                    /* Left of the weapon card, on its own dark plate, at most two lines. */
                    const fz = Math.max(X.fs(15), 13.5 / X.k), mk = t => gfx.label(t, fz, '#f1f6ff', { font: 't', italic: false, weight: 600, sw: 3 });
                    const words = String(hintText).split(/\s+/), lines = [], maxW = Math.min(330, Math.max(160, x - 60));
                    let cur = '';
                    for (const wd of words) {
                        const tryLine = cur ? cur + ' ' + wd : wd;
                        if (cur && mk(tryLine).tw > maxW && lines.length < 1) { lines.push(cur); cur = wd; } else cur = tryLine;
                    }
                    lines.push(cur);
                    let labs = lines.map(mk);
                    const shrink = Math.min(1, maxW / Math.max(...labs.map(l => l.tw)));
                    if (shrink < 1) labs = lines.map(t => gfx.label(t, Math.max(13.5 / X.k, fz * shrink), '#f1f6ff', { font: 't', italic: false, weight: 600, sw: 3 }));
                    const tw = Math.max(...labs.map(l => l.tw)), lh = fz * 1.25, ph = lines.length * lh + 14, pw = tw + 28;
                    const px = x - 14 - pw, py = y + h / 2 - ph / 2;
                    gfx.plate(c, px, py, pw, ph, { skew: 6, edge: col, fill: 'rgba(7,11,19,0.82)' });
                    labs.forEach((l, i) => gfx.put(c, l, px + 16, py + 7 + lh * (i + 0.78), 'left'));
                    c.restore();
                }
            }
            return y;
        }

        /* Running style tally at the right edge, above the weapon slot. */
        function drawStyle(race, car, topY) {
            const st = car.style;
            if (!st) return;
            const pending = st.raw * st.multiplier, total = st.banked + pending;
            const active = st.drifting || st.timer > 0;
            if (total < 1 && !active) return;
            const xr = X.W - X.M, y = topY - 24;
            const hot = st.multiplier > 2;
            gfx.putDigits(c, gfx.digits(X.fs(46), active ? '#ffffff' : '#c5d6ee', { sw: 4 }), kit.number(total), xr, y, 'right');
            gfx.put(c, gfx.label(labels.style, X.fs(13), '#b4c6df', { font: 't', italic: false, weight: 700, spacing: 2, caps: true, sw: 2.5 }), xr, y - 40, 'right');
            if (st.multiplier > 1.01) {
                gfx.put(c, gfx.label('x' + st.multiplier.toFixed(1), X.fs(26), hot ? AMBER : '#7fd7ff', { sw: 3.5 }), xr - 130, y - 42 + 18, 'right');
            }
            if (active) {
                const link = clamp(st.timer / (AD.STYLE ? AD.STYLE.comboWindow : 1.5), 0, 1), w = 200;
                c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(xr - w, y + 8, w, 5);
                c.fillStyle = hot ? AMBER : '#7fd7ff'; c.fillRect(xr - w * (st.drifting ? 1 : link), y + 8, w * (st.drifting ? 1 : link), 5);
            }
        }

        /* ---- countdown with the start-boost cue ------------------------------------------------- */
        function drawCountdown(race, car) {
            const green = race.state !== 'countdown';
            if (green && goT <= 0) return;
            const cx = X.W / 2, cy = X.H * 0.37;
            const n = Math.ceil(race.countdown), frac = race.countdown - Math.floor(race.countdown);
            c.save();
            if (green) c.globalAlpha = clamp(goT * 1.6, 0, 1);
            const text = green ? (labels.ready || 'GO!') : (n >= 1 && n <= 3 ? String(n) : '');
            if (text) {
                const col = green ? '#4dff8f' : n === 3 ? RED : n === 2 ? AMBER : ICE;
                const s = X.reduced ? 1 : green ? 1 + 0.3 * Math.exp(-(1.1 - goT) * 5) : 1 + 0.3 * Math.exp(-(1 - frac) * 7);
                const lab = gfx.label(text, X.fs(green ? 150 : 190), col, { caps: true, sw: 14, spacing: green ? 4 : 0, stroke: '#050912' });
                c.translate(cx, cy); c.scale(s, s);
                const g = c.createRadialGradient(0, -30, 10, 0, -30, 200);
                g.addColorStop(0, 'rgba(0,0,0,0.38)'); g.addColorStop(1, 'rgba(0,0,0,0)');
                c.fillStyle = g; c.fillRect(-220, -230, 440, 400);
                gfx.put(c, lab, 0, 0, 'center');
                c.setTransform(X.dpr * X.k, 0, 0, X.dpr * X.k, 0, 0);
            }
            c.restore();
            if (green) return;
            /* the five lights as a triple-bar progress, and the launch timing window under them */
            const lit = clamp(Math.floor((3.2 - race.countdown) / 0.64) + 1, 0, 5);
            const lw = 56;
            for (let i = 0; i < 5; i++) {
                const x = cx - 2.5 * lw + i * lw + 4;
                kit.para(c, x, cy + 28, lw - 8, 8, 6);
                c.fillStyle = i < lit ? (i < 2 ? RED : i < 4 ? AMBER : '#8cff6b') : 'rgba(255,255,255,0.18)'; c.fill();
            }
            if (race.countdown <= 1.6 && car.isPlayer) {
                const bw = 300, bx = cx - bw / 2, by = cy + 54, rem = race.countdown;
                gfx.plate(c, bx - 6, by - 6, bw + 12, 30, { skew: 10, fill: 'rgba(6,10,18,0.86)' });
                const px = f => bx + bw * (1 - clamp(f, 0, 1.0));
                c.fillStyle = 'rgba(140,255,107,0.36)'; c.fillRect(px(0.30), by, px(0.05) - px(0.30), 18);
                c.fillStyle = 'rgba(255,255,255,0.78)'; c.fillRect(bx, by + 6, bw * (1 - clamp(rem, 0, 1)), 6);
                const hold = car.tricks ? car.tricks.hold : 0;
                if (hold > 0) {
                    const rp = rem + hold, mx = px(rp);
                    const good = rp >= 0.05 && rp <= 0.30, bad = rp > 0.8;
                    c.fillStyle = good ? '#8cff6b' : bad ? RED : AMBER; c.fillRect(mx - 2, by - 3, 4, 24);
                    if (good) gfx.put(c, gfx.label(tr('hud.perfect_start'), X.fs(20), '#8cff6b', { caps: true, spacing: 1, sw: 3 }), cx, by + 52, 'center');
                }
            }
        }

        /* ---- warnings: one strip --------------------------------------------------------------- */
        function bearing(race, tx, ty, pose) {
            const me = race.cars[0].v, th = AD.screenRotation(pose ? pose.heading : me.psi);
            const dx = tx - me.x, dy = ty - me.y;
            return Math.atan2(dx * Math.cos(th) - dy * Math.sin(th), -(dx * Math.sin(th) + dy * Math.cos(th)));
        }
        const warn = { text: '', sub: '', col: '', icon: '', angle: 0 };
        /* Straight from live state, so a warning vanishes the moment the threat does. Highest priority wins. */
        function pickWarning(race, car, pose) {
            const me = car.v, blink = X.reduced || Math.floor(X.time * 6) % 2 === 0;
            const set = (text, sub, col, icon, angle) => { warn.text = text; warn.sub = sub; warn.col = col; warn.icon = icon; warn.angle = angle || 0; return warn; };
            for (const p of race.projectiles) {
                if ((p.type === 'rocket' || p.type === 'shrink_bolt' || (p.type === 'sticky' && p.stuck < 0)) && p.target === 0 && p.owner !== 0) {
                    const wId = p.type === 'shrink_bolt' ? 'shrink_ray' : p.type === 'sticky' ? 'sticky_bomb' : 'rocket';
                    return set(weaponName(wId), Math.round(Math.hypot(p.x - me.x, p.y - me.y)) + ' m', p.type === 'shrink_bolt' ? '#e879f9' : (blink ? WARN_RED : WARN_AMBER), 'arrow', bearing(race, p.x, p.y, pose));
                }
            }
            for (const b of race.beams) {
                if (b.type !== 'rail_aim' || b.car === 0) continue;
                const dx = b.x2 - b.x, dy = b.y2 - b.y, len2 = dx * dx + dy * dy || 1;
                const u = clamp(((me.x - b.x) * dx + (me.y - b.y) * dy) / len2, 0, 1);
                if (Math.hypot(b.x + dx * u - me.x, b.y + dy * u - me.y) < 9) return set(weaponName('railgun'), '', WARN_RED, 'arrow', bearing(race, b.x, b.y, pose));
            }
            for (const h of race.hazards) {
                if ((h.type === 'cow_shadow' || h.type === 'anvil_shadow') && h.owner !== 0 && h.land > 0 && Math.hypot(h.x - me.x, h.y - me.y) < 90) {
                    return set(weaponName(h.type === 'anvil_shadow' ? 'anvil' : 'cow'), h.land.toFixed(1) + ' s', h.type === 'anvil_shadow' && blink ? WARN_RED : WARN_AMBER, 'arrow', bearing(race, h.x, h.y, pose));
                }
            }
            if (race.bomb && race.bomb.holder === 0) return set(tr('hud.have_bomb'), me.hasBomb ? Math.max(0, race.bomb.fuse).toFixed(1) + ' s' : '', blink ? WARN_RED : WARN_AMBER, 'bomb');
            if (me.towedBy >= 0) return set(weaponName('harpoon'), '', WARN_RED, 'warn');
            if (race.mode === 'elimination' && race.nextOut >= 0 && race.elimination && race.elimination.warned) {
                return set(tr('hud.next_out') + ' ' + (race.nextOut === 0 ? '' : initials(race.cars[race.nextOut])), race.clock !== null ? Math.ceil(race.clock) + ' s' : '', race.nextOut === 0 && blink ? WARN_RED : WARN_AMBER, 'warn');
            }
            if (wrongWay > 1.0) return set(tr('hud.wrong_way'), '', WARN_RED, 'warn');
            for (let i = animalWarn.length - 1; i >= 0; i--) {
                const a = animalWarn[i], d = Math.round(Math.hypot(a.x - me.x, a.y - me.y));
                if (d < 260) return set(tr(a.spider ? 'hud.spider_ahead' : 'hud.animals_ahead'), d + ' m', a.spider ? WARN_RED : WARN_AMBER, 'warn');
            }
            if (race.sweeper && race.clock !== null && race.mode !== 'drift_attack') return set(tr('hud.sweeper', { seconds: Math.ceil(race.clock) }), '', WARN_AMBER, 'warn');
            return null;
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
            const w = 132, gap = 10, total = items.length * (w + gap) - gap;
            let x = X.W / 2 - total / 2;
            const y = X.Hb - X.M - 32;
            for (const it of items) {
                gfx.plate(c, x, y, w, 32, { skew: 8, edge: it[2] });
                c.fillStyle = it[2]; c.fillRect(x + 8, y + 26, (w - 8) * clamp(it[1], 0, 1), 3);
                gfx.put(c, gfx.label(it[0], X.fs(16), '#ffffff', { caps: true, spacing: 1, sw: 2.5 }), x + w / 2 + 4, y + 21, 'center');
                x += w + gap;
            }
        }

        /* ---- effects kept from before: speed lines, draft wind, lock reticle, hit confirm -------- */
        function drawSpeedLines(race, v) {
            if (X.reduced || race.state !== 'running' || v.out) return;
            const speedK = clamp((AD.vehicleSpeedKmh(v) - 185) / 110, 0, 1) * 0.65;
            const over = v.overdrive > 0, boost = v.boost || v.burst > 0;
            const k = Math.max(speedK, boost ? 0.8 : 0, over ? 0.95 : 0) * (v.airborne ? 0.85 : 1);
            if (k <= 0.04) return;
            const W = X.W, H = X.H, cx = W * 0.5, cy = H * 0.46, n = 22, col = over ? '#ffb347' : boost ? '#70e8ff' : '#ffffff';
            /* one stroke per brightness step instead of one per line */
            c.save(); c.strokeStyle = col; c.lineCap = 'round'; c.lineWidth = 1.2 + 0.5 * k;
            for (let step = 1; step <= 3; step++) {
                c.beginPath();
                let any = false;
                for (let i = 0; i < n; i++) {
                    const a = (i / n) * kit.TAU + Math.sin(i * 4.7) * 0.08;
                    const u = (race.time * (3.2 + (i % 3) * 0.9) + i * 0.41) % 1;
                    if (Math.min(3, 1 + Math.floor(Math.sin(Math.PI * u) * 3)) !== step) continue;
                    const r0 = Math.max(W, H) * (0.37 + u * 0.14), r1 = r0 + Math.max(W, H) * (0.045 + k * 0.065);
                    c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.68); c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.68);
                    any = true;
                }
                if (any) { c.globalAlpha = (step / 3) * 0.24 * k; c.stroke(); }
            }
            c.restore();
        }

        function drawDraftWind(race, v) {
            if (X.reduced || race.state !== 'running' || v.airborne || v.out) return;
            const release = Math.max(0, 1 - (race.time - slingAt) / .55);
            const wake = Math.min(1, v.draftTime / AD.TRICKS.slingshot.charge) * v.slipstream;
            if (wake < .05 && !release) return;
            const W = X.W, H = X.H;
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
            const tv = lock.car.v, W = X.W, H = X.H;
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
            const pulse = X.reduced ? 1 : 1 + 0.08 * Math.sin(X.time * 16);
            const r = 24 * pulse, seg = 7;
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
            const ll = gfx.label(tr('hud.lock'), X.fs(14), col, { caps: true, spacing: 1, sw: 3, font: 't', italic: false, weight: 800 }), dd = gfx.digits(X.fs(14), col, { font: 't', weight: 800, sw: 3 }), ds = lock.dist + ' m';
            const tw = ll.tw + 6 + gfx.digitsWidth(dd, ds), tx0 = sx - tw / 2;
            gfx.put(c, ll, tx0, sy - r - 6, 'left'); gfx.putDigits(c, dd, ds, tx0 + ll.tw + 6, sy - r - 6, 'left');
            c.restore();
        }

        function drawHitConfirm() {
            if (hitConfirmT <= 0) return;
            const cx = X.W / 2, cy = X.H * 0.44, a = clamp(hitConfirmT / 0.2, 0, 1);
            const r0 = 7, r1 = 16, streak = hitConfirmStreak >= 2;
            c.save();
            c.globalAlpha = a;
            c.strokeStyle = streak ? '#ffd23c' : '#ffffff';
            c.lineWidth = 3; c.lineCap = 'round';
            for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
                c.beginPath(); c.moveTo(cx + dx * r0, cy + dy * r0); c.lineTo(cx + dx * r1, cy + dy * r1); c.stroke();
            }
            gfx.put(c, gfx.label(streak ? tr('hud.hit_streak', { n: hitConfirmStreak }) : tr('hud.hit_confirm'), X.fs(16), streak ? '#ffd23c' : '#ffffff', { caps: true, spacing: 1, sw: 3 }), cx, cy + 34, 'center');
            c.restore();
        }

        /* A new race (restart, next cup track) starts with a clean slate. */
        function adopt(race) {
            if (race === curRace) return;
            curRace = race;
            slingAt = -Infinity;
            lastWeaponId = null; lastWeaponLock = 0; hintWeapon = null; hintTimer = 0; hitConfirmT = 0; hitConfirmStreak = 0;
            for (let i = 0; i < 3; i++) prevBest[i] = Infinity;
            queue.length = 0; comms = null; animalWarn.length = 0; popups.clear(); plate = null; banner = null;
            delta = newDelta();
            posAnim = 0; posFrom = 0; slotPulse = 0; hitFlash = 0; goT = 0; goAt = -99; clockBig = null; blast = 0; wrongWay = 0; rows.length = 0; rowsAt = -9;
            driftArc.reset(); instrument.reset(); standings.reset();
        }

        function scrims() {
            if (scrimTL) return;
            scrimTL = gfx.sprite('scrim-tl', 560, 420, s => {
                const gr = s.createRadialGradient(0, 0, 0, 0, 0, 440);
                gr.addColorStop(0, 'rgba(3,6,16,0.64)'); gr.addColorStop(0.5, 'rgba(3,6,16,0.34)'); gr.addColorStop(1, 'rgba(3,6,16,0)');
                s.fillStyle = gr; s.fillRect(0, 0, 560, 420);
            });
            scrimTR = gfx.sprite('scrim-tr', 300, 300, s => {
                const gr = s.createRadialGradient(300, 0, 0, 300, 0, 300);
                gr.addColorStop(0, 'rgba(3,6,16,0.46)'); gr.addColorStop(1, 'rgba(3,6,16,0)');
                s.fillStyle = gr; s.fillRect(0, 0, 300, 300);
            });
        }

        function render(race, dt, settings, pose, opts) {
            adopt(race);
            X.time += dt;
            if (race.state === 'countdown') standings.showAll(6);
            if (X.time - mqAt > 1) {
                mqAt = X.time;
                X.reduced = !!(settings && settings.reducedMotion) ||
                    !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            }
            const car = race.cars[0], v = car.v;
            updateDelta(race, car);
            posAnim = Math.max(0, posAnim - dt * 1.2);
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
            if (clockBig && (clockBig.t += dt) > 0.95) clockBig = null;
            for (let i = animalWarn.length - 1; i >= 0; i--) if ((animalWarn[i].t -= dt) <= 0) animalWarn.splice(i, 1);
            /* Wrong way: moving against the track direction for a moment. */
            if (race.state === 'running' && Math.abs(v.vx) > 5) {
                const p = AD.pointAt(race.track, car.lastS || 0);
                const dir = v.psi + (v.vx < 0 ? Math.PI : 0);
                wrongWay = Math.cos(dir) * p.tx + Math.sin(dir) * p.ty < -0.3 ? wrongWay + dt : 0;
            } else wrongWay = 0;

            c.setTransform(X.dpr, 0, 0, X.dpr, 0, 0);
            c.clearRect(0, 0, cw, ch);
            c.setTransform(X.dpr * X.k, 0, 0, X.dpr * X.k, 0, 0);
            const W = X.W, H = X.H, M = X.M;
            scrims();
            c.drawImage(scrimTL.cv, 0, 0, scrimTL.w, scrimTL.h);
            c.drawImage(scrimTR.cv, W - scrimTR.w, 0, scrimTR.w, scrimTR.h);

            if (hitFlash > 0) { c.globalAlpha = hitFlash; c.fillStyle = hitGradient(); c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
            if (blast > 0) { c.globalAlpha = blast * 0.5; c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
            drawSpeedLines(race, v);
            drawDraftWind(race, v);
            drawTargetReticle(race, car, pose, opts);
            drawHitConfirm();

            /* top left */
            const solo = race.cars.length < 2, mode = race.mode;
            let ly = drawTopLeft(race, car);
            if (!solo && mode !== 'time_trial') {
                if (race.time - rowsAt > 0.25) { rowsAt = race.time; buildRows(race, car); }
                const forceAll = mode === 'elimination' || mode === 'hot_potato';
                standings.draw(race, car, rows, dt, M, ly, forceAll);
            }
            /* top centre */
            let cursor = drawTopCentre(race, car, dt);
            if (opts && opts.lookBack) {
                const lab = gfx.label('◀ ' + tr('hud.rear_view') + ' ▶', X.fs(17), ICE, { caps: true, spacing: 1.5, sw: 3 });
                gfx.plate(c, W / 2 - lab.tw / 2 - 20, cursor, lab.tw + 40, 30, { skew: 8, edge: ICE });
                gfx.put(c, lab, W / 2 + 4, cursor + 22, 'center');
                cursor += 38;
            }
            const w = race.state !== 'countdown' ? pickWarning(race, car, pose) : null;
            if (w) cursor = AD.drawHudWarning(X, gfx, w, cursor) + 8;
            /* top right */
            const MS = X.compact ? 120 : 192;
            AD.drawMinimap(c, race, W - M - MS, M, MS, pose ? pose.heading : v.psi, X.time, X.dpr * X.k);
            const cond = race.conditions && race.conditions.state;
            if (cond && cond.kind !== 'clear' && cond.intensity > 0.05) {
                gfx.put(c, gfx.label(tr('weather.' + cond.kind) + ' ' + Math.round(cond.intensity * 100) + '%', X.fs(15), '#cfeaff', { caps: true, spacing: 1.2, sw: 3, font: 't', italic: false, weight: 700 }), W - M, M + MS + 24, 'right');
            }
            /* bottom right: instrument, weapon, style */
            const g = instrument.draw(race, car, dt);
            const slotTop = drawWeapon(race, car, g);
            if (mode !== 'drift_attack') drawStyle(race, car, slotTop);
            /* drift charge under the car, and the hint for the first races */
            if (race.state === 'running' && !v.out) {
                const sling = AD.TRICKS.slingshot;
                const drafting = v.draftTime > 0 && !v.driftCharge && !v.airborne;
                const ready = drafting && v.draftTime >= sling.charge && v.vx > sling.minSpeed;
                const shown = driftArc.draw(v, dt, drafting, ready, v.draftTime);
                if (hints.turbos < TURBO_HINT_UNTIL && !v.airborne && ((shown && !drafting && (v.driftLevel | 0) < 1) || race.time - goAt < 9)) {
                    const hy = driftArc.labelY() + (shown ? 30 : 0);
                    gfx.put(c, gfx.label(tr('controls.drift_turbo'), X.fs(17), '#f1f6ff', { font: 't', italic: false, weight: 700, sw: 3.5 }), W / 2, hy, 'center');
                }
            } else driftArc.draw(v, dt, false, false, 0);
            drawStatus(car);
            /* centre: pop-ups, countdown, banter, big clock */
            popups.draw(dt, cursor, race.state === 'countdown' || goT > 0.15 || !!(banner && !banner.hold));
            drawCountdown(race, car);
            if (comms && !AD.drawHudComms(X, gfx, comms, dt, !!w || race.state === 'countdown')) comms = null;
            if (!comms && queue.length) comms = queue.shift();
            if (clockBig && race.state === 'running') {
                const s = X.reduced ? 1 : 1 + 0.5 * Math.exp(-clockBig.t * 8);
                c.save(); c.translate(W / 2, H * 0.36); c.scale(s, s);
                c.globalAlpha = clamp(1 - (clockBig.t - 0.6) / 0.35, 0, 1) * 0.9;
                gfx.put(c, gfx.label(String(clockBig.sec), X.fs(120), '#ff6b6b', { sw: 8 }), 0, 0, 'center');
                c.restore();
            }
            c.setTransform(1, 0, 0, 1, 0, 0);
        }
        let hitGrad = null, hitGradKey = '';
        function hitGradient() {
            const key = X.W + 'x' + X.H;
            if (hitGradKey !== key) {
                hitGradKey = key;
                hitGrad = c.createRadialGradient(X.W / 2, X.H / 2, X.H * 0.3, X.W / 2, X.H / 2, X.H * 0.95);
                hitGrad.addColorStop(0, 'rgba(255,40,40,0)'); hitGrad.addColorStop(1, 'rgba(255,40,40,0.6)');
            }
            return hitGrad;
        }

        /* ---- events ------------------------------------------------------------------------------ */
        function event(evt, race) {
            if (race) adopt(race);
            const me = evt.car === 0;
            const pts = n => n ? n : 0;
            const pop = (key, text, colour, points, life, prio) => popups.push({ key: key, text: text, colour: colour, pts: pts(points), life: life, prio: prio });
            switch (evt.type) {
                case 'go': goT = 1.1; goAt = race ? race.time : X.time; standings.showAll(8); break;
                case 'perfect_start': if (me) pop('perfect_start', tr('hud.perfect_start'), '#3ee6ff', evt.points); break;
                case 'wheelspin': if (me) pop('wheelspin', tr('hud.wheelspin'), '#ffb066', 0); break;
                case 'lap': {
                    const best = race.cars[0].bestLap, isBest = evt.time <= best + 1e-6;
                    plate = { t: 3.2, head: tr('hud.lap_of', { lap: Math.min(evt.lap, race.laps), total: race.laps }), text: AD.formatTime(evt.time), colour: isBest ? '#c084fc' : '#ffffff', sub: isBest ? '★ ' + labels.bestLap : '' };
                    break;
                }
                case 'final_lap': banner = { t: 2.6, text: tr('hud.final_lap'), colour: AMBER, flags: true }; break;
                case 'sector': {
                    const i = evt.index, prev = prevBest[i];
                    let text, colour;
                    if (!isFinite(prev)) { text = evt.time.toFixed(2); colour = '#7dd3fc'; }
                    else if (evt.time <= prev) { text = '-' + (prev - evt.time).toFixed(2); colour = '#c084fc'; }
                    else { text = '+' + (evt.time - prev).toFixed(2); colour = '#ffb066'; }
                    prevBest[i] = Math.min(prev, evt.time);
                    plate = { t: 3.2, head: 'S' + (i + 1), text: text, colour: colour, sub: '' };
                    break;
                }
                case 'position':
                    if (me || evt.car === undefined) {
                        posAnim = 1; posDir = evt.to < evt.from ? 1 : -1; posFrom = evt.from;
                        standings.showAll(4.5);
                    }
                    break;
                case 'respawn': if (me) pop('respawn', tr('hud.respawn'), '#bfeaff', 0, 1.3); break;
                case 'drift_level': if (me) driftArc.flash(evt.level); break;
                case 'turbo_burst':
                    if (me) { hints.turbos++; if (hints.turbos <= TURBO_HINT_UNTIL) saveHints(); }
                    break;
                case 'style_bank': if (me) pop('bank', labels.style || 'Style', evt.multiplier > 2 ? WARN_AMBER : '#3ee6ff', evt.points, 1.3); break;
                case 'near_miss': if (me) pop('near_miss', tr('hud.near_miss'), '#ffb066', evt.bonus); break;
                case 'slingshot':
                    if (me) { slingAt = curRace ? curRace.time : -Infinity; pop('slingshot', tr('hud.slingshot'), '#ffdc86', evt.points); }
                    break;
                case 'trick': if (me) pop('trick.' + evt.id, tr('trick.' + evt.id), TRICK_COL[evt.id] || '#a78bfa', evt.points, 1.6); break;
                case 'landing':
                    if (me) { const q = evt.quality; pop('landing.' + q, tr('landing.' + (q === 'crash' ? 'pancake' : q)), LAND_COL[q] || '#fff', evt.points, 1.4); }
                    break;
                case 'reverse_hero': if (me) pop('reverse_hero', tr('trick.reverse_hero'), '#fde047', evt.points); break;
                case 'j_turn': if (me) pop('j_turn', tr('trick.j_turn'), '#fde047', evt.points); break;
                case 'boost_pad':
                    if (me) pop(evt.superTurbo ? 'super' : 'boost', tr(evt.superTurbo ? 'hud.super_turbo' : 'hud.boost'), WARN_AMBER, evt.points, 1.1);
                    break;
                case 'gift': if (me) pop('gift', tr('gift.' + evt.bonus), '#ffd879', 0, 1.4); break;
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
                case 'zombie_hit': if (me) pop('zombie', tr('hud.zombie_hit'), '#a3e635', evt.points); break;
                case 'spider_hit': if (me) { hitFlash = 0.8; pop('spider_hit', tr('hud.spider_hit'), '#f87171', 0, 1.6, 1); } break;
                case 'spider_web': if (me) { hitFlash = 0.35; pop('spider_web', tr('hud.spider_web'), '#e2e8f0', 0, 1.4, 1); } break;
                case 'spider_web_snap': if (me) pop('spider_web_snap', tr('hud.spider_web_snap'), '#8cff6b', 0, 1.0); break;
                case 'animal_hit': if (me) pop('animal_hit', tr('hud.cow_bowling'), '#f8fafc', evt.points); break;
                case 'strike': if (me) pop('strike', tr('hud.strike') + ' ' + evt.count, '#ffd66b', 0, 1.8); break;
                case 'pickup': if (me) { slotPulse = 1; hints.weapons++; if (hints.weapons <= WEAPON_HINT_UNTIL + 1) saveHints(); } break;
                case 'hit':
                    if (evt.car === 0) {
                        hitFlash = evt.heavy ? 0.9 : 0.55;
                        if (evt.weapon && AD.WEAPONS[evt.weapon] && evt.by !== 0) pop('hit.' + evt.weapon, weaponName(evt.weapon), '#ff7a7a', 0, 1.2, 1);
                    } else if (evt.by === 0) {
                        hitConfirmT = 0.45;
                        if (race && race.cars && race.cars[0] && (race.cars[0].hitStreak || 0) < 2) hitConfirmStreak = 1;
                    }
                    break;
                case 'hit_streak':
                    if (me) {
                        hitConfirmT = 0.65;
                        hitConfirmStreak = evt.streak || 2;
                        pop('hit_streak', tr('hud.hit_streak', { n: hitConfirmStreak }), '#ffd23c', evt.bonus, 1.5);
                    }
                    break;
                case 'clean_lap': if (me) pop('clean_lap', tr('hud.clean_lap'), '#5eead4', evt.bonus, 1.6); break;
                case 'banana_slip': if (me) { hitFlash = 0.45; pop('banana', weaponName('banana'), '#fde047', 0, 1.2, 1); } break;
                case 'shrink_hit': if (me) { hitFlash = 0.6; pop('shrink', weaponName('shrink_ray'), '#e879f9', 0, 1.4, 1); } break;
                case 'trampoline_bounce': if (me) pop('trampoline', weaponName('trampoline'), '#fb7185', 0, 1.1); break;
                case 'emp_hit':
                    if (evt.car === 0 && evt.by !== 0) { hitFlash = 0.65; pop('emp', weaponName('emp'), '#38bdf8', 0, 1.2, 1); }
                    break;
                case 'frost_burst':
                    if (evt.frozen > 0 && evt.by !== 0 && race && race.cars[0] && race.cars[0].v.frozen > 0 &&
                        AD.distance(evt.x, evt.y, race.cars[0].v.x, race.cars[0].v.y) < (evt.r || 8) + 0.5) {
                        hitFlash = 0.55;
                        pop('frozen', tr('hud.frozen'), '#bae6fd', 0, 1.2, 1);
                    }
                    break;
                case 'horn':
                    if (Array.isArray(evt.victims) && evt.victims.includes(0) && evt.car !== 0) { hitFlash = 0.65; pop('horn', weaponName('air_horn'), '#fbbf24', 0, 1.1, 1); }
                    break;
                case 'harpoon_attach':
                    if (evt.target === 0 && evt.car !== 0) { hitFlash = 0.45; pop('harpoon', weaponName('harpoon'), '#94a3b8', 0, 1.1, 1); }
                    break;
                case 'toast': if (me) pop('toast', tr('hud.toast'), '#fb923c', 0, 1.4); break;
                case 'elimination_warn': if (race) pop('elim_warn', tr('hud.next_out') + ' ' + nameOf(race, evt.car), evt.car === 0 ? WARN_RED : WARN_AMBER, 0, 2.0, 1); break;
                case 'eliminated': if (race) pop('elim.' + evt.car, tr('hud.eliminated', { name: nameOf(race, evt.car) }), evt.car === 0 ? WARN_RED : '#ffffff', 0, 2.2, 1); break;
                case 'bomb_given': if (race) pop('bomb', evt.car === 0 ? tr('hud.have_bomb') : tr('hud.bomb', { name: nameOf(race, evt.car) }), evt.car === 0 ? WARN_RED : WARN_AMBER, 0, 2.0, 1); break;
                case 'bomb_pass': if (evt.to === 0) pop('bomb_pass', tr('hud.have_bomb'), WARN_RED, 0, 1.8, 1); break;
                case 'bomb_blast': blast = 1; break;
                case 'clock': clockBig = { sec: evt.seconds, t: 0 }; break;
                case 'sweeper': pop('sweeper', tr('hud.sweeper', { seconds: (race && race.rules && race.rules.sweeper) || 45 }), WARN_AMBER, 0, 2.4, 1); break;
                case 'finish':
                    if (me) banner = { t: 99, hold: true, text: labels.finish, colour: AMBER, flags: true };
                    break;
                default: break;
            }
        }

        function radio(msg) {
            if (!msg || !msg.text) return;
            const d = AD.DRIVERS.find(e => e.id === msg.driverId) || null;
            const size = X.fs2(13.5);
            c.font = '600 ' + size + 'px ' + kit.TEXT;
            const lines = kit.wrap(c, msg.text, 276, 3);
            const item = {
                driverId: msg.driverId || 'marshal', name: d ? d.name : (msg.name || ''), lines: lines, age: 0, size: size,
                life: 4.2, accent: d ? d.portrait.helmet : '#facc15'
            };
            if (comms && comms.age < comms.life - 0.5) { queue.length = 0; queue.push(item); } else { comms = item; }
        }

        return {
            resize: resize,
            /* Reserve the lowest px of the canvas for on-screen touch controls. */
            setInset(px) { px = Math.max(0, px | 0); if (px !== inset) { inset = px; layout(); } },
            event: event,
            radio: radio,
            showMessage(value, seconds) { popups.push({ key: 'msg:' + value, text: value, colour: '#ffe6a8', life: seconds || 1.6, prio: 1 }); },
            popup(value, colour) { popups.push({ key: 'pop:' + value, text: value, colour: colour || '#ffffff', life: 1.4 }); },
            clear() { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); },
            render: render,
            dispose() {
                popups.clear(); queue.length = 0; comms = null; animalWarn.length = 0; gfx.reset();
                delta = newDelta();
                curRace = null;
            }
        };
    };
})();
