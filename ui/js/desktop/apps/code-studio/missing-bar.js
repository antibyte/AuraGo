    // The bar that says which tool or packages are missing and sets them up after a click.
    //   showMissing(host, { tool, packages, project, then, close })   tool: a name of GET /tools; packages: 'node' or 'python',
    //       see missingPackages() in tools-model.js; then({ without }) goes on with what the user wanted once it is there, or
    //       without it, when the user wants it anyway; close: false is
    //       for a place that shows the bar as long as something is missing. host is emptied first. Returns the function that
    //       takes the bar away
    //   setUpTool(tool, project)   starts the installation toolRemedy() names, or finds the one that runs. Resolves with the run or null
    // An installation is a run of the kind "task": it has a row and an output, belongs to the workspace and goes on when the bar
    // is closed. then() is called only by the bar in which the user has pressed the button, while it is still there. What another
    // window has installed changes the bar, but starts nothing.

    function toolOfPackages(packages) { return packages + '-packages'; }

    function setupLabel(tool) {
        if (tool.endsWith('-packages')) return tr('codeStudio.missingInstallPackages', 'Install packages');
        return tr('codeStudio.missingSetUp', 'Set up {{name}}', { name: TOOLS_MODEL.TOOLS[tool] || tool });
    }

    // One installation in one folder is one entry, whoever starts it.
    function setupKey({ dir, tool }) { return RUN_ENTRY_MODEL.entryKey({ dir, id: 'setup:' + tool }); }

    function runningSetup(remedy) { return activeRuns().find(run => !run.stopping && run.kind === 'task' && RUNS.sameEntry(run, setupKey(remedy))) || null; }

    async function setUpTool(tool, project) {
        const remedy = toolRemedy(tool, { project });
        if (remedy.action !== 'install' || !canWrite()) return null;
        const running = runningSetup(remedy);
        if (running) {
            showRun(running.id);
            return running;
        }
        const projects = studioProjects();
        const what = remedy.words ? runText(remedy.words.button) : setupLabel(remedy.tool);
        const name = projects.length > 1 && project && remedy.dir ? `${shownName(PROJECTS.projectLabel(project, projects), 30)} · ${what}` : what;
        return onceOnTheWay(setupKey(remedy), () => launchRun({ name, kind: 'task', command: remedy.command, dir: remedy.dir, entry: setupKey(remedy) }));
    }

    /* ---- One bar ---- */

    function showMissing(host, { tool = '', packages = '', project = null, then: goOn = null, close = true }) {
        const instance = state;
        const element = document.createElement('div');
        element.className = 'cs-missing';
        element.innerHTML = `<span class="cs-missing-sign" aria-hidden="true"></span>
            <div class="cs-missing-body"><p class="cs-missing-text" role="status"></p><p class="cs-missing-note"></p><pre class="cs-missing-command" tabindex="0" dir="ltr"></pre><p class="cs-missing-where"></p></div>
            <div class="cs-missing-actions"></div>`;
        const bar = {
            instance, host, element, goOn, packages, project, tool: packages ? toolOfPackages(packages) : tool, ask: requestsOf(instance),
            phase: 'offer',   // 'offer', 'starting', 'running', 'checking', 'failed', 'stopped' or 'there'
            wanted: false,    // the button was pressed here
            run: null,        // the installation, also after its end
            hint: '',         // what the last check has found
            height: 0
        };
        bar.before = isStillMissing(bar);
        const command = element.querySelector('.cs-missing-command');
        setAttribute(command, 'aria-label', tr('codeStudio.missingCommand', 'Command'));
        if (close) {
            const cross = studioButton('cs-iconbtn is-small cs-missing-close', () => takeMissingAway(bar));
            cross.innerHTML = csIcon('close', 14);
            cross.title = tr('desktop.close', 'Close');
            cross.setAttribute('aria-label', cross.title);
            element.append(cross);
        }
        bar.policy = bindInstance(instance, () => drawMissing(bar));
        document.addEventListener('aurago:desktop-policy', bar.policy);
        bar.unregister = registerDisposer(() => takeMissingAway(bar));
        (instance.missingBars = instance.missingBars || new Set()).add(bar);
        host.replaceChildren(element);
        updateMissing(bar);
        return () => takeMissingAway(bar);
    }

    function missingIsOpen(bar) { return bar.instance.missingBars.has(bar) && bar.ask.here(); }

    function takeMissingAway(bar) {
        if (!bar.instance.missingBars.delete(bar)) return;
        document.removeEventListener('aurago:desktop-policy', bar.policy);
        bar.unregister();
        if (bar.element.parentNode === bar.host) bar.host.replaceChildren();
    }

    // Projects are read anew all the time, and only the newest one knows what has been installed.
    function projectOfMissing(bar) { return bar.project && studioProjects().find(project => project.dir === bar.project.dir) || bar.project; }

    // Whether pytest is in the environment of a project says no list, only the installation itself.
    function isStillMissing(bar) {
        if (bar.packages) return TOOLS_MODEL.lacksPackages(projectOfMissing(bar), bar.packages);
        return bar.tool === 'pytest' || hasTool(bar.tool) !== true;
    }

    /* ---- What happens ---- */

    // Something has changed in the workspace: here, in another window or by itself.
    function updateMissing(bar) {
        if (!missingIsOpen(bar)) return takeMissingAway(bar);
        const remedy = remedyOfMissing(bar);
        const running = remedy.action === 'install' && bar.phase !== 'checking' ? runningSetup(remedy) : null;
        if (running && !(bar.phase === 'running' && bar.run.id === running.id)) followSetup(bar, running);
        else if (['offer', 'failed', 'stopped'].includes(bar.phase) && bar.before && !isStillMissing(bar)) setupIsDone(bar);
        return drawMissing(bar);
    }

    function remedyOfMissing(bar) { return toolRemedy(bar.tool, { project: projectOfMissing(bar) }); }

    async function startMissing(bar) {
        Object.assign(bar, { wanted: true, phase: 'starting', hint: '' });
        drawMissing(bar);
        const remedy = remedyOfMissing(bar);
        const elsewhere = runsOnTheirWay.has(`${state.workspaceId}|${setupKey(remedy)}`);
        const run = await setUpTool(remedy.tool, projectOfMissing(bar));
        if (!missingIsOpen(bar) || bar.phase !== 'starting') return;
        // Without a run it was refused, which has been said by then, or another window has just begun and the list will tell.
        if (run) runWithInstance(bar.instance, () => followSetup(bar, run));
        else Object.assign(bar, { phase: 'offer', wanted: elsewhere });
        runWithInstance(bar.instance, () => drawMissing(bar));
    }

    async function followSetup(bar, run) {
        const remedy = remedyOfMissing(bar);
        Object.assign(bar, { phase: 'running', run });
        const ended = await bar.ask(() => runEnded(run.id)).catch(() => null);
        const mine = () => missingIsOpen(bar) && bar.run.id === run.id;
        if (!mine()) return;
        bar.run = ended || run;
        const done = ended && ended.state === 'exited' && ended.exit_code === 0;
        bar.phase = done ? 'checking' : runWithInstance(bar.instance, () => viewOfRun(bar.run).state) === 'stopped' ? 'stopped' : 'failed';
        if (!done) bar.wanted = false; // Whoever installs it later has something else in mind.
        runWithInstance(bar.instance, () => drawMissing(bar));
        if (!done) return;
        // Whoever goes on reads the new state of the project, not the one from before the installation.
        const { packages, tool } = bar;
        await bar.ask(() => (packages || bar.project && tool === 'pytest' ? refreshProjects({ wait: true }) : checkTools())).catch(() => {});
        if (!mine()) return;
        runWithInstance(bar.instance, () => (!packages && tool !== 'pytest' && hasTool(tool) === false ? offerNextRemedy(bar, remedy) : setupIsDone(bar)));
    }

    // It went through, and the tool is not there: that was only the first step, or it did not help.
    function offerNextRemedy(bar, before) {
        const same = remedyOfMissing(bar).command === before.command;
        Object.assign(bar, { phase: 'offer', wanted: false, hint: same ? tr('codeStudio.missingStill', '{{name}} is still not there.', { name: TOOLS_MODEL.TOOLS[bar.tool] || bar.tool }) : '' });
        drawMissing(bar);
    }

    function setupIsDone(bar) {
        if (bar.goOn && !bar.wanted) {
            bar.phase = 'there';
            drawMissing(bar);
        } else goOnWithWish(bar);
    }

    // The bar is gone before the wish goes on, because that may draw something else in its place.
    function goOnWithWish(bar, without = false) {
        const { goOn } = bar;
        const open = missingIsOpen(bar);
        takeMissingAway(bar);
        if (open && goOn) goOn({ without });
    }

    // For what the user installs somewhere else.
    async function checkMissing(bar) {
        const { tool } = remedyOfMissing(bar); // For packages it is the program that would install them.
        Object.assign(bar, { wanted: true, phase: 'checking', hint: '' });
        drawMissing(bar);
        const err = await bar.ask(() => checkTools()).then(() => null, reason => reason);
        if (!missingIsOpen(bar)) return;
        runWithInstance(bar.instance, () => {
            const there = !err && hasTool(tool) === true;
            if (there && tool === bar.tool) return setupIsDone(bar);
            Object.assign(bar, { wanted: false, phase: 'offer', hint: err ? codeText('run', err) : there ? '' : tr('codeStudio.missingStill', '{{name}} is still not there.', { name: TOOLS_MODEL.TOOLS[tool] || tool }) });
            return drawMissing(bar);
        });
    }

    /* ---- What it says ---- */

    function missingView(bar) {
        const remedy = remedyOfMissing(bar);
        const text = runText(remedy.text);
        const locked = canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        const output = bar.run && findRun(bar.run.id) ? [{ id: 'output', label: tr('codeStudio.missingOutput', 'Show output'), icon: 'terminal', run: () => showRun(bar.run.id) }] : [];
        // Without its packages a program may still do what the user wants to see. Without its tool it does not start at all.
        const anyway = bar.packages && bar.goOn ? [{ id: 'anyway', label: tr('codeStudio.missingAnyway', 'Start anyway'), run: () => goOnWithWish(bar, true), locked }] : [];
        const words = remedy.words || {};
        const install = again => ({ id: 'install', label: again ? tr('codeStudio.tryAgain', 'Try again') : runText(words.button) || setupLabel(remedy.tool), primary: true, run: () => startMissing(bar), locked });
        const command = remedy.action === 'install' ? { command: remedy.command, dir: remedy.dir } : {};
        switch (bar.phase) {
            case 'starting':
            case 'running': {
                const view = bar.run && bar.phase === 'running' ? viewOfRun(findRun(bar.run.id) || bar.run) : null;
                const lost = !!view && view.state === 'unknown';
                return { icon: lost ? 'warning' : 'loading', tone: lost ? 'warning' : '', text: lost ? runText(view.word) : runText(words.runs) || setupIsRunning(remedy.tool), note: '', actions: output, ...command };
            }
            case 'checking': return { icon: 'loading', text: tr('codeStudio.missingChecks', 'Checking whether everything is there…'), actions: [] };
            case 'there': return { icon: 'success', tone: 'success', text: setupIsThere(remedy.tool), actions: [{ id: 'go', label: tr('codeStudio.missingGoOn', 'Continue'), primary: true, run: () => goOnWithWish(bar), locked }] };
            case 'failed': {
                const { word, detail } = viewOfRun(bar.run);
                return { icon: 'error', tone: 'danger', text: runText(words.failed) || tr('codeStudio.missingFailed', 'The installation has failed.'), note: [word, detail].map(runText).filter(Boolean).join('. '), actions: [install(true), ...output, ...anyway], ...command };
            }
            default: break;
        }
        const icon = bar.packages ? 'package' : 'build';
        const check = { id: 'check', label: tr('codeStudio.toolsCheck', 'Check again'), icon: 'refresh', run: () => checkMissing(bar) };
        const alternatives = remedy.recheck ? [check] : anyway;
        if (remedy.offline) {
            const waits = networkIsAllowed();
            const way = { ...networkWay(), primary: true, locked: waits && locked };
            return { icon: 'offline', tone: 'warning', text: tr('codeStudio.missingOffline', 'The workspace has no network access.'), note: [networkNote(), bar.hint || text, waits && locked].filter(Boolean).join(' '), actions: [way, ...alternatives], ...command };
        }
        if (remedy.action === 'install') {
            const stopped = bar.phase === 'stopped' ? tr('codeStudio.missingStopped', 'The installation was stopped.') : '';
            return { icon, tone: 'warning', text: stopped || text, note: [bar.hint, runText(remedy.note), locked].filter(Boolean).join(' '), actions: [install(!!stopped), ...(stopped ? output : []), ...alternatives], ...command };
        }
        const renew = { id: 'renew', label: commandLabel('workspace-renew'), primary: true, run: () => { askToRenewWorkspace(); }, locked };
        // The local workspace gets no Docker while it runs, so looking again finds nothing.
        const helps = remedy.action === 'renew' ? [renew] : bar.tool === 'docker' && !workspaceIsRemote() ? [] : [check];
        return { icon, tone: 'warning', text, note: bar.hint, actions: [...helps, ...anyway] };
    }

    function setupIsRunning(tool) {
        return tool.endsWith('-packages') ? tr('codeStudio.missingRunsPackages', 'The packages are being installed…') : tr('codeStudio.missingRuns', '{{name}} is being installed…', { name: TOOLS_MODEL.TOOLS[tool] || tool });
    }

    function setupIsThere(tool) {
        return tool.endsWith('-packages') ? tr('codeStudio.missingTherePackages', 'The packages are there now.') : tr('codeStudio.missingThere', '{{name}} is there now.', { name: TOOLS_MODEL.TOOLS[tool] || tool });
    }

    // Only what is different is written: a button that stays keeps the keyboard, and nothing is read out twice.
    function drawMissing(bar) {
        const { element } = bar;
        if (!missingIsOpen(bar)) return;
        const view = missingView(bar);
        const part = name => element.querySelector('.cs-missing-' + name);
        const focused = element.contains(document.activeElement);
        element.dataset.phase = bar.phase;
        const sign = part('sign');
        setAttribute(sign, 'data-cs-tone', view.tone || 'muted');
        if (sign.dataset.sign !== view.icon) {
            sign.dataset.sign = view.icon;
            sign.innerHTML = view.icon === 'loading' ? '<span class="cs-loader"></span>' : csIcon(view.icon, 16);
        }
        setText(part('text'), view.text);
        setText(part('note'), view.note || '');
        const line = part('command');
        if (line.csCommand !== (view.command || '')) {
            line.csCommand = view.command || '';
            line.innerHTML = commandHTML(line.csCommand);
        }
        setText(part('where'), view.command && view.dir ? tr('codeStudio.missingWhere', 'In the folder {{folder}}', { folder: RUNS.cleanLabel(view.dir, 80) }) : '');
        syncChildren(part('actions'), view.actions.map(action => ({ ...action, key: action.id })), () => {
            const button = studioButton('cs-btn is-small', () => {
                const action = missingView(bar).actions.find(item => item.id === button.dataset.key);
                if (action && !action.locked) action.run();
            });
            button.innerHTML = '<span></span><span></span>';
            return button;
        }, (button, action) => {
            button.classList.toggle('is-primary', !!action.primary);
            setIcon(button.firstChild, action.icon || '', 14);
            setText(button.lastChild, action.label);
            button.disabled = !!action.locked;
            setAttribute(button, 'title', action.locked || null);
        });
        if (focused && !element.contains(document.activeElement)) (element.querySelector('.cs-missing-actions button:not(:disabled)') || part('command')).focus({ preventScroll: true });
        // The screen of a program above the bar gets the room that is left.
        const height = element.offsetHeight;
        if (height !== bar.height) {
            bar.height = height;
            fitTerminals();
        }
    }

    // The projects learn from the runs before the bars look at them.
    function noteTroubles() {
        const runs = [
            // The debugger has just tried it, and that is newer than every run.
            ...Array.from(debugBrokenPython(), ([dir, environment]) => ({ task: false, state: 'exited', exit_code: 127, dir, program: environment + '/bin/python' })),
            ...studioRuns().map(({ kind, entry, state: phase, exit_code: code, cwd, argv, command }) => ({
                task: kind === 'task', entry, state: phase, exit_code: code, dir: codeStudioDesktopPath(cwd), program: String(Array.isArray(argv) && argv.length ? argv[0] : command || '').trim().split(/\s/)[0]
            }))
        ];
        studioProjects().forEach(project => {
            const setup = tool => setupKey({ dir: project.dir, tool });
            project.trouble = TOOLS_MODEL.packagesTrouble(project, runs, { node: setup('node-packages'), python: setup('python-packages') });
        });
    }

    ['runs', 'projects'].forEach(name => on(name, noteTroubles));
    ['runs', 'tools', 'projects', 'workspace', 'container'].forEach(name => on(name, () => { if (state.missingBars) Array.from(state.missingBars).forEach(updateMissing); }));
