// Run: node --test ui/js/desktop/apps/code-studio/patch-model.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page = {};
['git-model.js', 'patch-model.js'].forEach(name => vm.runInThisContext(`(function (module, window) {${fs.readFileSync(path.join(__dirname, name), 'utf8')}\n})`)({ exports: {} }, page));
const { readPatch, fileOfRow, marksOf } = page.CodeStudioPatchModel;
const read = (lines, options) => readPatch(lines.join('\n') + '\n', options);
const plain = value => JSON.parse(JSON.stringify(value));

test('lines with their numbers, what is left out between them, and the changes', () => {
    const patch = read([
        'diff --git a/src/orbit.go b/src/orbit.go', 'index 1..2 100644', '--- a/src/orbit.go', '+++ b/src/orbit.go',
        '@@ -13,4 +13,5 @@ func Period(r float64) float64 {', ' a', '-old', '--- old', '+new', '+++ new', '+more', ' b', '@@ -30,2 +31,1 @@', ' c', '-d'
    ]);
    assert.deepEqual(plain(patch.rows.map(({ kind, tone, a, b, count, text }) => [kind, tone, a, b, count, text].filter(item => item !== undefined))), [
        ['file', 'src/orbit.go'], ['skip', 12, 'func Period(r float64) float64 {'],
        ['line', '', 13, 13, 'a'], ['line', 'del', 14, 0, 'old'], ['line', 'del', 15, 0, '-- old'], ['line', 'add', 0, 14, 'new'], ['line', 'add', 0, 15, '++ new'], ['line', 'add', 0, 16, 'more'], ['line', '', 16, 17, 'b'],
        ['skip', 13, ''], ['line', '', 30, 31, 'c'], ['line', 'del', 31, 0, 'd']
    ]);
    assert.deepEqual([patch.added, patch.removed, patch.most, patch.files[0].row, patch.files[0].end], [3, 3, 31, 0, 12]);
    assert.deepEqual(plain(patch.rows[3].change), { from: 3, middle: 5, to: 8 });
    assert.equal(patch.rows[3].change, patch.rows[7].change);
    assert.notEqual(patch.rows[3].part, patch.rows[11].part);
    assert.deepEqual(marksOf(patch).map(({ tone, b0, b1 }) => [tone, b0, b1]), [['del', 3, 5], ['add', 5, 8], ['del', 11, 12]]);
});

test('every file says what it is, also without a line that has changed', () => {
    const patch = read([
        'diff --git a/run.sh b/run.sh', 'old mode 100644', 'new mode 100755',
        'diff --git a/logo.png b/logo.png', 'index 1..2 100644', 'Binary files a/logo.png and b/logo.png differ',
        'diff --git a/old name.go b/new name.go', 'similarity index 100%', 'rename from old name.go', 'rename to new name.go',
        'diff --git a/empty.txt b/empty.txt', 'new file mode 100644', 'index 0..0',
        'diff --git "a/\\303\\274.md" "b/\\303\\274.md"', 'deleted file mode 100644', 'index 1..0', '--- "a/\\303\\274.md"', '+++ /dev/null', '@@ -1,2 +0,0 @@', '-x', '-y', '\\ No newline at end of file',
        'diff --git a/tool.py b/bin/tool.py', 'old mode 100644', 'new mode 100755', 'similarity index 90%', 'rename from tool.py', 'rename to bin/tool.py', 'index 1..2', '--- a/tool.py', '+++ b/bin/tool.py', '@@ -1 +1 @@', '-1', '+2'
    ]);
    assert.deepEqual(plain(patch.files.map(({ path: name, from, status, added, removed }) => [name, from, status, added, removed])), [
        ['run.sh', '', '', 0, 0], ['logo.png', '', '', 0, 0], ['new name.go', 'old name.go', 'renamed', 0, 0], ['empty.txt', '', 'added', 0, 0], ['\u00fc.md', '', 'deleted', 0, 2], ['bin/tool.py', 'tool.py', 'renamed', 1, 1]
    ]);
    const notes = index => patch.rows.slice(patch.files[index].row, patch.files[index].end).filter(row => row.kind === 'note').map(row => row.note);
    assert.deepEqual([0, 1, 2, 3, 4, 5].map(notes), [['mode'], ['binary'], ['renamed'], ['empty'], ['no-end'], ['mode']]);
    assert.equal(patch.rows[patch.files[2].row].text, 'old name.go \u2192 new name.go');
    assert.equal(fileOfRow(patch, patch.files[4].row + 1).path, '\u00fc.md');
    assert.equal(fileOfRow(patch, 999).path, 'bin/tool.py');
});

test('a new file has nothing in front of it, and a patch that was cut off says so at its end', () => {
    const patch = read(['diff --git a/a.txt b/a.txt', 'new file mode 100644', '--- /dev/null', '+++ b/a.txt', '@@ -0,0 +1,3 @@', '+1', '+2'], { truncated: true });
    assert.deepEqual(plain(patch.rows.map(row => row.kind)), ['file', 'line', 'line', 'note']);
    assert.deepEqual([patch.rows[3].note, patch.files[0].cut, patch.files[0].status], ['cut', true, 'added']);
    assert.deepEqual(plain(readPatch('')), { files: [], rows: [], most: 0, added: 0, removed: 0 });
});
