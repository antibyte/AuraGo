    function shellName(index) {
        return tr('codeStudio.shell_n', 'Shell {{n}}', { n: index + 1 });
    }

    // The view: the screens of all sessions lie in one host, the list beside it appears with the second session. A session
    // starts when the terminal is shown for the first time or when something is run, not before.
    function mountTerminalView(host) {
        host.classList.add('code-studio-terminal');
        host.dataset.terminal = '';
        host.innerHTML = `<div class="cs-terminal-main">
                <div class="cs-terminal-screen" data-terminal-screen></div>
                <div class="cs-terminal-note" data-terminal-state role="status" hidden></div>
                <div class="cs-empty" data-terminal-empty hidden></div>
            </div>
            <div class="cs-terminal-list" data-terminal-list role="tablist" aria-orientation="vertical" aria-label="${esc(tr('codeStudio.panelTerminal', 'Terminal'))}" hidden></div>`;
        const list = host.querySelector('[data-terminal-list]');
        list.addEventListener('keydown', bind(event => moveInToolbar(event, list, '[role="tab"]', true)));
        wireTerminalObserver(host);
        startTerminal();
        renderTerminal();
        return {
            update() {
                startTerminal();
                renderTerminal();
                scheduleTerminalFit();
            },
            focus() {
                const session = activeTerminalSession();
                if (session && session.term) session.term.focus();
            },
            actions: () => [
                { id: 'stop', icon: 'stop', title: tr('codeStudio.stop', 'Stop') + ' (' + shortcutText('Ctrl+C') + ')', disabled: !canWrite() || !state.runSession, run: stopTerminalRun },
                { id: 'new-terminal', icon: 'plus', title: titleWithReason(commandTitle('new-terminal'), 'new-terminal'), disabled: !canWrite(), run: () => runCommand('new-terminal') }
            ]
        };
    }

    // Connects the first session once the workspace is known and the terminal is on screen.
    function startTerminal() {
        if (!state.booted || !canWrite() || state.terminalSessions.length || !viewIsVisible('terminal')) return;
        connectTerminal();
    }

    function renderTerminal() {
        const view = viewHost('terminal');
        if (!view) return;
        const sessions = state.terminalSessions;
        const list = view.querySelector('[data-terminal-list]');
        const active = activeTerminalSession();
        syncChildren(list, sessions.map((session, index) => ({ key: String(session.id), session, index })), ({ session }) => {
            const row = document.createElement('div');
            row.className = 'cs-row cs-terminal-row';
            row.setAttribute('role', 'tab');
            row.innerHTML = `<span class="cs-terminal-row-icon"></span><span class="cs-row-label"></span><button type="button" class="cs-iconbtn is-small" data-terminal-close tabindex="-1">${csIcon('close', 12)}</button>`;
            const at = () => state.terminalSessions.indexOf(session);
            row.addEventListener('click', bind(event => {
                if (event.target.closest('[data-terminal-close]')) closeTerminalSession(at());
                else switchTerminalSession(at());
            }));
            row.addEventListener('keydown', bind(event => {
                if (event.key === 'Delete') closeTerminalSession(at());
                else if (event.key === 'Enter' || event.key === ' ') switchTerminalSession(at());
                else return;
                event.preventDefault();
            }));
            return row;
        }, (row, { session, index }) => {
            const name = workspaceTerminalLabel(session.name || shellName(index));
            row.dataset.terminalTab = String(index);
            setAttribute(row, 'aria-selected', String(session === active));
            row.tabIndex = session === active ? 0 : -1;
            setIcon(row.querySelector('.cs-terminal-row-icon'), session === state.runSession ? 'run' : 'terminal', 14);
            setText(row.querySelector('.cs-row-label'), name);
            setAttribute(row, 'title', name);
            const close = row.querySelector('[data-terminal-close]');
            setAttribute(close, 'title', tr('codeStudio.closeTerminal', 'Close {{name}}', { name }));
            setAttribute(close, 'aria-label', tr('codeStudio.closeTerminal', 'Close {{name}}', { name }));
        });
        list.hidden = sessions.length < 2;
        renderTerminalNote(view, active);
        refreshHeads();
    }

    // Says what is wrong when nobody would get an answer: read-only desktop, no session, a shell that has ended.
    function renderTerminalNote(view, session) {
        const empty = view.querySelector('[data-terminal-empty]');
        const note = view.querySelector('[data-terminal-state]');
        const status = session && session.statusKey;
        const closed = status === 'codeStudio.stopped' || status === 'codeStudio.terminalUnavailable';
        const text = !session ? '' : status ? tr(status) : '';
        note.hidden = !session || !status || status === 'codeStudio.running';
        note.dataset.state = terminalStateName(status);
        if (note.dataset.shown !== text + closed) {
            note.dataset.shown = text + closed;
            note.innerHTML = `<span>${esc(text)}</span>`;
            if (closed) {
                const again = studioButton('cs-btn is-small', restartTerminalSession);
                again.textContent = tr('codeStudio.terminalReconnect', 'Connect again');
                note.append(again);
            }
        }
        const reason = !canWrite() ? tr('codeStudio.terminalReadOnly', 'Read-only: the terminal is switched off.')
            : !session && state.booted ? tr('codeStudio.terminalNone', 'No terminal is open.') : '';
        empty.hidden = !reason;
        if (empty.dataset.shown === reason) return;
        empty.dataset.shown = reason;
        empty.innerHTML = csIcon(canWrite() ? 'terminal' : 'lock', 28) + `<div class="cs-empty-hint">${esc(reason)}</div>`;
        if (!canWrite()) return;
        const actions = document.createElement('div');
        actions.className = 'cs-empty-actions';
        const add = studioButton('cs-btn', addTerminalSession);
        add.textContent = tr('codeStudio.newTerminal', 'New Terminal');
        actions.append(add);
        empty.append(actions);
    }

    function wireTerminalObserver(terminal) {
        if (typeof ResizeObserver !== 'function') return;
        const observer = new ResizeObserver(bind(() => scheduleTerminalFit()));
        observer.observe(terminal.querySelector('[data-terminal-screen]'));
        registerDisposer(() => observer.disconnect());
    }

    function scheduleTerminalFit() {
        const instance = state;
        if (!instance || instance.terminalFitScheduled) return;
        instance.terminalFitScheduled = true;
        const run = bindInstance(instance, () => {
            instance.terminalFitScheduled = false;
            refitTerminal();
        });
        if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(run);
        else setTimeout(run, 16);
    }

    function activeTerminalSession() {
        const sessions = state.terminalSessions || [];
        return sessions[state.activeTerminalSession || 0] || null;
    }

    function syncTerminalAliases() {
        const session = activeTerminalSession();
        state.terminal = session?.term || null;
        state.ws = session?.ws || null;
        state.fitAddon = session?.fitAddon || null;
    }

    function terminalStateName(key) {
        if (key === 'codeStudio.running') return 'running';
        if (key === 'codeStudio.terminalLineMode') return 'line';
        if (key === 'codeStudio.terminalUnavailable') return 'error';
        return 'stopped';
    }

    function terminalSessionStatus(session, key) {
        session.statusKey = key;
        const view = viewHost('terminal');
        if (view && session === activeTerminalSession()) renderTerminalNote(view, session);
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

    // A session that is still connecting gets the text as soon as it is open.
    function writeTerminalBytes(bytes, session) {
        if (!canWrite() || !session || !state.terminalSessions.includes(session)) return;
        const ws = session.ws;
        if (!ws || typeof WebSocket === 'undefined') return;
        if (ws.readyState === WebSocket.CONNECTING) {
            session.waiting = [...(session.waiting || []), bytes];
            return;
        }
        if (ws.readyState !== WebSocket.OPEN) return;
        const payload = bytes instanceof Uint8Array ? bytes : new TextEncoder().encode(String(bytes));
        try { ws.send(payload); } catch (_) {}
    }

    function stopTerminalRun() {
        const session = state && state.runSession;
        if (!session) return;
        writeTerminalBytes(new Uint8Array([0x03]), session);
    }

    function refitTerminal() {
        if (!viewIsVisible('terminal')) return; // A hidden screen has no size and would shrink the shell to nothing.
        const session = activeTerminalSession();
        const fitAddon = (session && session.fitAddon) || state.fitAddon;
        if (!fitAddon) return;
        const screen = shellPart('[data-terminal-screen]');
        if (!screen || !screen.clientHeight || !screen.clientWidth) return;
        try { fitAddon.fit(); } catch (_) { return; }
        sendTerminalResize(session);
    }

    function sendTerminalResize(session) {
        const term = (session && session.term) || state.terminal;
        const ws = (session && session.ws) || state.ws;
        if (!term || !ws || typeof WebSocket === 'undefined' || ws.readyState !== WebSocket.OPEN) return;
        const cols = Number(term.cols) || 0;
        const rows = Number(term.rows) || 0;
        if (!cols || !rows) return;
        if (session && session.lastCols === cols && session.lastRows === rows) return;
        if (session) {
            session.lastCols = cols;
            session.lastRows = rows;
        }
        try { ws.send(JSON.stringify({ type: 'resize', cols, rows })); } catch (_) {}
    }

    let terminalSessionIds = 0;

    function newTerminalSession(index) {
        return { id: ++terminalSessionIds, name: shellName(index), term: null, ws: null, statusKey: '' };
    }

    function connectTerminal() {
        const screen = shellPart('[data-terminal-screen]');
        if (!screen || !canWrite()) return;
        if (!window.Terminal) {
            screen.textContent = tr('codeStudio.terminalUnavailable', 'Terminal unavailable');
            return;
        }
        state.terminalSessions = [newTerminalSession(0)];
        state.activeTerminalSession = 0;
        connectTerminalSession(0, true);
    }

    function terminalOptions() {
        const font = getComputedStyle(studioRoot()).getPropertyValue('--cs-mono-font').trim();
        return {
            cursorBlink: true, convertEol: true, fontFamily: font || 'monospace', fontSize: 12.5, lineHeight: 1.15,
            theme: terminalTheme(), minimumContrastRatio: 4.5 // Programs combine the colours freely.
        };
    }

    // quiet: it started by itself, so the keyboard stays where it is.
    function connectTerminalSession(index, quiet) {
        const screen = shellPart('[data-terminal-screen]');
        if (!canWrite() || !screen || !window.Terminal) return;
        const session = state.terminalSessions[index];
        if (!session) return;
        try {
            const term = new window.Terminal(terminalOptions());
            const instance = state;
            let terminalDisposed = false;
            let unregister = () => {};
            const pane = document.createElement('div');
            pane.className = 'cs-terminal-pane';
            screen.appendChild(pane);
            session.pane = pane;
            session.dispose = () => {
                if (terminalDisposed) return;
                terminalDisposed = true;
                unregister();
                if (session.dataSubscription) session.dataSubscription.dispose();
                session.dataSubscription = null;
                if (session.ws) {
                    session.ws.onopen = session.ws.onmessage = session.ws.onerror = session.ws.onclose = null;
                    endTerminalSocket(session.ws);
                }
                session.ws = null;
                term.dispose();
                pane.remove();
            };
            unregister = registerDisposer(session.dispose);
            if (window.FitAddon && window.FitAddon.FitAddon) {
                const fitAddon = new window.FitAddon.FitAddon();
                term.loadAddon(fitAddon);
                session.fitAddon = fitAddon;
            }
            term.open(pane);
            session.term = term;
            const fitTarget = session.fitAddon;
            if (fitTarget) fitTarget.fit();
            term.writeln(tr('codeStudio.title', 'Code Studio') + ' - ' + shellName(index) + workspaceTerminalBanner());
            const ws = new WebSocket(workspaceSocketURL('/api/code-studio/terminal', instance)); // Ws=<id>
            ws.binaryType = 'arraybuffer';
            session.ws = ws;
            syncTerminalAliases();
            ws.onopen = bindInstance(instance, () => {
                if (!state.terminalSessions.includes(session)) return;
                terminalSessionStatus(session, session.lineMode ? 'codeStudio.terminalLineMode' : 'codeStudio.running');
                const termDataDispose = term.onData(bindInstance(instance, data => {
                    if (!canWrite() || ws.readyState !== WebSocket.OPEN) return;
                    ws.send(new TextEncoder().encode(data));
                }));
                if (termDataDispose && typeof termDataDispose.dispose === 'function') {
                    session.dataSubscription = termDataDispose;
                }
                sendTerminalResize(session);
                (session.waiting || []).forEach(text => writeTerminalBytes(text, session));
                session.waiting = null;
            });
            ws.onmessage = bindInstance(instance, event => {
                if (terminalDisposed) return;
                if (event.data instanceof ArrayBuffer) {
                    term.write(new Uint8Array(event.data));
                    return;
                }
                const text = String(event.data);
                if (!session.lineMode && text === '{"type":"line"}') {
                    session.lineMode = true;
                    terminalSessionStatus(session, 'codeStudio.terminalLineMode');
                    return;
                }
                term.write(text);
            });
            ws.onerror = bindInstance(instance, () => {
                terminalSessionStatus(session, 'codeStudio.terminalUnavailable');
            });
            ws.onclose = bindInstance(instance, () => {
                if (session.dataSubscription) session.dataSubscription.dispose();
                session.dataSubscription = null;
                terminalSessionStatus(session, 'codeStudio.stopped');
                workspaceTerminalClosed(); // A closed remote shell may mean a broken SSH connection
            });
            renderTerminal();
            mountActiveTerminalSession(session, quiet);
        } catch (err) {
            if (session.dispose) session.dispose();
            terminalSessionStatus(session, 'codeStudio.terminalUnavailable');
        }
    }

    function switchTerminalSession(index) {
        const session = state.terminalSessions[index];
        if (!session) return;
        state.activeTerminalSession = index;
        renderTerminal();
        mountActiveTerminalSession(session);
    }

    function mountActiveTerminalSession(session, quiet) {
        state.terminalSessions.forEach(item => {
            if (item.pane) item.pane.hidden = item !== session;
        });
        if (session && session.term && session.pane?.isConnected && viewIsVisible('terminal')) {
            if (session.fitAddon) session.fitAddon.fit();
            if (!quiet) session.term.focus();
        }
        syncTerminalAliases();
        sendTerminalResize(session);
    }

    function addTerminalSession() {
        if (!canWrite()) return;
        if (!viewIsVisible('terminal')) {
            const started = state.terminalSessions.length;
            showView('terminal');
            if (!started && state.terminalSessions.length) { focusView('terminal'); return; } // Showing it opened the first one.
        }
        const index = state.terminalSessions.length;
        state.terminalSessions.push(newTerminalSession(index));
        state.activeTerminalSession = index;
        connectTerminalSession(index);
    }

    // A new shell in the place of one that has ended.
    function restartTerminalSession() {
        const index = state.activeTerminalSession || 0;
        const session = state.terminalSessions[index];
        if (!session || !canWrite()) return;
        if (session.dispose) session.dispose();
        if (state.runSession === session) state.runSession = null;
        state.terminalSessions[index] = Object.assign(newTerminalSession(index), { name: session.name });
        connectTerminalSession(index);
    }

    function closeTerminalSession(index) {
        const session = state.terminalSessions[index];
        if (!session) return;
        const active = activeTerminalSession();
        if (session && session.dispose) session.dispose();
        state.terminalSessions.splice(index, 1);
        if (state.runSession === session) state.runSession = null;
        if (!state.terminalSessions.length) {
            state.activeTerminalSession = 0;
            syncTerminalAliases();
            renderTerminal();
        } else {
            state.activeTerminalSession = active !== session ? state.terminalSessions.indexOf(active) : Math.min(index, state.terminalSessions.length - 1);
            switchTerminalSession(state.activeTerminalSession);
        }
    }

    function writeTerminalLine(line, session = activeTerminalSession()) {
        if (session && !state.terminalSessions.includes(session)) return;
        if (session && session.term) {
            String(line || '').split('\n').forEach(part => session.term.writeln(part));
            return;
        }
        // Without a terminal the message goes where it can be read later.
        if (line) appendOutput(line, tr('codeStudio.title', 'Code Studio'));
    }

    registerView({
        id: 'terminal', dock: 'bottom', order: 10, icon: 'terminal', shortcut: 'Ctrl+J',
        title: () => tr('codeStudio.panelTerminal', 'Terminal'),
        mount: mountTerminalView
    });

    on('settings', payload => {
        if (!payload || payload.source !== 'theme') return;
        const theme = state.terminalSessions.length ? terminalTheme() : null;
        state.terminalSessions.forEach(session => { if (session.term) session.term.options.theme = theme; });
    });
