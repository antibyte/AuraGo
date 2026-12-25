// The rows of the problem list and the lines of the output, worked out without a page. Pure functions, see
// problems-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioProblemsModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const KINDS = ['error', 'warning', 'info'];

    // How many there are of each kind. What concerns the whole workspace counts as well.
    function countKinds(problems) {
        const counts = { error: 0, warning: 0, info: 0 };
        problems.forEach(problem => { counts[problem.severity] += 1; });
        return counts;
    }

    // Every word has to be in the message, the name of the file or the source.
    function matchesFilter(problem, label, words) {
        if (!words.length) return true;
        const text = `${problem.message}\n${label}\n${problem.source}`.toLowerCase();
        return words.every(word => text.includes(word));
    }

    // Flat rows for the list: the head of a file, then its problems by line. What belongs to no file comes first.
    //   problems    as in state.problems
    //   label       (file) => its name from the project root on, '' for the workspace
    //   query       text of the filter
    //   hidden      kinds that are switched off
    //   folded      files that are folded
    // Keys stay the same while lines move, so the row with the focus is still that problem after typing above it.
    function problemRows({ problems, label, query = '', hidden = new Set(), folded = new Set() }) {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const groups = new Map();
        let shown = 0;
        problems.forEach(problem => {
            const name = label(problem.file);
            if (hidden.has(problem.severity) || !matchesFilter(problem, name, words)) return;
            if (!groups.has(name)) groups.set(name, { name, path: name ? problem.file : '', items: [] });
            groups.get(name).items.push(problem);
            shown += 1;
        });
        const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
        const rows = Array.from(groups.values()).sort((a, b) => order(a.name, b.name)).flatMap(group => {
            const open = !folded.has(group.name);
            const head = { key: `file|${group.name}`, kind: 'file', name: group.name, path: group.path, open, counts: countKinds(group.items), count: group.items.length };
            if (!open) return [head];
            const seen = new Map();
            const items = group.items.slice().sort((a, b) => a.line - b.line || a.column - b.column || KINDS.indexOf(a.severity) - KINDS.indexOf(b.severity));
            return [head, ...items.map(problem => {
                const same = `${group.name}|${problem.source}|${problem.message}`;
                const number = seen.get(same) || 0;
                seen.set(same, number + 1);
                return { key: `${same}|${number}`, kind: 'problem', name: group.name, problem };
            })];
        });
        return { rows, shown };
    }

    // What is underlined in the line of a problem whose end nobody named: [from, to] in its text, null for an empty line.
    // Programs that crash often name no column, and a wave below the indentation shows nothing: then it is all of the code.
    function markInLine({ column, wholeLine }, text) {
        const code = [text.length - text.trimStart().length, text.trimEnd().length];
        if (code[0] >= code[1]) return null;
        const from = column - 1;
        if (wholeLine || from < code[0]) return code;
        return from < text.length ? [from, from + 1] : [code[1] - 1, code[1]]; // "expected ;" stands behind the last sign
    }

    /* ---- Output ---- */

    // Colours and cursor movements, as programs send them to a terminal.
    const TERMINAL_CODES = /\x1b\[[0-?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[ -\/]*[0-~]/g;

    // The lines of a piece of output as plain text. Of a line that writes over itself, such as a progress bar, the last
    // state counts. A line break at the end begins no new line.
    function outputLines(text) {
        const plain = String(text === null || text === undefined ? '' : text).replace(TERMINAL_CODES, '').replace(/\r+\n/g, '\n').replace(/\n+$/, '');
        if (!plain) return [];
        return plain.split('\n').map(line => (line.replace(/\r+$/, '').split('\r').pop() || '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ''));
    }

    return { KINDS, countKinds, problemRows, markInLine, outputLines };
});
