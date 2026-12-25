    // Aura: who else works in this workspace. A conversation can be open in another tab of the browser or on another computer, and
    // its turn changes the files that are open here. The server does not refuse a second turn, it lets it wait. So the page listens:
    // the events of every turn carry the name of its conversation. What it has heard is checked against what the server knows.
    //
    //   auraElsewhere()         who works in the conversation that is shown: 'window' of this page, another 'page', or ''
    //   auraAtWork(id)          who works in a workspace, whichever conversation: null | { instance } | { session }
    //   findAuraAtWork(id)      the same after asking the server; before something that must not meet a turn
    //   auraDoubtsIn(id)        the turns of which nobody knows whether they are over
    //
    // A session: { workspaceId, id, beganAt, heardAt, kept: it has a state of the files, doubt: nobody knows whether it still runs,
    // stopAt: when it was asked to stop, looking, timer }. There is one for as long as a turn may run.

    const AURA_LOOK_MS = 5000;
    const AURA_DOUBT_LOOK_MS = 10000;
    const AURA_QUIET_LOOK_MS = 10000;     // Of a turn that says something the server need not be asked.
    const AURA_ECHO_MS = 3000;            // The events of a turn of this page arrive here as well, and later than its answer.
    const AURA_STOP_PATIENCE_MS = 15000;
    const AURA_ELSEWHERE_EVENTS = ['llm_stream_delta', 'agent_action', 'token_update', 'thinking_block'];
    const auraSessions = new Map();       // workspace:conversation -> session
    let auraListeners = 0;

    function auraSessionOf({ workspaceId, id }) { return (id && auraSessions.get(`${workspaceId}:${id}`)) || null; }

    function auraElsewhere() {
        const { conversation } = state.aura;
        const session = auraSessionOf(conversation);
        return conversation.running && conversation.running !== state.aura.running ? 'window' : session && !session.doubt ? 'page' : '';
    }

    function auraSessionsIn(workspaceId) { return Array.from(auraSessions.values()).filter(session => session.workspaceId === workspaceId); }

    function auraDoubtsIn(workspaceId) { return auraSessionsIn(workspaceId).filter(session => session.doubt); }

    function auraAtWork(workspaceId) {
        const instance = windowsOnWorkspace(workspaceId).find(({ aura }) => aura.running);
        const session = auraSessionsIn(workspaceId).find(({ doubt }) => !doubt);
        return instance ? { instance } : session ? { session } : null;
    }

    // The panel of every window on the workspace, and the cards whose files must not be reset now.
    function drawAuraWork(workspaceId) {
        windowsOnWorkspace(workspaceId).forEach(instance => runWithInstance(instance, () => {
            renderAura();
            drawCheckpoints();
        }));
    }

    /* ---- Hearing ---- */

    // null for a turn of this page, that one is known better, and for the last events of one that has just ended.
    function auraNameOf(sessionId) {
        const [, workspaceId, id] = /^code-studio:(.+):([a-z0-9]+)$/.exec(String(sessionId || '')) || [];
        const conversation = id && auraConversations.get(`${workspaceId}:${id}`);
        const own = conversation && (conversation.running || Date.now() - conversation.endedAt < AURA_ECHO_MS);
        return id && !own && windowsOnWorkspace(workspaceId).length ? { workspaceId, id } : null;
    }

    function hearAuraWork(payload) {
        const name = payload && auraNameOf(payload.session_id);
        if (!name) return;
        const known = auraSessionOf(name);
        noteAuraElsewhere(name);
        if (!known) readAuraSession(name, { quiet: true }); // What was asked is on the server from the beginning.
    }

    function readAuraSession({ workspaceId, id }, how) {
        const conversation = auraConversations.get(`${workspaceId}:${id}`);
        const [instance] = conversation ? auraWindows(conversation) : [];
        if (instance) runWithInstance(instance, () => loadConversation(conversation, how));
    }

    // The last thing that is said of a turn whose page went away. Its answer is stored right after.
    function hearAuraSealed(payload) {
        const session = payload && auraSessionOf(auraNameOf(payload.session_id) || {});
        if (session) lookAtAuraSession(session, 500);
    }

    function hearAuraEnd(message) {
        let event = null;
        try { event = JSON.parse(message.data); } catch (_) { /* not for us */ }
        const session = event && ['done', 'error_recovery'].includes(event.event) && auraSessionOf(auraNameOf(event.session_id) || {});
        if (session) endAuraSession(session);
    }

    // kept: there is an open state of the files. doubt: it began at beganAt, and nothing was heard of it here.
    function noteAuraElsewhere({ workspaceId, id }, { kept = false, doubt = false, beganAt = Date.now() } = {}) {
        const known = auraSessionOf({ workspaceId, id });
        if (known) {
            const doubted = known.doubt;
            Object.assign(known, { doubt, kept: known.kept || kept, ...(!doubt && { heardAt: Date.now() }) });
            if (doubted !== doubt) drawAuraWork(workspaceId);
            return known;
        }
        const session = { workspaceId, id, beganAt, heardAt: doubt ? 0 : Date.now(), kept, doubt, stopAt: 0, looking: false, timer: 0 };
        auraSessions.set(`${workspaceId}:${id}`, session);
        lookAtAuraSession(session, doubt ? AURA_DOUBT_LOOK_MS : AURA_LOOK_MS);
        drawAuraWork(workspaceId);
        return session;
    }

    // Without a word about it: a turn of this page begins in the conversation, or it was deleted.
    function forgetAuraSession({ workspaceId, id }) {
        const session = auraSessionOf({ workspaceId, id });
        if (!session) return false;
        clearTimeout(session.timer);
        auraSessions.delete(`${workspaceId}:${id}`);
        return true;
    }

    // It is over: whoever shows the conversation reads what came of it.
    function endAuraSession(session) {
        if (auraSessionOf(session) !== session) return;
        forgetAuraSession(session);
        const conversation = auraConversations.get(`${session.workspaceId}:${session.id}`);
        if (conversation) Object.assign(conversation, { endedAt: Date.now(), stoppedHere: !!session.stopAt });
        readAuraSession(session);
        drawAuraWork(session.workspaceId);
    }

    /* ---- Asking ---- */

    function lookAtAuraSession(session, ms) {
        clearTimeout(session.timer);
        session.timer = setTimeout(() => { checkAuraSession(session); }, ms);
    }

    // Events can be missed, and a turn can be quiet for minutes. An open state of the files belongs to a turn that runs; for the
    // others the conversation is read. An answer that is there is an end, silence is none.
    async function checkAuraSession(session) {
        const [instance] = windowsOnWorkspace(session.workspaceId);
        const there = () => auraSessionOf(session) === session;
        if (!there()) return;
        if (!instance) {
            forgetAuraSession(session); // Nobody looks at it any more.
            return;
        }
        const ask = requestsOf(instance);
        const read = url => ask(() => api(url)).catch(() => null);
        const wait = () => lookAtAuraSession(session, session.doubt ? AURA_DOUBT_LOOK_MS : AURA_LOOK_MS);
        clearTimeout(session.timer);
        const states = await read('/api/code-studio/checkpoints');
        if (!there()) return;
        if (!states) {
            wait(); // The server does not answer, so nothing is new.
            return;
        }
        const open = isAuraCheckpointOpen(states.checkpoints, session.id);
        const facts = { checkpoint: open ? 'open' : session.kept ? 'sealed' : '', quiet: Date.now() - session.heardAt, age: Date.now() - session.beganAt };
        session.kept = session.kept || open;
        if (!facts.checkpoint && facts.quiet > AURA_QUIET_LOOK_MS) {
            const answer = await read('/api/code-studio/conversations/' + session.id);
            if (!there()) return;
            if (answer) facts.running = typeof answer.running === 'boolean' ? answer.running : isAuraAnswered(answer.messages) ? false : undefined;
        }
        const fate = AURA_HISTORY.fateOf(facts);
        if (fate === 'over') {
            endAuraSession(session);
            return;
        }
        const doubt = fate === 'unsure';
        const late = !!session.stopAt && Date.now() - session.stopAt > AURA_STOP_PATIENCE_MS;
        if (session.doubt !== doubt || late) {
            session.doubt = doubt;
            drawAuraWork(session.workspaceId);
        }
        wait();
    }

    function isAuraAnswered(messages) {
        const last = Array.isArray(messages) ? messages[messages.length - 1] : null;
        return !!last && last.role === 'assistant';
    }

    function isAuraCheckpointOpen(checkpoints, conversationId) {
        return (Array.isArray(checkpoints) ? checkpoints : []).some(({ state: phase, conversation_id: id }) => phase === 'open' && id === conversationId);
    }

    // Somebody may have begun before this page was there, or while it could not hear anything. Without an answer it stays with
    // what the page knows; the server has the last word in any case.
    async function findAuraAtWork(workspaceId) {
        const [instance] = windowsOnWorkspace(workspaceId);
        const known = auraAtWork(workspaceId);
        if (known || !instance) return known;
        const ask = requestsOf(instance);
        const read = url => ask(() => api(url)).catch(() => ({}));
        const [{ checkpoints }, { conversations }] = await Promise.all([read('/api/code-studio/checkpoints'), read('/api/code-studio/conversations')]);
        const note = (id, more) => {
            const name = typeof id === 'string' && auraNameOf(auraSessionId(workspaceId, id));
            if (name) noteAuraElsewhere(name, more);
        };
        (Array.isArray(checkpoints) ? checkpoints : []).filter(item => item.state === 'open').forEach(item => note(item.conversation_id, { kept: true }));
        (Array.isArray(conversations) ? conversations : []).filter(item => item && item.running === true).forEach(item => note(item.id));
        return auraAtWork(workspaceId);
    }

    /* ---- Stopping ---- */

    // The button of a conversation in which another window or page works. That it was pressed shows at once; the end comes when the
    // turn is over. One that goes on after all can be stopped again.
    function stopAuraElsewhere() {
        const { conversation } = state.aura;
        if (conversation.running) runWithInstance(conversation.running.instance, () => stopAura());
        else stopAuraSession(auraSessionOf(conversation));
    }

    function stopAuraSession(session) {
        if (!session || auraStopState(session) === 'asked') return;
        session.stopAt = Date.now();
        drawAuraWork(session.workspaceId);
        const target = state;
        api('/api/admin/stop', { method: 'POST', body: JSON.stringify({ session_id: auraSessionId(session.workspaceId, session.id) }) }).then(() => lookAtAuraSession(session, 500), err => {
            session.stopAt = 0;
            drawAuraWork(session.workspaceId);
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
        });
        setTimeout(() => { if (auraSessionOf(session) === session) drawAuraWork(session.workspaceId); }, AURA_STOP_PATIENCE_MS + 50);
    }

    // '' | 'asked' | 'late': it was asked to stop, and it still runs after a time in which others have ended.
    function auraStopState({ stopAt }) { return !stopAt ? '' : Date.now() - stopAt < AURA_STOP_PATIENCE_MS ? 'asked' : 'late'; }

    // One listener for the page, as long as there is a window.
    on('workspace', (_detail, instance) => {
        const sse = window.AuraSSE;
        if (instance.hearsAura || !sse) return;
        instance.hearsAura = true;
        const listen = way => {
            AURA_ELSEWHERE_EVENTS.forEach(type => sse[way](type, hearAuraWork));
            sse[way]('code_studio_checkpoint', hearAuraSealed);
            const legacy = way === 'on' ? sse.onLegacy : sse.offLegacy;
            if (legacy) legacy.call(sse, hearAuraEnd);
        };
        if (++auraListeners === 1) listen('on');
        addDisposer(instance, () => { if (!--auraListeners) listen('off'); });
    });
