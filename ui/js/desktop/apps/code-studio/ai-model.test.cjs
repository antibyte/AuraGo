// Tests for what all AI features share: cutting texts and what a refusal means.
// Run: node --test ui/js/desktop/apps/code-studio/ai-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const loaded = { exports: {} };
vm.runInNewContext(read('ai-model.js'), { module: loaded });
const M = loaded.exports;

test('texts are cut in characters as the server counts them, and between lines', () => {
    const smile = String.fromCodePoint(0x1f600);
    assert.equal(M.countCharacters('a' + smile + 'b'), 3);
    assert.equal(M.lastCharacters('ab' + smile + 'c', 2), smile + 'c', 'no half of a pair is left');
    assert.equal(M.firstCharacters(smile + smile + 'c', 1), smile);
    assert.equal(M.lastCharacters('abc', 10), 'abc');
    assert.equal(M.clipBefore('one\ntwo\nthree', 8), 'three', 'the line that was cut goes');
    assert.equal(M.clipBefore('one\ntwo', 7), 'one\ntwo');
    assert.equal(M.clipBefore('a line without an end', 3), 'end');
    assert.equal(M.clipAfter('one\ntwo\nthree', 6), 'one\n');
    assert.equal(M.clipAfter('a line without an end', 6), 'a line');
});

test('Retry-After is a number of seconds or a time', () => {
    const now = Date.parse('2026-12-25T10:00:00Z');
    assert.equal(M.retryAfterSeconds('20', now), 20);
    assert.equal(M.retryAfterSeconds('Fri, 25 Dec 2026 10:01:30 GMT', now), 90);
    for (const nothing of [null, '', '0', 'soon', 'Fri, 25 Dec 2026 09:00:00 GMT']) assert.equal(M.retryAfterSeconds(nothing, now), 0, String(nothing));
});

const info = (code, feature, more) => M.errorInfo(Object.assign(new Error('x'), { status: 502, code, ...more }), feature, 1000);

test('what a refusal means for the window', () => {
    assert.deepEqual({ ...info('ai_rate_limited', 'edit', { status: 429, retryAfter: 20 }) }, { code: 'ai_rate_limited', action: 'again', silent: false, hard: false, retryAt: 21000 });
    assert.equal(info('ai_failed', 'edit').action, 'again');
    const key = info('ai_failed', 'edit', { body: { reason: 'auth' } });
    assert.deepEqual([key.action, key.hard], ['provider-check', true], 'a rejected key is rejected again');
    assert.equal(info('ai_budget', 'review').hard, true);
    assert.equal(info('ai_too_large', 'edit').action, 'ask');
    assert.equal(info('ai_nothing_to_do', 'commit-message').action, 'stage-all');
    assert.equal(info('ai_nothing_to_do', 'review-staged').action, '');
    assert.equal(info('checkpoint_failed', 'chat').action, 'send-anyway');
    assert.equal(info('ssh_connect_failed', 'edit').action, 'reconnect');
    assert.equal(info('a_new_code', 'edit').action, 'again');
});

test('too much at once: the advice fits what was asked for', () => {
    const way = (feature, code = 'ai_too_large') => { const { code: told, action } = info(code, feature); return [told, action]; };
    assert.deepEqual(way('commit-message'), ['ai_many_staged', 'show-changes']);
    assert.deepEqual(way('review-staged', 'ai_truncated'), ['ai_many_staged', 'show-changes']);
    assert.deepEqual(way('review-worktree'), ['ai_many_changes', 'show-changes']);
    assert.deepEqual(way('review-branch', 'request_too_large'), ['ai_long_branch', 'choose-base']);
    assert.deepEqual(way('pull-request'), ['ai_long_branch', 'choose-base']);
    assert.deepEqual(way('edit', 'ai_truncated'), ['ai_truncated', '']);
});

test('an answer without its content is none', () => {
    const good = { complete: { text: '' }, edit: { replacement: '' }, 'commit-message': { subject: 'x' }, review: { findings: [] }, 'pull-request': { title: 'x' } };
    for (const [kind, answer] of Object.entries(good)) {
        assert.equal(M.isAnswer(kind, answer), true, kind);
        for (const other of [null, {}, [], 'text', { status: 'ok' }, { [Object.keys(answer)[0]]: 7 }]) assert.equal(M.isAnswer(kind, other), false, kind + JSON.stringify(other));
    }
    assert.equal(M.isAnswer('review', { findings: null }), true, 'nothing found');
});

test('nothing is said about what nobody waits for', () => {
    assert.ok(M.errorInfo(new DOMException('x', 'AbortError'), 'edit').silent);
    assert.ok(info('workspace_changed', 'review').silent);
    assert.ok(info('ai_failed', 'complete').silent, 'a suggestion that fails is not missed');
    assert.ok(info('ai_file_unchecked', 'edit', { body: { reason: 'waiting' } }).silent);
    assert.ok(!info('ai_file_unchecked', 'edit', { body: { reason: 'no_answer' } }).silent);
    assert.ok(!info('ai_failed', 'edit').silent);
});

test('an answer without a code', () => {
    const code = (more, feature) => M.errorInfo({ ...more }, feature).code;
    assert.equal(code({ status: 401 }), 'unauthorized');
    assert.equal(code({ status: 403 }), 'desktop_readonly');
    assert.equal(code({ status: 413 }), 'ai_too_large');
    assert.equal(code({ name: 'TypeError' }), 'network');
    assert.equal(code({ code: 'connection_lost' }, 'chat'), 'turn_cut', 'the answer broke off, not the connection to a computer');
    assert.equal(code({ code: 'connection_lost', status: 503 }, 'chat'), 'connection_lost');
});

test('every code has a sentence and a way forward', () => {
    const context = { tr: (_key, text) => text, lspCauseText: cause => cause };
    vm.runInNewContext(read('error-text.js') + '\nthis.texts = Object.keys(ERROR_TEXTS);', context);
    const texts = Array.from(context.texts);
    const ways = Object.keys(M.WAYS).filter(code => code !== 'workspace_changed'); // nobody is told
    assert.deepEqual(ways.filter(code => !texts.includes(code)), []);
    assert.deepEqual(texts.filter(code => /^(ai|checkpoint|conversation|turn|attachments)_/.test(code) && !ways.includes(code)), []);
});

test('every code of the server is known', t => {
    const folder = path.join(__dirname, '../../../../../internal/server');
    const files = (fs.existsSync(folder) ? fs.readdirSync(folder) : []).filter(name => /^code_studio_(ai|checkpoint|conversations|agent_turn).*(?<!_test)\.go$/.test(name));
    if (!files.some(name => name.startsWith('code_studio_ai'))) return t.skip('the server has no AI for Code Studio here');
    const fields = ['checkpoint_id', 'conversation_id'];
    const codes = new Set(files.flatMap(name => fs.readFileSync(path.join(folder, name), 'utf8').match(/(?<=")(?:ai|checkpoint|conversation|conversations|turn|attachments)_[a-z_]+(?=")/g) || []));
    assert.deepEqual([...codes].filter(code => !fields.includes(code) && !Object.hasOwn(M.WAYS, code)), []);
});

test('the id of a conversation is one the server takes', () => {
    assert.match(M.newConversationId(Uint8Array.from({ length: 24 }, (_, index) => index * 11)), /^[a-z0-9]{20}$/);
});

test('what can be asked about a file depends on what it is', () => {
    const uses = { code: 'src/a.go web/orbit.ts app.py x.kt tool.ps1', page: 'index.html web/style.css Dockerfile Makefile logo.svg', text: 'README.md docs/plan.txt LICENSE CHANGELOG guide.adoc', data: 'data/satellites.csv package.json go.mod config.yaml .gitignore build.log Pipfile' };
    for (const [use, names] of Object.entries(uses)) names.split(' ').forEach(name => assert.equal(M.fileUse('/workspace/' + name), use, name));
});
