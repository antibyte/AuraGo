// "Fix it with Aura": which lines a problem is solved in, which problems go along, and what is left of a long output. Pure
// functions, see fix-model.test.cjs. The words are in fix-actions.js.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioFixModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const OUTPUT_FIRST = 2000;      // characters of a long output: how it began
    const OUTPUT_LAST = 10000;      // and how it ended, where the reason usually stands
    const RANGE_LINES = 60;         // a function up to this length is changed as a whole
    const PROBLEMS_MOST = 20;       // as many attachments as the server takes
    const MESSAGE_MOST = 700;       // characters of each of them: 20 have to fit into the 64 KiB of the server
    const REPORT_MOST = 300;        // characters that the server takes of one problem beside code that is changed
    const REPORTS_OF_ONE = 5;       // a longer message goes along in so many of them
    const SEVERITIES = ['error', 'warning', 'info'];

    // Half of a character that needs two places is none.
    const startOf = (text, most) => text.slice(0, most).replace(/[\ud800-\udbff]$/, '');
    const endOf = (text, most) => text.slice(-most).replace(/^[\udc00-\udfff]/, '');

    function shorten(text, most) {
        const value = String(text || '').trim();
        return value.length <= most ? value : startOf(value, most - 1) + '\u2026';
    }

    // The beginning and the end of a long text in whole lines. say(count) is what stands for the lines that are missing.
    function excerpt(text, say) {
        const value = String(text || '');
        if (value.length <= OUTPUT_FIRST + OUTPUT_LAST) return value;
        const lines = value.split('\n');
        let from = 0;
        for (let used = 0; from < lines.length && (used += lines[from].length + 1) <= OUTPUT_FIRST;) from += 1;
        let to = lines.length;
        for (let used = 0; to > from && (used += lines[to - 1].length + 1) <= OUTPUT_LAST;) to -= 1;
        // A line that does not fit at all is cut in itself. Its end begins with a whole word: half a password looks like none.
        const head = from ? lines.slice(0, from).join('\n') : startOf(lines[0], OUTPUT_FIRST);
        const tail = to < lines.length ? lines.slice(to).join('\n') : endOf(lines[lines.length - 1], OUTPUT_LAST).replace(/^[^\s,;&]{1,500}[\s,;&]/, '');
        return [head, say(to - from), tail].join('\n');
    }

    const indentOf = text => /^[ \t]*/.exec(text)[0].replace(/\t/g, '    ').length;

    // The last line of the block that begins at a line, by its indentation: up to the line that closes it, or the last one that
    // stands deeper.
    function blockEnd(lineText, line, lines) {
        const base = indentOf(lineText(line));
        let last = line;
        for (let next = line + 1; next <= lines; next += 1) {
            const text = lineText(next);
            if (!text.trim()) continue;
            if (indentOf(text) > base) {
                last = next;
                continue;
            }
            if (indentOf(text) < base) break;
            if (/^\s*(?:[)\]}]|end\b)/i.test(text)) {
                last = next;
                if (/^\s*[)\]}]+[^({[]*$|^\s*end\b/i.test(text)) break; // not "} else {" and not ") {"
            } else if (last > line || !/^\s*\{/.test(text)) break;
            else last = next; // the bracket has a line of its own
        }
        return last;
    }

    // The lines that are changed for the problems, { from, to }: the function around them when it is short enough, else their own.
    // problems: of one file. symbols: as symbolsOfTab() has them, in the order of their lines.
    function fixRange(problems, symbols, { lineText, lines }) {
        const inside = line => Math.min(Math.max(1, line), lines);
        const from = Math.min(...problems.map(({ line }) => inside(line)));
        const to = Math.max(from, ...problems.map(({ line, endLine, endColumn }) => inside(endLine ? (endColumn === 1 && endLine > line ? endLine - 1 : endLine) : line)));
        const around = (symbols || []).filter(({ kind, line }) => ['function', 'class', 'type'].includes(kind) && line <= from)
            .map(({ line, endLine }) => ({ from: line, to: inside(endLine && endLine >= line ? endLine : blockEnd(lineText, line, lines)) }))
            .filter(range => range.to >= to && range.to - range.from < RANGE_LINES);
        // The widest one that is short enough: a callback in a function knows less than the function.
        return around.sort((a, b) => (b.to - b.from) - (a.to - a.from))[0] || { from, to };
    }

    // { problems, left }: the worst ones first, each one once, and how many had no place.
    function chooseProblems(problems) {
        const seen = new Set();
        const list = (problems || []).filter(({ file, line, message }) => {
            const key = JSON.stringify([file, line, message]);
            return !seen.has(key) && seen.add(key);
        });
        const serious = list.filter(({ severity }) => severity !== 'info');
        const wanted = (serious.length ? serious : list).map((problem, index) => [problem, index])
            .sort(([a, i], [b, j]) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || i - j).map(([problem]) => problem);
        const chosen = wanted.slice(0, PROBLEMS_MOST).sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
        return { problems: chosen, left: wanted.length - chosen.length };
    }

    // The problems as startInlineEdit() sends them: [{ line, message, source }]. The server takes one line of each and cuts it, so
    // a long message goes along in pieces. Every problem has its first piece before one of them has a second.
    function reportsOf(problems) {
        const all = problems.slice(0, PROBLEMS_MOST).map(({ line, message, source }) => {
            const pieces = [];
            let rest = Array.from(String(message || '').replace(/\s+/g, ' ').trim());
            while (rest.length > REPORT_MOST && pieces.length < REPORTS_OF_ONE - 1) {
                const blank = rest.lastIndexOf(' ', REPORT_MOST);
                const end = blank > REPORT_MOST / 2 ? blank : REPORT_MOST;
                pieces.push(rest.slice(0, end).join('').trim());
                rest = rest.slice(end);
            }
            return [...pieces, rest.join('').trim()].filter(Boolean).map(text => ({ line, message: text, source }));
        });
        let room = PROBLEMS_MOST - all.filter(pieces => pieces.length).length;
        return all.flatMap(([first, ...more]) => {
            if (!first) return [];
            const taken = more.slice(0, room);
            room -= taken.length;
            return [first, ...taken];
        });
    }

    // One problem as askAura() sends it. root: the folder that stands for the whole workspace.
    function problemAttachment({ file, line, endLine, message, source }, root) {
        const place = file && file !== root ? { path: file, from: line, to: Math.max(line, endLine || line) } : {};
        const name = file ? file.slice(file.lastIndexOf('/') + 1) : '';
        return { kind: 'problem', ...place, label: place.path ? `${name}:${line}` : source || name, text: [shorten(message, MESSAGE_MOST), source && `(${source})`].filter(Boolean).join(' ') };
    }

    return { RANGE_LINES, PROBLEMS_MOST, shorten, excerpt, blockEnd, fixRange, chooseProblems, reportsOf, problemAttachment };
});
