    // Keys, clipboard and mouse in the terminal. Ctrl+C copies a selection and interrupts without one, Ctrl+V pastes. A program
    // that fills the screen gets both keys, as in every terminal; Ctrl+Shift+C and Ctrl+Shift+V always belong to the
    // clipboard. What a program prints can never reach the clipboard: xterm has no handler for that sequence (OSC 52).

    const TERMINAL_PASTE_SHOWN = 12;     // lines of a paste the question shows

    function wireTerminalInput(session) {
        const { term, pane } = session;
        const instance = state;
        const host = pane.querySelector('.cs-terminal-host');
        term.attachCustomKeyEventHandler(event => runWithInstance(instance, () => terminalKey(session, event)));
        // Before xterm, which would send several lines without asking.
        host.addEventListener('paste', bind(event => {
            event.preventDefault();
            event.stopPropagation();
            pasteIntoTerminal(session, event.clipboardData ? event.clipboardData.getData('text/plain') : '');
        }), true);
        host.addEventListener('contextmenu', bind(event => {
            event.preventDefault();
            event.stopPropagation();
            const link = terminalLinkUnder(session);
            openMenu(event, () => terminalScreenMenu(session, link), { label: tr('codeStudio.panelTerminal', 'Terminal'), returnFocus: term.textarea });
        }));
    }

    // The answer tells xterm whether the key is for the shell.
    function terminalKey(session, event) {
        const { term } = session;
        const env = studioKeyboard();
        const is = shortcut => window.CodeStudioShortcutKeys.matches(event, shortcut, env);
        const fullScreen = term.buffer.active.type === 'alternate';
        const take = run => {
            if (event.type !== 'keydown') return false;
            event.preventDefault();
            run();
            return false;
        };
        if (is('Ctrl+Shift+C') || (is('Ctrl+C') && term.hasSelection())) return take(() => copyTerminalSelection(session));
        if (is('Ctrl+F') && !fullScreen) return take(openTerminalFind);
        if (session.status === 'closed') return terminalKeyWhenClosed(session, event);
        // Without a word of xterm the browser starts the paste itself, and that needs no permission.
        if (is('Ctrl+Shift+V')) return false;
        return is('Ctrl+V') ? fullScreen && !env.mac : true;
    }

    // Without a shell the keys are free again: Enter connects, Tab goes on to the buttons of the note.
    function terminalKeyWhenClosed(session, event) {
        if (event.type === 'keydown' && event.key === 'Enter' && !event.ctrlKey && !event.altKey && !event.metaKey && session.end && !session.end.returns) {
            event.preventDefault();
            restartTerminalSession(session);
        }
        return false;
    }

    /* ---- Clipboard ---- */

    async function copyTerminalSelection(session) {
        const instance = state;
        const { term } = session;
        const text = term.getSelection();
        if (!text) return;
        const copied = await writeClipboardText(text, term.textarea);
        if (!isLiveInstance(instance)) return;
        if (copied) term.clearSelection();
        runWithInstance(instance, () => flashClipboard(copied));
    }

    // For the menu. Only the keyboard may read the clipboard without a permission.
    async function pasteFromClipboard(session) {
        const instance = state;
        let text = null;
        try { text = await navigator.clipboard.readText(); } catch (_) {}
        if (!isLiveInstance(instance)) return;
        runWithInstance(instance, () => {
            if (text !== null) pasteIntoTerminal(session, text);
            else flashStatus(tr('codeStudio.pasteFailed', 'The browser does not allow it here. Use {{keys}}.', { keys: shortcutText('Ctrl+V') }));
            session.term.focus();
        });
    }

    // A shell that knows pasted text shows several lines and waits for Enter. Any other would run each line at once, so there
    // the user is asked before.
    async function pasteIntoTerminal(session, raw) {
        const instance = state;
        const { term, ws } = session;
        const { text, lines } = TERMINAL_MODEL.cleanPaste(raw);
        if (!text || !canWrite() || session.status !== 'open') return;
        if (lines > 1 && !term.modes.bracketedPasteMode) {
            const shown = text.split('\n').slice(0, TERMINAL_PASTE_SHOWN);
            const answer = await askChoice({
                title: tr('codeStudio.pasteLinesTitle', 'Paste {{count}} lines?', { count: formatNumber(lines) }),
                message: tr('codeStudio.pasteLinesText', 'Here every line runs at once, without Enter.'),
                details: lines > shown.length ? [...shown, '…'] : shown,
                choices: [{ id: 'paste', kind: 'primary', label: tr('codeStudio.paste', 'Paste') }]
            });
            if (answer !== 'paste' || !isLiveInstance(instance)) return;
            // The lines were meant for the shell that was there: a new one can stand in another folder.
            if (session.ws !== ws || session.status !== 'open' || !canWrite(instance)) {
                runWithInstance(instance, () => showNotice({
                    tone: 'warning', text: tr('codeStudio.pasteNothing', 'Nothing was pasted'),
                    detail: canWrite() ? tr('codeStudio.pasteEnded', 'This terminal has ended since.') : tr('codeStudio.readOnlyReason', 'The desktop is read-only.')
                }));
                return;
            }
        }
        term.scrollToBottom();
        term.paste(text);
        term.focus();
    }

    // Types the command and leaves Enter to the user. Text with control characters is refused, since a line break among them
    // would run it. True when it stands there.
    async function prepareInTerminal(text) {
        const instance = state;
        const command = TERMINAL_MODEL.plainCommand(text);
        if (!command || !canWrite()) return false;
        showView('terminal');
        const free = terminalForRun();
        if (!free) addTerminalSession();
        else if (free.status === 'closed') restartTerminalSession(free);
        else switchTerminalSession(state.terminalSessions.indexOf(free));
        const session = activeTerminalSession();
        if (!session || !session.ws) return false;
        writeTerminalBytes(command, session);
        runWithInstance(instance, focusTerminal);
        return true;
    }

    /* ---- Menus ---- */

    function terminalScreenMenu(session, link) {
        const { term } = session;
        const open = session.status === 'open' && canWrite();
        const items = [
            { label: tr('desktop.copy', 'Copy'), icon: 'copy', shortcut: shortcutText('Ctrl+C'), disabled: !term.hasSelection(), run: () => copyTerminalSelection(session) },
            { label: tr('codeStudio.paste', 'Paste'), icon: 'paste', shortcut: shortcutText('Ctrl+V'), disabled: !open, run: () => pasteFromClipboard(session) },
            { label: tr('codeStudio.selectAll', 'Select All'), run: () => term.selectAll() },
            ...terminalFixItems(session, term.getSelection()),
            { type: 'separator' },
            ...terminalCommandMenu(session.run ? ['terminal-find'] : ['terminal-find', 'terminal-clear', '-', 'terminal-split', 'terminal-close'])
        ];
        return link ? [{ label: link.url ? tr('codeStudio.openLink', 'Open the address') : tr('codeStudio.openPlace', 'Open the place'), icon: link.url ? 'external' : 'file', hint: terminalHostText(link) || link.text, run: event => link.open(event) }, { type: 'separator' }, ...items] : items;
    }

    // The button at the end of the head.
    function terminalMenu() {
        return terminalCommandMenu(['terminal-find', 'terminal-clear', '-', 'terminal-rename', 'terminal-close']);
    }

    function terminalRowMenu(session) {
        const index = () => state.terminalSessions.indexOf(session);
        const show = () => { if (index() !== state.activeTerminalSession || activeTerminalItem()) switchTerminalSession(index()); };
        return [
            { label: tr('codeStudio.rename', 'Rename'), icon: 'rename', shortcut: 'F2', run: () => renameTerminal(session) },
            { label: tr('codeStudio.terminalSplit', 'Split Terminal'), icon: 'split-right', disabled: !canSplitTerminal(session), reason: whyNotSplitTerminal(session), run: () => { show(); splitTerminalSession(); } },
            { type: 'separator' },
            { label: tr('desktop.close', 'Close'), icon: 'close', shortcut: shortcutText('Delete'), run: () => closeTerminalSession(index()) }
        ];
    }
