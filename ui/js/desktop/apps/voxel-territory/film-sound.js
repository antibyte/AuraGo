import { runningTime } from './briefing.js';

// Speech, orchestra and the staged action share one optical soundtrack.
// The projector itself sits in the booth, outside the print transfer.
function opticalTrack(context, bus, start, duration) {
    const mono = context.createGain();
    mono.channelCount = 1;
    mono.channelCountMode = 'explicit';
    const band = (type, frequency, q, gain = 0) => {
        const filter = context.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = frequency;
        filter.Q.value = q;
        filter.gain.value = gain;
        return filter;
    };
    const print = context.createWaveShaper();
    print.curve = Float32Array.from({ length: 2049 }, (_, i) => 0.41 * Math.tanh(2.85 * (i / 1024 - 1)));
    print.oversample = '2x';
    // Vary the transport by fractions of a millisecond. Bounded delay keeps
    // the final chord and the gate shot on their frames without retiming clips.
    const transport = context.createDelay(0.01);
    const drift = Float32Array.from({ length: Math.ceil(duration * 120) }, (_, i) => {
        const t = 2 * Math.PI * i / 120;
        return 0.002 + 0.00066 * Math.sin(0.57 * t) + 0.00013 * Math.sin(1.43 * t) +
            0.000032 * Math.sin(6.7 * t + 0.55 * Math.sin(0.31 * t));
    });
    transport.delayTime.setValueCurveAtTime(drift, start, duration);
    // For high/low passes Web Audio specifies resonance in dB.
    mono.connect(band('highpass', 162, -2))
        .connect(band('peaking', 385, 0.8, -1.7))
        .connect(band('peaking', 1150, 1.8, 2.9))
        .connect(band('peaking', 2390, 1.1, 3.4))
        .connect(print).connect(band('lowpass', 4450, -1))
        .connect(band('lowpass', 4780, -3)).connect(transport).connect(bus);
    return mono;
}

// Arm the projector on the first rendered frame. Loading a new scene must
// never eat the first word. One audio clock also keeps an inactive window
// suspended at the same frame as the narrator.
export function scoreFilm(reel, context, bus, buffer, score, current) {
    const duration = reel.duration ?? runningTime;
    const paths = [reel.voice, reel.training ? 'music/training' : 'music/briefing', 'foley/projector'];
    if (reel.training) paths.push(...new Set(reel.effects.map(([key]) => 'foley/' + key)));
    if (reel.id === 6) paths.push('foley/tracks', 'foley/blast-metal');
    let start, waiting, print;
    const clips = [];
    paths.forEach(async (path, i) => {
        const clip = await buffer(path);
        if (current()) clips[i] = clip;
    });
    function track(data, delay, rate, loop, levels, output = print) {
        if (!data) return;
        const source = context.createBufferSource(), gain = context.createGain();
        source.buffer = data;
        source.loop = loop;
        source.playbackRate.value = rate;
        source.connect(gain).connect(output);
        for (const [t, volume] of levels) gain.gain.linearRampToValueAtTime(volume, start + t);
        score.add(source);
        source.onended = () => {
            source.disconnect();
            gain.disconnect();
            score.delete(source);
        };
        source.start(start + delay);
        if (loop) source.stop(start + duration);
    }
    return () => {
        if (!current() || context.state !== 'running') return null;
        const now = context.currentTime;
        if (start === undefined) {
            waiting ??= now;
            if (paths.some((_, i) => clips[i] === undefined) && now - waiting < 2.5) return 0;
            start = now + 0.045;
            print = opticalTrack(context, bus, start, duration);
            const [speech, music, projector, tracks, cannon] = clips;
            const { lead, rate, edits } = reel;
            const end = speech ? Math.min(duration - 1.15, lead + speech.duration / rate) : lead;
            track(projector, 0, 1, true, [[0, 0], [0.12, 0.75], [lead, 0.48],
                [end, 0.48], [duration - 0.39, 0.68], [duration - 0.03, 0]], bus);
            track(music, 0, 1, false, [[0, 0.68], [0.78, 0.62], [lead, 0.135],
                [end - 0.08, 0.12], [end + 0.48, 0.57], [duration - 0.55, 0.54], [duration - 0.05, 0]]);
            track(speech, lead, rate, false, [[0, 1.04]]);
            if (reel.training) {
                for (const [key, cue, gain, length] of reel.effects) {
                    track(clips[paths.indexOf('foley/' + key)], cue, 1, false,
                        [[cue, gain], [cue + length * 0.56, gain * 0.8], [cue + length, 0]]);
                }
                return 0;
            }
            track(tracks, edits[1], 0.94, false, [[edits[1], 0], [edits[1] + 0.2, 0.18], [edits[2], 0]]);
            const fire = edits[2] + (edits[3] - edits[2]) * 0.61;
            track(cannon, fire, 0.84, false, [[fire, 0.18], [fire + 0.82, 0.05], [fire + 1.7, 0]]);
        }
        return Math.max(0, now - start);
    };
}
