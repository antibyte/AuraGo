    // What comes after a project was made or cloned: its files are open, its start entry is chosen, and a card in the lower right
    // corner of the editor says what one can do now. Nothing starts by itself. For a clone it says that the program comes from
    // there and shows its command, and an entry of its run.json is asked about by run-ask.js. For the dialog and the clones:
    //   openNewProject(answer, { quiet })       the answer of POST /projects. With only { name, dir, template } it finds out the
    //                                           rest. quiet: the user has gone on with something else, so nothing comes in front
    //   openClonedProject(run, { quiet, address })
    //   showProjectNext({ dir, name, run, test, missing, template, entry, clone, files, waiting })
    //       dir: from the workspace on. run, test and missing (missing_tools) as in the answer of POST /projects. entry: of
    //       projectRunEntries(). clone: null or { host, empty, submodules }. files: what "Open files" opens; waiting: it is
    //       offered, because nobody has seen them yet
    // The card goes with the first start of the project, with its folder, with the workspace and with its own button. One that
    // could offer nothing would never go: that is a notice.

    const PROJECT_PAGE_MS = 2 * 60 * 1000;     // so long a program that was started here may take until it has a page
    const README = /^readme(\.(md|markdown|rst|adoc|txt))?$/i;

    async function openNewProject({ name, dir, template = '', open = [], run = null, test = null, missing_tools: missing = [] }, { quiet = false } = {}) {
        const instance = state;
        const here = sameWorkspace(instance);
        const folder = codeStudioDesktopPath(dir);
        const choose = quiet ? () => false : holdRunChoice(name, { waits: true });
        try {
            filesChangedOnDisk([projectPath(folder)]);
            windowsOnWorkspace(instance.workspaceId).forEach(lookForGitRepositories);
            const files = open.length ? open : await projectReadme(folder);
            if (here() && !quiet && files.length) await runWithInstance(instance, () => openProjectFiles(files));
            if (!here()) return;
            await runWithInstance(instance, () => refreshProjects({ wait: true }));
            if (!here()) return;
            runWithInstance(instance, () => {
                const entries = entriesOfProject(folder);
                const entry = run && run.kind === 'app' ? entries.find(other => other.kind === 'app') : (run && entries.find(other => other.command === run.command)) || entries[0];
                const isAsked = choose(entry);
                showProjectNext({ dir: folder, name, run, test, missing, template, entry, files, waiting: quiet });
                if (!isAsked) return;
                if (entry || run) startOnCard();
                else flashStatus(tr('codeStudio.nextNoEntry', 'Nothing was found that could be started.'), 6000);
            });
        } finally {
            choose(null);
        }
    }

    async function openClonedProject(run, { quiet = false, address = '' } = {}) {
        const instance = state;
        const here = sameWorkspace(instance);
        const folder = codeStudioDesktopPath(run.dir || '');
        const choose = quiet ? () => false : holdRunChoice(baseName(folder));
        try {
            const names = await projectFolderNames(folder);
            const files = await projectReadme(folder, names);
            if (here() && !quiet) await runWithInstance(instance, () => (files.length ? openProjectFiles(files) : revealInTree(projectPath(folder))));
            if (!here()) return;
            // The end of the run has asked for them already, this waits for the answer.
            await runWithInstance(instance, () => refreshProjects({ wait: true }));
            if (!here()) return;
            runWithInstance(instance, () => {
                const entry = entriesOfProject(folder)[0];
                choose(entry);
                showProjectNext({
                    dir: folder, name: baseName(folder), entry, files, waiting: quiet,
                    clone: { host: CLONE.readAddress(address).host, empty: !!names && !names.some(item => item.name !== '.git'), submodules: run.reason_code === 'clone_has_submodules' }
                });
            });
        } finally {
            choose(null);
        }
    }

    // What the project can be started with, the one in its own folder first. A repository can hold several projects.
    function entriesOfProject(dir) {
        const inside = RUN_ENTRY_MODEL.startersFirst(projectRunEntries().filter(entry => entry.dir === dir || entry.dir.startsWith(dir + '/')));
        return [...inside.filter(entry => entry.dir === dir), ...inside.filter(entry => entry.dir !== dir)];
    }

    // null when nobody knows.
    async function projectFolderNames(dir) {
        const ask = requestsOf(state);
        return ask(() => apiClient.files(projectPath(dir))).then(answer => answer.files || [], () => null);
    }

    async function projectReadme(dir, known) {
        const names = (known === undefined ? await projectFolderNames(dir) : known) || [];
        const found = names.filter(item => item.type !== 'directory' && README.test(item.name)).sort((a, b) => Number(/\.md$/i.test(b.name)) - Number(/\.md$/i.test(a.name)));
        return found.slice(0, 1).map(item => item.path);
    }

    // The first one in front, the others as tabs behind it. They come in one go, so nothing flickers past.
    async function openProjectFiles(paths) {
        const target = state;
        const here = sameWorkspace(target);
        const [first, ...others] = paths.map(normalizeCodeStudioPath);
        await openFromStart(first);
        if (!here() || !others.length) return;
        const found = await Promise.all(others.map(path => readWithDraft(target, path).catch(() => ({ read: null }))));
        if (!here()) return;
        runWithInstance(target, () => {
            others.forEach((path, at) => {
                const { read, draft } = found[at];
                if (!read || (read.gone && !draft) || state.openTabs.some(tab => tab.path === path && !isVirtualTab(tab))) return;
                const tab = draft ? tabFromDraft(path, read, draft) : tabFromRead(path, read);
                state.openTabs.push(tab);
                rememberRecentFile(path);
                emit('file-open', { tab, path, restored: true });
            });
            renderTabs();
            saveState();
        });
    }

    /* ---- The card ---- */

    function showProjectNext(next) {
        hideProjectNext();
        const isle = shellPart('.cs-editor-isle');
        if (!isle) return;
        const title = next.clone ? tr('codeStudio.nextCloned', '{{name}} is cloned.', { name: next.name }) : tr('codeStudio.nextReady', '{{name}} is ready.', { name: next.name });
        if (!projectNextButtons(next).length && !(next.missing || []).length) {
            showNotice({ text: title, detail: projectNextText(next).map(([text]) => text).join(' '), tone: 'success' });
            return;
        }
        const id = 'cs-next-' + studioDomId();
        const card = document.createElement('section');
        card.className = 'cs-next cs-card';
        card.setAttribute('aria-labelledby', id);
        card.innerHTML = `<header><span class="cs-next-sign" aria-hidden="true">${csIcon('check', 15)}</span><h3 id="${id}" role="status"></h3></header>
            <div class="cs-next-text"></div><div class="cs-next-missing" hidden></div><div class="cs-next-actions"></div>`;
        const close = studioButton('cs-iconbtn is-small', () => {
            const focused = card.contains(document.activeElement);
            hideProjectNext();
            if (focused) keyboardToEditor();
        });
        close.innerHTML = csIcon('close', 14);
        close.title = tr('desktop.close', 'Close');
        close.setAttribute('aria-label', close.title);
        card.firstChild.append(close);
        card.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            close.click();
        });
        isle.append(card);
        state.projectNext = { ...next, card, busy: '', workspaceId: state.workspaceId, endMissing: null };
        drawProjectNext(state.projectNext);
        // The words come after the element, or a screen reader does not read them.
        requestAnimationFrame(() => setText(card.querySelector('h3'), title));
    }

    function hideProjectNext() {
        const { projectNext: next } = state;
        if (!next) return;
        state.projectNext = null;
        if (next.endMissing) next.endMissing();
        next.card.remove();
    }

    // What keeps the program from starting, and what only its tests from running.
    function missingForNext({ missing = [], template }) {
        const known = PROJECT_DIALOG.templateOf(template);
        const start = known ? missing.filter(tool => known.needs.includes(tool)) : missing;
        return { start, tests: missing.filter(tool => !start.includes(tool)) };
    }

    // The sentences below the headline. A command stands in the font of code.
    function projectNextText(next) {
        const { clone, entry, run } = next;
        const lines = [];
        const command = entry && entry.kind !== 'app' ? entry.command : !entry && run && run.kind !== 'app' ? run.command : '';
        if (entry && entry.kind === 'app') lines.push([tr('codeStudio.nextApp', 'The app is on your desktop.')]);
        if (clone && clone.empty) lines.push([tr('codeStudio.nextEmpty', 'The repository is still empty.')]);
        else if (clone && !command && !entry) lines.push([tr('codeStudio.nextNoEntry', 'Nothing was found that could be started.')]);
        if (command) lines.push([clone ? tr('codeStudio.nextCloneRuns', 'Starts a program from this repository:') : tr('codeStudio.nextRuns', 'Starts with'), RUNS.cleanLabel(command, 120)]);
        if (clone && clone.submodules) lines.push([tr('codeStudio.nextSubmodules', 'The repository uses submodules. Their files are not here yet.')]);
        return lines;
    }

    function projectNextButtons(next) {
        const { clone, entry, run, test, files = [], waiting } = next;
        const missing = missingForNext(next);
        const buttons = [];
        if (!missing.start.length && (entry || run)) {
            const app = entry ? entry.kind === 'app' : run.kind === 'app';
            buttons.push({ id: 'start', kind: 'primary', icon: app ? 'external' : 'run', label: app ? tr('codeStudio.nextOpenApp', 'Open the app') : tr('codeStudio.runStart', 'Start'), run: () => startFromCard(next) });
        }
        if (test && !missing.start.length && !missing.tests.length) {
            buttons.push({ id: 'test', icon: 'test', label: isOnlyChecked(next) ? tr('codeStudio.nextCheck', 'Check the program') : tr('codeStudio.nextTest', 'Run tests'), run: () => testFromCard(next) });
        }
        if (clone && clone.submodules) buttons.push({ id: 'submodules', icon: 'download', label: tr('codeStudio.nextGetSubmodules', 'Get submodules'), run: () => submodulesFromCard(next) });
        if (waiting && files.length) buttons.push({ id: 'files', icon: 'file', label: tr('codeStudio.nextOpenFiles', 'Open files'), run: () => filesFromCard(next) });
        return buttons;
    }

    function drawProjectNext(next) {
        const { card } = next;
        const part = name => card.querySelector('.cs-next-' + name);
        const lines = projectNextText(next).map(([text, code]) => {
            const line = document.createElement('p');
            line.textContent = text;
            if (code) {
                const command = document.createElement('code');
                command.textContent = code;
                line.append(' ', command);
            }
            return line;
        });
        part('text').replaceChildren(...lines);
        part('text').hidden = !lines.length;

        const missing = missingForNext(next);
        const [tool] = [...missing.start, ...missing.tests];
        part('missing').hidden = !tool;
        if (tool !== next.missingShown) {
            if (next.endMissing) next.endMissing();
            next.missingShown = tool;
            const instance = state;
            next.endMissing = tool ? showMissing(part('missing'), {
                tool, close: false, project: studioProjects().find(project => project.dir === next.dir) || null,
                then: bindInstance(instance, () => {
                    if (state.projectNext !== next) return;
                    next.missing = next.missing.filter(other => other !== tool);
                    drawProjectNext(next);
                })
            }) : null;
        }

        const buttons = projectNextButtons(next);
        syncChildren(part('actions'), buttons.map(button => ({ key: button.id, ...button })), ({ kind, icon }) => {
            const element = studioButton(`cs-btn is-small${kind ? ' is-' + kind : ''}`, () => workOnCard(next, element.cardButton));
            element.innerHTML = `${csIcon(icon, 14)}<span></span>`;
            return element;
        }, (element, button) => {
            element.cardButton = button;
            element.disabled = !!next.busy;
            setAttribute(element, 'aria-busy', next.busy === button.id ? 'true' : null);
            setText(element.lastChild, button.label);
        });
        part('actions').hidden = !buttons.length;
    }

    // One thing at a time. A question that was answered with no leaves the card as it was.
    async function workOnCard(next, button) {
        if (next.busy) return;
        const instance = state;
        if (!canWrite()) {
            flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), 4000);
            return;
        }
        next.busy = button.id;
        drawProjectNext(next);
        try {
            await button.run();
        } catch (err) {
            if (err.code !== 'workspace_changed' && isLiveInstance(instance)) runWithInstance(instance, () => showOperationError(err));
        } finally {
            next.busy = '';
            if (isLiveInstance(instance) && instance.projectNext === next) runWithInstance(instance, () => drawProjectNext(next));
        }
    }

    // F5 was pressed while the card was on its way.
    function startOnCard() {
        const { projectNext: next } = state;
        if (next) workOnCard(next, { id: 'start', run: () => startFromCard(next) });
    }

    async function startFromCard(next) {
        const instance = state;
        const { dir, run, clone } = next;
        const entry = next.entry && projectRunEntries().find(other => RUN_ENTRY_MODEL.entryKey(other) === RUN_ENTRY_MODEL.entryKey(next.entry)) || next.entry;
        if (entry) selectRunEntry(entry);
        const started = await (entry ? runEntry(entry) : launchRun({ name: run.name, kind: 'run', command: run.command, dir }));
        if (!isLiveInstance(instance)) return;
        const app = entry ? entry.kind === 'app' : run.kind === 'app';
        if (instance.projectNext === next && (started || app)) runWithInstance(instance, hideProjectNext);
        // The user has just asked to see the new project. What a clone opens is offered by the ports, as for every program.
        if (started && !clone) runWithInstance(instance, () => {
            state.projectPage = { runId: started.id, until: Date.now() + PROJECT_PAGE_MS };
            openProjectPage();
        });
    }

    function openProjectPage() {
        const { projectPage: page } = state;
        if (!page) return;
        const [port] = portsOfRun(page.runId);
        const run = findRun(page.runId);
        if (port || Date.now() > page.until || (run && !RUNS.isActive(run))) state.projectPage = null;
        if (port) openPort(port, { target: 'preview' });
    }

    // What the server calls its tests is a check of the whole program, no tool with results.
    function isOnlyChecked({ template }) { return !!(PROJECT_DIALOG.templateOf(template) || {}).checks; }

    function testFromCard(next) {
        const { dir, name, test } = next;
        const project = studioProjects().find(other => other.dir === dir);
        if (project && !isOnlyChecked(next)) return runTests({ project });
        return launchRun({ name: tr('codeStudio.nextCheckRun', 'Check {{name}}', { name }, { exact: true }), kind: 'task', command: test.command, dir });
    }

    // Their run is on the screen. When it fails, the card offers it again.
    async function submodulesFromCard(next) {
        const run = await launchRun({ name: tr('codeStudio.nextSubmodulesRun', 'Submodules of {{name}}', { name: next.name }, { exact: true }), kind: 'task', command: CLONE.SUBMODULES, dir: next.dir });
        if (run) Object.assign(next, { submoduleRun: run.id, clone: { ...next.clone, submodules: false } });
    }

    async function filesFromCard(next) {
        next.waiting = false;
        if (next.entry) selectRunEntry(next.entry);
        await openProjectFiles(next.files);
    }

    on('ports', openProjectPage);
    on('run-start', ({ run }) => {
        const { projectNext: next } = state;
        if (!next || !run || run.kind !== 'run') return;
        const dir = codeStudioDesktopPath(run.cwd || '');
        if (dir === next.dir || dir.startsWith(next.dir + '/')) hideProjectNext();
    });
    on('run-exit', ({ run }) => {
        openProjectPage();
        const { projectNext: next } = state;
        if (!next || !run || next.submoduleRun !== run.id || cloneIsDone(run)) return;
        next.clone = { ...next.clone, submodules: true };
        drawProjectNext(next);
    });
    on('files-changed', ({ gone = [] }) => {
        const { projectNext: next } = state;
        if (next && gone.some(path => FILE_MOVES.isWithin(projectPath(next.dir), path))) hideProjectNext();
    });
    // Deleted in the terminal, or by another app.
    on('projects', () => {
        const { projectNext: next } = state;
        if (next && next.entry && !entriesOfProject(next.dir).length) hideProjectNext();
    });
    on('workspace', () => {
        if (state.projectNext && state.projectNext.workspaceId !== state.workspaceId) hideProjectNext();
        state.projectPage = null;
    });
