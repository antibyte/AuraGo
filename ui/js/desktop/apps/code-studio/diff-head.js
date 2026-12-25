    // The row above a comparison (which file, how much has changed, the way through the changes, one column or two), the names of
    // the two versions, and the pages for what has no lines to compare.

    function mountDiffHead(diff) {
        const { tab, kind } = diff;
        const element = diffElement('cs-diff-top');
        const { name, folder } = GIT_MODEL.splitPath(searchResultLabel(tab.path));
        const inGit = kind === 'unstaged' || kind === 'staged' || kind === 'head';
        const button = (act, icon, title) => `<button type="button" class="cs-iconbtn is-small" data-diff-do="${act}" title="${esc(title)}" aria-label="${esc(title)}">${csIcon(icon, 14)}</button>`;
        const [version] = comparedVersions(tab);
        const mode = (id, label) => `<button type="button" data-diff-mode="${id}">${esc(label)}</button>`;
        element.innerHTML = `<div class="cs-diff-head">
                ${inGit ? gitBackButton() : ''}
                <span class="cs-diff-path" title="${esc(signName(searchResultLabel(tab.path)))}">${folder ? `<span>${signHTML(folder)}/</span>` : ''}<b>${signHTML(name)}</b></span>
                <span class="cs-diff-unsaved" role="img" title="${esc(tr('codeStudio.diffUnsaved', 'Not saved yet'))}" aria-label="${esc(tr('codeStudio.diffUnsaved', 'Not saved yet'))}" hidden></span>
                <span class="cs-diff-stats cs-git-numbers" dir="ltr"></span>
                ${inGit ? `<button type="button" class="cs-btn is-small is-ghost cs-diff-pair" data-diff-do="pair" aria-haspopup="menu" title="${esc(tr('codeStudio.gitDiffWhich', 'Which changes'))}"><span>${esc(diffPairName(kind))}</span>${csIcon('chevron-down', 12)}</button>` : ''}
                ${tab.commitHash ? `<button type="button" class="cs-btn is-small is-ghost cs-git-details-hash" data-diff-do="commit" title="${esc(tr('codeStudio.gitShowDetails', 'Show details'))}">${csIcon('commit', 13)}${esc(tab.commitHash.slice(0, 7))}</button>` : ''}
                ${version ? `<button type="button" class="cs-btn is-small is-ghost cs-diff-restore" data-diff-do="restore" aria-label="${esc(tr('codeStudio.historyRestore', 'Restore this version'))}">${csIcon('file-restore', 13)}<span>${esc(tr('codeStudio.historyRestore', 'Restore this version'))}</span></button>` : ''}
                <span class="cs-diff-ai" data-diff-ai hidden></span>
                <span class="cs-diff-space"></span>
                <span class="cs-diff-nav">${button('previous', 'change-previous', commandTitle('previous-change'))}<span class="cs-diff-place" dir="ltr"></span>${button('next', 'change-next', commandTitle('next-change'))}</span>
                <span class="cs-seg cs-diff-modes" role="group" aria-label="${esc(tr('codeStudio.diffMode', 'How to show the changes'))}">${mode('unified', tr('codeStudio.diffUnified', 'Unified'))}${mode('split', tr('codeStudio.diffSplit', 'Side by side'))}</span>
                ${button('more', 'more', tr('codeStudio.moreActions', 'More'))}
            </div>
            <div class="cs-diff-names" hidden><span data-side="a"><i aria-hidden="true"></i><span></span></span><span data-side="b"><i aria-hidden="true"></i><span></span></span></div>`;
        const part = selector => element.querySelector(selector);
        const [dot, stats, place, nav, modes, names] = ['.cs-diff-unsaved', '.cs-diff-stats', '.cs-diff-place', '.cs-diff-nav', '.cs-diff-modes', '.cs-diff-names'].map(part);
        const back = part('[data-git-back]');
        if (back) back.addEventListener('click', bind(() => showView('git', { focus: true })));
        element.addEventListener('click', bind(event => {
            const target = event.target.closest('button');
            if (!target || target.getAttribute('aria-disabled') === 'true') return;
            if (target.dataset.diffMode) setDiffMode(target.dataset.diffMode);
            else if (target.dataset.diffDo === 'next' || target.dataset.diffDo === 'previous') stepInDiff(diff, target.dataset.diffDo === 'next' ? 1 : -1, { focus: false });
            else if (target.dataset.diffDo === 'pair') openMenu(target, () => diffPairMenu(diff), { label: target.title });
            else if (target.dataset.diffDo === 'commit') showDiffCommit(tab);
            else if (target.dataset.diffDo === 'restore') restoreFileVersion(version.path, version.version, version.time || undefined);
            else if (target.dataset.diffDo === 'more') openMenu(target, () => diffMenu(diff), { placement: 'bottom-end', label: target.title });
        }));

        // Where the caret is among the changes. Called with every move of it.
        function drawPlace() {
            const { surface, list } = diff;
            if (!surface) return;
            const here = surface.changeAt();
            setText(place, here < 0 ? formatNumber(list.length) : `${formatNumber(here + 1)}/${formatNumber(list.length)}`);
        }

        function draw() {
            const { surface, patch, left, right, live } = diff;
            const { added, removed } = surface ? surface.counts() : patch ? patch.counts : { added: 0, removed: 0 };
            const numbers = `${added}/${removed}`;
            if (stats.dataset.numbers !== numbers) {
                stats.dataset.numbers = numbers;
                stats.innerHTML = (added ? `<b>+${formatNumber(added)}</b>` : '') + (removed ? `<i>−${formatNumber(removed)}</i>` : '');
                setAttribute(stats, 'aria-label', added || removed ? tr('codeStudio.diffCounts', '{{added}} lines added, {{removed}} removed', { added: formatNumber(added), removed: formatNumber(removed) }) : null);
            }
            dot.hidden = !(live && live.tab && live.open && live.tab.modified);
            const some = !!surface && surface.list.length > 0;
            nav.hidden = !some;
            modes.hidden = !surface || diff.single || diff.narrow;
            modes.querySelectorAll('button').forEach(item => setAttribute(item, 'aria-pressed', String((item.dataset.diffMode === 'unified') === diff.unified)));
            const pair = part('.cs-diff-pair');
            if (pair) setAttribute(pair, 'aria-label', `${pair.title}: ${diffPairName(kind)}`);
            const restore = part('.cs-diff-restore');
            if (restore) {
                const reason = restoreReason(diff);
                setAttribute(restore, 'aria-disabled', reason ? 'true' : null);
                setAttribute(restore, 'title', reason || tr('codeStudio.historyRestoreTime', 'Restore the version of {{time}}', { time: version.time }));
            }
            // The two versions are named where nothing else says what they are.
            names.hidden = inGit || !surface || diff.single || !left || !right;
            if (!names.hidden) {
                const texts = diffNames(tab, left, right);
                names.dataset.mode = surface.unified ? 'unified' : 'split';
                ['a', 'b'].forEach(side => {
                    const label = names.querySelector(`[data-side="${side}"] > span`);
                    setText(label, texts[side]);
                    setAttribute(label, 'title', texts[side]);
                });
            }
            drawDiffReview(part('[data-diff-ai]'), diff);
            refreshDiffActs(diff);
            drawPlace();
        }

        return { element, draw, place: drawPlace };
    }

    // Why the version cannot come back, '' when it can.
    function restoreReason({ kind, left, right, surface }) {
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        if ((left && left.gone) || (right && right.gone)) return tr('codeStudio.diffVersionGone', 'This version is no longer in the local history');
        const same = kind === 'history' && !!left && !!right && !right.missing && (surface ? !surface.list.length && !surface.blank : !right.binary && !right.truncated && left.doc.eq(right.doc));
        return same ? tr('codeStudio.historyIsNow', 'The file is this version.') : '';
    }

    function diffPairName(kind) {
        return { unstaged: tr('codeStudio.gitUnstagedTitle', 'Not staged'), staged: tr('codeStudio.gitStagedTitle', 'Staged'), head: tr('codeStudio.diffSinceCommit', 'Since the last commit') }[kind];
    }

    function diffPairMenu({ tab, kind }) {
        return ['unstaged', 'staged', 'head'].map(id => ({ type: 'radio', label: diffPairName(id), checked: id === kind, run: () => { if (id !== kind) switchDiffPair(tab, id); } }));
    }

    function showDiffCommit(tab) {
        if (state.gitRepository !== tab.repository && !selectGitRepository(tab.repository)) return;
        showView('git-history');
        selectGitCommit(tab.commitHash);
        showGitCommitInHistory(tab.commitHash, { focus: true });
    }

    /* ---- The menu ---- */

    function diffMenu(diff) {
        const { tab, surface, live, narrow, single, kind } = diff;
        const listed = kind === 'unstaged' || kind === 'staged' || !!tab.commitHash; // One of several files that have changed.
        const fileNow = !!live || kind === 'staged' || kind === 'versions' || !!tab.commitHash; // There is a file to open.
        const settings = editorSettings();
        const item = id => (commandAvailable(id) || diffCommandReason(id) ? { label: commandLabel(id), icon: commandTable.get(id).icon, shortcut: shortcutText(commandTable.get(id).shortcut || ''), disabled: !commandAvailable(id), reason: diffCommandReason(id), run: () => runCommand(id) } : null);
        const file = diffFileActions(diff);
        const versions = comparedVersionItems(tab, restoreReason(diff));
        const review = diffReviewItems(diff);
        const mode = (id, label) => ({ type: 'radio', label, checked: diff.unified === (id === 'unified'), disabled: narrow || single, reason: single ? tr('codeStudio.diffOneText', 'There is only one version') : tr('codeStudio.diffNoRoom', 'There is too little room for two columns'), run: () => setDiffMode(id) });
        return [
            ...(listed ? [item('next-changed-file'), item('previous-changed-file'), { type: 'separator' }] : []),
            ...file,
            file.length > 0 && { type: 'separator' },
            ...versions,
            versions.length > 0 && { type: 'separator' },
            ...review,
            review.length > 0 && { type: 'separator' },
            surface && mode('unified', tr('codeStudio.diffUnified', 'Unified')), surface && mode('split', tr('codeStudio.diffSplit', 'Side by side')),
            surface && { type: 'separator' },
            ...diffParentMenu(tab), tab.parents && tab.parents.length > 1 && { type: 'separator' },
            { label: tr('codeStudio.settingsDiffFold', 'Hide unchanged lines'), checked: settings.diffFold, run: () => updateEditorSettings({ diffFold: !settings.diffFold }) },
            { label: tr('codeStudio.settingsDiffBlank', 'Ignore white space'), checked: settings.diffBlank, run: () => updateEditorSettings({ diffBlank: !settings.diffBlank }) },
            { label: tr('codeStudio.settingsWordWrap', 'Word wrap'), checked: settings.wordWrap, run: () => updateEditorSettings({ wordWrap: !settings.wordWrap }) },
            fileNow ? { type: 'separator' } : null,
            fileNow ? { label: tr('codeStudio.gitOpenFile', 'Open file'), icon: 'file', disabled: !!diff.right && diff.right.missing && !!live, reason: tr('codeStudio.diffFileGone', 'The file is deleted'), run: () => openDiffFile(diff) } : null
        ].filter(Boolean);
    }

    // The file as an editor, at the line of the caret.
    function openDiffFile(diff, at) {
        const { surface, tab, live } = diff;
        const line = at || (surface ? surface.caret() + 1 : 0);
        // The lines of an older version are others.
        return openFile(tab.path, true, line && live ? () => jumpToLine(line, 1) : undefined);
    }

    /* ---- Pages without lines ---- */

    function tellFolder(diff) {
        diff.tell({ icon: 'folder', title: tr('codeStudio.diffFolder', 'A folder with a repository of its own'), hint: tr('codeStudio.diffFolderHint', 'Git lists it as one entry and does not look inside.'), actions: diffFileActions(diff) });
    }

    function tellConflict(diff) {
        const { path } = diff.tab;
        diff.tell({
            icon: 'conflict', title: tr('codeStudio.diffConflict', 'This file has conflicts'), hint: tr('codeStudio.diffConflictHint', 'Git has several versions of it. Decide in the file which lines stay.'),
            actions: [{ label: tr('codeStudio.gitOpenFile', 'Open file'), icon: 'file', primary: true, run: () => openGitConflict({ path: gitFileIn(diff.tab.left.repository, path), worktree: '', status: 'UU' }) }]
        });
    }

    function tellDiffReason(diff, { why, from, to, changed }) {
        const { tab, kind, left, right } = diff;
        const next = diffNeighbour(diff, 1) || diffNeighbour(diff, -1);
        const open = (!right.missing || why === 'no-version') && (diff.live || tab.commitHash || kind === 'staged' || kind === 'versions') && { label: tr('codeStudio.gitOpenFile', 'Open file'), icon: 'file', run: () => openDiffFile(diff) };
        const goOn = next && { label: tr('codeStudio.diffNextFile', 'Go on with {{name}}', { name: baseName(next.path) }), icon: 'change-next', primary: true, run: next.open };
        const close = { label: tr('codeStudio.closeTab', 'Close tab'), icon: 'close', run: () => closeTab(state.openTabs.indexOf(tab)) };
        const other = kind === 'unstaged' && gitListHas(tab, 'staged') ? 'staged' : kind === 'staged' && gitListHas(tab, 'changes') ? 'unstaged' : '';
        const switchTo = other && { label: other === 'staged' ? tr('codeStudio.diffShowStaged', 'Show what is staged') : tr('codeStudio.diffShowOpen', 'Show what is not staged'), icon: 'diff', run: () => switchDiffPair(tab, other) };
        const tell = (icon, title, hint, ...actions) => diff.tell({ icon, title, hint, actions, told: gitLastingReason() });
        const whole = diffFileActions(diff).map(({ label, icon, run, disabled }) => (disabled ? null : { label, icon, run }));
        // Git turns the line ends of the disk into its own for many files: that is no change.
        if (why === 'ends' && (kind === 'unstaged' || kind === 'head') && !gitListHas(tab, 'changes') && !gitListHas(tab, 'staged')) why = 'same';
        switch (why) {
            case 'reason': return tell('info', tr('codeStudio.diffNotShown', 'There is no comparison of this file'), (left.reason ? left : right).reason, open, goOn, close);
            case 'no-version': return tell('history', tr('codeStudio.diffVersionGone', 'This version is no longer in the local history'), tr('codeStudio.diffVersionGoneHint', 'The history of the file was deleted, or the version had become too old.'), open, close);
            case 'gone': return tell('file', tr('codeStudio.diffGone', 'Neither version has this file'), tr('codeStudio.diffGoneHint', 'It was renamed, deleted or committed in the meantime.'), goOn, close);
            case 'submodule': return tell('git', tr('codeStudio.diffSubmodule', 'A submodule'), tr('codeStudio.diffSubmoduleHint', 'Another repository lies in this folder. Git only keeps which of its commits belongs here: {{from}} → {{to}}', {
                from: (left.blob || '').slice(0, 7) || '–', to: (right.blob || '').slice(0, 7) || '–'
            }), ...whole, goOn);
            case 'binary': return tell('file-binary', changed ? tr('codeStudio.diffBinary', 'A binary file has changed') : tr('codeStudio.diffBinarySame', 'A binary file'), [
                tr('codeStudio.diffBinaryHint', 'It has no lines that could be compared.'),
                left.size && right.size && left.size !== right.size ? `${formatBytes(left.size)} → ${formatBytes(right.size)}` : ''
            ].filter(Boolean).join(' '), ...whole, open, goOn);
            case 'large': return tell('file-large', tr('codeStudio.diffLarge', 'This file is too large to compare'), tr('codeStudio.diffLargeHint', 'Files up to {{size}} can be compared here.', { size: formatBytes(DIFF.MOST_LENGTH) }), ...whole, open, goOn);
            case 'blank': return tell('diff', tr('codeStudio.diffOnlyBlank', 'Only white space differs'), tr('codeStudio.diffOnlyBlankHint', 'It is left out at the moment.'), {
                label: tr('codeStudio.diffShowBlank', 'Show white space'), icon: 'eye', primary: true, run: () => updateEditorSettings({ diffBlank: false })
            }, ...whole, open);
            case 'new-empty': return tell('file-plus', tr('codeStudio.diffNewEmpty', 'A new file without any text'), '', ...whole, open, goOn);
            case 'gone-empty': return tell('trash', tr('codeStudio.diffGoneEmpty', 'An empty file was deleted'), '', ...whole, goOn);
            case 'ends': return tell('diff', tr('codeStudio.diffEnds', 'Only the line ends differ'), `${from === 'mixed' ? tr('codeStudio.diffEndsMixed', 'mixed') : from || '–'} → ${to === 'mixed' ? tr('codeStudio.diffEndsMixed', 'mixed') : to || '–'}`, ...whole, open, goOn);
            case 'mode': return tell('diff', tr('codeStudio.diffOnlyMode', 'Only the mode of the file has changed'), diffModeText(from, to), ...whole, open, goOn);
            case 'renamed': return tell('rename', tr('codeStudio.diffRenamed', 'Only the name has changed'), `${searchResultLabel(from)} → ${searchResultLabel(to)}`, ...whole, open, goOn);
            default: {
                const listed = kind === 'unstaged' ? gitListHas(tab, 'changes') : kind === 'staged' && gitListHas(tab, 'staged');
                if (listed && !state.gitReview.busy) return tell('diff', tr('codeStudio.diffNoText', 'The text is the same'), tr('codeStudio.diffNoTextHint', 'Git lists the file because its mode or its line ends have changed.'), ...whole, open, goOn);
                const [title, hint] = {
                    unstaged: other ? [tr('codeStudio.diffAllStaged', 'Everything in this file is staged'), ''] : [tr('codeStudio.diffNothing', 'This file has no changes'), ''],
                    staged: [tr('codeStudio.diffNoneStaged', 'Nothing of this file is staged'), ''],
                    head: [tr('codeStudio.diffNothing', 'This file has no changes'), ''],
                    saved: [tr('codeStudio.diffAllSaved', 'Everything is saved'), ''],
                    history: [tr('codeStudio.diffAsThen', 'The file is still as it was then'), ''],
                    files: [tr('codeStudio.diffFilesSame', 'Both files have the same text'), ''],
                    commit: kind === 'commit' && tab.left.ref.endsWith('^') && [tr('codeStudio.gitVersionSame', 'The text is the same. Only the name or the mode changed.'), '']
                }[kind] || [tr('codeStudio.diffSame', 'Both versions have the same text'), ''];
                return tell('check', title, hint, goOn, switchTo && { ...switchTo, primary: !goOn }, open, !goOn && !switchTo && close);
            }
        }
    }

    // "100644 → 100755" says nothing to most people.
    function diffModeText(from, to) {
        const runs = mode => /755$/.test(mode);
        const words = !runs(from) && runs(to) ? tr('codeStudio.diffModeOn', 'It can be run as a program now.') : runs(from) && !runs(to) ? tr('codeStudio.diffModeOff', 'It can no longer be run as a program.') : '';
        return [`${from} → ${to}`, words].filter(Boolean).join(' · ');
    }
