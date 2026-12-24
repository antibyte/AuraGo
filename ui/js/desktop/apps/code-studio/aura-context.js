    // Aura: what goes along with a message. The chips above the field show it, and the first one takes the open file out again.

    // 'local' or the id of a saved folder on another computer.
    function agentWorkspaceId() {
        const id = state && state.workspaceId;
        return typeof id === 'string' && id ? id : 'local';
    }

    function auraFileLeftOut(tab) {
        return !!tab && state.agentLeftOut === tab.path;
    }

    function codeStudioAgentContext() {
        const open = activeTab();
        const tab = auraFileLeftOut(open) ? null : open;
        const cursor = tab ? codeStudioCursor() : { line: 0, column: 0 };
        const selection = tab ? codeStudioSelection() : { text: '' };
        const content = tab ? editorValue(tab) : '';
        return {
            source: 'code-studio',
            workspace_id: agentWorkspaceId(),
            current_file: tab && !isVirtualTab(tab) ? tab.path : '',
            current_language: tab ? tab.language : '',
            current_content: selection.text ? '' : content,
            cursor_line: cursor.line,
            cursor_column: cursor.column,
            selected_text: selection.text,
            open_files: state.openTabs.filter(item => !isVirtualTab(item) && !auraFileLeftOut(item)).map(item => item.path)
        };
    }

    function auraContextItems() {
        const tab = activeTab();
        if (!isSourceTab(tab)) return [];
        const out = auraFileLeftOut(tab);
        const items = [{ key: 'file', badge: tab.path, text: baseName(tab.path), pressed: !out, run: toggleAuraFile,
            title: out ? tr('codeStudio.auraFileOut', '{{file}} stays out. Press to send it along.', { file: tab.path }) : tr('codeStudio.auraFileIn', '{{file}} goes along. Press to leave it out.', { file: tab.path }) }];
        if (out) return items;
        const selection = codeStudioSelection();
        const view = focusedEditorView(tab);
        if (selection.text && view && view.state && view.state.doc) {
            const from = view.state.doc.lineAt(selection.from).number;
            const last = view.state.doc.lineAt(selection.to);
            // A selection that ends at the start of a line does not hold that line.
            const to = last.from === selection.to && last.number > from ? last.number - 1 : last.number;
            const text = from === to ? tr('codeStudio.agentLine', 'Line {{line}}', { line: from }) : tr('codeStudio.agentLines', 'Lines {{from}} to {{to}}', { from, to });
            items.push({ key: 'lines', text, title: tr('codeStudio.auraOnlySelection', 'Only the selected lines go along.') });
        }
        const problems = (state.problems || []).filter(problem => problem.file === tab.path && (problem.severity === 'error' || problem.severity === 'warning'));
        if (problems.length) {
            const errors = problems.filter(problem => problem.severity === 'error').length;
            const count = errors || problems.length;
            const text = errors ? (count === 1 ? tr('codeStudio.auraOneError', '1 error') : tr('codeStudio.auraErrors', '{{count}} errors', { count }))
                : count === 1 ? tr('codeStudio.auraOneWarning', '1 warning') : tr('codeStudio.auraWarnings', '{{count}} warnings', { count });
            items.push({ key: 'problems', tone: errors ? 'danger' : '', text, title: tr('codeStudio.auraTakeProblems', 'Write them into the task'), run: () => takeAuraProblems(problems) });
        }
        return items;
    }

    function toggleAuraFile() {
        const tab = activeTab();
        state.agentLeftOut = auraFileLeftOut(tab) ? '' : tab.path;
        renderAgentContext();
    }

    // The messages of a compiler are text from outside, so they go into the field where the user reads them before sending.
    function takeAuraProblems(problems) {
        const lines = problems.slice(0, 10).map(problem => tr('codeStudio.auraProblemLine', 'Line {{line}}: {{message}}', { line: problem.line, message: problem.message }));
        const task = tr('codeStudio.auraFixTask', 'Fix this in {{file}}:', { file: baseName(problems[0].file) }) + '\n' + lines.join('\n');
        addAuraTask(task);
    }

    function renderAgentContext() {
        const aura = state && state.aura;
        if (!aura) return;
        const items = auraContextItems();
        aura.chips.hidden = !items.length;
        syncChildren(aura.chips, items, item => {
            const chip = item.run ? studioButton('cs-chip', () => chip.auraRun()) : Object.assign(document.createElement('span'), { className: 'cs-chip' });
            chip.dataset.chip = item.key;
            chip.innerHTML = '<span class="cs-chip-badge"></span><span class="cs-row-label"></span>';
            return chip;
        }, (chip, item) => {
            chip.auraRun = item.run;
            const badge = chip.firstElementChild;
            if (badge.dataset.path !== (item.badge || '')) {
                badge.dataset.path = item.badge || '';
                badge.innerHTML = item.badge ? fileBadge(item.badge) : '';
            }
            setText(chip.lastElementChild, item.text);
            setAttribute(chip, 'title', item.title);
            setAttribute(chip, 'data-cs-tone', item.tone || null);
            if (item.pressed !== undefined) setAttribute(chip, 'aria-pressed', String(item.pressed));
        });
        aura.list.querySelectorAll('[data-code-insert]').forEach(button => { if (!button.closest('.is-growing')) updateAuraInsert(button); });
        updateQuickActions();
    }

    ['selection', 'editor-focus', 'layout', 'problems'].forEach(event => on(event, renderAgentContext)); // and renderTabs()
