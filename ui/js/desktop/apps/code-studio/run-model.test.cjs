// What the page says about a run, for every way a run can end.
// Run: node --test ui/js/desktop/apps/code-studio/run-model.test.cjs
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const CODES = pureModel('run-codes.js');
const RUNS = pureModel('run-model.js', 'run-codes.js', 'hidden-signs.js');

const START = Date.parse('2026-12-25T08:00:00Z');
const run = more => ({ id: 'r', kind: 'run', name: 'orbit', command: 'go run ./cmd/orbit', cwd: '/workspace', state: 'exited', exit_code: 0, started_at: '2026-12-25T08:00:00Z', ended_at: '2026-12-25T08:00:04Z', ...more });
// A label with its values, as runText() makes it, but in English.
const say = label => (label ? label.text.replace(/\{\{(\w+)\}\}/g, (_, name) => { const value = label.vars[name]; return value && typeof value === 'object' ? say(value) : String(value); }) : '');
const told = (more, options) => {
    const view = RUNS.runView(run(more), START + 252000, options);
    return { state: view.state, tone: view.tone, text: [say(view.word), say(view.detail)].filter(Boolean).join(' | '), actions: Array.from(view.actions).join(' ') };
};

test('a name shows each sign nobody sees, and one of nothing else is known as such', () => {
    const table = [['dev', 'dev'], ['Tests\u00ad', 'Tests•'], ['a\u200d\u200cb', 'a••b'], ['\u202eexe', '•exe'], ['\u3164', '•'], ['\u2800\u2800', '••'], ['two\n\tlines', 'two lines'], ['a\u00a0 \u2003b', 'a b'], [null, '']];
    table.forEach(([name, shown]) => assert.equal(RUNS.cleanLabel(name), shown, JSON.stringify(name)));
    assert.deepEqual(['dev', 'a\u00ad', '\u3164', ' \u2800 \u200b', '  ', '', null].map(RUNS.isNameless), [false, false, true, true, true, false, false]);
});

test('while it runs', () => {
    const running = { state: 'running', exit_code: null, ended_at: null };
    assert.deepEqual(told(running), { state: 'running', tone: 'success', text: 'Running for 4 min', actions: 'stop' });
    assert.deepEqual(told({ ...running, stopping: true }), { state: 'stopping', tone: '', text: 'Stopping…', actions: '' });
    assert.deepEqual(told({ ...running, reason_code: 'stop_incomplete', left: { count: 3, why: 'other_user' } }), {
        state: 'running', tone: 'warning', text: 'A part of the program is still running. | 3 processes are left. They belong to another user, for example after sudo.', actions: 'stop-again'
    });
});

test('exit codes', () => {
    const ends = {
        0: ['done', 'Finished after 4 s', 'again'], 1: ['failed', 'Ended with code 1 after 4 s', 'fix debug again'], 130: ['stopped', 'Ended with Ctrl+C after 4 s', 'again'],
        126: ['failed', 'Ended with code 126 after 4 s | The program was not found or cannot be executed.', 'tools again'],
        127: ['failed', 'Ended with code 127 after 4 s | The program was not found or cannot be executed.', 'tools again'],
        137: ['failed', 'Ended by the system (signal 9) | Often there is not enough memory: the workspace has 4096 MB.', 'again'],
        139: ['failed', 'Ended by signal 11 (SIGSEGV)', 'again'], 143: ['failed', 'Ended by signal 15 (SIGTERM)', 'again'],
        159: ['failed', 'Ended by signal 31', 'again'], 255: ['failed', 'Ended with code 255 after 4 s', 'fix debug again']
    };
    for (const [code, [state, text, actions]] of Object.entries(ends)) {
        const view = told({ exit_code: Number(code) }, { memoryMB: 4096 });
        assert.deepEqual([view.state, view.text, view.actions], [state, text, actions], code);
    }
    assert.match(told({ exit_code: 137 }).text, /Often there is not enough memory\.$/, 'nobody knows the memory of a server');
});

test('every reason the server gives has a sentence of its own and something to do', () => {
    const failed = { state: 'failed', exit_code: null };
    const lost = { state: 'lost', exit_code: null };
    const stopped = { state: 'stopped', exit_code: null };
    const table = [
        [stopped, '', 'stopped', 'Stopped after 4 s', 'again'],
        [stopped, 'time_limit', 'stopped', 'Ended after 12 hours. No program runs longer here.', 'again'],
        [stopped, 'access_revoked', 'stopped', 'Ended because a setting does not allow running it.', ''],
        [stopped, 'server_shutdown', 'stopped', 'Ended because AuraGo was restarted.', 'again'],
        [{ state: 'exited', exit_code: 0, left: { count: 1, why: 'device' } }, 'stop_incomplete', 'stopped', 'A part of the program is still running. | 1 process is left. It waits for a disk or a network share that does not answer.', 'anyway'],
        [{ ...lost, left: { count: 0 } }, 'stop_incomplete', 'lost', 'A part of the program is still running. | Whether everything has ended could not be checked.', 'anyway'],
        [{ ...stopped, left: { count: 2, why: 'root', can_end: true } }, 'stop_incomplete', 'stopped', 'A part of the program is still running. | 2 processes are left. They could not be ended.', 'end-rest anyway'],
        [{ ...stopped, stopping: true, left: { count: 2, can_end: true } }, 'stop_incomplete', 'stopped', 'What is left is being ended…', ''],
        [lost, 'container_stopped', 'stopped', 'The workspace was stopped.', 'again'],
        [failed, 'container_not_running', 'stopped', 'The workspace was stopped.', 'again'],
        [lost, 'connection_lost', 'lost', 'The connection to the workspace broke off. It is not known whether the program is still running.', 'reconnect anyway'],
        [failed, 'ssh_connection_lost', 'failed', 'The connection to the workspace broke off. It is not known whether the program is still running.', 'reconnect anyway'],
        [lost, 'exit_unknown', 'lost', 'Ended. The exit code is not known.', 'again'],
        [{ ...failed, cwd: '/workspace/shop/api' }, 'cwd_not_found', 'failed', 'The folder api is missing.', 'entry again'],
        [{ ...failed, argv: ['cargo', 'test'] }, 'command_not_found', 'failed', 'cargo is not installed here.', 'tools again'],
        [{ ...failed, command: '$(tool) x' }, 'command_not_found', 'failed', 'The program was not found or cannot be executed.', 'tools again'],
        [failed, 'start_refused', 'failed', 'The workspace refused the start.', 'retry'],
        [failed, 'start_timeout', 'failed', 'The workspace did not answer in time.', 'retry'],
        [failed, 'container_changed', 'failed', 'The workspace was replaced in the meantime.', 'again']
    ];
    for (const [more, code, state, text, actions] of table) {
        const view = told({ ...more, reason_code: code });
        assert.deepEqual([view.state, view.text, view.actions], [state, text, actions], code);
    }
});

test('what may go on after its end is started beside only with a click', () => {
    const may = more => RUNS.mayGoOn(run(more));
    [{ state: 'lost' }, { state: 'lost', reason_code: 'connection_lost' }, { state: 'failed', reason_code: 'ssh_connection_lost' }, { state: 'lost', reason_code: 'from_a_newer_server' }, { state: 'exited', left: { count: 1 } },
        { state: 'stopped', reason_code: 'stop_incomplete' }].forEach(more => assert.equal(may(more), true, JSON.stringify(more)));
    [{}, { state: 'stopped' }, { state: 'failed', reason_code: 'start_refused' }, { state: 'lost', reason_code: 'exit_unknown' }, { state: 'lost', reason_code: 'server_shutdown' }, { state: 'lost', reason_code: 'container_stopped' }, { state: 'running', reason_code: 'stop_incomplete' },
        { state: 'exited', left: { count: 0 } }].forEach(more => assert.equal(may(more), false, JSON.stringify(more)));
});

test('why an app was refused: a sentence only when all it needs is there', () => {
    const told = body => (CODES.reasonLabel(body, 'app') || {}).key || '';
    assert.equal(told({ reason: 'manifest_missing' }), 'codeStudio.appError_manifest_missing');
    assert.equal(told({ reason: 'app_large', count: 2000, size: 100 }), 'codeStudio.appError_app_large');
    assert.deepEqual([{ reason: 'app_large', count: 2000 }, { reason: 'entry_missing' }, { reason: 'something_new' }, { reason: 'constructor' }, {}, null].map(told), ['', '', '', '', '', '']);
});

test('a clone: its codes, and submodules are no failure', () => {
    for (const code of CODES.codesOf('clone')) {
        if (code === 'clone_has_submodules') continue;
        const view = told({ kind: 'clone', exit_code: code === 'clone_stopped' ? 75 : 128, reason_code: code });
        assert.equal(view.text, CODES.codeLabel(code, 'clone').text, code);
        assert.equal(view.state, code === 'clone_stopped' ? 'stopped' : 'failed', code);
    }
    for (const code of ['target_not_empty', 'target_busy', 'disk_full', 'project_failed', 'permission_denied', 'git_not_installed']) {
        assert.equal(told({ kind: 'clone', exit_code: 1, reason_code: code }).text, CODES.codeLabel(code, 'project').text);
    }
    assert.deepEqual(told({ kind: 'clone', reason_code: 'clone_has_submodules' }), { state: 'done', tone: 'success', text: 'Finished after 4 s | The repository uses submodules. They were not fetched.', actions: 'again' });
});

test('a code nobody knows says only what is certain', () => {
    assert.equal(told({ state: 'failed', exit_code: null, reason_code: 'new_thing' }).text, 'The program did not start | The log of AuraGo names the reason.');
    assert.equal(told({ state: 'lost', exit_code: null, reason_code: 'new_thing' }).text, 'The program is no longer running | The log of AuraGo names the reason.');
    assert.equal(told({ state: 'exited', exit_code: 3, reason_code: 'new_thing' }).text, 'Ended with code 3 after 4 s');
    assert.equal(told({ state: 'failed', exit_code: null, reason_code: 'docker_disabled' }, { say: code => (code === 'docker_disabled' ? 'Docker is off.' : '') }).text, 'The program did not start | Docker is off.');
    assert.equal(told({ state: 'failed', exit_code: null, reason_code: 'permission_denied' }).text.includes('new folder'), false, 'the sentence of a clone says nothing about a program');
    for (const broken of [{}, { state: 'exited', exit_code: null, started_at: 'x', ended_at: null }, { state: 'sleeping' }]) assert.ok(say(RUNS.runView(broken, START).word));
});

test('times: exact at the end, calm while it runs, never negative', () => {
    const time = (ms, coarse) => say(RUNS.duration(ms, { coarse }));
    assert.deepEqual([0, 1249, 9940, 9960, 59400, 59600, 72000, 119700, 660000, 3599800, 3900000, 43200000].map(ms => time(ms)),
        ['0 s', '1.2 s', '9.9 s', '10 s', '59 s', '1 min', '1 min 12 s', '2 min', '11 min', '1 h', '1 h 5 min', '12 h']);
    assert.deepEqual([1249, 72000].map(ms => time(ms, true)), ['1 s', '1 min']);
    assert.match(say(RUNS.runView(run({ state: 'running', ended_at: null, started_at: '2026-12-25T09:00:00Z' }), START).word), /for 0 s$/);
});

test('the program of a command, as far as it can be told', () => {
    const program = command => RUNS.programOf({ command });
    assert.deepEqual(['go run .', 'PORT=8080 LOG=1 npm run dev', './bin/orbit', '(cd x && make)', '$(which go) run', '', '"my tool" x'].map(program), ['go', 'npm', './bin/orbit', '', '', '', '']);
});

test('a run belongs to its entry', () => {
    assert.equal(RUNS.sameEntry({ kind: 'run', entry: 'shop|npm:dev' }, 'shop|npm:dev'), true);
    assert.equal(RUNS.sameEntry({ kind: 'run', entry: '' }, ''), false);
    assert.equal(RUNS.sameEntry(null, 'x'), false);
});

const hasShell = !cp.spawnSync('sh', ['-c', 'exit 0']).error;

// What would break out only makes a file, in an empty folder that is the home folder as well.
test('a real shell reads a quoted word as nothing but this word', { skip: hasShell ? false : 'no sh here' }, () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-quote-'));
    const names = ["'; touch owned; '", '$(touch owned)', '`touch owned`', 'two\nlines', '-n', '--help', '"', '\\', "a'b'c", '$HOME', '*', '~', '!!', 'a b', '&& touch owned', '', 'ümlaut'];
    try {
        for (const name of names) {
            const answer = cp.spawnSync('sh', ['-c', `printf %s ${RUNS.shellQuote(name)}`], { cwd: folder, env: { ...process.env, HOME: folder }, encoding: 'utf8' });
            assert.deepEqual([answer.status, answer.stderr], [0, ''], name);
            assert.equal(answer.stdout, name);
        }
        assert.deepEqual(fs.readdirSync(folder), []);
    } finally {
        fs.rmSync(folder, { recursive: true, force: true });
    }
    assert.equal(RUNS.shellQuote(null), "''");
});
