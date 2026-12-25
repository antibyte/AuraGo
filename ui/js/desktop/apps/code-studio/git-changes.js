    // The lists of the Git view: conflicts, staged, changes, stashes. Each is a row list (row-list.js), so an update keeps the
    // place, the focus and the choice. What the rows do is in git-actions.js and git-stash.js.

    const GIT_FILTER_FROM = 12; // from so many changes on the filter is always there

    registerStudioCommands('git', [
        ['git-stage-all', () => tr('codeStudio.gitStageAllCommand', 'Git: Stage all changes'), {
            icon: 'stage', writes: true, why: gitWhy(() => tr('codeStudio.gitNothingToStage', 'There is nothing to stage')),
            when: () => gitChangeGroups().changes.length > 0, run: () => stageGitPaths(gitChangeGroups().changes.map(change => change.path))
        }],
        ['git-unstage-all', () => tr('codeStudio.gitUnstageAllCommand', 'Git: Unstage everything'), {
            icon: 'unstage', writes: true, why: gitWhy(() => tr('codeStudio.gitNothingStaged', 'Nothing is staged')),
            when: () => gitChangeGroups().staged.length > 0, run: () => unstageGitChanges(gitChangeGroups().staged)
        }],
        ['git-filter', () => tr('codeStudio.gitFilterCommand', 'Git: Filter files'), {
            icon: 'filter', why: gitWhy(() => tr('codeStudio.noChanges', 'No changes')), when: () => state.gitIsRepo === true && state.gitChanges.length > 0, run: () => openGitFilter()
        }]
    ]);

    // kind: title, default, buttons in the head as [id, icon, title(filtered), run(changes)]
    const GIT_SECTIONS = {
        conflicts: { title: () => tr('codeStudio.gitConflicts', 'Merge conflicts'), buttons: [] },
        staged: {
            title: () => tr('codeStudio.gitStagedTitle', 'Staged'),
            buttons: [['unstage-all', 'unstage', filtered => (filtered ? tr('codeStudio.gitUnstageShown', 'Unstage the files shown') : tr('codeStudio.gitUnstageEvery', 'Unstage all')), changes => unstageGitChanges(changes)]]
        },
        changes: {
            title: () => tr('codeStudio.changes', 'Changes'),
            buttons: [
                ['discard-all', 'discard', filtered => (filtered ? tr('codeStudio.gitDiscardShown', 'Discard the changes shown') : tr('codeStudio.gitDiscardAll', 'Discard all changes')), changes => discardGitChanges(changes)],
                ['stage-all', 'stage', filtered => (filtered ? tr('codeStudio.gitStageShown', 'Stage the files shown') : tr('codeStudio.gitStageEvery', 'Stage all')), changes => stageGitPaths(changes.map(change => change.path))]
            ]
        }
    };

    function buildGitLists(host) {
        host.innerHTML = '<div class="cs-git-clean cs-empty" data-git-clean hidden></div>';
        const lists = state.gitLists = {};
        Object.entries(GIT_SECTIONS).forEach(([kind, section]) => {
            const { element, body } = gitSection(host, kind, section.title(), section.buttons.map(([id, icon, , run]) => [id, icon, () => run(gitShownChanges(kind))]));
            body.setAttribute('role', 'grid');
            body.setAttribute('aria-multiselectable', 'true');
            body.setAttribute('aria-label', section.title());
            lists[kind] = createRowList(body, {
                scroller: host, select: true, create: createGitRow, update: updateGitRow,
                activate: openGitRow, key: onGitRowKey, leave: step => leaveGitList(kind, step), emptied: () => leaveGitList(kind, 1),
                menu: (event, item) => openMenu(event, gitRowItems(item))
            });
            lists[kind].element = element;
        });
        buildGitStashes(host);
        host.addEventListener('dblclick', bind(event => {
            // A second click keeps the tab with the changes; the next file opens in one of its own.
            if (event.target.closest('[data-git-file]') && !event.target.closest('button') && activeDiff()) keepTab(activeTab());
        }));
    }

    function disposeGitLists() {
        Object.values(state.gitLists || {}).forEach(list => list.dispose());
        state.gitLists = null;
    }

    // Head and body of a section. The choice to fold it is remembered with the layout.
    function gitSection(host, kind, title, buttons, { closed } = {}) {
        const element = document.createElement('section');
        element.className = 'cs-section cs-git-section';
        element.dataset.gitSection = kind;
        element.innerHTML = `<div class="cs-git-section-bar"><button type="button" class="cs-section-head" data-git-section-toggle>${csIcon('chevron-down', 12)}<span class="cs-git-section-title">${esc(title)}</span><span class="cs-count"></span></button>
            <span class="cs-git-section-actions">${buttons.map(([id, icon]) => `<button type="button" class="cs-iconbtn is-small" data-git-${id} data-git-write>${csIcon(icon, 14)}</button>`).join('')}</span></div>
            <div class="cs-git-rows" data-git-rows></div>`;
        const toggle = element.querySelector('[data-git-section-toggle]');
        const body = element.querySelector('[data-git-rows]');
        const name = 'git-' + kind;
        const draw = () => {
            const open = closed ? sectionIsOpen(name) : state.layout.sections[name] !== false;
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            body.hidden = !open;
        };
        toggle.addEventListener('click', bind(() => {
            setSectionOpen(name, body.hidden);
            draw();
            if (!body.hidden) renderGitLists();
            if (!body.hidden && kind === 'stash') refreshGitStashes();
        }));
        buttons.forEach(([id, , run]) => element.querySelector(`[data-git-${id}]`).addEventListener('click', bind(run)));
        draw();
        host.append(element);
        return { element, body };
    }

    /* ---- Filter ---- */

    function gitFilterMarkup() {
        const label = tr('codeStudio.gitFilter', 'Filter files');
        return `<div class="cs-git-filter-row" data-git-filter-row hidden><div class="cs-field">${csIcon('filter', 13)}<input type="search" data-git-filter placeholder="${esc(label)}" aria-label="${esc(label)}" autocomplete="off" spellcheck="false"></div></div>`;
    }

    function wireGitFilter(host) {
        const input = host.querySelector('[data-git-filter]');
        input.addEventListener('input', bind(() => {
            state.gitReview.filter = input.value;
            shellPart('[data-git-lists]').scrollTop = 0;
            renderGitLists();
        }));
        input.addEventListener('keydown', bind(event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                closeGitFilter();
            } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                leaveGitList('', 1);
            }
        }));
    }

    function gitShownChanges(kind) {
        const changes = gitChangeGroups()[kind];
        const query = state.gitReview.filter.trim().toLowerCase();
        return query ? changes.filter(change => [change.path, change.original].some(path => path.toLowerCase().includes(query))) : changes;
    }

    function openGitFilter() {
        state.gitReview.filterOpen = true;
        showView('git');
        renderGitLists();
        shellPart('[data-git-filter]').focus();
    }

    function closeGitFilter() {
        state.gitReview.filterOpen = false;
        state.gitReview.filter = '';
        renderGitLists();
        leaveGitList('', 1);
    }

    /* ---- Drawing ---- */

    function renderGitLists() {
        const lists = state.gitLists;
        const host = shellPart('[data-git-lists]');
        if (!lists || !host) return;
        const review = state.gitReview;
        const groups = gitChangeGroups();
        const total = state.gitChanges.length;
        const row = shellPart('[data-git-filter-row]');
        row.hidden = !(total > GIT_FILTER_FROM || review.filter || review.filterOpen) || !total;
        const input = row.querySelector('input');
        if (input.value !== review.filter) input.value = review.filter;
        const filtered = !!review.filter.trim();
        Object.entries(GIT_SECTIONS).forEach(([kind, section]) => {
            const list = lists[kind];
            const shown = gitShownChanges(kind);
            list.element.hidden = !groups[kind].length;
            setText(list.element.querySelector('.cs-count'), filtered ? `${shown.length}/${groups[kind].length}` : String(groups[kind].length));
            section.buttons.forEach(([id, , title]) => {
                const button = list.element.querySelector(`[data-git-${id}]`);
                setGitTitle(button, title(filtered));
                setAttribute(button, 'data-git-blocked', shown.length ? null : tr('codeStudio.noResults', 'No results found'));
            });
            // A folded list has no size and draws nothing.
            list.set(shown.map(change => ({ key: change.path, kind, change })));
        });
        renderGitStashes();
        renderGitClean(host.querySelector('[data-git-clean]'), !total && !review.operation);
        updateGitControls();
    }

    // Nothing to commit is good news. What was committed last stands there, the button above has the next step.
    function renderGitClean(host, clean) {
        host.hidden = !clean;
        if (!clean) return;
        const [last] = state.gitLog;
        const html = `${csIcon(last ? 'success' : 'git', 28)}<div class="cs-empty-title">${esc(last ? tr('codeStudio.gitCleanTitle', 'Everything is committed') : tr('codeStudio.gitEmpty', 'No commits yet'))}</div>`
            + (last ? `<button type="button" class="cs-btn is-ghost cs-git-last" title="${esc(tr('codeStudio.gitShowCommit', 'Show commit'))}"><span>${signHTML(last.message)}</span><small>${esc(gitRelativeDate(last.date))}</small></button>`
                : `<div class="cs-empty-hint">${esc(tr('codeStudio.gitEmptyHint', 'Create a file, it will appear here.'))}</div>`);
        if (host.csHtml === html) return;
        host.csHtml = html;
        host.innerHTML = html;
        if (last) host.querySelector('button').addEventListener('click', bind(() => openGitCommit(last.hash)));
    }

    function createGitRow() {
        const row = document.createElement('div');
        row.className = 'cs-row cs-git-row';
        row.setAttribute('role', 'row');
        row.innerHTML = `<span class="cs-git-file" role="gridcell"><span class="cs-git-badge"></span><span class="cs-git-name"></span><span class="cs-git-folder"></span></span>
            <span class="cs-git-numbers" role="gridcell"></span><span class="cs-git-status" role="gridcell"></span><span class="cs-git-row-actions" role="gridcell"></span>`;
        return row;
    }

    // The rows of what is open in front are marked. Another tab in front takes the mark away.
    function refreshGitRows() {
        Object.values(state.gitLists || {}).forEach(list => list.refresh());
        if (state.gitHistoryList) state.gitHistoryList.refresh();
    }

    on('file-open', refreshGitRows);
    on('editor-focus', refreshGitRows);

    function gitRowIsOpen(test) {
        const tab = activeTab();
        return !!tab && !!tab.kind && tab.repository === state.gitRepository && test(tab);
    }

    // The words for the letter, for the tooltip and for a screen reader.
    function gitStatusText(change, code) {
        if (change.conflict) {
            return {
                both: tr('codeStudio.gitBothChanged', 'changed on both sides'), 'ours-deleted': tr('codeStudio.gitOursDeleted', 'deleted here, changed on the other side'),
                'theirs-deleted': tr('codeStudio.gitTheirsDeleted', 'changed here, deleted on the other side'), 'both-deleted': tr('codeStudio.gitBothDeleted', 'deleted on both sides')
            }[GIT_MODEL.conflictKind(change)];
        }
        return {
            U: tr('codeStudio.gitStateNew', 'new'), A: tr('codeStudio.gitStateAdded', 'added'), D: tr('codeStudio.gitStateDeleted', 'deleted'), R: tr('codeStudio.gitStateRenamed', 'renamed'),
            C: tr('codeStudio.gitStateCopied', 'copied'), T: tr('codeStudio.gitStateType', 'type changed')
        }[code] || tr('codeStudio.gitStateChanged', 'changed');
    }

    function updateGitRow(row, item) {
        const { change, kind } = item;
        const staged = kind === 'staged';
        const code = GIT_MODEL.statusCode(change, staged);
        const { name, folder } = GIT_MODEL.splitPath(change.path);
        const renamed = change.original && staged ? change.original : '';
        const text = gitStatusText(change, code);
        const numbers = kind === 'conflicts' ? null : state.gitReview.numbers[kind].get(change.path);
        row.classList.toggle('is-active', gitRowIsOpen(tab => tab.kind === 'diff' && tab.gitPath === change.path && tab.staged === staged));
        setAttribute(row, 'data-git-file', change.path);
        setAttribute(row, 'data-git-staged', staged ? 'true' : 'false');
        setAttribute(row, 'data-git-kind', GIT_MODEL.statusKind(code));
        setAttribute(row, 'title', `${renamed ? signName(renamed) + ' → ' : ''}${signName(change.path)}\n${text}`);
        setAttribute(row, 'aria-label', [change.path, text, numbers && !numbers.binary ? `+${numbers.added} −${numbers.removed}` : ''].filter(Boolean).join(', '));
        const badge = row.querySelector('.cs-git-badge');
        if (badge.dataset.path !== name) {
            badge.dataset.path = name;
            badge.innerHTML = name.endsWith('/') ? csIcon('folder', 16) : fileBadge(name);
        }
        drawFileName(row.querySelector('.cs-git-name'), name);
        setText(row.querySelector('.cs-git-folder'), renamed ? '← ' + renamed : folder);
        drawGitNumbers(row.querySelector('.cs-git-numbers'), numbers);
        // "M" for a file with numbers says nothing new.
        setText(row.querySelector('.cs-git-status'), code === 'M' && numbers ? '' : code);
        drawGitRowActions(row, item, code);
    }

    function drawGitNumbers(host, numbers) {
        const text = !numbers ? '' : numbers.binary ? 'binary' : `${numbers.added}/${numbers.removed}`;
        if (host.dataset.numbers === text) return;
        host.dataset.numbers = text;
        host.innerHTML = !numbers ? '' : numbers.binary ? esc(tr('codeStudio.gitBinaryShort', 'binary'))
            : (numbers.added ? `<b>+${numbers.added}</b>` : '') + (numbers.removed ? `<i>−${numbers.removed}</i>` : '');
    }

    // [data attribute, icon, title, run] of the buttons of a row, in the order in which they stand.
    function gitRowActions(item, code) {
        const { change, kind } = item;
        const file = code !== 'D' && change.worktree !== 'D' && !change.path.endsWith('/');
        const open = file && ['open', 'file', tr('codeStudio.gitOpenFile', 'Open file'), entry => openGitSource(entry.change.path), false];
        if (kind === 'conflicts') return [open, ['resolve', 'resolve', tr('codeStudio.gitResolveMenu', 'Resolve'), (entry, button) => openMenu(button, gitResolveItems(entry.change), { placement: 'bottom-end' }), true]].filter(Boolean);
        if (kind === 'staged') return [open, ['unstage', 'unstage', tr('codeStudio.gitUnstageOne', 'Unstage'), entry => unstageGitChanges([entry.change]), true]].filter(Boolean);
        return [
            open, ['discard', 'discard', GIT_MODEL.isUntracked(change) ? tr('codeStudio.gitDeleteNew', 'Delete new file') : tr('codeStudio.gitDiscardOne', 'Discard changes'), entry => discardGitChanges([entry.change]), true],
            ['stage', 'stage', tr('codeStudio.gitStageOne', 'Stage'), entry => stageGitPaths([entry.change.path]), true]
        ].filter(Boolean);
    }

    function drawGitRowActions(row, item, code) {
        const host = row.querySelector('.cs-git-row-actions');
        const actions = gitRowActions(item, code);
        host.csItem = item;
        syncChildren(host, actions.map(action => ({ key: action[0], action })), ({ action }) => {
            const [id, icon, , , writes] = action;
            const button = studioButton('cs-iconbtn is-small', () => gitRowActions(host.csItem, GIT_MODEL.statusCode(host.csItem.change, host.csItem.kind === 'staged')).find(entry => entry[0] === id)[3](host.csItem, button));
            button.tabIndex = -1;
            if (writes) button.dataset.gitWrite = id === 'stage' || id === 'unstage' ? 'next' : '';
            if (id === 'resolve') button.setAttribute('aria-haspopup', 'menu');
            button.innerHTML = csIcon(icon, 14);
            return button;
        }, (button, { action }) => {
            setAttribute(button, 'data-git-' + action[0], item.change.path);
            if (action[4]) setGitTitle(button, action[2]);
            else {
                setAttribute(button, 'title', action[2]);
                setAttribute(button, 'aria-label', action[2]);
            }
        });
    }

    /* ---- Using the rows ---- */

    // The keyboard stays in the list, so the next file is one arrow key away. A click does the same.
    async function openGitRow(item) {
        const { change, kind } = item;
        const list = state.gitLists[kind];
        if (kind === 'conflicts') {
            openGitConflict(change);
            return;
        }
        const shown = openGitDiff(change.path, kind === 'staged', { preview: true });
        const index = list.items.findIndex(entry => entry.key === item.key);
        if (index >= 0 && gitViewIsVisible()) list.focus(index);
        await shown;
    }

    // The neighbour above or below, across the borders of the sections.
    function leaveGitList(kind, step) {
        const order = ['conflicts', 'staged', 'changes', 'stash'];
        const lists = state.gitLists;
        for (let at = order.indexOf(kind) + step; at >= 0 && at < order.length; at += step) {
            const list = lists[order[at]];
            if (list.items.length && list.element.offsetParent && !list.element.querySelector('[data-git-rows]').hidden && list.focus(step > 0 ? 0 : list.items.length - 1)) return;
        }
        if (kind && step > 0 && !order.some(name => lists[name].element.contains(document.activeElement))) {
            // The last row of the last list went away: up again, or into the message.
            for (const name of [...order].reverse()) {
                if (name !== kind && lists[name].items.length && lists[name].element.offsetParent && lists[name].focus(lists[name].items.length - 1)) return;
            }
        }
        if (kind && (step < 0 || document.activeElement === document.body)) focusGitView();
    }

    function onGitRowKey(event, item) {
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
        const chosen = state.gitLists[item.kind].selection(item).map(entry => entry.change);
        if (event.key === ' ') {
            if (item.kind === 'staged') unstageGitChanges(chosen);
            else if (item.kind === 'changes') stageGitPaths(chosen.map(change => change.path));
            else openMenu(event.target, gitResolveItems(item.change));
            return true;
        }
        if (event.key === 'Delete' && item.kind === 'changes') {
            discardGitChanges(chosen);
            return true;
        }
        if (event.key === 'Escape') {
            focusGitView();
            return true;
        }
        return false;
    }

    function gitRowItems(item) {
        const { change, kind } = item;
        const chosen = state.gitLists[kind].selection(item).map(entry => entry.change);
        const many = chosen.length > 1;
        const reason = gitBlockedReason();
        const locked = { disabled: !!reason, reason };
        const file = !many && change.worktree !== 'D' && !change.path.endsWith('/');
        const path = GIT_MODEL.workspacePath(state.gitRepository, change.path);
        return [
            !many && kind !== 'conflicts' && { label: tr('codeStudio.gitShowChanges', 'Show changes'), icon: 'diff', run: () => openGitDiff(change.path, kind === 'staged') },
            file && { label: tr('codeStudio.gitOpenFile', 'Open file'), icon: 'file', run: () => (kind === 'conflicts' ? openGitConflict(change) : openGitSource(change.path)) },
            { type: 'separator' },
            ...(kind === 'conflicts' && !many ? gitResolveItems(change) : []),
            kind === 'staged' && { label: many ? tr('codeStudio.gitUnstageMany', 'Unstage {{count}} files', { count: chosen.length }) : tr('codeStudio.gitUnstageOne', 'Unstage'), icon: 'unstage', ...locked, run: () => unstageGitChanges(chosen) },
            kind === 'changes' && { label: many ? tr('codeStudio.gitStageMany', 'Stage {{count}} files', { count: chosen.length }) : tr('codeStudio.gitStageOne', 'Stage'), icon: 'stage', ...locked, run: () => stageGitPaths(chosen.map(entry => entry.path)) },
            kind === 'changes' && {
                label: many ? tr('codeStudio.gitDiscardMany', 'Discard {{count}} changes', { count: chosen.length }) : GIT_MODEL.isUntracked(change) ? tr('codeStudio.gitDeleteNew', 'Delete new file') : tr('codeStudio.gitDiscardOne', 'Discard changes'),
                icon: 'discard', danger: true, ...locked, run: () => discardGitChanges(chosen)
            },
            { type: 'separator' },
            !many && !GIT_MODEL.isUntracked(change) && { label: tr('codeStudio.gitFileHistoryShort', 'File history'), icon: 'git-history', run: () => showGitFileHistory(path) },
            { label: many ? tr('codeStudio.copyPaths', 'Copy paths') : tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', run: () => copyTextToClipboard(chosen.map(entry => searchResultLabel(GIT_MODEL.workspacePath(state.gitRepository, entry.path))).join('\n')) }
        ].filter(Boolean);
    }
