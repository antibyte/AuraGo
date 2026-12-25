    // Aura: the connection of one turn, from the request to its end, and how it is stopped. Everything about the transport is here
    // and nowhere else; what the events mean is in aura-model.js.
    //
    //   openAuraTurn({ message, context, sessionId, onBegin, onEvent })
    //       { ended, stop(), abort() }. ended resolves with { complete, stopped, error } for AURA_MODEL.endTurn() and never rejects.
    //       stop() asks the server to end the turn and reads on, because what Aura has changed comes last. abort() only hangs up,
    //       for a window that closes; without its connection the server ends the turn as well.
    //       onBegin(at): the server has taken the message, at is the time there, or 0.

    const AURA_MODEL = window.CodeStudioAuraModel;
    const AURA_HISTORY = window.CodeStudioAuraHistoryModel;
    const AURA_STOP_AGAIN_MS = 3000;    // A stop that comes before the server has begun with the turn has no effect.
    const AURA_STOP_LATEST_MS = 15000;
    const AURA_SILENCE_MS = 60000;      // The server says something every 15 seconds, also when Aura does not.

    // Every conversation is a session of its own on the server. Its id is made from the workspace and the conversation.
    function auraSessionId(workspaceId, conversationId) { return `code-studio:${workspaceId}:${conversationId}`; }

    function openAuraTurn({ message, context, sessionId, onBegin, onEvent }) {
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
            onBegin(Date.parse(response.headers.get('Date')) || 0);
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
