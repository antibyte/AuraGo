const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pureModel } = require('./commands.fixture.cjs');

async function sync(afterFetch, merge) {
    const tracking = { remotes: ['origin', 'team'], upstream: 'origin/main', ahead: 1, behind: merge ? 1 : 0 };
    const state = { gitIsRepo: true, gitBranch: 'main', gitLog: [{ hash: 'tip' }], gitReview: { tracking }, gitChanges: [] };
    const requests = [];
    let questions = 0;
    const context = {
        state, GIT_MODEL: pureModel('git-model.js'), OPERATION: pureModel('git-operation-model.js'),
        registerStudioCommands() {}, gitWhy() {}, gitNeedsSave: () => false, gitBlockedReason: () => '', networkIsOff: () => false,
        runWithInstance: (_, fn) => fn(), gitOwnerLive: () => true, isLiveInstance: () => true, canWrite: () => true,
        gitPlace: () => state.gitBranch, stillAt: (_, branch) => branch === state.gitBranch, gitSteps: () => fn => fn(),
        askForGit: (_, ask) => ask(), confirmValue: () => { questions++; return true; }, tr: (_, fallback) => fallback,
        flashStatus() {}, updateGitControls() {}, renderGitLists() {}, showGitNote() {}, tellGitMoved() {},
        gitMutation: async (_, execute) => { await execute(); return true; },
        gitCourseStep: async () => {
            tracking.behind = 0;
            state.gitLog = [{ hash: merge }];
            return { result: 'done', operation: '', head: 'merged' };
        },
        apiClient: { gitSync: request => {
            requests.push(request);
            if (request.action === 'fetch') afterFetch(state, tracking);
        } }
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'git-sync.js'), 'utf8'), context);
    const ok = await context.synchronizeGit();
    return { ok, requests, questions, approvals: state.gitPushes?.size || 0 };
}

test('sync stops after an unreviewed change, even if the remote alias stays the same', async () => {
    for (const change of [
        state => { state.gitLog = [{ hash: 'other' }]; },
        state => { state.gitBranch = 'other'; },
        state => { state.gitRemoteRevision = 1; },
        (_, tracking) => { tracking.upstream = ''; },
        (_, tracking) => { tracking.upstream = 'team/main'; },
        (_, tracking) => { tracking.gone = true; }
    ]) {
        const { ok, requests, approvals } = await sync(change);
        assert.equal(approvals, 0);
        assert.equal(ok, false);
        assert.deepEqual(requests.map(r => r.action), ['fetch']);
    }
});

test('one question covers an unchanged sync or the exact commit returned by an approved merge', async () => {
    for (const merge of ['', 'merged', 'external']) {
        const { ok, questions, requests } = await sync(() => {}, merge);
        assert.equal(questions, 1);
        assert.equal(ok, merge !== 'external');
        assert.equal(requests.length, ok ? 2 : 1);
        if (ok) assert.equal(requests[1].head, merge || 'tip');
    }
});
