    // Aura: what nobody has but this page, kept like the text of a tab (drafts.js) for each window and workspace: what stands in the
    // field, a task that waits, and every message that the server has not taken. Nothing is kept that holds credentials.
    //
    // A copy: { text, attachments, unsent: [{ conversation, text, chips, mode, intent, attachments, sentAt, error, lacks }] }. An unsent
    // message comes back as what it was, a turn with its reason and "send again", and goes when the server turns out to have it.

    function auraUnsent({ aura, workspaceId, windowId }) {
        const conversations = new Set([aura.conversation, ...auraConversations.values()].filter(conversation => conversation.workspaceId === workspaceId));
        return Array.from(conversations).flatMap(conversation => conversation.turns.filter(turn => !turn.heard && turn.windowId === windowId).map(turn => ({ conversation, turn })));
    }

    // The server lists only what it has. A conversation of which it has refused every word would be out of reach with its message.
    function auraKeptHere(workspaceId, items) {
        const there = new Set(items.map(({ id }) => id));
        return Array.from(auraConversations.values()).filter(({ id, workspaceId: place, turns }) => id && place === workspaceId && !there.has(id) && turns.some(turn => !turn.heard && turn.status !== 'running'))
            .map(({ id, title, turns }) => ({ id, title: title || turns[0].user.text, last_active_at: new Date(turns.at(-1).sentAt || Date.now()).toISOString(), unsent: true }));
    }

    const auraKeepable = items => (Array.isArray(items) ? items : []).filter(item => item && AURA_KINDS.includes(item.kind) && !item.loading && !holdsCredentials('', item.text));

    function auraDraftValue(instance = state) {
        const { waiting, draft, attachments } = instance.aura;
        const text = [waiting && waiting.request.text, draft].filter(part => part && part.trim()).join('\n\n');
        const unsent = auraUnsent(instance).filter(({ turn }) => !holdsCredentials('', turn.user.text)).map(({ conversation, turn }) => {
            const { user, request, sentAt, error, lacksCheckpoint } = turn;
            return {
                conversation: conversation.id, text: user.text, chips: user.chips, mode: request.mode, intent: request.intent || '', attachments: auraKeepable(request.attachments), sentAt,
                error: error ? { code: error.code || '', status: error.status || 0, text: error.text || '' } : null, lacks: !!lacksCheckpoint
            };
        });
        const kept = auraKeepable(attachments);
        return text || kept.length || unsent.length ? { text, attachments: kept, unsent } : null;
    }

    // Is there anything to keep? Asked with every key.
    function hasAuraDraft(instance) {
        const { waiting, draft, attachments } = instance.aura;
        return !!draft.trim() || !!waiting || attachments.length > 0 || auraUnsent(instance).length > 0;
    }

    function followAuraDraft() {
        const owner = state.aura.field;
        if (!hasAuraDraft(state)) dropDraft(owner);
        else if (draftsWanted() && isLiveInstance(state)) scheduleDraft(owner, writeAuraDraft);
    }

    function writeAuraDraft() {
        const owner = state.aura.field;
        clearTimeout(owner.draftTimer);
        owner.draftSince = 0;
        const value = auraDraftValue();
        if (value && draftsWanted() && state.sessionPlace && !holdsCredentials('', value.text)) writeDraft(owner, 'aura', String(state.sessionPlace), JSON.stringify(value), {});
        else dropDraft(owner);
    }

    // The window or the workspace goes: what still waits for a pause is written now.
    function leaveAuraDraft() { if (state.aura.field.draftSince) writeAuraDraft(); }

    // What has no copy, because it holds credentials or no copies are wanted, stays in the page while the window is elsewhere.
    const auraLeftFields = new Map(); // workspace#place -> a copy

    function keepAuraField() {
        const place = `${state.workspaceId}#${state.sessionPlace}`;
        const value = auraDraftValue();
        if (value) auraLeftFields.set(place, value);
        else auraLeftFields.delete(place);
    }

    async function takeAuraDraft(target) {
        const here = sameWorkspace(target);
        const place = `${target.workspaceId}#${target.sessionPlace}`;
        const left = auraLeftFields.get(place);
        const found = await draftsFor(target, 'aura');
        // Another window that has closed leaves its text to the last one that is there.
        const mine = found.get(String(target.sessionPlace)) || (windowsOnWorkspace(target.workspaceId).length === 1 ? Array.from(found.values())[0] : null);
        if ((!mine && !left) || !here()) return;
        let value = left;
        try { value = value || JSON.parse(mine.text); } catch (_) { /* not from here */ }
        if (!value || typeof value.text !== 'string') return;
        runWithInstance(target, () => {
            const { aura } = state;
            auraLeftFields.delete(place);
            if (mine) aura.field.draft = { key: mine.draft.key, id: mine.draft.id };
            aura.attachments = [...auraKeepable(value.attachments), ...aura.attachments];
            const lost = (Array.isArray(value.unsent) ? value.unsent : []).filter(item => item && typeof item.text === 'string' && !giveBackAuraTurn(item)).map(({ text }) => text);
            setAuraDraft([...lost, value.text, aura.draft].filter(text => text.trim()).join('\n\n')); // Below it what somebody has written meanwhile.
        });
    }

    // Returns whether it has a place. One that never got into a conversation belongs into the field when another one is shown.
    function giveBackAuraTurn({ conversation: id, text, chips, mode, intent, attachments, sentAt, error, lacks }) {
        const { conversation: shown } = state.aura;
        const conversation = id ? conversationOf(state.workspaceId, String(id)) : shown.id ? null : shown;
        if (!conversation) return false;
        const known = conversation.turns.find(turn => !turn.heard && turn.sentAt === sentAt);
        const turn = known || Object.assign(AURA_MODEL.newTurn(), {
            id: ++auraTurnIds, status: 'failed', user: { text, chips: (Array.isArray(chips) ? chips : []).map(String) }, checkpointId: '', took: 0, sentAt: Number(sentAt) || 0, at: Number(sentAt) || 0,
            request: { text, mode: mode === 'ask' ? 'ask' : 'agent', intent: String(intent || ''), attachments: auraKeepable(attachments) }, error: error && error.code ? error : { code: 'message_unsent' }, lacksCheckpoint: !!lacks
        });
        turn.windowId = state.windowId;
        if (known) return true;
        const later = conversation.turns.findIndex(other => (other.at || other.sentAt) > turn.sentAt);
        conversation.turns.splice(later < 0 ? conversation.turns.length : later, 0, turn);
        if (conversation !== shown && !shown.turns.length) showConversation(conversation); // The server did not know it, so the window had let go of it.
        loadConversation(conversation); // The server may have it after all.
        drawAuraWindows(conversation);
        return true;
    }

    // A message that never reached Aura, and is not wanted any more.
    function dropAuraTurn(turn) {
        const { conversation } = state.aura;
        conversation.turns = conversation.turns.filter(item => item !== turn);
        followAuraDraft();
        drawAuraWindows(conversation);
        focusAgentInput();
    }

    on('workspace', (_detail, instance) => { takeAuraDraft(instance); });
