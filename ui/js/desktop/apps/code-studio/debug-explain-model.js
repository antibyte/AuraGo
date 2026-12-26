/* What of a stop goes to a language model, and what does not. Package D5. Nothing here asks or draws.
     explainValues(entries) -> { text, count, left }     a line for each value, at most VALUES of them and VALUE_LONG characters of each
         entries   [{ key, parent, name, path, type, value, secret }] in the order of the tree. value: all of it, or a secret behind
                   the cut would be sent. secret: what the view covers
         left      the names of those that are left out, only for the user
     explainCode(content, line) -> { text, from, to, covered }     AROUND lines on both sides
     explainWords(text) -> { text, covered }                       the text of an error or of the callers
   A value is left out as a whole when its name, its content or one beside it looks like a secret; in words and code only the
   secret goes. The rules are those of debug-variables-model.js, which covers the same on the screen, and of sensitive-model.js. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDebugVariablesModel, root && root.CodeStudioSensitiveModel);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugExplainModel = api;
})(typeof window !== 'undefined' ? window : null, (VALUES_MODEL, SENSITIVE_MODEL) => {
    'use strict';

    const { isSecretName, coverText, coverOutput, COVER } = VALUES_MODEL;
    const { showsPrivateKey } = SENSITIVE_MODEL;

    const VALUES = 40;
    const VALUE_LONG = 60;
    const NAME_LONG = 120;
    const AROUND = 20;
    const LINE_LONG = 400;
    const WORDS_LONG = 8000;

    const cut = (text, most) => (text.length > most ? text.slice(0, most) + '…' : text);
    const QUOTED = /["'`]([\w.-]{2,60})["'`]/g;

    // { Key: "password", Value: "…" }: the name stands in a value here, and the secret beside it.
    function namesSecret(value) {
        for (const [, word] of value.matchAll(QUOTED)) if (isSecretName(word)) return true;
        return false;
    }

    function explainValues(entries) {
        const beside = new Set(entries.filter(({ value }) => namesSecret(value)).map(({ parent }) => parent));
        const left = [];
        const lines = [];
        for (const { parent, name, path, type, value, secret } of entries) {
            const line = `${cut(path || name, NAME_LONG)}${type ? ' ' + cut(type, NAME_LONG) : ''} = ${cut(value.replace(/\s+/g, ' ').trim(), VALUE_LONG)}`;
            // The top of the stack has no such pairs, and every variable there would go because of one.
            const hidden = secret || isSecretName(path || name) || namesSecret(value) || (parent && beside.has(parent)) || coverText(value) !== value || showsPrivateKey(value) || coverText(line) !== line;
            if (hidden) left.push(name);
            else lines.push(line);
        }
        const more = lines.length - VALUES;
        return { text: [...lines.slice(0, VALUES), ...(more > 0 ? [`(${more} more)`] : [])].join('\n'), count: Math.min(lines.length, VALUES), left: [...new Set(left)] };
    }

    // password := os.Getenv("X") is no secret and has to be readable. One that is written down behind such a name is, and so is a
    // text that holds one itself.
    const LITERAL = /(["'`])((?:\\.|(?!\1).)*)(\1|$)/g;

    function coverCode(line) {
        return line.replace(LITERAL, (all, open, text, close, at) => {
            const before = line.slice(0, at);
            if (text && /[:=]\s*[rbuf]{0,2}$/i.test(before) && isSecretName(before.slice(-400))) return open + COVER + close;
            const covered = coverText(text);
            return covered === text ? all : open + covered + close;
        });
    }

    function explainCode(content, line) {
        const all = content.split(/\r\n|\r|\n/);
        const from = Math.max(1, line - AROUND);
        const to = Math.min(all.length, line + AROUND);
        const own = all.slice(from - 1, to);
        const text = own.map(coverCode);
        return { text: text.map(row => cut(row, LINE_LONG)).join('\n'), from, to, covered: text.some((row, i) => row !== own[i]) };
    }

    function explainWords(words) {
        // coverOutput() stops at the end of a word. A password can have more of them, and here nobody needs what stands behind it.
        const text = coverOutput(words).split('\n').map(line => coverText(line)).join('\n');
        return { text: cut(text, WORDS_LONG), covered: text !== words };
    }

    return { explainValues, explainCode, explainWords, COVER, VALUES, VALUE_LONG, AROUND };
});
