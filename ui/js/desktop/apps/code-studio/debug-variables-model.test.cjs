// The tree of values, with the values that the real debuggers have sent (ui/testdata/code-studio-debug).
// Run: node --test ui/js/desktop/apps/code-studio/debug-variables-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

// In the realm of the test, so that lists of the model are equal to those of the test.
const own = { exports: {} };
new Function('module', 'window', fs.readFileSync(path.join(__dirname, 'debug-variables-model.js'), 'utf8'))(own);
const MODEL = own.exports;
const ITEMS = pureModel('dap-items.js', 'dap-adapters.js');
const FOLDER = path.join(__dirname, '../../../../testdata/code-studio-debug');
const { COVER } = MODEL;

// All answers of a kind in a recording, as items: answers(name, 'variables') -> [{ asked, items }]
function answers(recording, command) {
    const lines = fs.readFileSync(path.join(FOLDER, recording + '.jsonl'), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
    const adapter = lines.find(line => line.open).open.adapter;
    const session = { id: 's', socket: 1, adapter, wire: { marks: {} } };
    const asked = new Map();
    return lines.flatMap(({ socket, message, dir }) => {
        if (!message || message.command !== command) return [];
        if (message.type === 'request') {
            asked.set(`${socket} ${message.seq}`, message.arguments);
            return [];
        }
        const request = asked.get(`${socket} ${message.request_seq}`);
        return request === undefined || !message.success ? [] : [{ asked: request || {}, dir, items: ITEMS.itemsOf(command, request, message.body, session) }];
    });
}

const variable = (name, value, more = {}) => ({ name, value: String(value), type: '', shown: { value: String(value), type: more.type || '' }, path: name, ref: 0, named: 0, indexed: 0, ...more });
const names = tree => MODEL.rowsOf(tree).map(row => (row.kind === 'note' ? '(note)' : row.kind === 'more' ? `(+${row.left})` : `${' '.repeat(row.level - 1)}${row.open ? '-' : row.parts ? '+' : ''}${row.node.name}`));
const node = (tree, name) => [...tree.nodes.values()].find(other => other.name === name);
// One scope and its variables, as at a stop.
function stop(tree, number, variables, place = 'main') {
    MODEL.beginStop(tree, place, number);
    MODEL.useRoots(tree, [{ name: 'Locals', scope: true, item: { ref: 1, named: 0, indexed: 0 } }]);
    MODEL.useParts(tree, MODEL.toLoad(tree)[0], variables);
}
function answer(tree, name, items) {
    MODEL.setOpen(tree, node(tree, name), true);
    MODEL.useParts(tree, node(tree, name), items);
}

test('one scope has no heading, several have one, and an empty one goes', () => {
    const tree = MODEL.newTree();
    stop(tree, 1, [variable('a', 1)]);
    assert.deepEqual(names(tree), ['a']);

    MODEL.beginStop(tree, 'main', 2);
    MODEL.useRoots(tree, [{ name: 'Locals', scope: true }, { name: 'Globals', scope: true, closed: true }]);
    assert.deepEqual(names(tree), ['-Locals', ' a', '+Globals'], 'the old rows stay until the new ones come');
    assert.deepEqual(MODEL.toLoad(tree).map(({ name }) => name), ['Locals'], 'a closed one is not asked for');
    MODEL.useRoots(tree, [{ name: 'Locals', scope: true, item: { ref: 1 } }, { name: 'Globals', scope: true, closed: true, item: { ref: 2 } }]);
    assert.equal(MODEL.shownOf(tree, node(tree, 'Globals')).text, '');
    MODEL.useParts(tree, node(tree, 'Locals'), []);
    assert.deepEqual(names(tree), ['+Globals']);

    stop(tree, 3, []);
    assert.deepEqual(names(tree), ['(note)'], 'a function without variables says so');
});

test('what is open stays open at the next stop, and is asked for after the rows above it', () => {
    const tree = MODEL.newTree();
    const sat = ref => variable('sat', '{ID: "hubble"}', { ref, type: 'store.Satellite' });
    stop(tree, 1, [sat(5), variable('count', 1)]);
    answer(tree, 'sat', [variable('ID', '"hubble"'), variable('Next', '{…}', { ref: 6 })]);
    answer(tree, 'Next', [variable('ID', '"iss"')]);
    const before = MODEL.rowsOf(tree).map(({ key }) => key);

    MODEL.beginStop(tree, 'main', 2);
    assert.deepEqual(MODEL.toLoad(tree), [], 'nothing is asked with the items of the last stop');
    assert.deepEqual(MODEL.rowsOf(tree).map(({ key }) => key), before, 'no row leaves while the program runs');
    MODEL.useRoots(tree, [{ name: 'Locals', scope: true, item: { ref: 1 } }]);
    MODEL.useParts(tree, MODEL.toLoad(tree)[0], [sat(9), variable('count', 1)]);
    assert.deepEqual(MODEL.rowsOf(tree).map(({ key }) => key), before);
    const [next, ...others] = MODEL.toLoad(tree);
    assert.deepEqual([next.name, next.item.ref, others.length], ['sat', 9, 0], 'one level after the other, with the number of now');
    MODEL.beginLoad(tree, next);
    assert.deepEqual(MODEL.toLoad(tree), [], 'once');
    MODEL.useParts(tree, next, [variable('ID', '"hubble"'), variable('Next', 'nil')]);
    assert.deepEqual(names(tree), ['-sat', ' ID', ' Next', 'count'], 'what has become nil has nothing below it');
});

test('a value is marked when it was another one at the last stop in the same function', () => {
    const tree = MODEL.newTree();
    const changed = () => MODEL.rowsOf(tree).filter(row => row.node.changed).map(row => row.node.name);
    stop(tree, 1, [variable('a', 1), variable('b', 1)]);
    assert.deepEqual(changed(), [], 'nothing at the first stop');
    stop(tree, 2, [variable('a', 2), variable('b', 1), variable('c', 1)]);
    assert.deepEqual(changed(), ['a'], 'a new one has not changed');
    stop(tree, 3, [variable('a', 7)], 'other');
    assert.deepEqual(changed(), [], 'the a of another function is another a');
    stop(tree, 4, [variable('a', 2), variable('b', 5), variable('c', 1)]);
    assert.deepEqual(changed(), ['b'], 'back in the first one');
    stop(tree, 4, [variable('a', 41), variable('b', 5), variable('c', 1)]);
    assert.deepEqual(changed(), ['a', 'b'], 'somebody has set a value at this stop');
    stop(tree, 5, [variable('a', 41), variable('b', 5), variable('c', 1)]);
    assert.deepEqual(changed(), []);
});

test('a stop that was over before its values came is no reason for a row to lose its mark', () => {
    const tree = MODEL.newTree();
    const sat = altitude => variable('sat', '{…}', { ref: 2, altitude });
    const at = (number, i, altitude) => {
        stop(tree, number, [variable('i', i), sat()]);
        if (altitude) MODEL.useParts(tree, node(tree, 'sat'), [variable('Altitude', altitude)]);
    };
    at(1, '1');
    MODEL.setOpen(tree, node(tree, 'sat'), true);
    MODEL.useParts(tree, node(tree, 'sat'), [variable('Altitude', '535')]);
    const marked = () => MODEL.rowsOf(tree).filter(({ node: { changed } }) => changed).map(({ node: { name } }) => name);
    MODEL.beginStop(tree, 'main', 2); // gone on before anything is known
    at(3, '3');                          // and here before the parts of sat are
    assert.deepEqual(marked(), ['i']);
    at(4, '4', '540');
    assert.deepEqual(marked(), ['i', 'Altitude'], 'compared with what the row has shown');
    MODEL.beginStop(tree, 'other', 5);
    stop(tree, 6, [variable('i', '9')], 'other');
    assert.deepEqual(marked(), [], 'what is still there of another function is no value of this one');
});

test('a list of Delve with 10,000 elements opens in groups', () => {
    const [{ items: locals }] = answers('go-values', 'variables');
    const pages = answers('go-values', 'variables').filter(({ asked }) => asked.count);
    const tree = MODEL.newTree();
    stop(tree, 1, locals);
    const numbers = node(tree, 'numbers');
    assert.equal(numbers.item.indexed, 10000);
    MODEL.setOpen(tree, numbers, true);
    assert.deepEqual(MODEL.toLoad(tree), [numbers]);
    assert.equal(MODEL.partsOf(tree, numbers), null, 'the groups are known without a question');
    MODEL.useParts(tree, numbers);
    const groups = MODEL.rowsOf(tree).filter(row => row.kind === 'group');
    assert.deepEqual([groups.length, groups[0].node.name, groups.at(-1).node.name], [100, '[0 … 99]', '[9900 … 9999]']);

    const last = groups.at(-1).node;
    MODEL.setOpen(tree, last, true);
    const { item, options } = MODEL.partsOf(tree, last);
    assert.deepEqual([item.ref, options], [numbers.item.ref, { filter: 'indexed', start: 9900, count: 100 }]);
    assert.deepEqual(pages[1].asked, { variablesReference: item.ref, ...options }, 'that is what the adapter was asked in the recording');
    MODEL.useParts(tree, last, pages[1].items);
    assert.equal(MODEL.shownOf(tree, node(tree, '[9999]')).text, '99980001');

    const million = MODEL.newTree();
    stop(million, 1, [variable('all', 'len: 1000001', { ref: 3, indexed: 1000001 })]);
    MODEL.setOpen(million, node(million, 'all'), true);
    MODEL.useParts(million, node(million, 'all'));
    assert.deepEqual([node(million, 'all').kids.length, names(million)[1], names(million).at(-1)], [2 + 99, ' +[0 … 9999]', ' +[1000000 … 1000000]']);
    const inner = node(million, '[0 … 9999]');
    MODEL.setOpen(million, inner, true);
    MODEL.useParts(million, inner);
    assert.equal(inner.kids.length, 100, 'groups in a group');
});

test('js-debug says how many there are, and the parts with a name come behind the groups', () => {
    const named = answers('node-steps', 'variables').find(({ asked }) => asked.filter === 'named');
    const numbers = answers('node-steps', 'variables').flatMap(({ items }) => items).findLast(({ name }) => name === 'numbers');
    const tree = MODEL.newTree();
    stop(tree, 1, [numbers]);
    MODEL.setOpen(tree, node(tree, 'numbers'), true);
    assert.deepEqual(MODEL.partsOf(tree, node(tree, 'numbers')).options, { filter: 'named' });
    MODEL.useParts(tree, node(tree, 'numbers'), named.items);
    assert.deepEqual(names(tree).slice(-3), [' +[9900 … 9999]', ' length', ' +[[Prototype]]']);
});

test('debugpy cuts lists itself, and what is no variable comes last', () => {
    const list = answers('python-steps', 'variables').findLast(({ items }) => items.some(({ name }) => name === '0099'));
    const tree = MODEL.newTree();
    stop(tree, 1, [variable('numbers', '[0, 1]', { ref: 22, type: 'list' })]);
    answer(tree, 'numbers', list.items);
    const shown = names(tree);
    assert.equal(shown[1], ' 0000');
    assert.ok(shown.some(name => /more/.test(name)), 'the limit stands there in the words of debugpy');
    assert.deepEqual(shown.slice(-2), [' +special variables', ' +function variables']);

    const wide = MODEL.newTree();
    stop(wide, 1, [variable('big', '{…}', { ref: 2 })]);
    answer(wide, 'big', Array.from({ length: 450 }, (_, i) => variable('k' + i, i)));
    assert.deepEqual([names(wide).length, names(wide).at(-1)], [202, '(+250)']);
    MODEL.showMore(wide, node(wide, 'big'));
    MODEL.showMore(wide, node(wide, 'big'));
    assert.equal(names(wide).length, 451);
});

test('the same name twice, a name with a line break, and a value that contains itself', () => {
    const tree = MODEL.newTree();
    stop(tree, 1, [variable('x', 1), variable('x', 2), variable('a\nb', 'one\n  two')]);
    assert.equal(new Set(MODEL.rowsOf(tree).map(({ key }) => key)).size, 3);
    const { name, text } = MODEL.shownOf(tree, node(tree, 'a\nb'));
    assert.deepEqual([name, text], ['a↵b', 'one two']);
    stop(tree, 2, [variable('x', 1), variable('x', 3), variable('a\nb', '')]);
    assert.deepEqual(MODEL.rowsOf(tree).map(row => row.node.changed), [false, true, true]);

    const cycle = MODEL.newTree();
    stop(cycle, 1, [variable('me', '{…}', { ref: 7 })]);
    let inner = node(cycle, 'me');
    for (let i = 0; i < 25; i++) {
        MODEL.setOpen(cycle, inner, true);
        MODEL.useParts(cycle, inner, [variable('me', '{…}', { ref: 7 })]);
        inner = cycle.nodes.get(inner.kids[0]);
    }
    assert.equal(names(cycle).length, 26);
    MODEL.beginStop(cycle, 'main', 2);
    MODEL.useRoots(cycle, [{ name: 'Locals', scope: true, item: { ref: 1 } }]);
    let asked = 0;
    for (let next = MODEL.toLoad(cycle); next.length; next = MODEL.toLoad(cycle), asked++) MODEL.useParts(cycle, next[0], [variable('me', '{…}', { ref: 7 })]);
    assert.equal(asked, MODEL.DEEP, 'not without an end');
});

test('a getter runs only when somebody asks for it', () => {
    const tree = MODEL.newTree();
    stop(tree, 1, [variable('now', '(…)', { ref: 8, lazy: true })]);
    assert.deepEqual(MODEL.toLoad(tree), []);
    MODEL.setOpen(tree, node(tree, 'now'), true);
    assert.deepEqual(MODEL.toLoad(tree).length, 1);
    MODEL.useParts(tree, node(tree, 'now'), [variable('', '42')]);
    assert.deepEqual([names(tree), MODEL.shownOf(tree, node(tree, 'now')).text], [['now'], '42']);
    stop(tree, 2, [variable('now', '(…)', { ref: 8, lazy: true })]);
    assert.deepEqual(MODEL.toLoad(tree), [], 'at the next stop it is closed again');
});

test('an answer that does not come leaves a row that says so', () => {
    const tree = MODEL.newTree();
    stop(tree, 1, [variable('a', '{…}', { ref: 2 })]);
    const a = node(tree, 'a');
    MODEL.setOpen(tree, a, true);
    MODEL.failLoad(tree, a, { why: 'silent', text: '' });
    const last = MODEL.rowsOf(tree).at(-1);
    assert.deepEqual([last.kind, last.note, last.level], ['note', { why: 'silent', text: '' }, 2]);
    assert.deepEqual(MODEL.toLoad(tree), [], 'it is not asked again by itself');
    MODEL.retryLoad(tree, a);
    assert.deepEqual(MODEL.toLoad(tree), [a]);
    MODEL.beginLoad(tree, a);
    MODEL.failLoad(tree, a, { why: 'old' });
    assert.deepEqual(MODEL.toLoad(tree), [], 'the program has gone on: asking again and again would hold up the window');
    assert.deepEqual(names(tree), ['-a'], 'the program has gone on: not a word');
});

test('watch expressions come one by one, and keep what is known of them in another order', () => {
    const tree = MODEL.newTree();
    const both = [{ key: '1', name: 'sat' }, { key: '2', name: 'cfg.password' }];
    MODEL.arrangeRoots(tree, both);
    assert.deepEqual([names(tree), MODEL.toLoad(tree)], [['sat', 'cfg.password'], []]);
    MODEL.beginStop(tree, 'main', 1);
    MODEL.useRoot(tree, { ...both[0], item: variable('sat', '{…}', { ref: 3 }) });
    answer(tree, 'sat', [variable('ID', '"a"')]);
    MODEL.useRoot(tree, { ...both[1], item: variable('cfg.password', '"hunter2"') });
    MODEL.arrangeRoots(tree, [both[1], both[0]]);
    assert.deepEqual([names(tree), MODEL.shownOf(tree, node(tree, 'cfg.password')).text], [['cfg.password', '-sat', ' ID'], COVER]);
    MODEL.useRoot(tree, { key: '9', name: 'gone', item: variable('gone', 1) });
    MODEL.arrangeRoots(tree, [both[1]]);
    assert.deepEqual([names(tree), tree.nodes.size], [['cfg.password'], 1]);
});

test('names that say that something is secret', () => {
    ['password', 'dbPassword', 'DB_PASSWD', 'secret', 'clientSecret', 'token', 'accessToken', 'X-Auth-Token', '"Authorization"', 'apiKey', 'API_KEY', 'apikey', 'Cookie', 'set-cookie', 'credentials',
        'private_key', 'privateKey', 'cfg.Password', 'headers["Authorization"]', 'authtoken', "'password'"].forEach(name => assert.ok(MODEL.isSecretName(name), name));
    ['DB_PASS', 'dbPass', 'smtp.Pass', 'userpass', 'passwort', 'kennwort', 'motDePasse', 'contraseña', 'hasło', '密码', 'access_key', 'accessKey', 'masterKey', 'encryption_key', 'signingKey', 'jwt', 'bearer',
        'session_id', 'PHPSESSID', 'dsn', 'connectionString', 'conn_str', 'pin', 'user_pin', 'secret_pin', 'pincode', 'otp', 'cvv'].forEach(name => assert.ok(MODEL.isSecretName(name), name));
    ['first_pass', 'testPass', 'bypass', 'gpio_pin', 'LED_PIN', 'pinned', 'publicKey', 'keyboard', 'monkey', 'storage_key', 'session', 'sessions', 'user_id', 'strings', 'hotpot', 'dsnames']
        .forEach(name => assert.ok(!MODEL.isSecretName(name), name));
    ['tokenizer', 'tokenCount', 'token_type', 'secretary', 'passwordLength', 'key', 'author', 'passes', 'compass', 'secretName', '', undefined].forEach(name => assert.ok(!MODEL.isSecretName(name), String(name)));
    assert.equal(MODEL.coverValue('password', '"hunter2"'), COVER);
    // What is empty or only a number of them hides nothing, and that is what somebody is looking for.
    [['password', '""'], ['token', 'nil'], ['hasSecret', 'true'], ['maxTokens', '4096'], ['len(password)', '8'], ['cookies', '[]']].forEach(([name, value]) => assert.equal(MODEL.coverValue(name, value), value));
    assert.equal(MODEL.coverValue('token', '123456'), COVER);
});

test('a login inside of a summary is covered, the rest of it is not', () => {
    const covers = (text, wanted) => assert.equal(MODEL.coverText(text), wanted.replaceAll('#', COVER));
    covers('{User: "ada", Password: "hunter2", Port: 80}', '{User: "ada", Password: #, Port: 80}');
    covers("{'user': 'ada', 'password': 'hun\\'ter2'}", "{'user': 'ada', 'password': #}");
    covers("{user: 'ada', apiKey: 'abc', tags: Array(2)}", "{user: 'ada', apiKey: #, tags: Array(2)}");
    covers('["Authorization": []string len: 1, cap: 1, ["Bearer abc"], "Accept": []string len: 1, cap: 1, ["*/*"]]', '["Authorization": #, "Accept": []string len: 1, cap: 1, ["*/*"]]');
    covers("Config(password='x y', port=5)", 'Config(password=#, port=5)');
    covers('{Password: "hunter2 that is cut o', '{Password: #');
    covers('{Password: "", Token: nil}', '{Password: "", Token: nil}');
    covers('"{\\"user\\":\\"ada\\",\\"token\\":\\"abc\\"}"', '"{\\"user\\":\\"ada\\",\\"token\\":\\"#\\"}"');
    covers('"postgres://ada:hunter2@db:5432/orbit"', '"postgres://ada:#@db:5432/orbit"');
    covers('"/login?user=ada&password=hunter2&next=/"', '"/login?user=ada&password=#&next=/"');
    covers('"Authorization: Bearer abcdefgh12345"', '"Authorization: Bearer #"');
    covers('"Bearer abcdefgh12345"', '"Bearer #"');
    covers('{Key: "-----BEGIN RSA PRIVATE KEY-----\\nMIIE", Port: 1}', '{Key: "-----BEGIN RSA PRIVATE KEY----- #');
    covers('Map(2) {size: 2, hubble => 535, secret => abc}', 'Map(2) {size: 2, hubble => 535, secret => #}');
    // An apostrophe is no quotation mark, and a harmless name before the secret hides nothing of it.
    covers("panic: can't log in: password=hunter2 for anna, again", "panic: can't log in: password=#, again");
    covers("{b'password': b'hunter2', 'n': 1}", "{b'password': #, 'n': 1}");
    covers("it's 'x', can't go in: apiKey: hunter2", "it's 'x', can't go in: apiKey: #");
    covers("can't log in: a: b=c, token := 'hunter2'", "can't log in: a: b=c, token := #");
    covers('"log in: password=hunter2"', '"log in: password=#"');
    ['535', '"hubble"', '{ID: "hubble", Altitude: 535}', 'http://127.0.0.1:8080/a?b=c', "can't open a: b", ''].forEach(text => covers(text, text));
    // A pair of a name and a value.
    covers("('password', 'hunter2')", "('password', #)");
    covers("[('user', 'jo'), (b'api_key', b'abc'), ('port', '80')]", "[('user', 'jo'), (b'api_key', #), ('port', '80')]");
    covers('[]string len: 2, cap: 2, ["password","hunter2"]', '[]string len: 2, cap: 2, ["password",#]');
    covers('main.Pair {Key: "password", Value: "hunter2"}', 'main.Pair {Key: "password", Value: #}');
    covers("{name: 'token', value: 'abc', port: 80}", "{name: 'token', value: #, port: 80}");
    covers("['name', 'password', 'email']", "['name', 'password', 'email']");
    covers("{name: 'port', value: '80'}", "{name: 'port', value: '80'}");
    // The word has two meanings.
    covers("{user: 'jo', pass: 'hunter2'}", "{user: 'jo', pass: #}");
    covers('First pass: reading the files', 'First pass: reading the files');
    covers('{pass: 3, fail: 1}', '{pass: 3, fail: 1}');
    assert.equal(MODEL.coverText(undefined), '');
    // As long as a value can be, and with every kind of bracket in it.
    const began = performance.now();
    MODEL.coverText('{"[('.repeat(5000) + 'password: '.repeat(5000));
    assert.ok(performance.now() - began < 1000, `${performance.now() - began} ms`);
});

test('what a program has printed is covered line by line', () => {
    const covers = (text, wanted, secrets) => assert.equal(MODEL.coverOutput(text, secrets), wanted.replaceAll('#', COVER));
    covers("can't connect\n  DB_PASSWORD=sunflower-field\nthat's it", "can't connect\n  DB_PASSWORD=#\nthat's it");
    covers('Enter the password:\nmain.go:4: undefined: x', 'Enter the password:\nmain.go:4: undefined: x');
    const key = label => ['-----BEGIN', label, 'PRIVATE KEY-----'].join(' ');
    covers(`a\n${key('RSA')}\nMIIE\nabcd\n-----END RSA PRIVATE KEY-----\nexit status 1`, `a\n${key('RSA')} #\nexit status 1`);
    covers(`a\n${key('EC')}\nMIIE\nabcd`, `a\n${key('EC')} #`);
    covers('TOKEN=ab"c d"e(f ./start', 'TOKEN=# ./start');
    covers('$ TOKEN=sunflower-field PORT=80 ./start --password=violet-7 -v', '$ TOKEN=# PORT=80 ./start --password=# -v');
    covers('host=db password=\'a b\' user=ada: refused, {"password": "a b", "port": 80}', 'host=db password=# user=ada: refused, {"password": #, "port": 80}');
    covers('login as violet-7 failed (violet-7-meadow)', 'login as # failed (#)', ['violet-7-meadow', 'violet-7']);
    covers("can't log in: password=hunter2 for anna", "can't log in: password=# for anna");
    const once = MODEL.coverOutput('token: abcdef, port: 80');
    assert.equal(MODEL.coverOutput(once), once, 'a second cover changes nothing');
});

test('the eye opens one row, until the next stop', () => {
    const tree = MODEL.newTree();
    const stand = number => stop(tree, number, [variable('login', '{User: "ada", Password: "hunter2"}', { ref: 2 }), variable('credentials', '{…}', { ref: 3 })]);
    stand(1);
    answer(tree, 'credentials', [variable('user', '"ada"'), variable('port', '80')]);
    const shown = name => MODEL.shownOf(tree, node(tree, name));
    assert.deepEqual([shown('login').text, shown('login').covered], [`{User: "ada", Password: ${COVER}}`, true]);
    assert.deepEqual(['credentials', 'user', 'port'].map(name => shown(name).text), [COVER, COVER, COVER], 'and what is in it');
    MODEL.uncover(tree, node(tree, 'user'), true);
    assert.deepEqual([shown('user').text, shown('user').covered, shown('user').secret, shown('port').text], ['"ada"', false, true, COVER]);
    stand(1);
    answer(tree, 'credentials', [variable('user', '"ada"'), variable('port', '80')]);
    assert.equal(shown('user').text, '"ada"', 'not when a value was changed');
    stand(2);
    assert.equal(shown('login').covered, true);
    answer(tree, 'credentials', [variable('user', '"ada"')]);
    assert.equal(shown('user').text, COVER);
});

test('the type stands where the value does not say it', () => {
    const [{ items }] = answers('go-values', 'variables');
    const tree = MODEL.newTree();
    stop(tree, 1, items);
    const shown = Object.fromEntries(items.map(({ name }) => [name, MODEL.shownOf(tree, node(tree, name))]));
    assert.equal(shown.first.type, 'main.satellite');
    assert.match(shown.first.text, /^\{ID: "hubble"/);
    assert.equal(shown.count.type, '');
    assert.equal(shown.count.fullType, 'int');
    assert.equal(shown.altitudes.type, 'map[string]float64');
    assert.ok(shown.text.text.length <= 2001);
    const python = answers('python-steps', 'variables').flatMap(answered => answered.items);
    const one = MODEL.newTree();
    stop(one, 1, [python.find(({ name }) => name === 'satellites'), python.find(({ name }) => name === 'count')]);
    assert.deepEqual([MODEL.shownOf(one, node(one, 'satellites')).type, MODEL.shownOf(one, node(one, 'count')).type], ['dict', '']);
});

test('values have the colours of the code', () => {
    const tones = { string: ['"a"', "'a'", '`a`', "b'a'"], number: ['1', '-0.5', '0x1f', '1e9', 'NaN', '18:42:11.204'], keyword: ['true', 'False', 'nil', 'None', 'undefined'], '': ['{ID: 1}', 'len: 3', '', 'Infinite'] };
    Object.entries(tones).forEach(([tone, values]) => values.forEach(value => assert.equal(MODEL.toneOf(value), tone, value)));
});

test('when the program has gone on, what was read stays and nothing else has an arrow', () => {
    const tree = MODEL.newTree();
    stop(tree, 1, [variable('a', 'A', { ref: 5 }), variable('b', 'B', { ref: 6 }), variable('n', 1)]);
    MODEL.setOpen(tree, node(tree, 'a'), true);
    MODEL.useParts(tree, node(tree, 'a'), [variable('part', 'P', { ref: 7 })]);
    MODEL.setOpen(tree, node(tree, 'b'), true); // still being read
    MODEL.endTree(tree);
    assert.deepEqual(names(tree), ['-a', ' part', 'b', 'n']);
    assert.deepEqual(MODEL.toLoad(tree), []);
    assert.deepEqual([...tree.nodes.values()].filter(other => other.ended).map(other => other.name), ['b', 'part']);
    MODEL.setOpen(tree, node(tree, 'b'), true);
    MODEL.setOpen(tree, node(tree, 'a'), false);
    assert.deepEqual(names(tree), ['+a', 'b', 'n']);
});

test('an error about a secret does not say it either', () => {
    const covers = (text, refusal, wanted) => assert.equal(MODEL.coverRefusal(text, refusal), wanted.replaceAll('#', COVER));
    covers('int(account.password)', "ValueError: invalid literal for int() with base 10: 'hunter2'", "ValueError: invalid literal for int() with base 10: '#'");
    covers('JSON.parse(password)', `SyntaxError: Unexpected token 'h', "hunter2" is not valid JSON`, `SyntaxError: Unexpected token '#', "#" is not valid JSON`);
    covers('password.size', "AttributeError: 'str' object has no attribute 'size'", "AttributeError: 'str' object has no attribute 'size'");
    covers('account.password', "NameError: name 'account' is not defined", "NameError: name 'account' is not defined");
    covers('int(name)', "ValueError: invalid literal for int() with base 10: 'orbit'", "ValueError: invalid literal for int() with base 10: 'orbit'");
    covers('password', undefined, '');
});

test('the second part of a pair is covered when the first one names it', () => {
    const tree = MODEL.newTree();
    const item = (name, value, ref = 0) => ({ name, value, type: '', ref, indexed: 0, named: 0, shown: { value, type: '' } });
    const covered = items => {
        MODEL.beginStop(tree, 'f', tree.stop + 1);
        MODEL.useRoots(tree, [{ name: 'pair', item: item('pair', '…', 5) }]);
        const node = tree.nodes.get('pair');
        MODEL.useParts(tree, node, items);
        return node.kids.map(path => MODEL.shownOf(tree, tree.nodes.get(path)).covered);
    };
    assert.deepEqual(covered([item('0', "'password'"), item('1', "'hunter2'"), item('len()', '2')]), [false, true, false]);
    assert.deepEqual(covered([item('Key', '"api_key"'), item('Value', '"abc"')]), [false, true]);
    assert.deepEqual(covered([item('0', "'password'"), item('1', "'email'"), item('2', "'name'")]), [false, false, false]);
    assert.deepEqual(covered([item('0', "'port'"), item('1', "'80'")]), [false, false]);
});

test('the answer to setting a value counts as long as the old one is read', () => {
    const tree = MODEL.newTree();
    const item = (value, type = 'int') => ({ name: 'i', value, type, path: 'i', inside: 1, ref: 0, indexed: 0, named: 0, shown: { value, type } });
    const read = (place, stop, value) => {
        MODEL.beginStop(tree, place, stop);
        MODEL.useRoots(tree, [{ name: 'i', item: item(value) }]);
        return MODEL.shownOf(tree, tree.nodes.get('i')).text;
    };
    assert.equal(read('f', 1, '1'), '1');
    MODEL.confirmValue(tree, 'i', { ...item('99', ''), inside: 1 }, '1');
    assert.equal(read('f', 1, '1'), '99');
    assert.equal(tree.nodes.get('i').item.type, 'int');
    assert.equal(tree.nodes.get('i').changed, true);
    // The same name in another function is another variable.
    assert.equal(read('g', 1, '1'), '1');
    assert.equal(read('f', 1, '1'), '99');
    // What is read is newer as soon as it is another value.
    assert.equal(read('f', 1, '7'), '7');
    assert.equal(read('f', 1, '1'), '1');
    MODEL.confirmValue(tree, 'i', item('99'), '1');
    MODEL.forgetConfirmed(tree);
    assert.equal(read('f', 1, '1'), '1');
    MODEL.confirmValue(tree, 'i', item('99'), '1');
    assert.equal(read('f', 2, '1'), '1');
});
