    // The messages between the page and a language server (see lsp.js), and what a server asks the page.

    // The exact text the client library sends after the initialize answer (JSON.stringify keeps the key order).
    const LSP_INITIALIZED_MESSAGE = JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} });
    const LSP_INITIALIZE_REQUEST = /^\{"jsonrpc":"2\.0","id":\d+,"method":"initialize",/;
    const LSP_REQUEST_MESSAGE = /^\{"jsonrpc":"2\.0","id":/;
    const LSP_SERVER_REQUEST_HANDLERS = new Map();

    // One stable transport per connection; the socket behind it changes with every reconnect.
    function lspCreateTransport(conn) {
        const handlers = [];
        return {
            send(message) {
                let text = String(message);
                if (LSP_INITIALIZE_REQUEST.test(text)) text = lspPatchInitialize(text);
                const isRequest = LSP_REQUEST_MESSAGE.test(text);
                if (!lspSocketOpen(conn)) {
                    // A request fails at once (the client rejects it); a notification for a closed socket is dropped.
                    if (isRequest) throw new Error('Language server disconnected');
                    return;
                }
                try {
                    conn.socket.send(text);
                } catch (err) {
                    if (isRequest) throw err;
                    return;
                }
                if (text === LSP_INITIALIZED_MESSAGE) lspOpenDocuments(conn);
            },
            subscribe(handler) {
                if (!handlers.includes(handler)) handlers.push(handler);
            },
            unsubscribe(handler) {
                const index = handlers.indexOf(handler);
                if (index >= 0) handlers.splice(index, 1);
            },
            deliver(text) {
                handlers.slice().forEach(handler => {
                    try {
                        handler(text);
                    } catch (err) {
                        console.warn('[lsp ' + conn.language + '] message handling failed', err);
                    }
                });
            }
        };
    }

    // 6.3.1 sends rootUri only; the single workspace folder is added here.
    function lspPatchInitialize(text) {
        try {
            const message = JSON.parse(text);
            message.params = Object.assign({}, message.params, { workspaceFolders: [{ uri: LSP_PROTOCOL.ROOT_URI, name: 'workspace' }] });
            return JSON.stringify(message);
        } catch (_) {
            return text;
        }
    }

    function lspSocketOpen(conn) {
        return !!conn.socket && conn.socket.readyState === 1;
    }

    function lspSendRaw(conn, payload) {
        if (!lspSocketOpen(conn)) return false;
        try {
            conn.socket.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
            return true;
        } catch (_) {
            return false;
        }
    }

    // Server-to-client requests (id and method) never reach the LSPClient, which would answer MethodNotFound.
    // Answers to lspRequest (string ids "cs-N") settle here too; everything else goes to the client.
    function lspReceive(conn, data) {
        if (typeof data !== 'string' || !data) return;
        let message;
        try {
            message = JSON.parse(data);
        } catch (_) {
            return;
        }
        if (!message || typeof message !== 'object' || Array.isArray(message)) return;
        const hasId = message.id !== undefined && message.id !== null;
        if (hasId && typeof message.method === 'string') {
            lspAnswerServerRequest(conn, message);
            return;
        }
        if (hasId && conn.pending.has(message.id)) {
            lspSettlePending(conn, message);
            return;
        }
        // A server answers a request that was taken back as well. Nobody waits for that.
        if (hasId && String(message.id).startsWith(LSP_OWN_REQUEST)) return;
        conn.transport.deliver(data);
    }

    function lspAnswerServerRequest(conn, message) {
        const reply = payload => lspSendRaw(conn, Object.assign({ jsonrpc: '2.0', id: message.id }, payload));
        const fail = err => reply({ error: { code: -32603, message: String(err && err.message ? err.message : err) } });
        const handler = LSP_SERVER_REQUEST_HANDLERS.get(message.method);
        if (!handler) {
            reply({ error: { code: -32601, message: 'Method not implemented: ' + message.method } });
            return;
        }
        let result;
        try {
            result = runWithInstance(conn.instance, () => handler(conn.language, message.params));
        } catch (err) {
            fail(err);
            return;
        }
        Promise.resolve(result).then(value => reply({ result: value === undefined ? null : value }), fail);
    }

    // Runs right after "initialized" went out: every tracked document is opened on the (new) server with its current
    // text, before any request that waited for the connection is sent.
    function lspOpenDocuments(conn) {
        const client = conn.client;
        const workspace = client && client.workspace;
        if (!workspace) return;
        const cm = conn.instance.cmModule;
        try {
            workspace.prune();
            for (const file of workspace.files) {
                const view = file.getView();
                const tab = workspace.tabFor(file.path);
                if (view) {
                    file.doc = view.state.doc;
                } else if (tab) {
                    file.doc = lspTextOf(cm, tab.content);
                    file.contentRef = tab.content;
                }
                file.version += 1;
                lspClearFilePlugins(cm, file);
                lspSendRaw(conn, {
                    jsonrpc: '2.0',
                    method: 'textDocument/didOpen',
                    params: { textDocument: { uri: file.uri, languageId: file.languageId, version: file.version, text: file.doc.toString() } }
                });
            }
        } catch (err) {
            console.warn('[lsp ' + conn.language + '] reopening documents failed', err);
        }
        conn.synced = true;
    }

    // --- What a server asks the page ---------------------------------------------------------

    function lspOnServerRequest(method, handler) {
        if (typeof method === 'string' && method && typeof handler === 'function') LSP_SERVER_REQUEST_HANDLERS.set(method, handler);
    }

    // The later registration wins: lsp-apply.js and lsp-hints.js bring their own answers.
    lspOnServerRequest('workspace/applyEdit', () => ({ applied: false, failureReason: 'Not supported yet' }));
    ['workspace/diagnostic/refresh', 'workspace/semanticTokens/refresh', 'workspace/codeLens/refresh',
        'workspace/inlayHint/refresh', 'workspace/inlineValue/refresh'].forEach(method => lspOnServerRequest(method, () => null));
    lspOnServerRequest('workspace/configuration', (_language, params) => LSP_CONFIG.configuration(params));
    lspOnServerRequest('window/workDoneProgress/create', () => null);
    lspOnServerRequest('client/registerCapability', () => null);
    lspOnServerRequest('client/unregisterCapability', () => null);
    lspOnServerRequest('window/showMessageRequest', (language, params) => {
        if (params && params.message) flashStatus(LSP_SERVER_NAMES[language] + ': ' + String(params.message), 6000);
        return null;
    });
