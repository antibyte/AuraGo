// Run: node --test ui/js/desktop/apps/code-studio/change-git.test.cjs
// Stages single changes in a real repository in a temporary folder, with the commands of the server (codeStudioGitStageContent),
// and lets Git say what is in the index then.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { test, before, after } = require('node:test');
const { Chunk, diff } = require('@codemirror/merge');
const { Text } = require('@codemirror/state');

const load = name => {
    const mod = { exports: {} };
    vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, name), 'utf8')}\n})`)(mod);
    return mod.exports;
};
const M = load('change-model.js');
const DOC = load('document-model.js');
const Change = diff('a', 'b')[0].constructor;
const config = { override: (a, b) => M.changeRanges(a, b, { refine: (x, y) => diff(x, y, { scanLimit: 500 }) }).map(range => new Change(...range)) };

const has = spawnSync('git', ['--version']).status === 0;
let root = '';
const env = () => ({ ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(root, 'no-config'), GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' });
function git(args, input) {
    const { status, stdout, stderr } = spawnSync('git', ['-c', 'core.autocrlf=false', ...args], { cwd: path.join(root, 'repo'), env: env(), input });
    assert.equal(status, 0, `git ${args.join(' ')}: ${stderr}`);
    return stdout;
}

before(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'code-studio-changes-'));
    fs.mkdirSync(path.join(root, 'repo'));
    if (has) git(['init', '-q']);
});
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

const FILE = 'dir with "quotes"/ä file.txt'.replace(/"/g, process.platform === 'win32' ? '' : '"');
const quoted = name => [...Buffer.from(name)].map(code => (code === 34 || code === 92 ? '\\' + String.fromCharCode(code) : code < 32 || code > 126 ? '\\' + code.toString(8).padStart(3, '0') : String.fromCharCode(code))).join('');
const indexed = () => git(['cat-file', 'blob', ':' + FILE]);
const headed = () => git(['cat-file', 'blob', 'HEAD:' + FILE]);

function stageText(text) {
    const [mode, blob] = git(['ls-files', '-s', '-z', '--', FILE]).toString().split(' ');
    const next = git(['hash-object', '-w', '--no-filters', '--stdin'], Buffer.from(text)).toString().trim();
    if (next === blob) return;
    git(['apply', '--cached', '--whitespace=nowarn', '-'], `diff --git "a/${quoted(FILE)}" "b/${quoted(FILE)}"\nindex ${blob}..${next} ${mode}\nGIT binary patch\nliteral 0\nHcmV?d00001\n\n`);
}

function begin(head, disk, index) {
    fs.mkdirSync(path.join(root, 'repo', path.dirname(FILE)), { recursive: true });
    const write = text => fs.writeFileSync(path.join(root, 'repo', FILE), text);
    write(head);
    git(['add', '-A']);
    git(['commit', '-q', '--allow-empty', '-m', 'x']);
    if (index !== undefined) {
        write(index);
        git(['add', '-A']);
    }
    write(disk);
}

// What the editor does: the text of the disk in the editor, HEAD and index as Git has them.
function changesNow(disk) {
    const file = DOC.splitDiskText(disk);
    const [headRaw, indexRaw] = [headed().toString(), indexed().toString()];
    const docOf = text => Text.of(text.replace(/\r\n/g, '\n').split('\n'));
    const [head, index, buffer] = [docOf(headRaw), docOf(indexRaw), docOf(file.text)];
    const hunks = (a, b) => Chunk.build(a, b, config).map(chunk => M.hunkOfChunk(chunk, a, b)).filter(Boolean);
    const text = (doc, from, to) => Array.from({ length: to - from }, (_, line) => doc.line(from + line + 1).text + '\n').join('');
    const list = M.changesOf({
        head: hunks(head, buffer), index: headRaw === indexRaw ? null : hunks(index, buffer), lines: buffer.lines,
        sameText: (a0, a1, i0, i1) => text(head, a0, a1) === text(index, i0, i1)
    });
    return {
        list,
        stage: number => stageText(M.composeStage({ indexRaw, bufferText: file.text, change: list[number], fallback: file.eol })),
        unstage: number => stageText(M.composeUnstage({ indexRaw, headRaw, change: list[number] }))
    };
}

// The lines of git diff without its head, with every line end shown.
const patch = (...args) => git(['diff', '-U0', '--no-color', ...args, '--', FILE]).toString().split('\n').slice(4).filter(line => line && !line.startsWith('@@')).map(line => line.replace(/\r/g, '~'));

const cases = {
    'line feeds': ['a\nb\nc\nd\n', 'a\nB\nc\nD\n', [['-b', '+B'], ['-d', '+D']]],
    'carriage returns': ['a\r\nb\r\nc\r\nd\r\n', 'a\r\nB\r\nc\r\nD\r\n', [['-b~', '+B~'], ['-d~', '+D~']]],
    'several kinds of line ends': ['a\r\nb\nc\r\nd\n', 'a\r\nB\nc\r\nd\nnew\r\n', [['-b', '+B'], ['+new~']]],
    'no break at the end, first and last line': ['a\nb\nc', 'A\nb\nC', [['-a', '+A'], ['-c', '\\ No newline at end of file', '+C', '\\ No newline at end of file']]],
    'only the break at the end came': ['a\nb', 'a\nb\n', [['-b', '\\ No newline at end of file', '+b']]],
    'only the break at the end went': ['a\nb\n', 'a\nb', [['-b', '+b', '\\ No newline at end of file']]],
    'one line apart': ['a\nb\nc\nd\ne\n', 'a\nb\nx\nc\nd\ny\ne\n', [['+x'], ['+y']]],
    'lines went': ['a\nb\nc\ndelta\ne\n', 'a\ndelta\n', [['-b', '-c'], ['-e']]],
    'an empty file gets lines': ['', 'a\nb\n', [['+a', '+b']]],
    'all lines went': ['a\nb\n', '', [['-a', '-b']]],
    'a mark for the byte order': ['\u{FEFF}a\r\nb\r\nc\r\n', '\u{FEFF}a\r\nb\r\nC\r\n', [['-c~', '+C~']]],
    'signs of every length': ['ä\n\u{1F680} b\nc\n', 'ä\n\u{1F680} B\nc\n\u{1D306}\n', [['-\u{1F680} b', '+\u{1F680} B'], ['+\u{1D306}']]]
};

for (const [name, [head, disk, wanted]] of Object.entries(cases)) {
    test(name, { skip: !has && 'Git is missing' }, () => {
        begin(head, disk);
        assert.equal(changesNow(disk).list.length, wanted.length);
        // Each change alone, and taken out again.
        wanted.forEach((lines, number) => {
            changesNow(disk).stage(number);
            assert.deepEqual(patch('--cached'), lines, 'change ' + number);
            const now = changesNow(disk).list;
            assert.deepEqual(now.map(change => change.state), wanted.map((_, index) => (index === number ? 'staged' : 'open')));
            changesNow(disk).unstage(number);
            assert.deepEqual(indexed(), headed());
        });
        // All of them, from the last to the first: nothing is left to stage, and the index has the bytes of the file.
        for (let number = wanted.length - 1; number >= 0; number -= 1) changesNow(disk).stage(number);
        assert.deepEqual(indexed(), Buffer.from(disk));
        assert.deepEqual(patch(), []);
        assert.equal(git(['status', '--porcelain']).toString().slice(0, 2), 'M ');
    });
}

test('a file whose index is ahead of HEAD and behind the editor', { skip: !has && 'Git is missing' }, () => {
    begin('a\nb\nc\nd\ne\nf\n', 'a\nB2\nc\nd\nE\nf\nnew\n', 'a\nB1\nc\nd\nE\nf\n');
    const { list, stage } = changesNow('a\nB2\nc\nd\nE\nf\nnew\n');
    assert.deepEqual(list.map(change => change.state), ['part', 'staged', 'open']);
    stage(0);
    assert.deepEqual(patch('--cached'), ['-b', '+B2', '-e', '+E']);
    assert.deepEqual(patch(), ['+new']);
    changesNow('a\nB2\nc\nd\nE\nf\nnew\n').unstage(1);
    assert.deepEqual(patch('--cached'), ['-b', '+B2']);
});
