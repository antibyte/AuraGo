// Node tests for debug-explain-model.js: node --test ui/js/desktop/apps/code-studio/debug-explain-model.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const MODEL = pureModel('debug-explain-model.js', 'debug-variables-model.js', 'sensitive-model.js');
const plain = value => JSON.parse(JSON.stringify(value));
const entry = (name, value, more = {}) => ({ key: name, parent: '', name, path: name, type: '', value, secret: false, ...more });
const KEY = '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n';

test('values are lines with the way to them', () => {
    const { text, count, left } = MODEL.explainValues([
        entry('i', '3', { type: 'int' }), entry('altitude', '535', { path: 'sat.altitude', parent: 'sat' }), entry('long', `"${'orbit '.repeat(40)}"`, { type: 'string' }), entry('text', 'one\n  two')
    ]);
    assert.deepEqual(text.split('\n'), ['i int = 3', 'sat.altitude = 535', `long string = ${`"${'orbit '.repeat(40)}`.slice(0, MODEL.VALUE_LONG)}…`, 'text = one two']);
    assert.equal(count, 4);
    assert.deepEqual(plain(left), []);
});

test('a secret is not sent, wherever it stands', () => {
    const cases = {
        'in the name': entry('dbPassword', '"hunter2"'),
        'in the way to it': entry('0', '"hunter2"', { path: 'config.tokens[0]' }),
        'covered on the screen': entry('value', '"hunter2"', { secret: true }),
        'in a field': entry('settings', 'main.settings {Password: "hunter2", Port: 8080}'),
        'behind the cut': entry('settings', `main.settings {Note: "${'x'.repeat(200)}", Password: "hunter2"}`),
        'in an address': entry('dsn', '"postgres://orbit:hunter2@db/orbit"'),
        'as a token': entry('header', '"Bearer hunter2hunter2"'),
        'as a key': entry('pem', `"${KEY}hunter2"`),
        'beside its name': entry('pair', 'main.pair {Key: "password", Value: "hunter2"}')
    };
    for (const [where, item] of Object.entries(cases)) {
        const { text, count, left } = MODEL.explainValues([entry('i', '3'), item]);
        assert.equal(text, 'i = 3', where);
        assert.equal(count, 1, where);
        assert.deepEqual(plain(left), [item.name], where);
    }
});

test('a pair of name and value goes together, and takes nobody else along', () => {
    const { text, left } = MODEL.explainValues([
        entry('kind', '"token"'), entry('port', '8080'), entry('Key', '"password"', { parent: 'pair', path: 'pair.Key' }), entry('Value', '"hunter2"', { parent: 'pair', path: 'pair.Value' })
    ]);
    assert.equal(text, 'port = 8080');
    assert.deepEqual(plain(left), ['kind', 'Key', 'Value']);
});

test('no more than forty values', () => {
    const { text, count } = MODEL.explainValues(Array.from({ length: 53 }, (_, i) => entry('v' + i, String(i))));
    assert.equal(count, 40);
    assert.equal(text.split('\n').length, 41);
    assert.ok(text.endsWith('v39 = 39\n(13 more)'));
});

test('the code around the line, without a password that is written in it', () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line${i + 1}()`);
    const middle = plain(MODEL.explainCode(lines.join('\r\n'), 46));
    assert.deepEqual([middle.from, middle.to, middle.covered], [26, 66, false]);
    assert.equal(middle.text, lines.slice(25, 66).join('\n'));
    assert.deepEqual([MODEL.explainCode('a\nb', 2).from, MODEL.explainCode('a\nb', 2).to], [1, 2]);
    lines[44] = '    password := "hunter2"';
    lines[45] = '    password := os.Getenv("DB_PASSWORD")';
    const covered = MODEL.explainCode(lines.join('\n'), 46);
    assert.equal(covered.covered, true);
    assert.ok(!covered.text.includes('hunter2'));
    assert.ok(covered.text.includes('os.Getenv("DB_PASSWORD")'));
    for (const line of ['var password string = "hunter2"', "const apiKey: string = 'hunter2'", 'if token == "hunter2" {', '{"password": "hunter2"}', 'db = connect("postgres://orbit:hunter2@db/orbit")', "self.password = f'hunter2'", 'const secret = `hunter2'])
        assert.ok(!MODEL.explainCode(line, 1).text.includes('hunter2'), line);
    for (const line of ['return "It\'s fine", err', 'type Login struct { Password string `json:"password"` }', 'sat := store.Get("hubble")', "const secret = read('/run/secrets/db')"]) assert.equal(MODEL.explainCode(line, 1).text, line);
});

test('an error and the callers say everything but a secret', () => {
    assert.deepEqual(plain(MODEL.explainWords("KeyError: 'hubble'")), { text: "KeyError: 'hubble'", covered: false });
    for (const text of ['ValueError: login failed, password=hunter2', 'connect postgres://orbit:hunter2@db/orbit', 'main.login(user="anna", password="hunter2")  store.go:46',
        "panic: can't log in: password=hunter2 for anna", "it's over\n  can't log in: password=correct horse hunter2\n  at a.js:3"]) {
        const words = MODEL.explainWords(text);
        assert.ok(words.covered && !words.text.includes('hunter2'), words.text);
    }
});
