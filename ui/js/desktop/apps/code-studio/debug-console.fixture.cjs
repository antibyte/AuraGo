// Conversations for the debug console, made from those of debug-view.fixture.cjs: a program that writes what no recording has,
// answers to what somebody evaluates, and an error with a password in it. Not a part of the bundle.
//   node debug-console.fixture.cjs '{"stops":2,"flood":100000}' <file>
//     stops, exitCode, odd    as there
//     output    what is written before the first stop: texts for stdout, or bodies of an output event
//     flood     so many lines after the last stop, wide: one line of so many characters after it
//     question  a text that it writes after the last stop, and then it runs until somebody stops it
//     secret    it stops at an error, and the error, a caller and a field have a password: hunter2
// Evaluated can be what is in ANSWERS. The object behind `sat` and those of console.log have parts for as long as the stop lasts.
const fs = require('node:fs');
const { makeLines } = require('./debug-view.fixture.cjs');

const SAT = 'store.Satellite {ID: "hubble", Altitude: 535}';
const ANSWERS = [
    ['i * 2', { result: '2', type: 'int' }], ['sat', { result: SAT, type: 'store.Satellite', variablesReference: 1001 }], ['name\n+ "!"', { result: '"hubble!"', type: 'string' }],
    ['apiToken', { result: '"sk-live-1234567890"', type: 'string' }], ['touch(sat)', { result: '', type: '' }], ['nobody', null, 'Unable to evaluate expression: could not find symbol value for nobody']
];
const event = (name, body) => ({ type: 'event', event: name, body });

function makeConsole({ output = [], flood = 0, wide = 0, question = '', secret = false, ...options } = {}) {
    const lines = [];
    let asked = 100000, seq = 200000, stops = 0;
    const says = message => lines.push({ socket: 1, from: 'adapter', message: { seq: ++seq, ...message } });
    const asks = (command, args, body, words) => {
        lines.push({ socket: 1, from: 'page', message: { type: 'request', seq: ++asked, command, arguments: args } });
        says({ type: 'response', request_seq: asked, success: !words, command, ...(words ? { message: words, body: { error: { id: 1, format: words } } } : { body }) });
    };
    for (const line of makeLines(options)) {
        const { message } = line;
        if (message && message.event === 'stopped') {
            if (!stops++) for (const item of output) says(event('output', typeof item === 'string' ? { category: 'stdout', output: item } : item));
            if (secret) Object.assign(message.body, { reason: 'exception', description: 'panic', text: '"login failed: password=hunter2"' });
        }
        if (secret && message && message.command === 'stackTrace' && message.body) message.body.stackFrames.forEach(frame => { frame.name = frame.name.replace('main.main', 'main.login(user="anna", password="hunter2")'); });
        if (question && message && ['exited', 'terminated'].includes(message.event)) continue;
        if (message && message.event === 'output' && message.body.output === 'HUBBLE 1\n') {
            if (question) message.body.output = question;
            for (let i = 1; i <= flood; i++) says(event('output', { category: 'stdout', output: `line ${i} of the flood, with \x1b[32mcolour\x1b[0m and some more words\n` }));
            if (wide) for (let left = wide; left > 0; left -= 65536) says(event('output', { category: 'stdout', output: 'x'.repeat(Math.min(left, 65536)) }));
        }
        lines.push(line);
        if (message && message.event === 'stopped') {
            if (secret) asks('exceptionInfo', { threadId: 1 }, { exceptionId: 'panic', description: '"login failed: password=hunter2"', breakMode: '' });
            for (const [expression, body, words] of ANSWERS) asks('evaluate', { expression, frameId: 1000, context: 'repl' }, body && { variablesReference: 0, ...body }, words);
        }
    }
    return lines;
}

module.exports = { makeConsole };

if (require.main === module) {
    const [options, file] = process.argv.slice(2);
    const out = fs.openSync(file, 'w');
    let part = '';
    for (const line of makeConsole(JSON.parse(options))) {
        part += JSON.stringify(line) + '\n';
        if (part.length < 1 << 20) continue;
        fs.writeSync(out, part);
        part = '';
    }
    fs.writeSync(out, part);
    fs.closeSync(out);
}
