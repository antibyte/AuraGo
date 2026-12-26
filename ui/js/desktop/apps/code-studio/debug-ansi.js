/* What a program writes for a terminal, for a place that is none: the console of the debugger. Package D5. Colours are all that an
   escape sequence can do here. Movements of the cursor, titles, links, the clipboard and questions to the terminal are thrown away.
     newReader() -> reader         one for each stream: half a sequence at the end of a message waits in it for the rest
     read(reader, text) -> [piece] in turn
       { text, style }             a part of a line. style is null or { color, fill, bold, faint }, color and fill are 0 to 15 or -1
       { end: true }               the line is over
       { again: true }             a carriage return: what comes next takes the place of the line. Not before a line end
       { back: true }              a backspace
   A sequence nobody ends goes on until the end of the line, so it can hide no more than that.
   Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugAnsi = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const CONTROL = /[\x00-\x08\x0a-\x1f\x7f-\x9f]/g;
    const STRING_ENDS = /[\x07\x0a\x18\x1a\x1b\x9c]/g;
    const PARAMETERS = 96; // more than any real one has
    const END = Object.freeze({ end: true });
    const AGAIN = Object.freeze({ again: true });
    const BACK = Object.freeze({ back: true });
    const PLAIN = { color: -1, fill: -1, bold: false, faint: false, turned: false };

    function newReader() { return { mode: 'text', parameters: '', returned: false, now: { ...PLAIN }, style: null }; }

    // There are few of them, and lines with the same one can be put together. Reverse video is a fill with the colour in front.
    const styles = new Map();
    function styleOf({ color, fill, bold, faint, turned }) {
        const [front, behind] = turned ? [-1, color < 0 ? 7 : color] : [color, fill];
        if (front < 0 && behind < 0 && !bold && !faint) return null;
        const key = `${front} ${behind} ${bold} ${faint}`;
        if (!styles.has(key)) styles.set(key, Object.freeze({ color: front, fill: behind, bold, faint }));
        return styles.get(key);
    }

    /* ---- Colours ---- */

    // The nearest one of the sixteen, which are the colours of the theme.
    function nearest(red, green, blue) {
        const most = Math.max(red, green, blue);
        const least = Math.min(red, green, blue);
        const span = most - least;
        if (span < 40) return most < 170 ? 8 : most < 235 ? 7 : 15;
        const hue = most === red ? ((green - blue) / span + 6) % 6 : most === green ? (blue - red) / span + 2 : (red - green) / span + 4;
        const color = [1, 3, 2, 6, 4, 5][Math.round(hue) % 6];
        return most > 225 && least > 90 ? color + 8 : color;
    }

    function ofPalette(index) {
        if (index < 16) return index;
        if (index > 231) return nearest(...Array(3).fill(8 + (index - 232) * 10));
        const step = value => (value ? 55 + value * 40 : 0);
        return nearest(step(Math.floor((index - 16) / 36)), step(Math.floor((index - 16) / 6) % 6), step((index - 16) % 6));
    }

    const isByte = value => value >= 0 && value <= 255;

    // 5;n and 2;r;g;b -> [colour or -1, how many numbers belong to it]
    function longColor([kind, ...values]) {
        if (kind === 5) return [isByte(values[0]) ? ofPalette(values[0]) : -1, 2];
        if (kind === 2) return [values.length > 2 && values.slice(0, 3).every(isByte) ? nearest(...values.slice(0, 3)) : -1, 4];
        return [-1, 1];
    }

    function useCode(now, code) {
        if (code === 0) Object.assign(now, PLAIN);
        else if (code === 1) now.bold = true;
        else if (code === 2) now.faint = true;
        else if (code === 22) now.bold = now.faint = false;
        else if (code === 7 || code === 27) now.turned = code === 7;
        else if (code >= 30 && code <= 37) now.color = code - 30;
        else if (code === 39) now.color = -1;
        else if (code >= 40 && code <= 47) now.fill = code - 40;
        else if (code === 49) now.fill = -1;
        else if (code >= 90 && code <= 97) now.color = code - 82;
        else if (code >= 100 && code <= 107) now.fill = code - 92;
    }

    function useColors(now, parameters) {
        if (!/[;:]/.test(parameters)) {
            useCode(now, +parameters);
            return;
        }
        // 38:2::255:0:0 with colons is one parameter, and one of its numbers may be left out.
        const numbers = parameters.split(';').map(part => (part.includes(':') ? part.split(':') : +part));
        for (let i = 0; i < numbers.length; i++) {
            const joined = typeof numbers[i] !== 'number';
            const code = joined ? +numbers[i][0] : numbers[i];
            if (code !== 38 && code !== 48 && code !== 58) {
                useCode(now, code);
                continue;
            }
            const own = joined ? numbers[i].slice(1).filter((value, at) => value || at !== 1).map(Number) : numbers.slice(i + 1, i + 5);
            const [color, taken] = longColor(own);
            if (code === 38) now.color = color;
            if (code === 48) now.fill = color;
            i += joined ? 0 : taken;
        }
    }

    /* ---- Sequences ---- */

    // What a sign begins, in one byte and behind ESC.
    const BEGINS = { '\x1b': 'escape', '\x9b': 'sequence', '\x90': 'string', '\x98': 'string', '\x9d': 'string', '\x9e': 'string', '\x9f': 'string' };
    const BEHIND_ESCAPE = { '[': 'sequence', ']': 'string', P: 'string', X: 'string', '^': 'string', _: 'string' };

    function read(reader, text) {
        const pieces = [];
        const put = (from, to) => {
            if (to <= from) return;
            if (reader.returned) pieces.push(AGAIN);
            reader.returned = false;
            pieces.push({ text: text.slice(from, to), style: reader.style });
        };
        const control = sign => {
            if (sign === '\n') {
                pieces.push(END);
                reader.returned = false;
            } else if (sign === '\r') reader.returned = true;
            else if (sign === '\b') pieces.push(BACK);
            else if (BEGINS[sign]) Object.assign(reader, { mode: BEGINS[sign], parameters: '' });
        };
        let at = 0;
        while (at < text.length) {
            if (reader.mode === 'text') {
                CONTROL.lastIndex = at;
                const found = CONTROL.exec(text);
                put(at, found ? found.index : text.length);
                if (found) control(found[0]);
                at = found ? found.index + 1 : text.length;
            } else if (reader.mode === 'string') {
                STRING_ENDS.lastIndex = at;
                const found = STRING_ENDS.exec(text);
                if (!found) break;
                Object.assign(reader, { mode: found[0] === '\x1b' ? 'escape' : 'text', parameters: '' });
                at = found.index + (found[0] === '\n' ? 0 : 1);
            } else at = readSequence(reader, text[at], at);
        }
        return pieces;
    }

    // One sign of a sequence that is no string. One that does not belong there ends it and is read again as text.
    function readSequence(reader, sign, at) {
        const { mode } = reader;
        const next = mode === 'escape' && !reader.parameters ? BEHIND_ESCAPE[sign] : '';
        if (next) {
            reader.mode = next;
            return at + 1;
        }
        // Numbers, and what may stand between them and the last sign: ESC ( B chooses letters.
        if ((mode === 'sequence' && sign >= '0' && sign <= '?') || (sign >= ' ' && sign <= '/')) {
            if (reader.parameters.length < PARAMETERS) reader.parameters += sign;
            return at + 1;
        }
        reader.mode = 'text';
        if (sign < '0' || sign > '~') return at;
        if (mode === 'sequence' && sign === 'm' && /^[\d;:]*$/.test(reader.parameters)) {
            useColors(reader.now, reader.parameters);
            reader.style = styleOf(reader.now);
        }
        return at + 1;
    }

    return { newReader, read };
});
