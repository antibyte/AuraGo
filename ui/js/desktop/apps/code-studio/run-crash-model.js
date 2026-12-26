/* Where a program fell over: the places a crash prints, for the list of problems. A compiler names one place for each message
   and parseDiagnosticOutput() of problems.js knows those; a crash prints one message and all the calls that led to it, and
   only the first one inside the project helps. Pure functions without DOM access. Runs in the code-studio bundle
   (window.CodeStudioRunCrash) and under node (run-crash-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioRunCrash = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_FRAMES = 60;
    const MAX_LINE = 4000; // No crash prints a place in a longer one, and rows that were wrapped can make a line of megabytes.
    const JS_FRAME = /^\s+at (?:.*\()?((?:file:\/\/)?[^\s()][^()]*?):(\d+):(\d+)\)?$/;
    const GO_FRAME = /^\t(\S.*?):(\d+)(?: \+0x[0-9a-f]+)?$/;
    const PYTHON_FRAME = /^\s*File "([^"]+)", line (\d+)/;
    const PYTHON_ERROR = /^(?:\w+\.)*\w*(?:Error|Exception|Exit|Interrupt|Warning|Iteration)\b(?::.*)?$/;
    const AFTER_CRASH = /^(?:\s|[}\]]|Node\.js v\d|exit status \d|note: )/; // The fields of an error, and what the runtime adds.
    const RUST_HEAD = "thread '";
    const RUST_PANICKED = ' panicked at ';

    // => { crashes: [{ message, places: [{ path, line, column }] }], rest, last }
    //   places   the best one first: where it happened, then who called it
    //   rest     the output without the crashes, for the parser of the compilers
    //   last     the message of the crash the output ends with, else ''. After one that was caught and printed there is more
    function crashesIn(output) {
        const lines = String(output || '').split('\n').map(line => shorten(line.trimEnd()));
        const crashes = [];
        const rest = [];
        let after = -1;
        for (let at = 0; at < lines.length;) {
            const found = pythonCrash(lines, at) || goCrash(lines, at) || jsCrash(lines, at) || rustCrash(lines, at);
            if (found && found.crash) {
                crashes.push(found.crash);
                after = found.end;
            } else rest.push(...lines.slice(at, found ? found.end : at + 1));
            at = found ? found.end : at + 1;
        }
        const isLast = after >= 0 && lines.slice(after).every(line => !line || AFTER_CRASH.test(line));
        return { crashes, rest: rest.join('\n'), last: isLast ? crashes[crashes.length - 1].message : '' };
    }

    // The sign at the end keeps the cut from looking like a place.
    function shorten(line) { return line.length > MAX_LINE ? line.slice(0, MAX_LINE) + '…' : line; }

    // The calls come first, the one that failed is the last of them, and then the message.
    function pythonCrash(lines, from) {
        const headed = lines[from] === 'Traceback (most recent call last):';
        if (!headed && !PYTHON_FRAME.test(lines[from])) return null;
        const places = [];
        let at = from + (headed ? 1 : 0);
        for (; at < lines.length && (/^\s/.test(lines[at]) || !lines[at]); at += 1) {
            const frame = PYTHON_FRAME.exec(lines[at]);
            if (frame) places.unshift(place(frame[1], frame[2]));
        }
        // It is none, and neither is anything that begins further down in it.
        if (at >= lines.length || !places.length || !PYTHON_ERROR.test(lines[at])) return { crash: null, end: Math.max(at, from + 1) };
        return { crash: { message: lines[at], places: places.slice(0, MAX_FRAMES) }, end: at + 1 };
    }

    // "panic: boom", perhaps a signal and an empty line, then a function and its place in turn. Only the first goroutine is the
    // one that failed.
    function goCrash(lines, from) {
        const panic = /^(?:panic|fatal error): (.+)$/.exec(lines[from]);
        if (!panic) return null;
        const places = [];
        let at = from + 1;
        let first = true;
        while (at < lines.length && !/^goroutine \d+ /.test(lines[at]) && at - from < 8) at += 1;
        if (!/^goroutine \d+ /.test(lines[at] || '')) return null;
        for (at += 1; at < lines.length; at += 1) {
            const line = lines[at];
            const frame = GO_FRAME.exec(line);
            if (frame && first) places.push(place(frame[1], frame[2]));
            else if (!line || /^goroutine \d+ /.test(line)) first = false;
            else if (!frame && !/^\S.*\)$|^created by /.test(line)) break;
        }
        return { crash: places.length ? { message: lines[from].replace(/ \[recovered\].*$/, ''), places: places.slice(0, MAX_FRAMES) } : null, end: at };
    }

    // The message stands above the calls and may have several lines; the first is enough.
    function jsCrash(lines, from) {
        const message = /^(?:Uncaught )?((?:\w+\.)*\w*(?:Error|Exception)(?: \[\w+\])?(?::.*)?)$/.exec(lines[from]);
        if (!message) return null;
        let at = from + 1;
        while (at < lines.length && at - from < 12 && !JS_FRAME.test(lines[at])) {
            if (/^\s+at /.test(lines[at])) break;
            at += 1;
        }
        const places = [];
        for (; at < lines.length && /^\s+at /.test(lines[at]); at += 1) {
            const frame = JS_FRAME.exec(lines[at]);
            if (frame) places.push(place(frame[1], frame[2], frame[3]));
        }
        // A file that cannot even be read has only the calls of Node.js itself. Its own place stands above the line that is shown.
        const above = lines.slice(Math.max(0, from - 8), from).map(line => /^((?:file:\/\/)?\/\S.*):(\d+)$/.exec(line)).filter(Boolean).pop();
        if (above) places.push(place(above[1], above[2]));
        return places.length ? { crash: { message: message[1], places: places.slice(0, MAX_FRAMES) }, end: at } : null;
    }

    // The message stands in front of the place, or since Rust 1.73 in the line below it.
    function rustCrash(lines, from) {
        const panic = rustPanic(lines[from]);
        if (!panic) return null;
        const after = panic.message === null;
        return { crash: { message: (after ? lines[from + 1] : panic.message) || 'panic', places: [panic.place] }, end: from + (after ? 2 : 1) };
    }

    // "thread 'main' panicked at 'boom', src/main.rs:4:5" or "thread 'main' (7) panicked at src/main.rs:4:5:". One expression for
    // all of it would try every quote with every other one. This looks at each sign once: the head, the place from the end, and
    // what is between them.
    function rustPanic(line) {
        if (!line.startsWith(RUST_HEAD)) return null;
        let at = line.indexOf(RUST_PANICKED, RUST_HEAD.length);
        while (at >= 0 && !/'(?: \(\d{1,20}\))?$/.test(line.slice(Math.max(RUST_HEAD.length, at - 24), at))) at = line.indexOf(RUST_PANICKED, at + 1);
        if (at < 0) return null;
        const said = line.slice(at + RUST_PANICKED.length);
        const end = /:(\d{1,9}):(\d{1,9}):?$/.exec(said.slice(-24));
        if (!end) return null;
        const before = said.slice(0, said.length - end[0].length);
        const quote = before.startsWith("'") ? before.lastIndexOf("', ") : 0;
        const path = quote > 0 ? before.slice(quote + 3) : before;
        return path ? { message: quote > 0 ? before.slice(1, quote) : null, place: place(path, end[1], end[2]) } : null;
    }

    function place(path, line, column = 1) { return { path: path.replace(/^file:\/\//, ''), line: Number(line), column: Number(column) }; }

    return { crashesIn };
});
