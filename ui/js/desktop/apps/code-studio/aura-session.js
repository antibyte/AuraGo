    // Aura: the conversation of a window. Sending, stopping and starting over, and the ready-made tasks.
    //
    //   askAura({ text, mode, attachments, send, intent })   the one way to her from everywhere, see below
    //   stopAura(), clearAgentChat()

    // state.aura, what is said and what runs. The elements of the panel are in state.auraPanel.
    //   conversationId  '' is the chat that Code Studio shares with the desktop
    //   mode            'agent' may change files, 'ask' only reads
    //   turns           of AURA_MODEL.newTurn(), with id, user: { text, chips } and request, what askAura() got
    //   running         null | { turn, controller, checkpointId, startedAt, stopping }
    //   draft, attachments   what waits in the field; list: the other conversations
    //   suggestion, leftOut  see aura-suggestion.js and aura-context.js
    function newAura() {
        return { conversationId: '', mode: 'agent', turns: [], running: null, draft: '', attachments: [], list: [], suggestion: null, leftOut: '' };
    }

    let auraTurnIds = 0;

    function clearAgentChat() {
        state.aura.turns = [];
        state.aura.suggestion = null;
        renderAuraLog();
        updateQuickActions();
        refreshHeads();
        focusAgentInput();
    }

    // Opens the panel. Without send the text goes below what is already in the field, to be read before it is sent; with send
    // it goes off at once and leaves the field alone. While Aura works, it waits in the field.
    //   mode          'ask' | 'agent' | '' for the one of the panel
    //   attachments   [{ kind: 'file' | 'range' | 'symbol' | 'problem' | 'diff' | 'output', path, from, to, label, text }]
    //   intent        'refactor' or 'comments' when the answer is a replacement for the selection
    // Resolves as soon as it is decided: 'sent', 'draft', or 'refused' when Aura is off; then the reason stands in the status bar.
    async function askAura({ text = '', mode = '', attachments = [], send = false, intent = '' } = {}) {
        if (!canWrite()) {
            flashStatus(auraOutage());
            return 'refused';
        }
        showView('aura');
        const { aura } = state;
        if (send && !aura.running) {
            startAuraTurn({ text, mode: mode || aura.mode, attachments, intent });
            return 'sent';
        }
        if (mode) aura.mode = mode;
        aura.attachments.push(...attachments);
        addAuraTask(text);
        renderAgentContext();
        if (send) flashStatus(tr('codeStudio.auraStillBusy', 'Aura is still working. Your text stays here.'));
        return 'draft';
    }

    // What is in the field. It stays there while Aura works.
    function sendAuraDraft() {
        const { aura } = state;
        const text = aura.draft.trim();
        if (!text || !canWrite()) return;
        if (aura.running) {
            flashStatus(tr('codeStudio.auraStillBusy', 'Aura is still working. Your text stays here.'));
            return;
        }
        const attachments = aura.attachments.splice(0);
        setAuraDraft('');
        askAura({ text, attachments, send: true });
    }

    async function startAuraTurn(request) {
        const target = state;
        const { aura } = target;
        const { text, intent } = request;
        const tab = activeTab();
        const selection = codeStudioSelection();
        const source = {
            windowId: target.windowId, tab, path: tab && tab.path,
            revision: tab && (tab.revision || 0), intent,
            from: selection.text ? selection.from : 0,
            to: selection.text ? selection.to : editorValue(tab).length
        };
        const controller = new AbortController();
        const turn = Object.assign(AURA_MODEL.newTurn(), { id: ++auraTurnIds, user: { text, chips: [] }, request });
        const context = codeStudioAgentContext(request);
        const running = aura.running = { turn, controller, checkpointId: '', startedAt: Date.now(), stopping: false };
        aura.turns.push(turn);
        aura.suggestion = null;
        const work = beginAIWork({
            kind: 'turn', label: TIMELINE_MODEL.shortTask(text), stop: ({ closing } = {}) => (closing ? controller.abort() : stopAura()), show: () => showView('aura', { focus: true })
        });
        renderAuraLog();
        updateQuickActions();
        followAura();
        refreshHeads();
        sayAura(tr('codeStudio.auraWorking', 'Aura is working'));
        emit('agent-turn', { phase: 'start', message: text, intent });
        const current = () => isLiveInstance(target) && aura.running === running && !controller.signal.aborted;
        const clock = setInterval(() => { if (current()) runWithInstance(target, scheduleAuraDraw); }, 1000);
        const end = {};
        try {
            const { complete } = await runAuraTurn({
                message: text, context, signal: controller.signal,
                onEvent: event => { if (current()) runWithInstance(target, () => receiveAuraEvent(turn, event)); }
            });
            end.complete = complete;
        } catch (err) {
            end.error = { code: err.code || (err.status ? '' : 'network'), status: err.status || 0, text: err.status ? runWithInstance(target, () => errorText(err)) : '' };
        } finally {
            clearInterval(clock);
            work.done();
        }
        if (current()) runWithInstance(target, () => finishAuraTurn(end, source));
    }

    function receiveAuraEvent(turn, event) {
        const kind = event.event || event.type;
        if (kind === 'action_approval' && window.AuraActionPolicy) window.AuraActionPolicy.show(event);
        if (kind === 'virtual_desktop_event') noteAuraFiles(event.payload);
        if (kind === 'code_studio_checkpoint') noteCheckpoint(event.payload);
        AURA_MODEL.reduceTurn(turn, event);
        const part = turn.parts.at(-1);
        if (part && part.kind === 'question' && !part.told) {
            part.told = true;
            sayAura(tr('codeStudio.auraAsks', 'Aura has a question: {{question}}', { question: part.text }));
        }
        scheduleAuraDraw();
    }

    // The last event of a turn that began with a checkpoint: what can be taken back, as in the list of GET /checkpoints.
    function noteCheckpoint(checkpoint) {
        if (!checkpoint) return;
        state.aura.running.checkpointId = checkpoint.id;
        windowsOnWorkspace(state.workspaceId).forEach(instance => runWithInstance(instance, () => emit('checkpoint', checkpoint)));
    }

    // The end of the running turn. source: where its answer may be taken over, see aura-suggestion.js.
    function finishAuraTurn(end, source) {
        const { aura } = state;
        const { turn } = aura.running;
        AURA_MODEL.endTurn(turn, end);
        if (!turn.parts.length && turn.status === 'done') turn.parts.push({ id: 0, kind: 'text', text: tr('desktop.done', 'Done'), closed: true });
        aura.running = null;
        if (turn.status === 'done') aura.suggestion = auraSuggestion(turn, source);
        // Not every tool of Aura says what it has written, least of all a command.
        if (turn.parts.some(part => part.kind === 'steps')) collectDiskNews(state.workspaceId, null);
        renderAuraLog();
        updateQuickActions();
        refreshHeads();
        sayAura(turn.status === 'done' ? tr('codeStudio.auraAnswerThere', 'The answer is there') : turn.status === 'stopped' ? tr('codeStudio.auraStopped', 'Stopped') : auraFailure(turn.error).text);
        emit('agent-turn', { phase: 'end', message: turn.user.text, intent: turn.request.intent, reply: AURA_MODEL.turnText(turn) });
    }

    // Ending the request ends the task on the server. What Aura wrote and did until then stays.
    function stopAura() {
        const { running } = state.aura;
        if (!running) return;
        running.controller.abort();
        finishAuraTurn({ stopped: true }, {});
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
        state.aura.leftOut = ''; // the task is about this file
        askAura({ text: prompts[action] || prompts.explain, intent: action, send: true });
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
        const own = selectionMenuItems();
        if (own.length) items.push(...own);
        else AURA_TASKS.forEach(id => items.push({ id, label: auraTaskLabel(id), icon: commandTable.get(id).icon, disabled: !commandAvailable(id), action: bind(() => runCodeAction(id)) }));
        if (!own.length && codeStudioSelection().text) {
            items.push({ separator: true });
            items.push({ id: 'ask-agent', label: tr('codeStudio.askAura', 'Ask Aura'), icon: 'ask', action: bind(() => askAura()) });
        }
        showStudioContextMenu(event, items);
    }
