// What the answers about a renewal of the workspace container mean.
// Run: node --test ui/js/desktop/apps/code-studio/container-update-model.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const U = pureModel('container-update-model.js', 'container-start-model.js');
const at = '2026-12-25T10:00:00Z';
const job = (state, more) => ({ state, started_at: at, ended_at: ['done', 'failed'].includes(state) ? at : null, ...more });
const say = ({ text, detail, tone }) => [text, ...detail].map(label => label.key.replace('codeStudio.', '')).concat(tone).join(' ').trim();

test('the job that is followed goes on, ends or is forgotten', () => {
    assert.equal(U.renewalStep(job('loading'), job('ending')), 'runs');
    assert.equal(U.renewalStep(job('loading'), job('something new')), 'runs');
    assert.equal(U.renewalStep(job('loading'), job('done')), 'ended');
    assert.equal(U.renewalStep(job('loading'), null), 'gone', 'AuraGo has started anew');
    assert.equal(U.renewalStep(job('loading'), { ...job('done'), started_at: 'later' }), 'gone');
});

test('progress in words', () => {
    assert.equal(say(U.renewalWords(job('loading'))), 'updateState_loading');
    assert.equal(say(U.renewalWords(job('ending'))), 'updateState_ending');
    assert.equal(say(U.renewalWords(job('starting'))), 'updateState_starting');
    assert.equal(say(U.renewalWords(job('something new'))), 'renewRuns');
});

test('how it ended, and what is left', () => {
    assert.equal(say(U.renewalWords(job('done', { message_code: 'workspace_renewed' }))), 'renewDone updateMessage_workspace_renewed success');
    assert.equal(say(U.renewalWords(job('done', { message_code: 'image_current' }))), 'updateMessage_image_current success');
    for (const code of Object.keys(U.ERRORS)) {
        for (const left of ['workspace_unchanged', 'workspace_restored', 'workspace_stopped']) {
            assert.equal(say(U.renewalWords(job('failed', { code, message_code: left }))), `updateState_failed updateError_${code} updateMessage_${left} danger`);
        }
    }
    assert.equal(say(U.renewalWords(job('failed', { code: 'something new' }))), 'updateState_failed danger', 'never a code on the screen');
    assert.deepEqual(['workspace_renewed', 'workspace_restored', 'workspace_stopped', 'workspace_unchanged', 'image_current', undefined].map(left => U.endedSomething(job('failed', { message_code: left }))),
        [true, true, true, false, false, false]);
});

test('a start that was refused', () => {
    assert.equal(say(U.renewalRefused({ status: 403, message: 'admin' })), 'updateState_failed containerAskAdmin danger');
    assert.equal(say(U.renewalRefused({ status: 403, code: 'desktop_scope_required' })), 'updateState_failed containerAskAdmin danger');
    assert.equal(say(U.renewalRefused({ status: 403, code: 'desktop_readonly' })), 'updateState_failed updateError_desktop_readonly danger');
    assert.equal(say(U.renewalRefused({ status: 503, code: 'docker_disabled' })), 'updateState_failed updateError_docker_disabled danger');
    assert.equal(say(U.renewalRefused({ status: 500 })), 'updateState_failed danger');
    assert.equal(say(U.renewalRefused({ code: 'renew_unknown' })), 'renewBegunUnknown renewUnknownWhy warning');
});
