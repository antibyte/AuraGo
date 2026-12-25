    // The screens of the runs. Each run is a row in the list of the terminal view, above the shells, with the output below it.
    // For the other parts:
    //   showRun(id, { focus })       brings the screen of a run to the front; focus: true puts the keyboard into it
    //   shownRun()                   the run on the screen, or null while a shell is there
    //   prepareRunScreen(name)       a row and an empty screen for a run that is about to start: { size(), take(run), discard() }.
    //                                size() is { cols, rows } for startRun(); take() before the list of runs knows it
    //   runOutput(id)                the text on the screen of a run, '' when it has none here
    // A run in the list has only a row. Its screen is made when somebody looks at it, and the server sends the output from the
    // beginning. The screens of runs that were started here stay connected, the others while they are shown.

    const RUN_SCREENS_MAX = 6;           // with 10,000 lines each
    const RUN_SCREEN_FULL = 4 << 20;     // bytes that wait to be drawn. More would only make the page slow,
    const RUN_SCREEN_EMPTY = 1 << 19;    // so the stream rests until this is left. What the server drops meanwhile is said.
    const RUN_COLS = 120;                // the size of a program nobody looks at
    const RUN_ROWS = 30;
    let runScreenIds = 0;

    // { id, run, name, row, term, fitAddon, pane, stream, waits, usedAt } of this window; run is null while it is about to start.
    function runScreens() { return state.runScreens || (state.runScreens = []); }

    function runScreenOf(id) { return runScreens().find(screen => screen.run && screen.run.id === id) || null; }

    function shownRun() {
        const screen = runScreens().find(other => other.id === state.activeTerminalItem);
        return screen && screen.run ? findRun(screen.run.id) : null;
    }

    function showRun(id, { focus = false } = {}) {
        const screen = runScreenOf(id);
        if (screen) showTerminalItem(screen.id, { focus });
    }

    function newRunScreen(run, name) {
        const instance = state;
        const screen = { id: `run:${++runScreenIds}`, run, name, waits: 0, rests: false, usedAt: 0, end: null, get status() { return screen.stream && screen.stream.isOpen() ? 'open' : 'closed'; } };
        runScreens().push(screen);
        screen.row = addTerminalItem({
            id: screen.id, order: -(run ? Date.parse(run.started_at) || 0 : runsNow()), sign: 'loading', label: name,
            mount: host => { screen.host = host; }, show: () => runScreenShown(screen), hide: () => runScreenHidden(screen), focus: () => { if (screen.term) screen.term.focus(); },
            fit: () => fitRunScreen(screen), term: () => screen.term, search: () => (screen.term ? { term: screen.term, host: screen.pane } : null),
            menu: () => runRowMenu(screen), close: () => closeRunRow(screen), closeLabel: tr('codeStudio.runRemove', 'Remove'),
            dispose() {
                closeRunScreen(screen);
                const screens = instance.runScreens;
                if (screens.includes(screen)) screens.splice(screens.indexOf(screen), 1);
            }
        });
        return screen;
    }

    // The rows are those of the list of runs, whoever started them.
    function syncRunRows() {
        const runs = studioRuns();
        runScreens().filter(screen => screen.run && !runs.some(run => run.id === screen.run.id)).forEach(screen => screen.row.remove());
        runs.slice().reverse().forEach(run => {
            const screen = runScreenOf(run.id) || newRunScreen(run, RUNS.cleanLabel(run.name));
            screen.run = run;
            drawRunRow(screen);
        });
    }

    function drawRunRow(screen) {
        const { run } = screen;
        const view = viewOfRun(run);
        const active = RUNS.isActive(run);
        const took = RUNS.lasted(run, runsNow());
        screen.row.update({
            label: RUNS.cleanLabel(run.name), sign: view.icon, tone: view.tone,
            trailing: active ? portsOfRun(run.id).slice(0, 1).map(port => ':' + port).join('') : Number.isNaN(took) ? '' : runText(RUNS.duration(took)),
            title: [RUNS.cleanLabel(run.name), RUNS.cleanLabel(run.command || (run.argv || []).join(' '), 200), runText(view.word)].filter(Boolean).join('\n'),
            closeLabel: active ? tr('codeStudio.runStopRemove', 'Stop and remove') : tr('codeStudio.runRemove', 'Remove')
        });
        drawRunNote(screen);
    }

    /* ---- The screen ---- */

    // Shown for the first time, or after its place was needed by others: the output comes from the beginning.
    function runScreenShown(screen) {
        screen.usedAt = performance.now();
        if (!screen.host) return;
        if (!screen.term) buildRunScreen(screen);
        if (screen.run) connectRunScreen(screen);
        const full = runScreens().filter(other => other.term && other.run).sort((a, b) => b.usedAt - a.usedAt);
        full.slice(RUN_SCREENS_MAX).forEach(closeRunScreen);
        fitRunScreen(screen);
        renderWindowMenus();
    }

    function runScreenHidden(screen) {
        if (screen.stream && !runIsOurs(screen.run.id)) screen.stream.park();
    }

    function buildRunScreen(screen) {
        if (!window.Terminal) return;
        const pane = screen.pane = document.createElement('div');
        pane.className = 'cs-terminal-pane cs-run-screen';
        pane.innerHTML = '<div class="cs-terminal-host"></div><div class="cs-terminal-note" data-run-note role="status" hidden></div>';
        screen.host.replaceChildren(pane);
        const term = screen.term = new window.Terminal(terminalOptions());
        if (window.FitAddon && window.FitAddon.FitAddon) {
            screen.fitAddon = new window.FitAddon.FitAddon();
            term.loadAddon(screen.fitAddon);
        }
        term.open(pane.firstElementChild);
        term.write('\x1b[?47l'); // see createTerminalScreen() in terminal.js
        wireTerminalInput(screen);
        term.registerLinkProvider(terminalLinkProvider(screen));
        const send = data => { if (screen.stream) screen.stream.send(data); };
        term.onData(bind(send));
        term.onBinary(bind(data => send(Uint8Array.from(data, char => char.charCodeAt(0)))));
        term.onResize(({ cols, rows }) => { if (screen.stream) screen.stream.resize(cols, rows); });
        measureTerminalFont(term);
        takeRunIntoScreen(screen);
    }

    // What depends on the run: a program without a terminal reads nothing from the keyboard and ends its lines with LF only.
    function takeRunIntoScreen(screen) {
        const { run, term } = screen;
        if (!run) return;
        screen.base = codeStudioDesktopPath(run.cwd);
        if (!term) return;
        term.options.convertEol = run.pty === false;
        term.options.disableStdin = run.pty === false;
        drawRunNote(screen);
    }

    function connectRunScreen(screen, size) {
        if (screen.stream) {
            screen.stream.again();
            return;
        }
        const { term, run } = screen;
        if (!term) return;
        screen.stream = openRunStream(run, {
            ...size,
            onBytes: bytes => writeRunBytes(screen, bytes),
            onGap: count => term.write(`\r\n\x1b[0;2m${runGapText(screen, count)}\x1b[0m\r\n`),
            onPhase: () => drawRunNote(screen),
            onExit: () => {
                term.options.cursorBlink = false;
                term.write('\x1b[?25l');
                drawRunNote(screen);
            }
        });
        if (!size) screen.stream.resize(term.cols, term.rows);
    }

    function runGapText(screen, count) {
        return screen.stream.model.offset === screen.stream.model.skipped ? tr('codeStudio.runGapStart', 'The beginning is missing. AuraGo keeps only the last 2 MB.')
            : tr('codeStudio.runGap', '{{size}} are missing here. AuraGo keeps only the last 2 MB.', { size: formatBytes(count) });
    }

    // A program can write faster than any screen draws. Then the stream rests, and the page stays as quick as before.
    function writeRunBytes(screen, bytes) {
        const { term, stream } = screen;
        notePortsIn(screen.run, bytes);
        screen.waits += bytes.length;
        if (screen.waits > RUN_SCREEN_FULL && !screen.rests) {
            screen.rests = true;
            stream.park();
        }
        term.write(bytes, () => {
            if (screen.term !== term) return;
            screen.waits -= bytes.length;
            if (!screen.rests || screen.waits > RUN_SCREEN_EMPTY) return;
            screen.rests = false;
            stream.again();
        });
    }

    // The run and its output stay on the server; only what this window holds of them goes.
    function closeRunScreen(screen) {
        if (screen.stream) screen.stream.close();
        if (screen.term) {
            if (state && state.terminalFind && state.terminalFind.term === screen.term) closeTerminalFind();
            screen.term.dispose();
            screen.pane.remove();
        }
        Object.assign(screen, { stream: null, term: null, fitAddon: null, pane: null, waits: 0, rests: false });
    }

    function fitRunScreen(screen) {
        const { fitAddon, term, pane } = screen;
        if (!fitAddon || !pane || !pane.offsetWidth) return;
        const size = fitAddon.proposeDimensions();
        if (!size || !(size.cols >= TERMINAL_MIN_COLS) || !(size.rows >= TERMINAL_MIN_ROWS)) return;
        if (size.cols !== term.cols || size.rows !== term.rows) term.resize(size.cols, size.rows);
    }

    // The row and the screen are there before the server has answered, and the program starts in its final size.
    function prepareRunScreen(name) {
        const instance = state;
        const screen = newRunScreen(null, name);
        showTerminalItem(screen.id);
        const size = () => (screen.pane && screen.pane.offsetWidth ? { cols: screen.term.cols, rows: screen.term.rows } : { cols: RUN_COLS, rows: RUN_ROWS });
        return {
            size,
            take(run) {
                const started = size();
                screen.run = run;
                takeRunIntoScreen(screen);
                if (screen.term) connectRunScreen(screen, started);
            },
            discard() { if (isLiveInstance(instance) && !screen.run) runWithInstance(instance, () => screen.row.remove()); }
        };
    }

    function runOutput(id) {
        const screen = runScreenOf(id);
        if (!screen || !screen.term) return '';
        const buffer = screen.term.buffer.normal;
        const lines = [];
        for (let y = 0; y < buffer.length; y += 1) {
            const line = buffer.getLine(y);
            const text = line.translateToString(!(buffer.getLine(y + 1) || {}).isWrapped);
            if (line.isWrapped && lines.length) lines[lines.length - 1] += text;
            else lines.push(text);
        }
        return lines.join('\n').trimEnd();
    }

    /* ---- What is said below it ---- */

    // How it ended and what can be done, or why there is no output at the moment. Nothing while it runs.
    function drawRunNote(screen) {
        const host = screen.pane && screen.pane.querySelector('[data-run-note]');
        const run = screen.run && findRun(screen.run.id);
        if (!host || !run) return;
        const view = viewOfRun(run);
        const quiet = ['running', 'stopping'].includes(view.state) && view.tone !== 'warning';
        const trouble = screen.stream && view.state !== 'unknown' ? runStreamText(screen.stream) : ''; // one reason is enough
        const text = quiet ? trouble : [runText(view.word), runText(view.detail), trouble].filter(Boolean).map(part => part.replace(/[\p{L}\p{N})]$/u, '$&.')).join(' ');
        const phase = screen.stream ? screen.stream.model.phase : '';
        const actions = [
            ...(phase === 'signed-out' ? [{ id: 'sign-in', label: tr('codeStudio.signIn', 'Sign in'), run: openSignInPage }] : []),
            ...(['waiting', 'signed-out', 'refused'].includes(phase) && canWrite() && trouble ? [{ id: 'connect', label: tr('codeStudio.terminalConnect', 'Connect'), run: () => screen.stream && screen.stream.again() }] : []),
            ...(quiet ? [] : runActions(run)).map(id => ({ id, label: runActionText(id), run: () => doRunAction(id, findRun(run.id) || run) }))
        ];
        const shown = JSON.stringify([text, view.tone, actions.map(action => action.label)]);
        if (host.dataset.shown === shown) return;
        const focused = host.contains(document.activeElement);
        host.dataset.shown = shown;
        host.hidden = !text;
        const icon = document.createElement('span');
        icon.className = 'cs-terminal-note-icon';
        icon.dataset.csTone = quiet ? 'warning' : view.tone || 'muted';
        icon.innerHTML = csIcon(quiet ? 'warning' : view.icon, 14);
        const words = document.createElement('span');
        words.className = 'cs-terminal-note-text';
        words.textContent = text;
        host.replaceChildren(icon, words, ...actions.map(action => {
            const button = studioButton('cs-btn is-small', action.run);
            button.dataset.runAction = action.id;
            button.textContent = action.label;
            return button;
        }));
        if (focused) (host.querySelector('button') || screen.term.textarea).focus();
        fitRunScreen(screen);
    }

    /* ---- The row ---- */

    function runRowMenu(screen) {
        const run = screen.run && findRun(screen.run.id);
        if (!run) return [];
        const command = run.command || (run.argv || []).join(' ');
        return [
            ...runActions(run).map(id => ({ label: runActionText(id), icon: id.startsWith('stop') ? 'stop' : 'restart', run: () => doRunAction(id, findRun(run.id) || run) })),
            { label: tr('codeStudio.runCopyCommand', 'Copy command'), icon: 'copy', run: () => { writeClipboardText(command).then(bind(copied => flashClipboard(copied))); } },
            { type: 'separator' },
            { label: RUNS.isActive(run) ? tr('codeStudio.runStopRemove', 'Stop and remove') : tr('codeStudio.runRemove', 'Remove'), icon: 'close', shortcut: shortcutText('Delete'), run: () => closeRunRow(screen) }
        ];
    }

    async function closeRunRow(screen) {
        const instance = state;
        const ask = requestsOf(instance);
        const run = screen.run && findRun(screen.run.id);
        if (!run) return;
        try {
            if (RUNS.isActive(run)) {
                const answer = await askChoice({
                    title: tr('codeStudio.runCloseTitle', 'Stop {{name}}?', { name: RUNS.cleanLabel(run.name) }), message: tr('codeStudio.runCloseText', 'The program is still running.'),
                    choices: [{ id: 'stop', kind: 'danger', label: tr('codeStudio.runStopRemove', 'Stop and remove') }]
                });
                if (answer !== 'stop') return;
                await ask(() => stopRun(run.id));
                const ended = await ask(() => runEnded(run.id));
                if (ended && RUNS.isActive(ended)) return; // It could not be stopped, and its row says so.
            }
            await ask(() => forgetRun(run.id));
        } catch (err) {
            if (err.code !== 'workspace_changed') runWithInstance(instance, () => showNotice({ text: tr('codeStudio.runNotRemoved', '{{name}} was not removed', { name: RUNS.cleanLabel(run.name) }), detail: codeText('run', err), tone: 'danger' }));
        }
    }

    /* ---- Coming and going ---- */

    // The window turns to another workspace. The programs of this one go on.
    function leaveRuns() {
        runScreens().slice().forEach(screen => screen.row.remove());
    }

    // After a reload the program that was started last is in front again, with what it has written.
    function returnToRun() {
        if (state.runReturned === state.workspaceVisit) return;
        state.runReturned = state.workspaceVisit;
        const run = activeRuns()[0];
        const screen = run && runScreenOf(run.id);
        if (screen && !activeTerminalItem() && !state.runStarting) chooseTerminalItem(screen.id);
    }

    on('ports', syncRunRows);
    on('runs', () => {
        const known = runBook().read;
        syncRunRows();
        if (known) returnToRun();
    });
