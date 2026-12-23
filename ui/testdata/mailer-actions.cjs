const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// The real view helpers, date picker times, queue and action table; only the window around them is made up.
const context = { window: {}, setTimeout, clearTimeout, Intl, document: { activeElement: null, documentElement: { lang: 'de' } } };
vm.createContext(context);
for (const name of ['mailer-views', 'mailer-popover', 'mailer-queue', 'mailer-actions']) {
    vm.runInContext(fs.readFileSync(path.resolve(__dirname, `../js/desktop/apps/${name}.js`), 'utf8'), context);
}
const { MailerActions, MailerPopover, MailerQueue } = context.window;

const CAPABILITIES = ['read', 'send', 'read_state', 'star', 'move', 'archive', 'trash', 'restore', 'junk', 'labels_write', 'delete'];

function rig(timezone = 'Europe/Berlin') {
    const notes = [], sent = [];
    let timer = null;
    const accounts = [{ id: 'a', capabilities: CAPABILITIES }, { id: 'b', capabilities: CAPABILITIES }, { id: 'ro', capabilities: CAPABILITIES, read_only: true }];
    const accountOf = item => accounts.find(account => account.id === item.account_id);
    const row = (id, account, folder) => ({ id, account_id: account, folder_id: folder, unread: true });
    const inst = {
        ctx: { t: key => key, confirmDialog: async () => true },
        state: {
            timezone, readonly: false, labels: [], accounts,
            folders: [{ id: 'in', account_id: 'a', kind: 'inbox', name: 'Inbox' }, { id: 'ar', account_id: 'a', kind: 'archive', name: 'Archive' }]
        },
        threads: [row('one', 'a', 'in'), row('other', 'b', 'in'), row('locked', 'ro', 'in'), row('old', 'a', 'ar')],
        selected: new Set(), view: 'all', listScopeKey: 'all', total: 4, cursorId: 'one', activeThread: '', prefs: { after: 'next' },
        host: { contains: () => false }, paint: { now() {}, invalidate() {} }, list: { focusCursor() {}, rowNode() {} },
        api: {}
    };
    inst.app = {
        accountOf, can: (item, capability) => !inst.state.readonly && !accountOf(item).read_only && accountOf(item).capabilities.includes(capability),
        notice: message => notes.push(message), openThread() {}, closeReader() {}, loadCurrent() {}, scheduleRefresh() {}
    };
    inst.queue = MailerQueue.create({
        send: (id, action) => { sent.push([id, action.action]); return new Promise(() => {}); },
        unload() {}, show() {}, hide() {},
        setTimer: run => { timer = run; return 1; }, clearTimer: () => { timer = null; },
        leave: (...args) => inst.actions.leave(...args), back: (...args) => inst.actions.back(...args), settled: (...args) => inst.actions.settled(...args),
        report: error => { throw error; }
    });
    inst.actions = MailerActions.create(inst);
    return { inst, actions: inst.actions, notes, sent, elapse: () => timer() };
}

const plain = value => JSON.parse(JSON.stringify(value));

(async () => {
    // "Local" is what the Go server sends for its own zone; Intl does not know that name.
    for (const timezone of ['Local', 'Europe/Berlin', '']) {
        const { actions } = rig(timezone);
        const snooze = actions.menu(['one']).find(item => item.id === 'snooze');
        const times = snooze.items.filter(item => !item.separator);
        const presets = MailerPopover.presets(new Date(), timezone);
        assert.deepEqual(plain(times.map(item => item.id)), plain(presets.map(item => 'snooze:' + item.kind).concat('snooze:pick')), timezone);
        assert.deepEqual(plain(times.slice(0, 4).map(item => [item.label, item.mailerIcon])), plain(presets.map(item => ['mailer.' + item.key, item.icon])), timezone);
        assert.ok(times.slice(0, 4).every(item => /\d\d:\d\d/.test(item.shortcut)), timezone);
    }

    {
        const { actions, notes, inst } = rig();
        assert.equal(await actions.run('archive', ['locked']), false);
        assert.equal(notes.at(-1), 'mailer.action_reason_account_readonly');
        assert.equal(await actions.run('move', ['one', 'other'], { destination_folder_id: 'ar' }), false);
        assert.equal(notes.at(-1), 'mailer.action_reason_mixed');
        assert.equal(await actions.run('archive', ['old']), false);
        assert.equal(notes.at(-1), 'mailer.action_already_there');
        assert.equal(inst.queue.isDirty(), false);
    }

    {
        const { actions, notes, sent, elapse } = rig();
        assert.equal(await actions.run('archive', ['one']), true);
        elapse();
        assert.equal(await actions.run('trash', ['one']), false);
        assert.equal(notes.at(-1), 'mailer.action_reason_busy');
        assert.deepEqual(plain(sent), [['one', 'archive']]);
    }
    console.log('mailer actions: ok');
})().catch(error => { console.error(error); process.exit(1); });
