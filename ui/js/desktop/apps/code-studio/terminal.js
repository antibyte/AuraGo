    // The terminal of the bottom dock: its view, its sessions and what is written into them. A session is one shell in the
    // container or on the SSH host and its screen:
    //   id, number, name          the name only after renaming, before that it is called by its number
    //   group, share              sessions of one group stand side by side, share is the part of the width
    //   term, pane, fitAddon      the screen. It stays when the connection ends.
    //   ws, status, end           'connecting', 'open' or 'closed', and why (terminal-connection.js)
    //   lineMode                  a shell without a screen: each line is a command, nothing can be stopped
    //   activity, waiting         what runs (terminal-model.js), and text that waits for the first prompt
    //
    // For the other parts of the studio, besides the functions around sessions:
    //   addTerminalItem()         a row of its own in the list, such as a started configuration (terminal-list.js)
    //   prepareInTerminal(text)   types a command that someone else starts with Enter (terminal-input.js)
    //   terminalForRun()          a shell in which nothing runs (terminal-commands.js)
    //   terminalOptions()         for another screen that looks like these; it belongs into an element .code-studio-terminal

    const TERMINAL_MODEL = window.CodeStudioTerminalModel;
    const TERMINAL_SCROLLBACK = 10000;
    const TERMINAL_FONT = 12.5;     // px beside code of the usual size
    const TERMINAL_SHOW_RUN_MS = 200;
    const TERMINAL_REST_MS = 40;

    let terminalSessionIds = 0;

    function shellName(index) {
        return tr('codeStudio.shell_n', 'Shell {{n}}', { n: index + 1 });
    }

    function terminalName(session) {
        return session.name || shellName(session.number - 1);
    }

    function mountTerminalView(host) {
        host.classList.add('code-studio-terminal');
        host.dataset.terminal = '';
        host.innerHTML = `<div class="cs-terminal-main">
                <div class="cs-terminal-screen" data-terminal-screen></div>
                <div class="cs-empty" data-terminal-empty hidden></div>
            </div>
            <div class="cs-terminal-list" data-terminal-list role="tablist" aria-orientation="vertical" aria-label="${esc(tr('codeStudio.terminalList', 'Open terminals'))}" hidden></div>`;
        wireTerminalList(host.querySelector('[data-terminal-list]'));
        wireTerminalSize(host.querySelector('.cs-terminal-main'));
        startTerminal();
        renderTerminal();
        openChosenTerminalItem();
        return {
            update() {
                startTerminal();
                renderTerminal();
                openChosenTerminalItem();
                scheduleTerminalFit();
            },
            focus: focusTerminal,
            actions: terminalActions
        };
    }

    // Stop is there while something runs in the shell on the screen, before the others, so that they keep their place. A run on
    // the screen has its own, and one that is not there is stopped where its name stands.
    function terminalActions() {
        const more = tr('codeStudio.terminalMore', 'More for the terminal');
        const shell = activeTerminalItem() ? null : activeTerminalSession();
        const busyShell = canWrite() && shell && terminalIsBusy(shell) ? shell : null;
        return [
            busyShell && { id: 'stop', icon: 'stop', title: tr('codeStudio.stopShell', 'Stop in {{name}} (Ctrl+C)', { name: terminalName(busyShell) }), run: () => stopTerminalRun(busyShell) },
            { id: 'new-terminal', icon: 'plus', title: titleWithReason(commandTitle('new-terminal'), 'new-terminal'), disabled: !canWrite(), run: () => runCommand('new-terminal') },
            { id: 'terminal-split', icon: 'split-right', title: [commandTitle('terminal-split'), knownReason('terminal-split')].filter(Boolean).join('\n'), disabled: !commandAvailable('terminal-split'), run: () => runCommand('terminal-split') },
            { id: 'terminal-more', icon: 'more', title: more, run: button => openMenu(button, () => terminalMenu(), { label: more }) }
        ];
    }

    // The first session starts when the terminal is on screen for the first time, not before, and not behind a run.
    function startTerminal() {
        if (!state.booted || !canWrite() || state.terminalSessions.length || activeTerminalItem() || !viewIsVisible('terminal')) return;
        state.activeTerminalSession = 0;
        state.terminalSessions = [newTerminalSession()];
        connectTerminalSession(0, true);
    }

    /* ---- Sessions ---- */

    function newTerminalSession(group) {
        const id = ++terminalSessionIds;
        return {
            id, group: group || id, number: TERMINAL_MODEL.nextNumber(state.terminalSessions.map(session => session.number)), name: '', share: 1,
            term: null, ws: null, status: '', end: null, lineMode: false, ready: false, waiting: [], activity: TERMINAL_MODEL.newActivity()
        };
    }

    // Every xterm of the window, also those of the added rows.
    function terminalScreens() {
        return [...state.terminalSessions.map(session => session.term), ...terminalItems().map(item => callTerminalItem(item, 'term'))].filter(Boolean);
    }

    function activeTerminalSession() {
        const sessions = state.terminalSessions || [];
        return sessions[state.activeTerminalSession || 0] || null;
    }

    // The names the rest of the studio knows for the session with the keyboard.
    function syncTerminalAliases() {
        const session = activeTerminalSession();
        state.terminal = session?.term || null;
        state.ws = session?.ws || null;
        state.fitAddon = session?.fitAddon || null;
        syncTerminalRun();
    }

    function terminalFont() {
        return getComputedStyle(studioRoot()).getPropertyValue('--cs-mono-font').trim() || 'monospace';
    }

    // It follows the size of the code: the keys for it work here as well.
    function terminalFontSize() {
        return Math.round(TERMINAL_FONT * clampEditorFontSize(state.editorFontSize) / DEFAULT_EDITOR_FONT_SIZE * 2) / 2;
    }

    // What programs print is as quiet as the rest of the dock. The cursor and bold white stand out.
    function terminalColors() {
        return { ...terminalTheme(), foreground: resolveColor('--cs-soft') };
    }

    function terminalOptions() {
        return {
            cursorBlink: true, fontFamily: terminalFont(), fontSize: terminalFontSize(), lineHeight: 1.15,
            scrollback: TERMINAL_SCROLLBACK, theme: terminalColors(), minimumContrastRatio: 4.5, // Programs combine the colours freely.
            allowProposedApi: true, // The marks of the search need it.
            linkHandler: terminalLinkHandler()
        };
    }

    // quiet: it started by itself or was chosen in the list, so the keyboard stays where it is.
    function connectTerminalSession(index, quiet) {
        const screen = shellPart('[data-terminal-screen]');
        const session = state.terminalSessions[index];
        if (!canWrite() || !screen || !session) return;
        if (!window.Terminal) {
            session.status = 'closed';
            session.end = { kind: 'missing' };
            renderTerminal();
            return;
        }
        if (!session.term) createTerminalScreen(session, screen);
        renderTerminal();
        fitTerminal(session); // The shell starts in its final size.
        openTerminalSocket(session);
        mountActiveTerminalSession(session, quiet);
    }

    function createTerminalScreen(session, screen) {
        const instance = state;
        const term = new window.Terminal(terminalOptions());
        const pane = createTerminalPane(session);
        let terminalDisposed = false;
        session.term = term;
        session.pane = pane;
        screen.appendChild(pane);
        session.dispose = () => {
            if (terminalDisposed) return;
            terminalDisposed = true;
            unregister();
            if (instance.terminalFind && instance.terminalFind.term === term) runWithInstance(instance, () => closeTerminalFind());
            dropTerminalSocket(session);
            term.dispose();
            pane.remove();
        };
        const unregister = registerDisposer(session.dispose);
        if (window.FitAddon && window.FitAddon.FitAddon) {
            session.fitAddon = new window.FitAddon.FitAddon();
            term.loadAddon(session.fitAddon);
        }
        term.open(pane.querySelector('.cs-terminal-host'));
        term.write('\x1b[?47l'); // "The normal screen", which it has: xterm draws the cursor from then on, not only after the first focus.
        wireTerminalInput(session);
        term.registerLinkProvider(terminalLinkProvider(session));
        measureTerminalFont(term);
    }

    // The letters are measured when the screen is built. A font that arrives later would stand in the wrong raster.
    function measureTerminalFont(term) {
        const { fontFamily, fontSize } = term.options;
        const font = `${fontSize}px ${fontFamily}`;
        if (!document.fonts || document.fonts.check(font)) return;
        document.fonts.load(font).then(bind(() => {
            if (!term.element || !term.element.isConnected) return;
            term.options.fontFamily = 'monospace';
            term.options.fontFamily = fontFamily;
            scheduleTerminalFit();
        }), () => {});
    }

    // The next session on screen. An added row that was shown gives way.
    function setActiveTerminal(index) {
        hideTerminalItem(activeTerminalItem());
        state.activeTerminalItem = '';
        state.activeTerminalSession = index;
        syncTerminalAliases();
    }

    function switchTerminalSession(index, quiet) {
        const session = state.terminalSessions[index];
        if (!session) return;
        setActiveTerminal(index);
        renderTerminal();
        mountActiveTerminalSession(session, quiet);
    }

    function mountActiveTerminalSession(session, quiet) {
        syncTerminalAliases();
        if (!session || !session.term || !viewIsVisible('terminal')) return;
        fitTerminals();
        if (!quiet) session.term.focus();
    }

    function addTerminalSession() {
        if (!canWrite()) return;
        if (!viewIsVisible('terminal')) {
            const started = state.terminalSessions.length;
            showView('terminal');
            if (!started && state.terminalSessions.length) { focusView('terminal'); return; } // Showing it opened the first one.
        }
        insertTerminalSession(state.terminalSessions.length, 0);
    }

    // Another shell beside the active one.
    function splitTerminalSession() {
        const active = activeTerminalSession();
        if (!active || !canWrite()) return;
        insertTerminalSession(state.activeTerminalSession + 1, active.group);
    }

    function insertTerminalSession(index, group) {
        state.terminalSessions.splice(index, 0, newTerminalSession(group));
        setActiveTerminal(index);
        connectTerminalSession(index);
    }

    // A new shell on the screen of one that has ended.
    function restartTerminalSession(session = activeTerminalSession()) {
        const index = state.terminalSessions.indexOf(session);
        if (index < 0 || !canWrite()) return;
        setActiveTerminal(index);
        connectTerminalSession(index);
    }

    function closeTerminalSession(index, quiet) {
        const session = state.terminalSessions[index];
        if (!session) return;
        const active = activeTerminalSession();
        if (session.dispose) session.dispose();
        state.terminalSessions.splice(index, 1);
        const sessions = state.terminalSessions;
        const beside = [index, index - 1].find(at => sessions[at] && sessions[at].group === session.group);
        const next = active !== session ? sessions.indexOf(active) : beside === undefined ? Math.min(index, sessions.length - 1) : beside;
        if (next >= 0 && !activeTerminalItem()) {
            switchTerminalSession(next, quiet);
            return;
        }
        state.activeTerminalSession = Math.max(0, next);
        syncTerminalAliases();
        renderTerminal();
        if (!quiet && next < 0) focusTerminal();
    }

    /* ---- What is typed ---- */

    // The text before the cursor, over all rows of a long line.
    function terminalLine(session) {
        const buffer = session.term.buffer.active;
        let row = buffer.baseY + buffer.cursorY;
        const line = buffer.getLine(row);
        let text = line ? line.translateToString(false, 0, buffer.cursorX) : '';
        while (row > 0 && buffer.getLine(row)?.isWrapped) {
            row -= 1;
            text = buffer.getLine(row).translateToString(false) + text;
        }
        return text;
    }

    function sendTerminalText(session, text) {
        const { ws } = session;
        if (!canWrite() || !ws || ws.readyState !== WebSocket.OPEN) return;
        if (!session.activity.running) session.leaving = text === '\x04';
        if (session.lineMode) TERMINAL_MODEL.activityLine(session.activity, text);
        else if (TERMINAL_MODEL.activityInput(session.activity, text, terminalLine(session))) terminalProgramStarted(session);
        // Binary frames: a text frame on this socket is a message to the server.
        TERMINAL_MODEL.splitFrames(text).forEach(data => ws.send(new TextEncoder().encode(data)));
    }

    // Text of the studio, not of the keyboard. In a shell that is only starting it waits for the prompt: typed before, it
    // would stand on the screen twice.
    function writeTerminalBytes(bytes, session) {
        if (!canWrite() || !session || !session.ws || session.ws.readyState > WebSocket.OPEN || !state.terminalSessions.includes(session)) return;
        const text = bytes instanceof Uint8Array ? new TextDecoder().decode(bytes) : String(bytes);
        if (session.ready) sendTerminalText(session, text);
        else session.waiting.push(text);
        syncTerminalRun();
    }

    function terminalIsReady(session) {
        if (session.ready) return;
        session.ready = true;
        clearTimeout(session.readyTimer);
        session.waiting.splice(0).forEach(text => sendTerminalText(session, text));
        syncTerminalRun();
    }

    function stopTerminalRun(session = state && state.runSession) {
        if (!session) return;
        if (session.waiting.length) {
            session.waiting = [];
            terminalRunChanged(session);
        } else writeTerminalBytes(new Uint8Array([0x03]), session);
    }

    /* ---- What runs ---- */

    function terminalIsBusy(session) {
        return !session.lineMode && (session.activity.running || session.waiting.length > 0);
    }

    // runSession is the session that "Stop" means: the one with the keyboard, else the one that started last.
    function syncTerminalRun() {
        const active = activeTerminalSession();
        const busy = state.terminalSessions.filter(terminalIsBusy).sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
        state.runSession = busy.includes(active) ? active : busy[0] || null;
    }

    // Most commands are over before anyone could stop them. Only what lasts longer changes the view.
    function terminalProgramStarted(session) {
        session.startedAt = performance.now();
        session.leaving = /^(?:exit|logout)\b/.test(session.activity.command);
        syncTerminalRun();
        emit('run-start', { session, command: session.activity.command });
        clearTimeout(session.runTimer);
        session.runTimer = setTimeout(bind(() => { if (state.terminalSessions.includes(session) && terminalIsBusy(session)) drawTerminalRun(); }), TERMINAL_SHOW_RUN_MS);
    }

    function terminalRunChanged(session) {
        clearTimeout(session.runTimer);
        syncTerminalRun();
        drawTerminalRun();
    }

    function drawTerminalRun() {
        renderTerminal();
        renderDeckState();
    }

    // Long enough to be worth a button in the deck.
    function shellRunLasts(session) { return !!session && terminalIsBusy(session) && performance.now() - (session.startedAt || Infinity) >= TERMINAL_SHOW_RUN_MS; }

    // The screen draws later than the data comes in, so the prompt is looked for when it has drawn and nothing follows.
    function terminalOutput(session, data) {
        const { term, ws } = session;
        const lineBreak = typeof data === 'string' ? data.includes('\n') : data.includes(10);
        term.write(data, bind(() => {
            if (session.ws !== ws) return;
            TERMINAL_MODEL.activityOutput(session.activity, lineBreak);
            clearTimeout(session.restTimer);
            session.restTimer = setTimeout(bind(() => { if (session.ws === ws && term.element) terminalRests(session); }), TERMINAL_REST_MS);
        }));
    }

    function terminalRests(session) {
        const line = terminalLine(session);
        const fullScreen = session.term.buffer.active.type === 'alternate';
        const { command } = session.activity;
        if (TERMINAL_MODEL.activityRest(session.activity, line, fullScreen)) {
            terminalRunChanged(session);
            if (!terminalIsBusy(session)) emit('run-exit', { session, command });
        }
        if (line.trim()) terminalIsReady(session);
    }

    /* ---- The view ---- */

    // The keys of a view are those of the command that shows it, read when they are needed.
    function viewShortcutOf(id, command) {
        const view = viewDefinition(id);
        if (view) Object.defineProperty(view, 'shortcut', { get: () => (commandTable.get(command) || {}).shortcut || '' });
    }

    registerView({
        id: 'terminal', dock: 'bottom', order: 10, icon: 'terminal',
        title: () => tr('codeStudio.panelTerminal', 'Terminal'),
        mount: mountTerminalView
    });
    viewShortcutOf('terminal', 'panel-terminal');

    on('settings', payload => {
        const screens = payload && payload.source === 'theme' ? terminalScreens() : [];
        if (!screens.length) return;
        const theme = terminalColors();
        const fontFamily = terminalFont();
        screens.forEach(term => Object.assign(term.options, { theme, fontFamily }));
        scheduleTerminalFit();
        refreshTerminalFind();
    });
