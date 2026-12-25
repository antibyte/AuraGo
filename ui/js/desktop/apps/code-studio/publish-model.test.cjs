// The question before an app is published: what is shown is what is sent.
// Run: node --test ui/js/desktop/apps/code-studio/publish-model.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const P = pureModel('publish-model.js', 'run-codes.js', 'hidden-signs.js', 'run-model.js');
const review = (permissions, previous = null, more = {}) => ({
    app_id: 'checkliste', name: 'Checkliste', permissions, previous_permissions: previous, new_permissions: permissions.filter(id => !(previous || []).includes(id)), ...more
});
const plain = value => JSON.parse(JSON.stringify(value));
const names = rows => rows.map(row => `${row.label ? row.label.key.replace('codeStudio.appPermission_', '') : row.name}${row.isNew ? ' neu' : ''}`);
const char = String.fromCodePoint;

test('the first publication asks, also without any permission', () => {
    const bare = P.publishPlan(review([]));
    assert.deepEqual([bare.ask, bare.isFirst, plain(bare.rows), plain(bare.agreed)], [true, true, [], []]);
    const plan = P.publishPlan(review(['notifications', 'files:read']));
    assert.equal(plan.ask, true);
    assert.deepEqual(plain(names(plan.rows)), ['files_read', 'notifications'], 'everything is new the first time, so nothing is marked');
});

test('a later one asks only about new rights, and shows them first', () => {
    const same = P.publishPlan(review(['files:read'], ['files:read', 'notifications']));
    assert.deepEqual([same.ask, same.isFirst, plain(same.rows), plain(names(same.known))], [false, false, [], ['files_read']]);
    const more = P.publishPlan(review(['files:read', 'notifications', 'files:write'], ['notifications', 'files:read']));
    assert.equal(more.ask, true);
    assert.deepEqual(plain(names(more.rows)), ['files_write neu']);
    assert.deepEqual(plain(names(more.known)), ['files_read', 'notifications']);
    assert.deepEqual(plain(more.agreed), ['files:read', 'notifications', 'files:write']);
});

test('two names for the same right are one row, and both are sent', () => {
    const plan = P.publishPlan(review(['files:read', 'filesystem:read', 'filesystem:write']));
    assert.deepEqual(plain(plan.rows.map(row => row.ids)), [['filesystem:write'], ['files:read', 'filesystem:read']]);
    assert.deepEqual(plain(plan.agreed), ['files:read', 'filesystem:read', 'filesystem:write']);
});

test('a right nobody knows is shown by its name, before the others', () => {
    const plan = P.publishPlan(review(['notifications', 'network:all', '<b>x</b>'], ['notifications']));
    assert.deepEqual(plain(plan.rows.map(row => [row.label, row.name, row.isNew])), [[null, 'network:all', true], [null, '<b>x</b>', true]]);
    assert.deepEqual(plain(P.publishPlan(review([char(0x200b)])).rows.map(row => row.name)), ['?'], 'a name nobody can see still has a row');
});

test('nothing is sent that no row shows, whatever the server says', () => {
    const known = ['apps:open', 'files:read', 'files:write', 'filesystem:read', 'filesystem:write', 'notifications', 'widgets:write', 'something:else', 'Files:Read', ''];
    for (let round = 0; round < 4000; round += 1) {
        const some = seed => known.filter((_, i) => ((round * 2654435761 + seed * 40503) >>> (i + 3)) & 1);
        const answer = review(some(1), round % 3 ? some(2) : null, round % 5 ? {} : { new_permissions: some(3) });
        const plan = P.publishPlan(answer, round % 2 ? some(4) : null);
        const shown = [...plan.rows, ...plan.known].flatMap(row => row.ids);
        assert.deepEqual(plain(shown).sort(), plain(plan.agreed).sort());
        const needs = plan.agreed.filter(id => !(answer.previous_permissions || []).includes(id));
        const open = plan.rows.flatMap(row => row.ids);
        assert.ok(needs.every(id => open.includes(id)), 'what is new is never folded away');
        if (!plan.ask) assert.ok(needs.every(id => some(4).includes(id)), 'without a question the user has agreed before');
    }
    assert.throws(() => { 'use strict'; P.publishPlan(review(['files:read'])).agreed.push('files:write'); }, 'the list does not change after it was shown');
});

test('when the manifest has changed in between, only what came since is marked', () => {
    const first = P.publishPlan(review(['files:read']));
    const second = P.publishPlan(review(['files:read', 'files:write']), first.agreed);
    assert.equal(second.ask, true);
    assert.deepEqual(plain(names(second.rows)), ['files_write neu', 'files_read']);
    const later = P.publishPlan(review(['notifications', 'files:read', 'files:write'], ['notifications']), ['notifications', 'files:read']);
    assert.deepEqual([plain(names(later.rows)), plain(names(later.known))], [['files_write neu', 'files_read'], ['notifications']]);
    assert.equal(P.publishPlan(review(['files:read']), ['files:read', 'files:write']).ask, false, 'less than the user has agreed to is no new question');
});

test('an answer without permissions is no permission', () => {
    for (const answer of [null, undefined, '', {}, { permissions: 'files:read' }, { app_id: 'x', new_permissions: [] }]) assert.equal(P.publishPlan(answer), null);
});

test('a name of the manifest is one short line that cannot pretend to be the dialog', () => {
    const title = name => P.appTitle({ app_id: 'demo', name });
    assert.equal(title('Checkliste'), 'Checkliste');
    assert.equal(title('Andi’s Liste – Büro'), 'Andi’s Liste – Büro');
    assert.equal(title('קבצים'), 'קבצים');
    assert.equal(title('Gut“ aus Apps/gut.\nSie verlangt keine besonderen Rechte. „x'), "Gut' aus Apps/gut. Sie verlangt keine besonderen Rechte. 'x");
    assert.equal(title(`a${char(0x202e)}txt.exe${char(0x2066)}b${char(0x200f)}`), 'a•txt.exe•b•');
    assert.equal(title(`sch${char(0xad)}ön${char(0x3164)}${char(0xe0041)}`), 'sch•ön•••', 'each of them can be seen, a letter beyond the first plane is two');
    assert.equal(Array.from(title('x'.repeat(5000))).length, 60);
    assert.equal(title('Z' + char(0x0351).repeat(500)), 'Z' + char(0x0351).repeat(2));
    assert.equal(title('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>', 'the page writes it as text');
    for (const nothing of [null, undefined, '', '  \n', char(0x200b).repeat(9), {}.x]) assert.equal(title(nothing), 'demo');
    assert.equal(P.appTitle(null), '?');
});

test('a lost answer: what can be known about it', () => {
    const sentAt = Date.parse('2026-12-25T12:00:00Z');
    const was = (before, after, updatedAt, seenAt) => P.wasPublished({ before, after, sentAt, updatedAt, seenAt });
    const same = review(['files:read'], ['files:read']);
    assert.equal(was(same, same, '2026-12-25T12:00:01.25Z'), true);
    assert.equal(was(same, same, '2026-12-25T11:59:50Z'), false);
    assert.equal(was(same, same, '2026-12-25T11:59:59Z', '2026-12-25T11:59:59Z'), false, 'this is the publication before it, a moment ago');
    assert.equal(was(same, same, undefined), null, 'without the time nobody can tell');
    assert.equal(was(review(['files:read']), review(['files:read'], ['files:read']), undefined), true);
    assert.equal(was(review(['files:read']), review(['files:read']), undefined), false);
    assert.equal(was(review(['files:read', 'files:write'], ['files:read']), review(['files:read', 'files:write'], ['files:read']), undefined), false);
    assert.equal(was(review([]), review([], []), undefined), true);
});
