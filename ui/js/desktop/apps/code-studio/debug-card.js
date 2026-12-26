    // What the Debug view says while there are no values: what can be debugged, that a program is being built or runs, how it has
    // ended and what makes sense next. Package D3. One card at the top, and above it the choice between two programs.
    //   mountDebugCard(host) -> { draw(program, sheet), tick(), focus() }     sheet: see debug-view.js
    //   runDebugNext(id, program, sheet)     carries out what debugActionText(id) says

    const DEBUG_BREAKPOINTS_NAMED = 3;

    function clockText(ms) {
        const seconds = Math.max(0, Math.floor(ms / 1000));
        return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    }

    // { tone, busy, title, text, note, since, actions: [{ id, label, icon, primary, disabled, reason, run }], hint, rows: [{ id, icon, label, run }] }
    // or null when the values say everything.
    function debugCardOf(program, sheet) {
        const { other } = roomFor(program) || {};
        if (other) return { busy: true, title: program.label, text: tr('codeStudio.debugWaitsForEnd', 'Waiting until {{name}} has ended', { name: other.label }), actions: [] };
        if (state.debugPreparing) {
            return { busy: true, title: state.debugPreparing.label, text: tr('codeStudio.debugPreparing', 'Getting ready…'), actions: [commandAction('debug-stop', tr('desktop.cancel', 'Cancel'))] };
        }
        const isOver = !!program && DEBUG_OVER.includes(program.state);
        const missing = !program || isOver ? debugMissingCard() : undefined;
        if (missing !== undefined) return missing;
        if (!program) return startCard();
        if (isOver) return endCard(program, sheet);
        return sheet.ready && program.stops > 0 ? null : liveCard(program);
    }

    function commandAction(id, label, more) {
        return { id, label, disabled: !commandAvailable(id), reason: knownReason(id), run: () => runCommand(id), ...more };
    }

    /* ---- Before the first one ---- */

    function hasBreakpoints() {
        const { files, functions } = debugStore();
        return functions.length > 0 || Object.values(files).some(items => items.length > 0);
    }

    function clickForBreakpoint() { return tr('codeStudio.debugClickLine', 'Click to the left of a line number. The program stops there.'); }

    function startCard() {
        const { kind, label, detail, adapter, reason, instead = null } = debugTarget();
        const start = adapter || debugLocked() || debugChoosing() ? commandAction('debug-start', tr('codeStudio.debugStart', 'Debug'), { icon: 'debug-start', primary: true })
            : commandAction('debug-pick', tr('codeStudio.debugPick', 'Choose what to debug…'), { icon: 'debug', primary: true });
        return {
            text: hasBreakpoints() ? '' : clickForBreakpoint(), note: instead ? debugMenuReason(instead) : reason, hint: debugLocked() || !adapter ? '' : detail && !detail.endsWith(label) ? `${label} · ${detail}` : detail || label,
            actions: [start], rows: startRows(label, !!adapter && kind !== 'entry')
        };
    }

    // What else could be meant. The open file only where the button does not mean it already.
    function startRows(taken, isFile) {
        const tab = activeTab();
        const file = isSourceTab(tab) && !isFile ? baseName(tab.path) : '';
        const test = commandAvailable('debug-test') && testAtCursor();
        const last = commandAvailable('debug-last') ? debugLastLabel() : '';
        return [
            { id: 'debug-current', icon: 'file', label: file && commandAvailable('debug-current') ? tr('codeStudio.debugCardFile', 'Current file: {{name}}', { name: file }) : '' },
            { id: 'debug-test', icon: 'test', label: test && test.tests ? tr('codeStudio.debugCardTest', 'Test at the cursor: {{name}}', { name: test.tests[0].name }) : '' },
            { id: 'debug-last', icon: 'history', label: last && last !== taken ? tr('codeStudio.debugCardLast', 'Last: {{name}}', { name: last }) : '' }
        ].filter(({ label }) => label).map(row => ({ ...row, run: () => runCommand(row.id) }));
    }

    /* ---- Until the first stop ---- */

    function liveCard(program) {
        const { state: now, label: title, startedAt } = program;
        const off = commandAction('debug-stop', tr('desktop.cancel', 'Cancel'));
        switch (now) {
            case 'building': return { busy: true, title, since: startedAt, actions: [off], text: tr('codeStudio.debugBuilding', 'Go is compiling the program for the debugger. The first time this takes longer.') };
            case 'ending': return { busy: true, title, text: tr('codeStudio.debugEnding', 'The program is ending'), actions: [] };
            case 'running': return runningCard(program);
            // It has stopped, and what it knows is a moment away.
            case 'paused': return { title, text: tr('codeStudio.debugPaused', 'Paused'), actions: [] };
            default: return { busy: true, title, since: startedAt, actions: [off], text: tr('codeStudio.debugStarting', 'The program is still starting') };
        }
    }

    function runningCard({ label: title, startedAt, pausing, can }) {
        const pause = { id: 'pause', icon: 'pause', label: tr('codeStudio.debugPause', 'Pause'), disabled: !can.pause || pausing, reason: pausing ? debugWaitText() : '', run: () => runCommand('debug-continue') };
        return {
            title, since: startedAt, text: pausing ? tr('codeStudio.debugWaitsForLine', 'Waiting for the next line') : tr('codeStudio.debugStateRunning', 'Running'), actions: [pause],
            note: hasBreakpoints() || pausing ? '' : tr('codeStudio.debugNoBreakpoint', 'No breakpoint is set. {{key}} pauses the program where it is.', { key: shortcutText('F5') })
        };
    }

    /* ---- Afterwards ---- */

    function endedWell({ end }) { return !!end && end.kind === 'exit' && !end.exitCode && !end.crashed; }

    // The code of a program that ends with an error that nothing catches.
    const DEBUG_DIED = { go: 2, python: 1, node: 1 };

    // The error of its last stop, when the program has ended with it. After one that it has caught it ends in another way.
    function lastError({ end, adapter }, sheet) {
        const crash = sheet && sheet.crash;
        return crash && (end.kind !== 'exit' || end.crashed || end.exitCode === DEBUG_DIED[adapter]) ? crash : null;
    }

    // In words, for the card, the status bar and whoever hears it. With an error of the program its last words.
    function debugOverText(program, sheet) {
        const { end, startedAt, endedAt } = program;
        if (!end) return '';
        const words = debugEndText(end);
        if (words) return words;
        const tests = debugTestsText(program);
        const error = lastError(program, sheet);
        if (tests && !error) return tests.text;
        const time = startedAt && endedAt ? runText(RUNS.duration(endedAt - startedAt, { coarse: true })) : '';
        const printed = sheet && (end.crashed || end.exitCode === DEBUG_DIED[program.adapter]) ? sheet.printed : '';
        const reason = error && error.text || printed;
        if (reason && end.kind === 'exit') return tr('codeStudio.debugCrashed', 'Crashed: {{reason}}', { reason });
        if (end.kind === 'exit' && end.exitCode) {
            return time ? tr('codeStudio.debugExitAfter', 'Ended with code {{code}}, after {{time}}', { code: end.exitCode, time }) : tr('codeStudio.debugExit', 'Ended with code {{code}}', { code: end.exitCode });
        }
        if (end.crashed) return tr('codeStudio.debugCrashedSomehow', 'Ended with an error that nothing has caught');
        if (end.kind === 'stopped') return time ? tr('codeStudio.debugStoppedAfter', 'Stopped after {{time}}', { time }) : tr('codeStudio.debugStopped', 'Stopped');
        return time ? tr('codeStudio.debugEndedAfter', 'Ended after {{time}}', { time }) : tr('codeStudio.debugEnded', 'Ended');
    }

    function endCard(program, sheet) {
        const { end, label: title, stops } = program;
        const through = endedWell(program) && !stops;
        const error = lastError(program, sheet);
        const tests = error ? null : debugTestsText(program);
        // Failed tests are red here as they are in the console and among the tests.
        const tone = !end ? '' : tests && tests.tone || (end.tone !== 'info' ? end.tone : end.exitCode === 0 ? 'success' : 'muted');
        const actions = (end ? end.next : []).flatMap(id => (id === 'programs' ? roomSteps(program) : debugNextStep(id, program, sheet) || []));
        if (error) actions.unshift({ id: 'place', label: tr('codeStudio.debugGoThere', 'Go to the line'), icon: 'arrow-right', run: () => revealFrame(error.frame, { focus: true }) });
        if (through) {
            actions.unshift({
                id: 'start', label: tr('codeStudio.debugStopAtStart', 'Stop at the start'), icon: 'debug-start', disabled: !canWrite(), reason: canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.'),
                run: () => debugAgain({ stopAtStart: true })
            });
        }
        // Which of the others has to go is for the user to say.
        if (actions.length && !actions[0].ends) actions[0].primary = true;
        return {
            tone, title, actions, rows: startRows(title, debugIsOfFile(program.entryKey, activeTab())), hint: '',
            text: through ? tr('codeStudio.debugRanThrough', 'The program ran through without stopping.') : debugOverText(program, sheet), note: through ? missedText(program) : ''
        };
    }

    // Why it may not have stopped: breakpoints that the debugger could not use.
    function missedText(program) {
        if (!hasBreakpoints()) return clickForBreakpoint();
        const { files, functions, muted } = debugStore();
        if (muted) return tr('codeStudio.debugAllMuted', 'All breakpoints are switched off.');
        const isDead = ({ id, enabled }) => { const mark = program.breakpoint(id); return enabled && (!mark || mark.state !== 'active'); };
        const dead = [
            ...Object.entries(files).filter(([path]) => BREAKPOINT_FILES[program.adapter].test(path)).flatMap(([path, items]) => items.filter(isDead).map(({ line }) => `${baseName(path)}:${line}`)),
            ...functions.filter(isDead).map(({ name }) => name)
        ];
        if (!dead.length) return tr('codeStudio.debugNoneReached', 'It has not come past a breakpoint.');
        const places = dead.slice(0, DEBUG_BREAKPOINTS_NAMED).join(', ') + (dead.length > DEBUG_BREAKPOINTS_NAMED ? ', …' : '');
        return dead.length === 1 ? tr('codeStudio.debugDeadOne', 'This breakpoint never became active: {{places}}', { places }) : tr('codeStudio.debugDead', 'These breakpoints never became active: {{places}}', { places });
    }

    /* ---- What makes sense next ---- */

    const debugEntryOf = program => projectRunEntries().find(entry => RUN_ENTRY_MODEL.entryKey(entry) === program.entryKey) || null;
    const debugFileOf = program => (program.entryKey.startsWith('file:') ? program.entryKey.slice(5) : '');

    // null when there is nothing behind it here.
    function debugNextStep(id, program, sheet) {
        const step = { id, label: debugActionText(id), icon: { again: 'restart', retry: 'restart', fix: 'ai-fix', problems: 'warning', run: 'play', reload: 'refresh', reconnect: 'refresh', workspace: 'play' }[id] || '', run: () => runDebugNext(id, program, sheet) };
        const locked = canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        const reasons = { again: locked, retry: locked, run: locked, entry: locked, fix: aiState('edit').reason || locked };
        const missing = {
            again: !program.can.restart, retry: !program.can.restart, entry: !canEditEntry(debugEntryOf(program)), run: !debugEntryOf(program) && !debugFileOf(program)
        };
        return missing[id] || !step.label ? null : { ...step, disabled: !!reasons[id], reason: reasons[id] || '' };
    }

    function runDebugNext(id, program, sheet) {
        const entry = debugEntryOf(program);
        switch (id) {
            case 'again':
            case 'retry': return program.restart();
            case 'problems': return openDebugProblem(program) || runCommand('panel-problems');
            case 'fix': return fixDebugged(program, sheet);
            case 'entry': return openRunEntryDialog(entry, { reason: debugEndText(program.end) });
            case 'run': return entry ? runEntry(entry) : openFilePreview(normalizeCodeStudioPath(debugFileOf(program)), () => runEntry(CURRENT_FILE_ENTRY));
            case 'workspace': return startContainer({ again: true });
            case 'reconnect': return workspaceReconnect();
            case 'sign-in': return openSignInPage();
            case 'reload': return location.reload();
            case 'install': return installDebugger(program);
            default: return undefined;
        }
    }

    /* ---- One program more than the server takes ---- */

    function roomSteps(program) {
        const reason = canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        return activeDebugPrograms().map(other => ({
            id: 'end:' + other.id, ends: true, icon: 'stop', label: tr('codeStudio.debugEndAndStart', 'End {{name}} and start this one', { name: debugProgramName(other, debugPrograms()) }),
            disabled: !!reason, reason, run: () => startInsteadOf(other, program)
        }));
    }

    function roomFor(program) {
        const { debugRoom: room } = state;
        return room && program && room.program === program ? room : null;
    }

    // The server counts the other one until it is really gone.
    function startInsteadOf(other, program) {
        state.debugRoom = { other, program };
        other.stop();
        startWhenThereIsRoom();
    }

    function startWhenThereIsRoom() {
        const { debugRoom: room } = state;
        if (!room || !DEBUG_OVER.includes(room.other.state)) return;
        state.debugRoom = null;
        // Something else may have been started meanwhile, and then this one is off the list.
        if (!debugPrograms().includes(room.program) || !DEBUG_OVER.includes(room.program.state)) return;
        chooseDebugProgram(room.program.id);
        room.program.restart();
    }

    on('debug-state', startWhenThereIsRoom);

    // Aura gets what the program has written, without what looks like a password. The user sees it before it goes out.
    function fixDebugged(program, { output }) {
        const { end, cwd, label: name } = program;
        const crash = output || (end && end.output) || '';
        return fixRun({ command: name, cwd, exitCode: end && Number.isInteger(end.exitCode) ? end.exitCode : undefined, output: DEBUG_VALUES.coverText(crash), secrets: secretsOfEntry(debugEntryOf(program)) });
    }

    /* ---- Drawing ---- */

    function mountDebugCard(host) {
        host.innerHTML = `<div class="cs-debug-programs" role="radiogroup" hidden></div>
            <div class="cs-debug-card" role="group" hidden>
                <div class="cs-debug-card-head"><span class="cs-loader"></span><span class="cs-dot"></span><strong></strong><time></time></div>
                <p class="cs-debug-card-text"></p>
                <p class="cs-debug-card-note"></p>
                <div class="cs-debug-card-actions"></div>
                <p class="cs-debug-card-hint"></p>
                <div class="cs-debug-card-rows"></div>
            </div>`;
        const [programs, box] = host.children;
        const part = name => box.querySelector('.cs-debug-card-' + name);
        programs.setAttribute('aria-label', tr('codeStudio.debugPrograms', 'Programs'));
        programs.addEventListener('keydown', bind(event => moveInToolbar(event, programs, '[role="radio"]', true)));
        box.setAttribute('aria-label', tr('codeStudio.debugShow', 'Debug'));
        let card = null;
        const tick = () => setText(part('head').querySelector('time'), card && card.since ? clockText(Date.now() - card.since) : '');
        const words = (name, text) => {
            const element = part(name);
            element.hidden = !text;
            setText(element, debugMark(text || ''));
        };
        return {
            tick,
            get card() { return card; },
            focus() {
                if (focusDebugMissing()) return true;
                const button = box.hidden ? null : box.querySelector('.cs-debug-card-actions button:not(:disabled), .cs-debug-card-rows button');
                if (button) button.focus();
                return !!button;
            },
            draw(program, sheet) {
                drawDebugPrograms(programs, program);
                placeDebugMissing(host);
                const had = box.contains(document.activeElement);
                card = debugCardOf(program, sheet);
                box.hidden = !card;
                if (!card) return;
                const { tone = '', busy = false, title = '', actions = [], rows = [] } = card;
                part('head').hidden = !title;
                part('head').querySelector('.cs-loader').hidden = !busy;
                part('head').querySelector('.cs-dot').hidden = busy || !tone;
                setAttribute(part('head').querySelector('.cs-dot'), 'data-cs-tone', tone || null);
                setText(part('head').querySelector('strong'), debugMark(title));
                setAttribute(part('head').querySelector('strong'), 'title', title);
                tick();
                words('text', card.text);
                words('note', card.note);
                words('hint', card.hint);
                part('actions').hidden = !actions.length;
                syncChildren(part('actions'), actions.map(action => ({ key: action.id, action })), createCardButton, updateCardButton);
                part('rows').hidden = !rows.length;
                syncChildren(part('rows'), rows.map(row => ({ key: row.id, action: row })), createCardRow, updateCardRow);
                // The button that was pressed may have gone with its reason.
                if (had && !box.contains(document.activeElement)) this.focus();
            }
        };
    }

    // The elements stay when another card comes, so what they do is looked up when they are pressed.
    function createCardButton() {
        const button = studioButton('cs-btn is-small', () => { if (button.getAttribute('aria-disabled') !== 'true') button.csRun(); });
        button.innerHTML = '<span class="cs-debug-card-icon"></span><span class="cs-debug-card-label"></span>';
        return button;
    }

    function updateCardButton(button, { action }) {
        const { icon = '', label, primary = false, disabled = false, reason = '' } = action;
        button.csRun = action.run;
        button.dataset.debugAction = action.id;
        button.classList.toggle('is-primary', primary);
        setIcon(button.firstElementChild, icon, 14);
        setText(button.lastElementChild, label);
        // It can be reached all the same: only then does it say why it does nothing.
        setAttribute(button, 'aria-disabled', disabled ? 'true' : null);
        setAttribute(button, 'title', reason || null);
    }

    function createCardRow() {
        const button = studioButton('cs-row', () => button.csRun());
        button.innerHTML = '<span class="cs-debug-card-icon"></span><span class="cs-row-label"></span>';
        return button;
    }

    function updateCardRow(button, { action }) {
        button.csRun = action.run;
        setIcon(button.firstElementChild, action.icon, 14);
        setText(button.lastElementChild, debugMark(action.label));
        setAttribute(button, 'title', debugMark(action.label));
    }

    /* ---- Two programs ---- */

    function debugStateText(program) {
        switch (program.state) {
            case 'paused': return tr('codeStudio.debugPaused', 'Paused');
            case 'running': return tr('codeStudio.debugStateRunning', 'Running');
            case 'ending': return tr('codeStudio.debugStateEnding', 'Ending');
            case 'failed': return tr('codeStudio.debugNeverRan', 'Not started');
            case 'ended':
            case 'lost': return tr('codeStudio.debugEnded', 'Ended');
            default: return tr('codeStudio.debugStateStarting', 'Starting');
        }
    }

    // Two programs are often called main.go. Then the folder says which one it is.
    function debugProgramName(program, programs) {
        const [name, folder] = debugFileOf(program).split('/').reverse();
        return folder && name && programs.some(other => other !== program && other.label === program.label) ? `${folder}/${name}` : program.label;
    }

    function drawDebugPrograms(host, chosen) {
        const programs = debugPrograms();
        host.hidden = programs.length < 2;
        syncChildren(host, host.hidden ? [] : programs.map(program => ({ key: program.id, program })), ({ program }) => {
            const row = studioButton('cs-row cs-debug-program', () => { chooseDebugProgram(program.id); });
            row.setAttribute('role', 'radio');
            row.innerHTML = '<span class="cs-dot"></span><span class="cs-row-label"></span><span class="cs-row-end"></span>';
            return row;
        }, (row, { program }) => {
            const isChosen = program === chosen;
            setAttribute(row, 'aria-checked', String(isChosen));
            row.classList.toggle('is-active', isChosen);
            row.tabIndex = isChosen ? 0 : -1;
            setAttribute(row.firstElementChild, 'data-cs-tone', { paused: 'warning', running: 'success' }[program.state] || (program.end && program.end.tone !== 'info' ? program.end.tone : null));
            setText(row.children[1], debugMark(debugProgramName(program, programs)));
            setAttribute(row, 'title', debugMark(debugFileOf(program) || program.label));
            setText(row.lastElementChild, debugStateText(program));
        });
    }
