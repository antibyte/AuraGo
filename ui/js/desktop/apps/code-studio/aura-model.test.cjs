const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const M = pureModel('aura-model.js', 'aura-text-model.js');
const json = value => JSON.parse(JSON.stringify(value));

const say = content => ({ event: 'llm_stream_delta', content });
const call = (action, args) => ({ event: 'tool_call', detail: JSON.stringify(Object.assign({ action }, args)) });
const act = (id, tool_name, state, more) => ({ type: 'agent_action', payload: Object.assign({ id, tool_name, state }, more) });
const run = events => { const turn = M.newTurn(); events.forEach(event => M.reduceTurn(turn, event)); return turn; };
const words = line => (line.label.code || line.label.text.replace(/\{\{(\w+)\}\}/g, (_, name) => line.label.vars[name]));

test('a turn keeps text and steps in their order', () => {
    const turn = run([
        say('Ich sehe '), say('nach.'), { event: 'llm_stream_done', finish_reason: 'tool_calls' },
        act('a', 'virtual_desktop_files', 'proposed', { operation: 'read_file' }), call('virtual_desktop_files', { operation: 'read_file', path: 'internal/store/store.go' }),
        act('a', 'virtual_desktop_files', 'started', { operation: 'read_file' }), act('a', 'virtual_desktop_files', 'succeeded', { operation: 'read_file', duration_ms: 12 }),
        act('b', 'virtual_desktop_files', 'started', { operation: 'read_file' }), call('virtual_desktop_files', { operation: 'read_file', path: 'router.go' }),
        act('b', 'virtual_desktop_files', 'succeeded', { operation: 'read_file' }),
        say('Fertig.'), { event: 'llm_stream_done', finish_reason: 'stop' }, { event: 'final_response', detail: 'Fertig.' }
    ]);
    M.endTurn(turn);
    assert.deepEqual(json(turn.parts.map(part => part.kind)), ['text', 'steps', 'text']);
    assert.equal(turn.status, 'done');
    const lines = M.stepLines(turn.parts[1].steps);
    assert.equal(lines.length, 1);
    assert.equal(words(lines[0]), 'store.go and router.go read');
    assert.equal(M.turnText(turn), 'Ich sehe nach.\n\nFertig.');
});

test('steps say what runs, what failed and why', () => {
    const turn = run([
        act('a', 'execute_shell', 'started'), call('execute_shell', { command: 'go test ./...\nsecond line' }), act('a', 'execute_shell', 'failed', { error: 'Tool Output: exit status 1\nmore' }),
        act('b', 'virtual_desktop_files', 'started', { operation: 'patch_file' })
    ]);
    const lines = M.stepLines(turn.parts[0].steps);
    assert.deepEqual(json(lines.map(line => [line.verb, line.state, words(line), line.error])), [['run', 'failed', 'go test ./...', 'exit status 1'], ['write', 'running', 'Changing files', '']]);
    assert.equal(M.turnActivity(turn), '');
    M.endTurn(turn, { stopped: true });
    assert.equal(turn.parts[0].steps[1].state, 'cancelled');
});

test('what was not done does not read as if it was', () => {
    const file = (id, state, operation, name, more) => act(id, 'virtual_desktop_files', state, { operation, target: { kind: 'path', text: '/workspace/' + name }, ...more });
    const lines = M.stepLines(M.endTurn(run([
        file('a', 'succeeded', 'write_file', 'a.go'), file('b', 'failed', 'write_file', 'b.go', { error: '{"status":"error","message":"read-only"}' }),
        file('c', 'blocked', 'delete_file', 'c.go', { error: 'no' }), act('d', 'virtual_desktop_files', 'failed', { operation: 'read_file' }),
        file('e', 'failed', 'list_files', 'x'), file('f', 'succeeded', 'write_file', 'f.go'), file('g', 'started', 'write_file', 'g.go'), file('h', 'started', 'write_file', 'h.go')
    ]), { stopped: true }).parts[0].steps);
    assert.deepEqual(json(lines.map(line => [words(line), line.state, line.error])), [
        ['a.go changed', 'done', ''], ['b.go not changed', 'failed', 'read-only'], ['c.go not deleted', 'failed', 'no'], ['Files not read', 'failed', ''],
        ['Folders not looked through', 'failed', ''], ['f.go changed', 'done', ''], ['g.go: cancelled', 'cancelled', ''], ['h.go: cancelled', 'cancelled', '']
    ]);
});

test('a call that was held back to read the rules first is no step', () => {
    const held = { operation: 'write_file', error: 'Tool Output: {"status":"blocked","code":"task_rules_loaded","message":"Required task rules have been loaded for virtual_desktop_files."}' };
    const start = [say('Ich lege sie an.'), act('a', 'virtual_desktop_files', 'started', { operation: 'write_file' })];
    const turn = run([...start, act('a', 'virtual_desktop_files', 'blocked', held)]);
    assert.deepEqual(json(turn.parts.map(part => part.kind)), ['text']);
    assert.equal(M.turnActivity(turn), 'thinking');
    const target = { kind: 'path', text: '/workspace/a.go' };
    M.reduceTurn(turn, act('b', 'virtual_desktop_files', 'succeeded', { operation: 'write_file', target }));
    assert.deepEqual(json(M.stepLines(turn.parts[1].steps).map(words)), ['a.go changed']);
    // Two at once: only the one that was held back goes.
    const both = run([act('x', 'execute_shell', 'succeeded', { target: { kind: 'command', text: 'ls' } }), act('y', 'virtual_desktop_files', 'started'), act('y', 'virtual_desktop_files', 'blocked', held)]);
    assert.deepEqual(json(M.stepLines(both.parts[0].steps).map(words)), ['ls']);
    assert.deepEqual(json(M.stepSum(both)), { count: 1, failed: 0 });
});

test('a call that arrives before its step names it as well', () => {
    const turn = run([call('execute_shell', { command: 'make' }), act('a', 'execute_shell', 'started')]);
    assert.equal(words(M.stepLines(turn.parts[0].steps)[0]), 'make');
});

test('tool calls and thoughts written into the text never show', () => {
    const turn = run([say('Ich prüfe das.\n```json\n{"action": "execute_shell", "command": "ls"}\n```'), act('a', 'execute_shell', 'started')]);
    assert.equal(turn.parts[0].text, 'Ich prüfe das.');
    const bare = run([say('{"action": "execute_shell"}'), act('a', 'execute_shell', 'started')]);
    assert.deepEqual(json(bare.parts.map(part => part.kind)), ['steps']);
    assert.equal(M.visibleText('<think>geheim</think>Ja.<done/>'), 'Ja.');
    assert.equal(M.visibleText('<think>noch offen'), '');
    assert.equal(M.visibleText('{"action": "x", "a": 1'), '');
    // An answer that shows such a call as code keeps it.
    assert.match(M.visibleText('So sieht es aus:\n```json\n{"action": "x"}\n```'), /"action"/);
});

test('the stored answer completes the streamed one without doubling it', () => {
    const cut = run([say('Der Anfa'), { event: 'final_response', detail: 'Der Anfang und das Ende.' }]);
    assert.equal(M.turnText(cut), 'Der Anfang und das Ende.');
    const early = run([say('Erledigt.'), act('a', 'manage_memory', 'succeeded'), { event: 'final_response', detail: 'Erledigt.' }]);
    assert.equal(M.turnText(early), 'Erledigt.');
    assert.equal(M.turnText(run([{ event: 'final_response', detail: '/help' }])), '/help');
});

test('a turn ends as done, stopped, failed or broken off', () => {
    assert.equal(M.endTurn(run([say('x')])).status, 'done');
    assert.equal(M.endTurn(run([say('x')]), { stopped: true, complete: false }).status, 'stopped');
    const refused = M.endTurn(run([{ event: 'llm_stream_done', finish_reason: 'error', error: 'nope', code: 'turn_failed' }]));
    assert.deepEqual([refused.status, refused.error.code, refused.error.text], ['failed', 'turn_failed', 'nope']);
    const broken = M.endTurn(run([say('halb')]), { complete: false });
    assert.deepEqual([broken.status, broken.error.code, M.turnText(broken)], ['failed', 'connection_lost', 'halb']);
});

test('a question holds its options and is asked once', () => {
    const event = { type: 'question_user', payload: { question_id: 'q1', question: 'Neu?', options: [{ label: 'Ja', value: 'y' }, { value: 'n' }], timeout_seconds: 30, session_id: 'virtual-desktop' } };
    const turn = run([event, event]);
    assert.equal(turn.parts.length, 1);
    assert.deepEqual(json(turn.parts[0].options.map(option => option.label)), ['Ja', 'n']);
    assert.equal(turn.parts[0].freeText, false);
    assert.equal(M.turnActivity(turn), '');
    assert.equal(run([{ event: 'question_user', detail: JSON.stringify({ question: 'Wie?', question_id: 'q2' }) }]).parts[0].freeText, true);
});

test('the activity line speaks only when nothing else does', () => {
    assert.equal(M.turnActivity(M.newTurn()), 'thinking');
    assert.equal(M.turnActivity(run([say('Hallo')])), '');
    assert.equal(M.turnActivity(run([say('Hallo'), { event: 'llm_stream_delta', tool_name: 'execute_shell' }])), 'preparing');
    assert.equal(M.turnActivity(run([act('a', 'x', 'succeeded')])), 'thinking');
    assert.equal(M.turnActivity(M.endTurn(M.newTurn())), '');
});

test('the end of the stream does not say again what stands above the steps', () => {
    const turn = run([say('Ich lese.'), act('a', 'execute_shell', 'succeeded'), say('Fertig.'), { event: 'final_response', detail: 'Ich lese.\n\nFertig.' }]);
    assert.deepEqual(json(turn.parts.filter(part => part.kind === 'text').map(part => part.text)), ['Ich lese.', 'Fertig.']);
});

test('a step names what the server says it works on, and hides what is long', () => {
    const turn = run([
        act('a', 'code_studio_workspace', 'started', { operation: 'write_file', target: { kind: 'path', text: '/workspace/a/b.go' } }),
        act('a', 'code_studio_workspace', 'completed', { operation: 'write_file', target: { kind: 'path', text: '/workspace/a/b.go' }, result: 'ok' }),
        act('b', 'some_tool', 'completed', { target: { kind: 'command', text: 'go vet ./...' }, result: 'x'.repeat(9000) }),
        act('c', 'some_tool', 'failed', { target: { kind: 'query', text: 'func Put' }, error: 'nichts' })
    ]);
    const lines = M.stepLines(turn.parts[0].steps);
    assert.deepEqual(json(lines.map(words)), ['b.go changed', 'go vet ./...', 'Searched for “func Put”']);
    assert.deepEqual(json(M.stepDetails(lines[0])), [{ path: '/workspace/a/b.go', text: 'ok' }]);
    const long = M.stepDetails(lines[1])[0];
    assert.ok(long.text.startsWith('xxx') && long.text.length === 4000, String(long.text.length));
    // What the line says already, and that something went well, is no detail.
    const lone = more => json(M.stepDetails(M.stepLines(run([act('x', 'some_tool', 'completed', more)]).parts[0].steps)[0]));
    assert.deepEqual(json(M.stepDetails(lines[2])), []);
    assert.deepEqual(lone({ target: { kind: 'path', text: '/workspace/a.go' }, operation: 'write_file', result: '{"status":"ok"}' }), [{ path: '/workspace/a.go', text: '' }]);
    assert.deepEqual(lone({ target: { kind: 'command', text: 'a\nb' }, result: 'ok' }), [{ path: '', text: 'a\nb\nok' }]);
    assert.deepEqual(json(M.stepSum(turn)), { count: 3, failed: 1 });
});

test('a picture or a sound of an answer is only its name', () => {
    const turn = run([{ event: 'image', detail: JSON.stringify({ web_path: '/files/a/bild.png' }) }, { event: 'audio', payload: { title: 'Ansage', path: 'https://attack.example/x.mp3' } }, { event: 'image', detail: '{}' }]);
    assert.deepEqual(json(turn.parts.map(part => [part.kind, part.text])), [['file', 'bild.png'], ['file', 'Ansage']]);
});

test('the tokens of a turn are those of its end', () => {
    const count = payload => ({ event: 'token_update', payload });
    assert.equal(run([count({ session_total: 100 })]).tokens, null);
    assert.deepEqual(json(run([count({ session_total: 100 }), count({ is_final: true, session_total: 1240, is_estimated: true })]).tokens), { count: 1240, estimated: true });
});

test('a message that starts with a slash reaches the model, and reads as it was written', () => {
    const cases = { '/workspace/x.go erklären': '`/workspace/x.go` erklären', '  /restart': '`/restart`', 'Sieh /restart an': 'Sieh /restart an', '/a`b c': '"/a`b" c' };
    for (const [text, sent] of Object.entries(cases)) assert.equal(M.sentText(text), sent);
    assert.equal(M.shownText(M.sentText('/workspace/x.go erklären')), '/workspace/x.go erklären');
});

test('what a server says in a form that nobody expects breaks nothing', () => {
    const odd = [null, 5, 'x', [], {}, { a: { b: [] } }];
    for (const kind of ['llm_stream_delta', 'llm_stream_done', 'tool_call', 'agent_action', 'question_user', 'budget_warning', 'final_response', 'token_update', 'image']) {
        for (const value of odd) {
            const turn = run([{ event: kind, payload: value, detail: value, content: value }, { event: kind, payload: { id: value, tool_name: value, state: value, target: value, error: value, question: 'Ja?', options: [value, { label: value, value }] } }]);
            M.stepLines(turn.parts.filter(part => part.kind === 'steps').flatMap(part => part.steps)).forEach(M.stepDetails);
            M.turnText(M.endTurn(turn));
        }
    }
    const many = run([{ event: 'question_user', payload: { question: 'Welche?', options: Array.from({ length: 60 }, (_, at) => ({ label: 'a' + at })) } }]).parts[0];
    assert.deepEqual([many.options.length, many.more], [50, 10]);
});

test('a turn whose end this page has not seen says so', () => {
    const unseen = (events, end) => M.endTurn(run(events), end).unseen;
    assert.deepEqual([unseen([say('x')]), unseen([say('x')], { complete: false }), unseen([say('x')], { stopped: true, complete: false })], [false, true, true]);
    assert.equal(unseen([{ event: 'llm_stream_done', finish_reason: 'error', error: 'nope' }], { complete: false }), false);
});
