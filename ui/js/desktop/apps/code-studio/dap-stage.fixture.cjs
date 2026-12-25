// A stage for the state machine of the debugger: the real reducer, the recordings of the real adapters and a clock that is moved
// by hand, so that hours pass in a millisecond. Not a part of the bundle.
//   createStage({ recording, program, disorder, wanted, launch, asksAgain, plan }) -> stage
//   stage.does(type, more)      an event of the user, for example does('step', { kind: 'over' })
//   stage.asks(command, args, { level, at, … }) -> { answer }, filled when it comes
//   stage.run(ms)               lets time pass; without ms until nothing is left to happen
//   stage.follow()              plays the page of the recording to its end: the same steps, questions and breakpoints
//   stage.problems()            what must never be, see below
//   createTalk(adapter, options) -> talk     the machine and an adapter that is played by hand
const { pureModel } = require('./commands.fixture.cjs');
const { createReplay, QUESTIONS } = require('./dap-replay.fixture.cjs');

const NEEDS = ['dap-wire.js', 'dap-adapters.js', 'dap-breakpoints.js', 'dap-items.js', 'dap-stops.js', 'debug-ends.js'];
const MACHINE = pureModel('dap-state.js', ...NEEDS);
const WIRE = pureModel('dap-wire.js');
const plain = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const FOREVER = 1e9;

const LEVELS = { threads: 'stack', stackTrace: 'stack', scopes: 'values', variables: 'values', exceptionInfo: 'stack', evaluate: 'run', setVariable: 'run', completions: 'run', gotoTargets: 'run' };
const STEPS = { next: 'over', stepIn: 'into', stepOut: 'out' };

// The breakpoints that the recorded page had, in the form of the page.
function wantedOf(lines, state = { files: {}, functions: [], exceptions: null }) {
    for (const { from, message } of lines) {
        if (from !== 'page' || message.type !== 'request') continue;
        const { command, arguments: asked } = message;
        if (command === 'setBreakpoints') state.files[asked.source.path] = asked.breakpoints.map(point => ({ id: `${asked.source.path}:${point.line}`, ...point }));
        if (command === 'setFunctionBreakpoints') state.functions = asked.breakpoints.map(point => ({ id: point.name, ...point }));
        if (command === 'setExceptionBreakpoints') state.exceptions = asked.filters;
    }
    return state;
}
const listOf = ({ files, functions, exceptions }) => ({ files: Object.entries(files).map(([path, breakpoints]) => ({ path, breakpoints })), functions, exceptions });

function createStage(options) {
    const queue = [];
    let clock = 1000, order = 0, serial = 0;
    const later = (ms, fn) => { queue.push({ at: clock + Math.max(0, ms), order: order++, fn }); };
    const replay = createReplay({ ...options, later });
    const recorded = replay.programs[options.program || 0];
    const session = recorded.lines.filter(line => line.socket === recorded.root);
    const firstLaunch = session.find(line => line.from === 'page' && line.message.command === 'launch');
    const setUp = recorded.lines.slice(0, recorded.lines.findIndex(line => line.from === 'page' && line.message.command === 'configurationDone') + 1);
    let wanted = wantedOf(setUp);
    const id = 'a'.repeat(31) + '1';
    const stage = {
        replay, recorded, output: [], told: [], opened: [], sent: [], answers: [], states: [], respawns: [], refusals: [],
        program: MACHINE.newProgram({
            id, adapter: recorded.adapter, cwd: recorded.cwd, launch: options.launch || (firstLaunch && firstLaunch.message.arguments), label: recorded.recording,
            wanted: options.wanted || listOf(wanted), stopAt: options.stopAt, asksAgain: !!options.asksAgain
        }),
        get now() { return clock; }
    };
    const sockets = new Map(); // of the machine -> { connection, closed }
    const wrong = [];

    const DOES = {
        open({ socket, session: own, parent, adapter, cwd }) {
            stage.opened.push({ socket, session: own, parent, at: clock });
            if (sockets.has(socket)) wrong.push(`socket ${socket} is opened twice`);
            const root = [...sockets.values()].find(other => !other.parent && !other.closed);
            if (!parent && root) wrong.push('a second program is started while the first one is open');
            const place = { parent, closed: false, asked: 0, launches: 0, left: false };
            sockets.set(socket, place);
            later(1, () => {
                if (place.closed) return;
                happens({ type: 'opened', socket });
                place.connection = replay.connect({ adapter, session: own, cwd, parent }, {
                    send: text => { if (!place.closed) happens({ type: 'message', socket, message: JSON.parse(text), fresh: 'b'.repeat(24) + String(++serial).padStart(8, '0') }); },
                    close: (code, reason) => closes(socket, code, reason)
                });
                place.early && place.early.forEach(text => place.connection.receive(text));
            });
        },
        send({ socket, text }) {
            const place = sockets.get(socket);
            const message = JSON.parse(text);
            stage.sent.push({ socket, message });
            if (message.seq !== ++place.asked) wrong.push(`socket ${socket}: number ${message.seq} after ${place.asked - 1}`);
            if (place.closed) wrong.push(`something is sent to the closed socket ${socket}`);
            if (message.type === 'request' && !WIRE.REQUESTS.includes(message.command)) wrong.push(`${message.command} is no request of a page`);
            if (message.command === 'launch' && ++place.launches > 1) wrong.push('launch is sent twice');
            if (message.type === 'request' && place.left) wrong.push(`${message.command} after disconnect`);
            if (message.command === 'disconnect') place.left = true;
            later(1, () => { if (!place.closed) place.connection.receive(text); });
        },
        close({ socket }) {
            const place = sockets.get(socket);
            if (place.closed) return;
            if (place.connection) place.connection.left();
            if (!options.silentClose) later(1, () => closes(socket, 1005, ''));
        },
        respawn({ turn }) {
            stage.respawns.push(turn);
            if (options.plan) later(1, () => happens({ type: 'respawned', turn, plan: options.plan(turn) }));
        },
        settle({ ticket, answer }) {
            const entry = stage.answers[ticket];
            if (entry.answer) wrong.push(`${entry.command} is answered twice`);
            entry.answer = answer;
            entry.stopsThen = stage.program.stops;
            if (answer.ok && entry.level && entry.stops !== stage.program.stops) wrong.push(`${entry.command} was asked at stop ${entry.stops} and answered at stop ${stage.program.stops}`);
        },
        output({ item }) { stage.output.push(item); },
        tell({ change }) { stage.told.push(change); }
    };

    function closes(socket, code, reason) {
        const place = sockets.get(socket);
        if (place.closed) return;
        place.closed = true;
        happens({ type: 'closed', socket, code, reason });
    }

    function happens(event) {
        const before = stage.program;
        const frozen = JSON.stringify(before);
        const { program, effects } = MACHINE.reduce(before, { ...event, now: clock });
        if (options.careful && JSON.stringify(before) !== frozen) wrong.push(`${event.type} has changed the program before`);
        stage.program = program;
        if (program.state !== before.state) stage.states.push(program.state);
        effects.forEach(effect => DOES[effect.type](effect));
        const { focus, sessions } = program;
        const looked = sessions.find(other => other.id === focus.session);
        if (focus.frame && focus.frame.at.mark !== looked.wire.marks.stack) wrong.push('the frame in the focus is from another stop');
        const more = options.onEvent;
        if (more) more(stage, event);
    }

    // One thing after the other, in the order of the clock.
    function advance(until) {
        queue.sort((a, b) => a.at - b.at || a.order - b.order);
        const due = MACHINE.dueAt(stage.program);
        const next = queue[0];
        if (next && next.at <= due) {
            if (next.at > until) return false;
            queue.shift();
            clock = Math.max(clock, next.at);
            next.fn();
            return true;
        }
        if (due > until || due === Infinity) return false;
        clock = Math.max(clock, due);
        happens({ type: 'tick' });
        return true;
    }

    stage.run = ms => {
        const until = ms === undefined ? FOREVER : clock + ms;
        for (let i = 0; advance(until); i++) if (i > 200000) throw new Error('nothing comes to an end');
        if (ms !== undefined) clock = until;
        return stage;
    };
    // Until nothing of the wire is left, without the waiting times of the machine.
    stage.quiet = () => {
        while (queue.length && advance(clock + 1000)) if (order > 1e6) throw new Error('nothing comes to rest');
        return stage;
    };
    stage.does = (type, more) => { happens({ type, ...more }); return stage; };
    stage.asks = (command, asked, more = {}) => {
        const { focus, sessions, stops } = stage.program;
        const own = more.session || focus.session || (sessions[0] && sessions[0].id);
        const entry = { command, level: LEVELS[command], stops, answer: null };
        stage.answers.push(entry);
        happens({ type: 'ask', ticket: stage.answers.length - 1, session: own, command, arguments: asked, level: LEVELS[command], urgency: 3, wait: 10000, more: { item: { name: (asked || {}).name }, ...more }, at: more.at });
        return entry;
    };
    stage.view = () => MACHINE.viewOf(stage.program);
    stage.sessionOfSocket = socket => { // of the recording
        const run = replay.runs.at(-1);
        const { session: old } = run.program.lines.find(line => line.open && line.socket === socket).open;
        return run.ids.get(old);
    };

    // The page of the recording, once more: whenever everything is quiet, the next thing it has done.
    stage.follow = ({ max = 5000, until } = {}) => {
        stage.does('start');
        const done = new Set();
        for (let i = 0; i < max; i++) {
            stage.quiet();
            if (MACHINE.isOver(stage.program) || (until && until(stage))) break;
            const run = replay.runs.at(-1);
            if (!run) { if (!advance(clock + 60000)) break; continue; }
            const { lines } = run.program;
            // Questions first: they are asked at the stop they belong to.
            const question = lines.slice(0, run.at).find(line => line.from === 'page' && line.message.type === 'request' && QUESTIONS.has(line.message.command) && !done.has(line)
                && !run.gone.has(line.socket) && lines.indexOf(line) >= (run.stops.get(line.socket) || 0));
            if (question && options.questions !== false) {
                done.add(question);
                const { command, arguments: asked = {} } = question.message;
                const entry = stage.asks(command, asked, { session: stage.sessionOfSocket(question.socket) });
                entry.recorded = lines.find(line => line.from === 'adapter' && line.socket === question.socket && line.message.type === 'response' && line.message.request_seq === question.message.seq).message;
                continue;
            }
            const line = lines[run.at];
            if (!line || line.from !== 'page' || done.has(line)) {
                if (!advance(FOREVER)) break;
                continue;
            }
            done.add(line);
            acts(line, run);
        }
        return stage;
    };

    function acts({ socket, message }, run) {
        const { command, arguments: asked } = message;
        const own = stage.sessionOfSocket(socket);
        if (command === 'continue') {
            stage.does('resume');
        } else if (STEPS[command]) {
            stage.does('select', { session: own, thread: asked.threadId }).does('step', { kind: STEPS[command] });
        } else if (command === 'pause') {
            stage.does('pause');
        } else if (command === 'goto') {
            stage.answers.push({ command, answer: null });
            stage.does('ask', { ticket: stage.answers.length - 1, session: own, command, arguments: asked, wait: 10000 });
        } else if (['setBreakpoints', 'setFunctionBreakpoints', 'setExceptionBreakpoints'].includes(command)) {
            wanted = wantedOf([{ from: 'page', message }], wanted);
            stage.does('breakpoints', { wanted: listOf(wanted) });
        } else if (command === 'disconnect' && (socket === run.program.root || stage.program.sessions.some(session => session.id === own && session.state === 'live'))) {
            // A page that ends one process of several has been recorded once. This one ends the program.
            stage.does(options.restarts && options.restarts(run.program) ? 'restart' : 'stop');
        }
    }

    // What must never be, whatever has happened.
    stage.problems = () => {
        const { program } = stage;
        const found = [...wrong];
        stage.answers.forEach(({ command, answer }, i) => { if (!answer) found.push(`${command} (${i}) never gets an answer`); });
        if (!MACHINE.isOver(program)) found.push(`the program stays ${program.state}`);
        if (MACHINE.dueAt(program) !== Infinity) found.push('something still waits');
        if (program.sessions.length) found.push(`${program.sessions.length} sessions are left`);
        sockets.forEach((place, socket) => { if (!place.closed) found.push(`socket ${socket} is open`); });
        if (program.focus.session !== null || program.stop) found.push('something is in the focus after the end');
        const children = stage.sent.filter(({ message }) => message.type === 'response' && message.command === 'startDebugging');
        const names = new Set(children.map(({ socket, message }) => `${socket} ${message.request_seq}`));
        if (names.size !== children.length) found.push('a process is answered twice');
        return found;
    };
    stage.closes = closes;
    stage.sockets = sockets;
    stage.happens = happens;
    return stage;
}

const HELLO = {
    go: { supportsConfigurationDoneRequest: true, supportsConditionalBreakpoints: true, supportsHitConditionalBreakpoints: true, supportsLogPoints: true, supportsFunctionBreakpoints: true, supportsSetVariable: true },
    python: { supportsConditionalBreakpoints: true, supportsHitConditionalBreakpoints: true, supportsLogPoints: true, supportsFunctionBreakpoints: true, supportsSetVariable: true, supportsCompletionsRequest: true, supportsGotoTargetsRequest: true },
    node: { supportsConditionalBreakpoints: true, supportsHitConditionalBreakpoints: true, supportsLogPoints: true, supportsSetVariable: true, supportsExceptionInfoRequest: true, supportsCompletionsRequest: true }
};

// The same machine with an adapter that is played by hand, for what nobody has recorded.
//   says(event, body, socket)      an event of the adapter
//   answers(command, body, socket), refuses(command, format, socket)     the oldest request of that name gets its answer
//   asksPage(command, args, socket) -> seq     a request of the adapter
//   sent(command, socket) -> [arguments]       every request of that name until now
//   begin()                        goes on until the program runs; with js-debug its first process is socket 2
function createTalk(adapter, options = {}) {
    const talk = { program: MACHINE.newProgram({ id: 'c'.repeat(32), adapter, cwd: '/workspace/app', launch: { program: '/workspace/app' }, ...options }), now: 0, effects: [], requests: [], seq: 100 };
    let serial = 0;
    talk.does = (type, more) => {
        const { program, effects } = MACHINE.reduce(talk.program, { type, now: talk.now, ...more });
        talk.program = program;
        talk.effects.push(...effects);
        effects.filter(effect => effect.type === 'send').forEach(({ socket, text }) => talk.requests.push({ socket, open: true, ...JSON.parse(text) }));
        return talk;
    };
    talk.wait = ms => {
        const until = talk.now + ms;
        while (MACHINE.dueAt(talk.program) <= until) {
            talk.now = Math.max(talk.now, MACHINE.dueAt(talk.program));
            talk.does('tick');
        }
        talk.now = until;
        return talk;
    };
    const message = (socket, fields) => talk.does('message', { socket, message: { seq: ++talk.seq, ...fields }, fresh: 'd'.repeat(24) + String(++serial).padStart(8, '0') });
    talk.says = (event, body = {}, socket = 1) => message(socket, { type: 'event', event, body });
    const reply = (command, socket, fields) => {
        const asked = talk.requests.find(request => request.open && request.socket === socket && request.type === 'request' && request.command === command);
        if (!asked) throw new Error(`nobody has asked ${command} on socket ${socket}`);
        asked.open = false;
        return message(socket, { type: 'response', request_seq: asked.seq, command, ...fields });
    };
    talk.answers = (command, body = {}, socket = 1) => reply(command, socket, { success: true, body });
    talk.refuses = (command, format = '', socket = 1) => reply(command, socket, { success: false, message: format, body: { error: { id: 1, format } } });
    talk.asksPage = (command, args, socket = 1) => { message(socket, { type: 'request', command, arguments: args }); return talk.seq; };
    talk.sent = (command, socket) => talk.requests.filter(request => request.type === 'request' && request.command === command && (!socket || request.socket === socket)).map(request => request.arguments);
    talk.replies = () => talk.requests.filter(request => request.type === 'response').map(({ socket, request_seq, success }) => [socket, request_seq, success]);
    talk.closes = (code, reason = '', socket = 1) => talk.does('closed', { socket, code, reason });
    talk.of = type => talk.effects.filter(effect => effect.type === type);
    talk.view = () => plain(MACHINE.viewOf(talk.program));
    talk.greets = (socket = 1) => talk.does('opened', { socket }).answers('initialize', HELLO[adapter], socket).says('initialized', {}, socket);
    talk.process = (name = 'main.js [1]', socket = 1) => {
        talk.asksPage('startDebugging', { request: 'launch', configuration: { type: 'pwa-node', name, __pendingTargetId: String(talk.seq) } }, socket);
        const opened = talk.of('open').at(-1);
        return opened.parent ? opened.socket : 0;
    };
    talk.begin = () => {
        talk.does('start').greets();
        if (adapter === 'node') talk.greets(talk.process());
        return talk;
    };
    // Stops a thread and lets the page see where.
    talk.halts = (thread, { reason = 'breakpoint', line = 5, socket = adapter === 'node' ? 2 : 1, ...more } = {}) => talk.says('stopped', { reason, threadId: thread, ...more }, socket);
    talk.shows = (socket = adapter === 'node' ? 2 : 1, lines = [5]) => talk.answers('stackTrace', { totalFrames: lines.length, stackFrames: lines.map((line, i) => ({ id: 1000 + i, name: 'f' + i, line, column: 1, source: { path: line ? '/workspace/app/main.go' : '/usr/lib/go/panic.go' } })) }, socket);
    return talk;
}

module.exports = { MACHINE, WIRE, NEEDS, createStage, createTalk, plain, pureModel };
