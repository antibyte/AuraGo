    // Aura: sending, stopping and the end of a turn. What is said is in a conversation (aura-conversations.js), how it is sent in
    // aura-stream.js.
    //
    //   askAura({ text, mode, attachments, send, intent })   the one way to her from everywhere, see below
    //   stopAura()                                           ends the turn of this window
    //
    // state.aura:
    //   conversation     what is shown; conversationId, mode and turns are its own
    //   running          null | { turn, conversation, instance, connection, checkpointId, startedAt, heardAt, stopping, work, clock }.
    //                    There is one at a time for each window, also when it shows another conversation
    //   waiting          null | { request, saving }: something is unsaved, and the user is asked about it first
    //   draft, attachments   what waits in the field; an attachment with a mention goes when that word leaves the text. sends: it goes
    //                    off as soon as everything that goes along is read
    //   leftOut          what does not go along by itself, see aura-context.js; field: the owner of the draft, see aura-composer.js
    //   leaving          when the page was last asked whether it may go
    //
    // A turn: that of AURA_MODEL.newTurn() with id, user: { text, chips }, request, checkpointId, took, sentAt: when it was sent by
    // the clock of this page, and at: by that of the server.
    function newAura() {
        return {
            conversation: newConversation(WS_MODEL.LOCAL_ID), running: null, waiting: null, draft: '', attachments: [], leftOut: {}, field: {}, list: null, leaving: 0,
            get conversationId() { return this.conversation.id; },
            get mode() { return this.conversation.mode; },
            get turns() { return this.conversation.turns; }
        };
    }

    const AURA_LEAVE_MS = 10000;
    let auraTurnIds = 0;

    /* ---- Before a turn ---- */

    // What keeps a message in this mode from being sent: { text, action } or null.
    function auraBlock(mode) { return auraOutageOf(mode); }

    // Without the right to work on the files she can still be asked.
    function auraMode() { return state.aura.mode === 'agent' && auraBlock('agent') && !auraBlock('ask') ? 'ask' : state.aura.mode; }

    // Why no turn can begin here now although Aura is ready, in words, or ''. While files are reset she would find half of them as
    // they were and would count the others as changed by her.
    function auraHold() {
        return state.aura.running || auraElsewhere() ? tr('codeStudio.auraStillBusy', 'Aura is still working. Your text stays here.')
            : resetsIn(state.workspaceId) ? tr('codeStudio.auraWaitsForReset', 'Files are being reset. After that you can send.') : '';
    }

    // Opens the panel. Without send the text goes below what is already in the field, to be read before it is sent; with send
    // it goes off at once and leaves the field alone. While Aura works, it waits in the field.
    //   mode          'ask' | 'agent' | '' for the one of the panel
    //   attachments   [{ kind: 'file' | 'range' | 'symbol' | 'problem' | 'diff' | 'output', path, from, to, label, text }]
    //   intent        'refactor' or 'comments' when the answer is a replacement for the selection or the whole file
    // Resolves as soon as it is decided: 'sent', 'draft' while it waits in the panel, or 'refused' when Aura is off; then the reason
    // stands in the status bar.
    async function askAura({ text = '', mode = '', attachments = [], send = false, intent = '' } = {}) {
        const block = auraBlock('ask');
        if (block) {
            flashStatus(block.text);
            return 'refused';
        }
        showView('aura');
        const request = { text, mode, attachments, intent };
        if (send && text.trim()) return sendAuraRequest(request);
        if (mode && mode !== state.aura.mode) setAuraMode(mode);
        putAuraRequest(request);
        return 'draft';
    }

    // What is in the field. It stays there until it goes off.
    function sendAuraDraft() {
        const { aura } = state;
        aura.sends = false;
        if (aura.waiting) focusAuraGate(); // The question above the field comes first.
        else if (!aura.draft.trim()) return;
        else if (aura.attachments.some(item => item.loading)) aura.sends = true;
        else sendAuraRequest({ field: true });
    }

    // Something that goes along was read.
    function auraAttachmentCame() {
        followAuraDraft();
        renderAuraChips();
        if (state.aura.sends && !state.aura.attachments.some(item => item.loading)) sendAuraDraft();
    }

    // A request that cannot go off now waits in the field. That of the field is there already.
    function putAuraRequest({ field = false, text, attachments = [] }) {
        if (field) return;
        attachments.forEach(addAuraAttachment);
        addAuraTask(text);
        renderAgentContext();
    }

    // request: that of askAura(), or { field: true } for what the field holds when it goes off. instead: the turn that it takes the
    // place of. saved: the files are dealt with. unkept: the user goes on without a way back.
    function sendAuraRequest(request) {
        const { aura } = state;
        const mode = request.mode || auraMode();
        const block = auraBlock(mode);
        const hold = block ? block.text : auraHold();
        if (hold) {
            putAuraRequest(request);
            flashStatus(hold);
            return 'draft';
        }
        const wish = editorSettings().aiSaveBeforeTurn;
        if (mode === 'agent' && !request.saved && wish !== 'never' && auraUnsavedFiles().length) {
            dropAuraWaiting();
            aura.waiting = { request: { ...request, mode }, saving: false };
            if (wish === 'always') saveForAura();
            else sayAura(auraUnsavedText());
            renderAura();
            return 'draft';
        }
        const field = request.field ? takeAuraField() : null;
        if (field && !field.text) return 'draft'; // It was emptied while the files were saved.
        beginAuraTurn({ ...request, mode, ...field });
        return 'sent';
    }

    // She works with the files on disk. Text that is unsaved in another window on this workspace is missing there as well.
    function auraUnsavedFiles() {
        const tabs = windowsOnWorkspace(state.workspaceId).flatMap(instance => instance.openTabs.filter(tab => isSourceTab(tab) && tab.modified));
        return [...new Set(tabs.map(tab => tab.path))];
    }

    function auraUnsavedText() {
        const files = auraUnsavedFiles();
        return files.length === 1 ? tr('codeStudio.auraUnsavedOne', '{{file}} is not saved', { file: baseName(files[0]) })
            : tr('codeStudio.auraUnsaved', '{{count}} files are not saved', { count: formatNumber(files.length) });
    }

    // answer: 'save', 'always', 'send' without saving, or 'cancel'.
    function answerAuraWaiting(answer) {
        const { waiting } = state.aura;
        if (!waiting || waiting.saving) return;
        if (answer === 'always') updateEditorSettings({ aiSaveBeforeTurn: 'always' });
        if (answer === 'save' || answer === 'always') saveForAura();
        else {
            dropAuraWaiting(answer === 'send');
            if (answer === 'send') sendAuraRequest({ ...waiting.request, saved: true });
        }
        renderAura();
        focusAgentInput();
    }

    async function saveForAura() {
        const target = state;
        const { waiting } = target.aura;
        waiting.saving = true;
        const saved = await Promise.all(windowsOnWorkspace(target.workspaceId).map(instance => runWithInstance(instance, () => saveAllFiles())));
        if (!isLiveInstance(target) || target.aura.waiting !== waiting) return;
        runWithInstance(target, () => {
            const ok = saved.every(Boolean);
            dropAuraWaiting(ok);
            if (ok) sendAuraRequest({ ...waiting.request, saved: true });
            else sayAura(tr('codeStudio.auraNotSaved', 'Not sent: a file could not be saved.')); // The file stands in front and says why.
            renderAura();
        });
    }

    // sent: the request goes off right after this. Else it goes back into the field, so no word is lost.
    function dropAuraWaiting(sent = false) {
        const { waiting } = state.aura;
        state.aura.waiting = null;
        if (waiting && !sent) putAuraRequest(waiting.request);
    }

    /* ---- A turn ---- */

    function beginAuraTurn(request, conversation = state.aura.conversation) {
        const target = state;
        const { aura } = target;
        const { text, mode, instead } = request;
        const along = request.along || collectAura(request);
        const turn = Object.assign(AURA_MODEL.newTurn(), {
            id: ++auraTurnIds, user: { text, chips: along.names }, request: { ...request, along, instead: null, saved: false, field: false }, checkpointId: '', took: 0, sentAt: Date.now(), at: 0, windowId: target.windowId
        });
        if (instead) conversation.turns = conversation.turns.filter(item => item !== instead);
        forgetAuraSession(conversation); // Whatever was there, this page is in it now.
        conversation.turns.push(turn);
        conversation.title = conversation.title || TIMELINE_MODEL.shortTask(text);
        const running = aura.running = conversation.running = {
            turn, conversation, instance: target, connection: null, checkpointId: '', startedAt: Date.now(), heardAt: Date.now(), stopping: false,
            work: beginAIWork({
                kind: 'turn', label: TIMELINE_MODEL.shortTask(text), stop: ({ closing } = {}) => stopAura({ closing }),
                show() {
                    showConversation(conversation);
                    showView('aura', { focus: true });
                }
            }),
            clock: setInterval(bind(() => {
                expireAuraQuestion(running);
                auraWindows(conversation).forEach(instance => runWithInstance(instance, scheduleAuraDraw));
            }), 1000)
        };
        drawAuraWindows(conversation);
        followAura();
        followAuraDraft(); // Until the server has it, the copy of the field also holds what is on its way.
        refreshHeads();
        sayAura(tr('codeStudio.auraWorking', 'Aura is working'));
        emit('agent-turn', { phase: 'start', message: text, intent: request.intent });
        runAuraTurn(target, running, mode, along);
    }

    // Keeps the state of the files, sends, and waits for the end. Before Aura may change anything there is a way back, unless the
    // user has said that it goes without.
    async function runAuraTurn(target, running, mode, along) {
        const { turn, conversation } = running;
        const { text, unkept } = turn.request;
        const here = () => isLiveInstance(target) && target.aura.running === running;
        nameConversation(conversation); // Also when nothing comes of it: under its name the message is found again.
        runWithInstance(target, scheduleSessionSave);
        if (mode === 'agent' && !unkept) {
            let failure = null;
            const checkpoint = await keepStateForAura(target, here).catch(err => { failure = err; });
            if (!here()) {
                if (checkpoint) forgetAuraCheckpoint(target, checkpoint.id); // Stopped meanwhile: nobody needs it.
                return;
            }
            if (failure || !checkpoint) {
                turn.lacksCheckpoint = !failure || !AURA_ALWAYS_FATAL.includes(AI_MODEL.errorInfo(failure, 'chat').code);
                runWithInstance(target, () => finishAuraTurn(running, { error: failure ? auraTurnError(failure) : { code: 'checkpoint_failed', status: 0, text: '' } }));
                return;
            }
            running.checkpointId = turn.checkpointId = checkpoint.id;
        }
        const { id } = conversation;
        const context = { ...along.context, conversation_id: id, mode, ...(running.checkpointId && { checkpoint_id: running.checkpointId }) };
        running.connection = runWithInstance(target, () => openAuraTurn({
            message: AURA_MODEL.sentText(text), context, sessionId: auraSessionId(conversation.workspaceId, id),
            onBegin(at) {
                turn.at = at;
                rememberAuraTurn(running);
            },
            onEvent: event => { if (here()) runWithInstance(target, () => receiveAuraEvent(running, event)); }
        }));
        rememberAuraTurn(running);
        const end = await running.connection.ended;
        if (!here()) return;
        runWithInstance(target, () => {
            const refused = turn.error || end.error || {};
            if (refused.code === 'invalid_conversation' && !running.stopping && !turn.request.renewed) renewAuraConversation(running);
            else finishAuraTurn(running, end);
        });
    }

    // Another tab may have begun to reset files at the same moment. It sees this state on the server and gives up, or it is first:
    // then the state is taken when the files are as they will be.
    async function keepStateForAura(target, here) {
        const { workspaceId } = target;
        for (;;) {
            await resetsOver(workspaceId);
            if (!here()) return null;
            const checkpoint = await runWithInstance(target, createCheckpoint);
            if (!resetsIn(workspaceId)) return checkpoint;
            forgetAuraCheckpoint(target, checkpoint.id);
        }
    }

    // Without these there is no use in sending without a kept state either.
    const AURA_ALWAYS_FATAL = ['network', 'unauthorized', 'access_revoked', 'desktop_readonly', 'desktop_disabled', 'code_studio_disabled', 'workspace_changed', 'restore_running'];

    function forgetAuraCheckpoint(target, id) {
        if (isLiveInstance(target)) runWithInstance(target, () => api('/api/code-studio/checkpoints/' + encodeURIComponent(id), { method: 'DELETE' })).catch(() => {});
    }

    // Nobody has heard of the turn, so nothing was changed. The server refuses when it has begun after all; then the card can say it.
    async function dropUnusedCheckpoint(target, turn) {
        try { await requestsOf(target)(() => api('/api/code-studio/checkpoints/' + encodeURIComponent(turn.checkpointId), { method: 'DELETE' })); } catch (err) {
            if (err.code !== 'checkpoint_running' || !isLiveInstance(target)) return;
            turn.heard = true;
            runWithInstance(target, () => redrawAuraTurn(turn));
            return;
        }
        turn.checkpointId = '';
    }

    // The conversation was deleted somewhere else. The same words go into a new one, and nobody has to hear about it.
    function renewAuraConversation(running) {
        const { turn, conversation } = running;
        const { aura } = state;
        clearAuraRunning(running);
        if (running.checkpointId) forgetAuraCheckpoint(state, running.checkpointId);
        const fresh = Object.assign(newConversation(conversation.workspaceId), { mode: conversation.mode });
        const shown = aura.conversation === conversation;
        conversation.turns = conversation.turns.filter(item => item !== turn);
        if (shown) aura.conversation = fresh;
        forgetConversation(conversation);
        beginAuraTurn({ ...turn.request, renewed: true }, fresh);
    }

    function receiveAuraEvent(running, event) {
        const { turn, conversation } = running;
        const kind = event.event || event.type;
        running.heardAt = Date.now();
        if (kind === 'action_approval' && window.AuraActionPolicy) window.AuraActionPolicy.show(event);
        if (kind === 'virtual_desktop_event') noteAuraFiles(event.payload);
        if (kind === 'code_studio_checkpoint') noteCheckpoint(event.payload);
        const first = !turn.heard;
        try { AURA_MODEL.reduceTurn(turn, event); } catch (err) { console.error('Code Studio: an event of a turn cannot be read', err); }
        if (first) followAuraDraft();
        const question = openAuraQuestion(conversation);
        if (question && !question.until) askedByAura(running, question);
        auraWindows(conversation).forEach(instance => runWithInstance(instance, scheduleAuraDraw));
    }

    // The last event of a turn that began with a checkpoint: what can be taken back, as in the list of GET /checkpoints.
    function noteCheckpoint(checkpoint) {
        if (!checkpoint) return;
        windowsOnWorkspace(state.workspaceId).forEach(instance => runWithInstance(instance, () => emit('checkpoint', checkpoint)));
    }

    function clearAuraRunning(running) {
        clearInterval(running.clock);
        running.work.done();
        running.instance.aura.running = running.conversation.running = null;
        running.conversation.endedAt = Date.now();
    }

    // end: { complete, stopped, error } of the connection.
    function finishAuraTurn(running, end) {
        const { turn, conversation } = running;
        const question = openAuraQuestion(conversation);
        if (question) forgetAuraNotice(question);
        AURA_MODEL.endTurn(turn, end);
        turn.took = Date.now() - running.startedAt;
        clearAuraRunning(running);
        const { code } = turn.error || {};
        if (turn.status === 'done') forgetAuraTurn(running);
        else if (code === 'connection_lost' && Date.now() - state.aura.leaving < AURA_LEAVE_MS) rememberAuraTurn(running, { cut: true }); // The page goes.
        if (turn.checkpointId && !turn.heard) dropUnusedCheckpoint(state, turn);
        if (code === 'conversation_running') noteAuraElsewhere(conversation);
        if (!turn.parts.length && turn.status === 'done') turn.parts.push({ id: 0, kind: 'text', text: tr('desktop.done', 'Done'), closed: true });
        // Not every tool of Aura says what it has written, least of all a command.
        if (turn.parts.some(part => part.kind === 'steps')) collectDiskNews(state.workspaceId, null);
        // Without a word of the server it may still know how it went on, or whether it has the question at all.
        if (turn.unseen || (turn.status === 'failed' && !turn.error.status)) loadConversation(conversation, { quiet: true });
        followAuraDraft();
        drawAuraWindows(conversation);
        updateQuickActions();
        refreshHeads();
        sayAura(turn.status === 'done' ? tr('codeStudio.auraAnswerReady', 'Answer ready') : turn.status === 'stopped' ? tr('codeStudio.auraStopped', 'Stopped') : auraFailure(turn).text);
        emit('agent-turn', { phase: 'end', message: turn.user.text, intent: turn.request.intent, reply: AURA_MODEL.turnText(turn) });
    }

    // Asks the server to end the turn and reads on: what was changed until then comes last, see aura-stream.js. closing: the window
    // goes or turns to another workspace, so there is nobody left to read on.
    function stopAura({ closing = false } = {}) {
        const { running } = state.aura;
        if (!running || (running.stopping && !closing)) return;
        running.stopping = true;
        if (closing) {
            const { turn, conversation, connection } = running;
            rememberAuraTurn(running, { cut: true });
            if (connection) connection.abort();
            AURA_MODEL.endTurn(turn, { stopped: true });
            Object.assign(turn, { took: Date.now() - running.startedAt, status: 'interrupted', closed: true });
            clearAuraRunning(running);
            auraWindows(conversation).filter(instance => instance !== state).forEach(instance => runWithInstance(instance, renderAura));
        } else if (running.connection) {
            running.connection.stop();
            drawAuraWindows(running.conversation);
        } else {
            finishAuraTurn(running, { stopped: true }); // Nothing has been sent.
        }
    }

    // The same task again, in the way it was sent. One that Aura never heard of is replaced; what she has done stays above the new
    // one, and what goes along is read anew then.
    function retryAuraTurn(turn, change = {}) {
        const { heard, request, user } = turn;
        sendAuraRequest({ ...request, text: user.text, renewed: false, ...(heard ? { along: null } : { instead: turn }), ...change });
    }

    // Nobody knows any more how a turn from before was sent: then it is the mode that the field shows, and the button says which.
    function auraResendLabel(turn) {
        if (turn.request.mode) return '';
        return auraMode() === 'agent' ? tr('codeStudio.auraResendTask', 'Send again as a task') : tr('codeStudio.auraResendQuestion', 'Send again as a question');
    }

    // Aura works in this window: ask before it goes. True when it may. The answer counts for the task that was named: another one
    // that has begun since is asked about as well.
    async function auraMayGo(target, { closing = false } = {}) {
        const { running } = target.aura;
        if (!running) return true;
        if (closing && !windowIsActive(target) && typeof target.context.focusWindow === 'function') target.context.focusWindow(target.windowId); // The question stands in it.
        const answer = await runWithInstance(target, () => askChoice({
            title: tr('codeStudio.auraEndTitle', 'Aura is still working'), details: [signText(running.turn.user.text.slice(0, 300))], prose: true, cancelLabel: tr('codeStudio.auraLetWork', 'Let her finish'), focus: 'cancel',
            message: closing ? tr('codeStudio.auraCloseText', 'If you close the window now, her task ends. What she has changed until then stays.')
                : tr('codeStudio.auraTurnText', 'If the window turns to another workspace now, her task ends. What she has changed until then stays.'),
            choices: [{ id: 'go', kind: 'danger', icon: 'stop', label: closing ? tr('codeStudio.auraCloseAnyway', 'End and close') : tr('codeStudio.auraTurnAnyway', 'End and go on') }]
        }));
        if (!isLiveInstance(target)) return false;
        if (!target.aura.running || target.aura.running === running) return answer === 'go' || !target.aura.running;
        return answer === 'go' && auraMayGo(target, { closing });
    }

    // The window turns to another workspace. What is in the field waits there in its copy.
    function leaveAura() {
        stopAura({ closing: true });
        dropAuraWaiting();
        leaveAuraDraft();
        keepAuraField();
        closeAuraMentions();
        Object.assign(state.aura, { conversation: newConversation(state.workspaceId), draft: '', attachments: [], leftOut: {}, field: {} });
        if (state.auraPanel) state.auraPanel.box.value = '';
    }

    function toggleAgentPanel() {
        toggleView('aura');
    }

    /* ---- The ready-made tasks ---- */

    function runCodeAction(action) {
        const tab = activeTab();
        if (!isSourceTab(tab) || !canWrite()) return;
        const selection = codeStudioSelection();
        const target = selection.text ? tr('codeStudio.promptSelection', 'selected code') : tr('codeStudio.promptFile', 'current file');
        const vars = { target, path: quotedPath(searchResultLabel(tab.path)) };
        const works = action === 'tests' && !auraBlock('agent');
        // The code goes along by itself, so a name that may not stand in a task is not missing there.
        const prompts = vars.path ? {
            explain: tr('codeStudio.promptExplain', 'Explain the {{target}} in {{path}}.', vars),
            comments: tr('codeStudio.promptComments', 'Add clear comments to the {{target}} in {{path}}. Return only the modified code.', vars),
            tests: works ? tr('codeStudio.auraTestsTask', 'Write useful tests for {{path}} and run them.', vars)
                : tr('codeStudio.promptTests', 'Generate useful tests for {{path}}. Return code blocks for new or changed files.', vars),
            refactor: tr('codeStudio.promptRefactor', 'Refactor the {{target}} in {{path}}. Return only the modified code.', vars)
        } : {
            explain: tr('codeStudio.promptExplainThis', 'Explain this code.'),
            comments: tr('codeStudio.promptCommentsThis', 'Add clear comments to this code. Return only the modified code.'),
            tests: works ? tr('codeStudio.auraTestsThis', 'Write useful tests for this code and run them.') : tr('codeStudio.promptTestsThis', 'Generate useful tests for this code. Return code blocks for new or changed files.'),
            refactor: tr('codeStudio.promptRefactorThis', 'Refactor this code. Return only the modified code.')
        };
        state.aura.leftOut = { names: state.aura.leftOut.names || '' }; // The task is about this file.
        askAura({ text: prompts[action] || prompts.explain, intent: action, mode: works ? 'agent' : 'ask', send: true });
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
