    // Aura: the connection of one turn. Everything about its transport and its end is here; what the events mean is in aura-model.js.

    const AURA_MODEL = window.CodeStudioAuraModel;
    const AURA_SESSION = 'virtual-desktop';

    // Sends a message and hands every event of the answer to onEvent. complete says whether the server finished the answer:
    // a connection that breaks ends the stream just the same.
    async function runAuraTurn({ message, context, signal, onEvent }) {
        const response = await fetch('/api/desktop/chat/stream', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, context }), signal
        });
        if (!response.ok) throw await auraResponseError(response);
        const reader = response.body.getReader();
        let complete = false;
        let failure = null;
        // The parser cancels its reader at the mark that ends the answer, and only there.
        const watched = { read: () => reader.read(), cancel: () => { complete = true; return reader.cancel(); } };
        await window.AuraChatStreamParser.readFetchEventStream({ body: { getReader: () => watched } }, { onEvent, onError: err => { failure = err; } });
        if (failure && (failure.name === 'AbortError' || signal.aborted)) throw failure;
        return { complete };
    }

    async function auraResponseError(response) {
        const body = await response.json().catch(() => null) || {};
        const error = new Error(body.message || body.error || '');
        error.status = response.status;
        error.code = body.code || '';
        return error;
    }

    // What went wrong with a turn: { text, retry } in words, for the line below what Aura did until then.
    function auraFailure(error) {
        const { code, status, text } = error;
        if (code === 'desktop_readonly' || status === 403) return { text: tr('codeStudio.auraReadOnly', 'The desktop is read-only. Aura is off here.'), retry: false };
        if (status === 401) return { text: tr('codeStudio.auraSignedOut', 'You are signed out. Reload the page and sign in again.'), retry: false };
        if (code === 'connection_lost') return { text: tr('codeStudio.auraCutOff', 'The connection broke, and with it this task. What happened until then is above.'), retry: true };
        if (code === 'network') return { text: tr('codeStudio.auraOffline', 'No connection to AuraGo.'), retry: true };
        return { text: text || tr('codeStudio.auraFailed', 'That did not work.'), retry: true };
    }
