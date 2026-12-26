    // The connection of a terminal session: keystrokes go out as binary frames, a new size as a text frame. When it ends, the
    // screen stays and the note below it says why and what helps. A new connection is a new shell.

    const TERMINAL_CONNECTING_MS = 400;     // before that a waiting state would only flicker
    const TERMINAL_PROMPT_MS = 1500;        // the longest wait for the first prompt
    const TERMINAL_RECONNECT_MS = 900;
    const TERMINAL_RECONNECT_PAUSE = 60000; // a second end within that time is no change of settings

    function openTerminalSocket(session) {
        const instance = state;
        const { term } = session;
        const again = session.status === 'closed';
        dropTerminalSocket(session);
        Object.assign(session, {
            status: 'connecting', connectingAt: performance.now(), end: null, lineMode: false, ready: false, leaving: false, lastCols: term.cols, lastRows: term.rows,
            activity: TERMINAL_MODEL.newActivity()
        });
        if (again) renderTerminal(); // The list says that it was gone.
        if (!workspaceIsRemote(instance) && containerIsAway()) {
            terminalWaitsForContainer(session);
            return;
        }
        if (again) terminalStartsAgain(term);
        const { cols, rows } = term;
        const ws = new WebSocket(workspaceSocketURL(`/api/code-studio/terminal?cols=${cols}&rows=${rows}`, instance));
        const mine = fn => bindInstance(instance, event => { if (session.ws === ws) fn(event); });
        ws.binaryType = 'arraybuffer';
        session.ws = ws;
        syncTerminalAliases();
        renderTerminalNote(session, again);
        session.noteTimer = setTimeout(bind(() => { if (session.ws === ws && session.status === 'connecting') renderTerminalNote(session, true); }), TERMINAL_CONNECTING_MS);
        ws.onopen = mine(() => {
            session.status = 'open';
            session.dataSubscription = term.onData(bindInstance(instance, data => sendTerminalText(session, data)));
            session.byteSubscription = term.onBinary(bindInstance(instance, data => {
                if (canWrite() && ws.readyState === WebSocket.OPEN) ws.send(Uint8Array.from(data, char => char.charCodeAt(0)));
            }));
            session.readyTimer = setTimeout(bind(() => { if (session.ws === ws) terminalIsReady(session); }), TERMINAL_PROMPT_MS);
            renderTerminalNote(session);
            sendTerminalResize(session);
        });
        ws.onmessage = mine(event => {
            if (event.data instanceof ArrayBuffer) {
                terminalOutput(session, new Uint8Array(event.data));
                return;
            }
            const text = String(event.data);
            if (text === '{"type":"line"}') {
                session.lineMode = true;
                term.options.convertEol = true;
                terminalIsReady(session);
                renderTerminal();
                return;
            }
            terminalOutput(session, text);
        });
        ws.onclose = mine(event => terminalClosed(session, event));
    }

    // Somebody wants a shell while the container is away: that is a reason to try once more.
    function terminalWaitsForContainer(session) {
        const instance = state;
        const mine = fn => bindInstance(instance, value => { if (session.status === 'connecting' && !session.ws && state.terminalSessions.includes(session)) fn(value); });
        syncTerminalAliases();
        startContainer({ again: true }).then(mine(() => {
            session.status = session.term.buffer.active.length > 1 ? 'closed' : '';
            openTerminalSocket(session);
        }), mine(err => {
            Object.assign(session, { status: 'closed', end: { kind: 'unreachable', text: errorText(err) } });
            renderTerminalNote(session);
            renderTerminal();
        }));
        session.noteTimer = setTimeout(mine(() => renderTerminalNote(session, true)), TERMINAL_CONNECTING_MS);
    }

    // The programs of the old shell may have left the screen in a state of theirs. Leaving a full screen also puts the cursor
    // back to where it was before, so that is only for one that is open.
    function terminalStartsAgain(term) {
        const reset = (term.buffer.active.type === 'alternate' ? '\x1b[?1049l' : '') + '\x1b[!p\x1b[?25h\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1004l\x1b[?1006l\x1b[?2004l\x1b[0m';
        const time = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { timeStyle: 'short' }).format(new Date());
        term.options.convertEol = false;
        term.options.cursorBlink = true;
        term.write(`${reset}\r\n\x1b[2m${tr('codeStudio.terminalStarted', 'New shell, {{time}}', { time })}\x1b[0m\r\n`);
    }

    function endTerminalSocket(ws) {
        if (!ws || typeof WebSocket === 'undefined') return;
        if (ws.readyState === WebSocket.OPEN) {
            try { ws.send(JSON.stringify({ type: 'end' })); } catch (_) {}
        }
        if (ws.readyState !== WebSocket.CLOSED) {
            try { ws.close(); } catch (_) {}
        }
    }

    function dropTerminalInput(session) {
        ['noteTimer', 'readyTimer', 'restTimer', 'runTimer', 'sizeTimer', 'retryTimer'].forEach(timer => clearTimeout(session[timer]));
        ['dataSubscription', 'byteSubscription'].forEach(name => {
            if (session[name]) session[name].dispose();
            session[name] = null;
        });
    }

    function dropTerminalSocket(session) {
        dropTerminalInput(session);
        if (session.ws) {
            session.ws.onopen = session.ws.onmessage = session.ws.onclose = null;
            endTerminalSocket(session.ws);
        }
        session.ws = null;
    }

    function sendTerminalResize(session) {
        const { term, ws } = session;
        if (!term || !ws || ws.readyState !== WebSocket.OPEN) return;
        const { cols, rows } = term;
        if (session.lastCols === cols && session.lastRows === rows) return;
        session.lastCols = cols;
        session.lastRows = rows;
        ws.send(JSON.stringify({ type: 'resize', cols, rows }));
    }

    /* ---- The end of a connection ---- */

    // kind: 'left' the shell was ended here, 'lost' it was connected before, 'unreachable' it never was, 'signed-out',
    // 'refused' and 'settings' as the server said. text: what is known beyond that.
    function terminalClosed(session, event) {
        const { cause } = lspCloseMeaning(event.code, event.reason);
        const wasOpen = session.status === 'open';
        const kind = cause === 'signed-out' || cause === 'settings' ? cause : event.code === 4403 ? 'refused' : session.leaving ? 'left' : wasOpen ? 'lost' : 'unreachable';
        dropTerminalInput(session);
        Object.assign(session, { status: 'closed', waiting: [], activity: TERMINAL_MODEL.newActivity(), end: { kind, text: kind === 'refused' ? lspCauseText(cause) : '' } });
        session.term.options.cursorBlink = false;
        session.term.write('\x1b[?25l');
        if (kind === 'settings') terminalComesBack(session);
        terminalRunChanged(session);
        workspaceTerminalClosed(); // A closed remote shell may mean a broken SSH connection.
        if ((kind === 'lost' || kind === 'unreachable') && !workspaceIsRemote()) askWhyTerminalClosed(session);
    }

    // The settings of the server have changed: that is no reason to stay away, but only once.
    function terminalComesBack(session) {
        if (Date.now() - (session.retriedAt || 0) < TERMINAL_RECONNECT_PAUSE) return;
        session.retriedAt = Date.now();
        session.end.returns = true;
        session.retryTimer = setTimeout(bind(() => {
            if (!state.terminalSessions.includes(session) || session.status !== 'closed' || !canWrite()) return;
            openTerminalSocket(session);
        }), TERMINAL_RECONNECT_MS);
    }

    // A connection that breaks gives no reason, and one that is refused gives none either.
    async function askWhyTerminalClosed(session) {
        const instance = state;
        const ask = requestsOf(instance);
        const { end } = session;
        let text = '';
        try {
            const container = await ask(askContainer);
            if (!container.enabled) text = lspCauseText('studio-off');
            else if (container.need) text = tr('codeStudio.terminalNoContainer', 'The container is not running');
            // A shell that was refused comes as soon as the container is there, see containerReturned(). One that has ended
            // brings nobody to start it again: somebody may have stopped it on purpose.
            if (container.enabled && container.need && end.kind === 'unreachable') startContainer().catch(() => {});
        } catch (err) {
            if (err.code === 'workspace_changed') return;
            if (err.status === 401) end.kind = 'signed-out';
            else text = errorText(err);
        }
        if (session.end !== end || !ask.here()) return;
        end.text = text;
        runWithInstance(instance, () => renderTerminalNote(session));
    }

    function terminalEndText({ kind, text, returns }) {
        switch (kind) {
            case 'left': return tr('codeStudio.terminalLeft', 'The shell has ended.');
            case 'signed-out': return tr('codeStudio.terminalSignedOut', 'You are signed out.');
            case 'missing': return tr('codeStudio.terminalUnavailable', 'Terminal unavailable');
            case 'settings': return returns ? tr('codeStudio.terminalReturns', 'The settings were changed. Connecting again…') : tr('codeStudio.terminalSettings', 'The settings were changed.');
            default: {
                const what = kind === 'lost' ? tr('codeStudio.terminalLost', 'No longer connected') : tr('codeStudio.terminalRefused', 'No connection');
                return text ? `${what}: ${text}` : what;
            }
        }
    }

    // The note below the screen: { text, tone, busy, actions: [{ id, label, kind, run }] }, null when there is nothing to say.
    function terminalNotice(session, waited) {
        const connect = (kind, label) => ({ id: 'connect', kind, label: label || tr('codeStudio.terminalConnect', 'Connect'), run: () => restartTerminalSession(session) });
        if (session.status === 'connecting') {
            const container = workspaceIsRemote() || session.ws ? null : containerNote();
            const text = workspaceIsRemote() ? tr('codeStudio.terminalConnectingTo', 'Connecting to {{host}}…', { host: workspaceHostLabel() }) : container ? container.title : tr('codeStudio.terminalConnecting', 'Connecting…');
            return waited ? { text, tone: 'muted', busy: true, actions: [] } : null;
        }
        if (session.status === 'closed' && session.end) {
            const { kind, returns } = session.end;
            const signIn = { id: 'sign-in', kind: 'primary', label: tr('codeStudio.signIn', 'Sign in'), run: openSignInPage };
            return {
                text: terminalEndText(session.end), tone: ['left', 'settings'].includes(kind) ? 'muted' : 'warning', busy: !!returns,
                actions: kind === 'missing' || returns ? [] : kind === 'signed-out' ? [signIn, connect('')]
                    : [connect('primary', kind === 'left' ? tr('codeStudio.terminalNewShell', 'Start again') : '')]
            };
        }
        if (session.lineMode) {
            const text = tr('codeStudio.terminalLineMode', 'Line mode') + ': ' + tr('codeStudio.terminalLineModeText', 'each line runs as a command of its own. Programs with a screen of their own do not work here.');
            return { text, tone: 'muted', busy: false, actions: [] };
        }
        return null;
    }
