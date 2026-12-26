/* The state machine of one debugged program with all its debug sessions. It opens no socket, draws nothing and has no clock:
   whatever happens comes in as an event with `now`, whatever has to be done comes back as an effect.
     newProgram({ id, adapter, cwd, launch, label, entryKey, stopAt, wanted, asksAgain }) -> program
       stopAt      { path, line } or { name } of a function: one more breakpoint until the first stop
       wanted      the breakpoints, see dap-breakpoints.js
       asksAgain   launch and all that is asked anew at every start, see `respawn`
     reduce(program, event) -> { program, effects }. A program is never changed.
     dueAt(program) -> time of the next `tick`, Infinity when nothing waits
     viewOf(program) -> what the page shows: { state, stop, stepping, focus, sessions, can, note, pausing, … }
     markOf(program, id) -> what the debugger has made of a breakpoint, see dap-breakpoints.js; also after the end

   preparing -> connecting -> building | starting -> running <-> paused -> ending -> ended
                    \-> failed (it never ran)        any of them -> lost

   Events, all with now:
     start; respawned { turn, plan }     plan { launch, cwd, label, stopAt, wanted }, or null: nothing is started
     opened, message { message, fresh }, closed { code, reason, cause }    of a `socket`. fresh is a new session ID
     tick; breakpoints { wanted }
     resume, pause, step { kind }, stop, restart, select { session, thread, frame }     what the user does
     ask { ticket, session, command, arguments, level, at, urgency, wait, more }        a view wants to know something
   Effects:
     open { socket, session, parent, adapter, cwd }, send { socket, text }, close { socket }
     respawn { turn }, settle { ticket, answer }, output { item }, tell { change }
     answer { ok: true, value } or { ok: false, why, text, code }. why: 'refused' by the adapter, 'silent', 'old', 'closed',
     'large', 'forbidden' or 'over'. change: 'state', 'stop', 'resume', 'focus', 'threads', 'breakpoints', 'values', 'end'

   A socket has a number of its own, never used again: a restart has the session ID of the program before it. What the stops
   mean for the focus is in dap-stops.js. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDAPWire, root && root.CodeStudioDAPAdapters, root && root.CodeStudioDAPBreakpoints, root && root.CodeStudioDAPItems,
        root && root.CodeStudioDAPStops, root && root.CodeStudioDebugEnds);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDAPState = api;
})(typeof window !== 'undefined' ? window : null, (WIRE, ADAPTERS, POINTS, ITEMS, STOPS, ENDS) => {
    'use strict';

    const HELLO_WAIT = 60000;
    const ADOPT_WAIT = 35000;    // So long a process waits for its page before it goes on without a debugger. The bridge needs 30 s at most.
    const LEAVE_WAIT = 5000;     // The bridge closes 2 s after `disconnect`.
    const CLOSE_WAIT = 2000;     // A browser can take much longer to say that a dead connection is closed.
    const HARD_AFTER = 2000;
    const RETRY_AFTER = 1000;
    const NO_PROCESS_AFTER = 10000;
    const PROCESSES = 8;
    const NOTICES = 20;
    const OUTPUT = 64 * 1024;
    const OVER = ['ended', 'failed', 'lost'];
    const isOver = program => OVER.includes(program.state);

    // What belongs to one start and not to the program.
    const fresh = () => ({
        sessions: [], focus: STOPS.NOBODY, stop: null, stops: 0, viewed: '', looking: false, frameIndex: 0, press: null, pausing: false,
        ran: false, started: false, wish: '', refusal: null, notices: [], output: '', exitCode: null, crashed: false, end: null, endedAt: 0, note: '',
        leftAt: 0, retried: false, retryAt: Infinity, full: false, past: {}
    });

    function newProgram(options) {
        const { id, adapter, cwd, launch = null, label = '', entryKey = '', stopAt = null, wanted = null, asksAgain = false } = options;
        return {
            id, adapter, cwd, launch, label, entryKey, stopAt, wanted: wanted || { files: [], functions: [], exceptions: null }, asksAgain,
            state: 'preparing', since: 0, startedAt: 0, turn: 0, sockets: 0, orders: 0, before: null, ...fresh()
        };
    }

    /* ---- One step of the machine: work is { p, effects, now, changes } ---- */

    const infoOf = work => ADAPTERS.adapterInfo(work.p.adapter);
    const sessionOf = (work, socket) => work.p.sessions.find(session => session.socket === socket) || null;
    const rootOf = work => work.p.sessions.find(session => !session.parent) || null;
    const effect = (work, type, more) => { work.effects.push({ type, ...more }); };

    function change(work, socket, fields) {
        work.p.sessions = work.p.sessions.map(session => (session.socket === socket ? { ...session, ...fields } : session));
    }

    // Takes over what dap-wire.js says.
    function follow(work, socket, step) {
        change(work, socket, { wire: step.wire });
        step.send.forEach(text => effect(work, 'send', { socket, text }));
        step.done.forEach(done => finished(work, socket, done));
    }

    function request(work, socket, asked) { follow(work, socket, WIRE.ask(sessionOf(work, socket).wire, asked, work.now)); }
    function raise(work, socket, level) { follow(work, socket, WIRE.raise(sessionOf(work, socket).wire, level, work.now)); }

    function setState(work, state) {
        if (work.p.state === state) return;
        work.p.state = state;
        work.p.since = work.now;
    }

    function say(work, text, code = '') {
        effect(work, 'output', { item: { category: 'important', text, code, own: true, group: '', ref: 0, at: null, source: null, path: '', line: 0, column: 0, session: '', data: null, name: '', when: work.now } });
    }

    /* ---- The start ---- */

    function begin(work) {
        Object.assign(work.p, fresh(), { startedAt: work.now });
        const launch = ADAPTERS.launchArguments(work.p.adapter, work.p.launch, work.p.id);
        if (!launch) {
            work.p.refusal = { text: '', code: ADAPTERS.adapterInfo(work.p.adapter) && work.p.launch && work.p.launch.request ? 'debugger_attach_refused' : 'debugger_launch_invalid' };
            conclude(work, { code: 1000 });
            return;
        }
        connect(work, { id: work.p.id, configuration: launch });
        setState(work, 'connecting');
    }

    function connect(work, { id, configuration, parent = '', asked = null, name = '' }) {
        const socket = ++work.p.sockets;
        work.p.sessions = [...work.p.sessions, {
            socket, id, parent, asked, name, configuration, adapter: work.p.adapter, state: 'connecting', early: false, wire: WIRE.newWire(), capabilities: null,
            points: POINTS.newPoints(), threads: {}, stops: [], stepping: '', going: null, until: asked ? work.now + ADOPT_WAIT : Infinity
        }];
        work.changes.add('threads');
        effect(work, 'open', { socket, session: id, parent, adapter: work.p.adapter, cwd: work.p.cwd });
    }

    function opened(work, session) {
        if (session.state !== 'connecting') return;
        change(work, session.socket, { state: 'hello' });
        request(work, session.socket, { owner: { does: 'hello' }, command: 'initialize', arguments: ADAPTERS.helloArguments(work.p.adapter), wait: HELLO_WAIT });
    }

    function launch(work, socket) {
        const session = sessionOf(work, socket);
        change(work, socket, { state: 'launching', until: Infinity });
        request(work, socket, { owner: { does: 'launch' }, command: 'launch', arguments: session.configuration });
        if (!session.parent && !isOver(work.p) && work.p.state === 'connecting') setState(work, infoOf(work).builds ? 'building' : 'starting');
        if (session.early && sessionOf(work, socket) && sessionOf(work, socket).state === 'launching') configure(work, socket);
    }

    // js-debug says `initialized` twice, and wants to hear everything each time.
    function configure(work, socket) {
        const session = sessionOf(work, socket);
        const { points, requests } = POINTS.tellAll(session.points, wantedOf(work.p), session);
        change(work, socket, { points, state: 'live', early: false });
        requests.forEach(({ command, arguments: asked, note }) => request(work, socket, { owner: { does: 'points', note }, command, arguments: asked }));
        request(work, socket, { owner: { does: 'ready' }, command: 'configurationDone', arguments: {} });
        work.changes.add('breakpoints');
        if (STOPS.hasProgram(session)) work.p.ran = true;
    }

    // The breakpoints with the one of this start. On its line it stands alone: two on one line are an error for Delve.
    function wantedOf({ wanted, stopAt }) {
        if (!stopAt) return wanted;
        if (stopAt.name) return { ...wanted, functions: [...(wanted.functions || []), { id: 'stop-at', name: stopAt.name }] };
        const own = (wanted.files || []).find(file => file.path === stopAt.path);
        const others = own ? own.breakpoints.filter(breakpoint => breakpoint.line !== stopAt.line) : [];
        const same = own && own.breakpoints.find(breakpoint => breakpoint.line === stopAt.line);
        const breakpoints = [...others, { id: same ? same.id : 'stop-at', line: stopAt.line }].sort((a, b) => a.line - b.line);
        return { ...wanted, files: [...(wanted.files || []).filter(file => file !== own), { path: stopAt.path, breakpoints }] };
    }

    function tellBreakpoints(work) {
        work.p.sessions.filter(session => session.state === 'live' && STOPS.hasProgram(session)).forEach(session => {
            const { points, requests } = POINTS.tellChanges(session.points, wantedOf(work.p), session);
            change(work, session.socket, { points });
            requests.forEach(({ command, arguments: asked, note }) => request(work, session.socket, { owner: { does: 'points', note }, command, arguments: asked }));
        });
        work.changes.add('breakpoints');
    }

    /* ---- Processes of js-debug ---- */

    function startDebugging(work, session, message, id) {
        const { request: kind, configuration } = message.arguments || {};
        const refuse = () => follow(work, session.socket, WIRE.say(sessionOf(work, session.socket).wire, { request_seq: message.seq, command: message.command, success: false }));
        const children = work.p.sessions.filter(other => other.parent && other.state !== 'cut');
        if (!infoOf(work).children || !['launching', 'live'].includes(session.state) || work.p.state === 'ending' || kind !== 'launch' || !configuration || !id) return refuse();
        if (work.p.sessions.some(other => other.asked && other.asked.socket === session.socket && other.asked.seq === message.seq)) return undefined;
        const name = String(configuration.name || '');
        if (ADAPTERS.isPackageManager(name)) return refuse();
        if (children.length >= PROCESSES) {
            if (!work.p.full) say(work, '', 'debugger_processes');
            work.p.full = true;
            return refuse();
        }
        return connect(work, { id, parent: session.id, configuration, name, asked: { socket: session.socket, seq: message.seq, command: message.command } });
    }

    // js-debug waits with the process until it knows whether somebody looks after it.
    function adopt(work, child, success) {
        if (!child || !child.asked) return;
        const { socket, seq, command } = child.asked;
        change(work, child.socket, { asked: null });
        const parent = sessionOf(work, socket);
        if (parent && parent.state !== 'cut') follow(work, socket, WIRE.say(parent.wire, { request_seq: seq, command, success }));
    }

    /* ---- The end ---- */

    function leave(work, socket) {
        const session = sessionOf(work, socket);
        if (!session || ['leaving', 'cut'].includes(session.state)) return;
        if (['connecting', 'hello'].includes(session.state)) return cut(work, socket);
        raise(work, socket, 'run');
        change(work, socket, { state: 'leaving', stops: [], stepping: '', going: null, until: work.now + LEAVE_WAIT });
        request(work, socket, { owner: { does: 'bye' }, command: 'disconnect', arguments: { terminateDebuggee: true } });
        work.changes.add('threads');
        return session.parent ? undefined : ending(work);
    }

    function ending(work) {
        work.p.sessions.filter(session => session.stops.length || session.stepping).forEach(({ socket }) => {
            raise(work, socket, 'run');
            change(work, socket, { stops: [], stepping: '', going: null });
        });
        Object.assign(work.p, { leftAt: work.now, pausing: false, press: null, retryAt: Infinity });
        setState(work, 'ending');
    }

    // Closes a socket without another word.
    function cut(work, socket) {
        const session = sessionOf(work, socket);
        if (!session || session.state === 'cut') return;
        change(work, socket, { state: 'cut', stops: [], stepping: '', going: null, until: work.now + CLOSE_WAIT });
        effect(work, 'close', { socket });
        adopt(work, session, false);
        follow(work, socket, WIRE.shut(sessionOf(work, socket).wire));
        if (!session.parent) ending(work);
    }

    function closed(work, session, close) {
        adopt(work, session, false);
        follow(work, session.socket, WIRE.shut(sessionOf(work, session.socket).wire));
        work.p.past = rememberMarks(work.p.past, sessionOf(work, session.socket));
        work.p.sessions = work.p.sessions.filter(other => other.socket !== session.socket);
        work.changes.add('threads').add('breakpoints');
        if (session.parent) return;
        // The program has ended with its first session. The others belong to nothing any more.
        work.p.sessions.forEach(other => {
            effect(work, 'close', { socket: other.socket });
            follow(work, other.socket, WIRE.shut(other.wire));
            work.p.past = rememberMarks(work.p.past, sessionOf(work, other.socket));
        });
        work.p.sessions = [];
        conclude(work, close, session.state === 'cut');
    }

    const rememberMarks = (past, session) => {
        if (!STOPS.hasProgram(session)) return past;
        const { points } = session;
        return { ...past, ...Object.fromEntries(Object.entries(points.marks).filter(([id, mark]) => !past[id] || past[id].state !== 'active' || mark.state === 'active')) };
    };

    // After these the user has nothing to look at first, so a restart goes on. After a lost connection nothing starts by itself.
    const GOES_ON = ['', 'debugger_ended', 'debugger_launch_failed', 'debugger_start_failed', 'debugger_message_invalid', 'start_timeout', 'build_failed', 'debugger_ptrace_blocked'];

    function conclude(work, close, byUs = false) {
        const { p } = work;
        const facts = { ran: p.ran, started: p.started, refusal: p.refusal, notices: p.notices, adapter: p.adapter, output: p.output, exitCode: p.exitCode, crashed: p.crashed };
        const end = ENDS.endOf({ ...facts, close: byUs ? { code: 1000 } : close, wish: p.wish === 'restart' ? '' : p.wish });
        Object.assign(p, { focus: STOPS.NOBODY, stop: null, viewed: '', looking: false, press: null, pausing: false });
        if (p.wish === 'restart' && (byUs || GOES_ON.includes(end.code))) {
            prepare(work, end);
        } else if (end.code === 'debugger_session_open' && !p.retried && !p.wish) {
            Object.assign(p, { retried: true, retryAt: work.now + RETRY_AFTER, notices: [] });
            setState(work, 'connecting');
        } else {
            finish(work, end);
        }
    }

    function finish(work, end) {
        Object.assign(work.p, { end, exitCode: end.exitCode, endedAt: work.now, wish: '', note: '', retryAt: Infinity });
        setState(work, end.kind === 'failed' ? 'failed' : end.kind === 'lost' ? 'lost' : 'ended');
    }

    // The page saves, asks and builds the launch anew. Until its answer nothing runs.
    function prepare(work, before) {
        const { p } = work;
        Object.assign(p, { ...fresh(), turn: p.turn + 1, before, stopAt: null });
        setState(work, 'preparing');
        if (p.asksAgain) effect(work, 'respawn', { turn: p.turn });
        else begin(work);
    }

    /* ---- What the user does ---- */

    const USER = {
        start(work) {
            if (work.p.state !== 'preparing' || work.p.turn) return;
            work.p.turn = 1;
            if (work.p.launch) begin(work);
            else effect(work, 'respawn', { turn: 1 });
        },
        respawned(work, { turn, plan }) {
            const { p } = work;
            if (p.state !== 'preparing' || p.turn !== turn) return;
            if (!plan) {
                finish(work, p.before || ENDS.endOf({ close: { code: 1000 }, wish: 'stop' }));
                return;
            }
            ['launch', 'cwd', 'label', 'stopAt', 'wanted'].forEach(name => { if (plan[name] !== undefined) p[name] = plan[name]; });
            begin(work);
        },
        stop(work) {
            const { p } = work;
            const root = rootOf(work);
            if (isOver(p)) return;
            if (p.state === 'preparing' || !root) { // Nothing has been started, or it is between two tries.
                p.turn++;
                finish(work, (p.state === 'preparing' && p.before) || ENDS.endOf({ close: { code: 1000 }, wish: 'stop' }));
            } else if (p.state === 'ending') {
                if (p.wish === 'restart') p.wish = 'stop';
                if (work.now - p.leftAt >= HARD_AFTER) cut(work, root.socket);
            } else {
                p.wish = 'stop';
                leave(work, root.socket);
            }
        },
        restart(work) {
            const { p } = work;
            const root = rootOf(work);
            if (p.state === 'preparing') return;
            if (isOver(p) || !root) {
                prepare(work, p.end);
                return;
            }
            p.wish = 'restart';
            if (p.state !== 'ending') leave(work, root.socket);
        },
        breakpoints(work, { wanted }) {
            work.p.wanted = wanted;
            if (work.p.state !== 'ending') tellBreakpoints(work);
        },
        resume: work => STOPS.resume(work, TOOLS),
        pause: work => STOPS.pause(work, TOOLS),
        step: (work, { kind }) => STOPS.step(work, TOOLS, kind),
        select: (work, wanted) => STOPS.select(work, TOOLS, wanted)
    };

    // A view asks. at: the item it asks about, which may be from an earlier stop.
    function ask(work, { ticket, session: id, command, arguments: asked, level, at, urgency, wait, more }) {
        const session = work.p.sessions.find(other => other.id === id);
        const refuse = why => effect(work, 'settle', { ticket, answer: { ok: false, why, text: '', code: '' } });
        if (!session || session.state !== 'live') return refuse('over');
        if (at && !ITEMS.isCurrent(at, session)) return refuse('old');
        return request(work, session.socket, { owner: { ticket, more }, command, arguments: asked, level, urgency, wait });
    }

    /* ---- What the adapter answers ---- */

    const ANSWERS = {
        hello(work, socket, { outcome, body, message }) {
            if (outcome === 'ok') {
                change(work, socket, { capabilities: body || {} });
                launch(work, socket);
            } else if (outcome !== 'closed') {
                if (!sessionOf(work, socket).parent) work.p.refusal = { text: ITEMS.refusalOf(message).text, code: outcome === 'silent' ? 'start_timeout' : 'debugger_start_failed' };
                cut(work, socket);
            }
        },
        launch(work, socket, { outcome, message }) {
            const { parent } = sessionOf(work, socket);
            if (outcome === 'ok' && !parent) work.p.started = true;
            if (!['refused', 'large'].includes(outcome)) return;
            if (!parent && !work.p.wish) work.p.refusal = outcome === 'large' ? { text: '', code: 'launch_too_large' } : ITEMS.refusalOf(message);
            leave(work, socket);
        },
        points(work, socket, { owner, outcome, body, message }) {
            if (outcome !== 'ok' && outcome !== 'refused') return;
            const session = sessionOf(work, socket);
            const points = POINTS.answered(session.points, owner.note, outcome === 'ok' ? body : null, ITEMS.refusalOf(message).text);
            if (points === session.points) return;
            change(work, socket, { points });
            work.changes.add('breakpoints');
        },
        go: (work, socket, done) => STOPS.wentOn(work, TOOLS, socket, done),
        pause: (work, socket, done) => STOPS.pauseAnswered(work, TOOLS, socket, done),
        look: (work, socket, done) => STOPS.looked(work, TOOLS, socket, done)
    };

    function finished(work, socket, done) {
        const { owner, command, arguments: asked, outcome, body, message } = done;
        // Whoever sets a value or types an expression may have changed others with it.
        const changes = outcome === 'ok' && (command === 'setVariable' || (command === 'evaluate' && asked.context === 'repl'));
        if (changes) {
            raise(work, socket, 'values');
            change(work, socket, { assigned: sessionOf(work, socket).wire.marks.stack }); // The stop in which something has got another value.
            work.changes.add('values');
        }
        if (owner.ticket !== undefined) {
            const answer = outcome === 'ok' ? { ok: true, value: ITEMS.itemsOf(command, asked, body, sessionOf(work, socket), owner.more) }
                : { ok: false, why: outcome, ...ITEMS.refusalOf(message) };
            effect(work, 'settle', { ticket: owner.ticket, answer });
        } else if (ANSWERS[owner.does]) {
            ANSWERS[owner.does](work, socket, done);
        }
        if (outcome === 'ok' && command === 'threads') STOPS.useThreads(work, TOOLS, socket, body);
        if (outcome === 'ok' && command === 'stackTrace') STOPS.useStack(work, TOOLS, socket, done);
    }

    /* ---- What the adapter says ---- */

    // The first session of js-debug speaks for the one with the program. Null: that is known, and once is enough.
    function conditionFailed(work, session, said) {
        const own = STOPS.hasProgram(session) ? [session] : work.p.sessions.filter(STOPS.hasProgram);
        const told = own.map(({ socket, points }) => ({ socket, ...POINTS.conditionFailed(points, said) })).filter(({ isNew }) => isNew);
        told.forEach(({ socket, points }) => change(work, socket, { points }));
        if (told.length) work.changes.add('breakpoints');
        return told.length || !own.length ? { ids: [...new Set(told.flatMap(({ ids }) => ids))], text: said.text } : null;
    }

    const EVENTS = {
        initialized(work, session) {
            if (session.state === 'connecting' || session.state === 'hello') change(work, session.socket, { early: true });
            else if (session.state === 'launching' || session.state === 'live') configure(work, session.socket);
        },
        stopped: (work, session, body) => STOPS.stopped(work, TOOLS, session, body),
        continued: (work, session, body) => STOPS.continued(work, TOOLS, session, body),
        thread: (work, session, body) => STOPS.thread(work, TOOLS, session, body),
        invalidated: (work, session, body) => STOPS.invalidated(work, TOOLS, session, body),
        breakpoint(work, session, body) {
            const points = POINTS.changed(session.points, body);
            if (points === session.points) return;
            change(work, session.socket, { points });
            work.changes.add('breakpoints');
        },
        capabilities(work, session, body) {
            change(work, session.socket, { capabilities: { ...session.capabilities, ...body.capabilities } });
            work.changes.add('state');
        },
        output(work, session, body) {
            if (body.category === 'telemetry') return;
            const said = ADAPTERS.conditionSaidBy(work.p.adapter, body);
            const condition = said ? conditionFailed(work, session, said) : null;
            if (said && !condition) return;
            const item = { condition, ...ITEMS.outputOf(body, session), own: false, name: session.name, when: work.now };
            if (!session.parent) {
                if (item.code) work.p.notices = [...work.p.notices, { code: item.code, data: item.data, text: item.text }].slice(-NOTICES);
                if (!work.p.ran && ['stderr', 'important'].includes(item.category)) work.p.output = (work.p.output + item.text).slice(0, OUTPUT);
                Object.assign(work.p, ADAPTERS.endSaidBy(work.p.adapter, body));
            }
            effect(work, 'output', { item });
        },
        exited(work, session, body) {
            if (!session.parent && Number.isInteger(body.exitCode)) work.p.exitCode = body.exitCode;
        },
        terminated(work, session) {
            if (!session.parent) work.p.started = true;
            leave(work, session.socket);
        }
    };

    function received(work, session, message, id) {
        if (session.state === 'cut' || !message || typeof message !== 'object') return;
        adopt(work, session, true);
        if (message.type === 'response') {
            follow(work, session.socket, WIRE.take(session.wire, message, work.now));
        } else if (message.type === 'event') {
            if (Object.hasOwn(EVENTS, message.event)) EVENTS[message.event](work, sessionOf(work, session.socket), message.body || {});
        } else if (message.type === 'request') {
            if (message.command === 'startDebugging') startDebugging(work, session, message, id);
            else follow(work, session.socket, WIRE.say(session.wire, { request_seq: message.seq, command: message.command, success: false, message: 'notSupported' }));
        }
    }

    /* ---- Time ---- */

    function tick(work) {
        const { now } = work;
        if (now >= work.p.retryAt) {
            work.p.retryAt = Infinity;
            begin(work);
            work.p.retried = true;
        }
        for (const { socket } of work.p.sessions) {
            const session = sessionOf(work, socket);
            if (!session) continue;
            if (now >= session.until) {
                if (session.state === 'cut') closed(work, session, { code: 1006 });
                else cut(work, socket);
            }
            if (sessionOf(work, socket)) follow(work, socket, WIRE.tick(sessionOf(work, socket).wire, now));
        }
        if (now >= noteAt(work.p)) work.p.note = infoOf(work).children ? 'no-process' : 'slow';
    }

    // Until now nothing has happened that a user could see.
    function noteAt({ state, since, startedAt, note, adapter }) {
        const info = ADAPTERS.adapterInfo(adapter);
        if (note || !info) return Infinity;
        if (info.children) return state === 'starting' ? since + NO_PROCESS_AFTER : Infinity;
        return info.slowAfter && (state === 'starting' || state === 'connecting') ? startedAt + info.slowAfter : Infinity;
    }

    function dueAt(program) {
        return program.sessions.reduce((first, session) => Math.min(first, session.until, WIRE.due(session.wire)), Math.min(program.retryAt, noteAt(program)));
    }

    /* ---- Everything together ---- */

    const TOOLS = { change, request, raise, say, sessionOf, tellBreakpoints };

    function reduce(before, event) {
        const work = { p: { ...before }, effects: [], now: event.now, changes: new Set() };
        const { p } = work;
        if (event.type === 'tick') {
            tick(work);
        } else if (event.type === 'ask') {
            ask(work, event);
        } else if (Object.hasOwn(USER, event.type)) {
            USER[event.type](work, event);
        } else {
            const session = sessionOf(work, event.socket);
            if (session && event.type === 'opened') opened(work, session);
            if (session && event.type === 'message') received(work, session, event.message, event.fresh);
            if (session && event.type === 'closed') closed(work, session, event);
        }
        STOPS.settle(work, TOOLS);
        if (['building', 'starting', 'running', 'paused'].includes(p.state)) {
            setState(work, p.sessions.some(session => session.stops.length) ? 'paused' : p.ran ? 'running' : p.state);
            if (p.ran) p.note = '';
        }
        tell(work, before);
        return { program: p, effects: work.effects };
    }

    // What is different for a view, in the order it has to hear it.
    function tell({ p, effects, changes }, before) {
        const orderOf = ({ stop }) => (stop ? `${stop.session} ${stop.order}` : '');
        if (p.state !== before.state || p.pausing !== before.pausing || p.note !== before.note) changes.add('state');
        if (orderOf(p) !== orderOf(before) && (p.stop || ['running', 'paused'].includes(p.state))) changes.add(p.stop ? 'stop' : 'resume');
        if (p.focus !== before.focus) changes.add('focus');
        if (isOver(p) && !isOver(before)) changes.add('end');
        ['state', 'stop', 'resume', 'focus', 'threads', 'breakpoints', 'values', 'end'].filter(name => changes.has(name)).forEach(name => effects.push({ type: 'tell', change: name }));
    }

    /* ---- For the page ---- */

    function viewOf(program) {
        const { focus, sessions, state } = program;
        const session = sessions.find(other => other.id === focus.session) || null;
        const live = ['building', 'starting', 'running', 'paused'].includes(state);
        const halted = live && !!session && STOPS.isHalted(session, focus.thread);
        // Before the first session the language itself says what is possible.
        const able = ADAPTERS.canDo(program.adapter, (session || sessions.find(other => other.capabilities) || {}).capabilities || null);
        return {
            state, stop: program.stop, focus, note: program.note, pausing: program.pausing, exitCode: program.exitCode, end: program.end, startedAt: program.startedAt,
            endedAt: program.endedAt, since: program.since, stops: program.stops, stepping: session ? session.stepping : '',
            sessions: sessions.map(({ id, parent, name, state: where, stops, threads }) => ({ id, parent, name, state: where, stops, threads: Object.values(threads) })),
            can: {
                resume: live && sessions.some(other => other.stops.length), pause: live && sessions.some(other => STOPS.canPause(program, other)),
                step: live && focus.thread !== undefined && (halted || !!(session && session.stepping)), stop: !isOver(program), restart: state !== 'preparing',
                evaluate: halted && !!focus.frame, setVariable: halted && able.setVariable, completions: halted && able.completions, jump: halted && able.jump,
                exceptionInfo: halted && able.exceptionInfo, conditions: able.conditions, counts: able.counts, logs: able.logs, functions: able.functions
            }
        };
    }

    const RANK = ['active', 'inactive', 'not-loaded', 'waiting', 'unable'];

    // Several processes can have it. One of them that stops there is enough.
    function markOf({ sessions, past }, id) {
        const own = sessions.filter(STOPS.hasProgram).map(session => POINTS.markOf(session.points, id)).filter(Boolean);
        if (!own.length) return past[id] || null;
        return own.reduce((best, mark) => (RANK.indexOf(mark.state) < RANK.indexOf(best.state) ? mark : best));
    }

    return { newProgram, reduce, dueAt, viewOf, markOf, isOver, PROCESSES };
});
