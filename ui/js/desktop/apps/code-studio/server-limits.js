/* What the server takes at most, and how it counts: UTF-8, where a letter can have four bytes. The forms say with these numbers what
   would be refused.
     LIMITS         command, env, input, address, folder, part (one folder of a path) in bytes; variables, entry in pieces and signs
     bytesOf(text)  how long a text is for the server
     envBytes(env)  the same for all variables of a program: { NAME: value }
   Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioLimits) and under node (server-limits.test.cjs,
   which compares the numbers with the source of the server). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioLimits = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const LIMITS = Object.freeze({ command: 100 << 10, env: 32 << 10, variables: 50, entry: 200, input: 64 << 10, address: 2048, folder: 1024, part: 255 });

    function bytesOf(text) {
        let bytes = 0;
        for (const sign of String(text)) {
            const code = sign.codePointAt(0);
            bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
        }
        return bytes;
    }

    // Each variable is NAME=value with a sign at its end.
    function envBytes(env) { return Object.entries(env || {}).reduce((sum, [name, value]) => sum + bytesOf(name) + bytesOf(value) + 2, 0); }

    return { LIMITS, bytesOf, envBytes };
});
