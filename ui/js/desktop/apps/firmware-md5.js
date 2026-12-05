(function () {
    'use strict';

    // md5Hex (RFC 1321) lets esptool read back and verify every written image.
    const MD5_S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
    function md5Hex(bytes) {
        const len = bytes.length;
        const blocks = ((len + 8) >> 6) + 1;
        const words = new Uint32Array(blocks * 16);
        for (let i = 0; i < len; i++) words[i >> 2] |= bytes[i] << ((i % 4) * 8);
        words[len >> 2] |= 0x80 << ((len % 4) * 8);
        words[blocks * 16 - 2] = (len * 8) >>> 0;
        words[blocks * 16 - 1] = Math.floor(len / 0x20000000);
        let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
        for (let block = 0; block < blocks; block++) {
            let a = a0, b = b0, c = c0, d = d0;
            for (let i = 0; i < 64; i++) {
                let f, g;
                if (i < 16) { f = (b & c) | (~b & d); g = i; } else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; } else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; } else { f = c ^ (b | ~d); g = (7 * i) % 16; }
                const next = d;
                d = c;
                c = b;
                const sum = (a + f + MD5_K[i] + words[block * 16 + g]) >>> 0;
                b = (b + ((sum << MD5_S[i]) | (sum >>> (32 - MD5_S[i])))) >>> 0;
                a = next;
            }
            a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
        }
        return [a0, b0, c0, d0].map(v => [0, 8, 16, 24].map(s => ((v >>> s) & 0xff).toString(16).padStart(2, '0')).join('')).join('');
    }

    globalThis.AuraFirmwareMD5 = md5Hex;
})();
