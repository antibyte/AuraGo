'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const loaded = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'todo-model.js'), 'utf8'), { module: loaded });
const M = loaded.exports;
const json = value => JSON.parse(JSON.stringify(value));
const fold = text => String(text).toLowerCase();

const read = M.taskReader(M.STANDARD_TAGS);
const say = (file, line) => {
    const task = read('/workspace/' + file, line, 1);
    return task ? [task.tag, task.author, task.text].filter(Boolean).join('|') : null;
};

test('the tags come from what the user typed', () => {
    assert.deepEqual(json(M.readTags(undefined)), { tags: ['TODO', 'FIXME', 'HACK', 'XXX'], refused: [], text: 'TODO, FIXME, HACK, XXX' });
    assert.deepEqual(json(M.readTags('')).tags, ['TODO', 'FIXME', 'HACK', 'XXX'], 'an empty field means the standard');
    assert.deepEqual(json(M.readTags(' TODO;BUG  Später,TODO ')), { tags: ['TODO', 'BUG', 'Später'], refused: [], text: 'TODO, BUG, Später' });
    assert.deepEqual(json(M.readTags('TODO, .*, a|b, 1st, NOTE-1')), { tags: ['TODO', 'NOTE-1'], refused: ['.*', 'a|b', '1st'], text: 'TODO, NOTE-1' }, 'nothing that would change the expression of the search');
    assert.deepEqual(json(M.readTags('(')), { tags: ['TODO', 'FIXME', 'HACK', 'XXX'], refused: ['('], text: 'TODO, FIXME, HACK, XXX' });
    const many = M.readTags(Array.from({ length: 20 }, (_, i) => 'T' + i).join(','));
    assert.equal(many.tags.length, 12);
    assert.equal(many.refused.length, 8);
    assert.equal(M.taskQuery(['TODO', 'BUG']), 'TODO|BUG');
});

test('a task stands in a comment of its language', () => {
    const cases = [
        ['a.go', '// TODO(andi): support paging for large fleets', 'TODO|andi|support paging for large fleets'],
        ['a.go', '\t// FIXME: log encoder errors', 'FIXME|log encoder errors'],
        ['a.go', 'foo(); // see above. TODO: remove', 'TODO|remove'],
        ['a.go', 'foo(); // broken. TODO remove', 'TODO|remove'],
        ['a.ts', ' * TODO - split this file */', 'TODO|split this file'],
        ['a.cpp', '***TODO: there are 2 versions', 'TODO|there are 2 versions'],
        ['a.ts', '/* HACK */ run(); // later', 'HACK'],
        ['a.ts', 'x(); /** TODO (#123) name it */ y();', 'TODO|#123|name it'],
        ['a.tsx', '{/* XXX: too slow */}', 'XXX|too slow'],
        ['a.js', "fetch('https://a.b/c'); // TODO: retry", 'TODO|retry'],
        ['a.js', "say('// TODO: no', \"it's\"); // FIXME yes", 'FIXME|yes'],
        ['a.rs', "fn f<'a>(x: &str) {} // TODO: it's open", "TODO|it's open"],
        ['a.py', 'x = 1  # TODO use the real value', 'TODO|use the real value'],
        ['a.py', '    """TODO: say what it does"""', 'TODO|say what it does'],
        ['a.sh', 'echo "${x#TODO: no}" # TODO: yes', 'TODO|yes'],
        ['a.yml', 'name: x # FIXME(mia) wrong name', 'FIXME|mia|wrong name'],
        ['Dockerfile', '# TODO: smaller image', 'TODO|smaller image'],
        ['Dockerfile.dev', '# TODO: smaller image', 'TODO|smaller image'],
        ['Makefile', '\t# TODO: smaller image', 'TODO|smaller image'],
        ['a.sql', 'select 1; -- TODO: all of them', 'TODO|all of them'],
        ['a.html', "<p>don't</p> <!-- TODO: it's a picture -->", "TODO|it's a picture"],
        ['a.html', '<a href="https://x.y/z">x</a> // TODO: no link', 'TODO|no link'],
        ['a.css', 'a { b: c } /* TODO: tokens */', 'TODO|tokens'],
        ['a.bas', "PRINT 1 ' TODO: a BASIC comment", 'TODO|a BASIC comment'],
        ['a.bas', 'REM TODO: a BASIC comment', 'TODO|a BASIC comment'],
        ['a.bat', ':: TODO: a comment', 'TODO|a comment'],
        ['a.lua', '-- TODO: a comment', 'TODO|a comment'],
        ['a.clj', ';; TODO a comment', 'TODO|a comment'],
        ['a.tex', '\\alpha % TODO a comment', 'TODO|a comment'],
        ['a.unknown', '# TODO: nobody knows this file', 'TODO|nobody knows this file'],
        ['a.unknown', 'x -- TODO: nobody knows this file', 'TODO|nobody knows this file'],
        ['a.go', '// TODO "x" is broken', 'TODO|"x" is broken'],
        ['a.go', '// TODO', 'TODO'],
        ['a.go', '// @TODO: with a sign', 'TODO|with a sign'],
        ['a.go', '// [ ] TODO: a box', 'TODO|a box']
    ];
    for (const [file, line, wanted] of cases) assert.equal(say(file, line), wanted, `${file}: ${line}`);
});

test('a line inside of a longer comment and one of a text have no sign', () => {
    assert.equal(say('a.go', '   TODO: write this down'), 'TODO|write this down');
    assert.equal(say('a.py', '    FIXME(mia): tell the truth here'), 'FIXME|mia|tell the truth here');
    assert.equal(say('a.md', '- TODO: write the docs'), 'TODO|write the docs');
    assert.equal(say('a.md', '- [ ] TODO write the docs'), 'TODO|write the docs');
    assert.equal(say('a.md', '**TODO:** write the docs'), 'TODO|write the docs');
    assert.equal(say('a.md', '> TODO: write the docs'), 'TODO|write the docs');
    assert.equal(say('a.md', 'x <!-- TODO add a picture -->'), 'TODO|add a picture');
    assert.equal(say('README', 'TODO: write the docs'), 'TODO|write the docs');
});

test('what only has the name of a tag is no task', () => {
    const cases = [
        ['a.go', 'const TODO = 5;'], ['a.go', 'grep("TODO|FIXME")'], ['a.go', '// TODOS: many'], ['a.go', '// MYTODO: x'], ['a.go', 'TODO_LIST = []'], ['a.go', '// TODO-list: x'],
        ['a.go', '// the TODO list is long'], ['a.go', '// TODO, FIXME and XXX are tags'], ['a.go', '// TODO|FIXME'], ['a.js', "    TODO: 'warning',"], ['a.js', '    TODO: someValue,'],
        ['a.go', 'url := "https://TODO: x"'], ['a.json', '"TODO": "x"'], ['a.yml', 'TODO: a key of the file'], ['a.md', '- [x] TODO: done'], ['a.go', '// [x] TODO: done'], ['a.md', '## TODO'], ['a.md', '`TODO: x`'],
        ['a.md', 'The TODO: sign marks a task'], ['a.md', 'TODO list for the release'], ['a.go', ''], ['a.go', null], ['a.py', 'x = """TODO: a value"""'], ['a.sh', 'echo $#TODO: x']
    ];
    for (const [file, line] of cases) assert.equal(say(file, line), null, `${file}: ${line}`);
});

test('a task knows its column, and the code before it when it says nothing', () => {
    const task = read('/workspace/a.go', '\tfoo(x) // TODO', 7);
    assert.deepEqual(json(task), { path: '/workspace/a.go', line: 7, column: 12, tag: 'TODO', author: '', text: '', code: 'foo(x)', preview: '\tfoo(x) // TODO' });
    assert.equal('\tfoo(x) // TODO'.slice(task.column - 1), 'TODO');
    assert.equal(read('/workspace/a.go', '// a. TODO: x', 1).column, 7);
    assert.equal(read('/workspace/a.md', '- **TODO:** x', 1).column, 5);
    assert.equal(read('/workspace/a.go', '// TODO: ' + 'x'.repeat(5000), 1).text.length, 300);
});

const hit = (file, line, preview = '// TODO: x' + line) => ({ path: '/workspace/' + file, line, preview });
const places = list => json(list).flatMap(file => file.tasks.map(task => `${task.path.slice(11)}:${task.line}`));

test('the list is grouped by file, files before the folders beside them', () => {
    const list = M.readList([hit('b/x10.go', 3), hit('b/x9.go', 9), hit('b/x9.go', 2), hit('b/x9.go', 2), hit('b/a/y.go', 1), hit('z.go', 1), hit('c.go', 2, 'const TODO = 1'), null], read);
    assert.deepEqual(places(list), ['z.go:1', 'b/x9.go:2', 'b/x9.go:9', 'b/x10.go:3', 'b/a/y.go:1']);
    assert.equal(M.countTasks(list), 5);
    assert.deepEqual(json(M.readList(undefined, read)), []);
});

test('one file, a folder or a moved entry changes only its own part', () => {
    const list = M.readList([hit('a.go', 1), hit('b/x.go', 2), hit('b/y.go', 3), hit('bb.go', 4)], read);
    assert.deepEqual(places(M.replacePaths(list, ['/workspace/b/x.go'], M.readList([hit('b/x.go', 5), hit('b/x.go', 6)], read))), ['a.go:1', 'bb.go:4', 'b/x.go:5', 'b/x.go:6', 'b/y.go:3']);
    assert.deepEqual(places(M.replacePaths(list, ['/workspace/b/x.go'], [])), ['a.go:1', 'bb.go:4', 'b/y.go:3']);
    assert.deepEqual(places(M.replacePaths(list, ['/workspace/b'], [])), ['a.go:1', 'bb.go:4'], 'a folder takes its files along, its neighbour stays');
    assert.deepEqual(places(M.movePath(list, '/workspace/b', '/workspace/a')), ['a.go:1', 'bb.go:4', 'a/x.go:2', 'a/y.go:3']);
    assert.equal(M.movePath(list, '/workspace/none', '/workspace/a'), list);
    assert.equal(M.isForeign('/workspace/web/node_modules/a/b.js'), true);
    assert.equal(M.isForeign('/workspace/node_modules.go'), false);
});

test('words and switched off tags leave what fits, and the counts tell what the words found', () => {
    const list = M.readList([hit('store.go', 1, '// TODO(andi): paging'), hit('store.go', 2, '// FIXME: paging, too'), hit('main.go', 3, '// TODO: start')], read);
    const find = (words, hidden = []) => {
        const { files, counts, shown } = M.findTasks(list, { words, hidden: new Set(hidden), fold });
        return [places(files), Object.fromEntries(counts), shown];
    };
    assert.deepEqual(find([]), [['main.go:3', 'store.go:1', 'store.go:2'], { TODO: 2, FIXME: 1 }, 3]);
    assert.deepEqual(find(['paging']), [['store.go:1', 'store.go:2'], { TODO: 1, FIXME: 1 }, 2]);
    assert.deepEqual(find(['paging', 'andi']), [['store.go:1'], { TODO: 1 }, 1]);
    assert.deepEqual(find(['main.go']), [['main.go:3'], { TODO: 1 }, 1]);
    assert.deepEqual(find([], ['TODO']), [['store.go:2'], { TODO: 2, FIXME: 1 }, 1]);
    assert.deepEqual(json(M.markWords('Paging of pages', ['pag', 'of'], fold)), [{ text: 'Pag', hit: true }, { text: 'ing ', hit: false }, { text: 'of', hit: true }, { text: ' ', hit: false }, { text: 'pag', hit: true }, { text: 'es', hit: false }]);
    assert.deepEqual(json(M.markWords('', ['a'], fold)), []);
});

test('two thousand tasks are filtered within a frame', () => {
    const list = M.readList(Array.from({ length: 2000 }, (_, i) => hit(`src/part${i % 20}/file${i % 400}.go`, i + 1, `\t// TODO(andi): number ${i} of the long list of things to do`)), read);
    assert.equal(list.length, 400);
    // The best of some tries: a busy computer makes single ones longer.
    const times = Array.from({ length: 8 }, () => {
        const from = performance.now();
        assert.ok(M.findTasks(list, { words: ['number', '19'], fold }).shown > 0);
        return performance.now() - from;
    });
    assert.ok(Math.min(...times) < 16, `${times.map(Math.round)} ms`);
});

test('the start page begins with the files used last and leaves out what says nothing', () => {
    const list = M.readList([hit('a.go', 1), hit('b.go', 7), hit('b.go', 8, '// TODO'), hit('b.go', 9), hit('c.go', 2)], read);
    assert.deepEqual(json(M.recentTasks(list, ['/workspace/c.go', '/workspace/b.go'])).map(task => `${task.path.slice(11)}:${task.line}`), ['c.go:2', 'b.go:7', 'b.go:9', 'a.go:1']);
    assert.equal(M.recentTasks(list, undefined).length, 4);
});

test('stepping goes on from where the cursor is', () => {
    const list = M.readList([hit('a.go', 1), hit('b.go', 7), hit('b.go', 9), hit('d.go', 2)], read);
    const go = (place, step) => {
        const task = M.nextTask(list, place && { path: '/workspace/' + place[0], line: place[1] }, step);
        return task && `${task.path.slice(11)}:${task.line}`;
    };
    assert.equal(go(['b.go', 7], 1), 'b.go:9');
    assert.equal(go(['b.go', 8], -1), 'b.go:7');
    assert.equal(go(['c.go', 8], 1), 'd.go:2');
    assert.equal(go(['c.go', 8], -1), 'b.go:9');
    assert.equal(go(['d.go', 2], 1), 'a.go:1');
    assert.equal(go(['a.go', 1], -1), 'd.go:2');
    assert.equal(go(null, 1), 'a.go:1');
    assert.equal(go(null, -1), 'd.go:2');
    assert.equal(M.nextTask([], null, 1), null);
});

test('a task is found again after something was typed above it', () => {
    const lines = ['new', 'new', '// TODO: x', 'a', '// TODO: x'];
    const at = (line, preview) => M.currentLine({ line, preview }, lines.length, number => lines[number - 1]);
    assert.equal(at(1, '// TODO: x'), 3);
    assert.equal(at(3, '// TODO: x'), 3);
    assert.equal(at(5, '// TODO: x'), 5);
    assert.equal(at(9, '// TODO: x'), 5);
    assert.equal(at(2, '// gone'), 2);
    assert.equal(at(9, '// gone'), 5);
});

test('places beside the repositories are looked into on their own', () => {
    const entries = [['app', 'directory'], ['tools', 'directory'], ['notes.md', 'file'], ['more', 'directory'], ['node_modules', 'directory']].map(([name, type]) => ({ name, type, path: '/workspace/' + name }));
    assert.deepEqual(json(M.placesBeside(entries, ['/workspace/app', '/workspace/more/lib'])), { places: ['/workspace/tools', '/workspace/notes.md'], folders: ['/workspace/more'] });
    assert.deepEqual(json(M.placesBeside(entries, ['/workspace'])), { places: [], folders: [] });
});
