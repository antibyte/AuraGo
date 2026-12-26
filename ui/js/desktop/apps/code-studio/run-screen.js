    // The screens of the runs. Each run is a row in the list of the terminal view, above the shells, with the output below it.
    // For the other parts:
    //   showRun(id, { focus })       brings the screen of a run to the front; focus: true puts the keyboard into it
    //   shownRun()                   the run that is really on the screen: null for a shell, a closed dock or another view
    //   runName(run)                 its name, with a number while several of that name are in the list
    //   prepareRunScreen(spec)       a row and an empty screen for a run that is about to start: { size(), take(run), discard(),
    //                                waitForEnd(), waitForPackages(go) }. size() is { cols, rows } for startRun(); take() before
    //                                the list of runs knows it. waitForEnd() says that the one before is still ending.
    //                                waitForPackages() is true when the command needs packages that are missing: then the
    //                                screen offers to install them, and go() is called when they are there or not wanted
    //   putRunAside(id, why)         takes the row of a run away, takeRunBack(id, why) brings it back
    //   runOutput(id)                the text on the screen of a run, '' when it has none here
    //   wholeRunOutput(run)          resolves with that text once everything the run has written is in it, or with null
    //   showMissingInRun(run, what)  the same offer below the output of a run that has failed; what as for showMissing()
    //   setRunPlace(kind, place)     runs of this kind are shown elsewhere and have no row: { has(run), show(run, { focus }),
    //                                isQuiet(run) }. A quiet one was not asked for by hand, so nothing is said about it
    // A run in the list has only a row. Its screen is made when somebody looks at it, and the server sends the output from the
    // beginning. The screens of runs that were started here stay connected, the others while they are shown.

    const RUN_SCREENS_MAX = 6;           // with 10,000 lines each
    const RUN_SCREEN_FULL = 4 << 20;     // bytes that wait to be drawn. More would only make the page slow,
    const RUN_SCREEN_EMPTY = 1 << 19;    // so the stream rests until this is left. What the server drops meanwhile is said.
    const RUN_COLS = 120;                // the size of a program nobody looks at
    const RUN_ROWS = 30;
    const RUN_WAIT_SAID_MS = 500;
    const RUN_OUTPUT_WAIT_MS = 15000;
    let runScreenIds = 0;

    // { id, run, spec, number, row, term, fitAddon, pane, stream, waits, usedAt, before, missing } of this window. run is null
    // while it is about to start, then spec says what. before: a run something is left of. missing(): takes the offer away.
    function runScreens() { return state.runScreens || (state.runScreens = []); }

    function runScreenOf(id) { return runScreens().find(screen => screen.run && screen.run.id === id) || null; }

    function shownRun() {
        const screen = viewIsVisible('terminal') ? runScreens().find(other => other.id === state.activeTerminalItem) : null;
        return screen && screen.run ? findRun(screen.run.id) : null;
    }

    // Runs of the server that have no row here: 'user' has put one aside while it goes on, a new one waits for its end
    // ('replaced'), or it is being forgotten at this moment ('forgotten').
    function runsAside() { return state.runsAside || (state.runsAside = new Map()); }

    const runPlaces = new Map();

    function setRunPlace(kind, place) { runPlaces.set(kind, place); }

    function runPlaceOf(run) {
        const place = run ? runPlaces.get(run.kind) : null;
        return place && place.has(run) ? place : null;
    }

    function runIsQuiet(run) {
        const place = runPlaceOf(run);
        return !!place && place.isQuiet(run);
    }

    function showRun(id, { focus = false } = {}) {
        const place = runPlaceOf(findRun(id));
        if (place) {
            place.show(findRun(id), { focus });
            return;
        }
        if (runsAside().get(id) === 'user') {
            runsAside().delete(id);
            syncRunRows();
        }
        const screen = runScreenOf(id);
        if (screen) showTerminalItem(screen.id, { focus });
    }

    function runName(run) {
        const name = shownName(run.name);
        const screen = runScreenOf(run.id);
        return screen && runScreens().some(other => other !== screen && other.run && shownName(other.run.name) === name) ? `${name} (${formatNumber(screen.number)})` : name;
    }

    // Each keeps its number for as long as there are several of the name, so that nobody has to look which one it was.
    function numberRunScreens() {
        const taken = new Map();
        runScreens().filter(screen => screen.run).sort((a, b) => a.serial - b.serial).forEach(screen => {
            const name = shownName(screen.run.name);
            if (!taken.has(name)) taken.set(name, []);
            taken.get(name).push(screen);
        });
        taken.forEach(screens => {
            if (screens.length === 1) screens[0].number = 1;
            const used = new Set(screens.map(screen => screen.number));
            screens.filter(screen => !screen.number).forEach(screen => {
                for (screen.number = 1; used.has(screen.number);) screen.number += 1;
                used.add(screen.number);
            });
        });
    }

    function newRunScreen(run, spec = null) {
        const instance = state;
        const serial = ++runScreenIds;
        const screen = { id: `run:${serial}`, serial, run, spec, number: 0, waits: 0, rests: false, usedAt: 0, before: '', missing: null, get status() { return screen.stream && screen.stream.isOpen() ? 'open' : 'closed'; } };
        runScreens().push(screen);
        screen.row = addTerminalItem({
            id: screen.id, order: -(run ? Date.parse(run.started_at) || 0 : runsNow()), sign: 'loading', label: run ? shownName(run.name) : spec.name,
            mount: host => { screen.host = host; }, show: () => runScreenShown(screen), hide: () => runScreenHidden(screen), focus: () => { if (screen.term) screen.term.focus(); },
            fit: () => fitRunScreen(screen), term: () => screen.term, search: () => (screen.term ? { term: screen.term, host: screen.pane } : null),
            menu: () => runMenuItems(screen), close: () => closeRunRow(screen), closeLabel: tr('codeStudio.runRemove', 'Remove'),
            dispose() {
                closeRunOffer(screen);
                closeRunScreen(screen);
                const screens = instance.runScreens;
                if (screens.includes(screen)) screens.splice(screens.indexOf(screen), 1);
            }
        });
        return screen;
    }

    // The rows are those of the list of runs, whoever started them. One that was put aside comes back when it has failed.
    function syncRunRows() {
        const runs = studioRuns();
        const aside = runsAside();
        aside.forEach((why, id) => {
            const run = findRun(id);
            if (!run || (why === 'user' && !RUNS.isActive(run) && ['failed', 'lost'].includes(viewOfRun(run).state))) aside.delete(id);
        });
        const shown = runs.filter(run => !aside.has(run.id) && !runPlaceOf(run));
        runScreens().filter(screen => screen.run && !shown.some(run => run.id === screen.run.id)).forEach(screen => screen.row.remove());
        const screens = shown.slice().reverse().map(run => Object.assign(runScreenOf(run.id) || newRunScreen(run), { run }));
        numberRunScreens();
        screens.forEach(drawRunRow);
        tickRunHead();
    }

    function drawRunRow(screen) {
        const { run } = screen;
        const view = viewOfRun(run);
        const active = RUNS.isActive(run);
        const took = RUNS.lasted(run, runsNow());
        const label = runName(run);
        screen.row.update({
            label, sign: view.icon, tone: view.tone,
            trailing: active ? portsOfRun(run.id).slice(0, 1).map(port => ':' + port).join('') : Number.isNaN(took) ? '' : runText(RUNS.duration(took)),
            title: [label, RUNS.cleanLabel(runCommandText(run), 200), runText(view.word)].filter(Boolean).join('\n'),
            closeLabel: active ? tr('codeStudio.runCloseRow', 'Close…') : tr('codeStudio.runRemove', 'Remove')
        });
        drawRunHead(screen);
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
        drawRunHead(screen);
        tickRunHead();
        fitRunScreen(screen);
        lookedAtRun();
        renderWindowMenus();
        renderDeckState(); // Which run is on the screen decides about Stop.
    }

    function runScreenHidden(screen) {
        clearTimeout(state.runHeadTimer);
        renderDeckState();
        if (screen.stream && !runIsOurs(screen.run.id)) screen.stream.park();
    }

    function buildRunScreen(screen) {
        if (!window.Terminal) return;
        const pane = screen.pane = document.createElement('div');
        pane.className = 'cs-terminal-pane cs-run-screen';
        pane.innerHTML = runHeadMarkup() + '<div class="cs-terminal-host"></div><div class="cs-terminal-note" data-run-note role="status" hidden></div><p class="cs-run-wait" data-run-wait role="status"></p>';
        screen.host.replaceChildren(pane);
        const term = screen.term = new window.Terminal(terminalOptions());
        if (window.FitAddon && window.FitAddon.FitAddon) {
            screen.fitAddon = new window.FitAddon.FitAddon();
            term.loadAddon(screen.fitAddon);
        }
        wireRunHead(screen);
        drawRunHead(screen);
        term.open(pane.querySelector('.cs-terminal-host'));
        term.write('\x1b[?47l'); // see createTerminalScreen() in terminal.js
        wireTerminalInput(screen);
        term.registerLinkProvider(terminalLinkProvider(screen));
        const send = data => {
            const { stream, run } = screen;
            if (!stream || stream.send(data) || run.pty === false || !RUNS.isActive(findRun(run.id))) return;
            // Nothing is kept for later: a program that waits for "y" would get it at another question.
            flashStatus(tr('codeStudio.runInputLost', 'There is no connection to {{name}} at the moment. What you type does not arrive.', { name: runName(run) }), 4000);
        };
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
        drawRunHead(screen);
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
                // Behind everything that still waits to be drawn: now the text on the screen is all there is.
                term.write('\x1b[?25l', bind(() => {
                    if (screen.term !== term) return;
                    screen.complete = true;
                    runOutputIsComplete(screen.run.id);
                }));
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
        if (screen.isWaiting) drawRunHead(screen);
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
        Object.assign(screen, { stream: null, term: null, fitAddon: null, pane: null, waits: 0, rests: false, complete: false });
    }

    function fitRunScreen(screen) {
        const { fitAddon, term, pane } = screen;
        if (!fitAddon || !pane || !pane.offsetWidth) return;
        const size = fitAddon.proposeDimensions();
        if (!size || !(size.cols >= TERMINAL_MIN_COLS) || !(size.rows >= TERMINAL_MIN_ROWS)) return;
        if (size.cols !== term.cols || size.rows !== term.rows) term.resize(size.cols, size.rows);
    }

    // The row and the screen are there before the server has answered, and the program starts in its final size.
    function prepareRunScreen(spec) {
        const instance = state;
        // Whoever starts it once more does not want the offer of before as well.
        runScreens().filter(other => !other.run && other.missing && spec.entry && other.spec.entry === spec.entry).forEach(other => other.row.remove());
        const screen = newRunScreen(null, spec);
        showTerminalItem(screen.id);
        const size = () => (screen.pane && screen.pane.offsetWidth ? { cols: screen.term.cols, rows: screen.term.rows } : { cols: RUN_COLS, rows: RUN_ROWS });
        let slow = 0;
        return {
            size,
            // Most programs are gone at once. Only an end that takes its time is worth a sentence.
            waitForEnd() {
                slow = setTimeout(bindInstance(instance, () => {
                    if (screen.run || !screen.pane) return;
                    fillRunNote(screen, { icon: 'loading', text: tr('codeStudio.runWaitsForEnd', 'The last start is still being stopped…') });
                }), RUN_WAIT_SAID_MS);
            },
            take(run) {
                clearTimeout(slow);
                const early = runScreenOf(run.id); // The news of it was faster than the answer.
                if (early && early !== screen) early.row.remove();
                const started = size();
                const before = studioRuns().find(old => RUNS.mayGoOn(old) && !runRestsSeen().has(old.id) && RUNS.sameEntry(old, run.entry));
                Object.assign(screen, { run, before: before ? before.id : '' });
                takeRunIntoScreen(screen);
                if (screen.term) connectRunScreen(screen, started);
            },
            discard() {
                clearTimeout(slow);
                if (isLiveInstance(instance) && !screen.run) runWithInstance(instance, () => screen.row.remove());
            },
            waitForPackages(go) {
                const project = projectOfPath(projectPath(spec.dir, 'x'));
                const packages = canSetUpTools() ? TOOLS_MODEL.missingPackages(project, commandOf(spec)) : '';
                if (!packages || goesWithoutPackages(spec, project)) return false;
                screen.row.update({ sign: 'warning', tone: 'warning', closeLabel: tr('codeStudio.runRemove', 'Remove') });
                offerInRunScreen(screen, { packages, project }, ({ without }) => {
                    screen.row.remove();
                    if (without) rememberWithoutPackages(spec, project);
                    go();
                });
                return true;
            }
        };
    }

    /* ---- What is missing: the bar of missing-bar.js in the place of the sentence below the output ---- */

    // The view of the tools comes with the same part as the bar.
    function canSetUpTools() { return editorKindTable.has('tools'); }

    function showMissingInRun(run, what) {
        showRun(run.id);
        const screen = runScreenOf(run.id);
        if (screen && screen.pane) offerInRunScreen(screen, what, () => startAgain(findRun(run.id) || run));
    }

    function offerInRunScreen(screen, what, go) {
        const instance = state;
        closeRunOffer(screen);
        const note = screen.pane.querySelector('[data-run-note]');
        const slot = document.createElement('div');
        slot.className = 'cs-run-offer';
        slot.toggleAttribute('data-before-start', !screen.run);
        note.replaceChildren(slot);
        note.hidden = false;
        delete note.dataset.shown;
        let away = () => {};
        // The user can close the bar. Then the sentence that stood here before comes back.
        const watcher = new MutationObserver(bindInstance(instance, () => {
            if (slot.childNodes.length) return fitRunScreen(screen);
            closeRunOffer(screen);
            return screen.run ? drawRunNote(screen) : screen.row.remove();
        }));
        screen.missing = () => {
            screen.missing = null;
            watcher.disconnect();
            away();
            slot.remove();
        };
        away = showMissing(slot, { ...what, then: bindInstance(instance, how => {
            if (!screen.missing) return;
            closeRunOffer(screen);
            go(how);
        }) });
        watcher.observe(slot, { childList: true });
        fitRunScreen(screen);
    }

    function closeRunOffer(screen) { if (screen.missing) screen.missing(); }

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

    // The end of a run is known before its last words are drawn, and a row nobody has looked at has no text at all yet.
    async function wholeRunOutput(run) {
        const instance = state;
        const here = sameWorkspace(instance);
        const screen = runScreenOf(run.id);
        if (!screen) return null;
        if (!screen.complete) showRun(run.id); // Only what is looked at is sure to be connected.
        const slow = setTimeout(bind(() => flashStatus(tr('codeStudio.runOutputReading', 'The output is still being read…'), 4000)), RUN_WAIT_SAID_MS);
        const cut = () => !instance.runScreens.includes(screen) || !!screen.stream && ['signed-out', 'refused'].includes(screen.stream.model.phase);
        for (let left = RUN_OUTPUT_WAIT_MS; left > 0 && here() && !screen.complete && !cut(); left -= 40) await new Promise(resolve => setTimeout(resolve, 40));
        clearTimeout(slow);
        return here() && screen.complete ? runWithInstance(instance, () => runOutput(run.id)) : null;
    }

    /* ---- What is said below it ---- */

    // How it ended and what can be done, or why there is no output at the moment. Nothing while it runs.
    function drawRunNote(screen) {
        const host = screen.pane && screen.pane.querySelector('[data-run-note]');
        const run = screen.run && findRun(screen.run.id);
        if (!host || !run || screen.missing) return;
        const view = viewOfRun(run);
        const quiet = ['running', 'stopping'].includes(view.state) && view.tone !== 'warning';
        const trouble = screen.stream && view.state !== 'unknown' ? runStreamText(screen.stream) : ''; // one reason is enough
        const before = quiet && !trouble && screen.before ? findRun(screen.before) : null;
        const rest = RUNS.mayGoOn(before) ? before : null;
        const held = state.runHeld === run.id ? tr('codeStudio.runHeld', 'Not started again') : '';
        const said = quiet ? [trouble || (rest ? tr('codeStudio.runLeftBefore', 'Something of the last start is still there') : ''), rest ? runText(viewOfRun(rest).detail) : ''] : [held, runText(view.word), runText(view.detail), trouble];
        const text = said.filter(Boolean).map(part => part.replace(/[\p{L}\p{N})]$/u, '$&.')).join(' ');
        const phase = screen.stream ? screen.stream.model.phase : '';
        const actions = [
            ...(phase === 'signed-out' ? [{ id: 'sign-in', label: tr('codeStudio.signIn', 'Sign in'), run: openSignInPage }] : []),
            ...(['waiting', 'signed-out', 'refused'].includes(phase) && canWrite() && trouble ? [{ id: 'connect', label: tr('codeStudio.terminalConnect', 'Connect'), run: () => screen.stream && screen.stream.again() }] : []),
            ...(quiet ? [] : runActions(run)).map(id => ({ id, label: runActionText(id), run: () => doRunAction(id, findRun(run.id) || run) })),
            // It cannot be ended, so starting it "again" would wait for ever.
            ...(view.actions.includes('stop-again') && canStartAgain(run) ? [{ id: 'beside', label: tr('codeStudio.runBeside', 'Start another one'), run: () => startAgain(findRun(run.id) || run, { beside: true }) }] : []),
            ...(rest ? [{ id: 'dismiss', label: tr('codeStudio.runGotIt', 'Got it'), run: () => { screen.before = ''; drawRunNote(screen); } }] : [])
        ];
        fillRunNote(screen, { text, tone: quiet ? 'warning' : view.tone, icon: quiet ? 'warning' : view.icon, actions });
    }

    function fillRunNote(screen, { text, tone = '', icon: sign, actions = [] }) {
        const host = screen.pane.querySelector('[data-run-note]');
        const shown = JSON.stringify([text, tone, actions.map(action => action.label)]);
        if (host.dataset.shown === shown) return;
        const focused = host.contains(document.activeElement);
        host.dataset.shown = shown;
        host.hidden = !text;
        host.toggleAttribute('data-is-long', text.length > 60);
        const icon = document.createElement('span');
        icon.className = 'cs-terminal-note-icon';
        icon.dataset.csTone = tone || 'muted';
        icon.innerHTML = sign === 'loading' ? '<span class="cs-loader"></span>' : csIcon(sign, 14);
        const words = document.createElement('span');
        words.className = 'cs-terminal-note-text';
        words.textContent = text;
        // The buttons stay together when they get a row of their own.
        const acts = document.createElement('span');
        acts.className = 'cs-terminal-note-acts';
        acts.append(...actions.map(action => {
            const button = studioButton(`cs-btn is-small${action.id === 'fix' ? ' is-ai' : ''}`, action.run);
            button.dataset.runAction = action.id;
            button.textContent = action.label;
            return button;
        }));
        host.replaceChildren(icon, words, ...(actions.length ? [acts] : []));
        if (focused) (host.querySelector('button') || screen.term.textarea).focus({ preventScroll: true });
        fitRunScreen(screen);
    }

    /* ---- The row ---- */

    async function closeRunRow(screen) {
        const instance = state;
        const ask = requestsOf(instance);
        const run = screen.run && findRun(screen.run.id);
        if (!run) {
            if (screen.missing) screen.row.remove();
            return;
        }
        try {
            if (RUNS.isActive(run)) {
                const answer = await askForRun(() => askChoice({
                    title: tr('codeStudio.runCloseTitle', 'Stop {{name}}?', { name: runName(run) }), message: tr('codeStudio.runCloseTextMenu', 'The program is still running. If it goes on, you find it beside the run button at the top.'),
                    choices: [{ id: 'stop', kind: 'danger', icon: 'stop', label: runActionText('stop') }, { id: 'aside', label: tr('codeStudio.runGoesOn', 'Keep running') }]
                }));
                if (answer === 'aside') runWithInstance(instance, () => putRunAside(run.id));
                if (answer !== 'stop' || !ask.here()) return;
                const now = runWithInstance(instance, () => findRun(run.id));
                if (now && RUNS.isActive(now)) {
                    if (!now.stopping) await ask(() => stopRun(run.id));
                    const ended = await ask(() => runEnded(run.id));
                    if (RUNS.isActive(ended) || RUNS.mayGoOn(ended)) return; // Its row says what is left.
                }
            }
            await ask(() => forgetRun(run.id));
        } catch (err) {
            if (err.code !== 'workspace_changed') runWithInstance(instance, () => showNotice({ text: tr('codeStudio.runNotRemoved', '{{name}} was not removed', { name: shownName(run.name) }), detail: codeText('run', err), tone: 'danger' }));
        }
    }

    function putRunAside(id, why = 'user') {
        if (why === 'user' && !RUNS.isActive(findRun(id))) return;
        runsAside().set(id, why);
        syncRunRows();
    }

    function takeRunBack(id, why) {
        if (runsAside().get(id) === why && runsAside().delete(id)) syncRunRows();
    }

    /* ---- Coming and going ---- */

    // The window turns to another workspace. The programs of this one go on.
    function leaveRuns() {
        rememberRunsLeft();
        runScreens().slice().forEach(screen => screen.row.remove());
    }

    // After a reload the program that was started last is in front again, with what it has written.
    function returnToRun() {
        if (state.runReturned === state.workspaceVisit) return;
        state.runReturned = state.workspaceVisit;
        const run = activeRuns().find(other => !runsAside().has(other.id) && !runPlaceOf(other));
        const screen = run && runScreenOf(run.id);
        if (screen && !activeTerminalItem() && !state.runStarting) chooseTerminalItem(screen.id);
    }

    on('ports', syncRunRows);
    on('ai', ({ kind }) => { if (kind === 'state') runScreens().forEach(drawRunNote); }); // "Fix with Aura" comes and goes with her
    on('runs', () => {
        const known = runBook().read;
        syncRunRows();
        if (known) returnToRun();
    });
