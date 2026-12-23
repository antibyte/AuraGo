const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// package.json has "type": "module": run the UMD source in a vm with a fake module, like the other model tests.
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'aura-model.js'), 'utf8'), { module: mod, window: {}, URL });
const M = mod.exports;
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

test('finished blocks stay as they are while the end grows', () => {
    const source = 'Eins\n\n- a\n\n- b\n\n```go\nx := 1\n\ny := 2\n```\n\nZwei\nweiter';
    const { closed, tail } = M.splitMarkdown(source);
    assert.deepEqual(json(closed), ['Eins', '- a\n\n- b', '```go\nx := 1\n\ny := 2\n```']);
    assert.equal(tail, 'Zwei\nweiter');
    for (let length = 1; length < source.length; length += 1) {
        const part = M.splitMarkdown(source.slice(0, length));
        part.closed.forEach((block, index) => assert.equal(block, closed[index], `block ${index} at ${length}`));
    }
    assert.match(M.splitMarkdown('```js\nconst a = 1;\n\nconst b').tail, /const b$/);
    assert.equal(M.splitMarkdown('````md\n```js\n```\n\nx\n````\n\nende').closed.length, 1);
});

test('the growing end shows no half marks', () => {
    const cases = [['Das ist **un', 'Das ist **un**'], ['Das ist **', 'Das ist '], ['Das ist **fett', 'Das ist **fett**'], ['Ein `Pu', 'Ein `Pu`'], ['Ein `', 'Ein '],
        ['Siehe [store](inter', 'Siehe store'], ['Siehe [sto', 'Siehe sto'], ['Fertig **fett**', 'Fertig **fett**'], ['- a\n- **b', '- a\n- **b**'], ['Ein `**` Zeichen', 'Ein `**` Zeichen'],
        ['```go\nx **', '```go\nx **'], ['*', '*']];
    for (const [tail, healed] of cases) assert.equal(M.healTail(tail), healed, tail);
});

test('only whole code blocks count', () => {
    assert.deepEqual(json(M.codeBlocks('a\n```go\nx\n```\nb')), ['x']);
    assert.equal(M.codeBlocks('```\na\n```\n```\nb\n```').length, 2);
    assert.equal(M.codeBlocks('```go\nx').length, 0);
});

test('a code block names its language or its file', () => {
    const name = info => M.codeInfo(info).name;
    assert.deepEqual(['go', 'python', 'c++', 'dockerfile', '', 'internal/store/store.go', 'go:cmd/main.go', 'ts title="src/a.ts"'].map(name),
        ['x.go', 'x.py', 'x.cpp', 'Dockerfile', '', 'internal/store/store.go', 'cmd/main.go', 'src/a.ts']);
    assert.equal(M.codeInfo('go:cmd/main.go').word, 'go');
    assert.equal(M.codeInfo('constructor').name, 'x.constructor');
});

test('links lead to the web, to mail or into the workspace, never elsewhere', () => {
    const target = href => json(M.linkTarget(href));
    assert.deepEqual(target('https://go.dev/doc'), { kind: 'web', url: 'https://go.dev/doc' });
    assert.deepEqual(target('mailto:a@b.de'), { kind: 'mail', url: 'mailto:a@b.de' });
    assert.deepEqual(target('internal/store/store.go#L42'), { kind: 'file', path: 'internal/store/store.go', line: 42 });
    assert.deepEqual(target('store.go:7'), { kind: 'file', path: 'store.go', line: 7 });
    assert.deepEqual(target('/workspace/a%20b.md'), { kind: 'file', path: '/workspace/a b.md', line: 0 });
    for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd', '//evil.example/x',
        '/api/desktop/chat', '/etc/passwd', '../../secret', 'a/%2e%2e/%2e%2e/secret', '#top', '', null]) assert.equal(M.linkTarget(href), null, String(href));
});
