// Ports without a browser: which address gets a frame and with which rights, which path may be typed, when the server is asked,
// and what is worth an offer.
// Run: node --test ui/js/desktop/apps/code-studio/port-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {}, URL });
['run-codes.js', 'hidden-signs.js', 'run-model.js', 'port-model.js'].forEach(name => vm.runInContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), context));
const { CodeStudioPorts: PORTS, CodeStudioRunCodes: CODES } = context.window;
const plain = value => JSON.parse(JSON.stringify(value));

const HOME = 'https://aurago.example.com';
const TOKEN = '0123456789abcdef'.repeat(4);
const LOCAL = 'cs-' + '0123456789abcdef'.repeat(2) + '.localhost';
const BASE = ['allow-downloads', 'allow-forms', 'allow-popups', 'allow-scripts'];
const rights = (mode, url, home = HOME) => {
    const sandbox = PORTS.frameSandbox(mode, url, home);
    return sandbox === null ? null : sandbox.split(' ').sort();
};

test('a page inside AuraGo never gets an origin', () => {
    for (const url of [`/code-studio-port/${TOKEN}/`, `/code-studio-port/${TOKEN}`, `/code-studio-port/${TOKEN}/admin?x=//evil#y`]) {
        assert.deepEqual(rights('path', url), BASE, url);
        assert.deepEqual(rights('path', url, 'http://127.0.0.1:8088'), BASE, url);
    }
});

test('path mode shows only what lies below the prefix of the ports', () => {
    for (const url of [
        '', '/', '/desktop', '/code-studio-port/', '/code-studio-port/short/', `/code-studio-port/${TOKEN}/../../desktop`, `/code-studio-port/${TOKEN}/%2e%2e/%2E%2E/desktop`,
        `code-studio-port/${TOKEN}/`, `//evil.example/code-studio-port/${TOKEN}/`, `/\\evil.example/code-studio-port/${TOKEN}/`, `\\code-studio-port\\${TOKEN}/`,
        `${HOME}/code-studio-port/${TOKEN}/`, `https://evil.example/code-studio-port/${TOKEN}/`, `/code-studio-port/${TOKEN}/\n`, ` /code-studio-port/${TOKEN}/`,
        `/\t/evil.example/code-studio-port/${TOKEN}/`, 'about:blank', 'javascript:alert(1)', null, undefined, {}, 7
    ]) assert.equal(rights('path', url), null, String(url));
});

test('a page on another host keeps its own origin', () => {
    const own = [...BASE, 'allow-same-origin'].sort();
    assert.deepEqual(rights('gateway', 'https://studio-8080.apps.example.net/__aurago/open?launch=x'), own);
    assert.deepEqual(rights('gateway', 'https://studio-8080.apps.example.net:8443/', 'https://aurago.example.com:8443'), own);
    for (const home of ['http://localhost:8088', 'http://127.0.0.1:8088', 'https://localhost:8443']) assert.deepEqual(rights('localhost', `http://${LOCAL}:8088/admin`, home), own, home);
});

test('no way of writing the host of AuraGo gets an origin', () => {
    const same = [
        'https://aurago.example.com/', 'https://AURAGO.Example.COM/', 'https://aurago.example.com:443/', 'HTTPS://aurago.example.com', 'https://aurago.example.com./', 'https://aurago.example.com.:443/',
        'https://aurago.example.com:8443/', 'http://aurago.example.com/', 'http://aurago.example.com:8080/', 'https://aurago%2eexample.com/', 'https://aurago.example\u3002com/',
        'https://user@aurago.example.com/', 'https://user:pass@studio.apps.example.net/', 'https://@studio.apps.example.net/', 'https://studio.apps.example.net@aurago.example.com/',
        'https:aurago.example.com/', 'https:/aurago.example.com/', 'https:///aurago.example.com/', 'https:\\\\aurago.example.com/', '//aurago.example.com/', '//studio.apps.example.net/',
        '/', '/desktop', `/code-studio-port/${TOKEN}/`, '', 'desktop', 'about:blank', 'about:srcdoc', 'javascript:alert(1)', 'data:text/html,<p>x', `blob:${HOME}/0f1e`, 'file:///etc/hosts',
        'ftp://studio.apps.example.net/', 'https://', 'https://:443/', 'https://studio.apps.example.net:99999/', 'https://studio .apps.example.net/', ' https://studio.apps.example.net/',
        'ht\ntps://aurago.example.com/', 'https://studio.apps.example.net\t/', 'https://studio.apps.example.net./', null, undefined, 1, ['https://studio.apps.example.net/']
    ];
    for (const mode of ['gateway', 'localhost']) for (const url of same) assert.equal(rights(mode, url), null, `${mode} ${url}`);
    // The page itself can be open under a strange spelling of its host.
    assert.equal(rights('gateway', 'https://aurago.example.com/', 'https://AuraGo.example.com.:443'), null);
});

test('all names of this computer are one computer', () => {
    for (const home of ['http://localhost:8088', 'http://127.0.0.1:8088', 'http://[::1]:8088', 'http://0.0.0.0:8088', 'http://[::ffff:127.0.0.1]:8088', 'http://127.1:8088']) {
        for (const host of ['localhost', '127.0.0.1', '127.1', '0x7f.1', '2130706433', '[::1]', '[::]', '[0:0:0:0:0:0:0:1]', '[::ffff:127.0.0.1]', '[::127.0.0.1]', '[::ffff:0.0.0.0]', '0.0.0.0', 'LOCALHOST']) assert.equal(rights('gateway', `http://${host}:8088/`, home), null, `${home} ${host}`);
    }
});

test('localhost mode shows only the names AuraGo makes', () => {
    for (const host of ['studio.apps.example.net', 'localhost:9000', 'evil.localhost:8088', 'cs-1.localhost:8088', LOCAL + '.evil.example:8088', 'x.' + LOCAL + ':8088', LOCAL + '.:8088'])
        assert.equal(rights('localhost', `http://${host}/`, 'http://127.0.0.1:8088'), null, host);
});

test('a mode nobody knows, a page without an origin and a step down from HTTPS show nothing', () => {
    for (const mode of ['', 'Gateway', 'direct', undefined, null, '__proto__', 'constructor']) assert.equal(rights(mode, 'https://studio.apps.example.net/'), null, String(mode));
    for (const home of ['null', '', 'file://', 'about:blank', undefined]) for (const [mode, url] of [['gateway', 'https://studio.apps.example.net/'], ['path', `/code-studio-port/${TOKEN}/`]]) assert.equal(PORTS.frameSandbox(mode, url, home), null, String(home));
    assert.equal(rights('gateway', 'http://studio.apps.example.net/'), null);
});

test('no rights beyond the list, in no mode', () => {
    const all = [rights('path', `/code-studio-port/${TOKEN}/`), rights('gateway', 'https://studio.apps.example.net/'), rights('localhost', `http://${LOCAL}:1/`)].flat();
    assert.ok(all.every(word => [...BASE, 'allow-same-origin'].includes(word)), all.join(' '));
});

test('the field takes paths and no addresses', () => {
    const good = { '': '/', '  ': '/', '/': '/', '/admin': '/admin', admin: '/admin', '?page=2': '/?page=2', '#top': '/#top', '/a/b.html?next=//x&y=../z#..': '/a/b.html?next=//x&y=../z#..', '/..a/b..': '/..a/b..', '/a:b': '/a:b', '/%20': '/%20', '/a?x=%zz': '/a?x=%zz' };
    for (const [typed, want] of Object.entries(good)) assert.equal(PORTS.pagePath(typed), want, typed);
    for (const typed of [
        '//evil', '///evil', '\\\\evil', '/\\evil', '\\evil', 'http:', 'http://evil', 'HTTPS://evil', 'javascript:alert(1)', 'data:,x', 'localhost:8080', '/a\nb', '/a\r\nHost: x', '\n/a', '/a\t', '/a\x00', '/a\x7f',
        '..', '../x', '/..', '/a/../b', '/a/..', '/%2e%2e/x', '/.%2E/x', '/a%2f..%2fb', '/%zz', '/%', '/..' + String.fromCharCode(0xd800)
    ]) assert.equal(PORTS.pagePath(typed), null, JSON.stringify(typed));
});

test('only the exact form of the error page is a message', () => {
    assert.equal(PORTS.messageCode({ type: 'aurago:port-error', code: 'port_refused' }), 'port_refused');
    for (const data of [null, 'port_refused', 7, [], {}, { type: 'aurago:port-error' }, { type: 'port-error', code: 'port_refused' }, { type: 'aurago:port-error', code: ['port_refused'] }, { type: 'aurago:port-error', code: '<b>x</b>' },
        { type: 'aurago:port-error', code: 'x'.repeat(41) }, { type: 'aurago:port-error', code: '' }]) assert.equal(PORTS.messageCode(data), '', JSON.stringify(data));
});

// The proxy itself, where its source lies in the same tree.
const SERVER = path.join(__dirname, '../../../../../internal/server');
test('a page can only say what the proxy of a port says', { skip: !fs.existsSync(path.join(SERVER, 'code_studio_port_proxy.go')) && 'the server is not in this tree' }, () => {
    const source = name => fs.readFileSync(path.join(SERVER, name), 'utf8');
    const said = new Set(['code_studio_port_proxy.go', 'code_studio_port_address.go', 'code_studio_port_dial.go', 'code_studio_ports_detect.go', 'code_studio_tunnel.go']
        .flatMap(name => Array.from(source(name).matchAll(/(?:\bCode:|codeStudioCodeNoTunnel\s*=)\s*"([a-z_]+)"/g), match => match[1])));
    if (/Code: "container_changed"/.test(source('code_studio_process_local.go'))) said.add('container_changed');
    assert.deepEqual([...said].sort(), Array.from(PORTS.PAGE_CODES).sort());
});

test('the login and the rules are nothing a page can speak about', () => {
    for (const code of ['unauthorized', 'access_revoked', 'desktop_readonly', 'desktop_disabled', 'code_studio_disabled', 'docker_disabled', 'docker_readonly', 'ports_too_many', 'invalid_path', 'invalid_port', 'invalid_json', 'constructor', '']) assert.equal(PORTS.isPageCode(code), false, code);
    for (const code of PORTS.PAGE_CODES) assert.ok(PORTS.isPageCode(code) && CODES.codesOf('port').includes(code), code);
});

test('the keyboard goes into the page only with the user', () => {
    const given = facts => PORTS.keyboardIsGiven(facts);
    assert.equal(given({}), false, 'nobody was there');
    assert.equal(given({ over: true }), true, 'a press after the mouse came');
    assert.equal(given({ over: true, typed: true }), false, 'the mouse only rests there while somebody types');
    assert.equal(given({ typed: true }), false);
    assert.equal(given({ typed: true, tab: true }), true, 'Tab');
    assert.equal(given({ over: true, typed: true, pressed: true }), true, 'a press without a move, long after the last key');
    assert.deepEqual([given({ finger: true }), given({ finger: true, typed: true })], [true, false], 'a tap');
});

test('a page that takes the keyboard twice within a minute has to go', () => {
    assert.deepEqual([[], [5], [5, 59000], [5, 60005], [5, 70000, 71000], [5, 6, 70000]].map(times => PORTS.takenTooOften(times)), [false, false, true, false, true, false]);
});

test('addresses of the workspace itself', () => {
    const local = { 'http://localhost:5173/a?b#c': [5173, '/a?b#c'], 'http://127.0.0.1:8080': [8080, '/'], 'https://0.0.0.0/': [443, '/'], 'http://[::]:3000/': [3000, '/'], 'http://app.localhost:80/': [80, '/'] };
    for (const [url, [port, start]] of Object.entries(local)) assert.deepEqual(plain(PORTS.localAddress(url)), { port, path: start }, url);
    for (const url of ['http://example.com:8080/', 'http://localhost.example.com/', 'ftp://localhost/', 'localhost:8080', '', null]) assert.equal(PORTS.localAddress(url), null, String(url));
    const typed = { 8080: [8080, '/'], ':8080': [8080, '/'], ' 8080/admin ': [8080, '/admin'], 'localhost:3000': [3000, '/'], 'localhost:3000/a?b': [3000, '/a?b'], 'http://127.0.0.1:5173/': [5173, '/'] };
    for (const [text, [port, start]] of Object.entries(typed)) assert.deepEqual(plain(PORTS.typedPort(text)), { port, path: start }, text);
    for (const text of ['', '0', '65536', '99999', 'abc', 'example.com:80', 'http://example.com', '80 80', '-1', '8080//evil', '8080\\evil', 'localhost:x']) assert.equal(PORTS.typedPort(text), null, text);
});

test('what the server lists is read with care', () => {
    const list = PORTS.readPorts([{ port: 8080, pid: 12, process: 'node\u202e\n', run_id: 'r1', addresses: ['127.0.0.1'] }, { port: '80' }, { port: 0 }, { port: 70000 }, null, { port: 8080, process: 'twice' }, { port: 22 }]);
    assert.deepEqual(plain(list), [{ port: 22, pid: 0, process: '', run_id: '', debug_session: '', addresses: [] }, { port: 8080, pid: 12, process: 'node•', run_id: 'r1', debug_session: '', addresses: ['127.0.0.1'] }]);
    assert.equal(PORTS.readPorts([{ port: 80, debug_session: 'd1' }])[0].debug_session, 'd1');
    assert.equal(PORTS.readPorts([{ port: 80, debug_session: 1 }])[0].debug_session, '');
    for (const nothing of [null, undefined, {}, 'x']) assert.deepEqual(plain(PORTS.readPorts(nothing)), []);
});

const entry = (port, more) => ({ port, pid: 10, process: 'node', run_id: '', debug_session: '', addresses: ['127.0.0.1'], ...more });

test('what has come, gone and started again', () => {
    const before = [entry(80), entry(90), entry(100)];
    const after = [entry(90, { pid: 11 }), entry(100), entry(110)];
    const { came, went, again, changed } = PORTS.diffPorts(before, after);
    assert.deepEqual([came, went, again].map(list => Array.from(list, item => item.port)), [[110], [80], [90]]);
    assert.equal(changed, true);
    assert.equal(PORTS.diffPorts(before, plain(before)).changed, false);
});

test('a restart is no stranger, and somebody else is', () => {
    const run = { id: 'r1', entry: '|npm:dev', name: 'dev' };
    const page = { entry: entry(80, { run_id: 'r1' }), owner: PORTS.ownerOf(entry(80), run) };
    const now = (more, owner) => PORTS.whatHappened(page, more && entry(80, more), owner);
    assert.equal(now(null), 'gone');
    assert.equal(now({ run_id: 'r1' }, page.owner), 'same');
    assert.equal(now({ run_id: 'r2' }, PORTS.ownerOf(entry(80), { id: 'r2', entry: '|npm:dev', name: 'dev' })), 'again', 'a new container can give the same pid');
    assert.equal(now({ run_id: 'r1', pid: 11 }, page.owner), 'again', 'the program has restarted itself');
    assert.equal(now({ debug_session: 'd1' }, PORTS.ownerOf(entry(80), { id: 'd1', entry: '|npm:dev', name: 'dev' })), 'again', 'the same entry at the debugger');
    assert.equal(now({ run_id: 'r3', pid: 11 }, PORTS.ownerOf(entry(80), { id: 'r3', entry: '|npm:other', name: 'other' })), 'other');
    assert.equal(now({ pid: 11 }, PORTS.ownerOf(entry(80, { process: 'python3' }), null)), 'other');
    assert.equal(PORTS.whatHappened({ entry: null, owner: '' }, entry(80), 'x'), 'same', 'the first look at it');
});

test('what is offered', () => {
    const run = { state: 'running', kind: 'run' };
    for (const port of [80, 3000, 5173, 8080, 32767]) assert.equal(PORTS.isOffered(entry(port), run), true, port);
    for (const port of [3306, 5432, 6379, 11211, 27017, 9229, 32768, 50000]) assert.equal(PORTS.isOffered(entry(port), run), false, port);
    assert.equal(PORTS.isOffered(entry(50000), run, new Set([50000])), true, 'its output has named it');
    assert.equal(PORTS.isOffered(entry(5432), run, new Set([5432])), false, 'a database stays one');
    assert.equal(PORTS.isOffered(entry(8080), null), false, 'nobody knows whose it is');
    for (const more of [{ state: 'exited' }, { state: 'lost' }, { kind: 'test' }, { kind: 'clone' }]) assert.equal(PORTS.isOffered(entry(8080), { ...run, ...more }), false, JSON.stringify(more));
    assert.deepEqual(Array.from(PORTS.offeredFirst([entry(3000), entry(5173), entry(80)], new Set([5173])), item => item.port), [5173, 80, 3000]);
});

test('addresses in the output', () => {
    const says = {
        '  \x1b[32m\u279c\x1b[39m  Local:   \x1b[36mhttp://localhost:\x1b[1m5173\x1b[22m/\x1b[39m': [5173], 'listening on :8080': [8080], 'Listening on http://0.0.0.0:8000 (CTRL + C to quit)': [8000], 'Server on port 3000.': [3000],
        'http://[::1]:4321/': [4321], '{"addr":"127.0.0.1:49152"}': [49152], 'http://build-box:9000/x http://localhost:9001': [9000, 9001], 'PORT=4000': [4000],
        '12:30:45 main.go:42: ready in 300 ms': [], 'error TS2304 at app.ts:12:5': [], 'localhost:99999': [], 'sha256:123456789': []
    };
    for (const [text, want] of Object.entries(says)) assert.deepEqual(Array.from(PORTS.portsIn(text)), want, text);
});

test('the pauses between two questions', () => {
    const now = 1e12;
    const pause = (age, failures) => PORTS.pollDelay({ now, since: now - age, failures });
    assert.deepEqual([0, 9999, 10000, 59999, 60000, 1e9].map(age => pause(age)), [1000, 1000, 3000, 3000, 10000, 10000]);
    assert.equal(PORTS.pollDelay({ now }), 10000, 'nothing has started');
    assert.deepEqual([1, 2, 3, 4, 5, 6, 99].map(failures => pause(0, failures)), [2000, 4000, 8000, 16000, 30000, 30000, 30000]);
    assert.equal(pause(1e9, 1), 10000, 'an error never makes it faster');
});

test('who can reach a port', () => {
    const say = (addresses, remote) => (PORTS.audienceText(addresses, remote) || {}).key;
    for (const address of ['127.0.0.1', '::1', '127.0.1.1', '::ffff:127.0.0.1']) assert.equal(say([address], true), 'codeStudio.portAudienceOwn', address);
    for (const address of ['0.0.0.0', '::']) assert.deepEqual([say(['127.0.0.1', address], true), say([address], false)], ['codeStudio.portAudienceNetwork', 'codeStudio.portAudienceContainer'], address);
    assert.deepEqual(plain(PORTS.audienceText(['127.0.0.1', '192.0.2.1'], true)).vars, { address: '192.0.2.1' });
    assert.equal(say([]), undefined);
});

test('each code of the server has a way on or says enough by itself', () => {
    const steps = { port_not_listening: 'start output retry', port_refused: 'start output retry', port_expired: 'reopen', port_timeout: 'retry', port_connection_lost: 'retry', ports_unavailable: 'retry', tunnel_unavailable: 'retry', container_changed: 'retry', ports_busy: 'retry', ports_too_many: 'retry',
        port_https: 'output', port_not_http: 'output', port_headers_too_large: 'output', port_redirect_invalid: 'output', port_redirect_blocked: 'output', port_not_loopback: 'output retry', unauthorized: 'sign-in retry', port_forwarding_disabled: 'retry' };
    const silent = ['ports_unsupported', 'invalid_port', 'invalid_path', 'forbidden_origin', 'no_service_worker', 'desktop_readonly'];
    for (const code of CODES.codesOf('port')) {
        const info = PORTS.portErrorInfo(code);
        assert.equal(info.steps.join(' '), silent.includes(code) ? '' : steps[code] || 'retry', code);
        assert.equal(info.place, code === 'invalid_path' ? 'path' : ['forbidden_origin', 'no_service_worker'].includes(code) ? 'note' : 'page', code);
    }
    assert.deepEqual(Array.from(CODES.codesOf('port')).filter(code => PORTS.portErrorInfo(code).late).sort(), ['port_connection_lost', 'port_not_listening', 'port_refused'], 'only these can be over by themselves');
    assert.ok(PORTS.portErrorInfo('port_not_loopback').hint && PORTS.portErrorInfo('port_forwarding_disabled').hint);
    assert.deepEqual(plain(PORTS.portErrorInfo('constructor')), { steps: ['retry'], waits: false, late: false, place: 'page', hint: null });
});

test('modes, reasons and limits have words', () => {
    for (const mode of ['gateway', 'localhost', 'path']) {
        assert.ok(PORTS.modeText(mode));
        for (const limit of PORTS.limitsOf(mode)) assert.equal(PORTS.limitText(limit).key, 'codeStudio.portLimit_' + limit);
    }
    assert.deepEqual([PORTS.limitsOf('path').length, PORTS.limitsOf('gateway').join(), PORTS.limitsOf('').length], [6, 'script_cookies', 0]);
    assert.deepEqual(['preview_domain_missing', 'https_required', 'login_disabled', 'local_browser', 'toString'].map(PORTS.wayOut), ['domain', 'https', 'login', '', '']);
    for (const none of ['', 'toString', undefined]) assert.deepEqual([PORTS.modeText(none), PORTS.reasonText(none), PORTS.limitText(none)], [null, null, null]);
});
