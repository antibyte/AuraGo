    // The message and the commit. The button always says what it will do, git-model.js decides it: commit what is staged, or all
    // files when nothing is staged, or end a merge. After the last file it goes on with what is next: push, pull or both.

    const GIT_PREFERENCES = 'aurago.codeStudio.git.v1';
    const GIT_PATHS_AT_ONCE = 50; // so many files go along with the request for the commit

    // { push: also push after every commit, all: commit all files without asking }
    function gitPreferences() {
        try {
            const stored = JSON.parse(localStorage.getItem(GIT_PREFERENCES));
            return stored && typeof stored === 'object' ? stored : {};
        } catch (_) {
            return {};
        }
    }

    function setGitPreference(name, value) {
        try { localStorage.setItem(GIT_PREFERENCES, JSON.stringify({ ...gitPreferences(), [name]: value })); } catch (_) {}
        renderGitCommit();
    }

    registerStudioCommands('git', [
        ['git-commit', () => tr('codeStudio.gitCommitCommand', 'Git: Commit'), { icon: 'commit', writes: true, why: gitWhy(gitCommitReason), when: () => gitCommitReady(), run: () => commitFromCommand(false) }],
        ['git-commit-push', () => tr('codeStudio.gitCommitPushCommand', 'Git: Commit and Push'), {
            icon: 'push', writes: true, why: gitWhy(() => (gitCommitReady() ? gitPushReason() : gitCommitReason())), when: () => gitCommitReady() && gitCanPush(), run: () => commitFromCommand(true)
        }]
    ]);

    function gitCommitReady() {
        return state.gitIsRepo === true && !['nothing', 'conflicts', 'terminal'].includes(gitCommitPlan().what);
    }

    function gitCommitReason() {
        return gitCommitButton(gitCommitPlan()).label;
    }

    function gitCommitPlan() { return GIT_MODEL.commitPlan(gitChangeGroups(), state.gitReview.operation); }

    // The mirror below the text shows the first line, the subject, in full colour and the rest quieter. It also gives the
    // field its height, so the message grows with every line.
    function gitCommitMarkup() {
        const more = tr('codeStudio.gitCommitMore', 'More ways to commit');
        const name = tr('codeStudio.identityName', 'Your name');
        const email = tr('codeStudio.identityEmail', 'Your email');
        return `<div class="cs-git-commit" data-git-commit-area>
                <div class="cs-git-message cs-scroll" data-git-message-box><div class="cs-git-mirror" aria-hidden="true"><span></span><span></span></div>
                    <textarea data-git-commit-msg rows="1" spellcheck="true" aria-label="${esc(tr('codeStudio.gitMessage', 'Commit message'))}" aria-keyshortcuts="Control+Enter Meta+Enter"></textarea></div>
                <div class="cs-git-amending" data-git-amending hidden>${csIcon('amend', 13)}<span></span><button type="button" class="cs-btn is-small is-ghost" data-git-amend-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button></div>
                <form class="cs-git-identity cs-card" data-git-identity hidden>
                    <p>${esc(tr('codeStudio.gitIdentityAsk', 'Who commits? Git writes this into every commit of this repository.'))}</p>
                    <input class="cs-field" name="name" placeholder="${esc(name)}" aria-label="${esc(name)}" autocomplete="name" maxlength="200" required data-git-write>
                    <input class="cs-field" name="email" type="email" placeholder="${esc(email)}" aria-label="${esc(email)}" autocomplete="email" maxlength="200" required data-git-write>
                    <button type="submit" class="cs-btn is-primary" data-git-write>${esc(tr('codeStudio.gitIdentityCommit', 'Save and commit'))}</button>
                </form>
                <div class="cs-git-commit-row">
                    <button type="button" class="cs-btn is-primary" data-git-commit data-git-write="next"><span></span></button>
                    <button type="button" class="cs-btn" data-git-commit-more data-git-write title="${esc(more)}" aria-label="${esc(more)}" aria-haspopup="menu">${csIcon('chevron-down', 12)}</button>
                    <span data-git-propose hidden></span>
                </div>
                <div data-git-proposal hidden></div>
            </div>`;
    }

    function wireGitCommit(host) {
        const box = host.querySelector('[data-git-commit-msg]');
        box.addEventListener('input', bind(() => {
            state.gitCommitMessage = box.value;
            followCommitDraft();
            box.removeAttribute('aria-invalid');
            drawGitMessage(box);
        }));
        box.addEventListener('keydown', bind(event => {
            if (event.isComposing) return;
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                event.stopPropagation();
                commitGitChanges();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                focusEditor();
            }
        }));
        host.querySelector('[data-git-message-box]').addEventListener('mousedown', event => {
            // The frame around the text belongs to the field.
            if (event.target !== box && event.offsetX < event.currentTarget.clientWidth) {
                event.preventDefault();
                box.focus();
            }
        });
        host.querySelector('[data-git-amend-cancel]').addEventListener('click', bind(cancelGitAmend));
        const form = host.querySelector('[data-git-identity]');
        form.addEventListener('input', bind(() => {
            state.gitIdentityName = form.elements.name.value;
            state.gitIdentityEmail = form.elements.email.value;
        }));
        form.addEventListener('submit', bind(event => {
            event.preventDefault();
            saveGitIdentity(form.elements.name.value.trim(), form.elements.email.value.trim());
        }));
        form.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            state.gitIdentityPrompt = false;
            renderGitCommit();
            box.focus();
        }));
        host.querySelector('[data-git-commit]').addEventListener('click', bind(event => {
            if (gitAmending() || !gitNextSync()) commitGitChanges();
            // The second click of a double click was meant for the commit, not for the push that has taken its place.
            else if (event.detail < 2) synchronizeGit();
        }));
        const more = host.querySelector('[data-git-commit-more]');
        more.addEventListener('click', bind(() => openMenu(more, gitCommitItems, { placement: 'bottom-end', label: more.title })));
    }

    function drawGitMessage(box) {
        const [subject, rest] = box.parentElement.querySelectorAll('.cs-git-mirror > span');
        const end = box.value.indexOf('\n');
        writeText(subject, end < 0 ? box.value : box.value.slice(0, end));
        // A line break at the end needs something behind it to take up a line.
        writeText(rest, end < 0 ? '\u200b' : box.value.slice(end) + '\u200b');
    }

    function gitFinishLabel(operation) {
        return operation === 'cherry-pick' ? tr('codeStudio.gitFinishPick', 'Finish cherry-pick')
            : operation === 'revert' ? tr('codeStudio.gitFinishRevert', 'Finish revert') : tr('codeStudio.gitFinishMerge', 'Finish merge');
    }

    // The words of the button when there is nothing to commit, but something to push or to pull. '' otherwise.
    function gitNextSync() {
        const plan = gitSyncPlan();
        if (gitCommitPlan().what !== 'nothing' || plan.blocked || !(plan.push || plan.pull)) return '';
        if (plan.kind === 'publish') return tr('codeStudio.gitPublishBranch', 'Publish branch');
        if (plan.push && plan.pull) return `${tr('codeStudio.gitSync', 'Sync')} ↑${plan.ahead} ↓${plan.behind}`;
        if (plan.push) return plan.ahead === 1 ? tr('codeStudio.gitPushOne', 'Push 1 commit') : tr('codeStudio.gitPushMany', 'Push {{count}} commits', { count: plan.ahead });
        return plan.behind === 1 ? tr('codeStudio.gitPullOne', 'Pull 1 commit') : tr('codeStudio.gitPullMany', 'Pull {{count}} commits', { count: plan.behind });
    }

    // { label, short, blocked } of the button. short: where the full words do not fit, they are the title.
    function gitCommitButton(plan, push) {
        const one = plan.count === 1;
        const count = { count: plan.count };
        switch (plan.what) {
        case 'conflicts': return { label: tr('codeStudio.gitConflictsFirst', 'Resolve the conflicts first'), blocked: tr('codeStudio.gitConflictsLeft', 'Files in conflict: {{count}}', count) };
        case 'nothing': return { label: tr('codeStudio.gitNothing', 'Nothing to commit'), blocked: tr('codeStudio.gitClean', 'Everything is committed.') };
        case 'terminal': return { label: tr('codeStudio.gitFinishTerminal', 'Finish it in the terminal'), blocked: gitOperationTexts(state.gitReview.operation).waits };
        case 'continue': return { label: tr('codeStudio.gitContinueRebase', 'Continue rebase') };
        case 'finish': return { label: gitFinishLabel(state.gitReview.operation) };
        case 'staged':
            if (push) return { label: one ? tr('codeStudio.gitCommitPushOne', 'Commit 1 file and push') : tr('codeStudio.gitCommitPushMany', 'Commit {{count}} files and push', count), short: tr('codeStudio.gitCommitPushShort', 'Commit and push') };
            return { label: one ? tr('codeStudio.gitCommitOne', 'Commit 1 file') : tr('codeStudio.gitCommitMany', 'Commit {{count}} files', count), short: plan.count > 999 ? tr('codeStudio.gitCommitManyShort', 'Commit {{count}}', count) : '' };
        default:
            if (push) return { label: one ? tr('codeStudio.gitCommitPushOne', 'Commit 1 file and push') : tr('codeStudio.gitCommitPushAll', 'Commit all {{count}} files and push', count), short: tr('codeStudio.gitCommitPushShort', 'Commit and push') };
            return { label: one ? tr('codeStudio.gitCommitOne', 'Commit 1 file') : tr('codeStudio.gitCommitAll', 'Commit all {{count}} files', count), short: one ? '' : tr('codeStudio.gitCommitAllShort', 'Commit all {{count}}', count) };
        }
    }

    function renderGitCommit() {
        const area = shellPart('[data-git-commit-area]');
        if (!area) return;
        const box = area.querySelector('[data-git-commit-msg]');
        const message = state.gitCommitMessage || '';
        if (box.value !== message) box.value = message;
        drawGitMessage(box);
        const placeholder = state.gitBranch ? tr('codeStudio.gitMessageFor', 'Message for {{branch}}', { branch: state.gitBranch }) : box.getAttribute('aria-label');
        // Without a keyboard the shortcut would only take the room of the branch.
        setAttribute(box, 'placeholder', placeholder + (matchMedia('(hover: none) and (pointer: coarse)').matches ? '' : ` (${shortcutText('Ctrl+Enter')})`));
        box.readOnly = !canWrite();
        const plan = gitCommitPlan();
        // A rebase goes on with the messages its commits already have, and the banner has its button.
        area.hidden = state.gitReview.operation === 'rebase' && !state.gitIdentityPrompt;
        const amend = gitAmending();
        const next = amend ? '' : gitNextSync();
        const { label, short, blocked } = amend ? gitAmendButton() : next ? { label: next } : gitCommitButton(plan, gitPreferences().push && gitCanPush());
        const amending = area.querySelector('[data-git-amending]');
        amending.hidden = !amend;
        if (amend) setText(amending.querySelector('span'), tr('codeStudio.gitAmendingNote', 'Amending {{hash}}', { hash: amend.head.slice(0, 7) }));
        const button = area.querySelector('[data-git-commit]');
        setText(button.querySelector('span'), short || label);
        if (button.dataset.gitTitle !== label) button.dataset.gitTitle = label;
        setAttribute(button, 'data-git-blocked', blocked);
        const more = area.querySelector('[data-git-commit-more]');
        // With nothing to commit, the last commit can still be corrected.
        more.hidden = plan.what === 'conflicts' || !state.gitLog.length && plan.what === 'nothing';
        setAttribute(more, 'data-git-blocked', plan.what === 'nothing' ? null : blocked);
        const form = area.querySelector('[data-git-identity]');
        form.hidden = !state.gitIdentityPrompt;
        area.querySelector('.cs-git-commit-row').hidden = !form.hidden; // the form has the button that commits
        setText(form.querySelector('button'), state.gitReview.identityThen ? tr('codeStudio.gitSaveAndGo', 'Save and continue') : tr('codeStudio.gitIdentityCommit', 'Save and commit'));
        drawCommitProposal(area.querySelector('[data-git-propose]'), area.querySelector('[data-git-proposal]'));
        if (!form.hidden && !form.contains(document.activeElement)) {
            form.elements.name.value = state.gitIdentityName || '';
            form.elements.email.value = state.gitIdentityEmail || '';
        }
        updateGitControls();
    }

    function gitCommitItems() {
        const plan = gitCommitPlan();
        const preferences = gitPreferences();
        const push = gitCanPush();
        const correct = gitMenu(['git-amend', 'git-undo-commit']);
        if (gitAmending()) {
            const all = plan.what === 'all' || (plan.what === 'staged' && gitChangeGroups().changes.length > 0);
            return [
                { label: gitAmendButton().label, icon: 'amend', run: () => commitGitAmend() },
                all && { label: tr('codeStudio.gitAmendAll', 'Amend with all changed files'), icon: 'stage', run: () => commitGitAmend({ addAll: true }) },
                { type: 'separator' }, { label: tr('codeStudio.gitAmendStop', 'Do not amend'), icon: 'close', run: cancelGitAmend }
            ].filter(Boolean);
        }
        if (plan.what === 'nothing') return correct;
        return [
            { label: gitCommitButton(plan, false).label, icon: 'commit', run: () => commitGitChanges({ push: false }) },
            { label: gitCommitButton(plan, true).label, icon: 'push', disabled: !push, reason: gitPushReason(), hidden: ['finish', 'continue'].includes(plan.what), run: () => commitGitChanges({ push: true }) },
            { type: 'separator' }, ...correct, { type: 'separator' },
            { label: tr('codeStudio.gitAlwaysPush', 'Always push after a commit'), type: 'checkbox', checked: !!preferences.push, keepOpen: true, run: () => setGitPreference('push', !preferences.push) },
            { label: tr('codeStudio.gitAllUnasked', 'Commit all files without asking'), type: 'checkbox', checked: !!preferences.all, keepOpen: true, run: () => setGitPreference('all', !preferences.all) }
        ];
    }

    // From the palette: the view opens, so that a missing message has a place to be typed.
    function commitFromCommand(push) {
        showView('git');
        return commitGitChanges({ push });
    }

    function askGitMessage() {
        const box = shellPart('[data-git-commit-msg]');
        if (!box || !gitViewIsVisible()) return;
        box.setAttribute('aria-invalid', 'true');
        box.focus();
        flashStatus(tr('codeStudio.gitMessageMissing', 'Write a commit message first.'), 5000);
    }

    async function commitGitChanges({ push = !!gitPreferences().push, asIs = false } = {}) {
        if (state.gitReview.moving) return gitWhenFree(() => commitGitChanges({ push, asIs }));
        const target = state;
        const review = target.gitReview;
        if (!target.gitIsRepo || gitBlockedReason()) return undefined;
        if (gitAmending()) return commitGitAmend();
        const plan = gitCommitPlan();
        if (['conflicts', 'nothing', 'terminal'].includes(plan.what)) {
            flashStatus(gitCommitButton(plan).label, 4000);
            return undefined;
        }
        if (plan.what === 'continue' || (plan.what === 'finish' && !OPERATION.ownMessage(target.gitCommitMessage, review.prepared))) return continueGitOperation({ asIs });
        const draft = target.gitCommitMessage || '';
        if (!draft.trim()) {
            askGitMessage();
            return undefined;
        }
        const again = () => commitGitChanges({ push, asIs });
        const place = gitPlace(['branch']);
        const course = plan.what === 'finish' ? gitCourseHere() : null;
        const { hash: head = '' } = target.gitLog[0] || {};
        let files = null; // which ones go into it, when they are not staged yet
        if (plan.what === 'all') {
            if (gitNeedsSave(null, again)) return undefined;
            files = await agreeOnGitFiles(plan, place, again);
            if (!files || !gitOwnerLive(target, review)) return undefined;
            if (target.gitCommitMessage !== draft) {
                runWithInstance(target, () => sayNothingChanged(tr('codeStudio.gitMessageMoved', 'The message is another one now than at the time of the question.'), again));
                return undefined;
            }
        }
        // Only one accepted commit is pushed, never what was there before a failure.
        const done = await runWithInstance(target, () => gitMutation(tr('codeStudio.gitCommitting', 'Committing'), () => sendGitCommit(draft.trim(), files, { branch: place.branch, asIs }), result => {
            flashStatus(tr('codeStudio.committed', 'Committed') + ' · ' + String(result.hash || '').slice(0, 7), 4000);
            if (files && files.fresh.length + files.gone.length) sayGitFilesLeft(files);
            // What was typed while Git worked belongs to the next commit.
            if (state.gitCommitMessage === draft) state.gitCommitMessage = '';
            followCommitDraft();
            state.gitIdentityPrompt = false;
        }, {
            place, again: () => commitGitChanges({ push }), asIs: () => commitGitChanges({ push, asIs: true }),
            // A new commit on top of the one from before.
            landed: () => {
                const [last, below] = state.gitLog;
                return last && last.hash !== head && state.gitBranch === place.branch && (plan.what === 'finish' || (below ? below.hash : '') === head) ? { hash: last.hash } : null;
            }
        }));
        if (!gitOwnerLive(target, review)) return done;
        if (done && plan.what === 'finish') await runWithInstance(target, () => goOnAfterGitCommit(course));
        else if (done && push) await runWithInstance(target, () => (gitCanPush() ? synchronizeGit({ only: 'push' }) : undefined));
        else if (!done && target.gitIdentityPrompt) {
            review.identityThen = null;
            review.identityPush = push;
            runWithInstance(target, () => {
                renderGitCommit();
                focusGitIdentity();
            });
        }
        return done;
    }

    // Nothing is staged, so all changed files are meant: those that the button has counted and the question names. Resolves with
    // { paths, fresh, gone } after one more look, or with null. fresh came since and stays as it is, gone has no changes any more.
    async function agreeOnGitFiles(plan, place, again) {
        const { window: target, repository: review } = place;
        const asked = gitCommitPaths(target.gitChanges);
        if (!gitPreferences().all && !await askForGit(place, () => confirmAllFiles(plan), { again })) return null;
        if (!gitOwnerLive(target, review)) return null;
        let now;
        try {
            now = await requestsOf(target)(() => apiClient.gitStatus(target.gitRepository));
        } catch (err) {
            if (gitOwnerLive(target, review)) runWithInstance(target, () => showGitError(err, { again }));
            return null;
        }
        if (!gitOwnerLive(target, review)) return null;
        return runWithInstance(target, () => {
            if ((now.branch || '') !== place.branch) {
                showGitStatus(now, null, review.running);
                tellGitMoved(place, again);
                return null;
            }
            const { staged, conflicts } = GIT_MODEL.changeGroups(now.changes || []);
            const { still: paths, fresh, gone } = PLACE.listSince(asked, gitCommitPaths(now.changes || []));
            // Somebody has begun to stage meanwhile, or nothing is left: that is another commit than the one that was meant.
            if (paths.length && !conflicts.length && !staged.some(change => !asked.includes(change.path))) return { paths, fresh, gone };
            showGitStatus(now, null, review.running);
            sayNothingChanged(tr('codeStudio.gitListMoved', 'The list of changes is another one now than at the time of the question.'), paths.length ? again : null);
            return null;
        });
    }

    // A rename is only whole with both names.
    function gitCommitPaths(changes) {
        return changes.flatMap(change => {
            const { path, original } = GIT_MODEL.normalizeChange(change);
            return original ? [path, original] : [path];
        });
    }

    // The server checks the branch before it stages a file. It stages them one by one, which takes long for many: those go into
    // the index beforehand in one step, and out of it again when the commit is refused for its branch.
    async function sendGitCommit(message, files, options) {
        if (!files || files.paths.length <= GIT_PATHS_AT_ONCE) return apiClient.gitCommit(message, { ...options, paths: files ? files.paths : [] });
        const ask = gitSteps();
        await ask(() => gitPathRequests(files.paths, apiClient.gitStage));
        try {
            return await ask(() => apiClient.gitCommit(message, options));
        } catch (err) {
            if (err.code === 'git_branch_changed') await ask(() => gitPathRequests(files.paths, apiClient.gitUnstage));
            throw err;
        }
    }

    function sayGitFilesLeft({ fresh, gone }) {
        showNotice({
            tone: 'success', text: tr('codeStudio.committed', 'Committed'), detail: [
                fresh.length && countedText('codeStudio.gitFilesFresh', ['1 file has changed since the question. It is not in the commit: {{names}}.', '', '{{count}} files have changed since the question. They are not in the commit: {{names}}.'], fresh.length, 0, { names: fileNames(fresh) }),
                gone.length && countedText('codeStudio.gitFilesGone', ['1 file had no changes any more: {{names}}.', '', '{{count}} files had no changes any more: {{names}}.'], gone.length, 0, { names: fileNames(gone) })
            ].filter(Boolean).join(' ')
        });
    }

    function confirmAllFiles(plan) {
        const text = plan.count === 1 ? tr('codeStudio.gitAllAskOne', 'Nothing is staged. Commit the one changed file?')
            : tr('codeStudio.gitAllAsk', 'Nothing is staged. Commit all {{count}} files?', { count: plan.count });
        const fresh = plan.untracked && plan.untracked < plan.count ? ' ' + (plan.untracked === 1 ? tr('codeStudio.gitAllNewOne', 'One of them is new.') : tr('codeStudio.gitAllNew', '{{count}} of them are new.', { count: plan.untracked })) : '';
        return confirmValue(text + fresh, { confirmLabel: gitCommitButton(plan, false).label, confirmIcon: 'check' });
    }

    /* ---- Who commits ---- */

    function askGitIdentity() {
        state.gitIdentityPrompt = true;
        showView('git');
        renderGitCommit();
    }

    // Once the refused commit has ended; until then the fields are locked.
    function focusGitIdentity() {
        const form = shellPart('[data-git-identity]');
        if (form && !form.hidden) form.elements[form.elements.name.value ? 'email' : 'name'].focus();
    }

    async function saveGitIdentity(name, email) {
        const target = state;
        const review = target.gitReview;
        if (!name || !email) return;
        const saved = await gitMutation(tr('codeStudio.saveIdentity', 'Save identity'), () => apiClient.gitIdentity(name, email), () => {
            state.gitIdentityPrompt = false;
            const box = shellPart('[data-git-commit-msg]');
            if (box) box.focus(); // the form with the focus goes
        });
        if (!saved || !gitOwnerLive(target, review)) return;
        // What was refused for want of a name goes on now.
        const { identityThen } = review;
        review.identityThen = null;
        await runWithInstance(target, identityThen || (() => commitGitChanges({ push: !!review.identityPush })));
    }
