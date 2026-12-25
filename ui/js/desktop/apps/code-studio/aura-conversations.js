    // The conversations with Aura in a workspace: the one that is shown, the list, a new one, opening and deleting. The server
    // keeps their words. What this page has seen of them, with the steps, stays here until it is loaded again.
    //
    //   newAuraConversation()          an empty one; the server knows it with its first message
    //   openAuraConversation(id)       shows one of this workspace
    //   openConversationList(anchor)   the list
    //
    // A conversation, shared by the windows of the page: { id: '' until the first message, workspaceId, title, mode, turns, shown,
    // phase: '' | 'loading' | 'failed', error, since, running, remote, endedAt }. running is that of aura-session.js, also when the
    // turn belongs to another window; remote says that another page works in it, see aura-stream.js.

    const AURA_MEMORY_KEY = 'aurago.codeStudio.aura.v1';
    const AURA_MEMORY_LIMIT = 100;
    const AURA_SHOWN = 60; // turns; the ones before wait behind a button
    const AURA_LOAD_NOTE_MS = 300; // Something that is there sooner needs no sign that it is on its way.
    const auraConversations = new Map(); // workspace:id -> conversation

    /* ---- What the browser remembers ---- */

    // last: the mode chosen last. modes: that of each conversation. cut: the numbers of the turns that ran in a conversation when
    // their window went away. No words of anybody are in there.
    function readAuraMemory() {
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem(AURA_MEMORY_KEY)); } catch (_) { /* no storage, or damaged */ }
        const entries = (values, valid) => new Map(Object.entries(values && typeof values === 'object' ? values : {}).filter(([, value]) => valid(value)));
        const { last, modes, cut } = stored && typeof stored === 'object' ? stored : {};
        const isMode = value => value === 'ask' || value === 'agent';
        return { last: isMode(last) ? last : 'agent', modes: entries(modes, isMode), cut: entries(cut, value => Array.isArray(value) && value.every(number => Number.isInteger(number) && number > 0)) };
    }

    function changeAuraMemory(change) {
        const memory = readAuraMemory();
        change(memory);
        const latest = values => Object.fromEntries([...values].slice(-AURA_MEMORY_LIMIT));
        try { localStorage.setItem(AURA_MEMORY_KEY, JSON.stringify({ last: memory.last, modes: latest(memory.modes), cut: latest(memory.cut) })); } catch (_) { /* full, or none */ }
    }

    function setAuraMode(mode) {
        const { conversation } = state.aura;
        conversation.mode = mode;
        changeAuraMemory(memory => {
            memory.last = mode;
            if (!conversation.id) return;
            memory.modes.delete(conversation.id); // The one used last stands last and stays longest.
            memory.modes.set(conversation.id, mode);
        });
        drawAuraWindows(conversation);
    }

    // The window or the page goes while Aura works. The server ends the turn then, and nobody is there to say it.
    function rememberAuraCut(running) {
        const { conversation, connection } = running;
        if (!connection || !conversation.id) return;
        changeAuraMemory(memory => { memory.cut.set(conversation.id, [...new Set([...(memory.cut.get(conversation.id) || []).slice(-20), auraTurnNumber(running)])]); });
    }

    // Among those that the server has.
    function auraTurnNumber({ conversation, turn }) { return conversation.turns.filter(item => item.heard || item === turn).indexOf(turn) + 1; }

    // The window can go before the server has the words of a turn. Its number then belongs to the next one.
    function forgetAuraCuts({ id }, last) {
        const cuts = readAuraMemory().cut.get(id) || [];
        if (cuts.some(number => number > last)) changeAuraMemory(memory => { memory.cut.set(id, cuts.filter(number => number <= last)); });
    }

    /* ---- The one that is shown ---- */

    function newConversation(workspaceId, id = '', title = '') {
        const { last, modes } = readAuraMemory();
        return { id, workspaceId, title, mode: modes.get(id) || last, turns: [], shown: AURA_SHOWN, phase: '', error: null, since: 0, running: null, remote: null, endedAt: 0 };
    }

    function conversationOf(workspaceId, id, title = '') {
        const key = `${workspaceId}:${id}`;
        const conversation = auraConversations.get(key) || newConversation(workspaceId, id, title);
        auraConversations.set(key, conversation);
        return conversation;
    }

    // With its first message a conversation gets the name under which the server keeps it.
    function nameConversation(conversation) {
        if (conversation.id) return;
        conversation.id = AI_MODEL.newConversationId(crypto.getRandomValues(new Uint8Array(20)));
        auraConversations.set(`${conversation.workspaceId}:${conversation.id}`, conversation);
        changeAuraMemory(memory => { memory.modes.set(conversation.id, conversation.mode); });
    }

    function auraWindows(conversation) {
        return Array.from(instances.values()).filter(instance => isLiveInstance(instance) && instance.aura.conversation === conversation);
    }

    // Every window that shows it, and the one whose turn it is: that one may show another conversation meanwhile.
    function drawAuraWindows(conversation) {
        const { running } = conversation;
        new Set([...auraWindows(conversation), ...(running && isLiveInstance(running.instance) ? [running.instance] : [])]).forEach(instance => runWithInstance(instance, renderAura));
    }

    // The field stays as it is: what somebody has written there is meant for Aura, not for a conversation.
    function showConversation(conversation) {
        const { aura } = state;
        if (aura.conversation === conversation) return;
        dropAuraWaiting();
        aura.conversation = conversation;
        renderAura();
        followAura();
        refreshHeads();
        scheduleSessionSave();
    }

    function newAuraConversation() {
        showView('aura');
        if (state.aura.turns.length || state.aura.conversation.phase) showConversation(newConversation(state.workspaceId));
        focusAgentInput();
    }

    function openAuraConversation(id, title = '') {
        showConversation(conversationOf(state.workspaceId, id, title));
        return loadConversation(state.aura.conversation);
    }

    // The window turns to a workspace, or starts with it. What was said is read when the workspace is ready.
    function restoreAuraConversation(id) {
        state.aura.conversation = id ? conversationOf(state.workspaceId, id) : newConversation(state.workspaceId);
        renderAura();
    }

    on('workspace', (_detail, instance) => { loadConversation(instance.aura.conversation); });

    /* ---- Reading ---- */

    // Reads what the server has, also what other windows have added. Nothing is invented: it keeps no steps, so a turn from before
    // has none.
    async function loadConversation(conversation) {
        if (!conversation.id || conversation.running || conversation.phase === 'loading') return;
        const known = conversation.turns.length;
        Object.assign(conversation, { phase: 'loading', error: null, since: Date.now() });
        drawAuraWindows(conversation);
        setTimeout(() => { if (conversation.phase === 'loading') drawAuraWindows(conversation); }, AURA_LOAD_NOTE_MS + 20);
        const ask = requestsOf(state);
        let read = null;
        let error = null;
        try {
            read = await Promise.all([
                ask(() => api(`/api/code-studio/conversations/${conversation.id}`)), ask(() => api('/api/code-studio/checkpoints')).catch(() => ({ checkpoints: [] }))
            ]);
        } catch (err) { error = err; }
        conversation.phase = '';
        if (error && error.code === 'conversation_not_found') {
            // Never written in, or deleted by somebody else. What this page has seen of it stays readable until the next message.
            if (!conversation.turns.length) forgetConversation(conversation);
        } else if (error && error.code !== 'workspace_changed') {
            Object.assign(conversation, { phase: 'failed', error });
        } else if (read) {
            const [{ messages, title }, { checkpoints }] = read;
            const own = (checkpoints || []).filter(checkpoint => checkpoint.conversation_id === conversation.id);
            const stored = AURA_MODEL.storedTurns(messages, own, readAuraMemory().cut.get(conversation.id));
            forgetAuraCuts(conversation, stored.length);
            const turns = AURA_MODEL.mergeTurns(conversation.turns.slice(0, known), stored, conversation.turns.slice(known));
            conversation.turns = turns.map(turn => (turn.user ? turn : Object.assign(turn, {
                id: ++auraTurnIds, user: { text: turn.text, chips: [] }, request: { text: turn.text, mode: turn.checkpointId ? 'agent' : 'ask', attachments: [], intent: '' }, took: 0
            })));
            conversation.title = title || conversation.title;
            if (!conversation.running && isAuraCheckpointOpen(own, conversation.id)) noteAuraElsewhere(conversation, true);
        }
        drawAuraWindows(conversation);
        auraWindows(conversation).forEach(instance => runWithInstance(instance, refreshHeads));
    }

    // It is gone. Whoever shows it gets an empty one, with the same mode.
    function forgetConversation(conversation) {
        auraConversations.delete(`${conversation.workspaceId}:${conversation.id}`);
        changeAuraMemory(memory => {
            memory.modes.delete(conversation.id);
            memory.cut.delete(conversation.id);
        });
        auraWindows(conversation).forEach(instance => runWithInstance(instance, () => {
            showConversation(Object.assign(newConversation(conversation.workspaceId), { mode: conversation.mode }));
        }));
    }

    /* ---- The list ---- */

    // state.aura.list: { items, error, handle } while the list is open.
    function openConversationList(anchor = () => shellPart('[data-view-action="conversations"]')) {
        const instance = state;
        const { aura } = instance;
        const list = { items: null, error: null, handle: null, since: Date.now() };
        list.handle = openPopover(anchor, body => {
            const rows = document.createElement('div');
            rows.className = 'cs-popover-scroll cs-aura-conversations';
            rows.addEventListener('keydown', bind(event => moveInConversations(event, rows)));
            body.append(rows);
        }, {
            placement: 'bottom-end', label: tr('codeStudio.auraConversations', 'Conversations'), title: tr('codeStudio.auraConversations', 'Conversations'), sheet: true, minWidth: 260,
            onClose() { if (aura.list === list) aura.list = null; }
        });
        if (!list.handle) return;
        aura.list = list;
        renderConversationList();
        setTimeout(bindInstance(instance, renderConversationList), AURA_LOAD_NOTE_MS + 20);
        readConversationList(list);
    }

    async function readConversationList(list) {
        const target = state;
        list.error = null;
        try {
            const answer = await requestsOf(target)(() => api('/api/code-studio/conversations'));
            list.items = (Array.isArray(answer.conversations) ? answer.conversations : []).filter(item => item && typeof item.id === 'string');
        } catch (err) { list.error = err; }
        if (isLiveInstance(target) && target.aura.list === list) runWithInstance(target, renderConversationList);
    }

    function renderConversationList() {
        const { list } = state.aura;
        if (!list) return;
        const rows = list.handle.body.querySelector('.cs-aura-conversations');
        const items = [];
        const names = { today: tr('codeStudio.auraToday', 'Today'), yesterday: tr('codeStudio.auraYesterday', 'Yesterday'), older: tr('codeStudio.auraOlder', 'Older') };
        if (list.error) items.push({ key: 'error', error: list.error });
        else if (!list.items) items.push(...(Date.now() - list.since < AURA_LOAD_NOTE_MS ? [] : [{ key: 'loading', text: tr('codeStudio.loading', 'Loading…') }]));
        else if (!list.items.length) items.push({ key: 'empty', text: tr('codeStudio.auraNoConversations', 'Nothing has been said in this workspace yet.') });
        else {
            AURA_MODEL.conversationGroups(list.items).forEach(group => items.push({ key: 'head-' + group.id, head: names[group.id] },
                ...group.items.map(item => ({ key: 'c-' + item.id, item, day: group.id !== 'older' }))));
        }
        const { activeElement } = document;
        const lost = rows.contains(activeElement) || activeElement === list.handle.body;
        syncChildren(rows, items, createConversationRow, updateConversationRow);
        if (lost && !rows.contains(document.activeElement)) (rows.querySelector('.is-active') || rows.querySelector('.cs-aura-conversation') || list.handle.body).focus({ preventScroll: true });
        list.handle.reposition();
    }

    function createConversationRow({ key, item, head, error }) {
        if (item) {
            const row = document.createElement('div');
            row.className = 'cs-aura-conversation-row';
            const open = studioButton('cs-row cs-aura-conversation', () => {
                state.aura.list.handle.close();
                openAuraConversation(item.id, item.title);
                focusAgentInput();
            });
            open.dataset.conversation = item.id;
            open.innerHTML = '<span class="cs-aura-icon"></span><span class="cs-row-label"></span><time class="cs-aura-time"></time>';
            const remove = studioButton('cs-iconbtn is-small', () => deleteConversation(item.id));
            remove.dataset.conversationDelete = item.id;
            setIcon(remove, 'trash', 14);
            row.append(open, remove);
            return row;
        }
        const line = document.createElement(head ? 'h3' : 'p');
        line.className = head ? 'cs-menu-header' : 'cs-aura-list-note';
        if (error) {
            const again = studioButton('cs-btn is-small', () => {
                Object.assign(state.aura.list, { items: null, error: null, since: Date.now() });
                readConversationList(state.aura.list);
                renderConversationList();
            });
            again.textContent = tr('codeStudio.tryAgain', 'Try again');
            line.append(document.createElement('span'), again);
        }
        line.dataset.kind = key;
        return line;
    }

    function updateConversationRow(row, { item, day, head, text, error }) {
        if (!item) {
            setText(error ? row.firstElementChild : row, error ? errorText(error) : head || text);
            return;
        }
        const known = auraConversations.get(`${state.workspaceId}:${item.id}`);
        const works = !!known && !!(known.running || known.remote);
        const active = state.aura.conversationId === item.id;
        const [open, remove] = row.children;
        const [icon, label, time] = open.children;
        const title = item.title || tr('codeStudio.auraUntitled', 'Without a title');
        open.classList.toggle('is-active', active);
        setAttribute(open, 'aria-current', active ? 'true' : null);
        icon.classList.toggle('is-running', works);
        setIcon(icon, works ? '' : active ? 'check' : 'ask', 14);
        setText(label, title);
        setAttribute(open, 'title', title);
        const at = new Date(item.last_active_at || item.created_at);
        setText(time, Number.isNaN(at.getTime()) ? '' : new Intl.DateTimeFormat(document.documentElement.lang || undefined, day ? { timeStyle: 'short' } : { day: 'numeric', month: 'short' }).format(at));
        setAttribute(remove, 'title', tr('desktop.delete', 'Delete'));
        setAttribute(remove, 'aria-label', tr('codeStudio.auraDeleteConversation', 'Delete “{{title}}”', { title }));
    }

    function moveInConversations(event, rows) {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        const row = event.target.closest('.cs-aura-conversation-row');
        if (event.key === 'Delete' && row) {
            event.preventDefault();
            deleteConversation(row.querySelector('[data-conversation]').dataset.conversation);
        }
        if (!step) return;
        event.preventDefault();
        const all = Array.from(rows.querySelectorAll('.cs-aura-conversation'));
        const at = all.indexOf(row && row.querySelector('.cs-aura-conversation'));
        const next = all[(at + step + all.length) % all.length];
        if (next) next.focus();
    }

    async function deleteConversation(id) {
        const target = state;
        const { list } = target.aura;
        const known = auraConversations.get(`${target.workspaceId}:${id}`);
        const item = (list && list.items || []).find(entry => entry.id === id) || known;
        if (!item) return;
        const ask = requestsOf(target);
        const answer = await askChoice({
            title: tr('codeStudio.auraDeleteTitle', 'Delete this conversation?'), details: [item.title || tr('codeStudio.auraUntitled', 'Without a title')], prose: true,
            message: tr('codeStudio.auraDeleteText', 'What was said is gone for good. Your files stay as they are.'), focus: 'cancel',
            choices: [{ id: 'delete', kind: 'danger', icon: 'trash', label: tr('desktop.delete', 'Delete') }]
        });
        if (answer !== 'delete') return;
        let partly = false;
        try {
            const result = await ask(() => api('/api/code-studio/conversations/' + encodeURIComponent(id), { method: 'DELETE' }));
            partly = !!result && result.code === 'deletion_incomplete';
        } catch (err) {
            if (err.code !== 'conversation_not_found') {
                if (ask.here()) runWithInstance(target, () => showNotice({ tone: 'warning', text: aiErrorInfo(err, 'chat').text }));
                return;
            }
        }
        const gone = auraConversations.get(`${target.workspaceId}:${id}`);
        if (gone) forgetConversation(gone);
        if (!ask.here()) return;
        runWithInstance(target, () => {
            if (partly) showNotice({ text: aiErrorInfo(aiError('deletion_incomplete', 207), 'chat').text });
            if (list && list.items) list.items = list.items.filter(entry => entry.id !== id);
            renderConversationList();
        });
    }

    registerStudioCommands('aura', [
        ['aura-new', () => tr('codeStudio.auraNew', 'New conversation with Aura'), { icon: 'chat-new', run: () => newAuraConversation() }],
        ['aura-conversations', () => tr('codeStudio.auraShowConversations', 'Conversations with Aura'), {
            icon: 'list', run() {
                showView('aura');
                openConversationList();
            }
        }]
    ]);
