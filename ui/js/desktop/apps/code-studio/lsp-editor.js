    // What an editor gets from its language server (see lsp.js), and the cleaning of the texts that servers send.

    const LSP_QUIET_ERRORS = /^(Request timed out|Client not connected|Language server disconnected)/;
    // RequestCancelled, ContentModified and ServerCancelled are routine for hover and completion.
    const LSP_QUIET_ERROR_CODES = [-32800, -32801, -32802];
    const LSP_SANITIZE_DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'FRAME', 'FRAMESET', 'OBJECT', 'EMBED', 'APPLET', 'SVG', 'MATH',
        'TEMPLATE', 'IMG', 'PICTURE', 'SOURCE', 'VIDEO', 'AUDIO', 'TRACK', 'CANVAS', 'LINK', 'META', 'BASE', 'FORM', 'INPUT', 'BUTTON',
        'TEXTAREA', 'SELECT', 'OPTION', 'NOSCRIPT', 'DIALOG']);
    const LSP_SANITIZE_KEEP = new Set(['P', 'BR', 'HR', 'PRE', 'CODE', 'SPAN', 'DIV', 'EM', 'STRONG', 'B', 'I', 'U', 'S', 'DEL', 'INS',
        'SUB', 'SUP', 'KBD', 'SMALL', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'THEAD', 'TBODY', 'TR',
        'TH', 'TD', 'A']);
    // Factories (cm, { language, path, tab }) -> extension, pushed by the parts below while they load.
    const lspActionExtensionFactories = [];

    // The content of view.csLsp for one tab. Empty while LSP is off, read-only, not a server language, or the
    // session's client never connected; only a focus handler while the server limit is reached.
    function lspEditorExtensions(cm, tab) {
        const instance = state;
        const available = lspAvailable(instance, cm);
        if (instance) instance.lspAvailableApplied = available;
        if (!available || !isSourceTab(tab)) return [];
        const language = LSP_PROTOCOL.languageForPath(tab.path);
        const uri = language ? LSP_PROTOCOL.uriForPath(tab.path) : null;
        if (!uri) return [];
        const conn = lspConnection(instance, language, true);
        if (conn.state === 'too-many') {
            return [cm.EditorView.domEventHandlers({ focus: () => { lspRetryTooMany(instance, language); return false; } })];
        }
        // An idle-closed session reconnects when an editor opens.
        lspTouchConnection(conn);
        if (!conn.client || !conn.linked) return [];
        const extras = [];
        lspActionExtensionFactories.forEach(factory => {
            try {
                const result = factory(cm, { language, path: tab.path, tab });
                if (result) extras.push(result);
            } catch (err) {
                console.warn('[lsp] action extension failed', err);
            }
        });
        return [
            conn.client.plugin(uri, LSP_PROTOCOL.languageIdForPath(tab.path)),
            cm.serverCompletion(),
            cm.hoverTooltips(),
            // Signature help on ( and , plus Ctrl+Shift+Space (Cmd+Shift+Space on macOS).
            cm.signatureHelp(),
            cm.Prec.high(cm.keymap.of(cm.jumpToDefinitionKeymap)),
            cm.Prec.high(cm.EditorView.domEventHandlers({ mousedown: (event, view) => lspModClick(instance, language, event, view) })),
            cm.Prec.high(cm.EditorView.clickAddsSelectionRange.of(event => lspAddsCursor(instance, language, event))),
            cm.EditorView.exceptionSink.of(lspExceptionSink),
            extras
        ];
    }

    function lspIsMac() {
        return /Mac|iPhone|iPad/.test(navigator.platform || '');
    }

    // Ctrl+Click (Cmd+Click on macOS) jumps to the definition while the file's server is ready.
    function lspModClick(instance, language, event, view) {
        if (event.button !== 0 || event.altKey || event.shiftKey || !(lspIsMac() ? event.metaKey : event.ctrlKey)) return false;
        const conn = lspConnectionOf(instance, language);
        if (!conn || conn.state !== 'ready') return false;
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (pos == null) return false;
        event.preventDefault();
        view.dispatch({ selection: { anchor: pos } });
        view.focus();
        instance.cmModule.jumpToDefinition(view);
        return true;
    }

    // While the server is ready, extra cursors move to Alt+Click, as in VS Code; otherwise the default stays.
    function lspAddsCursor(instance, language, event) {
        const conn = lspConnectionOf(instance, language);
        if (conn && conn.state === 'ready') return event.altKey;
        return lspIsMac() ? event.metaKey : event.ctrlKey;
    }

    // Timeouts and cancelled requests of hover and completion are routine while a server starts or is busy.
    function lspExceptionSink(error) {
        const message = String(error && error.message ? error.message : error);
        if (LSP_QUIET_ERRORS.test(message) || (error && LSP_QUIET_ERROR_CODES.includes(error.code))) console.warn('[lsp] ' + message);
        else console.error(error);
    }

    // Allowlist sanitizer for the Markdown HTML of hover, completion and signature docs. Markup outside the list is
    // unwrapped to its text, active content is dropped, and only class (highlighting) and http(s) links survive.
    // Parsing happens in an inert <template>, so nothing loads or runs on the way.
    function lspSanitizeHTML(html) {
        const template = document.createElement('template');
        template.innerHTML = String(html == null ? '' : html);
        lspSanitizeNode(template.content);
        const box = document.createElement('div');
        box.appendChild(template.content);
        return box.innerHTML;
    }

    function lspSanitizeNode(parent) {
        Array.from(parent.childNodes).forEach(node => {
            if (node.nodeType === 3) return;
            if (node.nodeType !== 1) {
                node.remove();
                return;
            }
            const tag = String(node.nodeName).toUpperCase();
            if (LSP_SANITIZE_DROP.has(tag)) {
                node.remove();
                return;
            }
            lspSanitizeNode(node);
            if (!LSP_SANITIZE_KEEP.has(tag)) {
                node.replaceWith(...Array.from(node.childNodes));
                return;
            }
            Array.from(node.attributes).forEach(attribute => {
                const name = attribute.name.toLowerCase();
                const keep = name === 'class' || (tag === 'A' && name === 'href' && /^https?:\/\//i.test(attribute.value.trim()));
                if (!keep) node.removeAttribute(attribute.name);
            });
            if (tag === 'A' && node.hasAttribute('href')) {
                node.setAttribute('target', '_blank');
                node.setAttribute('rel', 'noopener noreferrer');
            }
        });
    }
