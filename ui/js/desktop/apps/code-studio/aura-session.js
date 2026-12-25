    // Aura: the conversation of a window. Sending, stopping and starting over, the ready-made tasks, and following the files
    // that Aura writes. state.agentMessages holds { id, role: 'user', text } and { id, role: 'agent', turn, request, text }.

    let auraMessageIds = 0;

    function clearAgentChat() {
        state.agentMessages = [];
        state.pendingSuggestion = null;
        renderAuraLog();
        updateQuickActions();
        refreshHeads();
        focusAgentInput();
    }

    async function sendAgentMessage(message, intent) {
        const target = state;
        if (!isLiveInstance(target) || state.agentBusy || !canWrite()) return;
        const tab = activeTab();
        const selection = codeStudioSelection();
        const source = {
            windowId: target.windowId, tab, path: tab && tab.path,
            revision: tab && (tab.revision || 0), intent,
            from: selection.text ? selection.from : 0,
            to: selection.text ? selection.to : editorValue(tab).length
        };
        const controller = new AbortController();
        const reply = { id: ++auraMessageIds, role: 'agent', turn: AURA_MODEL.newTurn(), request: { message, intent }, get text() { return AURA_MODEL.turnText(this.turn); } };
        const context = codeStudioAgentContext();
        if (!showView('aura') || !state.aura) return;
        state.agentMessages.push({ id: ++auraMessageIds, role: 'user', text: message }, reply);
        state.agentBusy = true;
        state.agentAbortController = controller;
        state.pendingSuggestion = null;
        state.aura.started = Date.now();
        renderAuraLog();
        updateQuickActions();
        followAura();
        refreshHeads();
        sayAura(tr('codeStudio.auraWorking', 'Aura is working'));
        emit('agent-turn', { phase: 'start', message, intent: intent || '' });
        const current = () => isLiveInstance(target) && target.agentAbortController === controller && !controller.signal.aborted;
        const clock = setInterval(() => { if (current()) runWithInstance(target, scheduleAuraDraw); }, 1000);
        const end = {};
        try {
            const { complete } = await runAuraTurn({
                message, context, signal: controller.signal,
                onEvent: event => { if (current()) runWithInstance(target, () => receiveAuraEvent(reply.turn, event)); }
            });
            end.complete = complete;
        } catch (err) {
            end.error = { code: err.code || (err.status ? '' : 'network'), status: err.status || 0, text: err.status ? runWithInstance(target, () => errorText(err)) : '' };
        } finally {
            clearInterval(clock);
        }
        if (current()) runWithInstance(target, () => finishAuraTurn(reply, end, source));
    }

    function receiveAuraEvent(turn, event) {
        if ((event.event || event.type) === 'action_approval') {
            if (window.AuraActionPolicy) window.AuraActionPolicy.show(event);
            return;
        }
        AURA_MODEL.reduceTurn(turn, event);
        const part = turn.parts.at(-1);
        if (part && part.kind === 'question' && !part.told) {
            part.told = true;
            sayAura(tr('codeStudio.auraAsks', 'Aura has a question: {{question}}', { question: part.text }));
        }
        scheduleAuraDraw();
    }

    function finishAuraTurn(reply, end, source) {
        AURA_MODEL.endTurn(reply.turn, end);
        if (!reply.turn.parts.length && reply.turn.status === 'done') reply.turn.parts.push({ id: 0, kind: 'text', text: tr('desktop.done', 'Done'), closed: true });
        state.agentBusy = false;
        state.agentAbortController = null;
        if (reply.turn.status === 'done') state.pendingSuggestion = auraSuggestion(reply, reply.text, source);
        renderAuraLog();
        updateQuickActions();
        refreshHeads();
        sayAura(reply.turn.status === 'done' ? tr('codeStudio.auraAnswerThere', 'The answer is there') : reply.turn.status === 'stopped' ? tr('codeStudio.auraStopped', 'Stopped') : auraFailure(reply.turn.error).text);
        emit('agent-turn', { phase: 'end', message: reply.request.message, intent: reply.request.intent || '', reply: reply.text });
    }

    // Ending the request ends the task on the server. What Aura wrote and did until then stays.
    function stopAura() {
        const controller = state.agentAbortController;
        if (!controller) return;
        controller.abort();
        finishAuraTurn(state.agentMessages.at(-1), { stopped: true }, {});
    }

    function toggleAgentPanel() {
        toggleView('aura');
    }

    function runCodeAction(action) {
        const tab = activeTab();
        if (!isSourceTab(tab) || !canWrite()) return;
        const selection = codeStudioSelection();
        const target = selection.text ? tr('codeStudio.promptSelection', 'selected code') : tr('codeStudio.promptFile', 'current file');
        const vars = { target, path: tab.path };
        const prompts = {
            explain: tr('codeStudio.promptExplain', 'Explain the {{target}} in {{path}}.', vars),
            comments: tr('codeStudio.promptComments', 'Add clear comments to the {{target}} in {{path}}. Return only the modified code.', vars),
            tests: tr('codeStudio.promptTests', 'Generate useful tests for {{path}}. Return code blocks for new or changed files.', vars),
            refactor: tr('codeStudio.promptRefactor', 'Refactor the {{target}} in {{path}}. Return only the modified code.', vars)
        };
        state.agentLeftOut = ''; // the task is about this file
        sendAgentMessage(prompts[action] || prompts.explain, action);
    }

    // code_studio_file_changed {workspace_id, path} follows code_studio_workspace writes (path '' after run_command).
    // Clean tabs of that workspace re-read the file (dirty tabs keep the user's text), the ready language servers
    // hear about it. The tree looks after itself when it is told the path, see tree-folders.js.
    function watchAgentFileChanges() {
        const instance = state;
        const sse = window.AuraSSE;
        if (!sse || typeof sse.on !== 'function') return;
        const onEvent = bindInstance(instance, rawEvent => {
            const event = rawEvent && rawEvent.type === 'virtual_desktop_event' && rawEvent.payload ? rawEvent.payload : rawEvent;
            if (!event || event.type !== 'code_studio_file_changed') return;
            const payload = event.payload || {};
            if (String(payload.workspace_id || '') !== agentWorkspaceId()) return;
            const changed = typeof payload.path === 'string' && payload.path ? normalizeCodeStudioPath(payload.path) : '';
            const tabs = state.openTabs.filter(tab => !isVirtualTab(tab) && (!changed || tab.path === changed));
            tabs.forEach(tab => { reloadCleanTabFromDisk(instance, tab); });
            lspNotifyFilesChanged(changed ? [{ path: changed, type: 2 }] : tabs.map(tab => ({ path: tab.path, type: 2 })));
            if (changed) codeTaskFilesChanged(state.workspaceId, [changed]);
            if (!changed) refreshFiles(state.currentPath);
        });
        sse.on('virtual_desktop_event', onEvent);
        registerDisposer(() => { if (typeof sse.off === 'function') sse.off('virtual_desktop_event', onEvent); });
    }

    // The menu on the text of the editor.
    function showCodeActionMenu(event) {
        const tab = activeTab();
        const items = [];
        if (tab) {
            items.push({ id: 'save', label: tr('codeStudio.save', 'Save'), icon: 'save', shortcut: 'Ctrl+S', disabled: !tab.modified, action: bind(() => saveCurrentFile()) });
            items.push({ id: 'run', label: commandLabel('run-current'), icon: 'run-file', disabled: !commandAvailable('run-current'), action: bind(() => runCommand('run-current')), hidden: !isSourceTab(tab) });
            items.push({ id: 'copy-path', label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', action: bind(() => copyTextToClipboard(tab.path)) });
            items.push({ id: 'git-file-history', label: tr('codeStudio.gitFileHistoryShort', 'File history'), icon: 'git-history', hidden: !isSourceTab(tab) || !commandAvailable('git-file-history'), action: bind(() => showGitFileHistory(tab.path)) });
            items.push({ separator: true });
            items.push(...lspContextItems(event));
            items.push({ separator: true }, ...gitLineMenuItems());
        }
        AURA_TASKS.forEach(id => items.push({ id, label: auraTaskLabel(id), icon: commandTable.get(id).icon, disabled: !commandAvailable(id), action: bind(() => runCodeAction(id)) }));
        if (codeStudioSelection().text) {
            items.push({ separator: true });
            items.push({ id: 'ask-agent', label: tr('codeStudio.askAura', 'Ask Aura'), icon: 'ask', action: bind(() => showView('aura', { focus: true })) });
        }
        showStudioContextMenu(event, items);
    }
