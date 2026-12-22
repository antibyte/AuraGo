(function () {
    'use strict';
    // Pure math and small SVG helpers for the Synth Studio read-outs: the master
    // dB label, the LED level meter, the EQ and filter response curves and the
    // envelope shape. Everything here is feedback only; nothing touches audio.
    const FS = 48000;
    const F_MIN = 20, F_MAX = 20000;
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

    // ---- master level and LED segments ---------------------------
    function gainToDb(gain) {
        const g = num(gain, 0);
        return g > 0.00001 ? 20 * Math.log10(g) : -Infinity;
    }
    // Number of lit segments for a linear peak: `segments` steps over floorDb..0 dB.
    function meterLit(peak, segments = 16, floorDb = -48) {
        const db = gainToDb(peak);
        if (!Number.isFinite(db) || db <= floorDb) return 0;
        return clamp(Math.ceil(((db - floorDb) / -floorDb) * segments), 0, segments);
    }
    // Rises at once, falls a little per frame (a calm ballistic).
    function meterFollow(previous, target, fall = 0.35) {
        return target >= previous ? target : Math.max(target, previous - fall);
    }
    function segmentTone(index, count = 16) {
        const f = index / count;
        return f < 0.62 ? 'g' : f < 0.85 ? 'a' : 'r';
    }
    function meterMarkup(label, segments = 16) {
        let cells = '';
        for (let i = 0; i < segments; i++) cells += '<i class="ss-led-seg" data-tone="' + segmentTone(i, segments) + '"></i>';
        return '<div class="ss-led-meter" data-led-meter data-lit="0" role="img" aria-label="' + label + '">' + cells + '</div>';
    }
    function paintMeter(meter, lit) {
        if (!meter || meter.dataset.lit === String(lit)) return false;
        meter.dataset.lit = String(lit);
        const cells = meter.children;
        for (let i = 0; i < cells.length; i++) cells[i].classList.toggle('is-on', i < lit);
        return true;
    }

    // ---- biquad magnitude (Web Audio BiquadFilterNode formulas) -----------
    function biquad(type, frequency, gainDb, q) {
        const w0 = 2 * Math.PI * clamp(frequency, 10, FS / 2 - 1) / FS, cos = Math.cos(w0), sin = Math.sin(w0);
        const A = Math.pow(10, num(gainDb, 0) / 40), Q = Math.max(0.0001, num(q, 1));
        const aQ = sin / (2 * Q), aQdB = sin / (2 * Math.pow(10, Q / 20)), aS = sin / 2 * Math.SQRT2;
        const sA = 2 * Math.sqrt(A);
        let b, a;
        switch (type) {
            case 'lowpass': b = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2]; a = [1 + aQdB, -2 * cos, 1 - aQdB]; break;
            case 'highpass': b = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2]; a = [1 + aQdB, -2 * cos, 1 - aQdB]; break;
            case 'bandpass': b = [aQ, 0, -aQ]; a = [1 + aQ, -2 * cos, 1 - aQ]; break;
            case 'notch': b = [1, -2 * cos, 1]; a = [1 + aQ, -2 * cos, 1 - aQ]; break;
            case 'peaking': b = [1 + aQ * A, -2 * cos, 1 - aQ * A]; a = [1 + aQ / A, -2 * cos, 1 - aQ / A]; break;
            case 'lowshelf':
                b = [A * ((A + 1) - (A - 1) * cos + sA * aS), 2 * A * ((A - 1) - (A + 1) * cos), A * ((A + 1) - (A - 1) * cos - sA * aS)];
                a = [(A + 1) + (A - 1) * cos + sA * aS, -2 * ((A - 1) + (A + 1) * cos), (A + 1) + (A - 1) * cos - sA * aS];
                break;
            case 'highshelf':
                b = [A * ((A + 1) + (A - 1) * cos + sA * aS), -2 * A * ((A - 1) + (A + 1) * cos), A * ((A + 1) + (A - 1) * cos - sA * aS)];
                a = [(A + 1) - (A - 1) * cos + sA * aS, 2 * ((A - 1) - (A + 1) * cos), (A + 1) - (A - 1) * cos - sA * aS];
                break;
            default: b = [1, 0, 0]; a = [1, 0, 0];
        }
        return { b, a };
    }
    function magnitudeDb(coefficients, frequency) {
        const w = 2 * Math.PI * frequency / FS, { b, a } = coefficients;
        const re = (c) => c[0] + c[1] * Math.cos(w) + c[2] * Math.cos(2 * w);
        const im = (c) => -c[1] * Math.sin(w) - c[2] * Math.sin(2 * w);
        const nr = re(b), ni = im(b), dr = re(a), di = im(a);
        const mag = Math.sqrt((nr * nr + ni * ni) / Math.max(1e-30, dr * dr + di * di));
        return 20 * Math.log10(Math.max(1e-6, mag));
    }
    function frequencies(points = 96) {
        const out = [];
        for (let i = 0; i < points; i++) out.push(F_MIN * Math.pow(F_MAX / F_MIN, i / (points - 1)));
        return out;
    }
    // The master EQ, exactly as createMaster() builds it (synth-studio-fx.js).
    const EQ_BANDS = [['lowshelf', 110, 0], ['peaking', 1000, 0.9], ['highshelf', 5000, 0]];
    function eqResponse(low, mid, high, points = 96) {
        const gains = [num(low, 0), num(mid, 0), num(high, 0)].map(g => clamp(g, -18, 18));
        const stages = EQ_BANDS.map(([type, f, q], i) => biquad(type, f, gains[i], q));
        return frequencies(points).map(f => stages.reduce((sum, s) => sum + magnitudeDb(s, f), 0));
    }
    // The designer cutoff knob maps to Hz as in createVoice() (synth-studio-voices.js),
    // without the per note floor of pitch*1.35. Web Audio low/high pass Q is in dB.
    function cutoffHz(cutoff) {
        return clamp(180 + Math.pow(clamp(num(cutoff, 0.65), 0.05, 1), 1.7) * 9500, 120, 16000);
    }
    const FILTER_TYPES = ['lowpass', 'highpass', 'bandpass', 'notch'];
    function filterResponse(type, cutoff, q, points = 96) {
        const kind = FILTER_TYPES.includes(type) ? type : 'lowpass';
        const stage = biquad(kind, cutoffHz(cutoff), 0, clamp(num(q, 1), 0.7, 15));
        return frequencies(points).map(f => magnitudeDb(stage, f));
    }

    // ---- SVG geometry -------------------------------------------------------
    const VIEW_W = 240, VIEW_H = 90;
    let curveUid = 0;
    const freqX = (f, width = VIEW_W) => width * Math.log(clamp(f, F_MIN, F_MAX) / F_MIN) / Math.log(F_MAX / F_MIN);
    const dbY = (db, minDb, maxDb, height = VIEW_H) => height * (1 - (clamp(db, minDb, maxDb) - minDb) / (maxDb - minDb));
    function curvePaths(values, minDb, maxDb, width = VIEW_W, height = VIEW_H) {
        const n = values.length;
        const pts = values.map((db, i) => (width * i / (n - 1)).toFixed(1) + ' ' + dbY(db, minDb, maxDb, height).toFixed(1));
        const line = 'M' + pts.join('L');
        const base = dbY(0, minDb, maxDb, height).toFixed(1);
        return { line, fill: line + 'L' + width + ' ' + base + 'L0 ' + base + 'Z' };
    }
    function gridMarkup(minDb, maxDb) {
        let g = '';
        for (const f of [50, 200, 500, 2000, 5000]) g += '<line class="ss-curve-sub" x1="' + freqX(f).toFixed(1) + '" x2="' + freqX(f).toFixed(1) + '" y1="0" y2="' + VIEW_H + '"/>';
        for (const f of [100, 1000, 10000]) g += '<line x1="' + freqX(f).toFixed(1) + '" x2="' + freqX(f).toFixed(1) + '" y1="0" y2="' + VIEW_H + '"/>';
        for (const db of (minDb <= -25 ? [10, -10, -20] : [10, -10])) {
            const y = dbY(db, minDb, maxDb).toFixed(1);
            g += '<line class="ss-curve-sub" x1="0" x2="' + VIEW_W + '" y1="' + y + '" y2="' + y + '"/>';
        }
        g += '<line class="ss-curve-zero" x1="0" x2="' + VIEW_W + '" y1="' + dbY(0, minDb, maxDb).toFixed(1) + '" y2="' + dbY(0, minDb, maxDb).toFixed(1) + '"/>';
        return '<g class="ss-curve-grid">' + g + '</g>';
    }
    const EQ_RANGE = [-20, 20], FILTER_RANGE = [-30, 20];
    function eqPaths(low, mid, high) {
        return curvePaths(eqResponse(low, mid, high), EQ_RANGE[0], EQ_RANGE[1]);
    }
    function filterPaths(type, cutoff, q) {
        return curvePaths(filterResponse(type, cutoff, q), FILTER_RANGE[0], FILTER_RANGE[1]);
    }
    // Every colour comes from the finish tokens (CSS), so a finish change needs no repaint.
    function svgShell(kind, label, grid, extra) {
        const gid = 'ss-cg-' + kind + '-' + (++curveUid);
        const stop = (offset, alpha) => '<stop offset="' + offset + '" style="stop-color:var(--ss-lcd)" stop-opacity="' + alpha + '"/>';
        const defs = '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' + stop('0%', 0.3) + stop('68%', 0.08) + stop('100%', 0.01) + '</linearGradient></defs>';
        return '<svg class="ss-curve ss-curve-' + kind + '" data-curve="' + kind + '" viewBox="0 0 ' + VIEW_W + ' ' + VIEW_H + '" preserveAspectRatio="none" role="img" aria-label="' + label + '">' + defs + grid + '<path class="ss-curve-fill" fill="url(#' + gid + ')" d=""/>' + (extra || '') + '<path class="ss-curve-line" d=""/></svg>';
    }
    function eqMarkup(label) { return svgShell('eq', label, gridMarkup(EQ_RANGE[0], EQ_RANGE[1])); }
    function filterMarkup(label) {
        return svgShell('filter', label, gridMarkup(FILTER_RANGE[0], FILTER_RANGE[1]), '<line class="ss-curve-marker" x1="0" x2="0" y1="0" y2="' + VIEW_H + '"/>');
    }

    // ---- envelope shape -----------------------------------------------------
    // Segment widths grow with the square root of their time so a 4 s attack does
    // not squash a 20 ms one; the sustain stage is a fixed share of the width.
    const ADSR_PAD = 10;  // room for the handles above and below the curve
    function adsrPoints(attack, decay, sustain, release, width = VIEW_W, height = VIEW_H) {
        const a = clamp(num(attack, 0), 0, 30), d = clamp(num(decay, 0), 0, 30), r = clamp(num(release, 0), 0, 30);
        const s = clamp(num(sustain, 0), 0, 1.5);
        const weight = [Math.sqrt(a) + 0.12, Math.sqrt(d) + 0.12, 1.1, Math.sqrt(r) + 0.12];
        const total = weight.reduce((x, y) => x + y, 0);
        const top = Math.max(1, s), pad = ADSR_PAD, usable = height - pad * 2;
        const y = level => pad + usable * (1 - level / top);
        let x = 0;
        const xs = weight.map(w => (x += w / total * width));
        return [[0, y(0)], [xs[0], y(1)], [xs[1], y(s)], [xs[2], y(s)], [xs[3], y(0)]];
    }
    // The inverse of adsrPoints for a dragged point: 'a' sets the attack, 'd' decay and sustain, 'r' (where the
    // release begins) the release and sustain. x and y are fractions of the glass.
    function adsrDrag(point, x, y, attack, decay, release) {
        const weight = time => Math.sqrt(clamp(num(time, 0), 0, 30)) + 0.12, time = w => Math.pow(Math.max(0, w - 0.12), 2);
        const a = weight(attack), d = weight(decay), r = weight(release), f = clamp(x, 0.02, 0.96);
        const sustain = clamp(1 - (clamp(y, 0, 1) * VIEW_H - ADSR_PAD) / (VIEW_H - ADSR_PAD * 2), 0, 1);
        if (point === 'a') return { attack: time(f * (d + 1.1 + r) / (1 - f)) };
        if (point === 'd') return { decay: time((f * (a + 1.1 + r) - a) / (1 - f)), sustain };
        return { release: time((a + d + 1.1) / f - (a + d + 1.1)), sustain };
    }
    // Follows the pointer over a display: down(x, y) returns the move handler (or null); coordinates are fractions.
    // end() runs once when the pointer is let go.
    function dragOn(host, selector, down, end, signal) {
        host.addEventListener('pointerdown', event => {
            const glass = event.target.closest(selector);
            if (!glass || !host.contains(glass) || event.button !== 0) return;
            const box = glass.getBoundingClientRect();
            const at = e => [clamp((e.clientX - box.left) / (box.width || 1), 0, 1), clamp((e.clientY - box.top) / (box.height || 1), 0, 1)];
            const move = down(glass, ...at(event));
            if (!move) return;
            event.preventDefault();
            const life = new AbortController();
            const follow = e => { if (e.pointerId === event.pointerId) move(...at(e)); };
            const stop = e => { if (e.pointerId !== event.pointerId) return; life.abort(); end?.(glass); };
            window.addEventListener('pointermove', follow, { signal: life.signal });
            window.addEventListener('pointerup', stop, { signal: life.signal });
            window.addEventListener('pointercancel', stop, { signal: life.signal });
            signal?.addEventListener('abort', () => life.abort(), { signal: life.signal });
            move(...at(event));
        }, { signal });
    }
    // Writes a value into a range input the way a drag of its dial would (the input clamps and steps it).
    function setInput(input, value) {
        if (!input || input.disabled) return;
        const before = input.value;
        input.value = String(value);
        if (input.value !== before) input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function adsrPaths(attack, decay, sustain, release) {
        const pts = adsrPoints(attack, decay, sustain, release);
        const line = 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L');
        return { line, fill: line + 'L0 ' + pts[0][1].toFixed(1) + 'Z' };
    }
    function adsrMarkup(label) {
        let g = '';
        for (const x of [60, 120, 180]) g += '<line class="ss-curve-sub" x1="' + x + '" x2="' + x + '" y1="0" y2="' + VIEW_H + '"/>';
        g += '<line class="ss-curve-sub" x1="0" x2="' + VIEW_W + '" y1="' + (VIEW_H / 2).toFixed(1) + '" y2="' + (VIEW_H / 2).toFixed(1) + '"/>';
        g += '<line class="ss-curve-zero" x1="0" x2="' + VIEW_W + '" y1="' + (VIEW_H - ADSR_PAD) + '" y2="' + (VIEW_H - ADSR_PAD) + '"/>';
        return svgShell('adsr', label, '<g class="ss-curve-grid">' + g + '</g>');
    }

    // ---- painting -----------------------------------------------------------
    function setPaths(svg, paths) {
        const line = svg.querySelector('.ss-curve-line'), fill = svg.querySelector('.ss-curve-fill');
        if (line) line.setAttribute('d', paths.line);
        if (fill) fill.setAttribute('d', paths.fill);
    }
    function paintEq(svg, low, mid, high) { if (svg) setPaths(svg, eqPaths(low, mid, high)); }
    function paintFilter(svg, type, cutoff, q) {
        if (!svg) return;
        setPaths(svg, filterPaths(type, cutoff, q));
        const hz = cutoffHz(cutoff), x = freqX(hz).toFixed(1);
        const marker = svg.querySelector('.ss-curve-marker');
        if (marker) {
            marker.setAttribute('x1', x);
            marker.setAttribute('x2', x);
        }
    }
    function paintAdsr(svg, attack, decay, sustain, release) { if (svg) setPaths(svg, adsrPaths(attack, decay, sustain, release)); }

    // ---- the sound view: oscillator, LFO and pitch pictures, drag maths -----
    // The custom partials of the voice engine (CUSTOM_HARMONICS in synth-studio-voices.js).
    const HARMONICS = {
        w9999: [0, 1, 0.48, 0.32, 0.22, 0.14, 0.09, 0.05, 0.08],
        supersaw: [0, 1, 0.62, 0.44, 0.33, 0.26, 0.21, 0.17, 0.14, 0.11, 0.09, 0.07, 0.05],
        pulse25: [0, 1, 0.71, 0.33, 0, -0.2, -0.24, -0.14, 0, 0.11, 0.14],
        pulse12: [0, 1, 0.92, 0.8, 0.64, 0.46, 0.28, 0.12, 0, -0.09, -0.13, -0.12],
        formant: [0, 1, 0.72, 0.85, 0.48, 0.62, 0.3, 0.18, 0.24, 0.12, 0.06],
        bell: [0, 1, 0.15, 0.68, 0.08, 0.42, 0.05, 0.28, 0.03, 0.19, 0.12],
        organ: [0, 1, 0.85, 0.7, 0.5, 0, 0.35, 0, 0.45, 0, 0, 0, 0.25],
        metallic: [0, 1, 0.08, 0.45, 0.12, 0.62, 0.05, 0.55, 0.15, 0.38, 0.06, 0.42],
        warm_saw: [0, 1, 0.58, 0.34, 0.21, 0.12, 0.07, 0.04, 0.02],
        hollow: [0, 1, 0.04, 0.62, 0.02, 0.36, 0.01, 0.22, 0.01, 0.12]
    };
    const peaks = {};
    const frac = x => x - Math.floor(x);
    // One sample of a wave at `phase` (in cycles), peak normalised to 1.
    function waveSample(wave, phase) {
        const t = frac(phase), harmonics = HARMONICS[wave];
        if (harmonics) {
            const sum = x => harmonics.reduce((out, h, k) => out + h * Math.sin(2 * Math.PI * k * x), 0);
            if (!peaks[wave]) { let max = 0; for (let i = 0; i < 128; i++) max = Math.max(max, Math.abs(sum(i / 128))); peaks[wave] = max || 1; }
            return sum(t) / peaks[wave];
        }
        if (wave === 'square') return t < 0.5 ? 1 : -1;
        if (wave === 'triangle') return t < 0.25 ? 4 * t : t < 0.75 ? 2 - 4 * t : 4 * t - 4;
        if (wave === 'sawtooth') return 2 * frac(t + 0.5) - 1;
        return Math.sin(2 * Math.PI * t);
    }
    const noiseSample = i => { const x = Math.sin((i + 1) * 12.9898) * 43758.5453; return 2 * frac(x) - 1; };
    // The summed oscillators of a patch over `cycles` periods, as the voice engine builds them: main wave (or pulse),
    // frequency modulation, second oscillator, sub and noise. `shift` draws one detuned unison copy.
    function patchSample(patch, phase, index, shift = 0) {
        let p = phase * (1 + shift);
        for (const [mod, ratio, depth] of [[patch.mod, patch.ratio, patch.depth], [patch.mod2, patch.ratio2, patch.depth2], [patch.mod3, patch.ratio3, patch.depth3]]) {
            if (mod) p += clamp(num(depth, 0), 0, 24) / (2 * Math.PI) * waveSample(mod, phase * num(ratio, 1));
        }
        const width = num(patch.pulseWidth, 0);
        const main = width > 0 ? (frac(p) < clamp(width, 0.05, 0.95) ? 1 : -1) : waveSample(patch.wave, p);
        const second = patch.unison >= 3 ? 0 : num(patch.second, 0);
        const sub = num(patch.sub, 0);
        let value = main;
        if (second) value += second * (width > 0 ? (frac(p * 1.0 + 0.17) < width ? 1 : -1) : waveSample(patch.wave, p * Math.pow(2, num(patch.detune, 8) / 1200) + 0.17));
        if (sub) value += sub * 1.6 * waveSample(patch.subWave || 'sine', phase * (patch.subOctave === 2 ? 0.25 : 0.5));
        value /= 1 + second * 0.6 + sub;
        if (patch.noise) value += num(patch.noise, 0) * 0.45 * noiseSample(index);
        return value;
    }
    function pathOf(count, sample, width = VIEW_W, height = VIEW_H) {
        let d = '';
        for (let i = 0; i <= count; i++) {
            const x = width * i / count, y = height / 2 - clamp(sample(i / count, i), -1.15, 1.15) * height * 0.38;
            d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
        }
        return d;
    }
    function wavePaths(patch) {
        const gain = 0.55 + 0.45 * clamp(num(patch.level, 0.22) / 0.5, 0, 1);
        const line = pathOf(480, (t, i) => gain * patchSample(patch, t * 3, i));
        const voices = patch.unison >= 5 ? [1, -1, 0.52, -0.52] : patch.unison >= 3 ? [1, -1] : [];
        const spread = 0.004 + clamp(num(patch.detune, 8), 1, 60) / 1500;
        const ghost = voices.map(v => pathOf(240, (t, i) => gain * patchSample(patch, t * 3 + v * spread * 6, i, v * spread))).join('');
        return { line, fill: line + 'L' + VIEW_W + ' ' + (VIEW_H / 2) + 'L0 ' + (VIEW_H / 2) + 'Z', ghost };
    }
    // Two seconds of the LFO: silent until the start delay, then `rate` cycles a second at `depth`.
    function lfoPaths(lfo) {
        const rate = clamp(num(lfo?.rate, 3), 0.05, 20), depth = clamp(num(lfo?.depth, 0), 0, 1), delay = clamp(num(lfo?.delay, 0), 0, 8);
        const line = pathOf(320, t => { const s = t * 2; return s < delay ? 0 : depth * waveSample(lfo?.wave || 'sine', (s - delay) * rate); });
        return { line, fill: line + 'L' + VIEW_W + ' ' + (VIEW_H / 2) + 'L0 ' + (VIEW_H / 2) + 'Z' };
    }
    // Pitch over the first 0.6 s: it starts at `ratio` times the note and glides to the note within `time`.
    function pitchPaths(ratio, time) {
        const r = clamp(num(ratio, 1), 0.25, 4), span = clamp(num(time, 0.045), 0.015, 0.6);
        const line = pathOf(240, t => { const s = t * 0.6; return (s < span ? Math.log2(r) * (1 - s / span) : 0) / 2 * 1.1; });
        return { line, fill: line + 'L' + VIEW_W + ' ' + (VIEW_H / 2) + 'L0 ' + (VIEW_H / 2) + 'Z' };
    }
    // The inverses of the two cutoff mappings, so a point on a response can be dragged. x is 0..1 of the glass.
    const hzAt = x => F_MIN * Math.pow(F_MAX / F_MIN, clamp(x, 0, 1));
    const cutoffAt = x => clamp(Math.pow(Math.max(0, hzAt(x) - 180) / 9500, 1 / 1.7), 0.05, 1);
    // The channel filter of a track bus (updateTrackBus in synth-studio-voices.js): tone blends with the preset cutoff.
    function channelFilter(tone, resonance, presetCutoff) {
        const blend = Number.isFinite(presetCutoff) ? num(tone, 0.5) * 0.65 + presetCutoff * 0.35 : num(tone, 0.5);
        const reso = clamp(num(resonance, 0), 0, 1);
        return { hz: 240 + blend * 18500, q: 0.7 + blend * 0.8 + Math.pow(reso, 1.35) * 11.5 };
    }
    const toneAt = (x, presetCutoff) => {
        const blend = (hzAt(x) - 240) / 18500;
        return clamp(Number.isFinite(presetCutoff) ? (blend - presetCutoff * 0.35) / 0.65 : blend, 0, 1);
    };
    // Response of one biquad plus the position of its corner, as fractions of the glass.
    function responsePaths(type, hz, q) {
        const stage = biquad(type, hz, 0, q);
        const paths = curvePaths(frequencies(120).map(f => magnitudeDb(stage, f)), FILTER_RANGE[0], FILTER_RANGE[1]);
        paths.x = freqX(hz) / VIEW_W;
        paths.y = dbY(magnitudeDb(stage, hz), FILTER_RANGE[0], FILTER_RANGE[1]) / VIEW_H;
        return paths;
    }
    function waveMarkup(label) { return svgShell('wave', label, '<g class="ss-curve-grid"><line class="ss-curve-zero" x1="0" x2="240" y1="45" y2="45"/></g>', '<path class="ss-curve-ghost" d=""/>'); }
    function lineMarkup(kind, label) { return svgShell(kind, label, '<g class="ss-curve-grid"><line class="ss-curve-zero" x1="0" x2="240" y1="45" y2="45"/></g>'); }

    // ---- values with units --------------------------------------------------
    const THIN = String.fromCharCode(8201), MINUS = String.fromCharCode(8722);
    const formats = new Map();
    // Key names as they are printed on the keyboards of the interface language.
    function keys(text) {
        const german = typeof document !== 'undefined' && (document.documentElement.lang || '').startsWith('de');
        return german ? text.replace(/Ctrl/g, 'Strg').replace(/Shift/g, 'Umschalt') : text;
    }
    function number(value, digits) {
        const lang = (typeof document !== 'undefined' && document.documentElement.lang) || 'en', key = lang + digits;
        let format = formats.get(key);
        if (!format) formats.set(key, (format = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false })));
        const text = format.format(Math.abs(value));
        return (value < 0 && Number(Math.abs(value).toFixed(digits)) !== 0 ? MINUS : '') + text;
    }
    const signed = (value, digits) => (Number(value.toFixed(digits)) > 0 ? '+' : '') + number(value, digits);
    const unit = (text, name) => text + THIN + name;
    const hertz = hz => hz >= 1000 ? unit(number(hz / 1000, hz >= 10000 ? 1 : 2), 'kHz') : unit(number(hz, hz < 100 && hz % 1 ? 1 : 0), 'Hz');
    const FORMATS = {
        pct: v => unit(number(v * 100, 0), '%'),
        bip: v => unit(signed(v * 100, 0), '%'),
        gain: v => { const db = gainToDb(v); return Number.isFinite(db) ? unit(signed(db, 1), 'dB') : MINUS + String.fromCharCode(8734); },
        db: v => unit(signed(v, 1), 'dB'),
        pan: v => Math.abs(v) < 0.005 ? 'C' : unit(v < 0 ? 'L' : 'R', number(Math.abs(v) * 100, 0)),
        sec: v => v < 0.9995 ? unit(number(v * 1000, 0), 'ms') : unit(number(v, v < 10 ? 2 : 1), 's'),
        hz: hertz,
        rate: v => unit(number(v, v < 10 ? 2 : 1), 'Hz'),
        cutoff: v => hertz(cutoffHz(v)),
        cents: v => unit(number(v, 0), 'ct'),
        ratio: v => number(v, 2) + String.fromCharCode(215),
        index: v => number(v, 2),
        q: v => number(v, 1),
        semi: v => unit(signed(12 * Math.log2(Math.max(0.01, v)), 1), 'st'),
        bits: v => unit(number(v, 0), 'bit'),
        model: v => number(v + 1, 0),
        vowel: v => 'AEIOU'[Math.round(clamp(v, 0, 1) * 4)] + THIN + number(v * 100, 0)
    };
    function format(kind, value) {
        const v = num(value, 0);
        return (FORMATS[kind] || FORMATS.index)(v);
    }
    // Coalesces a burst of input events into one repaint per animation frame.
    function scheduler(callback) {
        let queued = false;
        return () => {
            if (queued) return;
            const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : fn => fn();
            queued = true;
            raf(() => { queued = false; callback(); });
        };
    }

    window.SynthStudioCurves = { keys,
        FS, EQ_RANGE, FILTER_RANGE, VIEW_W, VIEW_H,
        gainToDb, meterLit, meterFollow, segmentTone, meterMarkup, paintMeter,
        biquad, magnitudeDb, frequencies, eqResponse, cutoffHz, filterResponse, freqX, dbY,
        curvePaths, eqPaths, filterPaths, adsrPoints, adsrPaths, eqMarkup, filterMarkup, adsrMarkup,
        paintEq, paintFilter, paintAdsr, scheduler,
        setPaths, wavePaths, lfoPaths, pitchPaths, cutoffAt, toneAt, channelFilter,
        responsePaths, waveMarkup, lineMarkup, format, adsrDrag, dragOn, setInput
    };
})();
