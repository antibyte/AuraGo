/* The lines of the debug console: what goes into which one, what is left out when there are too many, and the words around the
   input. Package D5. It asks nothing and draws nothing; adding to a book is cheap enough for every message of a program.
     newBook() -> book               { lines, dropped }. dropped: how many have gone at the top
     addOutput(book, item)           what a program has written, see outputOf() in dap-items.js
     addLine(book, kind, more) -> line      one of the console itself. kind: 'own', 'input', 'result', 'start'
     changeLine(book, line, more)    clear(book)     linesOf(book) -> [line], at most LINES with KEPT characters together
     textOf(line) -> text            without the sequences for colours. textOfAll(book) all of them
     matches(line, words) -> bool    for the filter
       line { id, turn, kind, tone, parts: [{ text, style }], length, kept, depth, place, item, … }
         id        goes up by one. turn changes when the line does, wrote when its text does
         tone      'stderr', 'console', 'important' or '' of an output; '', 'warning' or 'danger' of an own line
         parts     see debug-ansi.js. length: how long the line was, kept: how much of it is still here
         first     the first line of its output. place: { path, source, line, column } it has named, item: it, when it has objects
   The outputs of two streams are lines of their own, in the order in which they have begun. A line without an end goes on where it
   stands, for as long as nothing of the console itself and not much else has come behind it: what a step has just printed stands
   at the end, where one looks.

     newHistory() -> history         remember(history, text)     recall(history, -1 | 1, text) -> text or null: earlier or later
     targetsFor(targets, text, caret) -> [choice]     answers of an adapter. text and caret are of one line
     namesFor(names, text, caret) -> [choice]         [{ name, path, type }] of the values that are loaded
       choice { label, detail, insert, from, to }     take(text, caret, choice) -> { text, caret }
     wordBefore(text, caret) -> { word, from, inside }     inside: what stands before its dot
     asksForInput(book) -> bool      the last thing the program has written is a question
     endsInput(text) -> bool         the words of Python when there is no input
     isFarewell(item) -> bool        the code at the end in the words of Delve or js-debug, not in those of the program
     errorWords(stopped) -> text     what kind of error and what it says, for the three adapters
   Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDebugAnsi);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugConsoleModel = api;
})(typeof window !== 'undefined' ? window : null, ANSI => {
    'use strict';

    const LINES = 5000;
    const KEPT = 2 * 1024 * 1024;
    const LINE_KEPT = 1024 * 1024;
    const SLACK = 250;     // lines, so that not every one moves the whole list
    const NEAR = 50;       // lines behind it, and an unfinished one is out of sight
    const DEPTH = 8;
    const HISTORY = 100;
    const CHOICES = 50;
    const TONES = ['stderr', 'console', 'important'];

    /* ---- Lines ---- */

    function newBook() { return { lines: [], dropped: 0, kept: 0, last: 0, turn: 0, streams: new Map(), depths: new Map() }; }

    function push(book, kind, more) {
        const line = { id: ++book.last, turn: ++book.turn, wrote: book.turn, kind, tone: '', parts: [], length: 0, kept: 0, depth: 0, place: null, item: null, ...more };
        book.lines.push(line);
        book.kept += line.kept;
        if (book.lines.length > LINES + SLACK || book.kept > KEPT) trim(book);
        return line;
    }

    // The oldest go. The last one stays, however long it is.
    function trim(book) {
        const { lines } = book;
        let gone = Math.max(0, lines.length - LINES);
        for (let i = 0; i < gone; i++) book.kept -= lines[i].kept;
        while (book.kept > KEPT && gone < lines.length - 1) book.kept -= lines[gone++].kept;
        if (!gone) return;
        book.dropped += gone;
        lines.splice(0, gone);
    }

    function linesOf(book) {
        trim(book);
        return book.lines;
    }

    function clear(book) {
        breakStreams(book);
        Object.assign(book, { lines: [], dropped: 0, kept: 0, turn: book.turn + 1 });
    }

    const plainParts = text => (text ? [{ text, style: null }] : []);

    function addLine(book, kind, { text = '', ...more } = {}) {
        breakStreams(book);
        return push(book, kind, { parts: plainParts(text), length: text.length, kept: text.length, ...more });
    }

    function changeLine(book, line, { text, ...more }) {
        if (text !== undefined) {
            if (book.lines.includes(line)) book.kept += text.length - line.kept;
            Object.assign(line, { parts: plainParts(text), length: text.length, kept: text.length, wrote: book.turn + 1 });
        }
        Object.assign(line, more, { turn: ++book.turn });
    }

    /* ---- What a program writes ---- */

    // Something of the console itself stands between what was and what comes. A line end alone then belongs to what was.
    function breakStreams(book) {
        book.streams.forEach(stream => {
            stream.broken = stream.broken || !!stream.line;
            stream.line = null;
        });
    }

    function streamOf(book, item) {
        const key = `${item.session} ${item.category}`;
        if (!book.streams.has(key)) book.streams.set(key, { reader: ANSI.newReader(), line: null, broken: false, again: false, back: 0 });
        return book.streams.get(key);
    }

    function addOutput(book, item) {
        const stream = streamOf(book, item);
        const deep = book.depths.get(item.session) || 0;
        const looks = { tone: TONES.includes(item.category) ? item.category : '', depth: Math.min(deep, DEPTH) };
        if (item.group === 'end') book.depths.set(item.session, Math.max(0, deep - 1));
        else if (item.group) book.depths.set(item.session, deep + 1);
        // One with objects is whole, so it never goes on.
        const whole = item.ref > 0 || !!item.group;
        const leave = () => Object.assign(stream, { line: null, broken: stream.broken || !!stream.line });
        if (whole || (stream.line && book.last - stream.line.id > NEAR)) leave();
        // What the first line has and the others do not.
        const first = { first: true, place: item.line && (item.path || item.source) ? { path: item.path, source: item.source, line: item.line, column: item.column } : null, item: item.ref > 0 ? item : null };
        let own = null;
        const open = () => {
            stream.line = push(book, 'out', { ...looks, ...(own ? null : first) });
            Object.assign(stream, { again: false, back: 0, broken: false });
            own = stream.line;
            return stream.line;
        };
        for (const piece of ANSI.read(stream.reader, item.text)) {
            if (piece.end) {
                if (!stream.line && !stream.broken) open();
                Object.assign(stream, { line: null, broken: false, again: false, back: 0 });
            } else if (piece.again) {
                stream.again = !!stream.line;
            } else if (piece.back) {
                stream.back += stream.line ? 1 : 0;
            } else {
                const line = stream.line || open();
                if (stream.again) empty(book, line);
                else if (stream.back) cutEnd(book, line, stream.back);
                Object.assign(stream, { again: false, back: 0 });
                append(book, line, piece);
                own = own || line;
            }
        }
        if (whole) leave();
        if (book.kept > KEPT) trim(book);
    }

    function append(book, line, { text, style }) {
        line.turn = line.wrote = ++book.turn;
        line.length += text.length;
        const own = text.length > LINE_KEPT - line.kept ? text.slice(0, Math.max(0, LINE_KEPT - line.kept)) : text;
        if (!own) return;
        line.kept += own.length;
        book.kept += own.length;
        const last = line.parts.at(-1);
        if (last && last.style === style) last.text += own;
        else line.parts.push({ text: own, style });
    }

    function empty(book, line) {
        book.kept -= line.kept;
        Object.assign(line, { parts: [], kept: 0, length: 0, turn: ++book.turn, wrote: book.turn });
    }

    function cutEnd(book, line, count) {
        let left = Math.min(count, line.kept);
        Object.assign(line, { kept: line.kept - left, length: line.length - left, turn: ++book.turn, wrote: book.turn });
        book.kept -= left;
        while (left) {
            const last = line.parts.at(-1);
            const cut = Math.min(left, last.text.length);
            last.text = last.text.slice(0, last.text.length - cut);
            if (!last.text) line.parts.pop();
            left -= cut;
        }
    }

    /* ---- Text ---- */

    const wordsOf = line => line.parts.map(part => part.text).join('');
    // Our own sentences keep names that are written from right to left apart with a pair of signs, and a copy does not need it.
    const PAIR = new RegExp(`[${[0x2066, 0x2068, 0x2069].map(code => String.fromCodePoint(code)).join('')}]`, 'g');
    const textOf = line => '    '.repeat(line.depth) + (line.kind === 'input' ? '> ' : '') + (line.kind === 'own' ? wordsOf(line).replace(PAIR, '') : wordsOf(line));
    const textOfAll = book => linesOf(book).map(textOf).join('\n');

    function matches(line, words) {
        const wanted = words.trim().toLowerCase();
        return !wanted || wordsOf(line).toLowerCase().includes(wanted);
    }

    /* ---- What was evaluated ---- */

    function newHistory() { return { list: [], at: -1, draft: '' }; }

    function remember(history, text) {
        history.list = [...history.list.filter(other => other !== text), text].slice(-HISTORY);
        Object.assign(history, { at: -1, draft: '' });
    }

    // The text that was not sent yet is the last one of them.
    function recall(history, step, text) {
        const { list } = history;
        const at = history.at < 0 ? list.length : history.at;
        const next = at + step;
        if (next < 0 || next > list.length || at === next) return null;
        if (at === list.length) history.draft = text;
        history.at = next === list.length ? -1 : next;
        return next === list.length ? history.draft : list[next];
    }

    /* ---- Completion ---- */

    const WORD = /[\p{L}_$][\p{L}\p{N}_$]*$/u;
    const INSIDE = /[\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*|\[(?:\d+|"[^"\]]*"|'[^'\]]*')\])*$/u;

    function wordBefore(text, caret) {
        const before = text.slice(0, caret);
        const [word = ''] = WORD.exec(before) || [];
        const from = caret - word.length;
        const [inside = ''] = before[from - 1] === '.' ? INSIDE.exec(before.slice(0, from - 1)) || [] : [];
        return { word, from, inside };
    }

    const lineOf = text => String(text || '').split(/[\r\n]/)[0];

    // What begins like the word is before what only looks like it. -1: it has nothing to do with it.
    function rankOf(label, word) {
        const [name, wanted] = [label, word].map(text => text.toLowerCase());
        if (label.startsWith(word)) return 0;
        if (name.startsWith(wanted)) return 1;
        return name.includes(wanted) ? 2 : -1;
    }

    // What Python has made itself comes last, unless somebody asks for it: `account.` has thirty of them.
    const isInner = (label, word) => label.startsWith('_') && !word.startsWith('_');

    function choose(choices, word) {
        const seen = new Set();
        return choices.map((choice, i) => ({ choice, i, rank: rankOf(choice.label, word) }))
            .filter(({ choice, rank }) => choice.label && rank >= 0 && !seen.has(choice.label) && seen.add(choice.label))
            .sort((a, b) => a.rank - b.rank || isInner(a.choice.label, word) - isInner(b.choice.label, word) || (a.choice.order < b.choice.order ? -1 : a.choice.order > b.choice.order ? 1 : a.i - b.i))
            .slice(0, CHOICES).map(({ choice: { order, ...choice } }) => choice);
    }

    // js-debug says nothing about the place, then it is the word before the caret.
    function targetsFor(targets, text, caret) {
        const { word, from } = wordBefore(text, caret);
        return choose((Array.isArray(targets) ? targets : []).filter(target => target && typeof target === 'object').map(target => {
            const own = Number.isInteger(target.start) && target.start >= 0 && target.start <= caret;
            const start = own ? target.start : from;
            const label = lineOf(target.label);
            return {
                label, detail: lineOf(target.detail || target.type), insert: lineOf(target.text || target.label), from: start,
                to: own && Number.isInteger(target.length) ? Math.max(caret, Math.min(text.length, start + target.length)) : caret, order: lineOf(target.sortText || label)
            };
        }), word);
    }

    function namesFor(names, text, caret) {
        const { word, from, inside } = wordBefore(text, caret);
        if (!inside && text[from - 1] === '.') return [];
        const own = names.filter(({ name, path }) => /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name) && (inside ? path === `${inside}.${name}` : path === name));
        return choose(own.map(({ name, type }) => ({ label: name, detail: lineOf(type), insert: name, from, to: caret, order: name })), word);
    }

    function take(text, { insert, from, to }) { return { text: text.slice(0, from) + insert + text.slice(to), caret: from + insert.length }; }

    /* ---- A program that waits for an input ---- */

    // A prompt that is not a question has no line end: "Routes:" with one is a heading.
    function asksForInput(book) {
        const line = book.lines.at(-1);
        if (!line || line.kind !== 'out') return false;
        const end = wordsOf(line).trimEnd().slice(-200);
        return /\?$/.test(end) || (/[:>]$/.test(end) && [...book.streams.values()].some(stream => stream.line === line));
    }

    const endsInput = text => /\bEOFError\b|\bEOF when reading a line\b/.test(text);

    // The console says it itself. A program cannot be meant: it writes to stdout, or without \r\n.
    const isFarewell = ({ category, text, source }) => (category === 'console' ? /^Process \d+ has exited with status -?\d+\s*$/ : /^Process exited with code -?\d+\r\n$/).test(text) && category !== 'stdout' && !source;

    // debugpy has the kind in text and the words in description, Delve the other way round, and js-debug has neither.
    function errorWords({ text = '', description = '' }) {
        const kind = text.split(/\s{2,}|\n/)[0].trim();
        const words = /^[\w.$]+$/.test(kind) ? [kind, description.trim()] : [description.trim(), kind.replace(/^"(.*)"$/, '$1')];
        return !kind && /^Paused on /.test(description) ? '' : words.filter(Boolean).join(': ');
    }

    return {
        newBook, addOutput, addLine, changeLine, clear, linesOf, textOf, textOfAll, matches, newHistory, remember, recall, wordBefore, targetsFor, namesFor, take, asksForInput, endsInput, isFarewell, errorWords,
        LINES, KEPT, LINE_KEPT
    };
});
