// What the recordings do not show: answers that come late, twice, in another order or never, a socket that closes at any
// place, and a user who presses everything at the wrong time. Whatever happens, every question gets one answer, nothing is
// started twice, nothing from an earlier stop is shown, and there is always a way to the end.
const test = require('node:test');
const assert = require('node:assert/strict');
const { MACHINE, WIRE, createStage } = require('./dap-stage.fixture.cjs');
const { recordings, readPrograms } = require('./dap-replay.fixture.cjs');

const PROGRAMS = recordings().flatMap(recording => readPrograms(recording).map(({ index }) => ({
    recording, program: index, loose: recording === 'go-panic' && index === 1 ? ['setExceptionBreakpoints'] : []
})));
const CLOSES = [1000, 1001, 1003, 1005, 1006, 1007, 1008, 1009, 1011, 1012, 4401, 4403, 4404, 4429, 4500, 4999];

// The same numbers every time, so that a failure can be repeated. xorshift32
function dice(seed) {
    let state = (seed * 2654435761) >>> 0 || 1;
    return below => {
        state ^= state << 13; state >>>= 0;
        state ^= state >>> 17;
        state ^= state << 5; state >>>= 0;
        return state % below;
    };
}

const starts = stage => stage.opened.filter(({ parent }) => !parent).length;

// After it the program is over, by itself or because the user stops it. Twice: the first click is polite.
function finish(stage, where) {
    stage.run();
    if (!MACHINE.isOver(stage.program)) stage.does('stop').run();
    assert.deepEqual(stage.problems(), [], where);
}

const nameOf = ({ recording, program }) => `${recording} ${program}`;

test('answers that events overtake, that come twice or in another order change nothing about the end', () => {
    PROGRAMS.forEach(options => {
        const expected = createStage(options).follow().run().program;
        const roll = dice(7);
        const disorders = {
            late: { late: 40 }, 'late by turns': { late: () => roll(5) * 30 }, twice: { twice: () => true },
            'the other way round': { late: 5, reverse: true }, everything: { late: () => roll(4) * 10, twice: () => roll(3) === 0, delay: 3 }
        };
        Object.entries(disorders).forEach(([name, disorder]) => {
            const stage = createStage({ ...options, disorder }).follow();
            const where = `${nameOf(options)}, ${name}`;
            finish(stage, where);
            const { state, end, stops } = stage.program;
            assert.deepEqual([state, end.kind, end.code, end.exitCode, stops], [expected.state, expected.end.kind, expected.end.code, expected.end.exitCode, expected.stops], where);
            assert.equal(starts(stage), 1, where);
        });
    });
});

test('an answer that never comes keeps nothing waiting', () => {
    PROGRAMS.forEach(options => {
        const sent = new Set(createStage(options).follow().run().sent.filter(({ message }) => message.type === 'request').map(({ message }) => message.command));
        const drops = [...sent].map(command => [command, [command]]);
        [...drops, ['all of them', () => true]].forEach(([name, drop]) => {
            const stage = createStage({ ...options, disorder: { drop } }).follow({ max: 400 });
            finish(stage, `${nameOf(options)} without an answer to ${name}`);
            assert.equal(starts(stage), 1);
        });
    });
});

// The machine never changes a program, so any moment can be played on in as many ways as one likes.
function closeAt(program, tickets, socket, close, now, where) {
    let clock = now, opened = 0;
    const settled = new Map();
    const queue = [{ type: 'closed', socket, code: close, reason: '' }];
    const open = new Set(program.sessions.filter(session => session.state !== 'cut').map(session => session.socket));
    for (let i = 0; i < 200; i++) {
        let event = queue.shift();
        if (!event) {
            if (MACHINE.isOver(program)) break;
            const due = MACHINE.dueAt(program);
            if (due === Infinity) event = { type: 'stop' };
            else {
                clock = Math.max(clock, due);
                event = { type: 'tick' };
            }
        }
        if (event.type === 'closed') open.delete(event.socket);
        const { program: next, effects } = MACHINE.reduce(program, { ...event, now: clock });
        program = next;
        effects.forEach(effect => {
            if (effect.type === 'settle') settled.set(effect.ticket, (settled.get(effect.ticket) || 0) + 1);
            if (effect.type === 'send') assert.ok(open.has(effect.socket), `${where}: something is sent to a closed socket`);
            if (effect.type === 'close') queue.push({ type: 'closed', socket: effect.socket, code: 1005, reason: '' });
            if (effect.type === 'open') { open.add(effect.socket); opened += effect.parent ? 0 : 1; }
            if (effect.type === 'respawn') assert.fail(`${where}: it starts again by itself`);
        });
    }
    assert.ok(MACHINE.isOver(program), `${where}: it stays ${program.state}`);
    assert.equal(MACHINE.dueAt(program), Infinity, where);
    assert.deepEqual([program.sessions.length, open.size, opened], [0, 0, 0], where);
    tickets.forEach(ticket => assert.equal(settled.get(ticket), 1, `${where}: question ${ticket}`));
    return program;
}

test('a socket can close at every single place', t => {
    let places = 0;
    PROGRAMS.forEach(options => {
        const onEvent = (stage, { type }) => {
            const { program, answers, now } = stage;
            const tickets = answers.map((entry, i) => (entry.answer ? -1 : i)).filter(i => i >= 0);
            program.sessions.forEach(({ socket, parent, state }) => {
                const codes = parent ? [1000, 1006] : CLOSES;
                codes.forEach(code => {
                    const where = `${nameOf(options)} after ${type}, ${program.state}, socket ${socket} ${state} closes with ${code}`;
                    const over = closeAt(program, tickets, socket, code, now, where);
                    if (!parent && code !== 1000) assert.notEqual(over.end.kind, 'exit', where);
                    places++;
                });
            });
        };
        // Hundreds of `continued` in a row look the same from outside.
        let last = '';
        const some = (stage, event) => {
            const { program } = stage;
            const look = JSON.stringify([program.state, program.sessions.map(session => [session.state, session.stops.length, session.stepping, session.wire.open.map(entry => entry.command), session.wire.queue.length]), program.stops]);
            if (look !== last) onEvent(stage, event);
            last = look;
        };
        createStage({ ...options, onEvent: some }).follow().run();
    });
    t.diagnostic(`${places} places`);
    assert.ok(places > 20000, `only ${places}`);
});

test('the connection can break off while everything is on its way', () => {
    PROGRAMS.forEach(options => {
        [1, 3, 9, 25, 60].forEach(after => [false, true].forEach(child => [1000, 1006, 1012, 4500].forEach(code => {
            const stage = createStage({ ...options, disorder: { late: 15, close: { after, code, child } } }).follow();
            const where = `${nameOf(options)}, ${child ? 'process' : 'program'} closes with ${code} after ${after}`;
            finish(stage, where);
            assert.equal(starts(stage), 1, where);
        })));
    });
});

const PRESSES = ['resume', 'pause', 'over', 'into', 'out', 'stop', 'restart', 'select', 'breakpoints', 'ask', 'ask', 'wait', 'wait', 'wait'];

function press(stage, roll) {
    const kind = PRESSES[roll(PRESSES.length)];
    const { sessions, focus, wanted } = stage.program;
    if (['over', 'into', 'out'].includes(kind)) stage.does('step', { kind });
    else if (kind === 'wait') stage.run(roll(400));
    else if (kind === 'breakpoints') stage.does(kind, { wanted: { ...wanted, files: roll(2) ? [] : wanted.files } });
    else if (kind === 'select') {
        const session = sessions[roll(sessions.length || 1)];
        const stop = session && session.stops[0];
        stage.does(kind, stop ? { session: session.id, thread: stop.thread } : { session: 'nobody', thread: 1 });
    } else if (kind === 'ask') {
        const reads = [['threads', null], ['stackTrace', { threadId: focus.thread || 1, startFrame: 0, levels: 20 }], ['scopes', { frameId: (focus.frame || { id: 1 }).id }], ['evaluate', { expression: 'a', context: 'repl' }]];
        const [command, asked] = reads[roll(reads.length)];
        stage.asks(command, asked, { at: roll(2) && focus.frame ? focus.frame.at : undefined });
    } else stage.does(kind);
}

test('a user who presses everything at the wrong time starts nothing twice', () => {
    const seen = new Set();
    PROGRAMS.forEach((options, i) => {
        for (let seed = 1; seed <= 40; seed++) {
            const roll = dice(seed * 1000 + i);
            const silentClose = seed % 5 === 0;
            const disorder = { late: () => roll(6) * 20, delay: roll(3), twice: () => roll(5) === 0, drop: () => roll(12) === 0 };
            const stage = createStage({ ...options, disorder, asksAgain: seed % 2 === 0, plan: () => (roll(4) ? {} : null), silentClose });
            stage.does('start');
            for (let n = 0; n < 60; n++) {
                press(stage, roll);
                seen.add(stage.program.state);
            }
            stage.run();
            const where = `${nameOf(options)}, seed ${seed}`;
            if (!MACHINE.isOver(stage.program)) stage.does('stop').run();
            // A browser can take long to say that a socket has closed. The machine does not wait for that.
            const problems = stage.problems().filter(words => !silentClose || !/^socket \d+ is open$|while the first one is open$/.test(words));
            assert.deepEqual(problems, [], where);
            assert.ok(stage.sent.every(({ message }) => message.type === 'response' || WIRE.REQUESTS.includes(message.command)), where);
        }
    });
    ['preparing', 'connecting', 'building', 'starting', 'running', 'paused', 'ending', 'ended', 'failed'].forEach(state => assert.ok(seen.has(state), `never ${state}`));
});
