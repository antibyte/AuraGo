// Conversations for the tests of what the debugger shows in the editor: those of debug-view.fixture.cjs, with other places, with
// answers for the pointer, and with an exception that a library raises. Not a part of the bundle.
//   node debug-editor.fixture.cjs '{"stops":10,"places":[["/workspace/orbit/tools/version.go",4,"main.version"]]}' <file>
//     places      where it stops, one for each stop, and from the beginning again after the last. A path outside of /workspace is a
//                 library, and the caller below it is main.go:18
//     hover       { expression: [value, type] }: what is known when the pointer rests on it
//     refused     [expression]: known to nobody
//     exception   { text, description, info }: the last stop is one, raised by the first frame
// All that debug-view.fixture.cjs knows goes there.
const fs = require('node:fs');
const { makeLines } = require('./debug-view.fixture.cjs');

const MAIN = { name: 'main.go', path: '/workspace/orbit/cmd/orbit/main.go' };

function editorLines({ places = [], hover = {}, refused = [], exception = null, ...options }) {
    const lines = makeLines(options);
    const { stops = 1 } = options;
    const threads = new Map();
    const made = [];
    let stop = 0, seq = 100000;
    const asks = (command, args, body, words) => {
        const own = ++seq;
        made.push({ socket: 1, from: 'page', message: { type: 'request', seq: own, command, arguments: args } });
        made.push({ socket: 1, from: 'adapter', message: { seq: ++seq, type: 'response', request_seq: own, success: !words, command, ...(words ? { message: words, body: { error: { id: 1, format: words } } } : { body }) } });
    };
    for (const line of lines) {
        const { message } = line;
        if (message && message.event === 'stopped') {
            stop++;
            if (exception && stop === stops) message.body = { reason: 'exception', threadId: 1, allThreadsStopped: true, description: exception.description, text: exception.text };
        }
        if (message && message.type === 'request' && message.command === 'stackTrace') threads.set(message.seq, message.arguments.threadId);
        if (message && message.type === 'response' && message.command === 'stackTrace' && threads.get(message.request_seq) === 1 && places.length) {
            const [file, number, name] = places[(stop - 1) % places.length];
            const isOwn = file.startsWith('/workspace/');
            message.body.stackFrames[0] = { ...message.body.stackFrames[0], name, line: number, source: { name: file.split('/').at(-1), path: file } };
            message.body.stackFrames[1] = { ...message.body.stackFrames[1], source: MAIN, line: isOwn ? 17 : 18 };
        }
        if (message && message.type === 'request' && message.command === 'setVariable' && made.at(-1).message.command !== 'setVariable') {
            Object.entries(hover).forEach(([expression, [result, type]]) => asks('evaluate', { expression, frameId: 1000, context: 'hover' }, { result, type, variablesReference: 0 }));
            refused.forEach(expression => asks('evaluate', { expression, frameId: 1000, context: 'hover' }, null, `could not find symbol value for ${expression}`));
            asks('scopes', { frameId: 1002 }, { scopes: [{ name: 'Locals', variablesReference: 3002, expensive: false }] });
            asks('variables', { variablesReference: 3002 }, { variables: [{ name: 'needsInit', value: 'false', type: 'bool', evaluateName: 'needsInit', variablesReference: 0 }] });
            if (exception && stop === stops) asks('exceptionInfo', { threadId: 1 }, exception.info);
        }
        made.push(line);
    }
    return made;
}

module.exports = { editorLines };

if (require.main === module) {
    const [options, file] = process.argv.slice(2);
    fs.writeFileSync(file, editorLines(JSON.parse(options)).map(line => JSON.stringify(line)).join('\n') + '\n');
}
