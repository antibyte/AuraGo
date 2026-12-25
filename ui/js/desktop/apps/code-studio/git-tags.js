    // Tags: the dialog with all of them, creating one at a commit, pushing and deleting. A tag is only here until it is pushed.

    registerStudioCommands('git', [
        ['git-tags', () => tr('codeStudio.gitTagsCommand', 'Git: Tags…'), { icon: 'tag', why: gitWhy(), when: () => state.gitIsRepo === true, run: () => openGitTags() }],
        ['git-new-tag', () => tr('codeStudio.gitNewTagCommand', 'Git: Create tag…'), {
            icon: 'tag', writes: true, why: gitWhy(() => tr('codeStudio.gitNoCommits', 'No commits yet')), when: () => state.gitIsRepo === true && state.gitLog.length > 0,
            run: () => createGitTag(gitHeadCommit())
        }]
    ]);

    function gitHeadCommit() { return { hash: state.gitLog[0].hash, subject: state.gitLog[0].message }; }

    /* ---- All tags ---- */

    async function openGitTags() {
        const target = state;
        const review = target.gitReview;
        const writes = canWrite();
        const search = tr('codeStudio.gitTagSearch', 'Search tags');
        let all = [];
        let cut = false;
        let view = null;
        const filter = () => view.box.querySelector('[data-git-tag-filter]');
        const show = () => {
            const wanted = filter().value.trim().toLowerCase();
            view.show(all.filter(tag => !wanted || tag.name.toLowerCase().includes(wanted) || tag.subject.toLowerCase().includes(wanted)));
        };
        const reload = async () => {
            await view.load();
            if (view.box.isConnected && view.items && view.items.length) runWithInstance(target, () => view.list.focus(view.list.active));
        };
        const result = await openGitListDialog({
            title: tr('codeStudio.gitTags', 'Tags'), label: tr('codeStudio.gitTags', 'Tags'), hint: tr('codeStudio.gitTagsHint', 'Names for certain commits, for example a release. Choose one to see its commit in the history.'),
            icon: 'tag', empty: () => (all.length ? tr('codeStudio.searchNothing', 'Nothing found for "{{query}}"', { query: filter().value.trim() }) : tr('codeStudio.gitTagsNone', 'No tags yet')),
            read: () => requestsOf(target)(() => apiClient.gitTags()),
            loaded(shown, answer) {
                all = (answer.tags || []).map(tag => ({ key: tag.name, ...tag, subject: tag.subject || '' }));
                cut = !!answer.truncated;
                view.box.querySelector('[data-git-tag-cut]').hidden = !cut;
                show();
            },
            create: () => createGitDialogRow('tag', writes ? [
                { icon: 'push', label: tr('codeStudio.gitTagPush', 'Push'), run: async item => { await pushGitTag(item.name, view); } },
                { icon: 'trash', label: tr('codeStudio.gitTagDelete', 'Delete tag'), run: async item => { if (await deleteGitTag(item.name, view)) await reload(); } }
            ] : []),
            update(row, item) {
                row.csItem = item;
                setAttribute(row, 'data-git-tag', item.name);
                setAttribute(row, 'title', [item.name, item.subject, `${item.hash.slice(0, 7)}, ${gitAbsoluteDate(item.date)}`].filter(Boolean).join('\n'));
                setText(row.querySelector('.cs-git-dialog-name'), item.name);
                setText(row.querySelector('.cs-git-dialog-about'), [gitListDate(item.date), item.subject].filter(Boolean).join(' · '));
            },
            activate: (item, shown) => shown.close({ hash: item.hash }),
            below: `<p class="cs-git-dialog-hint" data-git-tag-cut hidden>${esc(tr('codeStudio.gitTagsCut', 'Only the newest 1,000 tags are listed.'))}</p>`,
            wire(shown) {
                view = shown;
                const tools = view.box.querySelector('[data-git-dialog-tools]');
                tools.hidden = false;
                tools.innerHTML = `<div class="cs-field">${csIcon('search', 13)}<input type="search" data-git-tag-filter data-git-dialog-first placeholder="${esc(search)}" aria-label="${esc(search)}" autocomplete="off" spellcheck="false"></div>
                    ${writes && target.gitLog.length ? `<button type="button" class="cs-btn" data-git-tag-new>${csIcon('plus', 14)}<span>${esc(tr('codeStudio.gitTagNew', 'New tag…'))}</span></button>` : ''}`;
                filter().addEventListener('input', bind(() => { if (view.items) show(); }));
                filter().addEventListener('keydown', bind(event => {
                    if (event.key !== 'ArrowDown' || !view.items || !view.items.length) return;
                    event.preventDefault();
                    view.list.focus(0);
                }));
                const fresh = tools.querySelector('[data-git-tag-new]');
                if (fresh) fresh.addEventListener('click', () => view.close({ fresh: true }));
            }
        });
        if (!result || !gitOwnerLive(target, review)) return;
        runWithInstance(target, () => {
            if (result.fresh) createGitTag(gitHeadCommit());
            else showGitCommitEverywhere(result.hash);
        });
    }

    // Opens the history at a commit, without a filter that could hide it.
    function showGitCommitEverywhere(hash) {
        showView('git-history');
        if (gitHistoryFiltered(state.gitReview.history.filter)) clearGitHistoryFilter();
        selectGitCommit(hash);
        return showGitCommitInHistory(hash);
    }

    /* ---- One tag ---- */

    // For the menu of a commit that has it.
    function gitTagItems(name) {
        const reason = gitBlockedReason();
        const push = gitRemoteNames().length > 0;
        return [
            { label: tr('codeStudio.gitTagPush', 'Push'), icon: 'push', disabled: !!reason || !push, reason: reason || (push ? '' : tr('codeStudio.gitNoRemote', 'This repository has no remote.')), run: () => pushGitTag(name) },
            { label: tr('codeStudio.gitTagCopy', 'Copy name'), icon: 'copy', run: () => copyTextToClipboard(name) },
            { label: tr('codeStudio.gitTagDelete', 'Delete tag'), icon: 'trash', danger: true, disabled: !!reason, reason, run: () => deleteGitTag(name) }
        ];
    }

    // Asks for the name, and for a message that makes it an annotated tag. What the server refuses is said in the dialog.
    async function createGitTag(commit) {
        const target = state;
        const review = target.gitReview;
        if (gitBlockedReason()) return false;
        const about = `${commit.hash.slice(0, 7)} ${commit.subject || ''}`.trim();
        const created = await openStudioDialog({
            tag: 'form', className: 'cs-ask cs-git-dialog is-small', cancelValue: '',
            markup: `<h2 class="cs-ask-title" data-dialog-title>${esc(tr('codeStudio.gitTagCreate', 'Create a tag'))}</h2><p data-dialog-text dir="auto">${signHTML(about)}</p>
                <label>${esc(tr('codeStudio.gitTagName', 'Name'))}<input name="tag" placeholder="v1.0.0" maxlength="200" autocomplete="off" spellcheck="false" required></label>
                <label>${esc(tr('codeStudio.gitTagMessage', 'Message (optional)'))}<input name="message" maxlength="1000" autocomplete="off"></label>
                <div class="cs-git-dialog-error" role="alert" hidden></div>
                <div class="cs-modal-actions"><button type="button" class="cs-btn" data-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                    <button type="submit" class="cs-btn is-primary">${csIcon('tag', 14)}<span>${esc(tr('codeStudio.gitTagCreateShort', 'Create tag'))}</span></button></div>`,
            wire(form, close) {
                const error = form.querySelector('[role="alert"]');
                const name = form.elements.tag;
                const say = text => {
                    error.hidden = !text;
                    setText(error, text || '');
                };
                let busy = false;
                form.addEventListener('submit', async event => {
                    event.preventDefault();
                    const wanted = name.value.trim().replace(/\s+/g, '-');
                    if (busy || !wanted || !gitOwnerLive(target, review)) return;
                    busy = true;
                    say('');
                    let failure = null;
                    const done = await runWithInstance(target, () => gitMutation(tr('codeStudio.gitTagCreating', 'Creating the tag'),
                        () => requestsOf(target)(() => apiClient.gitTag({ action: 'create', name: wanted, hash: commit.hash, message: form.elements.message.value.trim() })).catch(err => { failure = err; })));
                    busy = false;
                    if (done && !failure) close(wanted);
                    else if (form.isConnected) {
                        say(runWithInstance(target, () => (failure ? errorText(failure) : gitBlockedReason() || tr('codeStudio.gitStepFailed', 'Git could not do that'))));
                        name.focus();
                    }
                });
                form.querySelector('[data-cancel]').addEventListener('click', () => close(''));
                return name;
            }
        });
        if (!created || !gitOwnerLive(target, review)) return false;
        runWithInstance(target, () => {
            const push = gitRemoteNames().length > 0;
            showNotice({
                tone: 'success', text: tr('codeStudio.gitTagCreated', 'Tag {{name}} created', { name: created }), detail: push ? tr('codeStudio.gitTagHereOnly', 'It is only here until you push it.') : '',
                actions: push ? [{ id: 'push', icon: 'push', label: tr('codeStudio.gitTagPush', 'Push'), run: () => pushGitTag(created) }] : []
            });
        });
        return true;
    }

    // view: the dialog that asked, which then shows what went wrong.
    async function changeGitTag(label, body, view) {
        const target = state;
        const send = () => requestsOf(target)(() => apiClient.gitTag(body));
        return view ? !!await view.change(label, send) : gitMutation(label, send);
    }

    async function deleteGitTag(name, view) {
        const target = state;
        const review = target.gitReview;
        const text = tr('codeStudio.gitTagDeleteAsk', 'Delete the tag {{name}} here? On the server it stays, if it was pushed.', { name });
        if (!await confirmValue(text, { confirmLabel: tr('codeStudio.gitTagDelete', 'Delete tag') }) || !gitOwnerLive(target, review)) return false;
        const done = await runWithInstance(target, () => changeGitTag(tr('codeStudio.gitTagDeleting', 'Deleting the tag'), { action: 'delete', name }, view));
        if (done) runWithInstance(target, () => flashStatus(tr('codeStudio.gitTagDeleted', 'Tag {{name}} deleted', { name }), 4000));
        return done;
    }

    // To the remote the other commands mean as well.
    async function pushGitTag(name, view) {
        const target = state;
        const review = target.gitReview;
        const plan = gitSyncPlan();
        const remote = plan.remote || gitRemoteNames()[0];
        const reason = !remote ? tr('codeStudio.gitNoRemote', 'This repository has no remote.') : plan.blocked ? gitPushReason() : '';
        if (reason) {
            if (view) view.say(reason);
            else flashStatus(reason, 5000);
            return false;
        }
        const text = tr('codeStudio.gitTagPushAsk', 'Push the tag {{name}} to {{remote}}?', { name, remote });
        if (!await confirmValue(text, { confirmLabel: tr('codeStudio.gitTagPush', 'Push'), confirmIcon: 'check' }) || !gitOwnerLive(target, review)) return false;
        const done = await runWithInstance(target, () => changeGitTag(tr('codeStudio.gitTagPushing', 'Pushing the tag'), { action: 'push', name, remote }, view));
        if (!done) return false;
        const said = tr('codeStudio.gitTagPushed', 'Tag {{name}} is on {{remote}} now', { name, remote });
        if (view && view.box.isConnected) view.say(said, true);
        else runWithInstance(target, () => flashStatus(said, 4000));
        return true;
    }
