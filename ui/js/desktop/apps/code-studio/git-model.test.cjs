const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'git-model.js'), 'utf8'), { module: mod, window: {}, TextEncoder, TextDecoder, Uint8Array });
const G = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));
const same = (actual, expected, message) => assert.deepEqual(json(actual), expected, message);
const paths = list => json(list.map(item => item.path));

test('changes fall into conflicts, staged and unstaged; a file can be in two groups', () => {
    const groups = G.changeGroups([
        { path: 'a.go', index: 'M', worktree: 'M', status: 'MM', staged: 'true' },
        { path: 'b.go', index: ' ', worktree: 'D', status: 'D', staged: 'false' },
        { path: 'c.go', index: '?', worktree: '?', status: '??', staged: 'false' },
        { path: 'new.go', index: 'R', worktree: ' ', status: 'R', staged: 'true', original_path: 'old.go' },
        { path: 'x.go', index: 'U', worktree: 'U', status: 'UU' },
        { path: '' }
    ]);
    same(paths(groups.staged), ['a.go', 'new.go']);
    same(paths(groups.changes), ['a.go', 'b.go', 'c.go']);
    same(paths(groups.conflicts), ['x.go']);
    assert.equal(groups.staged[1].original, 'old.go');
    same(groups.changes.map(change => G.statusCode(change, false)), ['M', 'D', 'U']);
    assert.equal(G.statusCode(groups.conflicts[0]), '!');
    same(['M', 'A', 'D', 'U', 'R', '!'].map(G.statusKind), ['modified', 'added', 'deleted', 'untracked', 'renamed', 'conflict']);
});

test('an entry without the porcelain letters is derived from status and staged', () => {
    const letters = raw => { const change = G.normalizeChange(raw); return change.index + change.worktree; };
    assert.equal(letters({ path: 'a', status: 'M', staged: 'true' }), 'M ');
    assert.equal(letters({ path: 'a', status: 'M', staged: false }), ' M');
    assert.equal(letters({ path: 'a', status: '??' }), '??');
    assert.equal(letters({ path: 'a' }), ' M');
});

test('conflicts tell which side deleted the file', () => {
    const kind = code => G.conflictKind({ index: code[0], worktree: code[1] });
    same(['UU', 'AA', 'DU', 'UD', 'DD'].map(kind), ['both', 'both', 'ours-deleted', 'theirs-deleted', 'both-deleted']);
});

test('numbers of a patch: content that looks like a header, renames, quoted names, binaries', () => {
    const patch = [
        'diff --git a/docs/a b.md b/docs/a b.md', 'index 1..2 100644', '--- a/docs/a b.md\t', '+++ b/docs/a b.md\t', '@@ -1,2 +1,2 @@', '--- not a header', '+++ counts', ' same',
        'diff --git a/old.go b/new.go', 'similarity index 90%', 'rename from old.go', 'rename to new.go', '--- a/old.go', '+++ b/new.go', '@@ -1 +1,2 @@', '+one', '+two', '\\ No newline at end of file',
        'diff --git "a/\\303\\234ber.md" "b/\\303\\234ber.md"', '--- "a/\\303\\234ber.md"', '+++ "b/\\303\\234ber.md"', '@@ -1 +0,0 @@', '-x',
        'diff --git a/logo.png b/logo.png', 'index 1..2 100644', 'Binary files a/logo.png and b/logo.png differ',
        'diff --git a/run.sh b/run.sh', 'old mode 100644', 'new mode 100755',
        'diff --git a/gone.txt b/gone.txt', 'deleted file mode 100644', '--- a/gone.txt', '+++ /dev/null', '@@ -1,2 +0,0 @@', '-a', '-b', ''
    ].join('\n');
    const numbers = G.patchNumbers(patch, false);
    same(Object.fromEntries(numbers), {
        'docs/a b.md': { added: 1, removed: 1, binary: false },
        'new.go': { added: 2, removed: 0, binary: false },
        ['\u00dcber.md']: { added: 0, removed: 1, binary: false },
        'logo.png': { added: 0, removed: 0, binary: true },
        'run.sh': { added: 0, removed: 0, binary: false },
        'gone.txt': { added: 0, removed: 2, binary: false }
    });
    assert.equal(G.patchNumbers(patch, true).has('gone.txt'), false, 'the last file of a cut patch has no number');
    assert.equal(G.patchNumbers('', false).size, 0);
});

test('the repository of a file is the innermost one', () => {
    const list = G.normalizeRepositories({ repositories: [{ path: '', branch: 'main' }, { path: 'app', branch: 'dev' }, { path: 'app/lib/', branch: '' , detached: true }, { path: 'app2' }, null] });
    same(paths(list), ['', 'app', 'app/lib', 'app2']);
    assert.equal(G.repositoryOf('/workspace/app/main.go', list).path, 'app');
    assert.equal(G.repositoryOf('/workspace/app/lib/x.go', list).path, 'app/lib');
    assert.equal(G.repositoryOf('/workspace/app2/x.go', list).path, 'app2');
    assert.equal(G.repositoryOf('/workspace/notes.md', list).path, '');
    assert.equal(G.repositoryOf('/workspace/notes.md', list.slice(1)), null);
    assert.equal(G.chooseRepository(list.slice(1), 'app2', '/workspace/notes.md'), 'app2', 'a file outside changes nothing');
    assert.equal(G.chooseRepository(list.slice(1), 'missing', ''), 'app');
    assert.equal(G.chooseRepository([], 'app', '/workspace/app/x'), '');
    same(G.normalizeRepositories({}), []);
    assert.equal(G.workspacePath('app', 'a/b.go'), '/workspace/app/a/b.go');
    assert.equal(G.workspacePath('', 'b.go'), '/workspace/b.go');
});

test('Commit says what it will do', () => {
    const change = (index, worktree) => ({ path: 'a', index, worktree });
    const plan = (list, operation) => json(G.commitPlan(G.changeGroups(list), operation || ''));
    same(plan([change('M', ' ')], 'am'), { what: 'terminal', count: 0 });
    same(plan([change('M', ' ')], 'bisect'), { what: 'staged', count: 1 });
    same(plan([]), { what: 'nothing', count: 0 });
    same(plan([change('M', ' '), change(' ', 'M')]), { what: 'staged', count: 1 });
    same(plan([change(' ', 'M'), change('?', '?')]), { what: 'all', count: 2, untracked: 1 });
    same(plan([change('U', 'U'), change('M', ' ')], 'merge'), { what: 'conflicts', count: 1 });
    same(plan([], 'merge'), { what: 'finish', count: 0 });
    same(plan([change('M', ' ')], 'rebase'), { what: 'continue', count: 1 });
});

test('Sync knows what waits and where it goes', () => {
    const plan = (tracking, more) => G.syncPlan({ tracking, branch: 'dev', head: 'abc', ...more });
    const origin = { remotes: ['fork', 'origin'], upstream: 'origin/dev', ahead: 2, behind: 1 };
    same([plan(origin).kind, plan(origin).remote, plan(origin).pull, plan(origin).push, plan(origin).target], ['sync', 'origin', true, true, 'origin/dev']);
    assert.equal(plan(origin, { offline: true }).blocked, 'offline');
    assert.equal(plan(null).kind, 'none');
    assert.equal(plan({ remotes: [] }).kind, 'none');
    same([plan({ remotes: ['fork'], upstream: '' }).kind, plan({ remotes: ['fork'], upstream: '' }).target], ['publish', 'fork/dev']);
    assert.equal(plan({ remotes: ['a', 'b'] }, { preferred: 'b' }).target, 'b/dev');
    assert.equal(plan(origin, { branch: '' }).kind, 'fetch', 'a detached HEAD can only fetch');
    assert.equal(plan(origin, { head: '' }).kind, 'fetch', 'there is no commit yet');
    assert.equal(plan({ remotes: ['origin'], upstream: 'main', ahead: 3 }).kind, 'fetch', 'the branch follows a local one');
    same([plan({ ...origin, gone: true }).kind, plan({ ...origin, gone: true }).target], ['publish', 'origin/dev']);
    assert.equal(G.remoteOf({ remotes: ['team', 'team/x'], upstream: 'team/x/dev' }), 'team/x', 'a remote can have a slash');
});

test('a bare code in the message counts as the code', () => {
    assert.equal(G.errorCode({ message: 'git_auth_failed' }), 'git_auth_failed');
    assert.equal(G.errorCode({ message: 'failed', code: 'git_locked' }), 'git_locked');
    assert.equal(G.errorCode({ message: 'fatal: bad_name is not a branch' }), '');
    assert.equal(G.errorCode(new Error('offline')), '');
});

test('long lists are sent in parts', () => {
    const list = Array.from({ length: 2300 }, (_, index) => 'f' + index);
    same(G.inChunks(list).map(part => part.length), [1000, 1000, 300]);
    same(G.splitPath('a/b/c.go'), { name: 'c.go', folder: 'a/b' });
    same(G.splitPath('nested/'), { name: 'nested/', folder: '' });
});

test('a stash and a file of a patch are named in words', () => {
    assert.equal(G.stashName('On feature/orbits: Half of the script'), 'Half of the script');
    assert.equal(G.stashName('WIP on main: 1a2b3c4 Fix: the clock'), 'WIP: Fix: the clock');
    assert.equal(G.stashName('Code Studio sync'), 'Code Studio sync');
    assert.equal(G.patchFile('diff --git a/docs/a b/c.md b/docs/a b/c.md'), 'docs/a b/c.md');
    assert.equal(G.patchFile('diff --git a/old.go b/new.go'), 'old.go → new.go');
});

test('the list moves on before Git has answered', () => {
    const list = [
        { path: 'b.go', index: ' ', worktree: 'M' }, { path: 'c.go', index: 'M', worktree: 'M' }, { path: 'new.go', index: 'R', worktree: ' ', original_path: 'old.go' },
        { path: 'x.go', index: 'U', worktree: 'U' }, { path: 'a.txt', index: '?', worktree: '?' }
    ];
    const codes = changes => changes.map(change => change.index + change.worktree + ' ' + change.path).join(', ');
    assert.equal(codes(G.moveChanges(list, [{ stage: true, paths: ['a.txt', 'b.go', 'c.go', 'x.go'] }])), 'A  a.txt, M  b.go, M  c.go, R  new.go, UU x.go');
    assert.equal(codes(G.moveChanges(list, [{ stage: true, paths: ['a.txt'] }, { stage: false, paths: ['a.txt', 'new.go', 'old.go'] }])), ' M b.go, MM c.go,  D old.go, UU x.go, ?? a.txt, ?? new.go');
    assert.equal(G.moveChanges(list, []), list);
});

test('a sync approval names one branch, remote, destination and operation', () => {
    const plan = G.syncPlan({ tracking: { remotes: ['origin'], upstream: 'origin/main', ahead: 1 }, branch: 'main', head: 'a' });
    for (const change of [{ branch: 'other' }, { remote: 'team' }, { upstream: '' }, { target: 'team/main' }, { kind: 'publish' }, { gone: true }]) {
        assert.notEqual(G.syncDestination(plan), G.syncDestination({ ...plan, ...change }));
    }
    assert.equal(G.syncDestination(plan), G.syncDestination({ ...plan, ahead: 2, behind: 1 }));
});
