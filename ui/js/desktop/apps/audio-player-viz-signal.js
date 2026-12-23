(function (rootScope) {
    'use strict';

    // Turns one AnalyserNode into the numbers every visualizer scene reads:
    // a log-spaced spectrum with automatic gain, the waveform, band levels,
    // drum onsets, a music-driven clock and a scrolling spectrogram.
    // DOM-free, so Node can test it.

    const BINS = 256;
    const HISTORY = 256;
    const ROWS_PER_SECOND = 60;
    const LOW_HZ = 32;
    const HIGH_HZ = 15000;
    const FLOOR_DB = -78;
    const RANGE_DB = 62;
    const TILT_DB_PER_OCTAVE = 3.2;
    const ONSET_WINDOW = 48;

    function clamp01(value) {
        return value < 0 ? 0 : value > 1 ? 1 : value;
    }

    // Frame-rate independent smoothing: how far to move toward the target in
    // dt seconds when the time constant is tau seconds.
    function ease(dt, tau) {
        return 1 - Math.exp(-dt / tau);
    }

    // One drum voice: positive spectral flux in a band against its own recent
    // mean and deviation, with a refractory gap so one hit fires once.
    function createOnset(threshold, gap, decay) {
        const recent = new Float32Array(ONSET_WINDOW);
        let cursor = 0;
        let filled = 0;
        let last = 0;
        let since = 10;
        let envelope = 0;
        return {
            push(level, dt) {
                const flux = Math.max(0, level - last);
                last = level;
                since += dt;
                let mean = 0;
                for (let i = 0; i < filled; i++) mean += recent[i];
                mean = filled ? mean / filled : 0;
                let variance = 0;
                for (let i = 0; i < filled; i++) variance += (recent[i] - mean) * (recent[i] - mean);
                const deviation = filled ? Math.sqrt(variance / filled) : 0;
                recent[cursor] = flux;
                cursor = (cursor + 1) % ONSET_WINDOW;
                filled = Math.min(ONSET_WINDOW, filled + 1);
                envelope *= Math.exp(-dt / decay);
                if (filled > 6 && since > gap && flux > 0.035 && flux > mean + deviation * threshold) {
                    since = 0;
                    envelope = Math.max(envelope, clamp01(0.55 + (flux - mean) * 2.2));
                    return true;
                }
                return false;
            },
            get value() { return envelope; },
            reset() { filled = 0; cursor = 0; last = 0; envelope = 0; since = 10; }
        };
    }

    function create() {
        const spectrum = new Float32Array(BINS);
        const raw = new Float32Array(BINS);
        const peaks = new Float32Array(BINS);
        const peakSpeed = new Float32Array(BINS);
        const slow = new Float32Array(BINS);
        const wave = new Float32Array(BINS);
        const row = new Float32Array(BINS);
        const kick = createOnset(1.5, 0.2, 0.17);
        const snare = createOnset(1.8, 0.14, 0.13);
        const hat = createOnset(1.6, 0.07, 0.07);
        let frequency = null;
        let time = null;
        let map = null;
        let mapKey = '';
        let gain = 1;
        let ceiling = 0.55;
        let idle = 1;
        let rowClock = 0;
        let longEnergy = 0.2;
        let shortEnergy = 0;
        let quietFor = 0;

        const frame = {
            spectrum, wave, peaks, slow, row,
            time: 0, dt: 0, flow: 0, rows: 0, newRows: 0,
            bass: 0, mid: 0, high: 0, energy: 0,
            kick: 0, snare: 0, hat: 0, drop: 0,
            beats: 0, onKick: false, onDrop: false, idle: 1, silent: true
        };

        // Fractional FFT bin for every log-spaced output bin, plus its tilt.
        function buildMap(size, sampleRate) {
            const key = size + ':' + sampleRate;
            if (key === mapKey) return;
            mapKey = key;
            map = new Array(BINS);
            const hzPerBin = sampleRate / 2 / size;
            const top = Math.min(HIGH_HZ, sampleRate / 2 * 0.95);
            for (let i = 0; i < BINS; i++) {
                const from = LOW_HZ * Math.pow(top / LOW_HZ, i / BINS);
                const to = LOW_HZ * Math.pow(top / LOW_HZ, (i + 1) / BINS);
                const center = Math.sqrt(from * to);
                map[i] = {
                    from: from / hzPerBin,
                    to: to / hzPerBin,
                    center: center / hzPerBin,
                    tilt: Math.log2(center / 1000) * TILT_DB_PER_OCTAVE
                };
            }
        }

        function sampleDb(entry) {
            const first = Math.floor(entry.from);
            const last = Math.min(frequency.length - 1, Math.ceil(entry.to));
            if (last - first <= 2) {
                const base = Math.min(frequency.length - 2, Math.floor(entry.center));
                const mix = entry.center - base;
                return frequency[base] * (1 - mix) + frequency[base + 1] * mix;
            }
            let best = -200;
            for (let i = first; i <= last; i++) if (frequency[i] > best) best = frequency[i];
            return best;
        }

        function average(source, from, to) {
            let sum = 0;
            for (let i = from; i < to; i++) sum += source[i];
            return sum / Math.max(1, to - from);
        }

        function readLive(analyser, dt) {
            const size = analyser.frequencyBinCount;
            if (!frequency || frequency.length !== size) {
                frequency = new Float32Array(size);
                time = new Float32Array(analyser.fftSize);
            }
            buildMap(size, analyser.context ? analyser.context.sampleRate : 48000);
            analyser.getFloatFrequencyData(frequency);
            analyser.getFloatTimeDomainData(time);

            let loudest = 0;
            for (let i = 0; i < BINS; i++) {
                const db = sampleDb(map[i]) + map[i].tilt;
                const level = clamp01((db - FLOOR_DB) / RANGE_DB);
                raw[i] = level;
                if (level > loudest) loudest = level;
            }
            // Automatic gain: quiet masters fill the stage, loud ones do not clip.
            ceiling = loudest > ceiling
                ? ceiling + (loudest - ceiling) * ease(dt, 0.12)
                : Math.max(0.36, ceiling + (loudest - ceiling) * ease(dt, 6));
            gain = 0.94 / Math.max(0.36, ceiling);

            // Waveform from a rising zero crossing, so the trace stands still.
            let start = 0;
            const span = Math.min(time.length - BINS * 4, 1600);
            for (let i = 1; i < span; i++) {
                if (time[i - 1] < 0 && time[i] >= 0) { start = i; break; }
            }
            let crest = 0.12;
            for (let i = 0; i < BINS; i++) {
                const at = start + i * 4;
                const value = (time[at] + time[at + 1] + time[at + 2] + time[at + 3]) * 0.25;
                row[i] = value;
                const size2 = Math.abs(value);
                if (size2 > crest) crest = size2;
            }
            for (let i = 0; i < BINS; i++) {
                const edge = Math.min(1, Math.min(i, BINS - 1 - i) / 18);
                wave[i] += (row[i] / crest * 0.9 * edge - wave[i]) * ease(dt, 0.02);
            }
            return loudest;
        }

        // A calm sculpture for a player that is not playing, so a paused stage
        // still looks composed instead of empty.
        function idleLevel(i, t) {
            const x = i / BINS;
            return 0.16 + 0.13 * Math.sin(x * 7 + t * 0.35) * Math.sin(x * 17 - t * 0.21) + 0.12 * Math.exp(-x * 5);
        }

        function update(analyser, dt, playing) {
            dt = Math.min(0.1, Math.max(0.001, dt));
            frame.dt = dt;
            frame.time += dt;
            frame.onKick = false;
            frame.onDrop = false;
            const live = !!(analyser && playing);
            let loudest = 0;
            if (live) loudest = readLive(analyser, dt);
            else for (let i = 0; i < BINS; i++) { raw[i] = 0; wave[i] *= Math.exp(-dt / 0.12); }
            quietFor = loudest > 0.08 ? 0 : quietFor + dt;
            frame.silent = quietFor > 0.4;
            idle += ((frame.silent ? 1 : 0) - idle) * ease(dt, frame.silent ? 0.7 : 0.12);
            frame.idle = idle;

            const attack = ease(dt, 0.014);
            const release = ease(dt, 0.17);
            for (let i = 0; i < BINS; i++) {
                const lifted = clamp01(raw[i] * gain);
                const shaped = lifted * lifted * (1.35 - 0.35 * lifted);
                const target = Math.max(shaped, idleLevel(i, frame.time) * idle);
                spectrum[i] += (target - spectrum[i]) * (target > spectrum[i] ? attack : release);
                slow[i] += (spectrum[i] - slow[i]) * ease(dt, 0.6);
                if (spectrum[i] >= peaks[i]) {
                    peaks[i] = spectrum[i];
                    peakSpeed[i] = 0;
                } else {
                    peakSpeed[i] += dt * 0.9;
                    peaks[i] = Math.max(spectrum[i], peaks[i] - peakSpeed[i] * dt);
                }
            }

            const bass = average(spectrum, 0, 52);
            const mid = average(spectrum, 60, 150);
            const high = average(spectrum, 160, 244);
            frame.bass += (bass - frame.bass) * ease(dt, 0.05);
            frame.mid += (mid - frame.mid) * ease(dt, 0.08);
            frame.high += (high - frame.high) * ease(dt, 0.06);
            const energy = clamp01(bass * 0.5 + mid * 0.45 + high * 0.35);
            frame.energy += (energy - frame.energy) * ease(dt, 0.11);

            if (live && !frame.silent) {
                if (kick.push(average(raw, 4, 44) * gain, dt)) { frame.onKick = true; frame.beats += 1; }
                snare.push(average(raw, 96, 190) * gain, dt);
                hat.push(average(raw, 200, 250) * gain, dt);
            } else {
                kick.push(0, dt); snare.push(0, dt); hat.push(0, dt);
            }
            frame.kick = kick.value;
            frame.snare = snare.value;
            frame.hat = hat.value;

            // A drop is the band coming back after a calm passage.
            shortEnergy += (energy - shortEnergy) * ease(dt, 0.25);
            longEnergy += (energy - longEnergy) * ease(dt, 5);
            frame.drop *= Math.exp(-dt / 0.9);
            if (live && frame.drop < 0.05 && shortEnergy > 0.3 && shortEnergy > longEnergy * 1.55) {
                frame.drop = 1;
                frame.onDrop = true;
                longEnergy = shortEnergy;
            }

            // Motion follows the music: slow in quiet parts, faster when loud.
            frame.flow += dt * (0.22 + frame.energy * 1.5 + frame.kick * 0.55);

            rowClock += dt * ROWS_PER_SECOND;
            frame.newRows = Math.min(HISTORY, Math.floor(rowClock));
            rowClock -= Math.floor(rowClock);
            frame.rows += frame.newRows;
            frame.rowPhase = rowClock;
            return frame;
        }

        function reset() {
            kick.reset(); snare.reset(); hat.reset();
            ceiling = 0.55;
            quietFor = 0;
        }

        return { update, reset, frame };
    }

    const api = Object.freeze({ create, BINS, HISTORY, ease });
    rootScope.AudioPlayerSignal = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
