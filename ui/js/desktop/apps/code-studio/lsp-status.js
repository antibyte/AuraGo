    // What the state of a language server means for the user: the codes the bridge closes with, the item in the status bar and
    // the way out of every state.

    // state: how the session ends, empty when it is worth another try. cause: a word for lspCauseText.
    function lspCloseMeaning(code, reason) {
        const text = String(reason || '');
        switch (code) {
            case 4401: return { state: 'stopped', cause: 'signed-out' };
            case 4403: return {
                state: 'stopped', cause: /desktop is read-only/i.test(text) ? 'read-only' : /desktop/i.test(text) ? 'desktop-off'
                    : /studio/i.test(text) ? 'studio-off' : /docker is read-only/i.test(text) ? 'docker-read-only' : /docker/i.test(text) ? 'docker-off' : 'refused'
            };
            case 4404: return { state: 'not-installed', cause: '' };
            case 4429: return { state: 'too-many', cause: '' };
            case 4500: return { state: '', cause: 'start' };
            case 1012: return { state: '', cause: 'settings' };
            case 1011: return { state: '', cause: 'exited' };
            default: return { state: '', cause: '' };
        }
    }

    function lspCauseText(cause) {
        switch (cause) {
            case 'signed-out': return tr('codeStudio.signedOut', 'You are signed out');
            case 'read-only': return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
            case 'desktop-off': return tr('codeStudio.lspDesktopOff', 'The desktop is switched off');
            case 'studio-off': return tr('codeStudio.lspStudioOff', 'Code Studio is switched off');
            case 'docker-off': return tr('codeStudio.lspDockerOff', 'Docker is switched off');
            case 'docker-read-only': return tr('codeStudio.lspDockerReadOnly', 'Docker may only be read');
            case 'refused': return tr('codeStudio.lspRefused', 'Not allowed at the moment');
            case 'start': return tr('codeStudio.lspStartFailed', 'It did not start');
            case 'settings': return tr('codeStudio.lspSettingsChanged', 'The settings were changed');
            case 'exited': return tr('codeStudio.lspExited', 'It has ended by itself');
            case 'container': return tr('codeStudio.lspNoContainer', 'Waiting for the container');
            default: return '';
        }
    }

    function lspStateText(stateName, conn) {
        const cause = lspCauseText(conn && conn.cause);
        switch (stateName) {
            case 'starting': return tr('codeStudio.lspStarting', 'Starting…');
            case 'ready': return tr('codeStudio.lspReady', 'Ready');
            case 'disconnected': return cause || tr('codeStudio.lspDisconnected', 'Disconnected');
            case 'stopped': return cause;
            case 'not-installed': {
                if (!workspaceIsRemote()) return tr('codeStudio.lspMissing', 'Not installed in the container');
                const host = workspaceHostLabel();
                if (!host && conn && conn.closeReason) return conn.closeReason;
                return tr('codeStudio.lspRemoteNotInstalled', '{{binary}} is not installed on {{host}}',
                    { binary: LSP_PROTOCOL.binaryForLanguage(conn && conn.language), host });
            }
            case 'too-many': return tr('codeStudio.lspTooMany', 'Too many language servers');
            case 'error': return cause || tr('codeStudio.lspNoAnswer', 'It does not answer');
            default: return tr('codeStudio.lspIdle', 'Idle');
        }
    }

    // The language server of the open file in the status bar: a dot for its state, the reason in the tooltip and in its menu. In
    // an SSH workspace the tooltip names the host; a missing server says what to install where.
    function lspStatusItem() {
        const instance = state;
        const tab = activeTab();
        if (!isSourceTab(tab) || !lspAvailable(instance, instance.cmModule)) return null;
        const language = LSP_PROTOCOL.languageForPath(tab.path);
        const conn = language ? lspConnectionOf(instance, language) : null;
        if (!conn || (conn.state === 'off' && !conn.client)) return null;
        const remote = workspaceIsRemote();
        const host = remote ? workspaceHostLabel() : '';
        const stateText = lspStateText(conn.state, conn);
        const missingRemote = remote && conn.state === 'not-installed';
        const signedOut = conn.state === 'stopped' && conn.cause === 'signed-out';
        const label = missingRemote ? stateText : tr('codeStudio.lspStatus', '{{server}}: {{state}}', { server: LSP_SERVER_NAMES[language], state: stateText });
        const hints = [];
        if (missingRemote) {
            hints.push(tr('codeStudio.lspRemoteInstallHint', 'Install {{binary}} on {{host}}, then click to try again',
                { binary: LSP_PROTOCOL.binaryForLanguage(language), host }));
        } else {
            if (remote) hints.push(tr('codeStudio.lspRemoteRunning', 'Runs on {{host}} over SSH', { host }));
            if (!signedOut) hints.push(conn.cause === 'container' ? tr('codeStudio.lspContainerHint', 'Click to start the container') : tr('codeStudio.lspRestartHint', 'Click to restart the language server'));
        }
        const failed = ['stopped', 'error', 'not-installed', 'too-many', 'disconnected'].includes(conn.state);
        return {
            text: LSP_SERVER_NAMES[language], title: [label, ...hints].join('\n'), className: 'cs-status-lsp', dataset: { statusLsp: language, lspState: conn.state },
            tone: failed ? 'text' : '', menu: signedOut, dot: conn.state === 'ready' ? 'ready' : conn.state === 'starting' ? 'busy' : failed ? 'error' : 'idle',
            run: element => (signedOut ? lspSignInMenu(element, language, stateText) : lspRestart(language))
        };
    }

    // Signing in happens in another tab of the browser. Afterwards the server starts again from here.
    function lspSignInMenu(element, language, stateText) {
        openMenu(element, [
            { header: stateText },
            { label: tr('codeStudio.signIn', 'Sign in'), icon: 'external', run: openSignInPage },
            { label: tr('codeStudio.lspRestart', 'Start the language server again'), icon: 'refresh', run: () => lspRestart(language) }
        ], { label: LSP_SERVER_NAMES[language] });
    }

    // Colours for code inside the documentation a server sends. Markdown has several names for one language.
    const LSP_DOCUMENT_NAMES = { js: 'javascript', ts: 'typescript', py: 'python', cpp: 'c', 'c++': 'c', rs: 'rust', sh: 'shell', bash: 'shell', yml: 'yaml' };

    function lspHighlightLanguage(cm, name) {
        const id = String(name || '').trim().toLowerCase();
        const [support] = languageExtension(cm, LSP_DOCUMENT_NAMES[id] || id);
        return support ? support.language || support : null;
    }
