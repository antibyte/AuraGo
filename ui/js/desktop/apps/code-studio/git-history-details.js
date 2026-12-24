    // The chosen commit beside the list, or below it where there is little room: message, author, parents, files with numbers.
    // What the list knows stands there at once, the files come with the answer of the server.

    const GIT_COMMITS_KEPT = 20;     // answers with a patch can be large
    const GIT_FOLLOW_REST = 140;     // milliseconds on a row before the details follow the keyboard
    const GIT_DETAILS_SIZE = { least: 240, usual: 380, list: 280 }; // pixels; list: what is left for the commits

    /* ---- The pane ---- */

    function gitCommitDetailsMarkup() {
        const label = tr('codeStudio.gitDetails', 'Commit');
        return `<div class="cs-git-details-sash" role="separator" aria-orientation="vertical" tabindex="0" aria-label="${esc(tr('codeStudio.gitDetailsWidth', 'Width of the commit details'))}" data-git-details-sash hidden></div>
            <section class="cs-git-details cs-scroll" aria-label="${esc(label)}" data-git-details hidden>
                <div class="cs-git-details-head" data-git-details-head></div>
                <div class="cs-git-details-text" data-git-details-text></div>
                <div class="cs-git-details-count" data-git-details-count></div>
                <div class="cs-git-details-files" role="grid" aria-label="${esc(tr('codeStudio.gitDetailsFiles', 'Changed files'))}" data-git-details-files></div>
                <div data-git-details-note></div>
            </section>`;
    }

    function wireGitCommitDetails(host) {
        const pane = host.querySelector('[data-git-details]');
        state.gitCommitFiles = createRowList(host.querySelector('[data-git-details-files]'), {
            scroller: pane, create: createGitCommitFileRow, update: updateGitCommitFileRow, activate: openGitCommitFileRow,
            menu: (event, item) => openMenu(event, gitCommitFileMenu(item.file)),
            leave: step => { if (step < 0) focusGitCommitDetails({ head: true }); },
            key: event => {
                if (event.key !== 'ArrowLeft' && event.key !== 'Escape') return false;
                if (event.key === 'Escape') closeGitCommitDetails();
                else focusGitHistory();
                return true;
            }
        });
        pane.addEventListener('click', bind(event => {
            const button = event.target.closest('[data-git-detail]');
            if (button && !button.disabled) runGitDetail(button);
        }));
        pane.addEventListener('keydown', bind(event => {
            if (event.defaultPrevented || event.isComposing) return;
            const files = state.gitCommitFiles;
            if (event.key === 'Escape') closeGitCommitDetails();
            else if (event.key === 'ArrowDown' && files.items.length && event.target.closest('[data-git-details-head], [data-git-details-text]')) files.focus(0);
            else return;
            event.preventDefault();
            event.stopPropagation();
        }));
        wireGitDetailsSash(host, host.querySelector('[data-git-details-sash]'));
    }

    function runGitDetail(button) {
        const { gitDetail: what, gitParent: parent } = button.dataset;
        const { history } = state.gitReview;
        const commit = gitShownCommit();
        if (what === 'close') closeGitCommitDetails();
        else if (what === 'retry') loadGitCommitDetails(history.selected);
        else if (what === 'parent') {
            const child = history.selected;
            selectGitCommit(parent);
            showGitCommitInHistory(parent, { focus: false, below: child });
        } else if (!commit) return;
        else if (what === 'hash') copyTextToClipboard(commit.hash);
        else if (what === 'tab') openGitCommit(commit.hash);
        else if (what === 'branch') createGitBranch(commit.hash);
        else if (what === 'tag') createGitTag(commit);
        else if (what === 'more') openMenu(button, () => gitCommitMenu(commit, { details: true }), { placement: 'bottom-end', label: button.title });
    }

    /* ---- The width ---- */

    function gitDetailsWidth(host, wanted = Number(gitPreferences().details) || GIT_DETAILS_SIZE.usual) {
        const { least, list } = GIT_DETAILS_SIZE;
        return Math.round(Math.max(least, Math.min(wanted, host.clientWidth - list)));
    }

    function setGitDetailsWidth(host, wanted, keep) {
        const width = gitDetailsWidth(host, wanted);
        const sash = host.querySelector('[data-git-details-sash]');
        host.style.setProperty('--cs-git-details', width + 'px');
        setAttribute(sash, 'aria-valuenow', width);
        setAttribute(sash, 'aria-valuemin', GIT_DETAILS_SIZE.least);
        setAttribute(sash, 'aria-valuemax', Math.max(GIT_DETAILS_SIZE.least, host.clientWidth - GIT_DETAILS_SIZE.list));
        if (keep) setGitPreference('details', width);
        return width;
    }

    function wireGitDetailsSash(host, sash) {
        let drag = null;
        sash.addEventListener('pointerdown', event => {
            if (event.button) return;
            event.preventDefault();
            sash.setPointerCapture(event.pointerId);
            drag = { from: event.clientX, width: gitDetailsWidth(host, parseFloat(sash.getAttribute('aria-valuenow'))) };
        });
        sash.addEventListener('pointermove', bind(event => { if (drag) setGitDetailsWidth(host, drag.width + drag.from - event.clientX); }));
        const end = bind(() => {
            if (!drag) return;
            drag = null;
            setGitDetailsWidth(host, parseFloat(sash.getAttribute('aria-valuenow')), true);
        });
        ['pointerup', 'pointercancel'].forEach(name => sash.addEventListener(name, end));
        sash.addEventListener('dblclick', bind(() => setGitDetailsWidth(host, GIT_DETAILS_SIZE.usual, true)));
        sash.addEventListener('keydown', bind(event => {
            const step = { ArrowLeft: 24, ArrowRight: -24 }[event.key];
            if (!step) return;
            event.preventDefault();
            setGitDetailsWidth(host, parseFloat(sash.getAttribute('aria-valuenow')) + step, true);
        }));
    }

    /* ---- Choosing a commit ---- */

    function followGitCommit(hash) {
        const target = state;
        clearTimeout(target.gitFollowTimer);
        if (hash === target.gitReview.history.selected) return;
        target.gitFollowTimer = setTimeout(bindInstance(target, () => { if (state.gitReview.history.detailsOpen) selectGitCommit(hash); }), GIT_FOLLOW_REST);
    }

    function selectGitCommit(hash) {
        clearTimeout(state.gitFollowTimer);
        const { history } = state.gitReview;
        const fresh = history.selected !== hash || !history.detailsOpen;
        Object.assign(history, { selected: hash, detailsOpen: true });
        if (fresh) {
            const pane = shellPart('[data-git-details]');
            if (pane) pane.scrollTop = 0;
        }
        const known = history.commits.get(hash);
        if (!known || known.error) loadGitCommitDetails(hash);
        renderGitCommitDetails();
        if (state.gitHistoryList) {
            state.gitHistoryList.refresh();
            // The pane takes room from the list. The chosen row stays in sight.
            if (fresh && state.gitHistoryList.items.length) state.gitHistoryList.reveal(hash);
        }
    }

    function closeGitCommitDetails() {
        clearTimeout(state.gitFollowTimer);
        state.gitReview.history.detailsOpen = false;
        renderGitCommitDetails();
        if (state.gitHistoryList) state.gitHistoryList.refresh();
        focusGitHistory();
    }

    // Into the files, or into the buttons above them when there are none yet.
    function focusGitCommitDetails({ head = false } = {}) {
        const files = state.gitCommitFiles;
        if (!head && files.items.length) files.focus(files.active);
        else {
            const button = shellPart('[data-git-details-head] [data-git-detail]');
            if (button) button.focus();
        }
    }

    // One answer is asked for once, however often its row is passed.
    async function loadGitCommitDetails(hash) {
        const target = state;
        const review = target.gitReview;
        const { commits } = review.history;
        const entry = { commit: null, error: '', numbers: new Map() };
        commits.delete(hash);
        commits.set(hash, entry);
        for (const old of commits.keys()) {
            if (commits.size <= GIT_COMMITS_KEPT) break;
            if (old !== hash && old !== review.history.selected) commits.delete(old);
        }
        try {
            entry.commit = await requestsOf(target)(() => apiClient.gitShow(hash));
            entry.numbers = GIT_MODEL.patchNumbers(entry.commit.diff, entry.commit.truncated);
        } catch (err) {
            if (!gitOwnerLive(target, review)) return;
            entry.error = runWithInstance(target, () => gitErrorMessage(err)) || String(err);
        }
        if (gitOwnerLive(target, review) && review.history.selected === hash) runWithInstance(target, renderGitCommitDetails);
    }

    // The answer of the server with the labels of the list; before it comes, what the list knows.
    function gitShownCommit() {
        const { history } = state.gitReview;
        const { selected } = history;
        const at = history.pages ? history.pages.indexOf(selected) : -1;
        const row = at < 0 ? null : history.pages.at(at);
        const entry = history.commits.get(selected);
        const refs = row ? row.commit.refs : [];
        if (entry && entry.commit) return { ...entry.commit, refs };
        return row ? { ...row.commit, waiting: true } : null;
    }

    /* ---- Drawing ---- */

    function renderGitCommitDetails() {
        const host = viewHost('git-history');
        const pane = host && host.querySelector('[data-git-details]');
        if (!pane) return;
        const { history } = state.gitReview;
        const open = state.gitIsRepo === true && history.detailsOpen && !!history.selected;
        const sash = host.querySelector('[data-git-details-sash]');
        host.classList.toggle('has-details', open);
        pane.hidden = sash.hidden = !open;
        if (!open) {
            state.gitCommitFiles.set([]);
            return;
        }
        setGitDetailsWidth(host);
        const entry = history.commits.get(history.selected) || {};
        const commit = gitShownCommit();
        const at = history.pages ? history.pages.indexOf(history.selected) : -1;
        const row = at < 0 ? null : history.pages.at(at).row;
        const files = entry.commit && Array.isArray(entry.commit.files) ? entry.commit.files : [];
        drawGitDetails(pane.querySelector('[data-git-details-head]'), gitDetailsHeadHtml(commit, history.selected));
        drawGitDetails(pane.querySelector('[data-git-details-text]'), commit ? gitDetailsTextHtml(commit, row) : '');
        drawGitDetails(pane.querySelector('[data-git-details-count]'), entry.commit ? gitDetailsCountHtml(entry, files) : '');
        state.gitCommitFiles.set(files.map(file => ({ key: file.path, file, numbers: entry.numbers.get(file.path) })));
        drawGitDetails(pane.querySelector('[data-git-details-note]'), gitDetailsNoteHtml(entry, files));
        updateGitControls();
    }

    // The button with the focus keeps it, even when the part around it is drawn again.
    function drawGitDetails(host, html) {
        if (host.csHtml === html) return;
        const had = host.contains(document.activeElement) && document.activeElement.dataset.gitDetail;
        drawGitHtml(host, html);
        const button = had && (host.querySelector(`[data-git-detail="${had}"]`) || shellPart('[data-git-details-head] [data-git-detail]'));
        if (button) button.focus({ preventScroll: true });
    }

    function gitDetailsHeadHtml(commit, hash) {
        const button = (what, icon, label, write) => `<button type="button" class="cs-iconbtn is-small" data-git-detail="${what}"${write ? ' data-git-write' : ''}${what === 'more' ? ' aria-haspopup="menu"' : ''} title="${esc(label)}" aria-label="${esc(label)}">${csIcon(icon, 14)}</button>`;
        const copy = tr('codeStudio.gitCopyHash', 'Copy hash');
        return `<button type="button" class="cs-btn is-small is-ghost cs-git-details-hash" data-git-detail="hash" title="${esc(`${copy}\n${hash}`)}" aria-label="${esc(`${copy} ${hash.slice(0, 7)}`)}">${esc(hash.slice(0, 7))}${csIcon('copy', 12)}</button>
            <span class="cs-git-details-gap"></span>
            ${commit ? button('tab', 'diff', tr('codeStudio.gitCommitAsTab', 'All changes in a tab')) + button('branch', 'branch-new', tr('codeStudio.gitBranchHere', 'Create a branch here...'), true)
                + button('tag', 'tag', tr('codeStudio.gitTagHere', 'Create a tag here…'), true) + button('more', 'more', tr('codeStudio.gitCommitMenu', 'More for this commit')) : ''}
            ${button('close', 'close', tr('codeStudio.gitDetailsClose', 'Close the details (Esc)'))}`;
    }

    function gitDetailsTextHtml(commit, row) {
        const { subject, body, author, email, date, refs, parents = [] } = commit;
        const labels = gitLabelsHtml(refs, row ? row.color : '', 40);
        const { history } = state.gitReview;
        const links = parents.map(parent => {
            const at = history.pages ? history.pages.indexOf(parent) : -1;
            const known = at < 0 ? '' : history.pages.at(at).commit.subject;
            return `<button type="button" class="cs-git-parent" data-git-detail="parent" data-git-parent="${esc(parent)}" title="${esc(known || parent)}">${esc(parent.slice(0, 7))}</button>`;
        }).join('');
        const name = parents.length > 1 ? tr('codeStudio.gitDetailsMerge', 'Merge of') : tr('codeStudio.gitDetailsParent', 'Parent');
        return `${labels ? `<div class="cs-git-refs">${labels}</div>` : ''}
            <h3 class="cs-git-details-subject" dir="auto">${esc(subject || '')}</h3>
            ${body ? `<div class="cs-git-details-body" dir="auto">${esc(GIT_GRAPH.flowMessage(body))}</div>` : ''}
            <dl class="cs-git-facts">
                <dt>${esc(tr('codeStudio.gitHistoryAuthor', 'Author'))}</dt><dd dir="auto">${esc(author || '')}${email ? ` <span>${esc(email)}</span>` : ''}</dd>
                <dt>${esc(tr('codeStudio.gitDetailsDate', 'Date'))}</dt><dd>${esc(gitAbsoluteDate(date))} <span>${esc(gitRelativeDate(date))}</span></dd>
                <dt>${esc(name)}</dt><dd>${links || `<span>${esc(tr('codeStudio.gitDetailsFirst', 'None, the first commit'))}</span>`}</dd>
            </dl>`;
    }

    function gitDetailsCountHtml(entry, files) {
        let added = 0;
        let removed = 0;
        entry.numbers.forEach(count => {
            added += count.added || 0;
            removed += count.removed || 0;
        });
        const numbers = entry.commit.truncated ? '' : (added ? `<b>+${formatNumber(added)}</b>` : '') + (removed ? `<i>−${formatNumber(removed)}</i>` : '');
        const text = files.length === 1 ? tr('codeStudio.gitDetailsOneFile', '1 file changed') : tr('codeStudio.gitDetailsManyFiles', '{{count}} files changed', { count: formatNumber(files.length) });
        const against = (entry.commit.parents || []).length > 1 ? `<small>${esc(tr('codeStudio.gitDetailsAgainst', 'compared with the first parent'))}</small>` : '';
        return `<span>${esc(text)}</span>${numbers ? `<span class="cs-git-numbers">${numbers}</span>` : ''}${against}`;
    }

    function gitDetailsNoteHtml(entry, files) {
        if (entry.error) {
            return `<div class="cs-empty" role="alert"><div class="cs-empty-hint">${esc(entry.error)}</div><div class="cs-empty-actions"><button type="button" class="cs-btn is-small" data-git-detail="retry">${csIcon('refresh', 14)}<span>${esc(tr('codeStudio.tryAgain', 'Try again'))}</span></button></div></div>`;
        }
        if (!entry.commit) return `<div class="cs-git-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span><span>${esc(tr('codeStudio.gitLoadingCommit', 'Loading commit...'))}</span></div>`;
        if (!files.length) return `<div class="cs-git-details-hint">${esc(tr('codeStudio.gitDetailsNoFiles', 'This commit changes no file.'))}</div>`;
        return entry.commit.truncated ? `<div class="cs-git-details-hint">${esc(tr('codeStudio.gitDetailsLarge', 'The changes are too large for one answer, so some numbers are missing.'))}</div>` : '';
    }

    /* ---- Its files ---- */

    function createGitCommitFileRow() {
        const row = document.createElement('div');
        row.className = 'cs-row cs-git-row';
        row.setAttribute('role', 'row');
        row.innerHTML = `<span class="cs-git-file" role="gridcell"><span class="cs-git-badge"></span><span class="cs-git-name"></span><span class="cs-git-folder"></span></span>
            <span class="cs-git-numbers" role="gridcell"></span><span class="cs-git-status" role="gridcell"></span>`;
        return row;
    }

    function updateGitCommitFileRow(row, { file, numbers }) {
        const code = String(file.status || '').charAt(0);
        const { name, folder } = GIT_MODEL.splitPath(file.path);
        const text = gitStatusText({}, code);
        const { selected } = state.gitReview.history;
        row.classList.toggle('is-active', gitRowIsOpen(tab => tab.commitHash === selected && tab.gitPath === file.path));
        setAttribute(row, 'data-git-commit-file', file.path);
        setAttribute(row, 'data-git-kind', GIT_MODEL.statusKind(code));
        setAttribute(row, 'title', `${file.old_path ? file.old_path + ' → ' : ''}${file.path}\n${text}`);
        setAttribute(row, 'aria-label', [file.path, text, numbers && !numbers.binary ? `+${numbers.added} −${numbers.removed}` : ''].filter(Boolean).join(', '));
        const badge = row.querySelector('.cs-git-badge');
        if (badge.dataset.path !== name) {
            badge.dataset.path = name;
            badge.innerHTML = fileBadge(name);
        }
        drawFileName(row.querySelector('.cs-git-name'), name);
        setText(row.querySelector('.cs-git-folder'), file.old_path ? '← ' + file.old_path : folder);
        drawGitNumbers(row.querySelector('.cs-git-numbers'), numbers);
        setText(row.querySelector('.cs-git-status'), code === 'M' && numbers ? '' : code);
    }

    // The keyboard stays in the list, so the next file is one arrow key away.
    function openGitCommitFileRow(item) {
        const commit = gitShownCommit();
        if (!commit) return;
        openGitCommitFile(commit, item.file, { preview: true });
        const at = state.gitCommitFiles.items.findIndex(entry => entry.key === item.key);
        if (at >= 0 && viewIsVisible('git-history')) state.gitCommitFiles.focus(at);
    }

    function gitCommitFileMenu(file) {
        const commit = gitShownCommit();
        const path = GIT_MODEL.workspacePath(state.gitRepository, file.path);
        return [
            { label: tr('codeStudio.gitShowChanges', 'Show changes'), icon: 'diff', run: () => openGitCommitFile(commit, file) },
            { label: tr('codeStudio.gitOpenFile', 'Open file'), icon: 'file', run: () => openGitSource(file.path) },
            { type: 'separator' },
            { label: tr('codeStudio.gitFileHistoryShort', 'File history'), icon: 'git-history', run: () => showGitFileHistory(path) },
            { label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', run: () => copyTextToClipboard(searchResultLabel(path)) }
        ];
    }

    // The change of one file as a tab, in the form of the diff editor: what it was before the commit, and after it. preview:
    // the next file that is only looked at takes the same tab.
    function openGitCommitFile(commit, file, { preview = false } = {}) {
        const { hash, parents = [] } = commit;
        const repository = state.gitRepository;
        const key = ['commit', repository, hash, file.path].join('\n');
        const old = file.old_path || file.path;
        const side = (ref, path) => ({ type: 'git', ref, path: GIT_MODEL.workspacePath(repository, path), repository });
        const short = hash.slice(0, 7);
        const open = state.openTabs.find(tab => tab.kind === 'diff' && tab.key === key);
        const reuse = !open && preview && state.openTabs.find(tab => tab.kind === 'diff' && tab.commitHash && tab.preview && !tab.pinned);
        if (reuse) reuse.key = key;
        revealGitEditor();
        return openEditorKind('diff', {
            key, title: `${baseName(file.path)} (${short})`, path: GIT_MODEL.workspacePath(repository, file.path),
            left: parents.length ? side(hash + '^', old) : { type: 'text', text: '', label: tr('codeStudio.gitNoVersionBefore', 'Not there before') }, right: side(hash, file.path),
            repository, commitHash: hash, gitPath: file.path, preview: preview && (!open || !!open.preview)
        });
    }
