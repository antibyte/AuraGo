// The tones of a German telephone exchange for the System World phone booth.
// NS.createPhoneTones(context, node) plays into node. Every tone returns the
// context time at which it starts, so the caller can wait for a phase.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};

    const LEVEL = 0.14, KEY_LEVEL = 0.085;
    const ATTACK = 0.005, FADE_OUT = 0.01, LEAD = 0.005;
    const KEY_SECONDS = 0.11, KEY_GAP = 0.07;
    // Each cadence is one period: [seconds, frequency or 0 for silence].
    const CADENCES = {
        ring: [[1, 425], [4, 0]],
        busy: [[0.48, 425], [0.48, 0]],
        // The special information tone: three rising tones, then a rest.
        none: [[0.33, 950], [0.33, 1400], [0.33, 1800], [0.51, 0]],
    };
    const ROWS = [697, 770, 852, 941], COLUMNS = [1209, 1336, 1477, 1633];
    const KEYPAD = ['123A', '456B', '789C', '*0#D'];

    NS.createPhoneTones = function (context, node) {
        const voices = new Set(), buffers = new Map();
        let keyFree = 0;

        // shape writes a sine burst with raised-cosine edges, so it starts and
        // ends at zero.
        function shape(data, start, length, frequency, level) {
            const rate = context.sampleRate, edge = Math.round(rate * ATTACK);
            for (let i = 0; i < length; i += 1) {
                const near = Math.min(i, length - 1 - i);
                const envelope = near < edge ? 0.5 - 0.5 * Math.cos(Math.PI * near / edge) : 1;
                data[start + i] += level * envelope * Math.sin(2 * Math.PI * frequency * i / rate);
            }
        }

        function cadence(name) {
            let buffer = buffers.get(name);
            if (buffer) return buffer;
            const rate = context.sampleRate, parts = CADENCES[name];
            const total = parts.reduce((sum, part) => sum + Math.round(part[0] * rate), 0);
            buffer = context.createBuffer(1, total, rate);
            const data = buffer.getChannelData(0);
            let offset = 0;
            for (const [seconds, frequency] of parts) {
                const length = Math.round(seconds * rate);
                if (frequency) shape(data, offset, length, frequency, LEVEL);
                offset += length;
            }
            buffers.set(name, buffer);
            return buffer;
        }

        // voice plays one source through its own gain, which stop() can fade.
        function voice(source, level, at, tone) {
            const gain = context.createGain();
            gain.gain.value = level;
            source.connect(gain);
            gain.connect(node);
            const entry = { source, gain, at, tone };
            voices.add(entry);
            source.onended = () => {
                voices.delete(entry);
                source.disconnect();
                gain.disconnect();
            };
            source.start(at);
            return entry;
        }

        function silence(entry) {
            const now = context.currentTime, gain = entry.gain.gain;
            voices.delete(entry);
            if (entry.at > now) {
                gain.value = 0;
                entry.source.stop(now);
                return;
            }
            gain.cancelScheduledValues(now);
            gain.setValueAtTime(gain.value, now);
            gain.linearRampToValueAtTime(0, now + FADE_OUT);
            entry.source.stop(now + FADE_OUT);
        }

        const stopWhere = test => [...voices].filter(test).forEach(silence);

        function stop() {
            stopWhere(() => true);
            keyFree = 0;
        }

        function loop(name) {
            stop();
            const source = context.createBufferSource();
            source.buffer = cadence(name);
            source.loop = true;
            const at = context.currentTime + LEAD;
            voice(source, 1, at, true);
            return at;
        }

        // The dial tone is continuous, with the same 5 ms attack.
        function dial() {
            stop();
            const source = context.createOscillator();
            source.frequency.value = 425;
            const at = context.currentTime + LEAD;
            const entry = voice(source, 0, at, true);
            entry.gain.gain.setValueAtTime(0, at);
            entry.gain.gain.linearRampToValueAtTime(LEVEL, at + ATTACK);
            return at;
        }

        // Two relay contacts: a short knock and its smaller bounce.
        function click() {
            stop();
            const rate = context.sampleRate;
            const buffer = context.createBuffer(1, Math.round(rate * 0.04), rate);
            const data = buffer.getChannelData(0);
            let seed = 0x1c3a7;
            const knock = (from, level) => {
                for (let i = Math.round(from * rate); i < data.length; i += 1) {
                    const t = i / rate - from;
                    seed = (seed * 48271) % 0x7fffffff;
                    const grit = seed / 0x3fffffff - 1;
                    const rise = Math.min(1, t / 0.0004);
                    data[i] += level * rise * (Math.exp(-t / 0.0011) * (0.7 * Math.sin(2 * Math.PI * 1900 * t) + 0.3 * grit) +
                        0.35 * Math.exp(-t / 0.004) * Math.sin(2 * Math.PI * 520 * t));
                }
            };
            knock(0, 0.3);
            knock(0.013, 0.13);
            // The tail is far below the knock; fade its last millisecond to zero.
            const tail = Math.round(rate * 0.001);
            for (let i = 0; i < tail; i += 1) data[data.length - 1 - i] *= i / tail;
            const source = context.createBufferSource();
            source.buffer = buffer;
            const at = context.currentTime + LEAD;
            voice(source, 1, at, false);
            return at;
        }

        // DTMF. A key ends the dial tone; keys pressed faster than a phone can
        // send them queue up one behind the other.
        function key(digit) {
            const symbol = String(digit).toUpperCase();
            const row = KEYPAD.findIndex(keys => symbol.length === 1 && keys.includes(symbol));
            if (row < 0) return null;
            stopWhere(entry => entry.tone);
            const rate = context.sampleRate;
            const buffer = context.createBuffer(1, Math.round(rate * KEY_SECONDS), rate);
            const data = buffer.getChannelData(0);
            // The upper group is sent 2 dB stronger, as real telephones do.
            shape(data, 0, data.length, ROWS[row], KEY_LEVEL * 0.8);
            shape(data, 0, data.length, COLUMNS[KEYPAD[row].indexOf(symbol)], KEY_LEVEL);
            const source = context.createBufferSource();
            source.buffer = buffer;
            const at = Math.max(context.currentTime + LEAD, keyFree);
            voice(source, 1, at, false);
            keyFree = at + KEY_SECONDS + KEY_GAP;
            return at;
        }

        return {
            dial,
            ring: () => loop('ring'),
            busy: () => loop('busy'),
            none: () => loop('none'),
            click,
            key,
            stop,
        };
    };
})();
