// A patch as Git writes it, read into the rows that are shown. Pure functions, see patch-model.test.cjs. The drawing is in
// patch-view.js.
//
//   readPatch(text, { truncated })    { files, rows, most, added, removed }, most: the highest line number
//     file    { path, from, status: 'added' | 'deleted' | 'renamed' | 'copied' | '', modes: [old, new] | null, binary,
//               added, removed, cut, row: the row of its name, end: the row after its last one }
//     row     { kind: 'file' | 'skip' | 'note' | 'line', file: index, text, … }
//       line    tone: 'add' | 'del' | '', a, b: its number on both sides or 0, change, part
//       skip    count: how many lines are left out here, text: the function or the section that Git names for the next ones
//       note    note: 'mode' | 'binary' | 'renamed' | 'empty' | 'no-end' | 'cut'
//     change  { from, middle, to }: the rows of lines that are gone and of the new ones in their place
//     part    { from, to }: the rows that stand together in the file, for the colours
//   fileOfRow(patch, row)             the file a row belongs to
//   marksOf(patch)                    the changes for the strip at the edge: { tone, a0, a1, b0, b1 }, b counts rows
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioGitModel);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioPatchModel = api;
})(typeof window !== 'undefined' ? window : null, GIT => {
    'use strict';

    const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;
    const HEADS = [
        [/^new file mode (\d+)/, (file, mode) => { file.status = 'added'; file.modes = [null, mode]; }],
        [/^deleted file mode/, file => { file.status = 'deleted'; }],
        [/^old mode (\d+)/, (file, mode) => { file.modes = [mode, mode]; }],
        [/^new mode (\d+)/, (file, mode) => { file.modes = [file.modes ? file.modes[0] : mode, mode]; }],
        [/^(rename|copy) from (.+)$/, (file, how, path) => Object.assign(file, { status: how === 'copy' ? 'copied' : 'renamed', from: GIT.unquotePath(path) })],
        [/^(?:rename|copy) to (.+)$/, (file, path) => { file.path = GIT.unquotePath(path); }],
        [/^(?:Binary files |GIT binary patch)/, file => { file.binary = true; }],
        [/^--- (.+)$/, (file, name) => sideOf(file, name, 'a/')],
        [/^\+\+\+ (.+)$/, (file, name) => sideOf(file, name, 'b/')]
    ];

    // Git ends a name with spaces in it with a tab.
    function sideOf(file, name, prefix) {
        const path = GIT.unquotePath(name.replace(/\t$/, ''));
        if (path !== '/dev/null') file.path = path.startsWith(prefix) ? path.slice(2) : path;
    }

    // "diff --git a/name b/name": enough for a file without anything below it.
    function pathOf(line) {
        const names = line.slice(11);
        const half = GIT.unquotePath(names.slice(0, (names.length - 1) / 2));
        return half.startsWith('a/') ? half.slice(2) : GIT.patchFile(line);
    }

    function readPatch(text, { truncated = false } = {}) {
        const files = [];
        const rows = [];
        const all = { files, rows, most: 0, added: 0, removed: 0 };
        let file = null;
        let hunk = null; // { a, b: the next numbers, part, change }
        const put = (kind, row) => rows.push({ kind, file: files.length - 1, text: '', ...row });

        function close(cut) {
            if (!file) return;
            if (file.modes && !hunk && file.modes[0] && file.modes[0] !== file.modes[1]) put('note', { note: 'mode' });
            if (cut) put('note', { note: 'cut' });
            else if (file.binary) put('note', { note: 'binary' });
            else if (!hunk && file.from) put('note', { note: 'renamed' });
            else if (!hunk && file.status) put('note', { note: 'empty' });
            Object.assign(file, { cut: !!cut, end: rows.length });
            all.added += file.added;
            all.removed += file.removed;
        }

        function open(line, head) {
            const [a, , b, , heading] = head;
            if (!hunk && file.modes && file.modes[0] && file.modes[0] !== file.modes[1]) put('note', { note: 'mode' });
            const [first, second] = [Number(a), Number(b)];
            // On the side of the old text, or on the new one when there is no old one.
            const count = first ? first - (hunk ? hunk.a : 1) : second - (hunk ? hunk.b : 1);
            if (count > 0) put('skip', { count, text: heading });
            hunk = { a: first, b: second, part: { from: rows.length, to: rows.length }, change: null };
        }

        function add(line) {
            const tone = { '+': 'add', '-': 'del', ' ': '', '': '' }[line.slice(0, 1)];
            if (tone === undefined) {
                if (line[0] === '\\') put('note', { note: 'no-end' });
                return;
            }
            let { change } = hunk;
            if (!tone) change = null;
            else {
                // Lines that are gone after new ones belong to the next change.
                if (!change || (tone === 'del' && change.to > change.middle)) change = { from: rows.length, middle: rows.length, to: rows.length };
                change.to = rows.length + 1;
                if (tone === 'del') change.middle = change.to;
                file[tone === 'add' ? 'added' : 'removed'] += 1;
            }
            hunk.change = change;
            put('line', { text: line.slice(1), tone, a: tone === 'add' ? 0 : hunk.a++, b: tone === 'del' ? 0 : hunk.b++, change, part: hunk.part });
            hunk.part.to = rows.length;
            all.most = Math.max(all.most, hunk.a - 1, hunk.b - 1);
        }

        String(text || '').replace(/\n$/, '').split('\n').forEach(line => {
            if (line.startsWith('diff --')) {
                close(false);
                hunk = null;
                file = { path: pathOf(line), from: '', status: '', modes: null, binary: false, added: 0, removed: 0, cut: false, row: rows.length, end: rows.length };
                files.push(file);
                put('file');
                return;
            }
            if (!file) return;
            const head = HUNK.exec(line);
            if (head) open(line, head.slice(1));
            else if (hunk) add(line);
            else for (const [look, take] of HEADS) {
                const found = look.exec(line);
                if (!found) continue;
                take(file, ...found.slice(1));
                break;
            }
        });
        close(truncated);
        files.forEach(({ row, path, from }) => { rows[row].text = from && from !== path ? `${from} \u2192 ${path}` : path; });
        return all;
    }

    function fileOfRow(patch, row) {
        const { rows, files } = patch;
        return rows.length ? files[rows[Math.min(rows.length - 1, Math.max(0, row))].file] : null;
    }

    function marksOf({ rows }) {
        const marks = [];
        rows.forEach(({ change }, index) => {
            if (!change || change.from !== index) return;
            const { from, middle, to } = change;
            if (middle > from) marks.push({ tone: 'del', a0: 0, a1: middle - from, b0: from, b1: middle });
            if (to > middle) marks.push({ tone: 'add', a0: 0, a1: 0, b0: middle, b1: to });
        });
        return marks;
    }

    return { readPatch, fileOfRow, marksOf };
});
