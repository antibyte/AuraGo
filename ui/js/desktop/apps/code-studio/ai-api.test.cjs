// Tests for the way to the AI routes: what is never sent, and that no request outlives its reason.
// Run: node --test ui/js/desktop/apps/code-studio/ai-api.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const models = {};
['ai-model.js', 'sensitive-model.js', 'aura-context-model.js'].forEach(name => vm.runInNewContext(read(name), { window: models, TextEncoder, TextDecoder }));

// ai-api.js in a window. server(path, body, signal) is what api() would do.
function studio(server, { settings = {}, readOnly = false } = {}) {
    const sent = [];
    const timers = [];
    const instance = { aiRequests: new Set(), aiTrouble: null, gitRepository: 'tools', containerInfo: null };
    const context = {
        window: models, sent, instance, AbortController, encodeURIComponent, setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout: () => {},
        api: async (route, options) => {
            const body = JSON.parse(options.body);
            sent.push({ route, body });
            return server(route, body, options.signal);
        },
        settings, readOnly
    };
    const studio = vm.runInNewContext(`(() => {
        const state = instance, on = () => {}, emit = () => {}, canWrite = () => !readOnly, editorSettings = () => settings;
        const isLiveInstance = () => true, runWithInstance = (_instance, fn) => fn(), requestsOf = () => fn => fn(), readContainerStatus = () => Promise.resolve();
        ${read('ai-api.js')}
        return { aiRequest, stopAIRequests };
    })()`, context);
    return { ...studio, sent, instance, late: () => timers.find(timer => timer.ms > 60000).fn() };
}

// Like fetch: it waits until it is given up.
const never = (_route, _body, signal) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
const key = ['-----BEGIN', 'PRIVATE KEY-----\n'].join(' ') + 'made up\n'; // In two parts: scanners for secrets read this file too.

// The text that goes along with a message to Aura.
function contextOf(path, content, selected = '') {
    const tab = { path, language: 'text' };
    return vm.runInNewContext(`(() => {
        const state = { workspaceId: 'local', aura: { leftOut: {} }, openTabs: [tab] };
        const activeTab = () => tab, isSourceTab = () => true, codeStudioCursor = () => ({ line: 1, column: 1 }), codeStudioSelection = () => ({ text: selected }), editorValue = () => content;
        const on = () => {}, emit = () => {}, tr = (_key, text) => text, problemsForFile = () => [], focusedEditorView = () => null, textTabOf = () => null, baseName = name => name;
        ${read('ai-api.js')}
        ${read('aura-context.js')}
        return collectAura({ attachments: [{ kind: 'file', path: tab.path, text: content }] }).context;
    })()`, { window: models, tab, content, selected });
}

test('Aura gets the name of a file with credentials, and none of its text', () => {
    for (const context of [contextOf('/workspace/.env', 'A=1'), contextOf('/workspace/notes.txt', 'x\n' + key, 'x'), contextOf('/workspace/.env', 'A=1', 'A')]) {
        assert.deepEqual([context.current_content, context.selected_text, context.attachments[0].text], ['', '', undefined]);
        assert.ok(context.current_file);
    }
    assert.equal(contextOf('/workspace/a.go', 'package a').current_content, 'package a');
});

test('credentials never leave the page', async () => {
    const s = studio(() => ({ text: 'x' }));
    const refused = body => assert.rejects(s.aiRequest('edit', body), { code: 'ai_secret_file' });
    await refused({ path: '/workspace/.env', selection: 'A=1' });
    await refused({ path: '/workspace/notes.txt', before: '', selection: key, after: '' });
    await refused({ path: '/workspace/a.go', selection: 'x', instruction: 'use this ' + key });
    assert.deepEqual(s.sent, []);
    await s.aiRequest('complete', { path: '/workspace/a.go', prefix: 'x', suffix: '', related: [{ path: '/workspace/.env', text: 'A=1' }, { path: '/workspace/k.txt', text: key }, { path: '/workspace/b.go', text: 'y' }] });
    assert.deepEqual(s.sent[0].body.related.map(item => item.path), ['/workspace/b.go']);
});

test('a request names its provider and its repository', async () => {
    const s = studio(() => ({ findings: [], text: '' }), { settings: { aiEditModel: 'fast', aiSuggestModel: null } });
    await s.aiRequest('review', { scope: 'staged' });
    await s.aiRequest('review', { scope: 'staged' }, { repo: '' });
    await s.aiRequest('complete', { path: '/workspace/a.go', prefix: 'x', suffix: '' });
    assert.deepEqual(s.sent.map(item => [item.route, item.body.provider_id]), [
        ['/api/code-studio/ai/review?repo=tools', 'fast'], ['/api/code-studio/ai/review', 'fast'], ['/api/code-studio/ai/complete', undefined]
    ]);
    await assert.rejects(studio(never, { readOnly: true }).aiRequest('review', {}), { code: 'desktop_readonly' });
    await assert.rejects(studio(() => ({ status: 'ok' })).aiRequest('edit', { path: '/workspace/a.go' }), { code: 'answer_unreadable' }, 'nothing would look like "take the lines away"');
});

test('a request ends with its caller, with its window and after its time', async () => {
    const s = studio(never);
    const caller = new AbortController();
    const [first, second] = [s.aiRequest('review', {}, { signal: caller.signal }), s.aiRequest('review', {})];
    caller.abort();
    await assert.rejects(first, { name: 'AbortError' });
    assert.equal(s.instance.aiRequests.size, 1);
    s.stopAIRequests(s.instance);
    await assert.rejects(second, { name: 'AbortError' });
    assert.equal(s.instance.aiRequests.size, 0);
    const slow = studio(never);
    const waiting = slow.aiRequest('review', {});
    slow.late();
    await assert.rejects(waiting, { code: 'ai_timeout' });
});

test('what will fail again is remembered until an answer comes', async () => {
    const answers = [{ code: 'ai_failed', body: { reason: 'auth' } }, { code: 'ai_busy' }, null];
    const s = studio(() => {
        const failure = answers.shift();
        if (failure) throw Object.assign(new Error(failure.code), { status: 502, ...failure });
        return { findings: [] };
    });
    await assert.rejects(s.aiRequest('review', {}));
    assert.equal(s.instance.aiTrouble.code, 'ai_failed');
    await assert.rejects(s.aiRequest('review', {}));
    assert.equal(s.instance.aiTrouble.code, 'ai_failed', 'a server that is busy says nothing about the key');
    await s.aiRequest('review', {});
    assert.equal(s.instance.aiTrouble, null);
});
