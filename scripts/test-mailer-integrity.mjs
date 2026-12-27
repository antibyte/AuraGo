import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {NOW, createMailbox, launchBrowser, mailerWords, mountMailer, serveUI} from './mailer-assets.mjs';

const env = await serveUI();
const browser = await launchBrowser();
const words = await mailerWords('en');

async function until(test, what) {
    for (let i = 0; i < 200; i++) {
        if (await test()) return;
        await wait(40);
    }
    assert.fail(what);
}

async function check(mode) {
    const page = await browser.newPage({viewport: {width: 1100, height: 850}});
    page.setDefaultTimeout(12000);
    const box = createMailbox({});
    const issues = [];
    let release, blocked = false, saveFailed = false;
    const pending = new Promise(resolve => { release = resolve; });
    page.on('pageerror', e => issues.push(e.message));
    await page.route('**/api/desktop/mailer/**', async route => {
        if (route.request().method() === 'PUT') {
            if (mode === 'save' && box.sent('upload').length && !saveFailed) {
                saveFailed = true;
                return route.fulfill({status: 500, json: {error: 'mailer_failed'}});
            }
            if (mode === 'final' && !blocked) { blocked = true; await pending; }
        }
        const answer = await box.handle(route.request());
        await route.fulfill({status: answer.status, json: answer.body}).catch(() => {});
    });
    try {
        await page.clock.install({time: NOW});
        await mountMailer(page, env.origin, words);
        await page.locator('[data-list-rows] [data-thread-id="t0"]').waitFor();
        await page.evaluate(() => {
            window.ctx.setWindowBeforeClose = (id, fn) => { if (id === 'composer') window.composerClose = fn; };
            const open = ctx.openApp;
            ctx.openApp = (app, opts) => open(app, {...opts, draft: {...opts.draft, cc: ['team@example.test']}});
        });
        await page.locator('[data-compose]').first().click();
        const win = page.locator('#compose'), editor = win.locator('[data-mailer-richtext]');
        await editor.waitFor();
        await page.setViewportSize({width: mode === 'normal' ? 500 : 720, height: 850});
        await win.locator('[data-add-copy="bcc"]:visible, [data-recipient-input="bcc"]:visible').first().waitFor();
        await win.locator('[data-recipient-input="to"]').fill('recipient@example.test');
        await win.locator('[data-subject]').fill('Fixture');
        await editor.fill('Hello there');
        await editor.press('Control+s');
        await until(() => box.drafts[0]?.to?.length, 'initial save');
        if (mode === 'final') {
            await editor.fill('Changed before sending');
            await win.locator('[data-send]').click();
            await until(() => blocked, 'pending final save');
        } else {
            box.holdUpload = pending;
            await editor.evaluate(node => {
                const data = new DataTransfer();
                data.items.add(new File(['fixture'], 'slow.txt', {type: 'text/plain'}));
                node.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}));
            });
            await until(() => box.sent('upload').length, 'upload started');
        }
        if (mode === 'save') {
            release();
            await until(() => saveFailed, 'injected save failure');
            await win.locator('[data-send]:enabled').waitFor();
            await editor.press('Control+s');
            await until(() => box.drafts[0].revision > 2, 'revision saved without re-upload');
            assert.equal(await win.locator('[data-retry-upload]').count(), 0);
            assert.equal(box.sent('upload').length, 1);
            assert.equal(box.drafts[0].attachments.length, 1);
        } else {
            if (mode !== 'final') await win.locator('[data-send]').click();
            await win.locator('[data-send]:disabled').waitFor();
            await page.evaluate(mode => {
                if (mode === 'normal') window.composerClose().then(ok => { if (ok) ctx.closeWindow(); });
                else ctx.closeWindow();
            }, mode);
            assert.equal(box.sent('send').length, 0);
            release();
            if (mode === 'normal') {
                await until(() => box.sent('send').length, 'queued after upload');
                assert.equal(box.drafts[0].attachments.length, 1);
                assert.equal(box.sent('send')[0].data.revision, box.drafts[0].revision);
            } else {
                await wait(500);
                assert.equal(box.sent('send').length, 0, 'disposed composer queued an incomplete draft');
            }
        }
        assert.deepEqual(issues, []);
        console.log('ok composer ' + mode);
    } finally { release(); await page.close(); }
}

async function reader() {
    const page = await browser.newPage({viewport: {width: 1280, height: 900}});
    page.setDefaultTimeout(12000);
    const box = createMailbox({});
    const hits = [], issues = [];
    page.on('pageerror', e => issues.push(e.message));
    await page.route('https://tracker.invalid/**', route => {
        hits.push(route.request().url());
        return route.abort();
    });
    await page.route('**/api/desktop/mailer/**', async route => {
        const response = await box.handle(route.request());
        await route.fulfill({status: response.status, json: response.body}).catch(() => {});
    });
    try {
        await mountMailer(page, env.origin, words);
        await page.locator('[data-list-rows] [data-thread-id="t0"]').waitFor();
        await page.keyboard.press('Tab');
        const contrast = await page.evaluate(async () => {
            const ctx = document.createElement('canvas').getContext('2d');
            function luminance(color) {
                ctx.fillStyle = color;
                ctx.fillRect(0, 0, 1, 1);
                const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, c => c / 255)
                    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
                return r * .2126 + g * .7152 + b * .0722;
            }
            const values = [];
            const btn = document.querySelector('.vd-mailer-compose-button');
            document.body.classList.add('desktop-body');
            document.querySelector('#host').classList.add('vd-window');
            for (const theme of ['standard', 'fruity']) for (const scheme of ['light', 'dark']) {
                Object.assign(document.body.dataset, {theme, scheme, animations: 'false'});
                btn.focus();
                await new Promise(resolve => requestAnimationFrame(resolve));
                const style = getComputedStyle(btn);
                // The solid base is the darker stop in both primary gradients.
                const a = luminance(style.color), b = luminance(style.backgroundColor);
                values.push({theme, scheme, ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05),
                    focus: parseFloat(style.outlineWidth), animation: style.animationName});
            }
            return values;
        });
        for (const row of contrast) {
            assert(row.ratio >= 4.5 && row.focus >= 2 && row.animation === 'none', JSON.stringify(row));
        }
        const logout = await page.evaluate(async () => {
            let session, finish;
            const draft = {draft: {}, editGeneration: 1, userRevision: 1, savedGeneration: 0, failedUploads: new Set()};
            window.MailerSessionActions.register({registerSessionAction(_id, hooks) { session = hooks; }},
                'mail', draft, async () => { draft.savedGeneration = draft.editGeneration; });
            const results = [];
            for (const edit of [false, true]) {
                draft.uploadTask = new Promise(resolve => { finish = resolve; });
                const pending = session.save(session.inspect().revision);
                draft.editGeneration++;
                if (edit) draft.userRevision++;
                finish();
                results.push(!!await pending);
            }
            return results;
        });
        assert.deepEqual(logout, [true, false], 'logout accepts finished transfers but stops on concurrent edits');
        const results = await page.evaluate(async () => {
            const inst = window.mailWindow;
            const original = inst.api.thread;
            // Deliberately ignore abort, as an already completed transport can do.
            let finish;
            inst.api.thread = () => new Promise(resolve => { finish = resolve; });
            const old = inst.app.openThread('t0');
            inst.api.thread = original;
            await inst.app.openThread('t2');
            await inst.app.openThread('t0');
            finish({id: 't0', subject: 'Stale', messages: []});
            await old;
            const fresh = inst.activeThreadData.subject;
            document.body.dataset.animations = 'false';
            const reduced = window.MailerFeedback.reduced();
            inst.app.openCompose({accountId: 'email:private'});
            const switched = window.opened.length;
            await window.MailerApp.open('mail', {view: 'outbox'});
            const redirected = inst.view === 'outbox' && !inst.activeThread;
            await window.MailerApp.open('mail', {view: 'inbox'});
            inst.api.thread = async () => ({id: 't4', account_id: 'email:work', messages: ['a','b'].map(id => ({
                id, account_id: 'email:work', unread: true, subject: 'Subject', from: 'user@example.test', date: new Date().toISOString(),
                html: '<style>p{color:red}</style><p style="font-size:45px">Read</p><img src="https://tracker.invalid/' + id + '"><img src="cid:gone">',
                attachments: [{id: 'missing-' + id, filename: 'keep-' + id + '.png', content_type: 'image/png', size: 2, content_id: 'gone', inline: true}]
            }))});
            await inst.app.openThread('t4');
            return {fresh, reduced, switched, redirected};
        });
        assert.notEqual(results.fresh, 'Stale');
        assert.equal(results.reduced, true);
        assert.equal(results.switched, 0);
        assert.equal(results.redirected, true);
        await page.locator('[data-message-card="a"] [data-load-images]').waitFor();
        assert.deepEqual(hits, []);
        await page.locator('[data-message-card="a"] [data-load-images]').click();
        await until(() => hits.length, 'only the approved remote image');
        assert.ok(hits.every(url => url.endsWith('/a')));
        await page.locator('[data-message-card="b"] [data-load-images]').waitFor();
        assert.equal(await page.locator('[data-view-attachment^="missing-"]').count(), 2);
        const print = await page.evaluate(() => {
            const inst = window.mailWindow;
            let source = '';
            const open = window.open;
            window.open = () => ({document: {write: html => { source = html; }, close() {}, images: []}});
            try { window.MailerReaderParts.create(inst).print(inst.activeThreadData, new Map(), inst.remoteImages); }
            finally { window.open = open; }
            return source;
        });
        assert.match(print, /tracker\.invalid\/a/);
        assert.doesNotMatch(print, /tracker\.invalid\/b|font-size:45px|p\{color:red\}/);
        await page.evaluate(async () => {
            window.DOMPurify = null;
            window.mailWindow.api.thread = async () => ({id:'t6', messages:[{id:'m6', text:'Plain fallback', html:'<h1>HTML</h1>'}]});
            await window.mailWindow.app.openThread('t6');
        });
        await page.getByText('Plain fallback', {exact:true}).first().waitFor();
        assert.deepEqual(issues, []);
        console.log('ok stale response, motion, outbox, account targeting, image permissions, print and text fallback');
    } finally { await page.close(); }
}

try {
    await reader();
    for (const mode of ['normal', 'forced', 'final', 'save']) await check(mode);
} finally { await browser.close(); await env.close(); }
