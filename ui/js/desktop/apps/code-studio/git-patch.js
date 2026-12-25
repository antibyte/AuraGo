    // The tabs for what is more than one file: a stash, and a commit (git-commit-tab.js). The patch in them is drawn by
    // patch-view.js, the versions of one file are compared in diff-editor.js. A tab belongs to the repository it was opened from
    // and stays with it when another one is chosen.

    // path is relative to the repository.
    function openGitSource(path, line, repository = state.gitRepository) {
        if (!path) return undefined;
        revealGitEditor();
        return openFile(GIT_MODEL.workspacePath(repository, path), true, line ? () => jumpToLine(line, 1) : undefined);
    }

    // A dock that lies above the editor makes room for what was opened from it.
    function revealGitEditor() { closeDockOverlays(); }

    // Below 640 pixels the list and the tab do not fit side by side. The button leads back to the list.
    function gitBackButton() {
        const label = tr('codeStudio.gitPanel', 'Source control');
        return `<button type="button" class="cs-git-back cs-iconbtn is-small" data-git-back title="${esc(label)}" aria-label="${esc(label)}">${csIcon('back', 14)}</button>`;
    }

    registerEditorKind('stash', { title: tab => GIT_MODEL.stashName(tab.path), icon: () => 'stash', mount: (host, tab) => mountPatchTab(host, tab, gitStashPart) });

    // Both kinds of tabs. partOf(tab) says what is in it at this moment:
    //   { key, title: HTML of the row above, tooltip, waiting: a sentence, page: HTML in place of the patch,
    //     text, truncated: the patch, label, above: an element over it, acts, act: see patch-view.js }
    // The place in it and what is folded stay with the tab, as long as key is the same.
    function mountPatchTab(host, tab, partOf) {
        const page = diffElement('cs-diff');
        page.tabIndex = -1;
        page.dataset.patchTab = tab.kind;
        const top = diffElement('cs-diff-top');
        const body = diffElement('cs-diff-body');
        page.append(top, body);
        host.append(page);
        let view = null;

        function close() {
            if (!view) return;
            tab.patchKept = { key: tab.patchKept.key, ...view.keep() };
            view.dispose();
            view = null;
        }

        tab.redraw = () => {
            const part = partOf(tab);
            const inside = page.contains(document.activeElement);
            close();
            const patch = part.text ? patchOf(tab, part) : null;
            const { added, removed, files } = patch || { added: 0, removed: 0, files: [] };
            const step = (id, icon) => `<button type="button" class="cs-iconbtn is-small" data-patch-do="${id}" title="${esc(commandTitle(id))}" aria-label="${esc(commandTitle(id))}">${csIcon(icon, 14)}</button>`;
            top.innerHTML = `<div class="cs-diff-head">${gitBackButton()}${part.title}<span class="cs-diff-stats cs-git-numbers" dir="ltr"></span><span class="cs-diff-space"></span>
                ${files.length ? `<span class="cs-diff-nav">${step('previous-change', 'change-previous')}${step('next-change', 'change-next')}</span>` : ''}${files.length > 1 ? '<button type="button" class="cs-iconbtn is-small" data-patch-do="fold"></button>' : ''}</div>`;
            if (!part.truncated) drawLineNumbers(top.querySelector('.cs-diff-stats'), { added, deleted: removed });
            body.replaceChildren();
            if (patch) {
                const kept = tab.patchKept && tab.patchKept.key === part.key ? tab.patchKept : null;
                view = mountPatchView(body, tab, { patch, label: part.label, above: part.above, acts: part.acts, act: part.act, kept: kept && kept.shut ? kept : null, onFold: drawFold });
                tab.patchKept = { key: part.key };
                if (part.ready) part.ready(view);
                if (activeTab() === tab) syncFindWidget();
            } else {
                const scroll = diffElement('cs-diff-scroll');
                if (part.above) scroll.append(part.above);
                const words = diffElement('cs-patch-page');
                words.innerHTML = part.waiting ? `<div class="cs-diff-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span><span>${esc(part.waiting)}</span></div>` : part.page || '';
                scroll.append(words);
                body.append(scroll);
                if (part.ready) part.ready({ scroller: scroll, showFile: () => false });
            }
            drawFold();
            if (inside) focus();
        };

        function drawFold() {
            const button = top.querySelector('[data-patch-do="fold"]');
            if (!button || !view) return;
            const label = view.folded ? tr('codeStudio.patchUnfoldAll', 'Unfold all files') : tr('codeStudio.patchFoldAll', 'Fold all files');
            setAttribute(button, 'title', label);
            setAttribute(button, 'aria-label', label);
            setIcon(button, view.folded ? 'expand-all' : 'collapse-all', 14);
        }

        function focus() {
            if (view) view.focus();
            else page.focus({ preventScroll: true });
        }

        top.addEventListener('click', bind(event => {
            const button = event.target.closest('button');
            if (!button) return;
            const { patchDo: act } = button.dataset;
            if (button.hasAttribute('data-git-back')) showView('git', { focus: true });
            else if (act === 'fold') view.foldAll(!view.folded);
            else if (act) runCommand(act);
            else if (button.hasAttribute('data-commit-copy')) copyTextToClipboard(tab.commit.hash);
        }));
        const sizes = new ResizeObserver(() => page.classList.toggle('is-tight', page.clientWidth > 0 && page.clientWidth < DIFF_TIGHT));
        sizes.observe(page);
        tab.redraw();
        return {
            focus, find: () => (view ? openFindWidget(false) : false), step: way => (view ? view.step(way) : false),
            dispose() {
                sizes.disconnect();
                close();
                tab.redraw = null;
            }
        };
    }

    // Read once: a commit and a stash never change.
    function patchOf(tab, { key, text, truncated }) {
        if (!tab.patchRead || tab.patchRead.key !== key) tab.patchRead = { key, patch: PATCH.readPatch(text, { truncated }) };
        return tab.patchRead.patch;
    }

    async function openGitStash(entry) {
        const target = state;
        const repository = target.gitRepository;
        const tab = openEditorKind('stash', { key: [repository, entry.hash].join('\n'), path: entry.message, stashHash: entry.hash, repository });
        revealGitEditor();
        refreshGitRows();
        if (!tab || (tab.content && !tab.error)) return; // What a stash holds never changes.
        const request = tab.stashRequest = Symbol();
        Object.assign(tab, { error: '', loading: true });
        if (tab.redraw) tab.redraw();
        const answer = {};
        try {
            const { diff = '', truncated = false, binary = false } = await requestsOf(target)(() => apiClient.gitStashDiff(entry.hash, repository)) || {};
            Object.assign(answer, { content: diff, truncated, binary });
        } catch (err) {
            answer.error = runWithInstance(target, () => errorText(err));
        }
        if (!isLiveInstance(target) || !target.openTabs.includes(tab) || tab.stashRequest !== request) return;
        Object.assign(tab, answer, { loading: false });
        if (tab.redraw) runWithInstance(target, tab.redraw);
    }

    function gitStashPart(tab) {
        const name = GIT_MODEL.stashName(tab.path);
        const quiet = message => emptyPage('git', '', message);
        return {
            key: tab.key, label: name, text: tab.content, truncated: tab.truncated, waiting: tab.loading && tr('codeStudio.gitLoadingStash', 'Loading stash…'),
            title: `<span class="cs-diff-path" title="${esc(signName(tab.path))}"><b>${signHTML(name)}</b></span>`,
            page: tab.error ? emptyPage('error', '', tab.error, { role: 'alert' }) : quiet(tab.binary ? tr('codeStudio.gitBinary', 'Binary file') : tr('codeStudio.noChanges', 'No changes'))
        };
    }
