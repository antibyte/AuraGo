    // Aura: what goes along with a message. The chips above the field show it, and the first one takes the open file out again.

    // 'local' or the id of a saved folder on another computer.
    function agentWorkspaceId() {
        const id = state && state.workspaceId;
        return typeof id === 'string' && id ? id : 'local';
    }

    function auraFileLeftOut(tab) {
        return !!tab && state.aura.leftOut === tab.path;
    }

    // mode and attachments: of the request, see askAura().
    function codeStudioAgentContext({ mode = '', attachments = [] } = {}) {
        const open = activeTab();
        const tab = auraFileLeftOut(open) ? null : open;
        const cursor = tab ? codeStudioCursor() : { line: 0, column: 0 };
        const selection = tab ? codeStudioSelection() : { text: '' };
        const content = tab ? editorValue(tab) : '';
        // Both are left out together: one of them alone can show too little of a key.
        const hidden = !!tab && [content, selection.text].some(text => holdsCredentials(tab.path, text));
        return {
            source: 'code-studio',
            workspace_id: agentWorkspaceId(),
            current_file: tab && !isVirtualTab(tab) ? tab.path : '',
            current_language: tab ? tab.language : '',
            current_content: selection.text || hidden ? '' : content,
            cursor_line: cursor.line,
            cursor_column: cursor.column,
            selected_text: hidden ? '' : selection.text,
            open_files: state.openTabs.filter(item => !isVirtualTab(item) && !auraFileLeftOut(item)).map(item => item.path),
            ...(mode === 'ask' && { mode }),
            ...(attachments.length && { attachments: attachments.map(withoutCredentials) })
        };
    }

    // Aura gets to know that there is such a file, and nothing of what is in it.
    function withoutCredentials(item) {
        return holdsCredentials(item.path, item.text) ? { ...item, text: undefined } : item;
    }

    function auraContextItems() {
        return [...auraFileItems(), ...state.aura.attachments.map((item, index) => ({
            key: 'attachment' + index, badge: item.path && item.kind === 'file' ? item.path : '', text: item.label || baseName(item.path || '') || item.kind,
            title: tr('codeStudio.auraTakeOut', 'Goes along. Press to take it out.'), run() {
                state.aura.attachments.splice(state.aura.attachments.indexOf(item), 1);
                renderAgentContext();
            }
        }))];
    }

    function auraFileItems() {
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
        state.aura.leftOut = auraFileLeftOut(tab) ? '' : tab.path;
        renderAgentContext();
    }

    // The messages of a compiler are text from outside, so they go into the field where the user reads them before sending.
    function takeAuraProblems(problems) {
        const lines = problems.slice(0, 10).map(problem => tr('codeStudio.auraProblemLine', 'Line {{line}}: {{message}}', { line: problem.line, message: problem.message }));
        const task = tr('codeStudio.auraFixTask', 'Fix this in {{file}}:', { file: baseName(problems[0].file) }) + '\n' + lines.join('\n');
        askAura({ text: task });
    }

    function renderAgentContext() {
        const panel = state && state.auraPanel;
        if (!panel) return;
        const items = auraContextItems();
        panel.chips.hidden = !items.length;
        syncChildren(panel.chips, items, item => {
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
        panel.list.querySelectorAll('[data-code-insert]').forEach(button => { if (!button.closest('.is-growing')) updateAuraInsert(button); });
        updateQuickActions();
    }

    ['selection', 'editor-focus', 'layout', 'problems'].forEach(event => on(event, renderAgentContext)); // and renderTabs()
