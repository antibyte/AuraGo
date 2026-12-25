/* Signs that nobody sees, and those that turn the direction of a text around. Code, commands, names and messages from a model or
   a project can say something else with them than what they show. This is the one rule for all of the Code Studio:
     mark(text)      { text, hidden }: each of them becomes a point, the text keeps its length. hidden: their places [from, to].
                     For one line; with { lines: true } the line ends of a text stay
     parts(text)     [{ text }, { sign: 'U+202E' }, ...] in turn, for a text of several lines
     about(text)     [{ sign: 'U+202E', kind, count }], each of them once. kind says what it does: 'turns' the direction of the
                     text, 'narrow' without a width, 'letter' a letter that is hidden, 'control', or 'empty' for the others
     has(text)       whether there is one. Line ends and tabs are none
     without(text)   the text without them
     named(text)     a name for a sentence or a title: points, and pieces written from right to left kept apart from the words
                     around them by a pair of signs. A pair that is there already stays, so a name can pass here twice
     pieces(text)    [{ text, way }] in turn, the same for markup: way is 'ltr' or 'auto' for a piece to be kept apart, else ''
     ordinary(text)  whether it has nothing that needs a look, as nearly every text. leftwards(text): whether a letter of it is
                     written from right to left
     pattern         a regular expression for one of them, for editors that mark them in a text that is changed. Not for line ends
   An emoji may be made of several signs with an invisible one between them. That one is no hidden sign there.
   With { pairs: true } mark() and has() leave the pairs of named() alone. Only for texts of the page itself: in a command, in code
   and in what a model wrote each sign is shown. Such a pair does nothing but keep a right-to-left name to itself.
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
    // Most texts have none of all this, and a list asks for thousands: printable signs of the usual European texts.
    const ORDINARY = new RegExp('^[\\t\\n -~' + [[0xa0, 0xac], [0xae, 0x24f], [0x2010, 0x2027], [0x2030, 0x205e], [0x20a0, 0x23ff]].map(range => String.fromCodePoint(...range).split('').join('-')).join('') + ']*$');
    // Letters that are written from right to left, and the pairs that keep them apart: one gives the direction of a file name, one
    // takes that of the first letter.
    const LEFTWARDS = new RegExp('[' + [[0x590, 0x8ff], [0xfb1d, 0xfdff], [0xfe70, 0xfefc], [0x10800, 0x10fff], [0x1e800, 0x1efff]].map(range => Array.from(String.fromCodePoint(...range)).join('-')).join('') + ']', 'u');
    const [LTR, AUTO, END] = [0x2066, 0x2068, 0x2069].map(code => String.fromCodePoint(code));
    const PAIR = new RegExp(`([${LTR}${AUTO}])([^\\p{Cc}\\p{Cf}]*)${END}`, 'gu');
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

    const ordinary = text => ORDINARY.test(text);
    const leftwards = text => LEFTWARDS.test(text);

    // The places of the signs that belong to such a pair.
    function pairedIn(text) {
        const places = new Set();
        for (const found of text.matchAll(PAIR)) if (LEFTWARDS.test(found[2])) places.add(found.index).add(found.index + found[0].length - 1);
        return places;
    }

    function mark(text, { lines = false, pairs = false } = {}) {
        const hidden = [];
        const kept = pairs ? pairedIn(String(text)) : null;
        const shown = replace(text, (sign, at, all) => {
            if (lines && (sign === '\n' || (sign === '\r' && all[at + 1] === '\n'))) return sign;
            if (kept && kept.has(at)) return sign;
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

    function has(text, { pairs = false } = {}) {
        let found = false;
        const all = String(text === undefined || text === null ? '' : text).replace(/\r\n?/g, '\n');
        const kept = pairs ? pairedIn(all) : null;
        replace(all, (sign, at) => {
            found = found || (sign !== '\n' && !(kept && kept.has(at)));
            return sign;
        });
        return found;
    }

    // A sentence begins with such a letter and has several words, most of them of that kind. Everything else is a name, often a
    // path: each folder of it stands for itself, and the ending stays behind the name, as with every other file.
    function readsLeftwards(line) {
        const letters = line.match(/\p{L}/gu) || [];
        return letters.length > 0 && LEFTWARDS.test(letters[0]) && letters.filter(letter => LEFTWARDS.test(letter)).length * 2 > letters.length
            && /\s/.test(line.trim()) && !/\.\w{1,12}$/.test(line);
    }

    function pieces(text) {
        const all = String(text === undefined || text === null ? '' : text);
        if (ordinary(all) || !LEFTWARDS.test(all)) return [{ text: all, way: '' }];
        const found = [];
        const add = (part, way) => {
            const last = found[found.length - 1];
            if (!way && last && !last.way) last.text += part;
            else if (part) found.push({ text: part, way });
        };
        const plain = part => part.split(/(\n)/).forEach(line => {
            if (LEFTWARDS.test(line) && readsLeftwards(line)) add(line, 'auto');
            else line.split(/([\/\\])/).forEach(step => add(step, LEFTWARDS.test(step) ? 'ltr' : ''));
        });
        let at = 0;
        for (const pair of all.matchAll(PAIR)) {
            if (!LEFTWARDS.test(pair[2])) continue;
            plain(all.slice(at, pair.index));
            add(pair[2], pair[1] === LTR ? 'ltr' : 'auto');
            at = pair.index + pair[0].length;
        }
        plain(all.slice(at));
        return found;
    }

    function named(text) {
        const all = String(text === undefined || text === null ? '' : text);
        if (ordinary(all)) return all;
        return pieces(all).map(({ text: part, way }) => (way === 'ltr' ? LTR : way && AUTO) + mark(part, { lines: true }).text + (way && END)).join('');
    }

    const without = text => replace(text, sign => (sign === '\n' || sign === '\r' ? sign : ''));

    return { mark, parts, about, has, without, named, pieces, ordinary, leftwards, pattern };
});
