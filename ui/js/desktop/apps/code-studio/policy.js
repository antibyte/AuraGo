    // What a read-only desktop switches off, and what it says about it. The server refuses the same.

    // The writing actions by name; a command can say it itself with writes: true.
    function policyDisables(id, tab = activeTab()) {
        if (id === 'run-current') id = 'run';
        const writes = ['new-file', 'new-folder', 'save', 'save-all', 'upload', 'rename', 'delete', 'run', 'run-entry', 'new-terminal', 'comments', 'tests', 'refactor'];
        if (!canWrite() && (writes.includes(id) || !!commandTable.get(id)?.writes)) return true;
        return ['save', 'run', 'explain', 'comments', 'tests', 'refactor'].includes(id) && (!tab || isVirtualTab(id === 'save' && comparedTab(tab) || tab));
    }

    // Why a command cannot run now, for its tooltip.
    function unavailableReason(id, tab = activeTab()) {
        if (!policyDisables(id, tab)) return '';
        return policyDisables(id, { path: '' }) ? tr('codeStudio.readOnlyReason', 'The desktop is read-only.') : tr('codeStudio.noFileOpen', 'No file open');
    }

    function watchStudioPolicy() {
        const instance = state;
        const onPolicy = bindInstance(instance, event => {
            const policy = event.detail || {};
            if (typeof policy.readonly === 'boolean') {
                instance.policyRevision++;
                applyStudioPolicy(policy.readonly);
            }
        });
        document.addEventListener('aurago:desktop-policy', onPolicy);
        registerDisposer(() => document.removeEventListener('aurago:desktop-policy', onPolicy));
    }

    function applyStudioPolicy(readOnly) {
        if (state.readOnly === readOnly) return;
        state.readOnly = readOnly;
        state.context.readonly = readOnly;
        if (state.containerInfo) state.containerInfo.read_only = readOnly;
        state.openTabs.forEach(tab => (tab.views || []).forEach(view => {
            if (view.csPolicy) view.dispatch({ effects: view.csPolicy.reconfigure(view.csPolicyOf ? view.csPolicyOf() : editorPolicyExtensions(state.cmModule)) });
            if (view.textarea) view.textarea.readOnly = readOnly;
        }));
        lspApplyAvailability(); // A read-only desktop turns LSP off; the bridge would refuse it anyway
        // The shells end with their connection. Runs belong to the server: they go on, and what they have written stays here.
        if (readOnly) {
            state.terminalSessions.forEach(session => session.dispose && session.dispose());
            state.terminalSessions = [];
            state.runSession = null;
            syncTerminalAliases();
        } else runStreamsReturn(state.workspaceId, true);
        // While the container starts only the rule is kept; renderShell() draws with it.
        if (state.phase !== 'ready') return;
        startTerminal();
        renderTerminal();
        renderWindowMenus();
        renderDeckState();
        refreshHeads();
        updatePolicyControls();
        updateSuggestionStatus();
        renderStatus();
        window.CodeStudioCommandPalette?.refresh(state.windowId);
    }

    // The controls inside the views that write, run or change something.
    function updatePolicyControls() {
        const root = studioRoot();
        if (!root) return;
        updateFileActionPolicy(root);
        renderGitNotes();
        updateGitControls();
        updateQuickActions();
        const message = root.querySelector('[data-git-commit-msg]');
        if (message) message.readOnly = !canWrite();
        updateProjectReplaceControls();
        refreshStartPage();
    }
