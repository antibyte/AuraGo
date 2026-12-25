    // One WebSocket to a debugger. What the messages mean is not known here, see dap-state.js.
    //   openDapSocket({ adapter, session, parent, cwd }, { onOpen, onMessage, onClose }) -> { send(text), close() }
    //     onMessage(message)               parsed. What is no JSON is left out: the bridge never sends that
    //     onClose({ code, reason, cause }) once, also when it never opened. Then the browser says nothing but 1006, and cause is
    //                                      what the server says to the same request without a WebSocket
    //     After close() nothing more is reported but onClose, when the socket has really closed: until then the server has
    //     the session, and a restart with the same ID would be refused.

    const DAP_PATH = '/api/code-studio/dap';
    const DAP_ASK_MS = 5000;

    function dapAddress({ adapter, session, parent, cwd }) {
        const query = new URLSearchParams({ adapter, session, cwd });
        if (parent) query.set('parent', parent);
        return `${DAP_PATH}?${query}`;
    }

    // Starts nothing: without a WebSocket the server only checks whether it would. Not api(), which would start the container
    // of the workspace when that is the reason.
    async function dapRefusal(address, workspaceId) {
        const cancel = new AbortController();
        const timer = setTimeout(() => cancel.abort(), DAP_ASK_MS);
        try {
            await sendRequest(address, { signal: cancel.signal }, workspaceId);
            return 'socket_blocked';
        } catch (err) {
            const { status = 0, code = '' } = err;
            if (status === 401) return 'unauthorized';
            if (!status || status === 502 && !code) return 'offline';
            // It would have been willing. Something between here and there takes no WebSockets.
            if (status === 400 && code === 'invalid_request') return 'socket_blocked';
            return code || (status === 403 ? 'access_ended' : 'debugger_start_failed');
        } finally {
            clearTimeout(timer);
        }
    }

    function openDapSocket(place, { onOpen, onMessage, onClose }) {
        const instance = state;
        const { workspaceId } = instance;
        const address = dapAddress(place);
        let ws = null, opened = false, left = false, over = false;
        const end = (code, reason = '', cause = '') => {
            if (over) return;
            over = true;
            onClose({ code, reason, cause });
        };
        const later = cause => { Promise.resolve().then(() => end(1006, '', cause)); };
        const handle = {
            send(text) { if (ws && ws.readyState === WebSocket.OPEN) ws.send(text); },
            close() {
                left = true;
                if (ws) ws.close();
                else later('');
            }
        };
        if (!canWrite(instance)) {
            later('desktop_readonly');
            return handle;
        }
        try {
            ws = new WebSocket(workspaceSocketURL(address, instance));
        } catch (err) { // The container does not run.
            later(err && err.code || 'offline');
            return handle;
        }
        ws.onopen = () => {
            opened = true;
            if (!left) onOpen();
        };
        ws.onmessage = event => {
            if (left) return;
            let message = null;
            try { message = JSON.parse(event.data); } catch (_) { return; }
            onMessage(message);
        };
        ws.onclose = event => {
            if (opened || left || place.parent) end(event.code, event.reason);
            else dapRefusal(address, workspaceId).then(cause => end(event.code, event.reason, cause));
        };
        return handle;
    }
