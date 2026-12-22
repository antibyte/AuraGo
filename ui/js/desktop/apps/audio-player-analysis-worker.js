'use strict';

// Listens to a whole song once: waveform peaks split into low, middle and high
// tones, perceived loudness, tempo and the silence at both ends. The page
// decodes the file and hands over plain samples.

const POINTS = 1600;

// Second-order filter; direct form, one state per call.
function biquad(input, output, b0, b1, b2, a1, a2) {
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < input.length; i++) {
        const x = input[i];
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x;
        y2 = y1; y1 = y;
        output[i] = y;
    }
    return output;
}

function pass(kind, frequency, rate) {
    const w = 2 * Math.PI * Math.min(frequency, rate * 0.45) / rate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
    const a0 = 1 + alpha;
    const b = kind === 'low' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
    return [b[0] / a0, b[1] / a0, b[2] / a0, -2 * cos / a0, (1 - alpha) / a0];
}

// The K weighting of ITU-R BS.1770 for any sample rate: a high shelf that
// stands for the head, then a high pass.
function weighting(rate) {
    const k1 = Math.tan(Math.PI * 1681.974450955533 / rate);
    const q1 = 0.7071752369554196;
    const vh = Math.pow(10, 3.999843853973347 / 20);
    const vb = Math.pow(vh, 0.4996667741545416);
    const n1 = 1 + k1 / q1 + k1 * k1;
    const k2 = Math.tan(Math.PI * 38.13547087602444 / rate);
    const q2 = 0.5003270373238773;
    const n2 = 1 + k2 / q2 + k2 * k2;
    return [
        [(vh + vb * k1 / q1 + k1 * k1) / n1, 2 * (k1 * k1 - vh) / n1, (vh - vb * k1 / q1 + k1 * k1) / n1, 2 * (k1 * k1 - 1) / n1, (1 - k1 / q1 + k1 * k1) / n1],
        [1, -2, 1, 2 * (k2 * k2 - 1) / n2, (1 - k2 / q2 + k2 * k2) / n2]
    ];
}

function loudnessOf(channels, rate) {
    const [shelf, high] = weighting(rate);
    const step = Math.round(rate * 0.1);
    const blocks = Math.floor(channels[0].length / step);
    const energy = new Float64Array(Math.max(1, blocks));
    const work = new Float32Array(channels[0].length);
    channels.forEach(samples => {
        biquad(samples, work, ...shelf);
        biquad(work, work, ...high);
        for (let b = 0; b < blocks; b++) {
            let sum = 0;
            for (let i = b * step; i < (b + 1) * step; i++) sum += work[i] * work[i];
            energy[b] += sum / step;
        }
    });
    // 400 ms windows, first the absolute and then the relative gate.
    const windows = [];
    for (let b = 0; b + 4 <= blocks; b++) windows.push((energy[b] + energy[b + 1] + energy[b + 2] + energy[b + 3]) / 4);
    const level = value => -0.691 + 10 * Math.log10(Math.max(value, 1e-12));
    const mean = list => list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length);
    const loud = windows.filter(value => level(value) > -70);
    if (!loud.length) return -70;
    const gate = level(mean(loud)) - 10;
    return level(mean(loud.filter(value => level(value) > gate)));
}

// Tempo from the rhythm of rising energy: autocorrelation between 60 and 200
// beats a minute, weighted towards the range people tap along to.
function tempoOf(mono, low, rate) {
    const hop = Math.round(rate / 100);
    const frames = Math.floor(mono.length / hop);
    if (frames < 800) return 0;
    const flux = new Float32Array(frames);
    let lastLow = 0;
    let lastAll = 0;
    for (let f = 0; f < frames; f++) {
        let a = 0;
        let b = 0;
        for (let i = f * hop; i < (f + 1) * hop; i++) { a += low[i] * low[i]; b += mono[i] * mono[i]; }
        a = Math.log1p(1000 * a / hop);
        b = Math.log1p(1000 * b / hop);
        flux[f] = Math.max(0, a - lastLow) * 1.4 + Math.max(0, b - lastAll);
        lastLow = a;
        lastAll = b;
    }
    // Take out the slow swell so only the pulse counts.
    let mean = 0;
    for (let f = 0; f < frames; f++) { mean += (flux[f] - mean) * 0.02; flux[f] = Math.max(0, flux[f] - mean); }
    const from = 30;
    const to = 200;
    const scores = new Float64Array(to * 2 + 2);
    const count = Math.min(frames, 18000);
    const begin = Math.max(0, Math.floor((frames - count) / 2));
    for (let lag = from; lag <= to * 2 + 1; lag++) {
        let sum = 0;
        for (let f = begin; f + lag < begin + count; f++) sum += flux[f] * flux[f + lag];
        scores[lag] = sum / Math.max(1, count - lag);
    }
    let best = 0;
    let bestLag = 0;
    for (let lag = from; lag <= to / 2 + 50; lag++) {
        if (lag > 100) break;
        const bpm = 6000 / lag;
        const taste = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 122) / 0.62, 2));
        const score = (scores[lag] + 0.5 * Math.max(scores[lag * 2 - 1], scores[lag * 2], scores[lag * 2 + 1])) * taste;
        if (score > best) { best = score; bestLag = lag; }
    }
    if (!bestLag) return 0;
    // Refine with the sharper peak four beats away.
    let peak = bestLag * 4;
    let top = -1;
    for (let lag = bestLag * 4 - 4; lag <= bestLag * 4 + 4; lag++) {
        let sum = 0;
        for (let f = begin; f + lag < begin + count; f++) sum += flux[f] * flux[f + lag];
        if (sum > top) { top = sum; peak = lag; }
    }
    return Math.round(24000 / peak * 10) / 10;
}

function analyse(channels, rate) {
    const length = channels[0].length;
    const mono = new Float32Array(length);
    channels.forEach(samples => { for (let i = 0; i < length; i++) mono[i] += samples[i] / channels.length; });
    const low = biquad(mono, new Float32Array(length), ...pass('low', 180, rate));
    const high = biquad(mono, new Float32Array(length), ...pass('high', 2600, rate));
    const points = Math.min(POINTS, Math.max(1, Math.floor(length / 64)));
    const shape = new Uint8Array(points * 4);
    const raw = new Float32Array(points * 4);
    const top = [0, 0, 0, 0];
    for (let p = 0; p < points; p++) {
        const from = Math.floor(p * length / points);
        const to = Math.floor((p + 1) * length / points);
        let peak = 0;
        let l = 0;
        let m = 0;
        let h = 0;
        for (let i = from; i < to; i++) {
            const x = mono[i];
            const mid = x - low[i] - high[i];
            if (x > peak) peak = x; else if (-x > peak) peak = -x;
            l += low[i] * low[i];
            m += mid * mid;
            h += high[i] * high[i];
        }
        const n = Math.max(1, to - from);
        // Peak and average together keep loud masters from becoming a block.
        const values = [0.35 * peak + 1.5 * Math.sqrt((l + m + h) / n), Math.sqrt(l / n), Math.sqrt(m / n), Math.sqrt(h / n)];
        for (let k = 0; k < 4; k++) { raw[p * 4 + k] = values[k]; if (values[k] > top[k]) top[k] = values[k]; }
    }
    for (let p = 0; p < points; p++) for (let k = 0; k < 4; k++) shape[p * 4 + k] = Math.round(255 * Math.min(1, raw[p * 4 + k] / (top[k] || 1)));
    const floor = 0.0016;
    let start = 0;
    let end = length - 1;
    while (start < length && Math.abs(mono[start]) < floor) start++;
    while (end > start && Math.abs(mono[end]) < floor) end--;
    const seconds = length / rate;
    return {
        points, shape, loudness: Math.round(loudnessOf(channels, rate) * 10) / 10, bpm: tempoOf(mono, low, rate),
        start: Math.max(0, start / rate - 0.03), end: end > start ? Math.min(seconds, end / rate + 0.05) : seconds, duration: seconds
    };
}

self.onmessage = event => {
    const { id, channels, rate } = event.data;
    try {
        const result = analyse(channels, rate);
        self.postMessage({ id, result }, [result.shape.buffer]);
    } catch (error) {
        self.postMessage({ id, error: String(error && error.message || error) });
    }
};
