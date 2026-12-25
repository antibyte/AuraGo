// Run: node --test ui/js/desktop/apps/code-studio/csv-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const mod = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, 'csv-model.js'), 'utf8'))(mod);
const M = mod.exports;

function read(text, separator = M.detectSeparator(text, 'a.csv')) {
    const reader = M.createReader(text, separator);
    assert.equal(reader.read(), true);
    return reader.table();
}
const rows = table => Array.from({ length: table.count }, (_, row) => M.cellsOf(table, row));

test('sorting in slices gives the same order as sorting at once', () => {
    const rows = Array.from({ length: 30000 }, (_, index) => `${(index * 7919) % 5000},w${(index * 31) % 977}`);
    const reader = M.createReader('n,w\n' + rows.join('\n'), ',');
    reader.read();
    const table = reader.table();
    for (const [column, direction] of [[0, 1], [0, -1], [1, 1]]) {
        const sorter = M.createSorter(table, 1, column, direction, 'en');
        let clock = 0, slices = 0;
        while (!sorter.read(() => (clock += 1), clock + 3)) slices += 1;
        const order = Array.from(sorter.order());
        const value = row => (column ? Number(M.cellOf(table, row, 1).slice(1)) : Number(M.cellOf(table, row, 0))) * direction;
        assert.ok(slices > 5);
        assert.equal(new Set(order).size, 30000);
        assert.ok(order.every((row, index) => !index || value(order[index - 1]) < value(row) || (value(order[index - 1]) === value(row) && order[index - 1] < row)));
    }
});

test('rows and cells, with quotes, line breaks in cells and Windows line ends', () => {
    const table = read('name,note\r\n"Orbit, big","say ""hi"""\r\n"two\r\nlines",x\r\n,\r\n');
    assert.deepEqual(rows(table), [['name', 'note'], ['Orbit, big', 'say "hi"'], ['two\r\nlines', 'x'], ['', '']]);
    assert.deepEqual([...table.lines.subarray(0, table.count)], [0, 1, 2, 4]);
    assert.equal(table.columns, 2);
    assert.equal(M.rowOfLine(table, 3), 2, 'the second line of a cell belongs to its row');
    assert.equal(M.rowOfLine(table, 99), 3);
    assert.deepEqual(rows(read('')), []);
    assert.deepEqual(rows(read('one')), [['one']]);
    assert.deepEqual(rows(read('a,b\n\nc,d\n')), [['a', 'b'], [''], ['c', 'd']], 'an empty line stays, so that the numbers are right');
});

test('a quote in the middle of a cell is an ordinary letter', () => {
    assert.deepEqual(rows(read('size,name\n5" disk,x\n"a"b,c\n', ',')), [['size', 'name'], ['5" disk', 'x'], ['ab', 'c']]);
});

test('a quote that never ends does not swallow the rest of the file', () => {
    const table = read('a,b\n1,2\n"open,3\n4,5\n6,7\n', ',');
    assert.equal(table.brokenLine, 2);
    assert.deepEqual(rows(table), [['a', 'b'], ['1', '2'], ['"open', '3'], ['4', '5'], ['6', '7']]);
    assert.equal(read('a,"b"\n1,2\n').brokenLine, -1);
});

test('the separator is found', () => {
    assert.equal(M.detectSeparator('a;b;c\n1,5;2,5;3\n4,5;1,0;7\n', 'x.csv'), ';');
    assert.equal(M.detectSeparator('a,b\n1,2\n', 'x.csv'), ',');
    assert.equal(M.detectSeparator('a|b|c\n1|2|3\n', 'x.csv'), '|');
    assert.equal(M.detectSeparator('a\tb\n1\t2\n', 'x.csv'), '\t');
    assert.equal(M.detectSeparator('Lisbon, Portugal\tx\n', 'x.tsv'), '\t');
    assert.equal(M.detectSeparator('one\ntwo\n', 'x.csv'), ',');
    const table = read('sep=;\na;b\n1;2\n');
    assert.equal(table.separator, ';');
    assert.equal(M.firstRow(table), 1);
    assert.equal(M.firstRow(read('a,b\n1,2')), 0);
});

test('names of columns are told from values', () => {
    assert.ok(M.hasHeader(read('id,height\nORB-1,408\nORB-2,35786\n')));
    assert.ok(M.hasHeader(read('city,land\nParis,France\nRome,Italy\n')));
    assert.ok(!M.hasHeader(read('1,2\n3,4\n')));
    assert.ok(!M.hasHeader(read('a,\n1,2\n')), 'a name is missing');
    assert.ok(!M.hasHeader(read('a,a\n1,2\n')), 'two are the same');
    assert.ok(!M.hasHeader(read('only,row\n')));
});

test('numbers in the German and the English way', () => {
    assert.deepEqual(['1,5', '1.234,56', '1.5', '1,234.56', '-3', '12 %', '\u20ac 5', '1e3', '2024-12-01', 'ORB-1', '', '1.2.3'].map(M.decimalSign), [',', ',', '.', '.', '.', '.', '.', '.', '', '', '', '']);
    assert.equal(M.numberOf('1.234,56', ','), 1234.56);
    assert.equal(M.numberOf('1,234.56', '.'), 1234.56);
    assert.equal(M.numberOf('1.234', ','), 1234);
    assert.deepEqual(M.columnKind(['1,5', '2.000', '', '7']), { number: true, sign: ',' });
    assert.deepEqual(M.columnKind(['a', '1', '2']), { number: false, sign: '.' });
});

test('sorting: numbers as numbers, words by the language, empty cells last, equal rows in their order', () => {
    const table = read('n,w\n10,b\n9,\u00e4\n,a\n9,z\nx,Z10\n1,z2\n2,q\n3,q\n4,q\n5,q\n');
    const order = (column, direction) => [...M.sortRows(table, 1, column, direction, 'de')].map(row => M.cellOf(table, row, column));
    assert.deepEqual(order(0, 1), ['1', '2', '3', '4', '5', '9', '9', '10', 'x', '']);
    assert.deepEqual(order(0, -1), ['10', '9', '9', '5', '4', '3', '2', '1', 'x', '']);
    assert.deepEqual(order(1, 1), ['a', '\u00e4', 'b', 'q', 'q', 'q', 'q', 'z', 'z2', 'Z10']);
    const same = [...M.sortRows(table, 1, 1, -1, 'de')].filter(row => M.cellOf(table, row, 1) === 'q');
    assert.deepEqual(same, [7, 8, 9, 10], 'also downwards');
});

test('a formula is a text and nothing else', () => {
    const table = read('cell\n=1+1\n"=HYPERLINK(""http://evil.example"",""x"")"\n@SUM(A1)\n+cmd|\' /C calc\'!A0\n', ',');
    assert.deepEqual(rows(table).slice(1).map(row => row[0]), ['=1+1', '=HYPERLINK("http://evil.example","x")', '@SUM(A1)', "+cmd|' /C calc'!A0"]);
});

test('a long file is read in slices and is the same afterwards', () => {
    let text = 'id;name;note\n';
    for (let i = 0; i < 60000; i += 1) text += `${i};"name ${i}";${i % 7 ? 'x' : '"two\nlines"'}\n`;
    const whole = read(text, ';');
    const reader = M.createReader(text, ';');
    let slices = 1;
    while (!reader.read(() => 1, 0)) slices += 1;
    assert.ok(slices > 2, slices + ' slices');
    const table = reader.table();
    assert.equal(table.count, whole.count);
    assert.equal(table.count, 60001);
    assert.deepEqual(M.cellsOf(table, 59999), ['59998', 'name 59998', 'x']);
    assert.deepEqual([...table.lines.subarray(59990, 60001)], [...whole.lines.subarray(59990, 60001)]);
});

test('columns have a width, a kind and a name', () => {
    const table = read('id,height,text\nA,1,' + 'x'.repeat(40) + '\nB,22,y\n');
    assert.deepEqual(M.lookAtColumns(table, 1).map(column => [column.number, column.letters]), [[false, 1], [true, 2], [false, 40]]);
    // One long cell among many does not make its column wide.
    const long = read('text\n' + 'x'.repeat(400) + '\n' + 'yy\n'.repeat(60));
    assert.equal(M.lookAtColumns(long, 1)[0].letters, 2);
    assert.deepEqual([0, 25, 26, 701, 702].map(M.columnName), ['A', 'Z', 'AA', 'ZZ', 'AAA']);
});
