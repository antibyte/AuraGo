const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const MODELS = ['aura-text-model.js', 'aura-model.js'];
const H = pureModel('aura-history-model.js', ...MODELS);
const M = pureModel('aura-model.js', MODELS[0]);
const json = value => JSON.parse(JSON.stringify(value));
const time = (minutes, seconds = 0) => new Date(Date.UTC(2026, 11, 24, 10, minutes, seconds)).toISOString();
const ms = (minutes, seconds = 0) => Date.parse(time(minutes, seconds));

// [question, answer, minute]: without an answer nobody has given one. A question that is null is not there any more.
const said = (...turns) => turns.flatMap(([question, answer, minute]) => [
    ...(question === null ? [] : [{ role: 'user', content: question, ...(minute !== undefined && { timestamp: time(minute) }) }]),
    ...(answer === undefined ? [] : [{ role: 'assistant', content: answer, ...(minute !== undefined && { timestamp: time(minute, 30) }) }])
]);
const own = (text, more = {}) => Object.assign(M.newTurn(), { heard: true, status: 'done', user: { text } }, more);
const names = turns => json(turns.map(turn => (turn.user ? turn.user.text + ' (own)' : turn.text)));
const answer = turn => M.turnText(turn);

test('the state of the files has the name that the server gives it', () => {
    const label = H.checkpointLabel;
    assert.equal(label('  /a \n b'), '`/a` b');
    assert.equal(label('ü'.repeat(160)), 'ü'.repeat(160));
    assert.equal(label('ü'.repeat(161)), 'ü'.repeat(160) + String.fromCodePoint(0x2026));
    const smile = String.fromCodePoint(0x1f600);
    assert.equal(label(smile.repeat(200)), smile.repeat(160) + String.fromCodePoint(0x2026));
    // The white space of Go: with U+0085, without U+FEFF.
    assert.equal(label(`a${String.fromCodePoint(0x85)}b${String.fromCodePoint(0xa0, 0x3000)}c${String.fromCodePoint(0xfeff)}d`), `a b c${String.fromCodePoint(0xfeff)}d`);
    const source = path.join(__dirname, '../../../../../internal/server/code_studio_agent_turn.go');
    if (!fs.existsSync(source)) return;
    const go = fs.readFileSync(source, 'utf8');
    const most = Number(/codeStudioTurnLabel = (\d+)/.exec(go)[1]);
    assert.equal(Array.from(label('x'.repeat(5000))).length, most + 1);
    assert.match(go, /strings\.Join\(strings\.Fields\(message\), " "\)[\s\S]{0,200}codeStudioTurnLabel\]\) \+ "\u2026"/);
});

test('a stored conversation is turns again, with the state of the files of each', () => {
    const states = [{ id: 'c3', label: 'Zwei', created_at: '2026-12-24T12:00:00Z' }, { id: 'c1', label: 'Eins', created_at: '2026-12-24T10:00:00Z' }, { id: 'c0', label: 'Weg', created_at: '2026-12-24T09:00:00Z' }];
    const turns = H.storedTurns(said(['Eins', 'Ja.'], ['Nur gefragt', 'Nein.'], ['Zwei', '\u23f9 Stopped.'], ['Drei']), states);
    assert.deepEqual(json(turns.map(turn => [turn.text, turn.status, turn.checkpointId, turn.mode])), [['Eins', 'done', 'c1', 'agent'], ['Nur gefragt', 'done', '', ''], ['Zwei', 'stopped', 'c3', 'agent'], ['Drei', 'interrupted', '', '']]);
    assert.ok(turns.every(turn => !turn.parts.some(part => part.kind === 'steps')));
    assert.deepEqual(json(H.storedTurns(null)), []);
    assert.deepEqual(json(H.storedTurns([null, {}, { role: 'user' }]).map(turn => turn.text)), ['']);
});

test('a state of the files belongs to the turn of its time, also when the words say nothing', () => {
    const state = (id, label, minute, end) => ({ id, label, created_at: time(minute), sealed_at: time(end) });
    const of = (messages, states) => json(H.storedTurns(messages, states).map(turn => turn.checkpointId));
    // The same words twice, once as a question.
    assert.deepEqual(of(said(['weiter', 'a', 1], ['weiter', 'b', 20], ['weiter', 'c', 50]), [state('c2', 'weiter', 20, 21)]), ['', 'c2', '']);
    // Longer than the name can be.
    const long = 'Lies ' + 'x'.repeat(300);
    assert.deepEqual(of(said([long, 'a', 1]), [state('c1', H.checkpointLabel(long), 1, 2)]), ['c1']);
    // A secret was taken out of the stored words, not out of the name.
    assert.deepEqual(of(said(['Nimm [redacted] dafür', 'a', 1], ['Und nun?', 'b', 9]), [state('c1', 'Nimm hunter2 dafür', 1, 2)]), ['c1', '']);
    // Two turns could be meant: then it is neither.
    assert.deepEqual(of(said(['a', 'a', 1], ['b', 'b', 2]), [state('c1', 'z', 0, 9)]), ['', '']);
});

test('what the browser remembers of a turn finds it again without its words', () => {
    const mark = H.markOf('Drei');
    assert.equal(H.markOf(' Drei '), mark);
    assert.notEqual(H.markOf('Dre1'), mark);
    const turns = seen => json(H.storedTurns(said(['Drei', 'a', 1], ['Eins', 'Ich fange', 5], ['Drei', undefined, 9]), [], seen).map(turn => [turn.status, turn.mode, !!turn.closed]));
    const plain = [['done', '', false], ['done', '', false], ['interrupted', '', false]];
    assert.deepEqual(turns([]), plain);
    assert.deepEqual(turns([{ mark, at: ms(9), mode: 'ask', cut: true }]), [plain[0], plain[1], ['interrupted', 'ask', true]]);
    assert.deepEqual(turns([{ mark, at: ms(1), mode: 'ask' }]), [['done', 'ask', false], plain[1], plain[2]]);
    assert.deepEqual(turns([{ mark, at: 0, mode: 'agent' }]), [plain[0], plain[1], ['interrupted', 'agent', false]]);
    assert.deepEqual(turns([{ mark, at: ms(59), mode: 'agent' }, { mark: H.markOf('Vier'), at: ms(9), mode: 'agent' }]), plain);
    assert.deepEqual(turns([{ mark: H.markOf('Eins'), at: ms(5), mode: 'agent', cut: true }]), [plain[0], ['interrupted', 'agent', true], plain[2]]);
});

test('every cell of the table: what this page has seen, and what the server has', () => {
    const step = { type: 'agent_action', payload: { id: 'a', tool_name: 'execute_shell', state: 'succeeded' } };
    const seen = {
        refused: () => Object.assign(own('Mach'), { heard: false, status: 'failed', error: { code: 'network' } }),
        running: () => { const turn = own('Mach', { status: 'running' }); [step, { event: 'llm_stream_delta', content: 'Ich fa' }].forEach(event => M.reduceTurn(turn, event)); return turn; },
        cut: () => M.endTurn(seen.running(), { complete: false }),
        closed: () => Object.assign(M.endTurn(seen.running(), { stopped: true }), { status: 'interrupted', closed: true }),
        stoppedAlone: () => M.endTurn(seen.running(), { complete: false, stopped: true }),
        silent: () => H.storedTurns(said(['Mach', undefined, 1]))[0],
        ended: () => { const turn = seen.running(); M.reduceTurn(turn, { event: 'final_response', detail: 'Von hier.' }); return M.endTurn(turn); },
        failed: () => { const turn = seen.running(); M.reduceTurn(turn, { event: 'llm_stream_done', finish_reason: 'error', error: 'nope', code: 'turn_failed' }); return M.endTurn(turn, { complete: false }); }
    };
    const lives = { refused: 'refused', running: 'running', cut: 'cut', closed: 'cut', stoppedAlone: 'cut', silent: 'silent', ended: 'ended', failed: 'ended' };
    for (const [name, life] of Object.entries(lives)) assert.equal(H.lifeOf(seen[name]()), life, name);
    const server = { nothing: [], question: said(['Mach', undefined, 1]), answer: said(['Mach', 'Vom Server.', 1]) };
    const states = [{ id: 'cp', label: 'Mach', created_at: time(1), sealed_at: time(2) }];
    const cell = (name, has) => {
        const known = seen[name]();
        const merged = H.mergeTurns([known], H.storedTurns(server[has], server[has].length ? states : []));
        assert.equal(merged.length, 1, `${name}, ${has}: one turn`);
        assert.equal(merged[0], known, `${name}, ${has}: the same turn, so what is on the page stays`);
        return [known.status, answer(known), known.parts.some(part => part.kind === 'steps'), known.checkpointId || ''];
    };
    const table = {
        refused: [['failed', '', false, ''], ['interrupted', '', false, 'cp'], ['done', 'Vom Server.', false, 'cp']],
        running: [['running', 'Ich fa', true, ''], ['running', 'Ich fa', true, 'cp'], ['running', 'Ich fa', true, 'cp']],
        cut: [['failed', 'Ich fa', true, ''], ['failed', 'Ich fa', true, 'cp'], ['done', 'Vom Server.', true, 'cp']],
        closed: [['interrupted', 'Ich fa', true, ''], ['interrupted', 'Ich fa', true, 'cp'], ['done', 'Vom Server.', true, 'cp']],
        stoppedAlone: [['stopped', 'Ich fa', true, ''], ['stopped', 'Ich fa', true, 'cp'], ['done', 'Vom Server.', true, 'cp']],
        silent: [['interrupted', '', false, ''], ['interrupted', '', false, 'cp'], ['done', 'Vom Server.', false, 'cp']],
        ended: [['done', 'Von hier.', true, ''], ['done', 'Von hier.', true, 'cp'], ['done', 'Von hier.', true, 'cp']],
        failed: [['failed', 'Ich fa', true, ''], ['failed', 'Ich fa', true, 'cp'], ['failed', 'Ich fa', true, 'cp']]
    };
    for (const [name, row] of Object.entries(table)) Object.keys(server).forEach((has, index) => assert.deepEqual(cell(name, has), row[index], `${name}, ${has}`));
});

test('the server stops a turn whose connection breaks, and the page still says why it ended', () => {
    const merged = turn => H.mergeTurns([turn], H.storedTurns(said(['Mach', '\u23f9 Stopped.', 1])))[0];
    const cut = M.endTurn(own('Mach', { status: 'running' }), { complete: false });
    assert.ok(cut.error);
    const { error } = cut;
    assert.deepEqual([merged(cut).status, cut.error, H.lifeOf(cut)], ['failed', error, 'ended']);
    const closed = merged(own('Mach', { status: 'interrupted', closed: true, unseen: true }));
    assert.deepEqual([closed.status, closed.closed], ['interrupted', true]);
    const silent = merged(own('Mach', { status: 'interrupted' }));
    assert.deepEqual([silent.status, H.lifeOf(silent)], ['stopped', 'ended']);
});

test('what others have said comes along in the order of time', () => {
    const stored = (...texts) => H.storedTurns(said(...texts.map(text => [text, 'Ja.'])));
    const known = [own('Eins'), own('/zwei')];
    assert.deepEqual(names(H.mergeTurns(known, stored('Eins', '`/zwei`', 'Drei'))), ['Eins (own)', '/zwei (own)', 'Drei']);
    assert.deepEqual(names(H.mergeTurns(known, stored('Eins'))), ['Eins (own)', '/zwei (own)']);
    assert.deepEqual(names(H.mergeTurns([], stored('Eins'))), ['Eins']);
    const now = own('Neu', { status: 'running' });
    assert.deepEqual(names(H.mergeTurns([now], stored('Eins', 'Neu'))), ['Eins', 'Neu (own)']);
    assert.deepEqual(names(H.mergeTurns([now], stored('Eins'))), ['Eins', 'Neu (own)']);
    // Another window has asked something between two turns of this one, and one was never sent.
    const mine = [own('Eins', { at: ms(1) }), own('Nie', { heard: false, status: 'failed' }), own('Drei', { at: ms(9) })];
    assert.deepEqual(names(H.mergeTurns(mine, H.storedTurns(said(['Eins', 'a', 1], ['Zwei', 'b', 5], ['Drei', 'c', 9])))), ['Eins (own)', 'Nie (own)', 'Zwei', 'Drei (own)']);
    // The same words again and again: the time tells them apart, without it the latest are meant.
    const again = [1, 20, 40].map(minute => own('weiter', { at: ms(minute), minute }));
    assert.deepEqual(json(H.mergeTurns(again, H.storedTurns(said(['weiter', 'a', 20], ['weiter', 'b', 40], ['weiter', 'c', 55]))).map(turn => turn.minute || turn.text)), [1, 20, 40, 'weiter']);
    const bare = [1, 2, 3].map(number => own('weiter', { number }));
    assert.deepEqual(json(H.mergeTurns(bare, stored('weiter', 'weiter')).map(turn => [turn.number, !!turn.at])), [[1, false], [2, false], [3, false]]);
    // A secret is not in what the server gives back.
    assert.deepEqual(names(H.mergeTurns([own('Nimm hunter2 dafür')], stored('Nimm [redacted] dafür'))), ['Nimm hunter2 dafür (own)']);
    assert.deepEqual(names(H.mergeTurns([own('Nimm hunter2')], stored('Nimm [redacted] dafür'))), ['Nimm hunter2 (own)', 'Nimm [redacted] dafür']);
});

// The server keeps the newest rows of a conversation and deletes the others one by one, so the first one left can be an answer.
test('a conversation of 501 rows loses its first ones on the server, and nothing here', () => {
    const rows = [];
    for (let at = 0; at < 251; at += 1) rows.push(...said([at % 3 ? 'Frage ' + at : 'weiter', 'Antwort ' + at]).map((row, half) => ({ ...row, timestamp: new Date(ms(0) + at * 60000 + half * 20000).toISOString() })));
    rows.pop(); // the last question has no answer: 501 rows
    const states = [0, 120, 249].map(at => ({ id: 'c' + at, label: H.checkpointLabel(rows[at * 2].content), created_at: rows[at * 2].timestamp, sealed_at: rows[at * 2 + 1].timestamp }));
    const seen = [{ mark: H.markOf(rows[500].content), at: Date.parse(rows[500].timestamp), mode: 'ask', cut: true }];
    const whole = H.storedTurns(rows, states, seen);
    whole.forEach((turn, at) => Object.assign(turn, { number: at }));
    for (const left of [500, 499, 250, 1]) {
        const stored = H.storedTurns(rows.slice(-left), states, seen);
        assert.equal(stored.length, Math.ceil((left + (left % 2 ? 0 : 1)) / 2), String(left));
        assert.equal(stored[0].lost, left % 2 === 0, String(left));
        assert.deepEqual([stored.at(-1).closed, stored.filter(turn => turn.closed).length], [true, 1], `${left}: only the last one was cut`);
        assert.deepEqual(json(stored.filter(turn => turn.checkpointId).map(turn => turn.checkpointId)), [0, 120, 249].filter(at => at * 2 + 1 >= rows.length - left).map(at => 'c' + at), `${left}: also when only the answer is left`);
        const merged = H.mergeTurns(whole.slice(), stored);
        assert.deepEqual(json(merged.map(turn => turn.number)), json(whole.map(turn => turn.number)), `${left}: every turn is there once, in its place`);
    }
    const alone = H.storedTurns(rows.slice(-500))[0];
    assert.deepEqual([alone.text, answer(alone), alone.status], ['', 'Antwort 0', 'done']);
});

test('that it is quiet is no end', () => {
    const minute = 60000;
    const cases = [
        [{ running: true, checkpoint: 'sealed', age: 99 * minute }, 'runs'], [{ running: false, quiet: 0 }, 'over'], [{ checkpoint: 'open', quiet: 20 * minute, age: 20 * minute }, 'runs'],
        [{ checkpoint: 'sealed', quiet: 0 }, 'over'], [{ quiet: 1000, age: minute }, 'runs'], [{ quiet: 5 * minute, age: 5 * minute }, 'unsure'], [{ age: 5 * minute }, 'unsure'], [{}, 'unsure'], [{ age: 40 * minute }, 'over']
    ];
    cases.forEach(([facts, fate], index) => assert.equal(H.fateOf(facts), fate, String(index)));
});

test('conversations stand under their day', () => {
    const at = (id, ...when) => ({ id, last_active_at: new Date(...when).toISOString() });
    const list = [at('a', 2026, 11, 25, 0, 1), at('b', 2026, 11, 24, 23, 59), at('c', 2026, 11, 24, 0, 0), at('d', 2026, 11, 23, 23, 59), { id: 'e' }];
    assert.deepEqual(json(H.conversationGroups(list, new Date(2026, 11, 25, 12)).map(group => [group.id, group.items.map(item => item.id).join('')])), [['today', 'a'], ['yesterday', 'bc'], ['older', 'de']]);
    assert.deepEqual(json(H.conversationGroups([])), []);
});
