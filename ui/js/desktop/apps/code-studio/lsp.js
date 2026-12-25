    // The LSP client core of Code Studio.
    //
    // One @codemirror/lsp-client LSPClient per language and window talks to a language server inside the container
    // through the bridge GET /api/code-studio/lsp?lang=<language>. The bridge carries one JSON-RPC message
    // per text frame. What the codes it closes with mean, and what the status bar says then, is in lsp-status.js.
    //
    // instance.lsp.connections[language] holds one connection ("conn") in one of the contract states:
    // off | starting | ready | disconnected | not-installed | too-many | stopped | error. A session is one LSPClient. It starts
    // with the first editor of its language, survives reconnects (1, 2, 5, 10, 10 s) and the 10-minute idle close, waits
    // without trying while the container is away, and ends when the server refuses it, after the last failed reconnect, on a restart and when LSP is switched off.
    //
    // Editors carry the LSP extensions in a compartment of their own (view.csLsp), attached once the session's client
    // has connected, so nothing waits on a client that never started. The Workspace subclass keeps one LSP document
    // per open tab: split views of one file share it, and tab switches (which rebuild every view) neither close nor
    // reopen documents.
    //
    // The parts: lsp.js the connections, sessions and requests; lsp-transport.js the messages and what a server asks the page;
    // lsp-workspace.js the documents and what changed on disk; lsp-editor.js what an editor gets. lsp-config.js and
    // lsp-protocol.js are pure. The features ask with lspRequest and never start a server that nobody needed: they look at
    // lspClientState and lspSupports first.

    const LSP_PROTOCOL = window.CodeStudioLSPProtocol;
    const LSP_CONFIG = window.CodeStudioLSPConfig;
    const LSP_LANGUAGES = ['go', 'typescript', 'python', 'cpp', 'wasbas'];
    const LSP_SERVER_NAMES = { go: 'gopls', typescript: 'tsserver', python: 'Pyright', cpp: 'clangd', wasbas: 'wasbas-lsp' };
    // Default budget of lspRequest (hover- and completion-sized requests).
    const LSP_REQUEST_TIMEOUT_MS = 3000;
    // The LSPClient's own timeout: 15 s, so references and rename survive. It also covers initialize on a
    // cold container. The library's hover, completion, signature and definition requests share it.
    const LSP_CLIENT_TIMEOUT_MS = 15000;
    const LSP_IDLE_MS = 10 * 60 * 1000;
    // Five reconnect attempts after an unexpected close, then the state is "error".
    const LSP_BACKOFF_MS = [1000, 2000, 5000, 10000, 10000];
    const LSP_TOO_MANY_RETRY_GAP_MS = 2000;

    const LSP_OWN_REQUEST = 'cs-'; // The ids of lspRequest; the client library counts numbers.
    let lspRequestSequence = 0;

    // --- Availability and connections ------------------------------------------------------

    function lspAvailable(instance, cm) {
        return !!instance && isLiveInstance(instance) && !instance.readOnly && !!LSP_PROTOCOL
            && instance.editorType === 'codemirror' && !!cm && typeof cm.LSPClient === 'function'
            && typeof cm.serverCompletion === 'function' && typeof WebSocket === 'function'
            && editorSettings().codeIntelligence !== false;
    }

    function lspConnectionOf(instance, language) {
        return instance && instance.lsp && instance.lsp.connections[language] || null;
    }

    // The connection of a language; with create it is made on first use and its session started when none runs.
    function lspConnection(instance, language, create) {
        let conn = lspConnectionOf(instance, language);
        if (!conn && create) {
            if (!instance.lsp) {
                instance.lsp = { connections: {} };
                addDisposer(instance, () => lspShutdownInstance(instance));
            }
            conn = {
                instance, language, state: 'off', client: null, socket: null, synced: false, attached: false,
                retries: 0, retryTimer: 0, idleTimer: 0, lastRetryAt: 0, waiters: [], pending: new Map(), transport: null,
                closeReason: '', cause: '', settingsClosed: false, // why the last socket was closed
                // The client got connect() in this session. LSPClient.connected stays true after disconnect(), so it is tracked here.
                linked: false
            };
            conn.transport = lspCreateTransport(conn);
            instance.lsp.connections[language] = conn;
        }
        if (conn && create && conn.state === 'off' && !conn.client) lspStart(conn, false);
        return conn;
    }

    function lspStart(conn, reconfigure) {
        const instance = conn.instance;
        if (!lspAvailable(instance, instance.cmModule)) return;
        lspClearTimers(conn);
        conn.retries = 0;
        conn.cause = '';
        conn.attached = false;
        conn.linked = false;
        try {
            conn.client = lspCreateClient(conn);
        } catch (err) {
            console.warn('[lsp ' + conn.language + '] client setup failed', err);
            conn.client = null;
            conn.state = 'error';
            lspScheduleStatus(instance);
            return;
        }
        conn.state = 'starting';
        lspOpenSocket(conn);
        lspScheduleStatus(instance);
        if (reconfigure) lspReconfigureViews(instance, conn.language);
    }

    function lspCreateClient(conn) {
        const cm = conn.instance.cmModule;
        const WorkspaceClass = lspWorkspaceClass(cm);
        const client = new cm.LSPClient({
            rootUri: LSP_PROTOCOL.ROOT_URI,
            timeout: LSP_CLIENT_TIMEOUT_MS,
            initializationOptions: LSP_CONFIG.initializationOptions(conn.language),
            sanitizeHTML: lspSanitizeHTML,
            highlightLanguage: name => lspHighlightLanguage(cm, name),
            workspace: client => new WorkspaceClass(client, conn),
            notificationHandlers: {
                // Returning true replaces the handler of serverDiagnostics(): findings go to the Problems list,
                // which paints the squiggles of every open tab.
                'textDocument/publishDiagnostics': (client, params) => {
                    lspHandleDiagnostics(conn, client, params);
                    return true;
                },
                'window/showMessage': (_client, params) => {
                    lspHandleShowMessage(conn, params);
                    return true;
                },
                'window/logMessage': (_client, params) => {
                    if (params && params.type === 1) console.warn('[lsp ' + conn.language + '] ' + String(params.message || ''));
                    return true;
                }
            },
            // serverDiagnostics() brings autoSync (didChange 500 ms after typing) as its editor extension; the plain
            // object merges the capabilities above into the client's initialize request.
            extensions: [cm.serverDiagnostics(), { clientCapabilities: LSP_CONFIG.CLIENT_CAPABILITIES }]
        });
        // Library requests (hover, completion, signature help, definition) go through client.request and would wait on
        // initializing forever after an idle close; touching the connection first reconnects it.
        const libraryRequest = client.request.bind(client);
        client.request = (method, params) => {
            lspTouchConnection(conn);
            return libraryRequest(method, params);
        };
        return client;
    }

    function lspOpenSocket(conn) {
        const instance = conn.instance;
        if (lspWaitsForContainer(conn)) return;
        let socket;
        try {
            // The bridge serves the active workspace; a switch shuts the sessions down and later opens new sockets.
            socket = new WebSocket(workspaceSocketURL('/api/code-studio/lsp?lang=' + encodeURIComponent(conn.language), instance));
        } catch (_) {
            conn.socket = null;
            lspSocketClosed(conn, 1006);
            return;
        }
        conn.socket = socket;
        conn.synced = false;
        socket.onopen = bindInstance(instance, () => {
            if (conn.socket !== socket || !conn.client) return;
            const client = conn.client;
            // The findings of the previous server are stale; the new one publishes its own.
            lspClearLanguageProblems(conn);
            client.connect(conn.transport);
            conn.linked = true;
            client.initializing.then(bindInstance(instance, () => {
                if (conn.socket === socket && conn.client === client) lspBecameReady(conn);
            }), bindInstance(instance, () => {
                if (conn.socket !== socket) return;
                try { socket.close(4000, 'initialize failed'); } catch (_) {}
            }));
        });
        socket.onmessage = event => {
            if (conn.socket === socket) lspReceive(conn, event.data);
        };
        socket.onerror = () => {};
        socket.onclose = bindInstance(instance, event => {
            if (conn.socket === socket) lspSocketClosed(conn, event.code, event.reason);
        });
    }

    function lspBecameReady(conn) {
        conn.state = 'ready';
        conn.retries = 0;
        conn.cause = '';
        conn.settingsClosed = false;
        lspTouchConnection(conn);
        lspDropSyntaxProblems(conn);
        lspResolveWaiters(conn, conn.client);
        lspScheduleStatus(conn.instance);
        if (!conn.attached) {
            conn.attached = true;
            lspReconfigureViews(conn.instance, conn.language);
        }
    }

    function lspSocketClosed(conn, code, reason) {
        conn.socket = null;
        conn.synced = false;
        lspRejectPending(conn, 'disconnected');
        if (conn.client) conn.client.disconnect();
        const { state: ended, cause } = lspCloseMeaning(code, reason);
        conn.closeReason = String(reason || '');
        conn.cause = cause;
        // New settings close every socket once. The first time it comes back by itself; when that ends the same way, the user decides.
        const again = cause === 'settings' && conn.settingsClosed;
        conn.settingsClosed = cause === 'settings';
        if (ended || again) {
            lspEndSession(conn, ended || 'error');
            return;
        }
        if (lspWaitsForContainer(conn)) return;
        if (conn.retries >= LSP_BACKOFF_MS.length) {
            lspEndSession(conn, 'error');
            return;
        }
        const instance = conn.instance;
        const delay = LSP_BACKOFF_MS[conn.retries];
        conn.retries += 1;
        conn.state = 'disconnected';
        lspScheduleStatus(instance);
        conn.retryTimer = setTimeout(bindInstance(instance, async () => {
            // A socket that breaks does not say why. A missing container is no reason to try five times.
            if (cause !== 'settings' && !workspaceIsRemote(instance)) {
                const timer = conn.retryTimer;
                await requestsOf(instance)(askContainer).catch(() => {});
                if (conn.retryTimer !== timer) return;
            }
            conn.retryTimer = 0;
            if (conn.state !== 'disconnected' || !conn.client) return;
            if (!lspAvailable(instance, instance.cmModule)) {
                lspEndSession(conn, 'off');
                return;
            }
            lspOpenSocket(conn);
        }), delay);
    }

    // Without the container nothing is tried: the session waits until workspaceCatchUp() starts it again.
    function lspWaitsForContainer(conn) {
        if (workspaceIsRemote(conn.instance) || !containerIsAway()) return false;
        conn.state = 'disconnected';
        conn.cause = 'container';
        conn.retries = 0;
        lspScheduleStatus(conn.instance);
        return true;
    }

    function lspEndSession(conn, nextState, reconfigure = true) {
        lspClearTimers(conn);
        lspCloseSocket(conn, 1000, 'closed');
        const client = conn.client;
        conn.client = null;
        conn.attached = false;
        if (client) {
            try { client.disconnect(); } catch (_) {}
        }
        conn.state = nextState;
        lspClearLanguageProblems(conn);
        lspResolveWaiters(conn, null);
        lspScheduleStatus(conn.instance);
        if (reconfigure) lspReconfigureViews(conn.instance, conn.language);
    }

    function lspCloseSocket(conn, code, reason) {
        const socket = conn.socket;
        conn.socket = null;
        conn.synced = false;
        lspRejectPending(conn, 'disconnected');
        if (!socket) return;
        socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
        try { socket.close(code, reason); } catch (_) {}
    }

    function lspClearTimers(conn) {
        if (conn.retryTimer) clearTimeout(conn.retryTimer);
        if (conn.idleTimer) clearTimeout(conn.idleTimer);
        conn.retryTimer = 0;
        conn.idleTimer = 0;
    }

    // Activity: resets the idle timer and reconnects an idle-closed client.
    function lspTouchConnection(conn) {
        if (!conn) return;
        if (conn.state === 'off' && conn.client) {
            if (!lspAvailable(conn.instance, conn.instance.cmModule)) return;
            conn.state = 'starting';
            lspOpenSocket(conn);
            lspScheduleStatus(conn.instance);
        }
        if (!['starting', 'ready', 'disconnected'].includes(conn.state)) return;
        if (conn.idleTimer) clearTimeout(conn.idleTimer);
        conn.idleTimer = setTimeout(() => lspIdleClose(conn), LSP_IDLE_MS);
    }

    // Ten minutes without edits or requests: the socket closes, so the container hold ends and idle shutdown works.
    function lspIdleClose(conn) {
        conn.idleTimer = 0;
        const client = conn.client;
        if (!isLiveInstance(conn.instance) || !client || !conn.linked) return;
        if (!['starting', 'ready', 'disconnected'].includes(conn.state)) return;
        const linked = conn.state !== 'disconnected';
        if (conn.retryTimer) clearTimeout(conn.retryTimer);
        conn.retryTimer = 0;
        conn.retries = 0;
        lspCloseSocket(conn, 1000, 'idle');
        if (linked) client.disconnect();
        conn.state = 'off';
        lspResolveWaiters(conn, null);
        lspScheduleStatus(conn.instance);
    }

    function lspResolveWaiters(conn, client) {
        const waiters = conn.waiters.splice(0);
        waiters.forEach(resolve => resolve(client));
    }

    function lspRejectPending(conn, reason) {
        const waiting = Array.from(conn.pending.values());
        conn.pending.clear();
        waiting.forEach(entry => entry.reject(new Error(reason)));
    }

    function lspSettlePending(conn, message) {
        const entry = conn.pending.get(message.id);
        conn.pending.delete(message.id);
        if (message.error) {
            const error = new Error(String(message.error.message || 'request failed'));
            error.code = message.error.code;
            error.data = message.error.data;
            entry.reject(error);
        } else {
            entry.resolve(message.result === undefined ? null : message.result);
        }
    }

    function lspScheduleStatus(instance) {
        if (!instance || instance.lspStatusTimer) return;
        instance.lspStatusTimer = setTimeout(() => {
            instance.lspStatusTimer = 0;
            if (!isLiveInstance(instance)) return;
            runWithInstance(instance, () => { if (studioRoot()) renderStatus(); });
            // Whoever shows something of a server looks at lspClientState and starts, goes on or falls back.
            runWithInstance(instance, () => emit('lsp', {}));
        }, 0);
    }

    // Swaps the LSP compartment of the open editors of one language (null: all languages).
    function lspReconfigureViews(instance, language) {
        if (!isLiveInstance(instance) || !LSP_PROTOCOL) return;
        runWithInstance(instance, () => {
            const cm = state.cmModule;
            if (!cm) return;
            state.openTabs.forEach(tab => {
                if (!isSourceTab(tab) || (language && LSP_PROTOCOL.languageForPath(tab.path) !== language)) return;
                (tab.views || []).forEach(view => {
                    if (!view || !view.csLsp) return;
                    const next = lspEditorExtensions(cm, tab);
                    if (!next.length && !view.csLspActive) return;
                    view.csLspActive = next.length > 0;
                    try {
                        view.dispatch({ effects: view.csLsp.reconfigure(next) });
                    } catch (err) {
                        console.warn('[lsp] editor reconfigure failed', err);
                    }
                });
            });
        });
    }

    // The settings switch and the read-only policy: turns LSP off (every session ends) or on (editors start it).
    function lspApplyAvailability() {
        const instance = state;
        if (!instance) return;
        const available = lspAvailable(instance, instance.cmModule);
        if (instance.lspAvailableApplied === available) return;
        instance.lspAvailableApplied = available;
        if (!available && instance.lsp) Object.values(instance.lsp.connections).forEach(conn => lspEndSession(conn, 'off', false));
        lspReconfigureViews(instance, null);
    }

    function lspShutdownInstance(instance) {
        const lsp = instance && instance.lsp;
        if (lsp) {
            Object.values(lsp.connections).forEach(conn => {
                lspClearTimers(conn);
                lspCloseSocket(conn, 1000, 'closed');
                if (conn.client) {
                    try { conn.client.disconnect(); } catch (_) {}
                }
                conn.client = null;
                conn.attached = false;
                conn.state = 'off';
                lspResolveWaiters(conn, null);
            });
        }
        if (instance && instance.lspStatusTimer) clearTimeout(instance.lspStatusTimer);
        if (instance) instance.lspStatusTimer = 0;
    }

    // Status bar click: a new session with a new client and a new server process.
    function lspRestart(language) {
        const instance = state;
        const conn = lspConnectionOf(instance, language);
        if (!conn || !lspAvailable(instance, instance.cmModule)) return;
        lspEndSession(conn, 'off', false);
        lspStart(conn, true);
        if (conn.cause === 'container') startContainer({ again: true }).catch(() => {}); // The window says why it does not run.
    }

    // 4429: the next focus of an editor of that language tries again.
    function lspRetryTooMany(instance, language) {
        const conn = lspConnectionOf(instance, language);
        if (!conn || conn.state !== 'too-many' || Date.now() - conn.lastRetryAt < LSP_TOO_MANY_RETRY_GAP_MS) return;
        conn.lastRetryAt = Date.now();
        setTimeout(bindInstance(instance, () => {
            if (conn.state === 'too-many' && lspAvailable(instance, instance.cmModule)) lspStart(conn, true);
        }), 0);
    }

    // --- Requests -----------------------------------------------------------------------------

    // timeoutMs (internal, for lspRequest) bounds the wait of a starting or disconnected session: Error('timeout').
    function lspEnsureClient(language, timeoutMs) {
        const instance = state;
        if (!LSP_LANGUAGES.includes(language) || !lspAvailable(instance, instance && instance.cmModule)) return Promise.resolve(null);
        const conn = lspConnection(instance, language, true);
        lspTouchConnection(conn);
        if (conn.state === 'ready' && conn.client) return Promise.resolve(conn.client);
        if (conn.state !== 'starting' && conn.state !== 'disconnected') return Promise.resolve(null);
        return new Promise((resolve, reject) => {
            let timer = 0;
            const waiter = client => {
                clearTimeout(timer);
                resolve(client);
            };
            conn.waiters.push(waiter);
            if (timeoutMs > 0) {
                timer = setTimeout(() => {
                    const index = conn.waiters.indexOf(waiter);
                    if (index >= 0) conn.waiters.splice(index, 1);
                    reject(new Error('timeout'));
                }, timeoutMs);
            }
        });
    }

    function lspClientState(language) {
        const instance = state;
        const conn = lspConnectionOf(instance, language);
        if (!conn || !lspAvailable(instance, instance.cmModule)) return 'off';
        return conn.state;
    }

    // Does the server offer this, for example 'referencesProvider'? Only a running server can say so.
    function lspSupports(language, name) {
        const conn = lspConnectionOf(state, language);
        const known = conn && conn.state === 'ready' && conn.client && conn.client.serverCapabilities;
        return !!(known && known[name]);
    }

    // Own id space and own timer: the default 3 s budget holds even though the LSPClient itself waits up to 15 s.
    // options is that budget, or { timeoutMs, signal }. An abort takes the request back at the server and rejects with an
    // AbortError, which nobody shows. The other failures are Error('timeout'), 'disconnected', 'unavailable' and what the server says.
    async function lspRequest(language, method, params, options) {
        const { timeoutMs, signal } = options && typeof options === 'object' ? options : { timeoutMs: options };
        const instance = state;
        const budget = Math.max(1, Number(timeoutMs) || LSP_REQUEST_TIMEOUT_MS);
        const startedAt = Date.now();
        const aborted = () => new DOMException('The request was taken back.', 'AbortError');
        const client = signal && signal.aborted ? null : await lspEnsureClient(language, budget);
        if (signal && signal.aborted) throw aborted();
        const conn = lspConnectionOf(instance, language);
        if (!client || !conn || conn.client !== client || !isLiveInstance(instance)) throw new Error('unavailable');
        lspTouchConnection(conn);
        client.sync();
        const id = LSP_OWN_REQUEST + (++lspRequestSequence);
        return new Promise((resolve, reject) => {
            let sent = false;
            const takeBack = error => {
                if (!conn.pending.delete(id)) return;
                if (sent) lspSendRaw(conn, { jsonrpc: '2.0', method: '$/cancelRequest', params: { id } });
                entry.reject(error);
            };
            const onAbort = () => takeBack(aborted());
            const settle = done => value => {
                clearTimeout(entry.timer);
                if (signal) signal.removeEventListener('abort', onAbort);
                done(value);
            };
            const entry = { resolve: settle(resolve), reject: settle(reject), timer: 0 };
            entry.timer = setTimeout(() => takeBack(new Error('timeout')), Math.max(1, budget - (Date.now() - startedAt)));
            conn.pending.set(id, entry);
            if (signal) signal.addEventListener('abort', onAbort);
            // The didChange that sync() queued goes out first: both wait on the same resolved promise.
            client.initializing.then(() => {
                if (!conn.pending.has(id)) return;
                sent = lspSendRaw(conn, { jsonrpc: '2.0', id, method, params });
                if (!sent) takeBack(new Error('disconnected'));
            }, () => takeBack(new Error('disconnected')));
        });
    }

    function lspViewForPath(path) {
        if (!state) return null;
        const wanted = normalizeCodeStudioPath(path);
        const tab = state.openTabs.find(item => isSourceTab(item) && item.path === wanted);
        const view = tab && (tab.focusedView || tab.view);
        return view && view.state ? view : null;
    }
