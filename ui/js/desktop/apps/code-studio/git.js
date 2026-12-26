    // Source control: the view in the left dock. This part builds it, shows what stands in the way (no Git, no repository, an
    // open merge, a failed step) with the way out, and locks what cannot be done. The rest:
    //   git-model.js       rules without DOM          git-repository.js  state, refresh, several repositories, one change at a time
    //   git-commit.js      message and commit         git-amend.js       correct or undo the last commit
    //   git-changes.js     lists of files             git-actions.js     stage, discard, resolve
    //   git-sync.js        fetch, pull, push, publish git-branches.js    branch menu
    //   git-remotes.js     dialog of the remotes      git-tags.js        tags, their dialog
    //   git-stash.js       changes put aside          git-operations.js  merge and rebase that wait
    //   git-patch.js       patches of several files   git-history.js     bottom view with the commits
    //   git-commit-tab.js  tab of a commit            git-tree.js        marks in the file tree
    //   git-blame.js       authors beside the lines   diff-open.js       the changes of a file, see diff-editor.js
    //   git-programs.js    programs that a repository brings along

    const GIT_STATUS_AGE = 3000;

    registerView({
        id: 'git', dock: 'left', order: 30, icon: 'git', shortcut: 'Ctrl+Shift+G',
        title: () => tr('codeStudio.gitPanel', 'Source control'),
        heading: () => tr('codeStudio.gitPanel', 'Source control'),
        badge: () => (state.gitIsRepo ? state.gitChanges.length : 0),
        mount(host) {
            buildGitView(host);
            renderGitPanel();
            gitViewOpened();
            return {
                update() {
                    renderGitPanel();
                    gitViewOpened();
                },
                focus: focusGitView,
                actions: gitViewActions,
                dispose: disposeGitLists
            };
        }
    });

    registerStudioCommands('git', [
        ['git-refresh', () => tr('codeStudio.gitRefresh', 'Git: Refresh'), {
            icon: 'refresh', why: gitWhy(() => tr('codeStudio.gitStillReading', 'The repository is still being read')), when: () => state.gitIsRepo !== null || !!state.gitReview.error, run: () => refreshGitView()
        }]
    ]);

    function toggleGitPanel() { toggleView('git'); }

    function gitViewIsVisible(instance = state) { return runWithInstance(instance, () => viewIsVisible('git')); }

    function buildGitView(host) {
        host.classList.add('cs-git');
        host.dataset.gitPanel = '';
        host.innerHTML = `<div class="cs-git-progress" aria-hidden="true" data-git-bar hidden></div><span class="cs-sr" role="status" data-git-progress></span>
            <div data-git-repository-place></div>
            <div class="cs-git-main cs-scroll" data-git-main hidden>
                <div class="cs-git-top">
                    <div class="cs-git-notes" data-git-notes></div>
                    ${gitCommitMarkup()}
                    ${gitFilterMarkup()}
                </div>
                <div class="cs-git-lists cs-scroll" data-git-lists></div>
            </div>
            <div class="cs-git-page" data-git-page></div>`;
        wireGitCommit(host);
        watchGitPrograms(host);
        wireGitFilter(host);
        buildGitLists(host.querySelector('[data-git-lists]'));
        buildPullRequestSection(host.querySelector('[data-git-lists]'));
        // So is the moment in which somebody turns to the view.
        const look = bind(() => { if (Date.now() - state.gitReview.read > GIT_STATUS_AGE) scheduleGitRefresh(); });
        host.addEventListener('pointerenter', look);
        host.addEventListener('focusin', event => { if (!host.contains(event.relatedTarget)) look(); });
    }

    // Opening the view is a good moment to look again: the terminal and other programs change repositories too.
    function gitViewOpened() {
        const { found } = state.gitReview;
        if (found.loaded && Date.now() - found.loaded > GIT_REPOSITORIES_AGE) found.loaded = 0;
        state.gitReview.stashesOld = true;
        refreshGitStatus();
    }

    function refreshGitView() {
        Object.assign(state.gitReview.found, { loaded: 0, tried: 0 });
        state.gitReview.stashesOld = true;
        return refreshGitStatus();
    }

    function focusGitView() {
        const host = viewHost('git');
        // A key that is pressed twice must not allow programs.
        const page = host.querySelector('[data-git-page] button:not(:disabled, [data-git-do="programs-yes"])');
        const message = host.querySelector('[data-git-commit-msg]');
        if (page) page.focus();
        else if (message.offsetParent) message.focus();
        else {
            host.tabIndex = -1;
            host.focus({ preventScroll: true });
        }
    }

    /* ---- Head of the view ---- */

    function gitViewActions() {
        const usable = state.gitIsRepo === true;
        const menu = tr('codeStudio.gitMoreCommands', 'More Git commands');
        return [
            usable && gitSyncAction(),
            { id: 'git-more', icon: 'more', title: menu, disabled: !usable && !state.gitReview.error, run: button => openMenu(button, gitMoreItems, { placement: 'bottom-end', label: menu }) }
        ].filter(Boolean);
    }

    // In the palette the names begin with "Git: ". Here everything is about Git.
    function gitMenu(ids) {
        return commandMenu(ids).map(item => (item.label ? { ...item, label: item.label.replace(/^Git: /, '') } : item));
    }

    function gitMoreItems() {
        if (!state.gitIsRepo) return gitMenu(['git-refresh']);
        return [
            ...gitMenu(['git-fetch', 'git-pull', 'git-push']), ...gitRemoteItems(), { type: 'separator' },
            ...gitMenu(['git-switch-branch', 'git-new-branch', 'git-tags', 'git-remotes']), { type: 'separator' },
            ...(gitOperationWaits() ? gitMenu(['git-continue', 'git-skip', 'git-abort']) : gitMenu(['git-merge', 'git-rebase', 'git-cherry-pick', 'git-revert'])), { type: 'separator' },
            ...gitMenu(['git-stage-all', 'git-unstage-all', 'git-stash', 'git-stash-named']), { type: 'separator' },
            ...gitMenu(['git-amend', 'git-undo-commit']), ...gitReviewItems(), { type: 'separator' },
            ...gitMenu(['git-history', 'git-filter', ...(state.gitReview.programs.count ? ['git-programs'] : []), 'git-refresh'])
        ];
    }

    /* ---- What the view shows ---- */

    function renderGitPanel() {
        const host = viewHost('git');
        if (!host || !host.querySelector('[data-git-main]')) return;
        const page = gitStatePage();
        const main = host.querySelector('[data-git-main]');
        const had = document.activeElement;
        const place = host.querySelector('[data-git-page]');
        const inside = place.contains(had);
        main.hidden = !!page;
        drawGitPart(place, page);
        const lost = inside ? !place.contains(document.activeElement) : !!page && main.contains(had);
        renderGitRepositoryPicker(host.querySelector('[data-git-repository-place]')); // Also above a page: another repository may be fine.
        if (!page) {
            renderGitNotes();
            renderGitCommit();
            drawPullRequestSection(host.querySelector('[data-git-pull-request]'));
            renderGitLists();
        }
        updateGitControls();
        noteGitPrograms();
        if (lost) focusGitView();
    }

    // { icon, title, hint, actions } for a state in which there is nothing to list, null otherwise.
    function gitStatePage() {
        const review = state.gitReview;
        const retry = { id: 'retry', icon: 'refresh', label: tr('codeStudio.tryAgain', 'Try again'), run: refreshGitView };
        const terminal = gitTerminalAction();
        if (!workspaceHas('git')) {
            return {
                icon: 'git', attribute: 'data-ws-git-missing', title: tr('codeStudio.workspaceGitMissing', 'Git is not installed on {{host}}', { host: workspaceHostLabel() }),
                hint: tr('codeStudio.gitInstallRemote', 'Install it there, then connect again.'),
                actions: [terminal, { id: 'reconnect', icon: 'refresh', label: tr('codeStudio.workspaceReconnect', 'Reconnect'), primary: true, run: workspaceReconnect }]
            };
        }
        if (review.missing) {
            return {
                icon: 'git', title: tr('codeStudio.gitMissing', 'Git is not installed here'), hint: tr('codeStudio.gitInstallLocal', 'Install it in the terminal, then try again.'),
                actions: [terminal, { ...retry, primary: true }]
            };
        }
        if (review.shut === 'programs') return gitProgramsNote(true);
        if (review.shut) {
            // Cloning is only offered where it can be done.
            const clone = review.shut === 'bare' && commandAvailable('project-clone') && { id: 'clone', icon: 'clone', label: commandLabel('project-clone'), primary: true, write: true, run: () => runCommand('project-clone') };
            return {
                icon: 'git', attribute: `data-git-${review.shut}`, title: gitShutTitle(), hint: review.error,
                actions: clone ? [terminal, clone] : [{ ...terminal, primary: true }]
            };
        }
        if (state.gitIsRepo) return null;
        if (review.error) return { icon: 'error', title: tr('codeStudio.gitFailed', 'The repository could not be read'), hint: review.error, alert: true, actions: [terminal, { ...retry, primary: true }] };
        if (state.gitIsRepo === null) return { waiting: tr('codeStudio.gitReading', 'Reading the repository…') };
        const { found } = review;
        if (found.error) return {
            icon: 'error', attribute: 'data-git-list-failed', title: gitNoneText(), alert: true, actions: [terminal, { ...retry, primary: true }],
            hint: `${errorText(found.error)} ${tr('codeStudio.gitListFailedHint', 'So it is not known whether there is one in a folder below.')}`
        };
        return {
            icon: 'git', title: gitNoneText(),
            hint: tr('codeStudio.gitNoneHint', 'With Git you can go back to every version you commit.'),
            actions: [{ id: 'init', icon: 'plus', label: tr('codeStudio.gitCreate', 'Create repository'), primary: true, write: true, attribute: 'data-git-init', run: initGitRepository }]
        };
    }

    function gitShutTitle() {
        return {
            bare: tr('codeStudio.gitBareTitle', 'A repository without files'), elsewhere: tr('codeStudio.gitElsewhereTitle', 'Files in another folder'), programs: gitProgramsState(state.gitReview.programs.answer)
        }[state.gitReview.shut];
    }

    function initGitRepository() {
        return gitMutation(tr('codeStudio.gitCreate', 'Create repository'), () => apiClient.gitInit(), () => {
            Object.assign(state.gitReview.found, { loaded: 0, tried: 0 });
            flashStatus(tr('codeStudio.gitCreated', 'Repository created'), 4000);
        });
    }

    /* ---- Messages above the lists ---- */

    // note: { tone, text, detail, output, files, actions: [{ id, label, icon, write, run }] }, files as in git-note-files.js,
    // write as data-git-write in updateGitControls(). One at a time; the next change or the close button takes it away. While the
    // view is out of sight the same words come as a notice, which leads to the files.
    // branch: it was written for this one. When the terminal checks out another one, its buttons would mean that one.
    // Others have place: which repository, programs and after: text below them, quiet: only a line with title, closes and close().
    function showGitNote(note) {
        state.gitReview.note = { ...note, branch: state.gitBranch };
        if (gitViewIsVisible() && state.gitIsRepo) {
            renderGitNotes();
            return;
        }
        const place = gitPlace(['branch']);
        const files = note.files && { id: 'files', icon: 'files', label: tr('codeStudio.gitShowFiles', 'Show the files'), run: () => showView('git', { focus: true }) };
        showNotice({ text: note.text, detail: note.detail || note.output, tone: note.tone, actions: [files, ...(note.actions || []).map(action => ({ ...action, run: whileGitStays(place, action.run) }))].filter(Boolean), stays: note.tone === 'danger' || !!files });
    }

    function hideGitNote() {
        if (!state.gitReview.note) return;
        state.gitReview.note = null;
        renderGitNotes();
    }

    function renderGitNotes() {
        const place = shellPart('[data-git-notes]');
        if (!place) return;
        const review = state.gitReview;
        const notes = [
            review.error && {
                id: 'old', tone: 'warning', text: tr('codeStudio.gitOld', 'This list may be out of date'), detail: review.error,
                actions: [{ id: 'retry', icon: 'refresh', label: tr('codeStudio.tryAgain', 'Try again'), run: refreshGitView }]
            },
            // Without the list the repository that is shown is fine, but nobody knows of the others.
            !review.error && review.found.error && {
                id: 'list', tone: 'warning', text: gitNoneText(), detail: errorText(review.found.error),
                actions: [{ id: 'retry-list', icon: 'refresh', label: tr('codeStudio.tryAgain', 'Try again'), run: refreshGitView }]
            },
            gitOperationNote(),
            review.note && { ...review.note, id: 'note', closes: true },
            gitProgramsNote()
        ].filter(Boolean);
        const focused = place.contains(document.activeElement);
        syncChildren(place, notes.map(note => ({ key: note.id, note })), ({ note }) => {
            const card = document.createElement('div');
            card.className = `cs-git-note${note.quiet ? ' is-quiet' : ' cs-card'}`;
            if (note.attribute) card.setAttribute(note.attribute, '');
            card.setAttribute('role', note.tone === 'danger' ? 'alert' : 'status');
            return card;
        }, (card, { note }) => drawGitPart(card, note));
        place.closest('[data-git-main]').classList.toggle('has-notes', notes.length > 0);
        updateGitControls();
        noteGitPrograms();
        if (focused && !place.contains(document.activeElement)) focusGitView();
    }

    // Draws a page or a note, only when something in it is different: a refresh must not take the focus from its buttons.
    // card: a note that takes the place of the page.
    function drawGitPart(host, part) {
        const look = part ? JSON.stringify(part) : '';
        const old = host.csPart;
        host.csPart = { look, part };
        if (old && old.look === look) return;
        host.classList.toggle('is-card', !!part && !!part.card);
        if (!part) {
            host.replaceChildren();
            return;
        }
        if (part.waiting) {
            host.innerHTML = `<div class="cs-git-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span><span>${signHTML(part.waiting)}</span></div>`;
            return;
        }
        const page = host.hasAttribute('data-git-page') && !part.card;
        const actions = (part.actions || []).map((action, index) =>
            `<button type="button" class="cs-btn${page ? '' : ' is-small'}${action.primary ? ' is-primary' : ''}" data-git-step="${index}" ${action.attribute || `data-git-do="${esc(action.id)}"`}${action.write ? ` data-git-write="${action.write === true ? '' : action.write}"` : ''}${part.quiet ? ` aria-label="${esc(`${part.title} ${action.label}`)}"` : ''}>${action.icon ? csIcon(action.icon, 14) : ''}<span>${signHTML(action.label)}</span></button>`).join('');
        const after = (part.after || []).map(text => `<p class="cs-git-note-detail">${signHTML(text)}</p>`).join('');
        const close = tr('codeStudio.closeNotice', 'Close message');
        host.innerHTML = page
            ? `<div class="cs-empty"${part.alert ? ' role="alert"' : ''} ${part.attribute || ''}>${emptyPageParts(part.icon, part.title, part.hint, actions)}</div>`
            : `${part.card ? `<div class="cs-git-notes"><div class="cs-git-note cs-card" role="status" ${part.attribute}>` : ''}<div class="cs-git-note-head">${csIcon(part.icon || (part.tone === 'danger' ? 'error' : part.tone === 'warning' ? 'warning' : 'info'), 15)}<span class="cs-git-note-text"${part.title ? ` title="${esc(signName(part.title))}"` : ''}>${signHTML(part.text)}${part.place ? `<small class="cs-git-note-place">${csIcon('folder', 12)}<bdi>${signHTML(part.place)}</bdi></small>` : ''}</span>
                ${part.quiet ? actions : ''}${part.closes ? `<button type="button" class="cs-iconbtn is-small" data-git-note-close title="${esc(close)}" aria-label="${esc(close)}">${csIcon('close', 12)}</button>` : ''}</div>
                ${part.detail ? `<div class="cs-git-note-detail">${signHTML(part.detail)}</div>` : ''}${part.programs ? gitProgramsHTML(part.programs) : ''}${after}${part.files ? gitNoteFilesHTML(part.files) : ''}${part.output ? `<pre class="cs-git-note-output cs-scroll" tabindex="0">${markedHTML(part.output)}</pre>` : ''}
                ${actions && !part.quiet ? `<div class="cs-git-note-actions">${actions}</div>` : ''}${part.card ? '</div></div>' : ''}`;
        const head = host.querySelector('.cs-git-note-head > svg');
        if (head) setAttribute(head, 'data-cs-tone', part.tone || 'info');
        // The functions come from the last call, whose closures are the current ones.
        host.querySelectorAll('[data-git-step]').forEach(button => button.addEventListener('click', bind(() => host.csPart.part.actions[button.dataset.gitStep].run())));
        host.querySelectorAll('[data-git-note-file]').forEach(file => file.addEventListener('click', bind(() => host.csPart.part.files.list[file.dataset.gitNoteFile].run())));
        const button = host.querySelector('[data-git-note-close]');
        if (button) button.addEventListener('click', bind(() => {
            (host.csPart.part.close || hideGitNote)();
            if (!viewHost('git').contains(document.activeElement)) focusGitView();
        }));
    }

    // What went wrong and the next step. The complete answer of Git is in the output. again, asIs, givesUp: see gitMutation().
    function showGitError(err, { again, asIs, givesUp, stashes } = {}) {
        const code = GIT_MODEL.errorCode(err);
        if (GIT_SHUT[code]) {
            // The view shows this as long as it is so.
            flashStatus(errorText(err), 8000);
            scheduleGitRefresh();
            return;
        }
        if (code === 'git_identity_required') {
            askGitIdentity();
            return;
        }
        if (code === 'git_would_overwrite') {
            if (givesUp) showGitUnsafeFiles(err, again);
            else showGitBlockedFiles(err, again, stashes);
            return;
        }
        if (code === 'git_conflict_markers' && gitErrorFiles(err).count) {
            showGitMarkers(err, again, asIs);
            return;
        }
        if (code === 'git_programs_changed') {
            // The look at the end of the change brings the new ones, and the message about them says so.
            state.gitReview.programs.changed = true;
            return;
        }
        if (code === 'git_dirty' && state.gitReview.operation === 'rebase') {
            showGitUnstagedNote();
            return;
        }
        const message = errorText(err);
        if (!message) return;
        appendOutput(message, 'git');
        const terminal = gitTerminalAction();
        const lines = message.split('\n').filter(line => line.trim());
        const note = { tone: 'danger', text: lines[0], actions: [] };
        if (code === 'git_commit_failed') {
            note.text = tr('codeStudio.gitCommitRefused', 'The commit was refused');
            note.output = message;
        } else if (lines.length > 1) {
            note.text = tr('codeStudio.gitStepFailed', 'Git could not do that');
            note.output = message;
        }
        if (code === 'git_auth_failed') {
            note.text = tr('codeStudio.gitSignIn', 'The server does not accept the sign-in');
            note.detail = tr('codeStudio.gitSignInHint', 'Run "git fetch" once in the terminal and sign in there, or store a key.');
            note.actions = [terminal];
        } else if (code === 'git_sync_failed') {
            note.actions = [terminal];
        } else if (code === 'git_dirty') {
            note.tone = 'warning';
            note.actions = [gitStashAgain(again)];
        } else if (code === 'git_hook_refused' && err.message) {
            note.text = message;
            note.output = String(err.message).trim();
        } else if (code === 'git_history_incomplete') {
            note.tone = 'warning';
            note.actions = [{ id: 'unshallow', icon: 'fetch', label: tr('codeStudio.gitUnshallow', 'Get all commits'), write: true, run: fetchWholeGitHistory }];
        } else if (code === 'git_programs_blocked') {
            note.tone = 'warning';
            note.actions = [{ id: 'programs', icon: 'trust', label: tr('codeStudio.gitProgramsShow', 'Show the programs'), run: showGitPrograms }];
        } else if (code === 'git_operation_damaged') {
            note.tone = 'warning';
            note.actions = [terminal];
        } else if (code === 'git_diverged') {
            note.text = tr('codeStudio.gitNewer', 'The server has newer commits');
            note.detail = tr('codeStudio.gitNewerHint', 'Sync brings both sides together.');
            note.actions = [{ id: 'sync', icon: 'sync', label: tr('codeStudio.gitSync', 'Sync'), write: true, run: () => synchronizeGit() }];
        }
        showGitNote(note);
    }

    /* ---- Several repositories ---- */

    // From two repositories on the first line of the view names the one that is shown.
    function renderGitRepositoryPicker(place) {
        const { list } = state.gitReview.found;
        if (list.length < 2) {
            place.replaceChildren();
            return;
        }
        let button = place.firstElementChild;
        if (!button) {
            button = studioButton('cs-git-repository cs-field', () => openMenu(button, gitRepositoryItems, { matchWidth: true, label: tr('codeStudio.gitRepository', 'Repository') }));
            button.dataset.gitRepository = '';
            button.setAttribute('aria-haspopup', 'menu');
            button.innerHTML = `${csIcon('folder', 14)}<span class="cs-row-label"></span>${csIcon('chevron-down', 12)}`;
            place.append(button);
        }
        const name = gitRepositoryName(state.gitRepository);
        setText(button.querySelector('.cs-row-label'), name);
        setAttribute(button, 'title', state.gitRepository || name);
        setAttribute(button, 'aria-label', `${tr('codeStudio.gitRepository', 'Repository')}: ${name}`);
    }

    function gitRepositoryName(path) {
        return path ? baseName(path) : tr('codeStudio.gitRootRepository', 'Workspace folder');
    }

    function gitRepositoryItems() {
        const { list, shots } = state.gitReview.found;
        const names = list.map(item => gitRepositoryName(item.path));
        return list.map((item, index) => {
            const current = item.path === state.gitRepository;
            const shot = shots.get(item.path);
            const branch = current ? state.gitBranch : shot ? shot.branch : item.branch;
            // The folder is only worth a line when it tells more than the name.
            const twice = names.filter(name => name === names[index]).length > 1 || item.path.includes('/');
            return {
                label: names[index], hint: [branch || tr('codeStudio.gitDetached', 'Detached HEAD'), twice && item.path].filter(Boolean).join(' · '), type: 'radio', checked: current,
                disabled: !current && !!(state.gitReview.busy || state.gitReview.syncing), reason: state.gitReview.syncing || state.gitReview.busy, run: () => selectGitRepository(item.path)
            };
        });
    }

    /* ---- What can be used now ---- */

    // For a control with data-git-write whose title changes: updateGitControls() adds the reason to it.
    function setGitTitle(control, title) {
        if (control.dataset.gitTitle !== title) control.dataset.gitTitle = title;
        setAttribute(control, 'aria-label', title);
    }

    // Called by the core too, when the desktop becomes read-only or writable again.
    //   data-git-write    changes something: locked while a change runs, on a read-only desktop and with an old list; "old" goes
    //                     with an old list too
    //   data-git-blocked  the reason why this one cannot be used now, whatever else is going on
    function updateGitControls() {
        const root = studioRoot();
        if (!root) return;
        const lastingReason = gitLastingReason();
        const { busy, syncing, moving } = state.gitReview;
        const running = busy || syncing;
        root.querySelectorAll('[data-git-write]').forEach(control => {
            const own = control.hasAttribute('data-git-blocked');
            const lasting = control.dataset.gitWrite === 'old' && canWrite() ? '' : lastingReason;
            const reason = lasting || control.dataset.gitBlocked || '';
            if (control.dataset.gitTitle === undefined) control.dataset.gitTitle = control.title;
            // Locked for a moment only: such a control keeps its look, or the view would flicker with every step.
            const moment = !own && !lasting && !!running && !(moving && control.dataset.gitWrite === 'next');
            const locked = own || !!lasting || moment;
            control.toggleAttribute('data-git-moment', moment);
            // For the moment of a change the control with the focus only says that it is locked; a disabled one would lose it.
            const holds = locked && !!running && control === document.activeElement;
            if (control.disabled !== (locked && !holds)) control.disabled = locked && !holds;
            setAttribute(control, 'aria-disabled', holds);
            const title = locked && reason ? [control.dataset.gitTitle, reason].filter(Boolean).join('\n') : control.dataset.gitTitle;
            if (control.title !== title) control.title = title;
        });
        const bar = shellPart('[data-git-bar]');
        if (bar) {
            bar.hidden = !running;
            setText(shellPart('[data-git-progress]'), running);
        }
        state.openTabs.forEach(({ diff }) => { if (diff) refreshDiffActs(diff); });
        refreshHeads();
    }
