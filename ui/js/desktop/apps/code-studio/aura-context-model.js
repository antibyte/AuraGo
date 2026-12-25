// What goes along with a message to Aura: the texts, their limits, what stays here because it holds credentials, the search
// behind "@", and the place where code of an answer fits. Pure functions, see aura-context-model.test.cjs.
//
// Something that goes along: { kind: 'file' | 'range' | 'symbol' | 'problem' | 'diff' | 'output', path, from, to, label, text }.
// hides(path, text) says whether a text may not leave the page.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioAuraContextModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // The limits of the server, in bytes where they are about texts. It refuses a message with more than count or text, and cuts
    // file and selection without a word; so the page cuts them itself and shows it.
    const ROOM = { count: 20, text: 64 * 1024, file: 48000, selection: 24000, label: 200 };
    const SYMBOL_CHARACTERS = 8000;
    const OUTPUT_LINES = 200;
    const PROBLEM_LINES = 40;
    const LEAST = 1024; // Less than that of a text says nothing.
    const WORKSPACE = '/workspace/';

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    function byteLength(text) { return encoder.encode(String(text || '')).length; }

    // The start or the end of a text in at most max bytes, in whole lines when there is a line break in it.
    function firstBytes(text, max) {
        const bytes = encoder.encode(String(text || ''));
        if (bytes.length <= max) return String(text || '');
        let end = max;
        while (end > 0 && (bytes[end] & 0xc0) === 0x80) end -= 1;
        const cut = decoder.decode(bytes.subarray(0, end));
        return cut.slice(0, cut.lastIndexOf('\n') + 1) || cut;
    }

    function lastBytes(text, max) {
        const bytes = encoder.encode(String(text || ''));
        if (bytes.length <= max) return String(text || '');
        let start = bytes.length - max;
        while (start < bytes.length && (bytes[start] & 0xc0) === 0x80) start += 1;
        const cut = decoder.decode(bytes.subarray(start));
        const line = cut.indexOf('\n');
        return line >= 0 && line < cut.length - 1 ? cut.slice(line + 1) : cut;
    }

    function lastLines(text, count = OUTPUT_LINES) {
        return String(text || '').replace(/\s+$/, '').split('\n').slice(-count).join('\n');
    }

    /* ---- What of it goes along ---- */

    // For each item what the message will hold, { item, state, sent, bytes }. sent is null when nothing of it goes. state:
    //   ''         all of it
    //   'cut'      only a part of its text, because the message has no more room
    //   'name'     only its name, for the same reason
    //   'secret'   only its name, because its text holds credentials
    //   'out'      nothing: the message has no place left for it
    function prepare(items, hides) {
        let room = ROOM.text;
        return items.map((item, index) => {
            if (index >= ROOM.count) return { item, state: 'out', sent: null, bytes: 0 };
            const sent = named(item, hides);
            const names = !!(sent.path || sent.label);
            const text = String(item.text || '');
            if (item.secret || hides(item.path || '', text)) return { item, state: 'secret', sent: names ? sent : null, bytes: 0 };
            if (!text.trim()) return { item, state: names ? '' : 'out', sent: names ? sent : null, bytes: 0 };
            let part = text;
            let state = '';
            if (byteLength(text) > room) {
                const cut = item.kind === 'output' ? lastBytes : ['diff', 'problem'].includes(item.kind) ? firstBytes : null;
                part = cut && room >= LEAST ? cut(text, room) : '';
                state = part ? 'cut' : names ? 'name' : 'out';
            }
            const bytes = byteLength(part);
            room -= bytes;
            return { item, state, bytes, sent: state === 'out' ? null : part ? { ...sent, text: part } : sent };
        });
    }

    // Where it comes from, in the form the server takes. A path outside of the workspace would make it refuse the whole message.
    function named({ kind, path, from, to, label }, hides) {
        const inside = typeof path === 'string' && path.startsWith(WORKSPACE) && !path.split('/').includes('..');
        const words = Array.from(String(label || (path && !inside ? path : '')).replace(/\s+/g, ' ').trim()).slice(0, ROOM.label).join('');
        const first = Math.floor(Number(from)) || 0;
        const last = Math.floor(Number(to)) || 0;
        return {
            kind, ...(inside && { path }), ...(first > 0 && { from: first }), ...(first > 0 && last >= first && { to: last }),
            ...(words && !hides('', words) && { label: words })
        };
    }

    // The problems of a file as a compiler would print them.
    function problemText(problems) {
        const lines = problems.slice(0, PROBLEM_LINES).map(({ file, line, column, severity, message, source }) => (
            `${String(file || '').replace(WORKSPACE, '')}:${line}:${column || 1}: ${severity || 'error'}: ${String(message || '').trim()}${source ? ` [${source}]` : ''}`));
        if (problems.length > PROBLEM_LINES) lines.push(`(${problems.length - PROBLEM_LINES} more)`);
        return lines.join('\n');
    }

    const NAME_LINES = ['+++ ', '--- ', 'rename from ', 'rename to ', 'copy from ', 'copy to '];

    // Without the signs at its end. A regular expression would look at a long run of them again from each of its places.
    function withoutEnd(text, signs) {
        let end = text.length;
        while (end > 0 && signs.includes(text[end - 1])) end -= 1;
        return text.slice(0, end);
    }

    // All names of files in the part of a patch.

    function namesOf(part) {
        const names = [];
        part.split('\n').forEach(line => {
            const before = NAME_LINES.find(name => line.startsWith(name));
            const name = before ? withoutEnd(line.slice(before.length), '\t\r') : '';
            if (name) names.push(name);
        });
        const first = withoutEnd(part.slice(0, part.search(/\n|$/)), '\t\r');
        const at = first.startsWith('diff --git ') ? first.slice(12).search(/ "?b\//) : -1;
        return [...names, ...(at < 0 ? [] : [first.slice(11, at + 12), first.slice(at + 13)])];
    }

    // A patch without the files that hold credentials: { text, left }, left are their names. The server would throw all of it away
    // because of one of them.
    function cleanDiff(diff, hides) {
        const left = [];
        const text = String(diff || '').split(/^(?=diff --git )/m).filter(part => {
            const names = namesOf(part).map(name => name.replace(/^"|"$/g, '').replace(/^[ab]\//, '')).filter(name => name !== '/dev/null');
            if (!names.some(name => hides(name, '')) && !patchHides(part, hides)) return true;
            left.push(names[names.length - 1] || '');
            return false;
        }).join('');
        return { text, left: [...new Set(left)] };
    }

    // A sign stands before each line of a patch, so a key in it does not look like one. Old and new text are looked at alone, too.
    function patchHides(part, hides) {
        return part.split(/^(?=@@ )/m).slice(1).some(hunk => {
            const lines = hunk.split('\n').slice(1);
            return ['+-', '+', '-'].some(signs => hides('', lines.filter(line => line[0] === ' ' || (line && signs.includes(line[0]))).map(line => line.slice(1)).join('\n')));
        });
    }

    /* ---- "@" ---- */

    // The word behind an "@" that the caret stands in: { from, query }, or null. An "@" inside of a word, as in an address, is none.
    function mentionAt(text, caret) {
        const match = /(?:^|[\s([{"'`,;:])@([^\s@]{0,120})$/.exec(String(text || '').slice(0, caret));
        return match ? { from: caret - match[1].length - 1, query: match[1] } : null;
    }

    // What stands in the message for something chosen: its short name, or its long one when the short one is taken already.
    function mentionName(name, longName, taken) { return '@' + (taken.includes('@' + name) ? longName : name); }

    // Does the message still name it? "@store.go" is not in "@store.gohtml", but it is in "@store.go."
    function hasMention(text, mention) {
        const value = String(text || '');
        for (let at = value.indexOf(mention); at >= 0; at = value.indexOf(mention, at + 1)) {
            const alone = !/^(?:[\p{L}\p{N}_/-]|\.[\p{L}\p{N}_])/u.test(value.slice(at + mention.length));
            if (alone && (at === 0 || /[\s([{"'`,;:]/.test(value[at - 1]))) return true;
        }
        return false;
    }

    /* ---- Code of an answer ---- */

    // Where a text stands, when it stands there exactly once: { from, to }, or null. A guessed place would destroy code.
    function onlyPlace(text, part) {
        if (!part || !part.trim()) return null;
        const from = text.indexOf(part);
        return from < 0 || text.indexOf(part, from + 1) >= 0 ? null : { from, to: from + part.length };
    }

    function commonIndent(lines) {
        const indents = lines.filter(line => line.trim()).map(line => /^[ \t]*/.exec(line)[0]);
        return indents.reduce((all, own) => {
            let same = 0;
            while (same < all.length && all[same] === own[same]) same += 1;
            return all.slice(0, same);
        }, indents[0] || '');
    }

    // The code of an answer in the form of the text it replaces: models give code back without the indentation that all of its lines
    // had, and a code block has no line break at its end. atLineStart: the text begins with its line.
    function fitCode(code, source, atLineStart) {
        const first = atLineStart ? 0 : 1; // The start of the first line is not part of the text.
        const lines = String(code || '').split('\n');
        const old = source.split('\n').slice(first);
        const wanted = commonIndent(old);
        const given = commonIndent(lines.slice(first));
        if (old.some(line => line.trim()) && wanted.startsWith(given)) {
            const missing = wanted.slice(given.length);
            for (let index = first; index < lines.length; index += 1) if (lines[index].trim()) lines[index] = missing + lines[index];
        }
        const end = source.slice(withoutEnd(source, ' \t\r\n').length);
        return lines.join('\n').trimEnd() + (end.includes('\n') ? end.slice(end.search(/\r?\n/)) : '');
    }

    return {
        ROOM, SYMBOL_CHARACTERS, OUTPUT_LINES, byteLength, firstBytes, lastBytes, lastLines, prepare, problemText, cleanDiff, mentionAt, mentionName, hasMention, onlyPlace, fitCode
    };
});
