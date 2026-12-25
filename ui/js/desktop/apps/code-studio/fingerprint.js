/* SHA-256 of a text, for what must not be mistaken for something else: a command a user has agreed to, the key of an entry.
   crypto.subtle is missing on a page without https, and a short checksum would let a project prepare two texts with the same
   one. Runs in the code-studio bundle (window.CodeStudioFingerprint) and under node (run-start-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioFingerprint = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const ROUND = [];
    const START = [];
    for (let number = 2; ROUND.length < 64; number += 1) {
        let prime = true;
        for (let divisor = 2; divisor * divisor <= number; divisor += 1) if (number % divisor === 0) prime = false;
        if (!prime) continue;
        const part = root => { const value = number ** (1 / root); return ((value - Math.floor(value)) * 0x100000000) | 0; };
        if (START.length < 8) START.push(part(2));
        ROUND.push(part(3));
    }

    function sha256(text) {
        const bytes = new TextEncoder().encode(text);
        const size = ((bytes.length + 72) >> 6) << 6;
        const data = new Uint8Array(size);
        data.set(bytes);
        data[bytes.length] = 0x80;
        const view = new DataView(data.buffer);
        view.setUint32(size - 8, Math.floor(bytes.length / 0x20000000));
        view.setUint32(size - 4, (bytes.length << 3) >>> 0);
        const turn = (value, by) => (value >>> by) | (value << (32 - by));
        const hash = START.slice();
        const words = new Int32Array(64);
        for (let at = 0; at < size; at += 64) {
            for (let i = 0; i < 16; i += 1) words[i] = view.getInt32(at + i * 4);
            for (let i = 16; i < 64; i += 1) {
                const [a, b] = [words[i - 15], words[i - 2]];
                words[i] = (words[i - 16] + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + words[i - 7] + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10))) | 0;
            }
            let [a, b, c, d, e, f, g, h] = hash;
            for (let i = 0; i < 64; i += 1) {
                const first = (h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + ROUND[i] + words[i]) | 0;
                const second = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
                [h, g, f, e, d, c, b, a] = [g, f, e, (d + first) | 0, c, b, a, (first + second) | 0];
            }
            [a, b, c, d, e, f, g, h].forEach((value, i) => { hash[i] = (hash[i] + value) | 0; });
        }
        return hash.map(value => (value >>> 0).toString(16).padStart(8, '0')).join('');
    }

    return { sha256 };
});
