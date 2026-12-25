// The events of a test run: what comes in pieces, broken or forged, and how fast it is read.
// Run: node --test ui/js/desktop/apps/code-studio/test-events.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { E, plain, index, textOf, readRun, readSample } = require('./test-samples.fixture.cjs');

const SIGN = String.fromCharCode(0x1e);
const ESC = String.fromCharCode(0x1b);
const KEY = 'k1';
const line = (event, key = KEY) => `${SIGN}aurago-test:${key} ${JSON.stringify(event)}\n`;
const end = (name, more = {}) => ({ type: 'end', name, path: [], file: 'a.test.js', line: 1, state: 'passed', ms: 1, ...more });
const finish = { type: 'finish' };
const read = (text, { size, code = 0, runs } = {}) => readRun('lines', { key: KEY, runs }, size ? text.match(new RegExp(`[^]{1,${size}}`, 'g')) : [text], { state: 'exited', exit_code: code });

test('every recording gives the same in pieces of 1, 7 and 4096 signs', () => {
    // The output of a test may come in more than one event. What it says stays the same.
    const outline = ({ events, text }) => {
        const said = {};
        events.forEach(event => { if (event.type === 'output') said[event.id] = (said[event.id] || '') + event.text; });
        return { text, said, events: events.filter(event => event.type !== 'output') };
    };
    for (const name of Object.keys(index)) {
        const whole = outline(readSample(name));
        for (const size of [1, 7, 4096]) assert.deepEqual(outline(readSample(name, { size })), whole, `${name} in pieces of ${size}`);
    }
});

test('nothing but the lines of the helper is missing in the output', () => {
    const colours = new RegExp(`${ESC}\\[[0-9;]*m`, 'g');
    for (const [name, { format }] of Object.entries(index)) {
        if (format !== 'lines' && format !== 'jest-json') continue;
        const events = new RegExp(`${SIGN}aurago-test:recorded [^\\n]*\\n`, 'g');
        assert.equal(readSample(name).text, textOf(name).replace(events, '').replace(colours, ''), name);
    }
});

test('an event behind half a line of a test, and the line goes on behind it', () => {
    const { events, text } = read(`half a line${line(end('a'))} and the rest\n${line(finish)}`);
    assert.deepEqual([events.length, events[0].name, text], [1, 'a', 'half a line and the rest\n']);
});

test('output comes at once, only the beginning of an event waits', () => {
    const parser = E.createTestParser('lines', { key: KEY });
    assert.equal(parser.push('no line break yet').text, 'no line break yet');
    assert.equal(parser.push('more' + SIGN).text, 'more');
    assert.equal(parser.push('aurago-test:').text, '');
    assert.equal(parser.push('else').text, SIGN + 'aurago-test:else', 'it was none');
    assert.equal(parser.push(`red ${ESC}[3`).text, 'red ');
    assert.equal(parser.push('1mtext').text, 'text');
});

test('what looks like an event stays output', () => {
    const forged = [
        line(end('forged'), 'k2'), line(end('forged'), ''), line(end('forged')).slice(1), line(end('forged'), KEY + '1'),
        '{"type":"end","name":"forged","path":[],"state":"passed"}\n', `${SIGN}\n`, `${SIGN}${SIGN}aurago\n`
    ].join('');
    const { events, text } = read(forged + line(end('real')) + line(finish));
    assert.deepEqual(events.map(event => event.name), ['real']);
    assert.equal(text, forged);
    for (const sample of ['node-all', 'vitest-all', 'jest-all', 'pytest-all', 'unittest-all']) {
        const { tests, text: all } = readSample(sample);
        assert.ok(!tests.some(({ name }) => name === 'forged'), sample);
        assert.match(all, /aurago-test:/, `${sample} shows what the test has printed`);
    }
});

test('a line that something has cut into is shown, and the run is not complete', () => {
    const { events, text } = read(`${SIGN}aurago-test:${KEY} {"type":"end","na oops\n${line(end('next'))}${line(finish)}`);
    assert.deepEqual(events.map(event => event.code || event.name), ['incomplete', 'next']);
    assert.match(text, /oops/);
    // JSON, but none that the helpers write.
    for (const odd of ['null', '7', '[]', '{}', '{"type":"end"}', '{"type":"end","name":1,"path":[]}', '{"type":"end","name":"a","path":[1],"state":"passed"}', '{"type":"end","name":"a","path":[],"state":"green"}', '{"type":"notice","code":"else"}']) {
        const { events: some, text: said } = read(`${SIGN}aurago-test:${KEY} ${odd}\n${line(finish)}`);
        assert.deepEqual([some.map(event => event.code), said.includes(odd)], [['incomplete'], true], odd);
    }
});

test('signs that are none, foreign line ends and very long lines', () => {
    const odd = `a${String.fromCharCode(0xfffd)}b${String.fromCharCode(0)}c\r\nd\re${String.fromCharCode(0xd83d)}\n`;
    const { events, text } = read(odd + line(end('ä \u{1f6f0} "quoted" \\ \n $HOME')) + line(finish), { size: 3 });
    assert.equal(text, odd);
    assert.equal(events[0].name, 'ä \u{1f6f0} "quoted" \\ \n $HOME');
    const long = 'x'.repeat(3 * 1024 * 1024);
    assert.equal(read(long + '\n' + line(finish), { size: 65536 }).text.length, long.length + 1);
    // An event without an end does not swallow the run.
    const lost = read(`${SIGN}aurago-test:${KEY} {"type":"end","name":"${long}`, { size: 65536 });
    assert.ok(lost.text.length > long.length);
    assert.deepEqual(lost.notices.map(({ code }) => code), ['incomplete']);
});

test('after a gap it goes on with the next whole line', () => {
    const parser = E.createTestParser('lines', { key: KEY });
    parser.push(line(end('before')) + line(end('lost')).slice(0, 30));
    assert.deepEqual(plain(parser.gap().events).map(({ code }) => code), ['incomplete']);
    assert.deepEqual(plain(parser.push('"name":"half","path":[]}')), { events: [], text: '' });
    const after = parser.push(`\nseen\n${line(end('after'))}`);
    assert.deepEqual([plain(after.events).map(({ name }) => name), after.text], [['after'], 'seen\n']);
    parser.gap();
    assert.deepEqual(plain(parser.push(`half${line(end('at once'))}`).events).map(({ name }) => name), ['at once'], 'an event is a beginning too');
    assert.deepEqual(plain(parser.end({ state: 'exited', exit_code: 0 }).events), [], 'said once');
    // The same for every tool: no result is made up.
    for (const [name, { format, context }] of Object.entries(index)) {
        const all = textOf(name);
        const whole = new Map(readSample(name).tests.map(({ id, state }) => [id, state]));
        const cut = E.createTestParser(format, { ...context });
        const third = Math.floor(all.length / 3);
        const parts = [cut.push(all.slice(0, third)), cut.gap(), cut.push(all.slice(2 * third)), cut.end({ state: 'exited', exit_code: 1 })];
        for (const event of plain(parts.flatMap(part => part.events))) {
            // The second test of a name is counted. Behind a gap nobody can know which one it is.
            if (event.type === 'end' && !event.group && !/#\d+$/.test(event.id) && !['jest-json', 'lines'].includes(format)) assert.ok(whole.has(event.id), `${name}: ${event.id}`);
        }
    }
});

test('whatever is broken in the output, nothing throws and what a test gave is a result or none', () => {
    // The same damage in every run of this test.
    let seed = 7;
    const random = below => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return Math.floor(seed / 2147483648 * below);
    };
    const damages = [
        text => { const at = random(text.length); return text.slice(0, at) + text.slice(at + 1 + random(200)); },
        text => { const at = random(text.length); return text.slice(0, at) + text.slice(random(text.length)); },
        text => { const at = random(text.length); return text.slice(0, at) + ['\n', '"', '{', '}', SIGN, ESC + '[', '\\', '\r', String.fromCharCode(0)][random(9)] + text.slice(at); },
        text => { const some = 2 + random(9); let n = 0; return text.replace(/":\s*"(?:[^"\\]|\\.)*"/g, all => (++n % some ? all : ['":7', '":null', '":[]', '":{}', '":""', '":true'][random(6)])); },
        text => { const some = 2 + random(9); let n = 0; return text.replace(/\n/g, all => (++n % some ? all : '')); }
    ];
    for (const name of Object.keys(index)) {
        for (let round = 0; round < 25; round += 1) {
            const damage = damages[round % damages.length];
            const { tests, notices } = readSample(name, { change: damage, size: [Infinity, 777][round % 2] });
            for (const { state, failure, path } of tests) assert.ok(['passed', 'failed', 'skipped'].includes(state) && Array.isArray(path) && (!failure || typeof failure.message === 'string'), name);
            for (const { text, file, line: at } of notices) assert.ok(typeof text === 'string' && typeof file === 'string' && Number.isFinite(at), name);
        }
    }
});

test('the end: complete, not complete, failed outside of the tests', () => {
    const codes = result => result.notices.map(({ code }) => code);
    assert.deepEqual(codes(read(line(end('a')) + line(finish))), []);
    assert.deepEqual(codes(read(line(end('a')))), ['incomplete'], 'the tool never said that it is done');
    assert.deepEqual(codes(read(line(end('a')) + line(finish), { runs: 2 })), ['incomplete'], 'one of two commands');
    assert.deepEqual(codes(read(line(end('a')) + line(finish) + line(finish), { runs: 2 })), []);
    assert.deepEqual(codes(read(line(end('a')) + line(finish), { code: 1 })), ['run_error'], 'for example too little coverage');
    assert.deepEqual(codes(read(line(end('a', { state: 'failed' })) + line(finish), { code: 1 })), []);
    const open = read(line({ ...end('a'), type: 'start' }));
    assert.deepEqual([open.open.length, open.tests.length], [1, 0]);
    // Without a format everything is output.
    const { events, text } = readRun('', {}, ['npm test\n', line(end('a'))], { state: 'exited', exit_code: 1 });
    assert.deepEqual([events.map(({ code }) => code), text], [['run_error'], 'npm test\n' + line(end('a'))]);
});

test('an event has every field, whatever the helper left out', () => {
    const { events } = read(line({ type: 'end', name: 'a', path: ['b'], file: 'c.js', state: 'failed', n: 2, groups: 0, failure: { message: 'no', expected: '1', actual: '2', labels: ['left', 'right'], line: -3 } }) + line({ type: 'end', name: 'a', path: ['b'], file: 'c.js', state: 'passed', failure: { message: 'no' }, ms: 'soon' }) + line(finish));
    assert.deepEqual(events[0], {
        type: 'end', id: '["c.js","b","a"]#2', name: 'a', path: ['b'], file: 'c.js', line: 0, place: 'c.js', n: 2, groups: 0, state: 'failed', ms: null, cached: false,
        failure: { message: 'no', file: '', line: 0, from: 'runner', stack: '', expected: '1', actual: '2', labels: ['left', 'right'] }
    });
    assert.deepEqual([events[1].id, events[1].failure, events[1].ms], ['["c.js","b","a"]', null, null]);
});

test('colours and other orders for a terminal are no text', () => {
    const orders = `${ESC}[31mred${ESC}[0m ${ESC}]8;;https://example.com${ESC}\\link${ESC}]8;;${String.fromCharCode(7)} ${ESC}(Bplain${ESC}[2K`;
    for (const size of [1, 2, 5, 100]) assert.equal(read(orders + '\n' + line(finish), { size }).text, 'red link plain\n');
    assert.equal(read(`${ESC}[31`).text, '[31', 'an order that never ends is text');
});

test('the workspace file of what a tool has named', () => {
    const file = (name, context) => E.workspaceFile(name, context);
    assert.equal(file('src/a.js'), 'src/a.js');
    assert.equal(file('./src/../a.js', { dir: 'web' }), 'web/a.js');
    assert.equal(file('../lib/a.js', { dir: 'web' }), 'lib/a.js');
    assert.equal(file('/workspace/web/a.js', { dir: 'web' }), 'web/a.js');
    assert.equal(file('/workspace/lib/a.js', { dir: 'web' }), 'lib/a.js');
    assert.equal(file('/home/me/orbit/web/a.js', { dir: 'web', cwd: '/home/me/orbit/web' }), 'web/a.js', 'on another computer');
    assert.equal(file('/srv/link/a.js', { dir: 'web', cwd: '/srv/link' }), 'web/a.js', 'the folder has another name there');
    assert.equal(file('C:\\work\\orbit\\src\\a.rs', { cwd: 'C:\\work\\orbit' }), 'src/a.rs');
    for (const outside of ['', '/usr/lib/node/x.js', '../../etc/passwd', '/workspace-other/a.js', '/workspace/../etc/passwd']) assert.equal(file(outside, { dir: '' }), '', outside);
});

test('a long run is read in portions, in order, and none of them is longer than the page can spare', () => {
    const planned = [];
    let clock = 0;
    const results = [];
    const parser = { push: text => { clock += 5; return { events: [text.length], text }; }, gap: () => ({ events: ['gap'], text: '' }), end: () => ({ events: ['end'], text: '' }) };
    const feed = E.createTestFeed(parser, result => results.push(result), { budget: 8, now: () => clock, schedule: run => planned.push(run) });
    feed.push('');
    assert.equal(planned.length, 0);
    feed.push('a'.repeat(40000));
    feed.gap();
    feed.push('b');
    feed.end({});
    assert.deepEqual([planned.length, feed.waiting() > 40000], [1, true], 'one step is planned, however much came');
    while (planned.length) planned.shift()();
    assert.equal(feed.waiting(), 0);
    assert.deepEqual(results.flatMap(({ events }) => events), [...Array(9).fill(4096), 3136, 'gap', 1, 'end']);
    assert.deepEqual(results.map(({ isAtEnd }) => isAtEnd), results.map((_, at) => at === results.length - 1));
    assert.equal(results.map(({ text }) => text).join(''), 'a'.repeat(40000) + 'b');
    assert.equal(results[0].events.length, 1, 'a second piece of 5 ms would not fit into 8');
});

test('one portion for each picture of the page, and at once in a tab that is hidden', () => {
    const waiting = { frames: [], timers: new Map(), messages: [] };
    let number = 0;
    const port = {};
    const page = {
        window: {}, document: { hidden: false }, performance: { now: () => 0 }, requestAnimationFrame: run => waiting.frames.push(run),
        setTimeout: (run, ms) => { waiting.timers.set(number += 1, [run, ms]); return number; }, clearTimeout: id => waiting.timers.delete(id),
        MessageChannel: function channel() { this.port1 = port; this.port2 = { postMessage: () => waiting.messages.push(1) }; }
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'test-events.js'), 'utf8'), page);
    const seen = [];
    const results = [];
    const parser = { push: text => { seen.push(text); return { events: [], text }; } };
    let clock = 0;
    const feed = page.window.CodeStudioTestEvents.createTestFeed(parser, result => results.push(result), { now: () => { clock += 4; return clock; } });
    feed.push('a'.repeat(9000));
    assert.deepEqual([seen.length, waiting.frames.length, waiting.messages.length, [...waiting.timers.values()].map(([, ms]) => ms)], [0, 1, 0, [250]]);
    waiting.frames.shift()();
    assert.deepEqual([seen.length, results.length, waiting.frames.length, waiting.timers.size], [1, 1, 1, 1], 'then it waits for the next one');
    // The page gets hidden before the picture comes: the timer goes on, and later a picture that still came does nothing twice.
    page.document.hidden = true;
    const late = waiting.frames.shift();
    const [[id, [timer]]] = waiting.timers;
    waiting.timers.delete(id);
    timer();
    assert.deepEqual([seen.length, waiting.messages.length, waiting.frames.length, waiting.timers.size], [2, 1, 0, 0]);
    port.onmessage();
    late();
    assert.deepEqual([seen.join('').length, feed.waiting(), waiting.messages.length], [9000, 0, 1]);
});

// 100,000 results at once, as after a reload of the page: no portion may take 8 ms. The numbers are printed. Only the usual
// portion is checked, because a computer with other work takes even an empty loop away for longer than that.
for (const [format, make] of [
    ['lines', at => line(end(`test ${at}`, { path: ['notes'], failure: null }))],
    ['go-json', at => `{"Time":"2026-12-25T10:00:00Z","Action":"${at % 2 ? 'pass' : 'run'}","Package":"example.com/orbit/a","Test":"Test${at >> 1}"${at % 2 ? ',"Elapsed":0.01' : ''}}\n`],
    ['rust-text', at => (at ? '' : '     Running unittests src/lib.rs (target/debug/deps/orbit-0123456789abcdef)\n\nrunning 100000 tests\n') + `test tests::adds_${at} ... ok\n`]
]) {
    test(`100,000 lines of ${format} never hold up the page`, async t => {
        const text = Array.from({ length: 100000 }, (_, at) => make(at)).join('');
        const parser = E.createTestParser(format, { key: KEY, module: 'example.com/orbit' });
        const steps = [];
        let events = 0;
        await new Promise(done => {
            const feed = E.createTestFeed(parser, result => {
                events += result.events.length;
                if (result.isAtEnd) done();
            }, { now: () => performance.now(), schedule: run => setImmediate(() => { const at = performance.now(); run(); steps.push(performance.now() - at); }) });
            for (let at = 0; at < text.length; at += 32768) feed.push(text.slice(at, at + 32768));
            feed.end({ state: 'exited', exit_code: 0 });
        });
        assert.ok(events >= 100000, `${events} events`);
        const sorted = [...steps].sort((a, b) => a - b);
        const [half, most, longest] = [0.5, 0.99, 1].map(part => sorted[Math.ceil(sorted.length * part) - 1].toFixed(1));
        t.diagnostic(`${(text.length / 1024 / 1024).toFixed(1)} MB, ${events} events in ${sorted.length} portions: half of them up to ${half} ms, 99 of 100 up to ${most} ms, the longest ${longest} ms, together ${Math.round(steps.reduce((a, b) => a + b, 0))} ms`);
        assert.ok(Number(half) < 8, `half of the portions took up to ${half} ms`);
    });
}

test('output that is made to be slow is read as fast as any other', () => {
    // A test prints what it wants. Each of these once took a time that grew with the square of its length or more: minutes for
    // 100 KB. Now it is some milliseconds, so the limit is far away also on a computer that is busy.
    const fill = unit => unit.repeat(Math.floor(200 * 1024 / unit.length));
    const cargo = said => `     Running unittests src/lib.rs (target/debug/deps/a-1)\n\nrunning 1 test\ntest a ... FAILED\n\nfailures:\n\n---- a stdout ----\n${said}x y\n\nfailures:\n    a\n\ntest result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n`;
    const go = (Output, Test = 'TestA') => [{ Action: 'run' }, { Action: 'output', Output }, { Action: 'fail' }].map(event => JSON.stringify({ ...event, Package: 'a', Test }) + '\n').join('') + '{"Action":"fail","Package":"a"}\n';
    const said = message => go('    a_test.go:3: ' + message);
    const report = failure => line({ type: 'report', name: '/w/a.test.js', assertionResults: [{ ancestorTitles: [], title: 'a', status: 'failed', failureMessages: [failure] }] }) + line(finish);
    const panic = "thread 'a' panicked at ";
    const shapes = {
        'rust-text': {
            panics: cargo(fill(`${panic}'', \n`)), 'panics in a line': cargo(fill("thread '' panicked at '', a:1:1")), 'ends of a name': cargo("thread '" + fill("' panicked at '")), commas: cargo(`${panic}'` + fill("', ")),
            'blank lines': cargo(`${panic}a:1:1:\nassertion \`left == right\` failed\n  left: 1${fill('\n')}`), programs: ' Running ' + fill(' (') + '\n', 'tests in comments': `   Doc-tests a\n\nrunning 1 test\ntest ${fill('.a - ')}(line 3) ... ok\n`
        },
        'go-json': {
            got: said(fill('got ')), values: said('got "a" ' + fill('"a" ')), equals: said(fill(' = 1')), legend: said(fill('-want ') + '\n'), testify: said('\n\tError Trace:\ta_test.go:3\n\tError:      \tNot equal:\n' + fill('\t            \texpected: 1\n')),
            examples: go(fill('got:\n'), 'ExampleA'), frames: go('=== a' + fill(' ') + '\nx'), slashes: go('a', 'TestA' + fill('/').slice(0, 20000))
        },
        'jest-json': { places: report('Error: a\n    at ' + fill('(') + '\n    at x'), 'blank lines': report('Error: a' + fill('\n') + 'x') },
        lines: { signs: fill(SIGN), marks: fill(`${SIGN}aurago-test:${KEY} `), escapes: fill(`${ESC}[`) }
    };
    for (const [format, texts] of Object.entries(shapes)) {
        for (const [name, text] of Object.entries(texts)) {
            const begun = performance.now();
            readRun(format, { key: KEY, cwd: '/w' }, text.match(/[^]{1,4096}/g), { state: 'exited', exit_code: 1 });
            const took = performance.now() - begun;
            assert.ok(took < 3000, `${format}, ${name}: ${Math.round(took)} ms`);
        }
    }
});

test('the names a table makes', () => {
    const fits = (template, name) => E.fitsParts(E.nameParts(template), name);
    for (const [template, name] of [['adds %i to %s', 'adds 1 to two'], ['%s', ''], ['100%% of $user.name', '100% of Ada'], ['${a}-${b}', '1-2-3'], ['%s and %s', 'a and b and c'], ['plain', 'plain']]) assert.ok(fits(template, name), `${template}: ${name}`);
    for (const [template, name] of [['adds %i to %s', 'adds 1'], ['aa%saa', 'aaa'], ['100%%', '100%%'], ['%s and %s.', 'a. and b'], ['plain', 'plain '], ['a.c', 'abc']]) assert.ok(!fits(template, name), `${template}: ${name}`);
    const begun = performance.now();
    assert.ok(!fits('%s '.repeat(12) + 'x', 'a '.repeat(2000)));
    assert.ok(performance.now() - begun < 1000);
});

test('a tool that the shell has not found is missing, whatever format it would have written', () => {
    const missing = (format, tool, code) => readRun(format, { key: KEY, tool }, [`sh: 1: ${tool}: not found\n`], { state: 'exited', exit_code: code });
    const said = ({ events }) => events.map(({ code, tool }) => [code, tool]);
    assert.deepEqual(said(missing('go-json', 'go', 127)), [['tool_missing', 'go']]);
    assert.deepEqual(said(missing('rust-text', 'cargo', 126)), [['tool_missing', 'cargo']]);
    assert.deepEqual(said(missing('lines', 'python3', 127)), [['tool_missing', 'python3']]);
    assert.equal(missing('go-json', 'go', 127).text, 'sh: 1: go: not found\n');
    // Then something has run, and the code is that of a test or of a script behind it.
    const ran = read(line(end('a')) + line(finish), { code: 127 });
    assert.deepEqual(said(ran), [[undefined, undefined], ['run_error', undefined]].slice(0, ran.events.length));
    assert.deepEqual(said(missing('go-json', 'go', 1)).map(([code]) => code).includes('tool_missing'), false);
});
