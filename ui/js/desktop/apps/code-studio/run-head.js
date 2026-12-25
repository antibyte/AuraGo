    // The line above the output of a run: what was started, how long it has been running, its port and what can be done with it.
    // Its name stands in the list beside it, and how it ended below the output, so neither stands here as well.
    //   runCommandText(run)     the command as somebody would type it, also of a run that has only words (argv)
    //   runHeadMarkup(), wireRunHead(screen), drawRunHead(screen)   for run-screen.js
    //   runMenuItems(screen)    what the row in the list and "More" offer
    //   openRunOutput(run)      its output as a text of its own in the editor, to read, search and copy

    const RUN_HEAD_COMMAND = 400;   // signs that a line or a tooltip holds

    function runCommandText(run) {
        if (run.command) return String(run.command);
        return (run.argv || []).map(word => (/^[\w./@%+=:,-]+$/.test(word) ? word : RUNS.shellQuote(word))).join(' ');
    }

    function runHeadMarkup() {
        return `<div class="cs-run-head" role="toolbar" aria-label="${esc(tr('codeStudio.runHead', 'Started program'))}">
                <button type="button" class="cs-run-command" data-run-head="copy" tabindex="0"><bdi></bdi></button>
                <span class="cs-run-time" data-run-time></span>
                <button type="button" class="cs-run-port-open" data-run-head="port" tabindex="-1" hidden></button>
                <button type="button" class="cs-iconbtn is-small" data-run-head="again" tabindex="-1" hidden>${csIcon('restart', 14)}</button>
                <button type="button" class="cs-iconbtn is-small" data-run-head="stop" tabindex="-1" hidden>${csIcon('stop', 14)}</button>
                <button type="button" class="cs-iconbtn is-small" data-run-head="more" tabindex="-1" aria-haspopup="menu">${csIcon('more', 14)}</button>
            </div>`;
    }

    function wireRunHead(screen) {
        const head = screen.pane.querySelector('.cs-run-head');
        const now = () => findRun(screen.run && screen.run.id) || screen.run;
        const actions = {
            copy: () => copyTextToClipboard(runCommandText(now() || screen.spec)),
            port: () => openPort(portsOfRun(screen.run.id)[0], { target: 'preview' }),
            again: () => startAgain(now()),
            stop: () => stopStudioRun(now()),
            more: button => openMenu(button, () => runMenuItems(screen, { head: true }), { label: tr('codeStudio.runMore', 'More for this program'), placement: 'bottom-end' })
        };
        head.addEventListener('click', bind(event => {
            const button = event.target.closest('[data-run-head]');
            // Letters of the command that are being marked are no click. What is marked elsewhere, as in the editor, is none of this.
            const marked = document.getSelection();
            if (!button || button.disabled || (String(marked) && button.contains(marked.anchorNode))) return;
            actions[button.dataset.runHead](button);
        }));
        head.addEventListener('keydown', bind(event => moveInToolbar(event, head, '[data-run-head]')));
    }

    function drawRunHead(screen) {
        const head = screen.pane && screen.pane.querySelector('.cs-run-head');
        const run = screen.run ? findRun(screen.run.id) || screen.run : null;
        const source = run || screen.spec;
        if (!head || !source) return;
        const part = name => head.querySelector(`[data-run-head="${name}"]`);
        const command = RUNS.cleanLabel(runCommandText(source), RUN_HEAD_COMMAND);
        const copy = part('copy');
        setText(copy.firstChild, command);
        const place = run ? codeStudioDesktopPath(run.cwd) : source.dir;
        setAttribute(copy, 'title', [command, place && `${tr('codeStudio.runFolder', 'Folder')}: ${RUNS.cleanLabel(place, 200)}`, tr('codeStudio.runCopyHint', 'A click copies the command')].filter(Boolean).join('\n'));
        setAttribute(copy, 'aria-label', `${tr('codeStudio.runCopyCommand', 'Copy command')}: ${command}`);
        const active = RUNS.isActive(run);
        const took = active ? RUNS.lasted(run, runsNow()) : NaN;
        // Below the output stands how long it took, so the time is here only while it goes on.
        setText(head.querySelector('[data-run-time]'), active && !run.stopping && !runsTrouble() && !Number.isNaN(took) ? runText(RUNS.duration(took - took % 1000, {})) : '');
        drawRunWait(screen, run);
        const port = part('port');
        const number = active ? portsOfRun(run.id)[0] : 0;
        port.hidden = !number;
        setText(port, number ? ':' + number : '');
        const open = number ? tr('codeStudio.runOpenPort', 'Open port {{port}} in the preview', { port: number }) : '';
        setAttribute(port, 'title', open || null);
        setAttribute(port, 'aria-label', open || null);
        const [again, stop, more] = ['again', 'stop', 'more'].map(part);
        const label = run ? runName(run) : '';
        again.hidden = !active || !canStartAgain(run);
        again.disabled = !!(run && run.stopping);
        nameRunButton(again, tr('codeStudio.runRestartNamed', 'Restart: {{name}}', { name: label }));
        stop.hidden = !active;
        stop.disabled = !!(run && run.stopping);
        nameRunButton(stop, tr('codeStudio.stopNamed', 'Stop: {{name}}', { name: label }));
        more.disabled = !run;
        nameRunButton(more, tr('codeStudio.runMore', 'More for this program'));
        if (head.contains(document.activeElement) && document.activeElement.hidden) more.focus();
        keepOneTabStop(head, '[data-run-head]:not(:disabled)', '[tabindex="0"]');
    }

    // On the empty screen, so nothing moves for it and the first output takes its place. A broken connection has its own sentence.
    function drawRunWait(screen, run) {
        const { model } = screen.stream || {};
        const isSilent = run && model && model.phase === 'live' && !model.offset && !runsTrouble() && !portsOfRun(run.id).length;
        const words = isSilent ? quietRunWords(run) : null;
        screen.isWaiting = !!words;
        setText(screen.pane.querySelector('[data-run-wait]'), words ? words.title : '');
    }

    function nameRunButton(button, name) {
        setAttribute(button, 'title', name);
        setAttribute(button, 'aria-label', name);
    }

    // The seconds go on while somebody can see them.
    function tickRunHead() {
        clearTimeout(state.runHeadTimer);
        const screen = runScreens().find(other => other.id === state.activeTerminalItem);
        const run = screen && screen.run && findRun(screen.run.id);
        if (!RUNS.isActive(run) || !viewIsVisible('terminal')) return;
        if (!document.hidden) drawRunHead(screen);
        const rest = 1000 - (RUNS.lasted(run, runsNow()) % 1000 || 0);
        state.runHeadTimer = setTimeout(bindInstance(state, tickRunHead), rest + 20);
    }

    /* ---- What else can be done with it ---- */

    // head: the buttons beside "More" are there already.
    function runMenuItems(screen, { head = false } = {}) {
        const run = screen.run && findRun(screen.run.id);
        if (!run) return [];
        const again = id => doRunAction(id, findRun(run.id) || run);
        const entry = entryOfRun(run);
        const actions = head ? [] : runActions(run).filter(id => id !== 'entry');
        if (!head && RUNS.isActive(run) && !run.stopping && canStartAgain(run)) actions.push('restart');
        const ended = endedRuns();
        return [
            ...actions.map(id => ({ label: runActionText(id), icon: id.startsWith('stop') ? 'stop' : id === 'tools' ? 'info' : id === 'fix' ? 'ai-fix' : id === 'debug' ? 'debug-start' : id === 'reconnect' ? 'refresh' : 'restart', run: () => again(id === 'restart' ? 'again' : id) })),
            { type: 'separator' },
            { label: tr('codeStudio.terminalFind', 'Find in Terminal'), icon: 'search', shortcut: shortcutText('Ctrl+F'), hidden: !head, run: () => openTerminalFind() },
            { label: tr('codeStudio.runOutputTab', 'Open the output in a tab'), icon: 'file', hidden: !screen.term, run: () => openRunOutput(run) },
            { label: tr('codeStudio.runClearOutput', 'Clear the output'), icon: 'clear', hidden: !screen.term, run: () => { screen.term.clear(); } },
            { label: tr('codeStudio.runCopyCommand', 'Copy command'), icon: 'copy', run: () => copyTextToClipboard(runCommandText(run)) },
            { type: 'separator' },
            { label: entry && entry.kind !== 'own' ? tr('codeStudio.runAdaptEntry', 'Adapt launch entry…') : runActionText('entry'), icon: 'edit', hidden: !canWrite() || !canEditEntry(entry), run: () => openRunEntryDialog(entry) },
            { label: tr('codeStudio.runRemoveEnded', 'Remove what has ended'), icon: 'clear', hidden: ended.length < 2, run: () => removeEndedRuns() },
            { label: RUNS.isActive(run) ? tr('codeStudio.runStopRemove', 'Stop and remove') : tr('codeStudio.runRemove', 'Remove'), icon: 'close', shortcut: head ? '' : shortcutText('Delete'), run: () => closeRunRow(screen) }
        ];
    }

    // Not those that may still go on: their rows say what is left.
    function endedRuns() { return studioRuns().filter(run => !RUNS.isActive(run) && !RUNS.mayGoOn(run)); }

    async function removeEndedRuns() {
        await Promise.all(endedRuns().map(run => forgetRun(run.id).catch(() => { /* Then its row stays. */ })));
    }

    /* ---- The output in the editor ---- */

    // It is a text of this moment. What a program writes on goes on in the terminal.
    function openRunOutput(run) {
        const text = runOutput(run.id);
        if (!text) {
            flashStatus(tr('codeStudio.runNoOutput', '{{name}} has not written anything.', { name: runName(run) }), 4000);
            return;
        }
        openEditorKind('run-output', { key: run.id, path: '', name: runName(run), text });
    }

    registerEditorKind('run-output', {
        title: tab => tr('codeStudio.runOutputTitle', 'Output: {{name}}', { name: tab.name || '' }),
        icon: () => 'terminal',
        mount: mountRunOutput
    });

    function mountRunOutput(host, tab) {
        const cm = state.cmModule;
        const box = document.createElement('div');
        box.className = 'cs-run-output cs-editor';
        host.append(box);
        const label = tr('codeStudio.runOutputTitle', 'Output: {{name}}', { name: tab.name || '' });
        if (!cm) {
            const area = box.appendChild(document.createElement('textarea'));
            Object.assign(area, { readOnly: true, value: tab.text || '', className: 'cs-run-output-plain' });
            area.setAttribute('aria-label', label);
            return { focus: () => area.focus({ preventScroll: true }) };
        }
        const view = tab.textView = new cm.EditorView({
            parent: box, doc: tab.text || '', extensions: [
                cm.lineNumbers(), specialCharMarks(cm), cm.drawSelection(), cm.EditorState.readOnly.of(true), cm.EditorView.editable.of(false),
                cm.EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': label }), editorSettingsExtensions(cm), codeMirrorSchemeExtensions(cm), cm.keymap.of(cm.defaultKeymap)
            ]
        });
        if (tab.scrollTop) requestAnimationFrame(() => { view.scrollDOM.scrollTop = tab.scrollTop; });
        return {
            focus: () => view.contentDOM.focus({ preventScroll: true }),
            find: () => openFindWidget(false),
            dispose() {
                tab.scrollTop = view.scrollDOM.scrollTop;
                tab.textView = null;
                view.destroy();
            }
        };
    }
