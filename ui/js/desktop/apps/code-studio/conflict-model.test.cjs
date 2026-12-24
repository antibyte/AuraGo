'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'conflict-model.js'), 'utf8')}\n})`)(mod);
const { conflictBlocks, conflictCuts, looksLikeMark, refName } = mod.exports;

const cut = (lines, keep) => {
    const [block] = conflictBlocks(lines);
    const gone = conflictCuts(block, keep);
    return lines.filter((_line, index) => !gone.some(([from, to]) => index >= from && index < to));
};

test('a conflict of two sides', () => {
    const lines = ['a', '<<<<<<< HEAD', 'one', 'two', '=======', 'three', '>>>>>>> feature/orbits', 'z'];
    assert.deepEqual(conflictBlocks(lines), [{
        size: 7, start: 1, common: -1, middle: 4, end: 6,
        ours: { from: 2, to: 4, name: 'HEAD' }, base: null, theirs: { from: 5, to: 6, name: 'feature/orbits' }
    }]);
    assert.deepEqual(cut(lines, 'ours'), ['a', 'one', 'two', 'z']);
    assert.deepEqual(cut(lines, 'theirs'), ['a', 'three', 'z']);
    assert.deepEqual(cut(lines, 'both'), ['a', 'one', 'two', 'three', 'z']);
});

test('the common version is never kept', () => {
    const lines = ['<<<<<<< ours', 'one', '||||||| 1234567', 'old', '=======', 'two', '>>>>>>> theirs'];
    const [block] = conflictBlocks(lines);
    assert.deepEqual(block.base, { from: 3, to: 4, name: '1234567' });
    assert.deepEqual(cut(lines, 'both'), ['one', 'two']);
    assert.deepEqual(cut(lines, 'ours'), ['one']);
    assert.deepEqual(cut(lines, 'theirs'), ['two']);
});

test('conflicts inside of the common version have longer marks and are a part of it', () => {
    const lines = ['<<<<<<< ours', 'one', '||||||| merged', '<<<<<<<<< x', 'p', '=========', 'q', '>>>>>>>>> y', '=======', 'two', '>>>>>>> theirs'];
    const blocks = conflictBlocks(lines);
    assert.equal(blocks.length, 1);
    assert.deepEqual(blocks[0].base, { from: 3, to: 8, name: 'merged' });
    assert.deepEqual(cut(lines, 'both'), ['one', 'two']);
});

test('an empty side leaves nothing, and cuts never touch each other', () => {
    const lines = ['a', '<<<<<<< HEAD', '=======', 'three', '>>>>>>> b'];
    const [block] = conflictBlocks(lines);
    assert.deepEqual(conflictCuts(block, 'ours'), [[1, 5]]);
    assert.deepEqual(conflictCuts(block, 'both'), [[1, 3], [4, 5]]);
    assert.deepEqual(cut(lines, 'ours'), ['a']);
});

test('what is no conflict', () => {
    assert.deepEqual(conflictBlocks(['Title', '=======', 'text']), []);
    assert.deepEqual(conflictBlocks(['<<<<<<< HEAD', 'a', '>>>>>>> b']), []);
    assert.deepEqual(conflictBlocks(['<<<<<<< HEAD', 'a', '=======', 'b']), []);
    assert.deepEqual(conflictBlocks(['  <<<<<<< HEAD', 'a', '=======', 'b', '>>>>>>> c']), []);
    assert.deepEqual(conflictBlocks(['<<<<<<<HEAD', 'a', '=======', 'b', '>>>>>>> c']), []);
    assert.deepEqual(conflictBlocks(['<<<<<<', 'a', '======', 'b', '>>>>>>']), []);
});

test('a start that was never finished gives way to the next one', () => {
    const blocks = conflictBlocks(['<<<<<<< HEAD', 'a', '<<<<<<< HEAD', 'b', '=======', 'c', '>>>>>>> x', '<<<<<<< HEAD', '=======', '>>>>>>> y']);
    assert.deepEqual(blocks.map(block => [block.start, block.end]), [[2, 6], [7, 9]]);
});

test('line ends of Windows, longer marks and marks without a name', () => {
    const [block] = conflictBlocks(['<<<<<<<<<< HEAD\r', 'a\r', '==========\r', 'b\r', '>>>>>>>>>>\r']);
    assert.equal(block.size, 10);
    assert.equal(block.ours.name, 'HEAD');
    assert.equal(block.theirs.name, '');
});

test('which lines can change a conflict', () => {
    ['<<<<<<< HEAD', '=======', '||||||| base', '>>>>>>> b', '>>>>>>>'].forEach(line => assert.ok(looksLikeMark(line), line));
    ['', 'a', '======', '<<<<<<<HEAD', ' =======', '======= a = b'.slice(1)].forEach(line => assert.ok(!looksLikeMark(line), line));
});

test('names for buttons', () => {
    assert.equal(refName('refs/heads/main'), 'main');
    assert.equal(refName('a1b2c3d (Secure the store)'), 'Secure the store');
    assert.equal(refName('a1b2c3d4... Secure the store'), 'Secure the store');
    assert.equal(refName('0123456789012345678901234567890123456789'), '0123456');
    assert.equal(refName('Updated upstream'), 'Updated upstream');
    assert.equal(refName('feature/orbits'), 'feature/orbits');
    assert.equal(refName(''), '');
});

test('20,000 lines are read in a moment', () => {
    const lines = Array.from({ length: 20000 }, (_, index) => `\tline ${index}`);
    const started = performance.now();
    assert.deepEqual(conflictBlocks(lines), []);
    assert.ok(performance.now() - started < 60);
});

test('what Git writes: merge, diff3, zdiff3 and a rebase', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'csd2B-conflict-'));
    const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_EDITOR: 'true' };
    ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'].forEach(name => delete env[name]);
    const git = (...args) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd: folder, env, encoding: 'utf8', stdio: 'pipe' });
    const fails = (...args) => assert.throws(() => git(...args));
    const file = path.join(folder, 'a.txt');
    const read = () => fs.readFileSync(file, 'utf8').split('\n');
    try {
        git('init', '-q', '-b', 'main');
        fs.writeFileSync(file, 'one\ntwo\nthree\nfour\n');
        git('add', '.');
        git('commit', '-qm', 'Start');
        git('switch', '-qc', 'feature/orbits');
        fs.writeFileSync(file, 'one\nTWO by feature\nthree\nfour\n');
        git('commit', '-qam', 'Feature work');
        git('switch', '-q', 'main');
        fs.writeFileSync(file, 'one\nTWO by main\nthree\nfour\n');
        git('commit', '-qam', 'Main work');
        for (const style of ['merge', 'diff3', 'zdiff3']) {
            fails('-c', `merge.conflictStyle=${style}`, 'merge', 'feature/orbits');
            const lines = read();
            const blocks = conflictBlocks(lines);
            assert.equal(blocks.length, 1, style);
            assert.equal(blocks[0].ours.name, 'HEAD');
            assert.equal(blocks[0].theirs.name, 'feature/orbits');
            assert.equal(!!blocks[0].base, style !== 'merge');
            assert.equal(cut(lines, 'ours').join('\n'), 'one\nTWO by main\nthree\nfour\n');
            assert.equal(cut(lines, 'theirs').join('\n'), 'one\nTWO by feature\nthree\nfour\n');
            git('merge', '--abort');
        }
        git('switch', '-q', 'feature/orbits');
        fails('rebase', 'main');
        const [block] = conflictBlocks(read());
        assert.equal(refName(block.theirs.name), 'Feature work');
        assert.equal(cut(read(), 'theirs').join('\n'), 'one\nTWO by feature\nthree\nfour\n');
        git('rebase', '--abort');
    } finally {
        fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
});
