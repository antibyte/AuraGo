// Browser checks of the Mailer app against a fake API.
//
//   node scripts/test-mailer-browser.mjs                 every part
//   node scripts/test-mailer-browser.mjs list reader     only the named parts
//
// The parts do not depend on each other: each has its own browser context and mailbox, and they
// run at the same time in one browser. AURAGO_PLAYWRIGHT names playwright if it is not installed here.
import assert from 'node:assert/strict';
import {NOW, createMailbox, launchBrowser, mailerWords, mountMailer, serveUI} from './mailer-assets.mjs';

const PATIENCE = 30000;
const english = await mailerWords('en');
const german = await mailerWords('de');
const word = (key, vars = {}) => english['mailer.' + key].replace(/{{?\s*(\w+)\s*}}?/g, (_, name) => vars[name] ?? '');

const row = id => `[data-list-rows] [data-thread-id="${id}"]`;
const inWindow = '#compose';

// Waits until the check returns something truthy. Used for what Node knows (the fake's requests).
async function until(check, what) {
    const end = Date.now() + PATIENCE;
    for (;;) {
        const found = await check();
        if (found) return found;
        if (Date.now() > end) assert.fail('timed out waiting for ' + what);
        await new Promise(resolve => setTimeout(resolve, 25));
    }
}

const change = (page, payload) => page.evaluate(detail => document.dispatchEvent(new CustomEvent('aurago:mailer-change', {detail})), {type: 'mailer_changed', payload});

// One mounted app. close() fails on any script error of the page.
async function open(browser, origin, {width = 1440, height = 900, words = english, flags} = {}) {
    const context = await browser.newContext({viewport: {width, height}, timezoneId: 'Europe/Berlin', locale: 'en-GB'});
    context.setDefaultTimeout(PATIENCE);
    const page = await context.newPage();
    const box = createMailbox(flags);
    const errors = [], tracked = [];
    page.on('pageerror', error => errors.push(error.stack || error.message));
    await context.route('https://tracker.invalid/**', route => { tracked.push(route.request().url()); return route.fulfill({status: 204}); });
    await page.route('**/api/desktop/mailer/**', async route => {
        const answer = await box.handle(route.request());
        await route.fulfill({status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body)}).catch(() => {});
    });
    await page.clock.install({time: NOW});
    await mountMailer(page, origin, words);
    await page.locator(row('t0')).waitFor();
    const find = selector => page.locator(selector);
    const ui = {
        page, box, find, tracked,
        ids: () => find('[data-list-rows] [data-thread-id]').evaluateAll(nodes => nodes.map(node => node.dataset.threadId)),
        focused: () => page.evaluate(() => document.activeElement?.closest('[data-thread-id]')?.dataset.threadId || ''),
        gone: selector => find(selector).first().waitFor({state: 'detached'}),
        seen: selector => find(selector).first().waitFor(),
        hidden: selector => find(selector).first().waitFor({state: 'hidden'}),
        text: (selector, part) => find(selector).filter({hasText: part}).first().waitFor(),
        sent: (kind, count) => until(() => box.sent(kind).length >= count, `${count} "${kind}" request(s), got ${box.sent(kind).length}`),
        async query(perform) {
            const before = box.queries.length;
            await perform();
            await until(() => box.queries.length > before, 'a new list query');
            await ui.seen('[data-mailer-workspace][aria-busy="false"]');
            return box.queries.at(-1);
        },
        async check(id, options) {
            await find(row(id)).hover();
            await find(`${row(id)} [data-select-thread]`).click(options);
        },
        // The fake clock stands still inside, so an undo time only passes when a check says so.
        async frozen(run) {
            for (const margin of [1000, 5000, 20000]) {
                try { await page.clock.pauseAt(await page.evaluate(() => Date.now()) + margin); break; }
                catch (error) { if (margin === 20000) throw error; }
            }
            try { await run(ms => page.clock.runFor(ms)); }
            finally { await page.clock.resume(); }
        },
        async close() {
            assert.deepEqual(errors, [], 'script errors in the page');
            await context.close();
        }
    };
    return ui;
}

// A real HTML5 drag, left hanging over the target.
async function drag(ui, source, target) {
    const centre = async selector => {
        const box = await ui.find(selector).first().boundingBox();
        return [box.x + box.width / 2, box.y + box.height / 2];
    };
    const [fx, fy] = await centre(source), [tx, ty] = await centre(target);
    await ui.page.mouse.move(fx, fy);
    await ui.page.mouse.down();
    await ui.page.mouse.move(fx - 30, fy + 8, {steps: 4});
    await ui.page.mouse.move(tx, ty, {steps: 8});
    await ui.page.mouse.move(tx + 3, ty, {steps: 3});
}

// Opens a composer window with a recipient, a subject and a text.
async function write(ui, {subject = 'Status', body = 'Hello there'} = {}) {
    await ui.find('[data-compose]').first().click();
    const win = ui.find(inWindow);
    const editor = win.locator('[data-mailer-richtext]');
    await editor.waitFor();
    await win.locator('[data-recipient-input="to"]').fill('recipient@example.test');
    await win.locator('[data-subject]').fill(subject);
    await editor.fill(body);
    return {win, editor};
}

const parts = {
    async list(open) {
        const ui = await open();
        const {find, page, box} = ui;
        assert.equal((await ui.ids()).length, 40, 'first page');
        assert.equal(await find('[data-list-count]').innerText(), word('loaded_count', {count: 40, total: 90}));
        const avatars = await find('[data-list-rows] .vd-mailer-avatar').allTextContents();
        assert(avatars.length === 40 && avatars.every(text => /^[A-Z]{1,2}$/.test(text.trim())), 'avatars are initials: ' + avatars.slice(0, 4));
        assert.equal(avatars[0].trim(), 'AE');
        assert((await find(row('t0')).textContent()).includes('Alice Example'), 'row names the sender');
        assert.equal(await find('[data-bulk-tools]').isHidden(), true);
        assert.equal(await find('[data-mailer-app]').getAttribute('data-density'), 'comfortable');
        await ui.query(() => find('[data-refresh]:visible').first().click());
        await until(async () => await find('[data-refresh]:visible').first().isEnabled() && await find('[data-refresh]:visible').first().getAttribute('aria-busy') !== 'true', 'refresh ends');

        // Selection: a range with Shift, the header box, and no bulk write where one mail forbids it.
        await ui.check('t0');
        await ui.check('t2', {modifiers: ['Shift']});
        assert.equal(await find('[data-select-thread]:checked').count(), 3);
        assert.equal(await find('[data-select-all]').evaluate(node => node.indeterminate), true);
        assert.equal(await find('[data-bulk-tools] [data-action="mark_unread"], [data-bulk-tools] [data-action="mark_read"]').first().isDisabled(), true, 'mixed permissions must block bulk writes');
        await page.keyboard.press('Escape');
        await ui.hidden('[data-bulk-tools]');

        // A partly refused bulk action keeps exactly the failed mails selected.
        await ui.check('t8');
        await ui.check('t10');
        box.refuse.add('mark_unread:t10');
        await find('[data-bulk-tools] [data-action="mark_unread"]').click();
        await ui.text('[data-status], [data-mail-toast]', '1 of 2');
        await until(async () => !await find(`${row('t8')} [data-select-thread]`).isChecked() && await find(`${row('t10')} [data-select-thread]`).isChecked(), 'only the failed mail stays selected');
        assert.equal(box.sent('mark_unread').length, 2);
        await find(row('t10')).focus();
        await page.keyboard.press('Escape');
        await ui.hidden('[data-bulk-tools]');

        // Row keys: X selects, M marks read.
        await find(row('t0')).focus();
        await page.keyboard.press('x');
        assert(await find(`${row('t0')} [data-select-thread]`).isChecked(), 'X selects the focused row');
        await page.keyboard.press('x');
        await page.keyboard.press('m');
        await ui.sent('mark_read', 1);
        assert.equal(box.sent('mark_read')[0].thread, 't0');

        // Order and paging: the chosen sort and filter travel with the cursor.
        await ui.query(() => find('[data-quick-filter="has_attachments"]').click());
        await find('[data-list-more]').click();
        const oldest = await ui.query(() => find('[data-sort-order="oldest"]').click());
        assert.equal(oldest.get('sort'), 'oldest');
        const next = await ui.query(() => find('[data-load-more]').scrollIntoViewIfNeeded());
        assert.equal(next.get('sort'), 'oldest');
        assert.equal(next.get('has_attachments'), 'true');
        assert.equal(next.get('cursor'), '40');
        await until(async () => (await ui.ids()).length === 80, 'the second page');
        assert.equal(new Set(await ui.ids()).size, 80, 'paging shows no mail twice');
        await find('[data-load-more]').scrollIntoViewIfNeeded().catch(() => {});
        await until(async () => (await ui.ids()).length === 90, 'the last page');
        await ui.hidden('[data-load-more]');
        await ui.query(() => find('[data-quick-all]').click());
        await find('[data-list-more]').click();
        await ui.query(() => find('[data-sort-order="newest"]').click());
        await until(async () => (await ui.ids())[0] === 't0', 'newest first again');

        // New mail arriving while the list is scrolled down: nothing on screen moves.
        const list = find('[data-thread-list]');
        await list.evaluate(node => { node.scrollTop = 420; });
        const place = () => page.evaluate(() => {
            const top = document.querySelector('[data-thread-list]').getBoundingClientRect().top;
            const node = [...document.querySelectorAll('[data-list-rows] [data-thread-id]')].find(item => item.getBoundingClientRect().bottom > top + 30);
            return [node.dataset.threadId, Math.round(node.getBoundingClientRect().top - top)];
        });
        await until(async () => (await place())[0] !== 't0', 'the list scrolled');
        // Rows that were never on screen only have an estimated height; the place counts once the real ones are drawn.
        await until(() => page.evaluate(async () => {
            const rows = () => [...document.querySelectorAll('[data-list-rows] [data-thread-id]')].slice(0, 8).map(node => node.offsetHeight).join();
            const before = rows();
            for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
            return rows() === before;
        }), 'the rows keep their height');
        const held = await place();
        await find(row(held[0])).evaluate(node => { node.__kept = true; });
        box.arrive('fresh');
        await ui.query(() => change(page, {type: 'account_sync', account_id: 'email:work', status: 'ok'}));
        await ui.seen('[data-new-mail]');
        const now = await place();
        assert(now[0] === held[0] && Math.abs(now[1] - held[1]) <= 1, `a background reload moved the view: ${held} -> ${now}`);
        assert.equal(await find('[data-thread-list] [class*="skeleton"]:visible').count(), 0, 'a background reload shows no skeleton');
        assert(await find(row(held[0])).evaluate(node => node.__kept === true), 'rows keep their node');
        await find('[data-new-mail]').click();
        await until(async () => await list.evaluate(node => node.scrollTop) === 0, 'the pill jumps to the new mail');
        await ui.seen(row('fresh'));
        await ui.close();
    },

    async search(open) {
        await Promise.all([1440, 390].map(async width => {
            const ui = await open({width});
            const {find, page, box} = ui;
            // On a phone the selection bar takes the place of the search, so there is nothing to carry over.
            if (width >= 720) {
                await find(row('t0')).focus();
                await page.keyboard.press('x');
            }
            // On a phone the filter form is reached through the search palette.
            if (width >= 720) await find('[data-toggle-filters]').click();
            else {
                await find('[data-search]').click();
                await find('[data-item="advanced"]').click();
            }
            const form = find('[data-filter-form]');
            for (const [name, value] of [['sender', 'Alice'], ['recipient', 'team@example.test'], ['subject', 'Project <test>'], ['since', '2026-03-29'], ['through', '2026-03-28']]) {
                await form.locator(`[name="${name}"]`).fill(value);
            }
            await form.locator('[type="submit"]').click();
            assert.equal(await form.evaluate(node => node.checkValidity()), false, 'an end before the start is refused');
            await form.locator('[name="through"]').fill('2026-03-29');
            assert(await form.evaluate(node => node.scrollWidth <= node.clientWidth + 1), `the filter form overflows at ${width}px`);
            const query = await ui.query(() => form.locator('[type="submit"]').click());
            assert.equal(query.get('sender'), 'Alice');
            assert.equal(query.get('recipient'), 'team@example.test');
            assert.equal(query.get('subject'), 'Project <test>');
            // The days are meant in the user's time zone, across the change to summer time.
            assert.equal(query.get('since'), '2026-03-28T23:00:00.000Z');
            assert.equal(query.get('before'), '2026-03-29T22:00:00.000Z');
            assert.equal(await find('[data-select-thread]:checked').count(), 0, 'a selection survived a search change');
            assert.equal(await find('[data-drop-filter]').count(), 5);
            assert((await find('[data-filter-tags]').innerText()).includes('Project <test>'));
            await ui.query(() => find('[data-drop-filter="recipient"]').click());
            await ui.query(() => find('[data-quick-filter="unread"]').click());
            const filtered = await ui.query(() => find('[data-quick-filter="has_attachments"]').click());
            assert.equal(filtered.get('unread'), 'true');
            assert.equal(filtered.get('has_attachments'), 'true');
            assert.equal(filtered.get('subject'), 'Project <test>');
            assert(!filtered.has('recipient') && !filtered.has('remote'));
            await find('[data-list-more]').click();
            await ui.query(() => find('[data-sort-order="oldest"]').click());
            const reset = await ui.query(() => find('[data-clear-search]').click());
            for (const key of ['sort', 'subject', 'sender', 'unread', 'has_attachments', 'since', 'before', 'cursor']) assert(!reset.has(key), 'clearing keeps ' + key);
            await ui.hidden('[data-filter-tags]');
            if (width < 720) { await ui.close(); return; }

            await ui.query(() => find('[data-view="all"]').click());
            assert.equal(box.queries.at(-1).get('view'), 'all');
            await ui.query(() => find('[data-view="inbox"]:not([data-account-id])').click());
            await find('[data-account-picker]:visible').first().click();
            await ui.query(() => find('[data-account-option="email:work"]').click());
            assert.equal(box.queries.at(-1).get('account_id'), 'email:work');
            const search = async text => {
                await find('[data-search]').fill(text);
                return ui.query(() => find('[data-search]').press('Enter'));
            };
            assert.equal((await search('project')).get('query'), 'project');
            // The provider cannot search for stars, so the offer is gone while that filter is on.
            await ui.query(() => find('[data-quick-filter="starred"]').click());
            await ui.hidden('[data-provider-search]');
            await ui.query(() => find('[data-quick-filter="starred"]').click());
            const remote = await ui.query(() => find('[data-provider-search]').click());
            assert.equal(remote.get('remote'), 'true');
            assert(!remote.has('starred'));
            const ended = await ui.query(() => find('[data-search]').fill(''));
            assert(!ended.has('remote') && !ended.get('query'), 'an emptied field ends the provider search: ' + ended);
            await until(async () => await find('[data-provider-search]').getAttribute('aria-pressed') === 'false', 'the provider button is released');
            await ui.query(() => find('[data-folder-id="email:work:archive"]').click());
            await search('project');
            await ui.seen('[data-provider-search]');
            await ui.close();
        }));
    },

    // The provider cannot filter: a filter set during its search must not be silently ignored.
    async provider(open) {
        const ui = await open();
        const {find} = ui;
        await find('[data-account-picker]:visible').first().click();
        await ui.query(() => find('[data-account-option="email:work"]').click());
        await find('[data-search]').fill('project');
        await ui.query(() => find('[data-search]').press('Enter'));
        await ui.query(() => find('[data-provider-search]').click());
        const filters = find('[data-toggle-filters]');
        if (await filters.isEnabled()) {
            await filters.click();
            await find('[data-filter-form] [name="sender"]').fill('Alice');
            const query = await ui.query(() => find('[data-filter-form] [type="submit"]').click());
            assert(!query.has('remote') && query.get('sender') === 'Alice', `the filter is shown but not searched: ${query}`);
            await ui.hidden('[data-provider-search]');
            const back = await ui.query(() => find('[data-drop-filter="sender"]').click());
            assert(!back.has('remote'), 'dropping the filter starts a provider search by itself');
            await ui.seen('[data-provider-search][aria-pressed="false"]');
        }
        await ui.close();
    },

    // A bulk action must not leave the keyboard without a place in the app.
    async focus(open) {
        const ui = await open();
        const {find, page, box} = ui;
        await ui.check('t0');
        await ui.check('t2');
        await find('[data-bulk-tools] [data-action="mark_read"]').click();
        await ui.sent('mark_read', 2);
        await ui.hidden('[data-bulk-tools]');
        await ui.seen('[data-mailer-workspace][aria-busy="false"]');
        assert(await page.evaluate(() => !!document.activeElement.closest('[data-mailer-app]')), 'after "mark as read" on a selection the focus is outside the app: shortcuts are dead');
        await page.keyboard.press('j');
        assert(await ui.focused(), 'J does nothing after a bulk action');
        assert.equal(box.sent('mark_read').length, 2);

        const onRow = what => until(async () => !!await ui.focused(), 'the focus is on no row after ' + what);
        const scrolled = () => find('[data-thread-list]').evaluate(node => node.scrollTop);
        // A menu closed with Escape, then an entry chosen in it.
        await find(row('t4')).focus();
        await page.keyboard.press('b');
        await ui.seen('[data-snooze-preset]');
        await page.keyboard.press('Escape');
        await ui.gone('[data-snooze-preset]');
        await onRow('closing the snooze picker');
        const top = await scrolled();
        await ui.frozen(async advance => {
            await page.keyboard.press('b');
            await find('[data-snooze-preset="tomorrow"]').click();
            await ui.gone(row('t4'));
            await onRow('snoozing from the picker');
            await find('[data-toast-undo]').click();
            await ui.seen(row('t4'));
            await onRow('undo in the toast');
            await page.mouse.move(0, 0);
            // The returned row is still opening; hovering it now would let the browser scroll it into view itself.
            await until(() => find(row('t4')).evaluate(node => !node.getAnimations().length), 'the returned row never finished opening');
            await find(row('t4')).hover();
            // The list lets the pointer alone while it moves; let that pause end.
            await advance(400);
            await find(`${row('t4')} [data-row-action="archive"]`).click();
            await ui.gone(row('t4'));
            await onRow('the button in the row');
            await advance(6500);
        });
        assert.equal(await scrolled(), top, 'the list scrolled');

        // What failed stays ticked, the keyboard stays on a row and Escape lets go.
        box.refuse.add('star:t6');
        await ui.check('t6');
        await ui.check('t8');
        await find('[data-bulk-tools] [data-do="selection-more"]').click();
        await find('.vd-context-menu .vd-context-item, .vd-mailer-popover [data-item]').filter({hasText: word('star')}).first().click();
        await until(async () => await find('[data-select-thread]:checked').count() === 1 && await find(`${row('t6')} [data-select-thread]`).isChecked(), 'the failed mail stays ticked');
        await onRow('a partly failed action');
        await page.keyboard.press('Escape');
        await ui.hidden('[data-bulk-tools]');
        await onRow('Escape on the selection');

        // The same from the reader: the keyboard stays in the app.
        const inside = () => page.evaluate(() => !!document.activeElement.closest('[data-mailer-app]'));
        await find(row('t6')).click();
        await find('[data-reader] [data-reader-action="snooze"]').click();
        await ui.seen('[data-snooze-preset]');
        await page.keyboard.press('Escape');
        await ui.gone('[data-snooze-preset]');
        await until(inside, 'the focus left the app after closing a reader picker');
        await ui.frozen(async advance => {
            await find('[data-reader] [data-reader-action="archive"]').click();
            await ui.gone(row('t6'));
            await until(inside, 'the focus left the app after archiving from the reader');
            await page.keyboard.press('z');
            await ui.seen(row('t6'));
            await advance(6500);
        });
        await ui.close();
    },

    async keyboard(open) {
        const ui = await open();
        const {find, page, box} = ui;
        await find('[data-open-shortcuts]').focus();
        await page.keyboard.press('Enter');
        await ui.text('[data-shortcuts]', word('shortcuts_move'));
        await ui.text('[data-shortcuts]', word('shortcuts_star'));
        await page.keyboard.press('Escape');
        await ui.hidden('[data-shortcuts]');
        assert(await find('[data-open-shortcuts]').evaluate(node => node === document.activeElement), 'focus returns to the opener');

        await find(row('t0')).focus();
        await page.keyboard.press('?');
        await ui.seen('[data-shortcuts]:not([hidden])');
        await page.keyboard.press('Escape');
        await ui.hidden('[data-shortcuts]');
        await find(row('t0')).focus();
        await page.keyboard.press('j');
        assert.equal(await ui.focused(), 't1');
        await page.keyboard.press('k');
        assert.equal(await ui.focused(), 't0');
        await page.keyboard.press('s');
        await ui.sent('star', 1);
        await until(async () => await ui.focused() === 't0', 'the focus stays on the starred row');
        await ui.frozen(async advance => {
            await page.keyboard.press('e');
            await ui.gone(row('t0'));
            assert.equal(await ui.focused(), 't1', 'focus moves to the next mail');
            assert.equal(box.sent('archive').length, 0, 'archiving waits for the undo time');
            await advance(6500);
            await ui.sent('archive', 1);
        });
        assert.equal(box.sent('archive')[0].thread, 't0');
        await page.keyboard.press('/');
        await until(() => find('[data-search]').evaluate(node => node === document.activeElement), '"/" reaches the search field');
        await page.keyboard.press('Escape');
        await find(row('t1')).focus();
        await page.keyboard.press('c');
        await ui.seen(`${inWindow} [data-recipient-input="to"]`);
        await page.evaluate(() => ctx.closeWindow());

        const rows = await ui.ids();
        await find('[data-list-more]').click();
        await find('[data-density-toggle]').click();
        await until(() => page.evaluate(() => JSON.parse(localStorage.getItem('aurago.desktop.mailer.prefs') || '{}').density === 'compact'), 'the density is remembered');
        await find('[data-list-more]').click();
        assert.equal(await find('[data-density-toggle]').getAttribute('aria-checked'), 'true');
        await page.keyboard.press('Escape');
        await ui.gone('[data-density-toggle]');
        const after = await ui.ids();
        assert(rows.every(id => after.includes(id)), 'changing the density keeps the rows');

        await find(row('t2')).focus();
        await page.keyboard.press('b');
        await ui.seen('[data-snooze-preset]');
        assert.equal(await find('[data-snooze-preset]').count(), 4);
        await find('[data-day][aria-current="date"]').click();
        await find('[data-snooze-time]').fill('00:00');
        await find('[data-snooze-submit]').click();
        await ui.text('[data-snooze-error]', word('snooze_future_required'));
        assert.equal(box.sent('snooze').length, 0);
        await ui.frozen(async advance => {
            await find('[data-snooze-preset="tomorrow"]').click();
            await ui.gone(row('t2'));
            await advance(6500);
            await ui.sent('snooze', 1);
        });
        const snooze = box.sent('snooze')[0];
        assert.equal(snooze.thread, 't2');
        assert(new Date(snooze.data.until) > NOW, 'snoozed until a later time');
        await ui.query(() => find('[data-view="snoozed"]:not([data-account-id])').click());
        await ui.check('t2');
        await find('[data-bulk-tools] [data-action="unsnooze"]').click();
        await ui.sent('unsnooze', 1);
        assert.equal(box.sent('unsnooze')[0].thread, 't2');
        await ui.gone(row('t2'));
        await ui.close();
    },

    async undo(open) {
        const ui = await open();
        const {find, page, box} = ui;
        const before = await ui.ids();
        await ui.frozen(async advance => {
            await find(row('t0')).focus();
            await page.keyboard.press('e');
            await ui.gone(row('t0'));
            await find('[data-toast-undo]').click();
            await ui.seen(row('t0'));
            await find(row('t0')).focus();
            await page.keyboard.press('Delete');
            await ui.gone(row('t0'));
            await page.keyboard.press('z');
            await ui.seen(row('t0'));
            await advance(10000);
        });
        assert.deepEqual(await ui.ids(), before, 'undo brings the mail back to its place');
        assert.equal(box.sent('archive').length + box.sent('trash').length, 0, 'an undone action reaches the server');

        // What is waiting stays away through a reload.
        await ui.frozen(async advance => {
            await find(row('t2')).focus();
            await page.keyboard.press('e');
            await ui.gone(row('t2'));
            await ui.query(() => find('[data-refresh]:visible').first().click());
            assert(!(await ui.ids()).includes('t2'), 'a reload brought back a mail that is leaving');
            await advance(6500);
            await ui.sent('archive', 1);
        });

        // Deleting for good asks first and offers no undo afterwards.
        for (const message of box.messages) if (message.thread_id === 't4') message.folder_id = 'email:work:trash';
        await ui.query(() => find('[data-folder-id="email:work:trash"]').click());
        await ui.check('t4');
        await find('[data-bulk-tools] [data-action="delete"]').click();
        await ui.sent('delete', 1);
        assert.equal(await page.evaluate(() => window.confirmations.length), 1, 'deleting for good is confirmed');
        await ui.gone(row('t4'));
        assert.equal(await find('[data-toast-undo]:visible').count(), 0, 'no undo is promised for a final delete');

        // Delete in the trash is the same final delete, with the same question.
        for (const message of box.messages) if (message.thread_id === 't6') message.folder_id = 'email:work:trash';
        await ui.query(() => find('[data-view="inbox"]:not([data-account-id])').click());
        await ui.query(() => find('[data-folder-id="email:work:trash"]').click());
        await find(row('t6')).focus();
        await page.keyboard.press('Delete');
        await ui.sent('delete', 2);
        assert.equal(await page.evaluate(() => window.confirmations.length), 2, 'Delete in the trash asks first');
        await ui.gone(row('t6'));

        // A selection from all mail: what lies in the trash stays untouched and is not counted.
        for (const message of box.messages) if (message.thread_id === 't8') message.folder_id = 'email:work:trash';
        await ui.query(() => find('[data-view="all"]').click());
        await ui.check('t8');
        await ui.check('t10');
        const trashed = box.sent('trash').length;
        await ui.frozen(async advance => {
            await find(row('t10')).focus();
            await page.keyboard.press('Delete');
            await ui.text('[data-mail-toast]', word('toast_trash_one', {count: 1}));
            await advance(6500);
            await ui.sent('trash', trashed + 1);
        });
        assert.deepEqual(box.sent('trash').slice(trashed).map(write => write.thread), ['t10']);
        assert.equal(box.sent('delete').length, 2);
        await ui.close();
    },

    async drag(open) {
        const ui = await open();
        const {find, page, box} = ui;
        const travel = '[data-folder-id="email:work:travel"]';
        await ui.check('t0');
        await ui.check('t2');
        await ui.frozen(async advance => {
            await drag(ui, row('t0'), travel);
            await ui.seen(`${travel}.is-drop-target`);
            await page.mouse.up();
            await ui.gone(row('t0'));
            await ui.gone(row('t2'));
            await advance(6500);
            await ui.sent('move', 2);
        });
        assert.deepEqual(box.sent('move').map(write => write.thread).sort(), ['t0', 't2']);
        assert(box.sent('move').every(write => write.data.destination === 'email:work:travel'), 'moved elsewhere');
        // A folder of another account refuses, says why, and nothing happens.
        await ui.frozen(async advance => {
            await drag(ui, row('t1'), travel);
            await ui.seen('.vd-mailer-drop-hint');
            assert.equal(await find(`${travel}.is-drop-target`).count(), 0, 'a foreign folder lights up');
            await page.mouse.up();
            await advance(10000);
        });
        assert.equal(box.sent('move').length, 2, 'a mail was moved into another account');
        assert.equal(await find(row('t1')).count(), 1);
        await ui.close();
    },

    async reader(open) {
        const ui = await open();
        const {find, page, box} = ui;
        await find(row('t0')).focus();
        await page.keyboard.press('Enter');
        const frame = find('[data-email-frame]').first();
        await frame.waitFor();
        await page.frameLocator('[data-email-frame]').first().getByText('Please review the next steps.').waitFor();
        const sandbox = await frame.getAttribute('sandbox');
        assert(sandbox !== null && !/allow-(scripts|forms|top-navigation)/.test(sandbox), 'mail frame sandbox: ' + sandbox);
        await until(() => frame.evaluate(node => {
            const doc = node.contentDocument.documentElement;
            return doc.scrollHeight <= doc.clientHeight + 1;
        }), 'the message is shown in full, without a scroll bar of its own');
        await ui.seen('[data-load-images]');
        await frame.evaluate(node => { node.__kept = true; });
        await ui.query(() => change(page, {type: 'account_sync', account_id: 'email:work', status: 'ok'}));
        assert(await frame.evaluate(node => node.__kept === true), 'a background reload rebuilt the open message');
        assert.equal(await page.evaluate(() => window.__mailInjection), undefined, 'script of a mail ran');
        assert.deepEqual(ui.tracked, [], 'a blocked picture was requested');
        await find('[data-load-images]').first().click();
        await until(() => ui.tracked.length > 0, 'pictures load once asked for');
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page overflows');

        const tools = await find('[data-reader] button[data-reader-action]:visible').evaluateAll(nodes => nodes.map(node => !!node.querySelector('svg') && !!(node.getAttribute('aria-label') || node.textContent.trim())));
        assert(tools.length >= 5 && tools.every(Boolean), 'reader actions need an icon and a name: ' + tools);
        assert(await find('[data-reader] .vd-mailer-reader-action-group').count() >= 2, 'reader actions are grouped');
        for (const reply of ['reply_all', 'forward']) await ui.text(`[data-reply-open="${reply}"]`, word(reply));
        await find('[data-details-toggle]').first().click();
        await ui.text('[data-details]', word('participants_count', {count: 3}));
        await find('[data-reader-more]').click();
        for (const action of ['reply_all', 'forward', 'print', 'eml', 'mark_unread']) await ui.seen(`[role^="menuitem"][data-reader-action="${action}"], .vd-context-menu [data-reader-action="${action}"]`);
        await page.keyboard.press('Escape');

        // Rule runs: a failed one is retried at once, an unknown one only after a warning.
        await ui.seen('[data-retry-rule-run]');
        assert.equal(await find('[data-retry-rule-run]').count(), 2);
        await find('[data-retry-rule-run="rule-unknown"]').click();
        await ui.sent('rule_retry', 1);
        assert.deepEqual(await page.evaluate(() => window.confirmations.map(item => item.title)), [word('rule_run_retry_unknown_title')]);
        assert(box.sent('rule_retry')[0].path.endsWith('rule-unknown/retry'));
        const runs = find('[data-rule-runs-for="m0"]');
        await ui.text('[data-rule-runs-for="m0"]', word('rule_run_executing'));
        assert(!(await runs.innerText()).includes(word('outbox_sending')), 'a rule is not "sending"');
        box.ruleRuns[1].status = 'completed';
        await change(page, {type: 'rule_run', account_id: 'email:work', id: 'm0', status: 'completed'});
        await until(async () => !(await runs.innerText()).includes(word('rule_run_executing')), 'the finished run is shown');

        // The older message of a conversation is answered with its own addresses and text.
        // A list refresh that arrives while the thread still loads replaces that load; the mail is read all the same.
        let release;
        const held = box.holdThread = {id: 't4', wait: new Promise(resolve => { release = resolve; })};
        await find(row('t4')).click();
        await until(() => held.started, 'the thread load to start');
        await ui.query(() => change(page, {type: 'account_sync', account_id: 'email:work', status: 'ok'}));
        await until(() => box.sent('mark_read').some(write => write.thread === 't4'), 'the selected thread is marked read');
        release();
        const older = find('[data-message-card="m44"]');
        await older.waitFor();
        const answerOlder = async action => {
            const more = older.locator('[data-message-more]');
            if (!await more.isVisible()) await older.locator('[data-unfold-button]').click();
            await more.click();
            await find(`[data-message-action="${action}"]`).click();
            await find('[data-inline-detach]').click();
            return until(() => page.evaluate(() => window.opened.find(options => options.compose)), 'the inline box as a window');
        };
        const answer = (await answerOlder('reply_all')).draft;
        assert.deepEqual(answer.to, ['reply@example.test']);
        assert.deepEqual(answer.cc, ['original-cc@example.test']);
        assert.equal(answer.subject, 'Re: First question');
        assert.equal(answer.in_reply_to, '<first@example.test>');
        assert(answer.text.includes('Original body') && !answer.text.includes('next steps'), 'quotes the answered message only');
        await page.evaluate(() => { ctx.closeWindow(); window.opened.length = 0; });
        const forward = (await answerOlder('forward')).draft;
        assert.equal(forward.subject, 'Fwd: First question');
        assert(forward.text.includes('Original body') && !forward.text.includes('next steps'), 'forwards the chosen message only');
        await ui.sent('copy_file', 1);
        assert.deepEqual(box.sent('copy_file').map(write => write.data), [{message_id: 'm44', attachment_id: 'a44'}], 'the files of the forwarded message, once');
        await page.evaluate(() => ctx.closeWindow());

        await find('[data-reader-more]').click();
        await find('[role="menuitem"][data-reader-action="mark_unread"]').click();
        await ui.sent('mark_unread', 1);
        assert.equal(box.sent('mark_unread')[0].thread, 't4');

        // A read-only account is not told what was read, and offers no way to delete.
        const reads = box.sent('mark_read').length;
        await find(row('t1')).click();
        await ui.seen('[data-response-id="m1"]');
        await page.frameLocator('[data-email-frame="msg-m1"], [data-email-frame="m1"]').first().getByText('Please review the next steps.').waitFor();
        assert.equal(box.sent('mark_read').length, reads, 'a read-only mail was marked as read');
        assert.equal(await find('[data-reader] [data-reader-action="trash"], [data-reader] [data-reader-action="archive"]').count(), 0);
        await ui.close();
    },

    async inline(open) {
        const ui = await open();
        const {find, page, box} = ui;
        await find(row('t0')).click();
        await ui.seen('[data-response-id="m0"]');
        await page.keyboard.press('r');
        const reply = find('.vd-mailer-compose.is-inline');
        await reply.locator('[data-mailer-richtext]').fill('Half a thought, to be finished');
        await reply.locator('[data-inline-close]').click();
        await ui.gone('.vd-mailer-compose.is-inline');
        await until(() => box.drafts.some(draft => draft.text.includes('Half a thought')), 'closing keeps a draft');
        await find(row('t2')).click();
        await ui.seen('[data-response-id="m2"]');
        await find(row('t0')).click();
        await ui.seen('[data-response-id="m0"]');
        await find('[data-reply-field], [data-reply-open="reply"]').first().click();
        await ui.text('.vd-mailer-compose.is-inline [data-mailer-richtext]', 'Half a thought, to be finished');
        assert.equal(box.drafts.length, 1, 'reopening made a second draft');
        // Reply all: everybody but me.
        await find(row('t2')).click();
        await ui.seen('[data-response-id="m2"]');
        await find(row('t2')).focus();
        await page.keyboard.press('a');
        const all = find('.vd-mailer-compose.is-inline [data-mailer-richtext]');
        await all.fill('For all of you');
        await all.press('Control+s');
        const draft = await until(() => box.drafts.find(item => item.text.includes('For all of you')), 'the reply is saved');
        assert.deepEqual(draft.to, ['alice@example.test']);
        assert.deepEqual(draft.cc, ['cc@example.test']);
        assert.equal(draft.subject, 'Re: Mailbox fixture 2');
        assert.equal(box.sent('send').length, 0);
        await ui.close();
    },

    // One Escape takes back one thing: the menu, the search palette, the selection, then the reader.
    async escape(open) {
        const ui = await open({width: 640});
        const {find, page} = ui;
        await find(row('t0')).focus();
        await page.keyboard.press('x');
        await page.keyboard.press('j');
        await page.keyboard.press('Enter');
        await ui.seen('[data-reader-back]:visible');
        const layers = {
            menu: '[data-reader-more][aria-expanded="true"]',
            palette: '.vd-mailer-palette:visible',
            selected: '[data-select-thread]:checked',
            reader: '[data-reader-back]:visible'
        };
        const state = async () => {
            const counts = await Promise.all(Object.values(layers).map(selector => find(selector).count()));
            return Object.keys(layers).filter((_, index) => counts[index]).join();
        };
        const expect = async expected => {
            let last = '';
            await until(async () => (last = await state()) === expected, `the open layers "${expected}"`).catch(error => { throw new Error(`${error.message}, but found "${last}"`); });
        };
        const press = async expected => { await page.keyboard.press('Escape'); await expect(expected); };
        await expect('selected,reader');
        await page.keyboard.press('Control+k');
        await expect('palette,selected,reader');
        await press('selected,reader');
        await find('[data-reader-more]').click();
        await expect('menu,selected,reader');
        await press('selected,reader');
        await press('reader');
        await press('');
        await ui.seen(row('t0'));
        await ui.close();
    },

    async composer(open) {
        const ui = await open({width: 900});
        const {find, box} = ui;
        await find('[data-compose]').first().click();
        const win = find(inWindow);
        const editor = win.locator('[data-mailer-richtext]');
        await editor.waitFor();
        await win.locator('[data-send]').click();
        await ui.text(inWindow, word('recipient_required'));
        assert(await win.locator('[data-recipient-input="to"]').evaluate(node => node === document.activeElement), 'the missing recipient gets the focus');
        assert.equal(await win.locator('[data-send-undo]').count(), 0);
        assert.equal(box.sent('send').length, 0, 'sent without a recipient');
        const paste = (locator, fill) => locator.evaluate((node, fill) => {
            const data = new DataTransfer();
            if (fill.text) data.setData('text/plain', fill.text);
            else data.items.add(new File(['fixture'], fill.file, {type: 'text/plain'}));
            node.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}));
        }, fill);
        await paste(win.locator('[data-recipient-input="to"]'), {text: 'Kai <kai@example.test>; alex@example.test\nKAI@example.test'});
        assert.equal(await win.locator('[data-chips="to"] [data-chip]').count(), 2, 'pasted recipients without doubles');
        await win.locator('[data-add-copy="cc"]').click();
        const cc = win.locator('[data-recipient-input="cc"]');
        await cc.fill('team@example.test');
        await editor.fill('Review clipboard draft');
        await editor.press('Control+s');
        const saved = () => box.drafts[0];
        await until(() => saved()?.text.includes('Review clipboard draft') && saved().cc?.length, 'Ctrl+S saves');
        assert.deepEqual(saved().to, ['kai@example.test', 'alex@example.test']);
        assert.deepEqual(saved().cc, ['team@example.test']);
        assert.equal(await cc.inputValue(), '');
        assert(await editor.evaluate(node => node.contains(document.activeElement)), 'saving keeps the focus in the text');
        await paste(editor, {file: 'clipboard.txt'});
        await ui.seen(`${inWindow} [data-remove-attachment]`);
        assert((await editor.textContent()).includes('Review clipboard draft'));

        await editor.press('Control+a');
        await win.locator('[data-format="bold"]').first().click();
        await until(async () => await editor.locator('strong').count() === 1, 'bold text');
        await until(() => saved().html?.includes('<strong>'), 'the formatting is saved');
        await ui.text(`${inWindow} [data-save-state]`, /saved/i);

        // Help with the text: a preview first, never over newer words, recipients untouched.
        await win.locator('[data-assist-open]:visible').first().click();
        const panel = win.locator('[data-assist-panel]');
        await panel.waitFor();
        const note = await panel.innerText();
        for (const part of ['Local assistant', 'test-model', 'Security scanner', 'scan-model']) assert(note.includes(part), `the assistant panel does not name ${part}: ${note}`);
        await panel.locator('[data-assist-task="rewrite"]').click();
        await panel.locator('[data-assist-apply]').waitFor();
        assert((await editor.textContent()).includes('Review clipboard draft'), 'a preview replaced the text');
        await editor.fill('Newer words');
        if (await panel.locator('[data-assist-apply]').isVisible() && await panel.locator('[data-assist-apply]').isEnabled()) await panel.locator('[data-assist-apply]').click();
        assert((await editor.textContent()).includes('Newer words'), 'an outdated preview overwrote newer words');
        if (!await panel.isVisible()) await win.locator('[data-assist-open]:visible').first().click();
        await panel.locator('[data-assist-task="rewrite"]').click();
        await ui.sent('assist', 2);
        await until(async () => await panel.locator('[data-assist-apply]').isVisible() && await panel.locator('[data-assist-apply]').isEnabled(), 'a fresh preview');
        await panel.locator('[data-assist-apply]').click();
        await ui.text(`${inWindow} [data-mailer-richtext]`, 'Improved rewrite text');
        assert.equal(await win.locator('[data-chips="to"] [data-chip]').count(), 2, 'the assistant changed the recipients');

        // Sending waits for a running upload, and a failed one blocks it until retried.
        await win.locator('[data-subject]').fill('With a file');
        let release;
        box.holdUpload = new Promise(resolve => { release = resolve; });
        const uploads = box.sent('upload').length;
        await paste(editor, {file: 'slow.txt'});
        await ui.sent('upload', uploads + 1);
        await win.locator('[data-send]').click();
        await ui.seen(`${inWindow} [data-send]:disabled`);
        for (const selector of ['[data-insert-template]', '[data-insert-signature]', '[data-assist-open]']) {
            const control = win.locator(`${selector}:visible`).first();
            if (await control.count()) assert(await control.isDisabled(), selector + ' stays usable while sending');
        }
        assert.equal(box.sent('send').length, 0, 'sent before the file had arrived');
        release();
        await ui.sent('send', 1);
        await ui.seen(`${inWindow} [data-send-undo]`);
        await win.locator('[data-undo-send]').click();
        await ui.sent('cancel_send', 1);
        await ui.seen(`${inWindow} [data-send]:enabled`);
        assert.equal(await win.locator('[data-remove-attachment]').count(), 2);
        box.failUpload = true;
        await paste(editor, {file: 'broken.txt'});
        await ui.seen(`${inWindow} [data-retry-upload]`);
        assert(await win.locator('[data-send]').isDisabled(), 'sending with a failed file');
        await win.locator('[data-retry-upload]').click();
        await ui.seen(`${inWindow} [data-send]:enabled`);
        await until(async () => await win.locator('[data-remove-attachment]').count() === 3, 'the retried file');
        await win.locator('[data-send]').click();
        await ui.sent('send', 2);
        await ui.seen(`${inWindow} [data-send-undo]`);
        await ui.close();
    },

    async conflict(open) {
        const ui = await open();
        const {find, box} = ui;
        const {win, editor} = await write(ui, {subject: 'My subject', body: 'My own words'});
        await win.locator('[data-file-input]').setInputFiles({name: 'mine.txt', mimeType: 'text/plain', buffer: Buffer.from('mine')});
        await ui.seen(`${inWindow} [data-remove-attachment]`);
        await editor.press('Control+s');
        await until(() => box.drafts[0]?.text.includes('My own words'), 'first save');
        // The other version has dropped my file.
        box.theirs = {subject: 'Their subject', text: 'Their words', attachments: []};
        box.conflict = true;
        await editor.fill('My own words, continued');
        await editor.press('Control+s');
        await ui.seen(`${inWindow} [data-draft-conflict]:not([hidden])`);
        assert.equal(await win.locator('[data-subject]').inputValue(), 'My subject', 'a conflict replaced my text');
        await win.locator('[data-resolve-draft-conflict]').click();
        await until(() => box.drafts[0].text.includes('continued') && box.drafts[0].subject === 'My subject', 'my version is saved');
        assert.deepEqual(box.drafts[0].to, ['recipient@example.test']);
        // A file that is no longer on the server has to be taken off before sending.
        await ui.seen(`${inWindow} [data-remove-conflict-attachment]`);
        assert(await win.locator('[data-send]').isDisabled(), 'sending without the file that was shown');
        await win.locator('[data-remove-conflict-attachment]').click();
        await ui.seen(`${inWindow} [data-send]:enabled`);
        assert.equal(box.sent('send').length, 0);
        await find(inWindow).evaluate(() => ctx.closeWindow());

        // A draft with foreign HTML keeps it, and its answer headers, through a conflict.
        const html = '<div class="letter"><h1>Offer</h1></div>';
        box.drafts.unshift({id: 'imported', revision: 3, account_id: 'email:work', to: ['client@example.test'], cc: [], bcc: [], subject: 'Re: Offer', text: 'Offer', html,
            reply_remote_id: 'remote-9', in_reply_to: '<offer@example.test>', references: '<offer@example.test>', attachments: [], updated_at: NOW.toISOString()});
        await find('[data-view="drafts"]:not([data-account-id])').click();
        await find('[data-edit-draft="imported"], [data-draft-id="imported"]').first().click();
        await ui.seen(`${inWindow} [data-preserved-html]`);
        box.theirs = {subject: 'Changed elsewhere'};
        box.conflict = true;
        await win.locator('[data-subject]').fill('Re: Offer, revised');
        await win.locator('[data-subject]').press('Control+s');
        await ui.seen(`${inWindow} [data-draft-conflict]:not([hidden])`);
        const writes = box.sent('draft_save').length;
        await win.locator('[data-resolve-draft-conflict]').click();
        await ui.sent('draft_save', writes + 1);
        const resolved = box.sent('draft_save').at(-1).data;
        assert.equal(resolved.html, html);
        for (const [key, value] of Object.entries({text: 'Offer', subject: 'Re: Offer, revised', reply_remote_id: 'remote-9', in_reply_to: '<offer@example.test>', references: '<offer@example.test>', account_id: 'email:work'})) {
            assert.equal(resolved[key], value, 'the rebased draft keeps ' + key);
        }
        await ui.close();
    },

    async send(open) {
        const ui = await open();
        const {page, box} = ui;
        const scene = `${inWindow} [data-send-undo]`;
        const closed = () => page.evaluate(() => window.closedWindows || 0);
        const {win, editor} = await write(ui);
        await ui.frozen(async advance => {
            // Pressed again and again, it goes out once.
            await win.locator('[data-send]').dblclick();
            await page.keyboard.press('Control+Enter');
            await ui.seen(scene + '[data-phase="waiting"]');
            await win.locator('[data-undo-send]').click();
            await ui.seen(`${inWindow} [data-send]:enabled`);
            await advance(15000);
        });
        assert.equal(box.sent('send').length, 1, 'one mail, one send');
        assert.equal(box.sent('cancel_send').length, 1, 'undo cancels the queued mail');
        assert.equal(box.outbox.length, 0);
        assert(await editor.isEditable(), 'the text can be edited again');
        await editor.fill('Hello once more');

        await ui.frozen(async advance => {
            await win.locator('[data-send]').click();
            await ui.seen(scene + '[data-phase="waiting"]');
            box.outcome = 'failed';
            await advance(10500);
            await ui.seen(scene + '[data-phase="failed"]');
            const drafts = box.sent('draft_new').length;
            box.outcome = '';
            await win.locator('[data-send-retry]').dblclick();
            await ui.seen(scene + '[data-phase="waiting"]');
            assert.equal(box.sent('retry_send').length, 1, '"send again" retries the same mail once');
            assert.equal(box.sent('send').length, 2, '"send again" queued a second copy');
            assert.equal(box.sent('draft_new').length, drafts);
            assert.equal(box.outbox.length, 1);
            box.outcome = 'sent';
            await advance(10500);
            await ui.seen(scene + '[data-phase="sent"]');
            // Nobody moved: the window goes two seconds after the result.
            await advance(1500);
            assert.equal(await closed(), 0, 'the window closed too early');
            await advance(1000);
            await until(async () => await closed() === 1, 'the window closes by itself');
        });
        box.outcome = '';
        box.outbox.length = 0;

        const second = await write(ui, {subject: 'Another'});
        await ui.frozen(async advance => {
            await second.win.locator('[data-send]').click();
            await ui.seen(scene + '[data-phase="waiting"]');
            box.outcome = 'sent';
            await advance(10500);
            await ui.seen(scene + '[data-phase="sent"]');
            const place = await ui.find(scene).boundingBox();
            await page.mouse.move(place.x + 40, place.y + 40);
            await page.mouse.move(place.x + 120, place.y + 70, {steps: 5});
            await advance(8000);
            assert.equal(await closed(), 1, 'the window closed under a moving pointer');
            await second.win.locator('[data-send-done]').click();
            await until(async () => await closed() === 2, '"done" closes it');
        });
        assert.equal(box.sent('send').length, 3);
        await ui.close();
    },

    async outbox(open) {
        const ui = await open();
        const {find, box} = ui;
        box.outbox.push(...Array.from({length: 54}, (_, i) => ({
            id: 'job-' + i, account_id: box.accounts[0].id, draft_id: 'd' + i, status: i === 0 ? 'failed' : i === 1 ? 'scheduled' : 'sent', send_at: new Date(NOW.getTime() + 3600000).toISOString(),
            updated_at: new Date(NOW.getTime() - i * 60000).toISOString()
        })));
        await find('[data-view="outbox"]:not([data-account-id])').click();
        await ui.seen('[data-outbox-id="job-0"]');
        assert.equal(await find('[data-outbox-id]').count(), 50, 'the first page of the outbox');
        await find('[data-load-more]').scrollIntoViewIfNeeded();
        await until(async () => await find('[data-outbox-id]').count() === 54, 'the rest of the outbox');
        await find('[data-retry="job-0"]').click();
        await ui.sent('retry_send', 1);
        assert.equal(box.sent('retry_send')[0].path, 'outbox/job-0/retry');
        await find('[data-cancel-send="job-1"]').click();
        await ui.sent('cancel_send', 1);
        assert.equal(box.sent('cancel_send')[0].path, 'outbox/job-1');
        await ui.gone('[data-outbox-id="job-1"]');
        assert.equal(box.sent('send').length, 0);
        await ui.close();
    },

    async settings(open) {
        const ui = await open();
        const {find, page, box} = ui;
        box.accounts[0].sync_status = 'error';
        box.accounts[0].sync_error = 'rule_error';
        await change(page, {type: 'account_sync', account_id: 'email:work', status: 'error'});
        await ui.text('[data-status], [data-mail-toast]', word('reason_rule_error'));
        await find('[data-open-settings]:visible').first().click();
        await ui.seen('[data-setting-tab]');
        for (const tab of ['accounts', 'templates', 'signatures', 'rules', 'appearance']) {
            await find(`[data-setting-tab="${tab}"]`).click();
            await ui.seen(`[data-setting-tab="${tab}"][aria-selected="true"]`);
            const content = await find('[data-settings]').innerText();
            assert(!/mailer\.[a-z_]+/.test(content), 'a text key is shown in ' + tab + ': ' + content.match(/mailer\.[a-z_]+/)?.[0]);
        }
        await find('[data-setting-tab="accounts"]').click();
        const receive = find('[data-test-account="email:work"][data-direction="receive"]');
        await receive.waitFor();
        assert(await receive.isEnabled(), 'the receive test can be started');
        await receive.click();
        await ui.sent('account', 1);
        await ui.seen('[data-reauthorize="email:work"]');
        await find('[data-settings-close]').first().click();
        await ui.hidden('[data-settings]');
        await ui.close();
    },

    // German, read-only: nothing to act with, nothing is written, and the longer words still fit.
    async readonly(open) {
        await Promise.all([1440, 390].map(async width => {
            const ui = await open({width, words: german, flags: {readonly: true}});
            const {find, page, box} = ui;
            for (const selector of ['[data-select-thread]', '[data-star-thread]', '[data-row-action]']) {
                assert.equal(await find(`[data-list-rows] ${selector}:enabled:visible`).count(), 0, 'read-only offers ' + selector);
            }
            assert.equal(await find(row('t0')).getAttribute('draggable'), 'false');
            await find(row('t0')).focus();
            for (const key of ['m', 'x', 'e', 's', 'Delete']) await page.keyboard.press(key);
            assert(await find('[data-quick-filter="has_attachments"]').isEnabled());
            await ui.query(() => find('[data-quick-filter="has_attachments"]').click());
            assert.equal(await find('[data-bulk-tools]').isHidden(), true);
            assert.deepEqual(box.writes, [], 'a read-only mailbox was written to');
            for (const selector of ['[data-mailer-app]', '.vd-mailer-list-head', '[data-list-pills]']) {
                const part = find(selector).first();
                if (await part.isVisible()) assert(await part.evaluate(node => node.scrollWidth <= node.clientWidth + 1), `${selector} overflows at ${width}px in German`);
            }
            await ui.close();
        }));
    },

    async narrow(open) {
        const ui = await open({width: 390, height: 844});
        const {find, page} = ui;
        const folder = '[data-view="inbox"]:not([data-account-id])';
        const rail = find(folder);
        // The drawer stays in the page: what counts is whether the folder is on screen.
        const onScreen = () => rail.evaluate(node => {
            const box = node.getBoundingClientRect();
            return box.width > 0 && box.right > 0 && getComputedStyle(node).visibility !== 'hidden';
        });
        assert.equal(await onScreen(), false, 'folders are tucked away on a phone');
        await find('[data-open-rail]:visible').first().click();
        await until(onScreen, 'the folder drawer opens');
        await page.keyboard.press('Escape');
        await until(async () => !await onScreen(), 'the folder drawer closes');
        await find(row('t0')).click();
        await ui.seen('[data-response-id="m0"]');
        assert.equal(await onScreen(), false, 'the folder rail covers the reader');
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page overflows');
        await find('[data-reader-back]:visible').first().click();
        await find(row('t2')).click();
        await ui.seen('[data-response-id="m2"]');
        await ui.close();
    }
};

const wanted = process.argv.slice(2);
const unknown = wanted.filter(name => !parts[name]);
if (unknown.length) {
    console.error(`No such part: ${unknown.join(', ')}. There are: ${Object.keys(parts).join(' ')}`);
    process.exit(1);
}
const names = wanted.length ? wanted : Object.keys(parts);
const server = await serveUI();
const browser = await launchBrowser();
const started = Date.now();
let failed = 0;
try {
    await Promise.all(names.map(async name => {
        const own = [];
        const openOwn = async options => {
            const ui = await open(browser, server.origin, options);
            own.push(ui.page.context());
            return ui;
        };
        const seconds = () => ((Date.now() - started) / 1000).toFixed(1) + ' s';
        try {
            await parts[name](openOwn);
            console.log(`ok   ${name.padEnd(9)} ${seconds()}`);
        } catch (error) {
            failed++;
            console.log(`FAIL ${name.padEnd(9)} ${seconds()}\n${String(error.stack || error).replace(/^/gm, '     ')}`);
            for (const context of own) await context.close().catch(() => {});
        }
    }));
} finally {
    await browser.close();
    await server.close();
}
console.log(`Mailer browser checks: ${names.length - failed} of ${names.length} parts passed in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
process.exitCode = failed ? 1 : 0;
