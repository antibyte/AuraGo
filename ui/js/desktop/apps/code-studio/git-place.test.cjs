// Tests for what a Git action keeps to: the question and the place it was about (git-question.js), the message that was typed
// before an operation (git-message.js), and changes that a pull has put aside (git-aside.js).
// Run: node --test ui/js/desktop/apps/code-studio/git-place.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
const plain = value => JSON.parse(JSON.stringify(value));

function load() {
    const guards = [];
    const window = { addEventListener: (type, listener) => { if (type === 'beforeunload') guards.push(listener); } };
    vm.runInNewContext(read('lost-answer.js'), { window });
    vm.runInNewContext(read('place-model.js'), { window });
    const news = [];
    const newReview = () => ({ questions: 0, prepared: '', typedFor: '', laidMessage: '', amend: null, running: null });
    const target = {
        windowId: 'a', workspaceId: 'local', gitRepository: 'orbit', gitBranch: 'main', gitLog: [{ hash: 'h0' }], gitReview: newReview(), questions: new Set(), gitCommitMessage: '',
        context: { notify: item => news.push(item) }
    };
    const context = vm.createContext({ window, target, URLSearchParams, setTimeout: run => { run(); }, says: [], server: null, instances: new Set([target]), notices: [] });
    const parts = vm.runInContext(`(() => {
        let state = target;
        const isLiveInstance = instance => instances.has(instance), runWithInstance = (instance, fn) => fn(), withGitRepository = (root, fn) => fn();
        const tr = (key, text, vars = {}) => text.replace(/\\{\\{(\\w+)\\}\\}/g, (all, name) => vars[name]);
        const showNotice = notice => { notices.push(notice); }, errorText = err => err.message, gitBlockedReason = () => '';
        const gitRepositoryName = name => name, workspaceDisplayLabel = () => 'Workspace', followCommitDraft = () => {}, leaveGitAmend = text => { state.gitCommitMessage = text; state.gitReview.amend = null; };
        const sendRequest = (address, options, workspace) => server(address, options ? JSON.parse(options.body) : null, workspace);
        ${['place.js', 'git-question.js', 'git-message.js', 'git-aside.js'].map(read).join('\n')}
        return { gitPlace, askForGit, whileGitStays, GIT_ONLY_REPOSITORY, takeGitMessage, gitMessageWaits, putChangesAside, bringChangesBack, bringChangesBackLater };
    })()`, context);
    const leaving = () => {
        let asks = false;
        guards.forEach(guard => guard({ preventDefault() { asks = true; } }));
        return asks;
    };
    return { ...parts, target, newReview, context, news, notices: context.notices, leaving };
}

test('a yes counts for the branch and the commit it was given for', async () => {
    const studio = load();
    const { target } = studio;
    assert.equal(await studio.askForGit(studio.gitPlace(), async () => 'yes'), 'yes');
    assert.equal(await studio.askForGit(studio.gitPlace(), async () => 'cancel'), false);
    assert.equal(studio.notices.length, 0);
    let again = 0;
    assert.equal(await studio.askForGit(studio.gitPlace(), async () => { target.gitBranch = 'topic'; return 'yes'; }, { again: () => { again += 1; } }), false);
    assert.equal(studio.notices[0].text, 'Nothing was changed');
    assert.equal(studio.notices[0].detail, 'topic is checked out now, and this was about main.');
    studio.notices[0].actions[0].run();
    assert.equal(again, 1);
    assert.equal(await studio.askForGit(studio.gitPlace(), async () => { target.gitLog = [{ hash: 'h1' }]; return 'yes'; }), false);
    assert.equal(studio.notices[1].detail, 'There are other commits on topic now than at the time of the question.');
    // A question that is only about the repository does not care.
    assert.equal(await studio.askForGit(studio.gitPlace(studio.GIT_ONLY_REPOSITORY), async () => { target.gitBranch = 'main'; return 'yes'; }), 'yes');
});

test('while the question is open the view stays, and leaving the repository can give it up', async () => {
    const studio = load();
    const { target } = studio;
    const review = target.gitReview;
    const cancel = () => {};
    let seen = null;
    await studio.askForGit(studio.gitPlace(), async () => { target.questions.add(cancel); seen = review.questions; return true; });
    assert.deepEqual([seen, review.questions, cancel.about === review], [1, 0, true]);
    assert.equal(await studio.askForGit(studio.gitPlace(), async () => { target.gitReview = studio.newReview(); return true; }), false);
    assert.equal(review.questions, 0);
    await assert.rejects(studio.askForGit(studio.gitPlace(), async () => { throw new Error('broken'); }), /broken/);
    assert.equal(target.gitReview.questions, 0);
});

test('an undo that is pressed much later belongs to its branch as well', () => {
    const studio = load();
    let runs = 0;
    const undo = studio.whileGitStays(studio.gitPlace(['branch']), () => { runs += 1; });
    undo();
    studio.target.gitBranch = 'topic';
    undo();
    assert.deepEqual([runs, studio.notices.length], [1, 1]);
});

test('a message that was typed before a merge waits until the merge is over', () => {
    const studio = load();
    const { target } = studio;
    const merge = { kind: 'merge', message: 'Merge topic' };
    target.gitCommitMessage = 'my text';
    studio.takeGitMessage(merge);
    assert.equal(target.gitCommitMessage, 'Merge topic');
    assert.ok(studio.gitMessageWaits());
    // What is typed now belongs to the merge, and looking again does not lay it aside.
    target.gitCommitMessage = 'Merge topic, with care';
    target.gitReview.typedFor = 'merge';
    studio.takeGitMessage(merge);
    assert.equal(target.gitCommitMessage, 'Merge topic, with care');
    target.gitCommitMessage = ''; // committed
    studio.takeGitMessage(null);
    assert.equal(target.gitCommitMessage, 'my text');
    assert.equal(studio.gitMessageWaits(), '');
});

test('a chain of commits prepares one message after the other, and the text of the user waits for the end', () => {
    const studio = load();
    const { target } = studio;
    target.gitCommitMessage = 'my text';
    studio.takeGitMessage({ kind: 'cherry-pick', message: 'one' });
    studio.takeGitMessage({ kind: 'cherry-pick', message: 'two' });
    assert.equal(target.gitCommitMessage, 'two');
    studio.takeGitMessage(null);
    assert.equal(target.gitCommitMessage, 'my text');
});

// A server with one stash. lost: the names of requests whose answers get lost, once each.
function stashServer(studio, { lost = [], conflict = false, dirty = true } = {}) {
    const stashes = [];
    const seen = [];
    const drop = name => {
        if (!lost.includes(name)) return;
        lost.splice(lost.indexOf(name), 1);
        throw Object.assign(new Error('502'), { status: 502 });
    };
    let changes = dirty ? ['a.txt'] : [];
    studio.context.server = async (address, body, workspace) => {
        const name = body ? body.action : address.includes('status') ? 'status' : 'list';
        seen.push(`${name} ${workspace} ${new URL(address, 'http://x').searchParams.get('repo')}`);
        if (name === 'save' && changes.length) {
            stashes.unshift({ hash: 's' + (stashes.length + 1) });
            changes = [];
        }
        if (name === 'apply') {
            if (conflict) throw Object.assign(new Error('conflict'), { status: 409, code: 'stash_conflict' });
            changes = ['a.txt'];
        }
        if (name === 'drop') stashes.shift();
        drop(name);
        return name === 'list' ? { stashes: stashes.slice() } : name === 'status' ? { changes } : {};
    };
    return { stashes, seen, changes: () => changes };
}

test('changes that were put aside come back after the window has gone', async () => {
    const studio = load();
    const server = stashServer(studio);
    const aside = await studio.putChangesAside();
    assert.equal(studio.leaving(), true, 'the browser asks');
    studio.target.workspaceId = 'ws-1';
    studio.target.gitRepository = 'other';
    studio.context.instances.delete(studio.target);
    await studio.bringChangesBackLater(aside, studio.target);
    assert.deepEqual([server.changes(), server.stashes, studio.news.length, studio.leaving()], [['a.txt'], [], 0, false]);
    assert.ok(server.seen.every(line => line.endsWith('local orbit')), server.seen.join(', '));
});

test('when they cannot come back the desktop says where they are', async () => {
    const studio = load();
    const server = stashServer(studio, { conflict: true });
    const aside = await studio.putChangesAside();
    studio.context.instances.delete(studio.target);
    await studio.bringChangesBackLater(aside, studio.target);
    assert.equal(server.stashes.length, 1);
    assert.equal(studio.news.length, 1);
    assert.match(studio.news[0].message, /Code Studio sync.*Workspace, orbit/);
    assert.equal(studio.leaving(), false);
});

test('a lost answer does not hide what was put aside, nor bring it back twice', async () => {
    const studio = load();
    const server = stashServer(studio, { lost: ['save', 'apply'] });
    const aside = await studio.putChangesAside();
    assert.deepEqual(plain(aside.stash), { hash: 's1' });
    await studio.bringChangesBack(aside);
    assert.equal(aside.back, true);
    assert.equal(server.seen.filter(line => line.startsWith('apply')).length, 1);
    assert.deepEqual(server.changes(), ['a.txt']);
});

test('nothing to put aside is nothing to bring back', async () => {
    const studio = load();
    stashServer(studio, { dirty: false });
    assert.equal(await studio.putChangesAside(), null);
    assert.equal(studio.leaving(), false);
});
