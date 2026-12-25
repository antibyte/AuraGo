// The debug adapter of the tests: it answers from the recordings of the real ones in ui/testdata/code-studio-debug. Not a part of
// the bundle. Three have it: the Node tests beside it, fakeCodeStudioDAP of the browser tests, which runs this file as a
// program, and the fake server outside of the repository.
//
//   createReplay({ recording, program, paths, anyBreakpoints, disorder, later }) -> replay
//     recording  the name of a file, or the names of some that are played one after the other
//     program    which conversation of the file is the next one, from 0. After the last one the first comes again
//     paths      [[recorded, own]] when the project of the test has another place
//     anyBreakpoints   a breakpoint that nobody has recorded is active on its line. Without it that is a misfit
//     loose      commands whose arguments need not be the recorded ones
//     disorder   what goes wrong, see below. It can be changed at any time with replay.set({ disorder })
//     later(ms, fn)    the clock, setTimeout without one
//   replay.connect({ adapter, session, cwd, parent }, { send(text), close(code, reason) }) -> { receive(text), left() }
//   replay.misfits     what the page has sent and no recording fits. A test has to look at it: the page gets a refusal then,
//                      because silence would only look like a slow debugger
//
//   disorder { delay, late, twice, drop, reverse, close }
//     delay    milliseconds before every message, late: more of them for an answer, so that events overtake it
//     twice, drop      functions (message, socket) -> bool for answers, or a list of commands
//     reverse  answers that are ready at the same time come in the other order
//     close    { after, code, reason, say, child }: closes the first socket after so many messages, or with child that of the
//              first process. say is the code that the bridge names before
//
// How it plays: what the page has to do before the adapter goes on (start, configure, go on, pause, disconnect) stops the
// playing until the page does it. What a page only asks is answered when it asks, from the same stop of the recording.
// Session IDs, sequence numbers and paths become those of the page. A page may refuse a process that the recorded one has
// accepted: the processes behind it are then announced by its parent, as node-script-refused shows.
const fs = require('node:fs');
const path = require('node:path');

const FOLDER = path.join(__dirname, '../../../../testdata/code-studio-debug');
const QUESTIONS = new Set(['threads', 'stackTrace', 'scopes', 'variables', 'exceptionInfo', 'evaluate', 'setVariable', 'completions', 'gotoTargets', 'source']);
const SETTING_UP = new Set(['setBreakpoints', 'setFunctionBreakpoints', 'setExceptionBreakpoints', 'configurationDone']);
const LAUNCH_PARTS = ['request', 'type', 'mode', 'program', 'module', 'args', 'runtimeExecutable', 'runtimeArgs', 'stopOnEntry', 'outputCapture'];

const recordings = () => fs.readdirSync(FOLDER).filter(name => name.endsWith('.jsonl')).map(name => name.slice(0, -6)).sort();

// -> [{ recording, index, adapter, root, lines }], one for each program that the file has started
function readPrograms(recording) {
    const programs = [];
    const owner = new Map(); // socket -> program
    const text = fs.readFileSync(path.resolve(FOLDER, recording + '.jsonl'), 'utf8');
    for (const line of text.split('\n').filter(Boolean).slice(1).map(row => JSON.parse(row))) {
        if (line.open && !line.open.parent) {
            programs.push({ recording, index: programs.length, adapter: line.open.adapter, cwd: line.open.cwd, session: line.open.session, root: line.socket, lines: [] });
            owner.set(line.socket, programs.at(-1));
        } else if (line.open) {
            owner.set(line.socket, programs.findLast(program => program.lines.some(other => other.open && other.open.session === line.open.parent)));
        }
        owner.get(line.socket).lines.push(line);
    }
    return programs;
}

const isQuestion = message => message.type === 'request' && QUESTIONS.has(message.command);
const sorted = value => (Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined && value[key] !== null).map(key => [key, sorted(value[key])])) : value);
const same = (a, b) => JSON.stringify(sorted(a === undefined || a === null ? {} : a)) === JSON.stringify(sorted(b === undefined || b === null ? {} : b));

// Does what the page has sent mean the same as what was recorded?
function fits(command, recorded, sent, child) {
    switch (command) {
        case 'launch': return child ? same(recorded, sent) : LAUNCH_PARTS.every(part => same([recorded[part]], [sent[part]]));
        case 'setBreakpoints': return recorded.source.path === sent.source.path && same(recorded.breakpoints, sent.breakpoints);
        case 'setExceptionBreakpoints': return same([...recorded.filters].sort(), [...sent.filters].sort());
        default: return same(recorded, sent);
    }
}

const given = options => Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined && value !== null));

function createReplay(options) {
    const names = [].concat(options.recording);
    const programs = names.flatMap(readPrograms);
    const settings = { paths: [], anyBreakpoints: false, loose: [], disorder: {}, later: (ms, fn) => setTimeout(fn, ms), ...given(options) };
    const misfits = [];
    const runs = [];
    let next = options.program || 0;
    const misfit = words => { misfits.push(words); };

    /* ---- The way to the page ---- */

    // One for each socket. Events keep their order, answers can be overtaken.
    function openLine(run, socket, out) {
        const line = { sent: 0, closed: false, ready: [], seq: 0 };
        const chosen = (rule, message) => (typeof rule === 'function' ? rule(message, socket) : Array.isArray(rule) && rule.includes(message.command));
        const put = message => {
            if (line.closed) return;
            out.send(JSON.stringify(message), message);
            line.sent++;
            const { close } = settings.disorder;
            if (close && !run.broken && !!close.child === (socket !== run.program.root) && line.sent >= close.after) breakOff(run, line, close);
        };
        line.close = (code, reason) => settings.later(settings.disorder.delay || 0, () => {
            if (line.closed) return;
            line.closed = true;
            out.close(code, reason);
            run.gone.add(socket);
            if (socket === run.program.root) endRun(run);
        });
        line.send = message => {
            const { delay = 0, late = 0, drop, twice, reverse } = settings.disorder;
            if (message.type !== 'response') return settings.later(delay, () => put(message));
            if (chosen(drop, message)) return undefined;
            const waits = delay + (typeof late === 'function' ? late(message, socket) : late);
            const times = chosen(twice, message) ? 2 : 1;
            for (let i = 0; i < times; i++) {
                if (reverse) line.ready.push(message);
                settings.later(waits, () => put(reverse && line.ready.length ? line.ready.pop() : message));
            }
            return undefined;
        };
        line.say = code => put({ seq: 0, type: 'event', event: 'output', body: { category: 'important', output: 'The bridge says why.\n', data: { code } } });
        return line;
    }

    function breakOff(run, line, { code, reason = '', say }) {
        run.broken = true;
        if (say) line.say(say);
        line.close(code, reason);
    }

    function endRun(run) {
        run.over = true;
        run.lines.forEach((line, socket) => { if (socket !== run.program.root) line.close(1000, 'debug session ended'); });
    }

    /* ---- The recording ---- */

    const own = (run, value) => {
        let text = JSON.stringify(value);
        run.ids.forEach((id, recorded) => { text = text.replaceAll(recorded, id); });
        settings.paths.forEach(([recorded, mine]) => { text = text.replaceAll(recorded, mine); });
        return JSON.parse(text);
    };

    function deliver(run, line, more = {}) {
        const target = run.lines.get(line.socket);
        if (!target || run.gone.has(line.socket)) return;
        const message = { ...own(run, line.message), ...more };
        if (message.seq !== 0) message.seq = ++target.seq;
        if (message.type === 'request') {
            const child = run.program.lines.find(other => other.from === 'page' && other.message.command === 'launch' && same(other.message.arguments, line.message.arguments.configuration));
            run.asked.push({ parent: line.socket, seq: message.seq, child: child ? child.socket : 0, answered: false });
        }
        target.send(message);
    }

    const heirOf = (run, socket) => (run.heirs.has(socket) ? heirOf(run, run.heirs.get(socket)) : socket);
    const isWaitedFor = line => line.from === 'page' && line.message.type === 'request' && !isQuestion(line.message);

    function play(run) {
        const { lines } = run.program;
        while (run.at < lines.length && !run.over) {
            const line = lines[run.at];
            const away = run.gone.has(line.socket);
            if (line.open && line.open.parent && !away && !run.lines.has(line.socket)) return;
            if (!away && isWaitedFor(line) && !run.met.has(line)) return;
            run.at++;
            if (away) {
                if (line.message && line.message.command === 'startDebugging' && line.from === 'adapter' && run.heirs.has(line.socket)) deliver(run, { ...line, socket: heirOf(run, line.socket) });
                continue;
            }
            if (line.close) {
                run.lines.get(line.socket).close(line.close.code, line.close.reason);
            } else if (line.from === 'adapter') {
                const { message } = line;
                const asked = message.type === 'response' && lines.find(other => other.from === 'page' && other.socket === line.socket && other.message.seq === message.request_seq);
                if (asked && isQuestion(asked.message)) continue;
                if (message.event === 'stopped') run.stops.set(line.socket, run.at);
                deliver(run, line, asked ? { request_seq: run.met.get(asked) } : {});
            }
        }
    }

    function refuse(run, socket, message, words) {
        misfit(`${run.program.recording} ${run.program.index}, socket ${socket}: ${words}`);
        const line = run.lines.get(socket);
        line.send({ seq: ++line.seq, type: 'response', request_seq: message.seq, command: message.command, success: false, message: 'not recorded', body: { error: { id: 1, format: 'The recording has no answer to this.' } } });
    }

    // From the same stop: the same numbers mean something else at the next one.
    function answerQuestion(run, socket, message) {
        const { lines } = run.program;
        const from = run.stops.get(socket) || 0;
        const until = lines.findIndex((line, i) => i >= from && line.socket === socket && line.from === 'adapter' && line.message.event === 'stopped');
        const part = lines.slice(from, until < 0 ? lines.length : until).filter(line => line.socket === socket);
        const asked = part.find(line => line.from === 'page' && line.message.command === message.command && same(own(run, line.message.arguments || {}), message.arguments));
        const answer = asked && part.find(line => line.from === 'adapter' && line.message.type === 'response' && line.message.request_seq === asked.message.seq);
        if (answer) deliver(run, answer, { request_seq: message.seq });
        else refuse(run, socket, message, `nobody has asked ${message.command} ${JSON.stringify(message.arguments)} at this stop`);
    }

    function received(run, socket, message) {
        const { lines, root } = run.program;
        if (message.type === 'response') {
            const asked = run.asked.find(other => other.parent === socket && other.seq === message.request_seq && !other.answered);
            if (!asked) {
                misfit(`${run.program.recording}: an answer to a request that is not open: ${JSON.stringify(message)}`);
                return;
            }
            asked.answered = true;
            if (!message.success && asked.child) {
                run.gone.add(asked.child);
                run.heirs.set(asked.child, socket);
            }
            play(run);
            return;
        }
        if (message.type !== 'request') {
            misfit(`${run.program.recording}: a page sends no ${message.type}`);
            return;
        }
        if (isQuestion(message)) {
            answerQuestion(run, socket, message);
            return;
        }
        const waiting = lines.filter(line => line.socket === socket && isWaitedFor(line) && !run.met.has(line));
        // The parts of the set-up may come in any order.
        const until = waiting.findIndex(line => !SETTING_UP.has(line.message.command) || line.message.command === 'configurationDone');
        const candidates = SETTING_UP.has(message.command) ? waiting.slice(0, until + 1 || waiting.length) : waiting.slice(0, 1);
        const found = candidates.find(line => line.message.command === message.command && (settings.loose.includes(message.command) || fits(message.command, own(run, line.message.arguments || {}), message.arguments || {}, socket !== root)));
        // The recorded page has done something else before it ended the session.
        const early = message.command === 'disconnect' && found && lines.slice(run.at, lines.indexOf(found)).some(line => isWaitedFor(line) && !run.met.has(line) && !run.gone.has(line.socket));
        if (found && !early) {
            run.met.set(found, message.seq);
            play(run);
        } else if (message.command === 'disconnect') {
            const line = run.lines.get(socket);
            line.send({ seq: ++line.seq, type: 'response', request_seq: message.seq, command: 'disconnect', success: true });
            line.close(1000, 'debug session ended');
        } else if (message.command === 'setBreakpoints' && settings.anyBreakpoints) {
            const line = run.lines.get(socket);
            const breakpoints = message.arguments.breakpoints.map(({ line: at }) => ({ id: 1000 + ++run.invented, verified: true, line: at, source: message.arguments.source }));
            line.send({ seq: ++line.seq, type: 'response', request_seq: message.seq, command: message.command, success: true, body: { breakpoints } });
        } else {
            const expected = waiting[0] ? `${waiting[0].message.command} ${JSON.stringify(waiting[0].message.arguments)}` : 'nothing more';
            refuse(run, socket, message, `the page sends ${message.command} ${JSON.stringify(message.arguments)}, recorded is ${expected}`);
        }
    }

    function connect({ adapter, session, cwd, parent }, out) {
        let run, socket;
        const nothing = words => {
            misfit(words);
            out.close(4500, words);
            return { receive() {}, left() {} };
        };
        if (parent) {
            run = runs.findLast(other => [...other.ids.values()].includes(parent) && !other.over);
            const parentSocket = run && run.program.lines.find(line => line.open && run.ids.get(line.open.session) === parent).socket;
            const asked = run && run.asked.find(other => other.parent === parentSocket && !other.answered && !other.claimed);
            if (!asked) return nothing('No process waits for this socket.');
            if (!asked.child) return nothing(`${run.program.recording}: the recorded page has refused this process.`);
            asked.claimed = true;
            socket = asked.child;
            run.ids.set(run.program.lines.find(line => line.open && line.socket === socket).open.session, session);
        } else {
            const program = programs[next++ % programs.length];
            if (program.adapter !== adapter) return nothing(`${program.recording}: the page starts ${adapter}, recorded is ${program.adapter}`);
            run = {
                program, at: 0, lines: new Map(), ids: new Map([[program.session, session]]), met: new Map(), stops: new Map(), gone: new Set(), heirs: new Map(), asked: [],
                invented: 0, over: false, broken: false
            };
            const place = settings.paths.reduce((text, [recorded, mine]) => text.replaceAll(recorded, mine), program.cwd);
            if (place !== cwd) misfit(`${program.recording}: the folder is ${cwd}, recorded is ${place}`);
            runs.push(run);
            socket = program.root;
        }
        run.lines.set(socket, openLine(run, socket, out));
        play(run);
        return {
            receive(text) { if (!run.over && !run.gone.has(socket)) received(run, socket, JSON.parse(text)); },
            left() {
                run.lines.get(socket).closed = true;
                run.gone.add(socket);
                if (socket === run.program.root) endRun(run);
                else play(run);
            }
        };
    }

    return { connect, misfits, runs, programs, set(more) { Object.assign(settings, given(more)); } };
}

module.exports = { FOLDER, QUESTIONS, recordings, readPrograms, createReplay };

// As a program: one JSON text per line. { options } starts it, { socket, open }, { socket, text } and { socket, left: true }
// are what the page does, { set } changes the options. It writes { socket, text }, { socket, close: [code, reason] } and { misfit }.
if (require.main === module) {
    const write = value => process.stdout.write(JSON.stringify(value) + '\n');
    const sockets = new Map();
    let replay = null, told = 0;
    require('node:readline').createInterface({ input: process.stdin }).on('line', row => {
        const { options, set, socket, open, text, left } = JSON.parse(row);
        if (options) replay = createReplay(options);
        else if (set) replay.set(set);
        else if (open) sockets.set(socket, replay.connect(open, { send: words => write({ socket, text: words }), close: (code, reason) => write({ socket, close: [code, reason] }) }));
        else if (left) sockets.get(socket).left();
        else sockets.get(socket).receive(text);
        while (replay && told < replay.misfits.length) write({ misfit: replay.misfits[told++] });
    }).on('close', () => process.exit(0));
}
