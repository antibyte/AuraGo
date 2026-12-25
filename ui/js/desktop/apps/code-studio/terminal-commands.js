    // Commands of the terminal, and what the rest of the studio asks it: where may a command run, and may the shells end?

    const terminalScreenMissing = () => tr('codeStudio.terminalNone', 'No terminal is open.');

    function whyNotSplitTerminal(session = activeTerminalSession()) {
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        if (!session || activeTerminalItem()) return terminalScreenMissing();
        return terminalFits(terminalGroup(session).length + 1) ? '' : tr('codeStudio.terminalSplitNarrow', 'There is not enough room beside it');
    }

    function canSplitTerminal(session) {
        return !whyNotSplitTerminal(session);
    }

    function clearTerminal(session = activeTerminalSession()) {
        if (!session || !session.term) return;
        session.term.clear(); // The line with the prompt stays.
        session.term.focus();
    }

    registerStudioCommands('run', [
        ['terminal-split', () => tr('codeStudio.terminalSplit', 'Split Terminal'), {
            icon: 'split-right', writes: true, words: ['second shell', 'side by side', 'terminal split', 'terminal teilen', 'zweite konsole', 'nebeneinander'],
            when: () => viewIsVisible('terminal') && canSplitTerminal(), why: () => whyNotSplitTerminal() || terminalScreenMissing(), run: () => splitTerminalSession()
        }],
        ['terminal-find', () => tr('codeStudio.terminalFind', 'Find in Terminal'), {
            icon: 'search', words: ['find in terminal', 'search output', 'im terminal suchen', 'ausgabe durchsuchen'],
            when: () => viewIsVisible('terminal') && !!terminalFindScreen(), why: () => terminalScreenMissing(), run: () => openTerminalFind()
        }],
        ['terminal-clear', () => tr('codeStudio.terminalClear', 'Clear Terminal'), {
            icon: 'trash', words: ['clear terminal', 'cls', 'clear screen', 'terminal leeren', 'bildschirm leeren'],
            when: () => viewIsVisible('terminal') && !!activeTerminalSession() && !activeTerminalItem(), why: () => terminalScreenMissing(), run: () => clearTerminal()
        }],
        ['terminal-rename', () => tr('codeStudio.terminalRename', 'Rename Terminal'), {
            icon: 'rename', words: ['rename terminal', 'name shell', 'terminal umbenennen', 'konsole benennen'],
            when: () => viewIsVisible('terminal') && !activeTerminalItem() && state.terminalSessions.length > 1,
            why: () => tr('codeStudio.terminalOnlyOne', 'Names help from the second terminal on'), run: () => renameTerminal()
        }],
        ['terminal-close', () => tr('codeStudio.terminalClose', 'Close Terminal'), {
            icon: 'close', words: ['kill terminal', 'close terminal', 'end shell', 'terminal schließen', 'konsole beenden'],
            when: () => viewIsVisible('terminal') && !!activeTerminalSession() && !activeTerminalItem(), why: () => terminalScreenMissing(), run: () => closeTerminalSession(state.activeTerminalSession)
        }]
    ]);

    // Ctrl+F belongs to the terminal only while it has the keyboard, so it is no shortcut of the studio but stands in the menus.
    function terminalCommandMenu(ids) {
        return commandMenu(ids).map(item => (item.id === 'terminal-find' ? { ...item, shortcut: shortcutText('Ctrl+F') } : item));
    }

    // Half a command somebody has typed is not to be continued by another one.
    function terminalHasText(session) {
        const { activity } = session;
        if (!activity.typing) return false;
        return activity.keys === null ? terminalLine(session).trim() !== activity.prompt.trim() : activity.keys !== '';
    }

    // The session a command may be typed into: the active one, else another one where nothing runs, else one whose connection
    // has ended, for restartTerminalSession(). null when a new one is needed.
    function terminalForRun() {
        const active = activeTerminalSession();
        const sessions = [active, ...state.terminalSessions.filter(session => session !== active)].filter(session => session && session.term);
        return sessions.find(session => session.status !== 'closed' && !terminalIsBusy(session) && !terminalHasText(session)) || sessions.find(session => session.status === 'closed') || null;
    }

    // The window is about to leave its workspace and with it the shells. True when nothing runs in them or the user agrees.
    // given: Map of what the user has given up already; only what has started since is asked about.
    async function terminalSettle(target, next, given = new Map()) {
        const busy = target.terminalSessions.filter(session => terminalIsBusy(session) && given.get(session) !== session.activity.command);
        if (!busy.length) return true;
        const running = busy.map(session => session.activity.command);
        const answer = await runWithInstance(target, () => askChoice({
            title: busy.length === 1 ? tr('codeStudio.terminalEndOne', 'End the running program?') : tr('codeStudio.terminalEndMany', 'End {{count}} running programs?', { count: formatNumber(busy.length) }),
            message: tr('codeStudio.terminalEndText', '{{workspace}} is opened next. What runs in the terminal of this workspace ends with it.', { workspace: workspaceDisplayLabel(next) }),
            details: busy.map(session => [terminalName(session), session.activity.command].filter(Boolean).join(': ')),
            choices: [{ id: 'end', kind: 'danger', label: tr('codeStudio.terminalEnd', 'End and open') }]
        }));
        if (answer !== 'end' || !isLiveInstance(target)) return false;
        busy.forEach((session, index) => given.set(session, running[index]));
        return true;
    }
