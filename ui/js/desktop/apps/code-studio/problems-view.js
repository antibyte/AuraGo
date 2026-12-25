    // The problem list of the bottom dock: a filter with a switch for each kind, and below it the problems by file. The rows
    // come from problems-model.js, the problems themselves from problems.js.

    const PROBLEM_KINDS = {
        error: { icon: 'error', one: () => tr('codeStudio.oneError', '1 error'), many: count => tr('codeStudio.countErrors', '{{count}} errors', { count }) },
        warning: { icon: 'warning', one: () => tr('codeStudio.oneWarning', '1 warning'), many: count => tr('codeStudio.countWarnings', '{{count}} warnings', { count }) },
        info: { icon: 'info', one: () => tr('codeStudio.oneHint', '1 hint'), many: count => tr('codeStudio.countHints', '{{count}} hints', { count }) }
    };

    // What the user has chosen in the list. It lasts as long as the window.
    function problemsChoice() {
        if (!state.problemsChoice) state.problemsChoice = { query: '', hidden: new Set(), folded: new Set() };
        return state.problemsChoice;
    }

    function problemFileLabel(file) {
        return !file || file === WORKSPACE_ROOT ? '' : searchResultLabel(file);
    }

    function mountProblemsView(host) {
        host.classList.add('cs-problems');
        host.dataset.problemsPanel = '';
        const filter = tr('codeStudio.problemsFilter', 'Filter problems');
        host.innerHTML = `<div class="cs-problems-bar" data-problems-bar>
                <div class="cs-field">${csIcon('filter', 14)}<input type="text" data-problems-filter placeholder="${esc(filter)}" aria-label="${esc(filter)}" spellcheck="false" autocomplete="off" autocapitalize="off"><button type="button" class="cs-iconbtn is-small" data-problems-filter-clear title="${esc(tr('codeStudio.clearFilter', 'Clear the filter'))}" aria-label="${esc(tr('codeStudio.clearFilter', 'Clear the filter'))}" hidden>${csIcon('close', 12)}</button></div>
                <div class="cs-problems-kinds" role="group" aria-label="${esc(tr('codeStudio.problemsKinds', 'Kinds that are shown'))}">${Object.entries(PROBLEM_KINDS).map(([kind, { icon }]) =>
                    `<button type="button" class="cs-btn is-ghost is-small cs-problems-kind" data-problems-kind="${kind}">${csIcon(icon, 14)}<span></span></button>`).join('')}</div>
            </div>
            <div class="cs-problems-scroll cs-scroll">
                <div class="cs-search-list cs-problems-list" role="treegrid" aria-label="${esc(tr('codeStudio.panelProblems', 'Problems'))}"></div>
                <div class="cs-problems-cut" data-problems-cut hidden></div>
            </div>
            <div class="cs-empty" data-problems-empty hidden></div>`;
        const input = host.querySelector('[data-problems-filter]');
        const changed = query => {
            problemsChoice().query = query;
            renderProblemsPanel();
        };
        input.addEventListener('input', bind(() => changed(input.value)));
        input.addEventListener('keydown', bind(event => {
            if (event.isComposing) return;
            if (event.key === 'ArrowDown' && state.problemsList.items.length) state.problemsList.focus(0);
            else if (event.key === 'Escape' && input.value) changed('');
            else if (event.key === 'Escape') focusEditor();
            else return;
            event.preventDefault();
            event.stopPropagation();
        }));
        host.querySelector('[data-problems-filter-clear]').addEventListener('click', bind(() => {
            changed('');
            input.focus();
        }));
        host.querySelectorAll('[data-problems-kind]').forEach(button => button.addEventListener('click', bind(() => {
            const { hidden } = problemsChoice();
            if (!hidden.delete(button.dataset.problemsKind)) hidden.add(button.dataset.problemsKind);
            renderProblemsPanel();
        })));
        const list = state.problemsList = createRowList(host.querySelector('.cs-problems-list'), {
            scroller: host.querySelector('.cs-problems-scroll'),
            sticky: item => item.kind === 'file',
            create: createProblemRow,
            update: updateProblemRow,
            activate: item => (item.kind === 'file' ? foldProblems(item) : jumpToProblem(item.problem)),
            menu: (event, item) => openMenu(event, () => problemRowMenu(item)),
            key: onProblemKey,
            leave: step => { if (step < 0) input.focus(); },
            emptied: () => input.focus()
        });
        renderProblemsPanel();
        return {
            update: renderProblemsPanel,
            focus() {
                if (list.items.length) list.focus(list.active);
                else if (!host.querySelector('[data-problems-bar]').hidden) input.focus();
                else (host.querySelector('[data-problems-empty] button') || host).focus({ preventScroll: true });
            },
            actions: problemsActions,
            dispose: () => list.dispose()
        };
    }

    function problemsActions() {
        const { rows } = problemsShown();
        const heads = rows.filter(row => row.kind === 'file');
        const folded = heads.length > 0 && heads.every(row => !row.open);
        const fold = folded ? tr('codeStudio.expandAll', 'Expand all') : tr('codeStudio.collapseAll', 'Collapse all');
        return [
            {
                id: 'run-checks', icon: state.diagnosticsRunning ? 'loading' : 'test', disabled: state.diagnosticsRunning || !commandAvailable('run-checks'),
                title: state.diagnosticsRunning ? tr('codeStudio.diagnosticsRunning', 'Checking…') : titleWithReason(commandTitle('run-checks'), 'run-checks'), run: () => runCommand('run-checks')
            },
            {
                id: 'fold', icon: folded ? 'expand-all' : 'collapse-all', title: fold, disabled: !heads.length,
                run() {
                    problemsChoice().folded = new Set(folded ? [] : heads.map(row => row.name));
                    renderProblemsPanel();
                }
            },
            { id: 'clear', icon: 'trash', title: tr('codeStudio.clearPanel', 'Clear'), disabled: !state.problems.length, run: clearProblems }
        ];
    }

    function problemsShown() {
        return window.CodeStudioProblemsModel.problemRows({ problems: state.problems || [], label: problemFileLabel, ...problemsChoice() });
    }

    /* ---- Rows ---- */

    function createProblemRow(item) {
        const row = document.createElement('div');
        row.setAttribute('role', 'row');
        if (item.kind === 'file') {
            row.className = 'cs-row cs-search-file';
            row.innerHTML = `<span class="cs-search-main" role="gridcell"><span class="cs-search-fold">${csIcon('chevron-down', 12)}</span>${item.path ? fileBadge(item.path) : ''}<strong></strong><span class="cs-row-label"></span></span><span class="cs-problem-actions" role="gridcell"></span><span class="cs-count" role="gridcell"></span>`;
            return row;
        }
        row.className = 'cs-row cs-problem';
        row.innerHTML = `<span class="cs-problem-icon"></span><span class="cs-problem-message" role="gridcell"></span><span class="cs-problem-source" role="gridcell"></span><span class="cs-problem-actions" role="gridcell"></span><span class="cs-problem-place" role="gridcell"></span>`;
        if (LSP_ACT_SOURCES.has(item.problem.source)) {
            const title = tr('codeStudio.problemFix', 'Quick fix');
            const fix = studioButton('cs-iconbtn is-small', event => {
                const { key } = event.currentTarget.closest('[data-row]').dataset;
                quickFixProblem(state.problemsList.items.find(entry => entry.key === key));
            });
            fix.innerHTML = csIcon('quick-fix', 14);
            fix.dataset.problemFix = '';
            fix.tabIndex = -1;
            fix.setAttribute('aria-label', title);
            row.querySelector('.cs-problem-actions').append(fix);
        }
        return row;
    }

    function updateProblemRow(row, item) {
        setAttribute(row, 'aria-level', item.kind === 'file' ? 1 : 2);
        if (item.kind === 'file') {
            const folder = item.name.includes('/') ? item.name.slice(0, item.name.lastIndexOf('/')) : '';
            setAttribute(row, 'aria-expanded', String(item.open));
            setAttribute(row, 'title', item.name || null);
            drawFileName(row.querySelector('strong'), item.name ? baseName(item.name) : tr('codeStudio.problemWorkspace', 'Workspace'));
            setText(row.querySelector('.cs-row-label'), folder);
            setText(row.querySelector('.cs-count'), formatNumber(item.count));
            setAttribute(row.querySelector('.cs-count'), 'title', problemKindsText(item.counts));
            if (item.path) drawFileFix(row.querySelector('.cs-problem-actions'));
            return;
        }
        const { problem } = item;
        const place = item.name ? `${problem.line}:${problem.column}` : '';
        const icon = row.querySelector('.cs-problem-icon');
        setAttribute(row, 'data-severity', problem.severity);
        setIcon(icon, PROBLEM_KINDS[problem.severity].icon, 14);
        setAttribute(icon, 'title', { error: tr('codeStudio.problemError', 'Error'), warning: tr('codeStudio.problemWarning', 'Warning'), info: tr('codeStudio.problemHint', 'Hint') }[problem.severity]);
        setText(row.querySelector('.cs-problem-message'), problem.message);
        setText(row.querySelector('.cs-problem-source'), problem.source);
        setText(row.querySelector('.cs-problem-place'), place);
        setAttribute(row, 'title', [problem.message, [item.name && `${item.name}:${place}`, problem.source].filter(Boolean).join('  ')].filter(Boolean).join('\n'));
        drawProblemFix(row.querySelector('.cs-problem-actions'), problem);
        const fix = row.querySelector('[data-problem-fix]');
        if (!fix) return;
        const reason = canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        fix.disabled = !!reason;
        setAttribute(fix, 'title', [tr('codeStudio.problemFix', 'Quick fix'), reason].filter(Boolean).join('\n'));
    }

    function foldProblems(item, open = !item.open) {
        const { folded } = problemsChoice();
        if (open) folded.delete(item.name);
        else folded.add(item.name);
        renderProblemsPanel();
    }

    // Like in a tree: Left folds or goes to the head, Right unfolds.
    function onProblemKey(event, item, index) {
        if (event.altKey || event.shiftKey) return false;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && item.problem && !String(document.getSelection())) {
            copyTextToClipboard(problemText(item));
            return true;
        }
        if ((event.ctrlKey || event.metaKey) && event.key === '.' && item.problem && LSP_ACT_SOURCES.has(item.problem.source)) {
            quickFixProblem(item);
            return true;
        }
        if (event.ctrlKey || event.metaKey) return false;
        if (event.key === 'Escape') {
            shellPart('[data-problems-filter]').focus();
            return true;
        }
        if (event.key === ' ' && item.kind === 'file') {
            foldProblems(item);
            return true;
        }
        if (event.key === 'ArrowLeft') {
            if (item.kind === 'file' && item.open) foldProblems(item, false);
            else if (item.kind !== 'file') state.problemsList.focus(state.problemsList.items.findLastIndex((entry, at) => at < index && entry.kind === 'file'));
            return true;
        }
        if (event.key === 'ArrowRight' && item.kind === 'file' && !item.open) {
            foldProblems(item, true);
            return true;
        }
        return false;
    }

    function problemText({ name, problem }) {
        return `${name ? `${name}:${problem.line}:${problem.column}: ` : ''}${problem.message}`;
    }

    function problemRowMenu(item) {
        if (item.kind === 'file') {
            return [
                { label: item.open ? tr('codeStudio.collapse', 'Collapse') : tr('codeStudio.expand', 'Expand'), run: () => foldProblems(item) },
                ...(item.path ? fileFixItems(item.path) : []),
                { label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', disabled: !item.name, run: () => copyTextToClipboard(item.name) }
            ];
        }
        const { problem } = item;
        const fixable = LSP_ACT_SOURCES.has(problem.source);
        return [
            { label: tr('codeStudio.openPlace', 'Open the place'), icon: 'file', disabled: !item.name, run: () => jumpToProblem(problem) },
            {
                label: tr('codeStudio.problemFix', 'Quick fix'), icon: 'quick-fix', shortcut: shortcutText('Ctrl+.'), disabled: !fixable || !canWrite(),
                reason: !canWrite() ? tr('codeStudio.readOnlyReason', 'The desktop is read-only.') : fixable ? '' : tr('codeStudio.problemFixNone', 'Only for problems of a language server'), run: () => quickFixProblem(item)
            },
            ...problemFixItems(problem),
            { type: 'separator' },
            { label: tr('codeStudio.copyMessage', 'Copy message'), icon: 'copy', shortcut: shortcutText('Ctrl+C'), run: () => copyTextToClipboard(problemText(item)) }
        ];
    }

    // The corrections of a language server open where the problem is.
    async function quickFixProblem(item) {
        const instance = state;
        if (!item || !item.problem || !canWrite()) return;
        await jumpToProblem(item.problem);
        if (!isLiveInstance(instance)) return;
        runWithInstance(instance, () => { if (activeTab() && activeTab().path === item.problem.file) lspQuickFixCommand(); });
    }

    /* ---- The view around the rows ---- */

    function problemKindsText(counts) {
        return Object.entries(PROBLEM_KINDS).filter(([kind]) => counts[kind]).map(([kind, words]) => (counts[kind] === 1 ? words.one() : words.many(formatNumber(counts[kind])))).join(', ');
    }

    function renderProblemsPanel() {
        const panel = viewHost('problems');
        const list = state.problemsList;
        if (!panel || !list || !panel.contains(panel.querySelector('.cs-problems-list'))) return;
        const { query, hidden } = problemsChoice();
        const problems = state.problems || [];
        const counts = window.CodeStudioProblemsModel.countKinds(problems);
        const { rows } = problemsShown();
        panel.querySelector('[data-problems-bar]').hidden = !problems.length;
        const input = panel.querySelector('[data-problems-filter]');
        if (input.value !== query) input.value = query;
        panel.querySelector('[data-problems-filter-clear]').hidden = !query;
        panel.querySelectorAll('[data-problems-kind]').forEach(button => {
            const kind = button.dataset.problemsKind;
            const count = counts[kind];
            setText(button.querySelector('span'), formatNumber(count));
            setAttribute(button, 'aria-pressed', String(!hidden.has(kind)));
            button.classList.toggle('is-none', !count);
            const words = count === 1 ? PROBLEM_KINDS[kind].one() : PROBLEM_KINDS[kind].many(formatNumber(count));
            setAttribute(button, 'aria-label', words);
            setAttribute(button, 'title', `${words}\n${hidden.has(kind) ? tr('codeStudio.problemsShow', 'Hidden. Click to show them') : tr('codeStudio.problemsHide', 'Click to hide them')}`);
        });
        list.set(rows);
        panel.querySelector('.cs-problems-scroll').hidden = !rows.length;
        const cut = panel.querySelector('[data-problems-cut]');
        cut.hidden = problems.length < MAX_PROBLEMS;
        setText(cut, cut.hidden ? '' : tr('codeStudio.problemsCut', 'Only the first {{count}} are listed.', { count: formatNumber(MAX_PROBLEMS) }));
        renderProblemsEmpty(panel.querySelector('[data-problems-empty]'), !rows.length, problems.length > 0);
        if (viewIsVisible('problems')) refreshHeads();
    }

    // Nothing in the list: because nothing is wrong, because it is being checked, or because the filter hides everything.
    function renderProblemsEmpty(empty, shown, filtered) {
        const checking = !!state.diagnosticsRunning;
        const why = !shown ? '' : filtered ? 'filter' : checking ? 'checking' : state.failedCheck ? `failed ${state.failedCheck}` : commandAvailable('run-checks') ? 'none' : 'locked';
        empty.hidden = !shown;
        if (empty.dataset.shown === why) return;
        empty.dataset.shown = why;
        const inside = empty.contains(document.activeElement);
        const page = (icon, text) => { empty.innerHTML = emptyPageParts(icon, '', text); };
        const action = (label, run) => {
            const actions = document.createElement('div');
            const button = studioButton('cs-btn is-small', run);
            actions.className = 'cs-empty-actions';
            button.textContent = label;
            actions.append(button);
            empty.append(actions);
        };
        if (why === 'filter') {
            page('filter', tr('codeStudio.problemsFiltered', 'The filter hides all problems'));
            action(tr('codeStudio.clearFilter', 'Clear the filter'), () => {
                Object.assign(problemsChoice(), { query: '', hidden: new Set() });
                renderProblemsPanel();
                focusView('problems');
            });
        } else if (why === 'checking') empty.innerHTML = `<span class="cs-loader" aria-hidden="true"></span><div class="cs-empty-hint">${esc(tr('codeStudio.diagnosticsRunning', 'Checking…'))}</div>`;
        else if (state.failedCheck && why) {
            page('warning', tr('codeStudio.checkFailed', '{{name}} ended with an error, see Output', { name: state.failedCheck }));
            action(tr('codeStudio.panelOutput', 'Output'), () => showView('output', { focus: true }));
        } else if (why) {
            page('success', tr('codeStudio.problemsNone', 'No problems found'));
            if (why === 'none') action(commandLabel('run-checks'), () => runCommand('run-checks'));
        } else empty.replaceChildren();
        if (inside) (empty.querySelector('button') || viewHost('problems')).focus({ preventScroll: true });
    }

    registerView({
        id: 'problems', dock: 'bottom', order: 20, icon: 'problems',
        title: () => tr('codeStudio.panelProblems', 'Problems'),
        badge: () => { const { errors, warnings } = problemCounts(); return errors + warnings ? formatNumber(errors + warnings) : ''; },
        mount: mountProblemsView
    });
    viewShortcutOf('problems', 'panel-problems');
