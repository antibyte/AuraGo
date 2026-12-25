// Conversations with a Go debugger that no recording has: many steps in one function with rows open, a second goroutine, values
// of every shape, an end without a stop. Not a part of the bundle. They are made from the first lines of go-steps, so that
// dap-replay.fixture.cjs plays them like a recording.
//   node debug-view.fixture.cjs '{"stops":40,"exitCode":0}' <file>
//     stops      how often it stops: at the breakpoint of store.go:44 and after each `next`. With 0 it runs through
//     exitCode   how it ends when it goes on after the last stop
//     goroutines   how many there are, 2 without it. Goroutine 7 can be opened
//     odd        the variables are of every shape: see oddValues
const fs = require('node:fs');
const path = require('node:path');

const FOLDER = path.join(__dirname, '../../../../testdata/code-studio-debug');
const STORE = { name: 'store.go', path: '/workspace/orbit/internal/store/store.go' };
const MAIN = { name: 'main.go', path: '/workspace/orbit/cmd/orbit/main.go' };
const WATCHES = ['i * 2', 'len(name)', 'nobody'];

const value = (name, type, text, more = {}) => ({ name, value: text, type, evaluateName: name, variablesReference: 0, ...more });

// What changes from stop to stop: i with each, the altitude with every third, the rest never. `late` is there from the 5th on.
function loopVariables(stop) {
    const altitude = 535 + Math.floor(stop / 3);
    return {
        1000: [
            value('name', 'string', '"hubble"'), value('i', 'int', String(stop)), value('sat', 'store.Satellite', `store.Satellite {ID: "hubble", Altitude: ${altitude}}`, { variablesReference: 1001 }),
            value('passes', '[]int', '[]int len: 3, cap: 3, [1,2,3]', { variablesReference: 1003, indexedVariables: 3 }),
            value('apiToken', 'string', '"sk-live-1234567890"'), ...(stop > 4 ? [value('late', 'bool', 'true')] : [])
        ],
        1001: [value('ID', 'string', '"hubble"'), value('Altitude', 'float64', String(altitude)), value('Orbit', 'store.Orbit', `store.Orbit {Period: ${90 + stop}}`, { variablesReference: 1002 })],
        1002: [value('Period', 'int', String(90 + stop)), value('Inclination', 'float64', '28.5')],
        1003: [1, 2, 3].map((n, i) => value(`[${i}]`, 'int', String(n)))
    };
}

function oddValues() {
    const ring = depth => value('Next', '*main.node', '*main.node {Next: *main.node …}', { variablesReference: 1100 + depth });
    const answers = {
        1000: [
            value('ring', '*main.node', '*main.node {Next: *main.node …}', { variablesReference: 1100 }), value('err', 'error', 'error(*errors.errorString) *{s: "outer"}'), value('err (1)', 'error', 'error nil'),
            value('long', 'string', `"${'0123456789 '.repeat(18600)}"`), value('map', 'map[string]int', 'map[string]int ["first\\nsecond": 1, ]', { variablesReference: 1200 }),
            value('اسم', 'string', '"قمر"'), value('apiToken', 'string', '"sk-live-1234567890"'), value('settings', 'main.settings', 'main.settings {Password: "hunter2", Port: 8080}', { variablesReference: 1201 }),
            value('markup', 'string', '"<img src=x onerror=alert(1)>"'), value('count', 'int', '40')
        ],
        1200: [value('"first\\nsecond"', 'int', '1'), value('"third"', 'int', '3')],
        1201: [value('Password', 'string', '"hunter2"'), value('Port', 'int', '8080')]
    };
    for (let depth = 0; depth < 14; depth++) answers[1100 + depth] = [value('ID', 'int', String(depth)), ring(depth + 1)];
    return answers;
}

function makeLines({ stops = 1, exitCode = 0, goroutines = 2, odd = false } = {}) {
    const opening = fs.readFileSync(path.join(FOLDER, 'go-steps.jsonl'), 'utf8').split('\n').filter(Boolean).map(row => JSON.parse(row));
    const lines = opening.slice(0, opening.findIndex(({ message }) => message && message.event === 'stopped'));
    lines[0] = { recording: 'made', shows: 'made by debug-view.fixture.cjs' };
    let asked = 100, seq = 100;
    const says = message => lines.push({ socket: 1, from: 'adapter', message: { seq: ++seq, ...message } });
    const asks = (command, args, body, words) => {
        lines.push({ socket: 1, from: 'page', message: { type: 'request', seq: ++asked, command, arguments: args } });
        says({ type: 'response', request_seq: asked, success: !words, command, ...(words ? { message: words, body: { error: { id: 1, format: words } } } : { body }) });
    };
    const goesOn = command => {
        lines.push({ socket: 1, from: 'page', message: { type: 'request', seq: ++asked, command, arguments: { threadId: 1 } } });
        if (command === 'next') says({ type: 'event', event: 'continued', body: { threadId: 1, allThreadsContinued: true } });
        says({ type: 'response', request_seq: asked, success: true, command, body: command === 'next' ? undefined : { allThreadsContinued: true } });
    };
    const frame = (id, name, source, line) => ({ id, name, source, line, column: 0 });
    for (let stop = 1; stop <= stops; stop++) {
        says({ type: 'event', event: 'stopped', body: { reason: stop === 1 ? 'breakpoint' : 'step', threadId: 1, allThreadsStopped: true, ...(stop === 1 ? { hitBreakpointIds: [1] } : {}) } });
        const frames = [frame(1000, 'store.(*Store).Put', STORE, 43 + (stop - 1) % 4 + 1), frame(1001, 'main.main', MAIN, 17), frame(1002, 'runtime.main', { name: 'proc.go', path: '/usr/local/go/src/runtime/proc.go' }, 302)];
        asks('stackTrace', { threadId: 1, startFrame: 0, levels: 20 }, { stackFrames: frames, totalFrames: frames.length });
        const other = [frame(2000, 'main.worker', MAIN, 30), frame(2001, 'main.main.func1', MAIN, 24)];
        asks('stackTrace', { threadId: 7, startFrame: 0, levels: 20 }, { stackFrames: other, totalFrames: other.length });
        for (const id of [1000, 1001, 2000]) asks('scopes', { frameId: id }, { scopes: [{ name: 'Locals', variablesReference: id === 1001 ? 3000 : id, expensive: false }] });
        const answers = { ...(odd ? oddValues() : loopVariables(stop)), 2000: [value('id', 'int', '7'), value('jobs', 'chan int', 'chan int 0/4')], 3000: [value('db', '*store.Store', '*store.Store {sats: map[string]store.Satellite []}')] };
        for (const [ref, variables] of Object.entries(answers)) asks('variables', { variablesReference: Number(ref) }, { variables });
        for (const [frameId, number] of [[1000, stop], [2000, 7]]) {
            asks('evaluate', { expression: WATCHES[0], frameId, context: 'watch' }, { result: String(number * 2), type: 'int', variablesReference: 0 });
            asks('evaluate', { expression: WATCHES[1], frameId, context: 'watch' }, { result: '6', type: 'int', variablesReference: 0 });
            asks('evaluate', { expression: WATCHES[2], frameId, context: 'watch' }, null, 'Unable to evaluate expression: could not find symbol value for nobody');
        }
        asks('setVariable', { variablesReference: 1000, name: 'i', value: '99' }, { value: '99', type: 'int' });
        asks('setVariable', { variablesReference: 1000, name: 'i', value: 'x y' }, null, 'Unable to set variable: 1:3: expected \'EOF\', found y');
        const threads = [{ id: 1, name: '* [Go 1] store.(*Store).Put (Thread 1001)' }];
        for (let id = 7; threads.length < goroutines; id++) threads.push({ id, name: `[Go ${id}] main.worker` });
        asks('threads', undefined, { threads });
        goesOn(stop < stops ? 'next' : 'continue');
    }
    says({ type: 'event', event: 'output', body: { category: 'stdout', output: 'HUBBLE 1\n' } });
    says({ type: 'event', event: 'exited', body: { exitCode } });
    says({ type: 'event', event: 'terminated', body: {} });
    lines.push({ socket: 1, from: 'page', message: { type: 'request', seq: ++asked, command: 'disconnect', arguments: { terminateDebuggee: true } } });
    says({ type: 'response', request_seq: asked, success: true, command: 'disconnect' });
    lines.push({ socket: 1, close: { code: 1000, reason: 'debug session ended' } });
    return lines;
}

module.exports = { makeLines, WATCHES };

if (require.main === module) {
    const [options, file] = process.argv.slice(2);
    fs.writeFileSync(file, makeLines(JSON.parse(options)).map(line => JSON.stringify(line)).join('\n') + '\n');
}
