    // What runs the debugger from outside of its views: the keys, the bug in the title bar, the word in the status bar and the
    // question before a program ends. For everybody:
    //   activeDebugPrograms() -> [program]   those of this window that have not ended
    //   debugIsOn() -> bool                  one of them has not ended, so there is one with the controls. The keys belong to the debugger then
    //   debugHasKeys() -> bool               that, or a start is being prepared. For takesKey of a command
    //   debugWaitText() -> text              why it cannot go on or step at this moment, '' when it stands still
    //   debugPlace(frame) -> text            'store.go:46', '' when nobody knows the file
    // Commands of a view are registered in its own file. The menus of all are in commands.js.

    const DEBUG_OVER = ['ended', 'failed', 'lost'];

    function activeDebugPrograms() { return debugPrograms().filter(program => !DEBUG_OVER.includes(program.state)); }

    function debugIsOn() {
        const program = debugProgram();
        return !!program && !DEBUG_OVER.includes(program.state);
    }

    function debugHasKeys() { return debugIsOn() || debugIsPreparing(); }

    function debugWaitText() {
        if (!debugHasKeys()) return tr('codeStudio.debugNothing', 'Nothing is being debugged');
        const { state: now, pausing } = debugIsOn() ? debugProgram() : {};
        if (now === 'paused') return '';
        if (now === 'ending') return tr('codeStudio.debugEnding', 'The program is ending');
        if (now !== 'running') return tr('codeStudio.debugStarting', 'The program is still starting');
        return pausing ? tr('codeStudio.debugPausing', 'The program is being paused') : tr('codeStudio.debugRunning', 'The program is running. Pause it first ({{key}}).', { key: shortcutText('F5') });
    }

    function debugPlace(frame) {
        const { path = '', source, line } = frame || {};
        const file = String(path || source && (source.path || source.name) || '');
        return file ? `${baseName(file)}:${line}` : '';
    }

    const debugCan = what => debugIsOn() && debugProgram().can[what];

    // F11 is the size of the window and F10 a menu of the browser: only a program that is debugged takes them.
    registerStudioCommands('debug', [
        ['debug-continue', () => (debugCan('pause') ? tr('codeStudio.debugPause', 'Pause') : tr('codeStudio.debugContinue', 'Continue')), {
            icon: 'continue', shortcut: 'F5', takesKey: () => debugHasKeys(), why: () => debugWaitText(), when: () => debugCan('pause') || debugCan('resume'),
            run: () => (debugCan('pause') ? takeDebugProgram().pause() : takeDebugProgram().resume())
        }],
        ['debug-over', () => tr('codeStudio.debugStepOver', 'Step over'), {
            icon: 'step-over', shortcut: 'F10', repeats: () => debugStepIsShown(), takesKey: () => debugHasKeys(), why: () => debugWaitText(), when: () => debugCan('step'), run: () => takeDebugProgram().step('over')
        }],
        ['debug-into', () => tr('codeStudio.debugStepInto', 'Step into'), {
            icon: 'step-into', shortcut: 'F11', moreShortcuts: ['Ctrl+F11'], repeats: () => debugStepIsShown(), takesKey: () => debugHasKeys(), why: () => debugWaitText(), when: () => debugCan('step'), run: () => takeDebugProgram().step('into')
        }],
        ['debug-out', () => tr('codeStudio.debugStepOut', 'Step out'), {
            icon: 'step-out', shortcut: 'Shift+F11', takesKey: () => debugHasKeys(), why: () => debugWaitText(), when: () => debugCan('step'), run: () => takeDebugProgram().step('out')
        }],
        ['debug-stop', () => (debugHasKeys() ? tr('codeStudio.debugStopNamed', 'Stop debugging: {{name}}', { name: (state.debugPreparing || debugProgram()).label }) : tr('codeStudio.debugStop', 'Stop debugging')), {
            icon: 'stop', shortcut: 'Shift+F5', takesKey: () => debugHasKeys(), why: () => debugWaitText(), when: () => debugIsPreparing() || debugCan('stop'),
            run: () => (debugIsPreparing() ? callOffDebug() : takeDebugProgram().stop())
        }]
    ]);

    /* ---- Title bar and status bar ---- */

    // The bug stands at the end of the run group. deckRunText() in run-deck.js counts it there.
    function mountDeckDebug(group) {
        const button = studioButton('cs-run-debug', () => pressDebugButton(button));
        button.dataset.action = 'debug';
        button.innerHTML = csIcon('debug', 14);
        group.append(button);
    }

    function renderDeckDebug(group, ready) {
        const button = group.querySelector('[data-action="debug"]');
        button.disabled = !ready || !commandAvailable('debug-start');
        button.classList.toggle('is-active', debugHasKeys());
        // What is chosen may be nothing for a debugger: then a click says why, and what is possible.
        const { label = '', adapter, reason, instead = null } = debugIsOn() ? { adapter: 'on' } : debugTarget();
        const why = button.disabled ? ready && knownReason('debug-start') : instead ? debugMenuReason(instead) : adapter ? '' : reason;
        setAttribute(button, 'aria-haspopup', !button.disabled && (instead || !adapter) ? 'menu' : null);
        setAttribute(button, 'title', titleWithReason([commandTitle('debug-start'), why].filter(Boolean).join('\n'), 'debug-start'));
        setAttribute(button, 'aria-label', commandLabel('debug-start'));
        // The card of the Debug view names the same thing, and nobody else tells it about another choice.
        const meant = [label, adapter, why].join('\n');
        if (state.debugMeant === meant) return;
        state.debugMeant = meant;
        if (debugViewIsShown() && !debugIsOn()) redrawDebugView();
    }

    registerStatusItem({
        id: 'debug', side: 'left', order: 36,
        render() {
            const program = debugProgram();
            if (!program || DEBUG_OVER.includes(program.state)) return null;
            // Most steps are over before anybody could read that the program runs.
            if (!program.stopped) return program.stepping ? state.debugStatusItem || null : null;
            const { frame } = program.stopped;
            const shown = frame && frame.path ? frame : program.focus.frame || frame;
            const place = debugMark(debugPlace(shown));
            state.debugStatusItem = {
                icon: 'debug', tone: 'warning', text: place ? tr('codeStudio.debugPausedAt', 'Paused in {{place}}', { place }) : tr('codeStudio.debugPaused', 'Paused'), short: place,
                title: shown ? tr('codeStudio.debugShowPlace', 'Show the line') : '', className: 'cs-status-debug', run: shown ? () => revealFrame(shown, { focus: true }) : null
            };
            return state.debugStatusItem;
        }
    });

    // While somebody holds F10 this comes thirty times in a second, and nothing but the place is different then.
    on('debug-state', ({ program, change }) => {
        if (!program || !['state', 'stop', 'resume', 'focus', 'end'].includes(change)) return;
        const step = change === 'resume' ? !!program.stepping : ['stop', 'focus'].includes(change) && !!state.debugStepped;
        if (change !== 'focus') state.debugStepped = change === 'resume' && step;
        if (!(change === 'resume' && step)) drawEditorState();
        if (step) return;
        renderDeckState();
        renderWindowMenus();
    });

    // What can be debugged depends on the file in front.
    ['file-open', 'editor-focus', 'projects', 'tools'].forEach(name => on(name, () => renderDeckState()));

    /* ---- Before it ends ---- */

    // A debugged program ends with its page. Closing, another workspace and a reload ask first, all in the one question of
    // closing.js.
    registerCloseGuard('debug', ({ closing }) => activeDebugPrograms().map(program => {
        const name = program.label;
        return {
            key: 'debug:' + program.id, value: true, icon: 'stop', title: tr('codeStudio.debugEndTitle', 'A program is being debugged'),
            message: closing ? tr('codeStudio.debugEndClose', '“{{name}}” is being debugged and ends when you close the window.', { name })
                : tr('codeStudio.debugEndTurn', '“{{name}}” is being debugged and ends with the change to the other workspace.', { name }),
            confirm: closing ? tr('codeStudio.auraCloseAnyway', 'End and close') : tr('codeStudio.terminalEnd', 'End and open'),
            line: tr('codeStudio.endsDebugged', 'Debugged program: {{name}}', { name })
        };
    }));
