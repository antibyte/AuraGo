const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'search-model.js'), 'utf8'), { module: mod, window: {} });
const S = mod.exports;
const same = (actual, expected, message) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message);
const drawn = parts => parts.map(part => (part.hit ? `[${part.text}]` : part.text)).join('');

test('every hit of a line is found, empty matches do not hang', () => {
    same(S.hitRanges('store := store.Open()', /store/g), [[0, 5], [9, 14]]);
    same(S.hitRanges('abc', /x*/g), []);
    same(S.hitRanges('abc', null), []);
    const regex = /b/g;
    S.hitRanges('b', regex);
    assert.equal(regex.lastIndex, 0, 'the expression can be used again');
});

test('a line is cut around its first hit', () => {
    const line = '\t\tlogger.Error("cannot open the store because it is locked", "path", store.Path)';
    const cut = room => drawn(S.snippet(line, S.hitRanges(line, /store/g), room));
    assert.equal(cut(35), 'logger.Error("cannot open the [store] because it is locked", "path", [store].Path)');
    assert.equal(cut(30), '\u2026open the [store] because it is locked", "path", [store].Path)');
    assert.equal(drawn(S.snippet('   plain', [], 5)), 'plain', 'a line without a mark loses only its indentation');
    assert.equal(drawn(S.snippet('    x', [[0, 5]], 5)), '[    x]', 'a hit in the indentation stays');
    assert.equal(drawn(S.snippet('a'.repeat(50) + 'HIT', [[50, 53]], 40)), '\u2026' + 'a'.repeat(36) + '[HIT]');
    assert.equal(S.shortLead('one two three ', 9, 30, 16), '\u2026ree ');
    assert.equal(S.shortLead('one two three ', 5, 0, 16), '\u2026two three ', 'nothing behind the hit: more in front of it');
    const long = 'x'.repeat(5000);
    assert.equal(drawn(S.snippet(long, [[0, 5000]], 10)).length, 402, 'an endless line is not drawn in full');
});

test('patterns become requests the server can answer', () => {
    const plan = (include, exclude, scope = '/workspace') => S.searchRequests({ scope, include, exclude });
    assert.equal(plan('a,b,c,d,e,f,g,h').partial, false);
    assert.equal(plan('a,b,c,d,e,f,g,h,i').partial, true);
    same(plan('', '').requests, [{ path: '/workspace', include: '', exclude: '' }]);
    same(plan('*.ts, *.tsx', 'dist/').requests, [{ path: '/workspace', include: '*.ts', exclude: 'dist' }, { path: '/workspace', include: '*.tsx', exclude: 'dist' }]);
    same(plan('web/src/*.ts', '', '/workspace/app').requests, [{ path: '/workspace/app/web/src', include: '*.ts', exclude: '' }]);
    same(plan('web/', '').requests, [{ path: '/workspace/web', include: '', exclude: '' }]);
    same(plan('./web/**/*.ts', '').requests, [{ path: '/workspace/web', include: '*.ts', exclude: '' }]);
    const { keeps } = plan('', 'vendor, *.min.js, web/dist');
    same(['/workspace/a.js', '/workspace/x/vendor/a.go', '/workspace/a.min.js', '/workspace/web/dist/a.js', '/workspace/dist/a.js', '/workspace/vendors/a'].map(keeps), [true, false, false, false, true, true]);
    const limited = plan('*.go, web/*.ts', 'vendor');
    same(['/workspace/a.go', '/workspace/x/a.go', '/workspace/vendor/a.go', '/workspace/web/a.ts', '/workspace/a.ts'].map(limited.covers), [true, true, false, true, false]);
    same(S.mergeResults([[{ path: 'a', line: 1 }], [{ path: 'a', line: 1 }, { path: 'a', line: 2 }]]), [{ path: 'a', line: 1 }, { path: 'a', line: 2 }]);
});

test('typing asks only for something that can be searched', () => {
    assert.equal(S.worthSearching('a'), false);
    assert.equal(S.worthSearching(' a '), false);
    assert.equal(S.worthSearching('ab'), true);
    assert.equal(S.worthSearching('ab(', { regex: true }), false, 'an unfinished expression');
    assert.equal(S.worthSearching('ab|', { regex: true }), false, 'would find every line');
    assert.equal(S.worthSearching('ab(', {}), true);
});

test('results are grouped by file in the order they came', () => {
    const groups = S.groupByFile([{ path: 'b', line: 1 }, { path: 'a', line: 4 }, { path: 'b', line: 2 }]);
    same(groups.map(group => [group.path, group.items.length]), [['b', 2], ['a', 1]]);
});

test('only the rows near the window are drawn', () => {
    const rows = (offset, count = 5000) => S.visibleRows({ count, rowHeight: 24, offset, height: 480, margin: 2 });
    same(rows(0), { from: 0, to: 22 });
    same(rows(-2400), { from: 98, to: 122 });
    same(rows(-2400, 50), { from: 50, to: 50 }, 'the list lies above the window');
    same(rows(600), { from: 0, to: 0 }, 'the list lies below the window');
    same(S.visibleRows({ count: 0, rowHeight: 24, offset: 0, height: 100 }), { from: 0, to: 0 });
});

test('the keyboard walks through a list and out of it', () => {
    assert.equal(S.nextRow('ArrowUp', 0, 10, 5), -1);
    assert.equal(S.nextRow('ArrowDown', 9, 10, 5), 10);
    assert.equal(S.nextRow('PageDown', 7, 10, 5), 9);
    assert.equal(S.nextRow('PageUp', 3, 10, 5), 0);
    assert.equal(S.nextRow('End', 3, 10, 5), 9);
    assert.equal(S.nextRow('a', 3, 10, 5), null);
});
