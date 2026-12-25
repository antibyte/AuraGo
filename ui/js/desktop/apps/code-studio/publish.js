    // Publishing a desktop app of the local workspace.
    //   publishApp(projectDir, { open })   saves, asks about the permissions, publishes Apps/<id> and with open: true shows it. It
    //                                      says what went wrong and resolves with true or false
    // The rows of the question and the permissions in the request come from one value, the plan of publish-model.js. The server
    // compares once more: when the manifest is another one by then, it publishes nothing, and whoever has seen a question is asked again.

    const PUBLISH = window.CodeStudioPublish;
    const PUBLISH_PATH = '/api/code-studio/projects/publish';
    const PUBLISH_REPEATS = 2;                          // how often a manifest may change while the user looks at the question
    const PUBLISH_OTHER = ['app_permissions_new', 'app_manifest_changed'];
    const PUBLISH_LOOKS_MS = [1000, 2000, 4000, 8000];  // for a request whose answer was lost
    const PUBLISH_SAID_MS = 300;
    const PUBLISH_CALM_MS = 300;                        // the second press of a double click that opened the question
    const PUBLISH_NAME_MAX = 44;                        // one line of the dialog, also on a phone
    const publishSeen = new Map();                      // app -> when the desktop wrote it down, as this page has seen it last

    async function publishApp(dir, { open = false } = {}) {
        const instance = state;
        const reason = workspaceIsRemote() ? codeText('project', 'local_only') : canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        if (reason) {
            flashStatus(reason, 4000);
            return false;
        }
        // Another window may publish the same app: it asks its own question, and the server takes both.
        const done = await onceOnTheWay(`publish|${instance.windowId}|${dir}`, async () => {
            const ask = requestsOf(instance);
            try {
                if (!await saveForRun(instance, saveAllFiles) || !stillMayRun(instance, ask)) return false;
                const review = await publishAgreed(instance, ask, dir, open);
                return !!review && await showPublished(instance, ask, review, open);
            } catch (err) {
                // A window that has turned to another workspace or was closed does not talk about this one any more.
                if (err.code !== 'workspace_changed') runWithInstance(instance, () => sayNotPublished(dir, open, err));
                return false;
            }
        });
        return done === true;
    }

    // Resolves with what the server knew before, or with null when the user did not agree or has read why it stopped.
    async function publishAgreed(instance, ask, dir, open) {
        let asked = null;
        let wasAsked = false;
        let failed = null;
        for (let turn = 0; turn <= PUBLISH_REPEATS; turn += 1) {
            const review = await publishStep(instance, () => ask(() => readAppReview(dir)));
            const plan = PUBLISH.publishPlan(review, asked);
            if (!plan) throw codedError('app_failed');
            if (plan.ask || (wasAsked && failed.code === 'app_manifest_changed')) {
                const again = !failed ? '' : failed.code === 'app_manifest_changed' ? tr('codeStudio.publishChangedFile', 'manifest.json has changed in the meantime.')
                    : tr('codeStudio.publishChanged', 'The app has asked for new rights in the meantime.');
                const answer = await ask(() => askToPublish(dir, review, plan, { again, open }));
                wasAsked = true;
                if (answer === 'manifest') await ask(() => openAppManifest(dir));
                if (answer !== 'publish') return null;
            }
            if (!stillMayRun(instance, ask)) return null;
            asked = plan.agreed;
            const sentAt = runsNow();
            try {
                await publishStep(instance, () => ask(() => api(PUBLISH_PATH, { method: 'POST', body: JSON.stringify({ dir, permissions: plan.agreed, revision: review.revision }) })));
                return review;
            } catch (err) {
                failed = err;
                if (PUBLISH_OTHER.includes(err.code)) continue;
                if (!LOST.isLost(err)) throw err;
                const done = await publishStep(instance, () => lookWhetherPublished(ask, dir, review, sentAt));
                if (done) return review;
                if (done === null) throw Object.assign(new Error('unknown'), { code: 'publish_unknown' });
            }
        }
        if (!PUBLISH_OTHER.includes(failed.code)) throw failed;
        runWithInstance(instance, () => showNotice({ text: tr('codeStudio.publishMoving', 'manifest.json is changing right now. Try again in a moment.'), tone: 'warning', actions: [publishAgain(dir, open), manifestAction(dir)] }));
        return null;
    }

    // The sign in the deck is there at once. Words come when it takes longer than a moment, and go with the answer.
    async function publishStep(instance, step) {
        const slow = setTimeout(bindInstance(instance, () => renderStatus(tr('codeStudio.publishing', 'Publishing…'))), PUBLISH_SAID_MS);
        try {
            return await step();
        } finally {
            clearTimeout(slow);
            if (isLiveInstance(instance)) runWithInstance(instance, () => renderStatus());
        }
    }

    function readAppReview(dir) { return api(PUBLISH_PATH + '?dir=' + encodeURIComponent(dir)); }

    /* ---- An answer that was lost ---- */

    // True or false once that is certain. null: it can be either, and publishing once more is for the user to decide.
    async function lookWhetherPublished(ask, dir, before, sentAt) {
        const seenAt = publishSeen.get(before.app_id);
        for (const wait of PUBLISH_LOOKS_MS) {
            await new Promise(resolve => setTimeout(resolve, wait));
            const after = await ask(() => readAppReview(dir)).catch(err => {
                if (LOST.isLost(err)) return null;
                throw err;
            });
            if (!after) continue;
            const app = await ask(() => installedDesktopApp(before.app_id));
            return PUBLISH.wasPublished({ before, after, sentAt, seenAt, updatedAt: app ? app.updated_at : '' });
        }
        return null;
    }

    async function installedDesktopApp(id) {
        const { loadBootstrap } = state.context;
        const desktop = loadBootstrap ? await loadBootstrap({ fresh: true }).catch(() => null) : null;
        const app = desktop && (desktop.installed_apps || []).find(item => item.id === id) || null;
        if (app) publishSeen.set(id, app.updated_at);
        return app;
    }

    /* ---- What the user reads afterwards ---- */

    // The desktop has to know the new version before it can show it.
    async function showPublished(instance, ask, review, open) {
        const { openApp } = instance.context;
        const name = PUBLISH.appTitle(review);
        const done = () => tr('codeStudio.published', '“{{name}}” is up to date.', { name });
        runWithInstance(instance, () => flashStatus(PUBLISH.publishPlan(review).isFirst ? tr('codeStudio.publishedFirst', '“{{name}}” is on your desktop now.', { name }) : done(), 5000));
        if (!open) return true;
        const app = await ask(() => installedDesktopApp(review.app_id)).catch(() => null);
        if (!ask.here()) return true;
        if (app && openApp) openApp(review.app_id, { reload: true });
        else runWithInstance(instance, () => showNotice({ text: done(), detail: tr('codeStudio.publishReopen', 'Close the app and open it again to see the change.'), tone: 'success', stays: true }));
        return true;
    }

    function sayNotPublished(dir, open, err) {
        if (!isLiveInstance(state)) return;
        const say = (text, detail, actions) => showNotice({ text, detail, tone: 'danger', stays: true, actions });
        if (err.code === 'publish_unknown') {
            say(tr('codeStudio.publishUnknown', 'It is not known whether the app was published.'), tr('codeStudio.publishUnknownWhy', 'The connection to AuraGo broke off. Publishing once more does no harm.'), [publishAgain(dir, open)]);
        } else if (err.code === 'app_invalid') {
            const { reason, name, count, size } = err.body || {};
            const why = RUN_CODES.reasonLabel({ reason, name: RUNS.cleanLabel(name, 80), count, size }, 'app');
            // Without a reason that is known here, the words of the server stand below our own, and nobody takes them for ours.
            const words = RUNS.cleanLabel(err.message, 300);
            say(codeText('project', err), why ? runText(why) : words && tr('codeStudio.publishServerWords', 'AuraGo says: {{text}}', { text: words }), [...(reason === 'app_changed' ? [publishAgain(dir, open)] : []), manifestAction(dir)]);
        } else {
            const denied = err.status === 403 && (!err.code || err.code === 'desktop_scope_required');
            say(tr('codeStudio.publishFailed', 'The app was not published.'), denied ? tr('codeStudio.publishAdmin', 'You need administrator rights for this.') : codeText('project', err),
                denied || err.status === 401 ? [] : [publishAgain(dir, open)]);
        }
    }

    function publishAgain(dir, open) { return { id: 'again', label: tr('codeStudio.tryAgain', 'Try again'), icon: 'refresh', run: () => publishApp(dir, { open }) }; }

    function manifestAction(dir) { return { id: 'manifest', label: tr('codeStudio.publishManifest', 'Open manifest.json'), icon: 'file', run: () => openAppManifest(dir) }; }

    function openAppManifest(dir) { return openFile(projectPath(dir, 'manifest.json'), true); }

    /* ---- The question ---- */

    // Resolves with 'publish', 'manifest' or 'cancel'. The name comes from the author of the app, who may want it to say something
    // else. So it is one short line in an element of its own, and never a part of the title.
    function askToPublish(dir, review, plan, { again, open }) {
        const opened = performance.now();
        let locked = () => {};
        return openStudioDialog({
            role: 'alertdialog', className: 'cs-ask cs-publish', cancelValue: 'cancel', markup: publishMarkup(dir, review, plan, { again, open }),
            wire(box, close) {
                const cancel = box.querySelector('[data-cancel]');
                const agree = box.querySelector('[data-publish]');
                const more = box.querySelector('[data-publish-known]');
                agree.addEventListener('click', event => {
                    if (event.detail > 1 || performance.now() - opened < PUBLISH_CALM_MS) return;
                    close('publish');
                });
                cancel.addEventListener('click', () => close('cancel'));
                box.querySelector('[data-publish-manifest]').addEventListener('click', () => close('manifest'));
                if (more) more.addEventListener('click', () => {
                    const list = more.nextElementSibling;
                    list.hidden = !list.hidden;
                    more.setAttribute('aria-expanded', String(!list.hidden));
                    list.scrollIntoView({ block: 'nearest' });
                });
                const note = box.querySelector('[data-publish-locked]');
                locked = bind(() => {
                    const free = canWrite();
                    if (!free && document.activeElement === agree) cancel.focus();
                    agree.disabled = !free;
                    note.hidden = free;
                });
                document.addEventListener('aurago:desktop-policy', locked);
                locked();
                return cancel;
            }
        }).finally(() => document.removeEventListener('aurago:desktop-policy', locked));
    }

    function publishMarkup(dir, review, plan, { again, open }) {
        // The two names go into their places after the sentence has become markup, and their quotation marks with them. So neither
        // can look like a part of the sentence.
        const [NAME, FOLDER] = [0xE000, 0xE001].map(code => String.fromCodePoint(code));
        const names = { [NAME]: RUNS.cleanLabel(PUBLISH.appTitle(review), PUBLISH_NAME_MAX), [FOLDER]: RUNS.cleanLabel(dir, PUBLISH_NAME_MAX) };
        const what = esc(tr('codeStudio.publishWhat', '“{{name}}” from {{folder}}', { name: NAME, folder: FOLDER }))
            .replace(/(\S*?)(\p{Co})(\S*)/gu, (all, left, mark, right) => `<bdi class="cs-publish-name">${left}${signHTML(names[mark])}${right}</bdi>`);
        const lead = !plan.rows.length ? tr('codeStudio.publishNoRights', 'It asks for no special rights.')
            : plan.isFirst ? tr('codeStudio.publishRights', 'After that it may do this on your desktop:') : tr('codeStudio.publishMoreRights', 'After that it may also do this on your desktop:');
        return `<h2 class="cs-ask-title" data-dialog-title>${esc(tr('codeStudio.publishTitle', 'Publish app?'))}</h2>
            <div class="cs-publish-body" data-dialog-text>
                <p class="cs-publish-what">${what}</p>
                ${again ? `<p class="cs-publish-again">${csIcon('warning', 14)}<span>${esc(again)}</span></p>` : ''}
                <p>${esc(lead)}</p>
                ${plan.rows.length ? publishRights(plan.rows) : ''}
            </div>
            ${plan.known.length ? `<div class="cs-publish-before"><button type="button" class="cs-publish-more" data-publish-known aria-expanded="false">${csIcon('chevron-down', 12)}<span>${esc(tr('codeStudio.publishKnown', 'It was allowed to do this before ({{count}})', { count: formatNumber(plan.known.length) }))}</span></button>${publishRights(plan.known, true)}</div>` : ''}
            <p class="cs-publish-hint">${esc(tr('codeStudio.publishHint', 'The name and the rights are in manifest.json. Have a look at it if you did not write the file yourself.'))}
                <button type="button" class="cs-run-link" data-publish-manifest>${esc(tr('codeStudio.publishManifest', 'Open manifest.json'))}</button></p>
            <p class="cs-publish-locked" role="status" data-publish-locked hidden>${csIcon('lock', 14)}<span>${esc(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'))}</span></p>
            <div class="cs-modal-actions"><button type="button" class="cs-btn" data-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                <button type="button" class="cs-btn is-primary" data-publish><span>${esc(open ? tr('codeStudio.runPublishApp', 'Publish and open') : tr('codeStudio.gitPublishShort', 'Publish'))}</span></button></div>`;
    }

    // More rows than fit are scrolled, also with the keyboard.
    function publishRights(rows, hidden = false) {
        return `<ul class="cs-publish-rights"${rows.length > 5 ? ' tabindex="0"' : ''}${hidden ? ' hidden' : ''}>${rows.map(item => `<li data-rights="${esc(item.ids.join(' '))}"${item.label ? '' : ' class="is-unknown"'}>
            ${csIcon(item.icon, 15)}<span class="cs-publish-right">${item.label ? esc(runText(item.label)) : `<bdi>${signHTML(item.name)}</bdi><small>${esc(tr('codeStudio.publishUnknownRight', 'Unknown right'))}</small>`}</span>
            ${item.isNew ? `<span class="cs-publish-new">${esc(tr('codeStudio.publishNew', 'new'))}</span>` : ''}</li>`).join('')}</ul>`;
    }

    registerStudioCommands('run', [
        ['app-publish', () => tr('codeStudio.runPublishApp', 'Publish and open'), {
            icon: 'upload', writes: true, why: () => (workspaceIsRemote() ? codeText('project', 'local_only') : tr('codeStudio.publishNoApp', 'The active project is not a desktop app')),
            when: () => { const project = activeProject(); return !!project && project.kinds.includes('app') && !workspaceIsRemote(); }, run: () => publishApp(activeProject().dir, { open: true })
        }]
    ]);
