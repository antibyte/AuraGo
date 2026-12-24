// Tests for putting changes aside: the stash that comes back is always the one that was made for it.
// Run: node --test ui/js/desktop/apps/code-studio/git-stash.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');

// stashes: the list on the server. saves: what "save" does with it.
function load(stashes, saves) {
    const sent = [];
    const context = vm.createContext({
        registerStudioCommands() {}, gitWhy: () => () => '', gitSteps: () => async request => request(),
        apiClient: {
            gitStashes: async () => { sent.push('list'); return { stashes: stashes.map(hash => ({ hash })) }; },
            gitStash: async ({ action, message }) => { sent.push(action + ' ' + message); saves(stashes); }
        }
    });
    vm.runInContext(read('git-stash.js') + '\nthis.putGitAside = putGitAside;', context);
    return { putGitAside: context.putGitAside, sent };
}

test('the new stash is found, also when there was none before', async () => {
    for (const before of [[], ['old']]) {
        const { putGitAside, sent } = load(before, list => list.unshift('new'));
        assert.equal((await putGitAside('mine')).hash, 'new');
        assert.deepEqual(sent, ['list', 'save mine', 'list']);
    }
});

test('an older stash is never taken for the new one', async () => {
    // "git stash push" ends well when it finds nothing to save, for example with changes only inside a submodule.
    const { putGitAside } = load(['old'], () => {});
    assert.equal(await putGitAside('mine'), null);
    assert.equal(await load([], () => {}).putGitAside('mine'), null);
});

test('a list that cannot be read afterwards is not the same as nothing put aside', async () => {
    const { putGitAside } = load([], list => { list.map = () => { throw new Error('no answer'); }; });
    assert.equal(await putGitAside('mine'), undefined);
});

test('the commands for merging and rebasing speak English on every computer', () => {
    assert.match(read('api.js'), /args: \['env', 'LC_ALL=C', 'GIT_TERMINAL_PROMPT=0', 'git', /);
});
