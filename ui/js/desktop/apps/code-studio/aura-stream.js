    // Aura: the connection of one turn, from the request to its end, and how it is stopped. Everything about the transport is here
    // and nowhere else; what the events mean is in aura-model.js.
    //
    //   openAuraTurn({ message, context, sessionId, onEvent })
    //       { ended, stop(), abort() }. ended resolves with { complete, stopped, error } for AURA_MODEL.endTurn() and never rejects.
    //       stop() asks the server to end the turn and reads on, because what Aura has changed comes last. abort() only hangs up,
    //       for a window that closes; without its connection the server ends the turn as well.

    const AURA_MODEL = window.CodeStudioAuraModel;
    const AURA_STOP_AGAIN_MS = 3000;    // A stop that comes before the server has begun with the turn has no effect.
    const AURA_STOP_LATEST_MS = 15000;
    const AURA_SILENCE_MS = 60000;      // The server says something every 15 seconds, also when Aura does not.

    // Every conversation is a session of its own on the server. Its id is made from the workspace and the conversation.
    function auraSessionId(workspaceId, conversationId) { return `code-studio:${workspaceId}:${conversationId}`; }

    function openAuraTurn({ message, context, sessionId, onEvent }) {
        const instance = state;
        const controller = new AbortController();
        const timers = new Set();
        const later = (ms, run) => {
            const timer = setTimeout(() => {
                timers.delete(timer);
                run();
            }, ms);
            timers.add(timer);
            return timer;
        };
        let stopped = false;
        let silent = false;
        let watch = 0;
        const heard = () => {
            clearTimeout(watch);
            timers.delete(watch);
            watch = later(AURA_SILENCE_MS, () => {
                silent = true;
                controller.abort();
            });
        };

        async function read() {
            heard();
            const response = await fetch('/api/desktop/chat/stream', {
                method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, context }), signal: controller.signal
            });
            if (!response.ok) throw await auraResponseError(response);
            const reader = response.body.getReader();
            let complete = false;
            let failure = null;
            // The parser cancels its reader at the mark that ends the answer, and only there. A connection that breaks ends the
            // stream just the same.
            const watched = {
                async read() {
                    const part = await reader.read();
                    heard();
                    return part;
                },
                cancel() {
                    complete = true;
                    return reader.cancel();
                }
            };
            await window.AuraChatStreamParser.readFetchEventStream({ body: { getReader: () => watched } }, { onEvent, onError: err => { failure = err; } });
            if (failure) console.warn('Code Studio: the connection of a turn broke', failure);
            return complete;
        }

        // silent: as with a connection that broke
        const ended = read().then(complete => ({ complete, stopped, error: null }), err => ({ complete: false, stopped, error: stopped || silent ? null : auraTurnError(err) }))
            .finally(() => timers.forEach(clearTimeout));

        const askToStop = () => {
            if (!isLiveInstance(instance)) return;
            runWithInstance(instance, () => api('/api/admin/stop', { method: 'POST', body: JSON.stringify({ session_id: sessionId }) })).catch(() => {
                controller.abort(); // Hanging up ends the turn as well.
            });
        };

        return {
            ended,
            stop() {
                if (stopped) return;
                stopped = true;
                askToStop();
                later(AURA_STOP_AGAIN_MS, askToStop);
                later(AURA_STOP_LATEST_MS, () => controller.abort());
            },
            abort() {
                stopped = true;
                controller.abort();
            }
        };
    }

    async function auraResponseError(response) {
        const body = await response.json().catch(() => null) || {};
        const error = new Error(body.message || body.error || '');
        error.status = response.status;
        error.code = body.code || '';
        return error;
    }

    // The end of a turn that never reached the stream, as AURA_MODEL.endTurn() wants it.
    function auraTurnError(err) {
        const { code, status, name, message } = err || {};
        return { code: code && typeof code === 'string' ? code : status ? '' : name === 'TypeError' ? 'network' : '', status: status || 0, text: String(message || '') };
    }

    /* ---- Turns of other pages ---- */

    // The same conversation can be open in another tab of the browser or on another computer. The server does not refuse a second
    // turn there, it lets it wait. So the page listens: the events of every turn carry the name of its conversation, and a state of
    // the files that is still open belongs to a turn that runs. conversation.remote is { heardAt, kept, timer } for as long.

    const AURA_REMOTE_LOOK_MS = 5000;
    const AURA_REMOTE_SILENCE_MS = 45000; // No sign of life for that long: it has ended, and its end was missed.
    const AURA_REMOTE_ECHO_MS = 3000;     // The events of a turn of this page arrive here as well, and later than its answer.
    const AURA_REMOTE_EVENTS = ['llm_stream_delta', 'agent_action', 'token_update', 'thinking_block'];
    let auraListeners = 0;

    function auraConversationOfSession(sessionId) {
        const [, workspaceId, id] = /^code-studio:(.+):([a-z0-9]+)$/.exec(String(sessionId || '')) || [];
        const conversation = id && auraConversations.get(`${workspaceId}:${id}`);
        return conversation && !conversation.running && Date.now() - conversation.endedAt > AURA_REMOTE_ECHO_MS ? conversation : null;
    }

    function hearAuraWork(payload) {
        const conversation = payload && auraConversationOfSession(payload.session_id);
        if (conversation) noteAuraElsewhere(conversation);
    }

    // The last thing that is said of a turn whose page went away.
    function hearAuraSealed(payload) {
        const conversation = payload && auraConversationOfSession(payload.session_id);
        if (conversation && conversation.remote) lookAuraElsewhere(conversation, 500);
    }

    function hearAuraEnd(message) {
        let event = null;
        try { event = JSON.parse(message.data); } catch (_) { /* not for us */ }
        const conversation = event && ['done', 'error_recovery'].includes(event.event) && auraConversationOfSession(event.session_id);
        if (conversation && conversation.remote) endAuraElsewhere(conversation);
    }

    function noteAuraElsewhere(conversation, kept = false) {
        const known = conversation.remote;
        if (known) {
            known.heardAt = Date.now();
            return;
        }
        conversation.remote = { heardAt: Date.now(), kept, timer: 0 };
        lookAuraElsewhere(conversation);
        drawAuraWindows(conversation);
    }

    function endAuraElsewhere(conversation) {
        clearTimeout(conversation.remote.timer);
        conversation.remote = null;
        drawAuraWindows(conversation);
        const [instance] = auraWindows(conversation);
        if (instance) runWithInstance(instance, () => loadConversation(conversation));
    }

    // Events can be missed. kept: the turn keeps a state of the files, so its end can be read.
    function lookAuraElsewhere(conversation, ms = AURA_REMOTE_LOOK_MS) {
        const { remote } = conversation;
        clearTimeout(remote.timer);
        remote.timer = setTimeout(async () => {
            const [instance] = auraWindows(conversation);
            if (!instance || conversation.remote !== remote) {
                if (conversation.remote === remote) conversation.remote = null; // Nobody looks at it any more.
                return;
            }
            const answer = await runWithInstance(instance, () => api('/api/code-studio/checkpoints')).catch(() => null);
            if (conversation.remote !== remote) return;
            const runs = !!answer && isAuraCheckpointOpen(answer.checkpoints, conversation.id);
            if (runs) Object.assign(remote, { heardAt: Date.now(), kept: true });
            if (answer && !runs && (remote.kept || Date.now() - remote.heardAt > AURA_REMOTE_SILENCE_MS)) endAuraElsewhere(conversation);
            else lookAuraElsewhere(conversation);
        }, ms);
    }

    function isAuraCheckpointOpen(checkpoints, conversationId) {
        return (Array.isArray(checkpoints) ? checkpoints : []).some(({ state: phase, conversation_id: id }) => phase === 'open' && id === conversationId);
    }

    // One listener for the page, as long as there is a window.
    on('workspace', (_detail, instance) => {
        const sse = window.AuraSSE;
        if (instance.hearsAura || !sse) return;
        instance.hearsAura = true;
        const listen = way => {
            AURA_REMOTE_EVENTS.forEach(type => sse[way](type, hearAuraWork));
            sse[way]('code_studio_checkpoint', hearAuraSealed);
            const legacy = way === 'on' ? sse.onLegacy : sse.offLegacy;
            if (legacy) legacy.call(sse, hearAuraEnd);
        };
        if (++auraListeners === 1) listen('on');
        addDisposer(instance, () => { if (!--auraListeners) listen('off'); });
    });
