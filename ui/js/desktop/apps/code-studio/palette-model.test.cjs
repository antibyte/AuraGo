const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel, loadCommands } = require('./commands.fixture.cjs');

const MODEL = pureModel('palette-model.js');
const QUERY = pureModel('palette-query-model.js');

/* ---- What a developer types and what has to come first ---- */

// A project with a server, a web page, tools and the usual noise around them.
const PROJECT = `
.github/workflows/build.yml
.gitignore
Dockerfile
LICENSE
Makefile
README.md
api/openapi.yaml
cmd/migrate/main.go
cmd/orbit/main.go
docs/README.md
docs/architecture.md
docs/router-design.md
go.mod
go.sum
internal/api/input.go
internal/api/middleware.go
internal/api/router.go
internal/api/router_test.go
internal/auth/session_store.go
internal/config/config.go
internal/store/memory_store.go
internal/store/store.go
internal/store/store_test.go
internal/store/storage_format.go
package-lock.json
package.json
scripts/restore.sh
scripts/seed.py
vendor/github.com/acme/router/router.go
web/dist/orbit.min.js
web/package.json
web/src/App.tsx
web/src/components/CommandPalette.tsx
web/src/components/UserProfileCard.tsx
web/src/components/command-palette.test.ts
web/src/components/settings-view.ts
web/src/hooks/useAuth.ts
web/src/hooks/useAutocomplete.ts
web/src/main.ts
web/src/orbit.ts
web/src/style.css
web/src/utils/http2Client.ts
`.trim().split('\n');

const index = MODEL.prepareFiles(PROJECT);
const files = (text, options) => Array.from(MODEL.findFiles(index, text, options).rows, row => row.path);

const FILES = [
    // names
    ['store', 'internal/store/store.go'],
    ['router', 'internal/api/router.go'],
    ['readme', 'README.md'],
    ['package', 'package.json'],
    ['makefile', 'Makefile'],
    ['dockerf', 'Dockerfile'],
    ['orbit.ts', 'web/src/orbit.ts'],
    ['config', 'internal/config/config.go'],
    // initials and beginnings of words
    ['cp', 'web/src/components/CommandPalette.tsx'],
    ['upc', 'web/src/components/UserProfileCard.tsx'],
    ['ua', 'web/src/hooks/useAuth.ts'],
    ['stest', 'internal/store/store_test.go'],
    ['compal', 'web/src/components/CommandPalette.tsx'],
    ['gomod', 'go.mod'],
    // parts of a path
    ['int/st', 'internal/store/store.go'],
    ['api/r', 'internal/api/router.go'],
    ['apirouter', 'internal/api/router.go'],
    ['cmd/orbit', 'cmd/orbit/main.go'],
    ['orbit main', 'cmd/orbit/main.go'],
    ['migrate/', 'cmd/migrate/main.go'],
    // several words in any order
    ['store test', 'internal/store/store_test.go'],
    ['test router', 'internal/api/router_test.go'],
    ['settings view', 'web/src/components/settings-view.ts'],
    // typing errors
    ['stroe', 'internal/store/store.go'],
    ['ruoter', 'internal/api/router.go'],
    ['midleware', 'internal/api/middleware.go'],
    ['comandpalete', 'web/src/components/CommandPalette.tsx']
];

test('files: the expected one comes first', () => {
    for (const [text, expected] of FILES) assert.equal(files(text)[0], expected, `"${text}" gave ${files(text).slice(0, 4).join(', ')}`);
});

test('files: every letter on the way keeps the list useful', () => {
    // The same result letter by letter, where the search goes on in the matches of the letter before, and at once.
    for (const [text] of FILES) {
        for (let length = 1; length <= text.length; length += 1) MODEL.findFiles(index, text.slice(0, length));
        const typed = files(text);
        assert.deepEqual(typed, Array.from(MODEL.findFiles(MODEL.prepareFiles(PROJECT), text).rows, row => row.path), text);
    }
    assert.equal(files('sto')[0], 'internal/store/store.go');
});

test('files: a list that comes in pieces answers as the whole one does, also while it grows', () => {
    const many = Array.from({ length: 3000 }, (_, i) => `gen/pack${i % 40}/item${i}.ts`).concat(PROJECT);
    const grown = MODEL.newFileIndex();
    assert.equal(MODEL.findFiles(grown, 'store').total, 0);
    let last = 0;
    for (let at = 0; at < many.length; at += 700) {
        MODEL.addFiles(grown, many.slice(at, at + 700));
        const { total } = MODEL.findFiles(grown, 'item'); // The next search with one more letter begins with what this one found.
        assert.ok(total > last || at + 700 >= many.length);
        last = total;
    }
    const whole = MODEL.prepareFiles(many);
    assert.equal(grown.count, many.length);
    for (const text of ['store', 'items', 'int/store', 'item2999', 'stroe.go', 'main go']) assert.equal(JSON.stringify(MODEL.findFiles(grown, text)), JSON.stringify(MODEL.findFiles(whole, text)), text);
});

test('files: in steps the answer is the same, and a newer search on the list ends the older one', () => {
    const many = Array.from({ length: 9000 }, (_, i) => `gen/pack${i % 40}/item${i}.ts`).concat(PROJECT);
    const steps = (list, text, between = () => {}) => {
        const search = MODEL.searchFiles(list, text, { limit: 30 });
        let count = 0;
        for (;;) {
            const { done, value } = search.next();
            if (done) return { count, value };
            count += 1;
            between(count);
        }
    };
    const list = MODEL.prepareFiles(many);
    for (const text of ['i', 'item', 'item89', 'stroe.go', 'main go', 'int/store', 'pack3 item']) {
        const { count, value } = steps(list, text);
        assert.ok(count >= 1, text);
        assert.equal(JSON.stringify(value), JSON.stringify(MODEL.findFiles(MODEL.prepareFiles(many), text, { limit: 30 })), text);
    }
    const old = steps(list, 'item', count => { if (count === 2) MODEL.findFiles(list, 'store'); });
    assert.equal(old.value, null);
    assert.equal(MODEL.findFiles(list, 'store.go').rows[0].path, 'internal/store/store.go');

    // Names that come in the middle count the next time, and nothing found before them is taken for everything.
    const growing = MODEL.prepareFiles(many);
    const first = steps(growing, 'item', count => { if (count === 3) MODEL.addFiles(growing, ['late/item.ts']); }).value;
    assert.equal(first.total, 9000);
    assert.equal(MODEL.findFiles(growing, 'item.ts').rows[0].path, 'late/item.ts');
});

test('files: of many equal ones the shorter come first, then the order of the names, however few are wanted', () => {
    const many = Array.from({ length: 5000 }, (_, i) => `a/${'x'.repeat(1 + (i * 7) % 9)}/item${(i * 7919) % 5000}.ts`);
    const rows = limit => Array.from(MODEL.findFiles(MODEL.prepareFiles(many), 'item', { limit }).rows, ({ path, score }) => ({ path, score }));
    const all = rows(5000);
    assert.equal(all.length, 5000);
    assert.deepEqual(all, all.slice().sort((a, b) => b.score - a.score || a.path.length - b.path.length || (a.path < b.path ? -1 : 1)));
    for (const limit of [1, 12, 200]) assert.deepEqual(rows(limit), all.slice(0, limit));
});

test('files: open and recent ones win among equals, but not against the exact name', () => {
    const recent = new Map([['internal/store/store_test.go', 0], ['cmd/migrate/main.go', 1]]);
    assert.equal(files('store', { recent })[0], 'internal/store/store.go');
    assert.equal(files('main.go')[0], 'cmd/orbit/main.go');
    assert.equal(files('main.go', { recent })[0], 'cmd/migrate/main.go');
    assert.equal(files('st', { recent })[0], 'internal/store/store_test.go');
});

test('files: a place as compilers and logs write it', () => {
    const query = text => { const { mode, text: rest, line, column } = QUERY.parseQuery(text); return [mode, rest, line, column]; };
    assert.deepEqual(query('internal/store/store.go:44:21'), ['files', 'internal/store/store.go', 44, 21]);
    assert.deepEqual(query('./web/src/orbit.ts:7'), ['files', 'web/src/orbit.ts', 7, 0]);
    assert.deepEqual(query('/workspace/cmd/orbit/main.go:12:3: undefined: x'), ['files', 'cmd/orbit/main.go', 12, 3]);
    assert.deepEqual(query('src/app.ts(12,5): error TS2304'), ['files', 'src/app.ts', 12, 5]);
    assert.deepEqual(query('"web\\src\\main.ts"'), ['files', 'web/src/main.ts', 0, 0]);
    for (const text of ['store.go', 'store.go:', 'store.go(', 'store.go:4', 'store.go:44:']) assert.equal(query(text)[1], 'store.go', text);
    assert.equal(files(QUERY.parseQuery('internal/store/store.go:44:21').text)[0], 'internal/store/store.go');
});

test('the first character says what is searched', () => {
    const query = text => { const { mode, prefix, text: rest, line, column } = QUERY.parseQuery(text); return [mode, prefix, rest, line, column]; };
    assert.deepEqual(query(''), ['files', '', '', 0, 0]);
    assert.deepEqual(query('>'), ['commands', '>', '', 0, 0]);
    assert.deepEqual(query('> zen'), ['commands', '>', 'zen', 0, 0]);
    assert.deepEqual(query('  @put'), ['symbols', '@', 'put', 0, 0]);
    assert.deepEqual(query('#Store.Put'), ['project', '#', 'Store.Put', 0, 0]);
    assert.deepEqual(query(':12'), ['line', ':', '12', 12, 0]);
    assert.deepEqual(query(':12:5'), ['line', ':', '12:5', 12, 5]);
    assert.deepEqual(query(':12,'), ['line', ':', '12,', 12, 0]);
    assert.deepEqual(query(':x'), ['line', ':', 'x', 0, 0]);
});

/* ---- Commands ---- */

const registry = Object.fromEntries(['en', 'de'].map(language => [language, loadCommands(language).commands
    .map(command => ({ id: command.id, label: command.text, category: command.categoryName, words: command.words }))]));
const command = (language, text) => Array.from(MODEL.findCommands(registry[language], text).rows, row => row.command.id);

// German and English words find the same command, whatever the language of the page is.
const COMMANDS = [
    ['save', 'save'], ['speichern', 'save'], ['alle speichern', 'save-all'], ['save all', 'save-all'],
    ['terminal', 'panel-terminal'], ['neues term', 'new-terminal'], ['new term', 'new-terminal'], ['konsole', 'panel-terminal'],
    ['format', 'format-document'], ['formatieren', 'format-document'], ['fromat', 'format-document'],
    ['rename', 'lsp-rename'], ['umbenennen', 'lsp-rename'], ['kommentar', 'toggle-comment'], ['comment', 'toggle-comment'],
    ['settings', 'open-settings'], ['einstellungen', 'open-settings'], ['einstelungen', 'open-settings'],
    ['zeile löschen', 'delete-line'], ['delete line', 'delete-line'], ['duplicate line', 'copy-line-down'],
    ['tab schließen', 'close-tab'], ['close tab', 'close-tab'], ['blame', 'git-toggle-blame'], ['commit', 'git-panel'],
    ['vorschau', 'html-preview'], ['preview', 'html-preview'], ['shortcuts', 'shortcuts'], ['tastenkürzel', 'shortcuts'],
    ['run', 'run-entry'], ['starten', 'run-entry'], ['zen', 'zen'], ['vollbild', 'zen'], ['grep', 'search'], ['split', 'split-right'],
    ['font size', 'open-settings'], ['fehler', 'panel-problems'], ['errors', 'panel-problems'], ['chat', 'agent-panel'], ['ssh', 'workspace-connect']
];

test('commands: German and English words lead to the same one', () => {
    for (const language of ['en', 'de']) {
        for (const [text, expected] of COMMANDS) assert.equal(command(language, text)[0], expected, `"${text}" (${language}) gave ${command(language, text).slice(0, 4).join(', ')}`);
    }
});

test('commands: the words of the menu and of the name together', () => {
    assert.equal(command('de', 'ansicht ausgabe')[0], 'panel-output');
    assert.equal(command('en', 'view output')[0], 'panel-output');
    assert.equal(command('en', 'zoom reset')[0], 'zoom-reset');
});

test('commands: recently used ones win among equals, those that cannot run come last', () => {
    const list = [{ id: 'a', label: 'Split Right', category: '' }, { id: 'b', label: 'Split Down', category: '', used: 0 }, { id: 'c', label: 'Split', category: '', off: true }];
    assert.deepEqual(Array.from(MODEL.findCommands(list, 'split').rows, row => row.command.id), ['b', 'a', 'c']);
    assert.deepEqual(command('en', 'qqqq'), []);
});

/* ---- Symbols ---- */

const SYMBOLS = [
    { name: 'PutAll', container: 'Store', kind: 'function', path: 'internal/store/store.go', line: 60 },
    { name: 'Put', container: 'Store', kind: 'function', path: 'internal/store/store.go', line: 42 },
    { name: 'Put', container: 'Cache', kind: 'function', path: 'internal/cache/cache.go', line: 12 },
    { name: 'TestPutGet', container: '', kind: 'function', path: 'internal/store/store_test.go', line: 8 },
    { name: 'NewStore', container: '', kind: 'function', path: 'internal/store/store.go', line: 20 },
    { name: 'input', container: '', kind: 'variable', path: 'web/src/main.ts', line: 3 }
];
const symbols = text => Array.from(MODEL.findSymbols(SYMBOLS, text).rows, row => `${row.symbol.container}.${row.symbol.name}`);

test('symbols: names, initials, and a name inside of a type', () => {
    assert.deepEqual(symbols('put').slice(0, 3), ['Store.Put', 'Cache.Put', 'Store.PutAll']);
    assert.equal(symbols('cache.put')[0], 'Cache.Put');
    assert.equal(symbols('tpg')[0], '.TestPutGet');
    assert.equal(symbols('newstore')[0], '.NewStore');
    assert.equal(symbols('NS')[0], '.NewStore');
    assert.deepEqual(symbols('zzz'), []);
    // Its letters stand in TestStatOrder as well. That helps only as long as nothing fits better.
    const list = [{ name: 'Store', kind: 'type', path: 'a.go', line: 1 }, { name: 'TestStatOrder', kind: 'function', path: 'a_test.go', line: 2 }];
    assert.deepEqual(Array.from(MODEL.findSymbols(list, 'store').rows, row => row.symbol.name), ['Store']);
    assert.deepEqual(Array.from(MODEL.findSymbols(list.slice(1), 'store').rows, row => row.symbol.name), ['TestStatOrder']);
});

/* ---- Marks, words, questions ---- */

test('what was typed is marked', () => {
    const marked = (text, query) => MODEL.marks(text, query).map(([from, to]) => text.slice(from, to)).join('|');
    assert.equal(marked('TestPutGet', 'put'), 'Put');
    assert.equal(marked('CommandPalette.tsx', 'cp'), 'C|P');
    assert.equal(marked('command-palette.test.ts', 'compal'), 'com|pal');
    assert.equal(marked('store_test.go', 'test store'), 'store|test');
    assert.equal(marked('Größe ändern', 'grosse'), '');
    assert.equal(marked('Größe ändern', 'and'), 'änd');
    assert.equal(marked('router.go', 'zzz'), '');
    assert.equal(marked('restore_store.go', 'store'), 'store');
    // "p" of api and "ut" of router: such a hit would have nothing to mark, so it is none.
    assert.equal(MODEL.findFiles(MODEL.prepareFiles(['internal/api/router.go']), 'put').rows.length, 0);
    assert.equal(MODEL.findFiles(MODEL.prepareFiles(['internal/api/router.go']), 'apirou').rows.length, 1);
    // Letters scattered over a command are no hit there, so they are not marked either.
    assert.deepEqual(Array.from(MODEL.marks('Auswahl zur nächsten Übereinstimmung hinzufügen', 'strg', false)), []);
    assert.deepEqual(JSON.parse(JSON.stringify(MODEL.marks('Output', 'put', false))), [[3, 6]]);
    assert.deepEqual(JSON.parse(JSON.stringify(MODEL.marks('restore_store.go', 'store'))), [[8, 13]]);
});

test('words begin at signs, capitals and numbers', () => {
    const starts = text => Array.from(text, (_, at) => (MODEL.startsWord(text, at) ? text[at] : '')).join('');
    assert.equal(starts('parseHTTPRequest_v2'), 'pHRv2');
    assert.equal(starts('http2Client'), 'h2C');
    assert.equal(starts('.gitignore'), 'g');
});

test('a sentence is a question for Aura, a name is not', () => {
    for (const text of ['wie wird der Cache geleert', 'was macht put?', 'explain the store to me']) assert.ok(QUERY.isQuestion(text), text);
    for (const text of ['put', 'store test', 'store?', 'neues term']) assert.ok(!QUERY.isQuestion(text), text);
});

/* ---- Late results ---- */

test('late groups never move the rows above the chosen one', () => {
    const group = (id, keys, more) => Object.assign({ id, rows: keys.map(key => ({ key })), total: keys.length }, more);
    const shape = groups => Array.from(groups, item => `${item.id}:${Array.from(item.rows, row => row.key).join(',')}`);
    const shown = [group('files', ['a', 'b']), group('commands', ['c']), group('aura', ['ask'], { tail: true })];
    // The better place of the new group is at the top. It waits for the next letter.
    const fresh = [group('symbols', ['s1', 's2']), group('files', ['x', 'a', 'b', 'y']), group('commands', ['c', 'd']), group('aura', ['ask'], { tail: true })];
    assert.deepEqual(shape(QUERY.mergeGroups(shown, fresh, 'a')), ['files:a,b,x,y', 'commands:c,d', 'symbols:s1,s2', 'aura:ask']);
    assert.deepEqual(shape(QUERY.mergeGroups(shown, fresh, 'c')), ['files:a,b', 'commands:c,d', 'symbols:s1,s2', 'aura:ask']);
    assert.deepEqual(shape(QUERY.mergeGroups(shown, fresh, '')), ['symbols:s1,s2', 'files:x,a,b,y', 'commands:c,d', 'aura:ask'], 'nothing is chosen yet');
    assert.deepEqual(shape(QUERY.mergeGroups([group('files', [], { pending: true }), ...shown.slice(1)], fresh, 'ask')), ['commands:c', 'aura:ask'], 'Enter is on its way to Aura');
    assert.deepEqual(shape(QUERY.mergeGroups([group('commands', ['c']), group('files', [], { pending: true })], [group('commands', ['c'])], 'c')), ['commands:c'], 'nothing came');
});
