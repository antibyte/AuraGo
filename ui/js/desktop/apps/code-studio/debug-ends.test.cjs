const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pureModel } = require('./commands.fixture.cjs');

const ENDS = pureModel('debug-ends.js');
const plain = value => JSON.parse(JSON.stringify(value));
const said = (code, data = {}) => ({ code, data: { code, ...data }, text: 'words' });
const endOf = facts => plain(ENDS.endOf({ close: { code: 1000 }, ...facts }));
const short = facts => { const { kind, code } = endOf(facts); return [kind, code]; };

test('an ordinary end needs no sentence', () => {
    const good = endOf({ ran: true, exitCode: 0 });
    assert.deepEqual([good.kind, good.code, good.exitCode, good.tone, good.next], ['exit', '', 0, 'info', ['again']]);
    assert.equal(ENDS.endLabel(good), null);
    const bad = endOf({ ran: true, exitCode: 3 });
    assert.deepEqual([bad.exitCode, bad.tone, bad.next], [3, 'warning', ['again', 'fix']]);
    // js-debug does not always say the code. Nobody is told that it was 0.
    assert.equal(endOf({ ran: true }).exitCode, null);
    const crashed = endOf({ ran: true, crashed: true });
    assert.deepEqual([crashed.kind, crashed.exitCode, crashed.crashed, crashed.tone, crashed.next], ['exit', null, true, 'warning', ['again', 'fix']]);
    assert.equal(endOf({ ran: true, crashed: true, exitCode: 0 }).crashed, false);
    assert.equal(endOf({ ran: true, crashed: true, wish: 'stop' }).crashed, false);
    assert.deepEqual(short({ ran: true, wish: 'stop', close: { code: 1006 } }), ['stopped', '']);
    assert.equal(endOf({ ran: true, wish: 'stop', exitCode: 247 }).exitCode, null);
});

test('the number of the close frame, when nobody has said more', () => {
    const expected = {
        1001: 'offline', 1003: 'debugger_message_invalid', 1005: 'offline', 1006: 'offline', 1007: 'debugger_message_invalid', 1008: 'time_limit', 1009: 'debugger_message_invalid',
        1011: 'debugger_ended', 1012: 'settings_changed', 4401: 'unauthorized', 4403: 'access_ended', 4404: 'debugger_missing', 4429: 'debugger_limit',
        4500: 'debugger_start_failed', 4999: 'unexplained'
    };
    Object.entries(expected).forEach(([code, name]) => {
        assert.deepEqual(short({ ran: true, close: { code: Number(code) } }), ['lost', name], code);
        assert.deepEqual(short({ close: { code: Number(code) } }), ['failed', name], code);
    });
});

test('what the bridge has said counts more than the number, but not more than the access', () => {
    assert.deepEqual(short({ ran: true, notices: [said('connection_lost')], close: { code: 1011 } }), ['lost', 'connection_lost']);
    assert.deepEqual(short({ ran: true, notices: [said('server_shutdown')], close: { code: 1001 } }), ['lost', 'server_shutdown']);
    [[1012, 'settings_changed'], [4401, 'unauthorized'], [4403, 'access_ended']].forEach(([code, name]) => {
        assert.deepEqual(short({ ran: true, notices: [said('debugger_ended')], close: { code } }), ['lost', name]);
    });
    assert.deepEqual(short({ close: { code: 4403, reason: 'The desktop is read-only.' } }), ['failed', 'desktop_readonly']);
    assert.deepEqual(short({ close: { code: 4403, reason: 'toString' } }), ['failed', 'access_ended']);
    // The page knows why there is no answer at all.
    assert.deepEqual(short({ close: { code: 1006, cause: 'container_not_running' } }), ['failed', 'container_not_running']);
});

test('a notice is no end', () => {
    ['debugger_ptrace_blocked', 'debugger_leftovers', 'debugger_message_too_large', 'debugger_processes'].forEach(code => {
        assert.ok(ENDS.isNotice(code) && ENDS.noticeLabel(code).text, code);
        assert.deepEqual(short({ ran: true, notices: [said(code)], exitCode: 0 }), ['exit', ''], code);
        assert.deepEqual(short({ ran: true, notices: [said(code)], close: { code: 1006 } }), ['lost', 'offline'], code);
    });
    assert.equal(ENDS.noticeLabel('debugger_ended'), null);
});

test('a refused launch says what was wrong with it', () => {
    const build = endOf({ adapter: 'go', refusal: { text: 'Failed to launch: Build error: Check the debug console for details.', code: '' }, output: 'main.go:3: undefined: x' });
    assert.deepEqual([build.kind, build.code, build.next, build.output], ['failed', 'build_failed', ['problems', 'fix'], 'main.go:3: undefined: x']);
    assert.deepEqual(short({ adapter: 'python', refusal: { text: 'Build error', code: '' } }), ['failed', 'debugger_launch_failed']);
    // The sentence "the output says why" needs a reason to point to.
    assert.deepEqual(short({ adapter: 'python', refusal: { text: '', code: '' } }), ['failed', 'debugger_start_failed']);
    assert.deepEqual(short({}), ['failed', 'debugger_start_failed']);
    assert.deepEqual(short({ output: 'no such module' }), ['failed', 'debugger_launch_failed']);
    assert.deepEqual(short({ adapter: 'go', refusal: { text: 'could not launch process', code: '' }, notices: [said('debugger_ptrace_blocked')] }), ['failed', 'debugger_ptrace_blocked']);
    assert.deepEqual(short({ refusal: { text: 'args is no list', code: 'debugger_launch_invalid' } }), ['failed', 'debugger_launch_invalid']);
});

test('a program that is not there is named', () => {
    const start = program => endOf({ adapter: 'python', refusal: { text: `Failed to spawn launcher: [Errno 2] No such file or directory: '${program}'`, code: '' } });
    const python = start('python');
    assert.deepEqual([python.kind, python.code, python.next], ['failed', 'program_missing', ['entry']]);
    assert.equal(ENDS.endLabel(python).key, 'codeStudio.toolPythonName', 'debugpy runs with python3, so there is one');
    const older = ENDS.endLabel(start('python3.9'));
    assert.deepEqual([older.key, older.vars.tool], ['codeStudio.debugError_program_missing', 'python3.9']);
});

test('a missing debugger says which one, and why it is not taken', () => {
    const refused = { reason: 'writable', path: '/usr/bin/dlv' };
    const end = endOf({ notices: [said('debugger_folder_unsafe', { tool: 'dlv', refused })], close: { code: 4404 } });
    assert.deepEqual([end.tool, end.refused, end.next], ['dlv', refused, ['install', 'run']]);
    assert.equal(ENDS.endLabel(end).vars.tool, 'dlv');
});

test('every end has a sentence, one of its own before the program ran where nothing was ended', () => {
    Object.keys(ENDS.ENDS).forEach(code => {
        const label = ENDS.endLabel({ code, kind: 'lost', tool: '' });
        assert.ok(label.general || label.text, code);
        assert.ok(!label.general || !Object.hasOwn(ENDS.TEXTS, code), code);
    });
    const before = ENDS.endLabel(endOf({ close: { code: 1012 } }));
    assert.deepEqual([before.key, before.text], ['codeStudio.debugNotStarted_settings_changed', 'The settings have changed. The program was not started.']);
    assert.equal(ENDS.endLabel(endOf({ ran: true, close: { code: 1012 } })).key, 'codeStudio.debugError_settings_changed');
    Object.keys(ENDS.BEFORE).forEach(code => assert.ok(Object.hasOwn(ENDS.TEXTS, code), code));
});

test('where another part has the sentence, it really has one', () => {
    const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
    const [errors, places, codes] = [read('error-text.js'), read('workspace-errors.js'), pureModel('run-codes.js')];
    const model = pureModel('workspace-model.js');
    const general = Object.keys(ENDS.ENDS).map(code => ENDS.endLabel({ code, kind: 'failed', tool: '' })).filter(label => label.general);
    assert.ok(general.length > 20);
    general.forEach(({ general: where, code }) => {
        const kinds = [code, model.classifyError({ code })].filter(kind => kind !== 'other');
        if (where === 'workspace') assert.ok(kinds.some(kind => places.includes(`case '${kind}':`)), code);
        else assert.ok(new RegExp(`^ {8}${code}: `, 'm').test(errors) || codes.codeLabel(code), code);
    });
});

test('a code from tomorrow gets an honest sentence', () => {
    ['new_reason', 'toString', '__proto__'].forEach(code => {
        const end = endOf({ ran: true, notices: [said(code)], close: { code: 1011 } });
        const label = ENDS.endLabel(end);
        assert.deepEqual([end.kind, end.code, label.key, label.vars.code], ['lost', code, 'codeStudio.debugError_unexplained', code]);
        assert.equal(ENDS.endLabel({ ...end, kind: 'failed' }).key, 'codeStudio.debugNotStarted_unexplained');
    });
    assert.equal(ENDS.endLabel(endOf({ ran: true, close: { code: 4999, reason: 'odd' } })).vars.code, '4999 odd');
});
