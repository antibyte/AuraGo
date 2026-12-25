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

test('a longer text goes on from what was split before, with the same result', () => {
    const source = 'Eins **fett**\nzwei\n\n1. a\n\n   weiter\n2. b\n\n~~~js\nconst a = `x`;\n\n~~~\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n````md\n```go\n```\n````\nEnde\r\n\r\nSchluss';
    for (const size of [1, 2, 3, 7, 40]) {
        let known = null;
        for (let length = size; length < source.length + size; length += size) {
            const text = source.slice(0, length);
            known = M.splitMarkdown(text, known);
            const whole = M.splitMarkdown(text);
            assert.deepEqual([json(known.closed), known.tail], [json(whole.closed), whole.tail], `${size} at ${length}`);
        }
    }
    const other = M.splitMarkdown('Ganz anders\n\nund neu', M.splitMarkdown(source));
    assert.deepEqual([json(other.closed), other.tail], [['Ganz anders'], 'und neu']);
});

test('code is code from its first line, without the marks that may close it', () => {
    assert.deepEqual(json(M.growingCode('```go')), { info: 'go', code: '' });
    assert.deepEqual(json(M.growingCode('```go cmd/main.go\nx := 1\n``')), { info: 'go cmd/main.go', code: 'x := 1' });
    assert.deepEqual(json(M.growingCode('```\n`')), { info: '', code: '' });
    assert.deepEqual(json(M.growingCode('```js\nconst a = `x`')), { info: 'js', code: 'const a = `x`' });
    assert.equal(M.growingCode('Text ```'), null);
    assert.equal(M.growingCode('``` mit `Zeichen`\nx'), null);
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
    assert.equal(M.checkpointLabel('  /a \n b' + 'ü'.repeat(300)).length, 160);
});

const said = (...texts) => texts.flatMap(([question, answer]) => [{ role: 'user', content: question, timestamp: '2026-12-24T10:00:00Z' }, ...(answer === undefined ? [] : [{ role: 'assistant', content: answer }])]);

test('a stored conversation is turns again, with the checkpoint of each', () => {
    const states = [{ id: 'c3', label: 'Zwei', created_at: '2026-12-24T12:00:00Z' }, { id: 'c1', label: 'Eins', created_at: '2026-12-24T10:00:00Z' }, { id: 'c0', label: 'Weg', created_at: '2026-12-24T09:00:00Z' }];
    const turns = M.storedTurns(said(['Eins', 'Ja.'], ['Nur gefragt', 'Nein.'], ['Zwei', '⏹ Stopped.'], ['Drei']), states);
    assert.deepEqual(json(turns.map(turn => [turn.text, turn.status, turn.checkpointId])), [['Eins', 'done', 'c1'], ['Nur gefragt', 'done', ''], ['Zwei', 'stopped', 'c3'], ['Drei', 'interrupted', '']]);
    assert.deepEqual(json(turns.map(turn => turn.parts.some(part => part.kind === 'steps'))), [false, false, false, false]);
    const cut = M.storedTurns(said(['Eins', 'Ja.'], ['Zwei', '⏹ Stopped.']), [], [2]);
    assert.deepEqual([cut[1].status, cut[1].closed], ['interrupted', true]);
    const half = M.storedTurns(said(['Eins', 'Ich fange'], ['Zwei', 'Ja.']), [], [1, 9]);
    assert.deepEqual([half[0].status, half[0].parts[0].text, half[1].status], ['interrupted', 'Ich fange', 'done']);
    assert.deepEqual(json(M.storedTurns(null)), []);
});

test('what this page has seen stays, and what others have said comes along', () => {
    const own = text => Object.assign(M.newTurn(), { heard: true, status: 'done', user: { text } });
    const stored = texts => M.storedTurns(said(...texts.map(text => [text, 'Ja.'])));
    const known = [own('Eins'), own('/zwei')];
    const names = turns => json(turns.map(turn => (turn.user ? turn.user.text + ' (own)' : turn.text)));
    assert.deepEqual(names(M.mergeTurns(known, stored(['Eins', '`/zwei`', 'Drei']))), ['Eins (own)', '/zwei (own)', 'Drei']);
    assert.deepEqual(names(M.mergeTurns(known, stored(['Eins']))), ['Eins (own)', '/zwei (own)']);
    assert.deepEqual(names(M.mergeTurns(known, stored(['Ganz', 'anders']))), ['Ganz', 'anders']);
    const now = own('Neu');
    assert.deepEqual(names(M.mergeTurns([], stored(['Eins', 'Neu']), [now])), ['Eins', 'Neu (own)']);
    assert.deepEqual(names(M.mergeTurns([], stored(['Eins']), [now])), ['Eins', 'Neu (own)']);
});

test('conversations stand under their day', () => {
    const at = (id, ...when) => ({ id, last_active_at: new Date(...when).toISOString() });
    const list = [at('a', 2026, 11, 25, 0, 1), at('b', 2026, 11, 24, 23, 59), at('c', 2026, 11, 24, 0, 0), at('d', 2026, 11, 23, 23, 59), { id: 'e' }];
    assert.deepEqual(json(M.conversationGroups(list, new Date(2026, 11, 25, 12)).map(group => [group.id, group.items.map(item => item.id).join('')])), [['today', 'a'], ['yesterday', 'bc'], ['older', 'de']]);
    assert.deepEqual(json(M.conversationGroups([])), []);
});
