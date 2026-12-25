/* Signs that nobody sees, and those that turn the direction of a text around. Code, commands, names and messages from a model or
   a project can say something else with them than what they show. This is the one rule for all of the Code Studio:
     mark(text)      { text, hidden }: each of them becomes a point, the text keeps its length. hidden: their places [from, to].
                     For one line; with { lines: true } the line ends of a text stay
     parts(text)     [{ text }, { sign: 'U+202E' }, ...] in turn, for a text of several lines
     about(text)     [{ sign: 'U+202E', kind, count }], each of them once. kind says what it does: 'turns' the direction of the
                     text, 'narrow' without a width, 'letter' a letter that is hidden, 'control', or 'empty' for the others
     has(text)       whether there is one. Line ends and tabs are none
     without(text)   the text without them
     pattern         a regular expression for one of them, for editors that mark them in a text that is changed. Not for line ends
   An emoji may be made of several signs with an invisible one between them. That one is no hidden sign there.
   Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioHiddenSigns) and under node
   (hidden-signs.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioHiddenSigns = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const POINT = String.fromCodePoint(0x2022);
    const [JOINER, COLOURED] = [0x200d, 0xfe0f].map(code => String.fromCodePoint(code));
    // Controls, formats, separators of lines and paragraphs, what Unicode wants to be ignored, the empty Braille sign, and the
    // place of an object.
    const EVERY = '[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\p{DI}' + String.fromCodePoint(0x2800, 0xfffc) + ']';
    const PICTURE = '[\\p{ExtPict}\\p{EMod}' + COLOURED + ']';
    const HIDDEN = new RegExp(EVERY, 'gu');
    const PICTURE_BEFORE = new RegExp(PICTURE + '$', 'u');
    const PICTURE_AFTER = /^\p{ExtPict}/u;
    const EMOJI_BEFORE = /\p{Emoji}$/u;
    // The same as inEmoji() below, looking to both sides.
    const pattern = new RegExp(`(?![\\t\\n\\r${JOINER}${COLOURED}])${EVERY}|(?<!\\p{Emoji})${COLOURED}|${JOINER}(?!\\p{ExtPict})|(?<!${PICTURE})${JOINER}`, 'gu');

    function inEmoji(sign, at, text) {
        if (sign === COLOURED) return EMOJI_BEFORE.test(text.slice(Math.max(0, at - 2), at));
        return sign === JOINER && PICTURE_BEFORE.test(text.slice(Math.max(0, at - 2), at)) && PICTURE_AFTER.test(text.slice(at + 1, at + 3));
    }

    function replace(text, change) {
        const all = String(text === undefined || text === null ? '' : text);
        return all.replace(HIDDEN, (sign, at) => (sign === '\t' || inEmoji(sign, at, all) ? sign : change(sign, at, all)));
    }

    function mark(text, { lines = false } = {}) {
        const hidden = [];
        const shown = replace(text, (sign, at, all) => {
            if (lines && (sign === '\n' || (sign === '\r' && all[at + 1] === '\n'))) return sign;
            hidden.push([at, at + sign.length]);
            return POINT.repeat(sign.length);
        });
        return { text: shown, hidden };
    }

    const nameOf = sign => 'U+' + sign.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');

    function kindOf(sign) {
        const code = sign.codePointAt(0);
        const within = ranges => ranges.some(([from, to = from]) => code >= from && code <= to);
        return within([[0x061c], [0x200e, 0x200f], [0x202a, 0x202e], [0x2066, 0x2069]]) ? 'turns' : within([[0xad], [0x34f], [0x180e], [0x200b, 0x200d], [0x2060, 0x2064], [0xfeff]]) ? 'narrow'
            : within([[0xe0020, 0xe007e]]) ? 'letter' : /\p{Cc}/u.test(sign) ? 'control' : 'empty';
    }

    function about(text) {
        const found = new Map();
        mark(text, { lines: true }).hidden.forEach(([from, to]) => {
            const sign = String(text).slice(from, to);
            const known = found.get(sign) || { sign: nameOf(sign), kind: kindOf(sign), count: 0 };
            known.count += 1;
            found.set(sign, known);
        });
        return Array.from(found.values());
    }

    function parts(text) {
        const found = [];
        let done = 0;
        const all = String(text === undefined || text === null ? '' : text);
        const plain = to => { if (to > done) found.push({ text: all.slice(done, to) }); };
        replace(all, (sign, at) => {
            if (sign === '\n') return sign;
            plain(at);
            done = at + sign.length;
            found.push({ sign: nameOf(sign) });
            return '';
        });
        plain(all.length);
        return found;
    }

    function has(text) {
        let found = false;
        replace(String(text === undefined || text === null ? '' : text).replace(/\r\n?/g, '\n'), sign => {
            found = found || sign !== '\n';
            return sign;
        });
        return found;
    }

    const without = text => replace(text, sign => (sign === '\n' || sign === '\r' ? sign : ''));

    return { mark, parts, about, has, without, pattern };
});
