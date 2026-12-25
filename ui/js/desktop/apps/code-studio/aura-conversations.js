    // The conversations with Aura in a workspace: the one that is shown, the list, a new one, opening and deleting. The server
    // keeps their words. What this page has seen of them, with the steps, stays here until it is loaded again.
    //
    //   newAuraConversation()          an empty one; the server knows it with its first message
    //   openAuraConversation(id)       shows one of this workspace
    //   openConversationList(anchor)   the list
    //
    // A conversation, shared by the windows of the page: { id: '' until the first message, workspaceId, title, mode, turns, shown,
    // phase: '' | 'loading' | 'failed', error, since, readAt, running, endedAt }. running is that of aura-session.js, also when the
    // turn belongs to another window. Whether another page works in it says aura-elsewhere.js.

    const AURA_MEMORY_KEY = 'aurago.codeStudio.aura.v1';
    const AURA_MEMORY_LIMIT = 100;
    const AURA_MEMORY_TURNS = 20;
    const AURA_SHOWN = 60; // turns; the ones before wait behind a button
    const AURA_LOAD_NOTE_MS = 300; // Something that is there sooner needs no sign that it is on its way.
    const auraConversations = new Map(); // workspace:id -> conversation

    /* ---- What the browser remembers ---- */

    // last: the mode chosen last. modes: that of each conversation. turns: for each conversation those that have not ended well, as
    // recall() of AURA_HISTORY takes them: { key, mark, at, mode, cut }. No words of anybody are in there.
    function readAuraMemory() {
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem(AURA_MEMORY_KEY)); } catch (_) { /* no storage, or damaged */ }
        const entries = (values, valid) => new Map(Object.entries(values && typeof values === 'object' ? values : {}).filter(([, value]) => valid(value)));
        const { last, modes, turns } = stored && typeof stored === 'object' ? stored : {};
        const isMode = value => value === 'ask' || value === 'agent';
        const isTurn = value => !!value && typeof value.mark === 'string' && Number.isFinite(value.at) && isMode(value.mode);
        return { last: isMode(last) ? last : 'agent', modes: entries(modes, isMode), turns: entries(turns, value => Array.isArray(value) && value.every(isTurn)) };
    }

    function changeAuraMemory(change) {
        const memory = readAuraMemory();
        change(memory);
        const latest = values => Object.fromEntries([...values].slice(-AURA_MEMORY_LIMIT));
        try { localStorage.setItem(AURA_MEMORY_KEY, JSON.stringify({ last: memory.last, modes: latest(memory.modes), turns: latest(memory.turns) })); } catch (_) { /* full, or none */ }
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

    // How a turn was sent is not in the store of the server, and neither is that its window went away: the server ends it then, and
    // nobody is there to say it. more: { cut: true } for that. It is kept from the beginning, because a page can go without a word.
    function rememberAuraTurn({ turn, conversation }, more = {}) {
        if (!conversation.id) return;
        changeAuraMemory(({ turns }) => {
            const others = (turns.get(conversation.id) || []).filter(entry => entry.key !== turn.sentAt);
            turns.delete(conversation.id); // The one used last stands last and stays longest.
            turns.set(conversation.id, [...others, { key: turn.sentAt, mark: AURA_HISTORY.markOf(turn.user.text), at: turn.at || 0, mode: turn.request.mode, ...more }].slice(-AURA_MEMORY_TURNS));
        });
    }

    // It has ended well. The same words from before that the server has never got go as well: they would fit this one.
    function forgetAuraTurn({ turn, conversation }) {
        const mark = AURA_HISTORY.markOf(turn.user.text);
        const known = readAuraMemory().turns.get(conversation.id) || [];
        const left = known.filter(entry => entry.key !== turn.sentAt && (entry.mark !== mark || entry.at));
        if (left.length < known.length) changeAuraMemory(({ turns }) => { if (left.length) turns.set(conversation.id, left); else turns.delete(conversation.id); });
    }

    /* ---- The one that is shown ---- */

    function newConversation(workspaceId, id = '', title = '') {
        const { last, modes } = readAuraMemory();
        return { id, workspaceId, title, mode: modes.get(id) || last, turns: [], shown: AURA_SHOWN, phase: '', error: null, since: 0, readAt: 0, running: null, endedAt: 0 };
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

    // Every window that shows it, and the one whose turn it is: that one may show another conversation meanwhile. What cannot be
    // drawn in one of them stops neither the others nor the turn.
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
    // has none. What becomes of the turns that this page knows is the table at the start of aura-history-model.js.
    // quiet: nobody has asked for it, so a server that does not answer is no news.
    async function loadConversation(conversation, { quiet = false } = {}) {
        if (!conversation.id || conversation.running || conversation.phase === 'loading') return;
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
        } else if (error && quiet) {
            watchLastAuraTurn(conversation, undefined, []);
        } else if (error && error.code !== 'workspace_changed') {
            Object.assign(conversation, { phase: 'failed', error });
        } else if (read) {
            try { takeAuraMessages(conversation, ...read); } catch (err) {
                console.error('Code Studio: a conversation cannot be read', err);
                Object.assign(conversation, { phase: 'failed', error: aiError('conversations_failed', 500) });
            }
        }
        drawAuraWindows(conversation);
        auraWindows(conversation).forEach(instance => runWithInstance(instance, () => {
            refreshHeads();
            followAuraDraft();
        }));
    }

    function takeAuraMessages(conversation, { messages, title, running }, { checkpoints }) {
        const own = (Array.isArray(checkpoints) ? checkpoints : []).filter(checkpoint => checkpoint && checkpoint.conversation_id === conversation.id);
        const stored = AURA_HISTORY.storedTurns(messages, own, readAuraMemory().turns.get(conversation.id));
        conversation.turns = AURA_HISTORY.mergeTurns(conversation.turns, stored).map(turn => (turn.user ? turn : asAuraTurn(turn)));
        const last = conversation.turns.at(-1);
        // Without an answer, "Stopped" says more than that none was kept.
        if (last && conversation.stoppedHere && AURA_HISTORY.lifeOf(last) === 'silent') last.stoppedHere = true;
        Object.assign(conversation, { title: title || conversation.title, readAt: Date.now(), stoppedHere: false });
        watchLastAuraTurn(conversation, running, own);
    }

    // A turn as the log and "send again" take it. mode is '' when nobody knows how it was sent, see auraResendLabel().
    function asAuraTurn(turn) {
        return Object.assign(turn, { id: ++auraTurnIds, user: { text: turn.text, chips: [] }, request: { text: turn.text, mode: turn.mode, attachments: [], intent: '' }, took: 0, sentAt: 0 });
    }

    // The last question has no answer: somebody may still work on it, here or elsewhere. As long as nobody knows, the page looks
    // again by itself.
    function watchLastAuraTurn(conversation, running, checkpoints) {
        const turn = conversation.turns.at(-1);
        if (conversation.running) return;
        if (running === true) {
            // The end of a turn is told before the server lets go of its conversation.
            if (!turn || AURA_HISTORY.lifeOf(turn) !== 'ended' || Date.now() - conversation.endedAt > AURA_ECHO_MS) noteAuraElsewhere(conversation);
            return;
        }
        if (!turn || turn.closed || !['cut', 'silent'].includes(AURA_HISTORY.lifeOf(turn))) return;
        const checkpoint = turn.checkpointId && checkpoints.find(({ id }) => id === turn.checkpointId);
        const session = auraSessionOf(conversation);
        const beganAt = turn.at || turn.sentAt || Date.now();
        const fate = AURA_HISTORY.fateOf({ running, checkpoint: checkpoint ? checkpoint.state : '', quiet: session ? Date.now() - session.heardAt : Infinity, age: Date.now() - beganAt });
        if (fate === 'over') {
            if (forgetAuraSession(conversation)) drawAuraWork(conversation.workspaceId);
        } else if (fate === 'unsure' || !session || session.doubt) noteAuraElsewhere(conversation, { kept: !!checkpoint && fate === 'runs', doubt: fate === 'unsure', beganAt });
    }

    // It is gone. Whoever shows it gets an empty one, with the same mode.
    function forgetConversation(conversation) {
        forgetAuraSession(conversation);
        auraConversations.delete(`${conversation.workspaceId}:${conversation.id}`);
        changeAuraMemory(memory => {
            memory.modes.delete(conversation.id);
            memory.turns.delete(conversation.id);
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
        const all = list.items && [...auraKeptHere(state.workspaceId, list.items), ...list.items];
        const names = { today: tr('codeStudio.auraToday', 'Today'), yesterday: tr('codeStudio.auraYesterday', 'Yesterday'), older: tr('codeStudio.auraOlder', 'Older') };
        if (list.error) items.push({ key: 'error', error: list.error });
        else if (!list.items) items.push(...(Date.now() - list.since < AURA_LOAD_NOTE_MS ? [] : [{ key: 'loading', text: tr('codeStudio.loading', 'Loading…') }]));
        else if (!all.length) items.push({ key: 'empty', text: tr('codeStudio.auraNoConversations', 'Nothing has been said in this workspace yet.') });
        else {
            AURA_HISTORY.conversationGroups(all).forEach(group => items.push({ key: 'head-' + group.id, head: names[group.id] },
                ...group.items.map(item => ({ key: 'c-' + item.id, item, day: group.id !== 'older' }))));
        }
        const { activeElement } = document;
        const lost = rows.contains(activeElement) || activeElement === list.handle.body;
        syncAuraParts(rows, items, createConversationRow, updateConversationRow, ({ item, head, text }) => (item ? item.title : head || text));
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
        const session = auraSessionOf({ workspaceId: state.workspaceId, id: item.id });
        const works = !!(known && known.running) || !!(session && !session.doubt) || item.running === true;
        const active = state.aura.conversationId === item.id;
        const [open, remove] = row.children;
        const [icon, label, time] = open.children;
        const title = item.title || tr('codeStudio.auraUntitled', 'Without a title');
        open.classList.toggle('is-active', active);
        setAttribute(open, 'aria-current', active ? 'true' : null);
        icon.classList.toggle('is-running', works);
        setIcon(icon, works ? '' : item.unsent ? 'warning' : active ? 'check' : 'ask', 14);
        setSignText(label, title);
        setAttribute(open, 'title', signText(title));
        const at = new Date(item.last_active_at || item.created_at);
        setText(time, item.unsent ? tr('codeStudio.auraMessageUnsent', 'not sent') : Number.isNaN(at.getTime()) ? '' : new Intl.DateTimeFormat(document.documentElement.lang || undefined, day ? { timeStyle: 'short' } : { day: 'numeric', month: 'short' }).format(at));
        setAttribute(remove, 'title', tr('desktop.delete', 'Delete'));
        setAttribute(remove, 'aria-label', tr('codeStudio.auraDeleteConversation', 'Delete “{{title}}”', { title: signText(title) }));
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
            title: tr('codeStudio.auraDeleteTitle', 'Delete this conversation?'), details: [signText(item.title || tr('codeStudio.auraUntitled', 'Without a title'))], prose: true,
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
