// The sound of a good analogue pay phone for Live Speech output. An insert for
// AudioOutput.setLine(): AuraRealtimePhoneLine(context, from, to) wires the
// line between the two nodes and returns undo(), which removes and stops all of
// it. Native nodes only; measured by scripts/test-system-world-phone.mjs.
(function () {
    'use strict';

    // Butterworth section Qs in dB, the unit a biquad low/high-pass expects.
    const BUTTERWORTH = {
        2: [-3.0103],
        4: [-5.3329, 2.3229],
        6: [-5.7174, -3.0103, 5.7194],
    };
    const HIGH_CUT = 3520, LOW_CUT = 292;
    const PRESENCE_HZ = 2100, PRESENCE_DB = 4.5;
    // Matches the loudness of the clean voice after the band limit (LUFS).
    const MAKEUP = 1.09;
    // The shapers clip at +-1; the voice runs below that and comes back after.
    const DRIVE = 0.8;
    const DRIVE_SHAPE = 1.1, BIAS = 0.16;
    const NOISE_FLOOR = 0.0011, NOISE_BREATH = 0.014;
    const HUM_FLOOR = 0.00045, HUM_BREATH = 0.0025;
    const NOISE_SECONDS = 3.7, FADE_IN = 0.03;

    let saturationCurve = null, companderCurve = null;

    // saturation is unity gain for small signals, rounds peaks softly and a
    // little more on one side, like a carbon capsule.
    function saturation() {
        if (saturationCurve) return saturationCurve;
        const curve = new Float32Array(4097);
        const rest = Math.tanh(DRIVE_SHAPE * BIAS);
        const slope = DRIVE_SHAPE * (1 - rest * rest);
        for (let i = 0; i < curve.length; i += 1) {
            const x = i * 2 / (curve.length - 1) - 1;
            curve[i] = (Math.tanh(DRIVE_SHAPE * (x + BIAS)) - rest) / slope;
        }
        saturationCurve = curve;
        return curve;
    }

    // muLawRound is one G.711 encode and decode on 16 bit samples.
    function muLawRound(sample) {
        const sign = sample < 0 ? -1 : 1;
        const magnitude = Math.min(32635, Math.round(Math.abs(sample))) + 132;
        let exponent = 7;
        for (let mask = 0x4000; exponent > 0 && !(magnitude & mask); mask >>= 1) exponent -= 1;
        const mantissa = (magnitude >> (exponent + 3)) & 0x0f;
        return sign * ((((mantissa << 3) + 132) << exponent) - 132);
    }

    // One curve point per 16 bit value, so the steps stay steps.
    function compander() {
        if (companderCurve) return companderCurve;
        const curve = new Float32Array(65537);
        for (let i = 0; i < curve.length; i += 1) curve[i] = muLawRound(i - 32768) / 32768;
        companderCurve = curve;
        return curve;
    }

    function noiseBuffer(context) {
        const buffer = context.createBuffer(1, Math.round(context.sampleRate * NOISE_SECONDS), context.sampleRate);
        const data = buffer.getChannelData(0);
        let seed = 0x2f6e2b1, slow = 0;
        for (let i = 0; i < data.length; i += 1) {
            seed ^= seed << 13;
            seed ^= seed >>> 17;
            seed ^= seed << 5;
            const white = (seed >>> 0) / 0x80000000 - 1;
            slow = 0.92 * slow + 0.08 * white;
            data[i] = white * 0.6 + slow * 1.6;
        }
        return buffer;
    }

    function phoneLine(context, from, to) {
        const nodes = [], sources = [];
        const keep = node => { nodes.push(node); return node; };
        const gain = value => {
            const node = keep(context.createGain());
            node.gain.value = value;
            return node;
        };
        const biquad = (type, frequency, q, db) => {
            const node = keep(context.createBiquadFilter());
            node.type = type;
            node.frequency.value = Math.min(frequency, context.sampleRate * 0.45);
            node.Q.value = q;
            if (db !== undefined) node.gain.value = db;
            return node;
        };
        const butterworth = (type, frequency, order) => BUTTERWORTH[order].map(q => biquad(type, frequency, q));
        const shaper = (curve, oversample) => {
            const node = keep(context.createWaveShaper());
            node.curve = curve;
            node.oversample = oversample;
            return node;
        };
        const chain = list => {
            for (let i = 1; i < list.length; i += 1) list[i - 1].connect(list[i]);
            return list[list.length - 1];
        };

        // A telephone is mono.
        const input = gain(1);
        input.channelCount = 1;
        input.channelCountMode = 'explicit';

        const compressor = keep(context.createDynamicsCompressor());
        compressor.threshold.value = -24;
        compressor.knee.value = 12;
        compressor.ratio.value = 1.6;
        compressor.attack.value = 0.008;
        compressor.release.value = 0.18;

        // The capsule and the line: band, presence, level, carbon, codec.
        const banded = chain([input, ...butterworth('highpass', LOW_CUT, 4), ...butterworth('lowpass', HIGH_CUT, 6)]);
        const companded = chain([banded, biquad('peaking', PRESENCE_HZ, 1.2, PRESENCE_DB), compressor, gain(DRIVE),
            shaper(saturation(), '2x'), shaper(compander(), 'none')]);

        // The earpiece: removes what distortion and steps added outside the band.
        const post = butterworth('lowpass', 3800, 4);
        const earpiece = [...butterworth('highpass', 235, 2), ...post];
        companded.connect(earpiece[0]);
        const output = gain(0);
        chain([...earpiece, gain(MAKEUP / DRIVE), output]);

        // The line breathes: an envelope of the voice lifts noise and hum.
        const rectify = shaper(new Float32Array([1, 0, 1]), 'none');
        const envelope = biquad('lowpass', 7, -3.0103);
        banded.connect(rectify);
        rectify.connect(envelope);
        const bed = (floor, breath, target) => {
            const node = gain(floor);
            const depth = gain(breath);
            envelope.connect(depth);
            depth.connect(node.gain);
            node.connect(target);
            return node;
        };

        const noise = context.createBufferSource();
        noise.buffer = noiseBuffer(context);
        noise.loop = true;
        noise.connect(bed(NOISE_FLOOR, NOISE_BREATH, earpiece[0]));

        // Mains hum joins behind the earpiece filter, which would remove it.
        // The third harmonic keeps it present on speakers without bass.
        const hum = context.createOscillator();
        hum.setPeriodicWave(context.createPeriodicWave(new Float32Array(4), new Float32Array([0, 1, 0, 0.45])));
        hum.frequency.value = 50;
        hum.connect(bed(HUM_FLOOR, HUM_BREATH, output));
        sources.push(noise, hum);

        const now = context.currentTime;
        output.gain.setValueAtTime(0, now);
        output.gain.linearRampToValueAtTime(1, now + FADE_IN);
        sources.forEach(source => source.start());
        output.connect(to);
        from.connect(input);

        let undone = false;
        return function undo() {
            if (undone) return;
            undone = true;
            try { from.disconnect(input); } catch (_) { }
            sources.forEach(source => {
                try { source.stop(); } catch (_) { }
                try { source.disconnect(); } catch (_) { }
            });
            nodes.forEach(node => {
                try { node.disconnect(); } catch (_) { }
            });
        };
    }

    window.AuraRealtimePhoneLine = phoneLine;
})();
