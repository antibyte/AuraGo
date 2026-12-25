    // The project in the workspace: its name and what can be run in it. Both come from the files of the workspace root and
    // are read again when one of them changes. The run control of the deck, F5 and the menu "Run" use this part.
    const PROJECT_FILES = ['go.mod', 'package.json', 'Cargo.toml', 'Makefile'];
    const PROJECT_FOLDERS = ['cmd', 'src', 'src/bin'];
    const PROJECT_MAX_COMMANDS = 20;
    const CURRENT_FILE_ENTRY = { id: 'file', kind: 'file' };
    const RUN_ENTRY_FILES = { npm: 'package.json', go: 'main.go', cargo: 'main.rs', make: 'Makefile' }; // for the badge

    async function readProject() {
        const target = state;
        const request = target.projectRequest = Symbol('project');
        const ask = requestsOf(target);
        const list = path => ask(() => apiClient.files(path)).then(result => result.files || [], () => []);
        const root = await list(WORKSPACE_ROOT);
        const has = (name, type) => root.some(entry => entry.name === name && (entry.type === 'directory') === (type === 'directory'));
        const files = root.slice();
        const [top, texts] = await Promise.all([
            Promise.all(PROJECT_FOLDERS.filter(name => has(name.split('/')[0], 'directory')).map(name => list(`${WORKSPACE_ROOT}/${name}`))),
            Promise.all(PROJECT_FILES.map(name => (has(name, 'file')
                ? ask(() => apiClient.file(`${WORKSPACE_ROOT}/${name}`)).then(result => String(result.content || ''), () => '') : '')))
        ]);
        top.forEach(entries => files.push(...entries));
        const commands = files.filter(entry => entry.type === 'directory' && /^\/workspace\/(cmd|src\/bin)\/[^/]+$/.test(entry.path)).slice(0, PROJECT_MAX_COMMANDS);
        (await Promise.all(commands.map(entry => list(entry.path)))).forEach(entries => files.push(...entries));
        if (!ask.here() || target.projectRequest !== request) return;
        const [goMod, packageJson, cargoToml, makefile] = texts;
        runWithInstance(target, () => {
            state.project = { name: readProjectName(goMod, packageJson, cargoToml), entries: window.CodeStudioRunEntries.detectRunEntries({ files, packageJson, makefile, cargoToml }) };
            const known = state.projectNames[state.workspaceId] || '';
            if (known !== state.project.name) {
                if (state.project.name) state.projectNames[state.workspaceId] = state.project.name;
                else delete state.projectNames[state.workspaceId];
                saveState();
            }
            renderDeckState();
            refreshHeads();
            refreshStartPage();
        });
    }

    function readProjectName(goMod, packageJson, cargoToml) {
        const module = /^\s*module\s+"?([^\s"]+)/m.exec(goMod || '');
        if (module) return module[1].replace(/\/v[0-9]+$/, '').split('/').pop();
        try {
            const name = packageJson ? JSON.parse(packageJson).name : '';
            if (name && typeof name === 'string') return name.split('/').pop();
        } catch (_) { /* not finished yet */ }
        const cargo = /\[package\][^[]*?\n\s*name\s*=\s*"([^"]+)"/.exec(cargoToml || '');
        return cargo ? cargo[1] : '';
    }

    // The name in the deck and above the tree. Until the files are read it is the name of last time.
    function projectName() {
        const known = state.project ? state.project.name : state.projectNames[state.workspaceId];
        if (known) return known;
        if (!workspaceIsRemote()) return tr('codeStudio.workspaceRoot', 'Workspace');
        const root = activeWorkspace().root;
        return String(root || '').split('/').filter(Boolean).pop() || '/';
    }

    // The first time at once, the start page waits for it. Later several files may change together.
    function scheduleProjectRead() {
        clearTimeout(state.projectTimer);
        state.projectSignature = projectSignature();
        state.projectTimer = setTimeout(bind(() => { readProject().catch(err => reportExtensionError('reading the project', err)); }), state.project ? 250 : 0);
    }

    // Only what decides about the project counts; a new file somewhere else does not read everything again.
    function projectFilesChanged() {
        if (state.booted && state.projectSignature !== projectSignature()) scheduleProjectRead();
    }

    function projectSignature() {
        return (state.treeCache[WORKSPACE_ROOT] || []).map(entry => entry.name)
            .filter(name => PROJECT_FILES.includes(name) || PROJECT_FOLDERS.includes(name) || /^main\.(go|rs)$/.test(name)).sort().join('|');
    }

    on('workspace', () => scheduleProjectRead());
    const decidesAboutProject = path => PROJECT_FILES.includes(codeStudioDesktopPath(path)) || /\/main\.(go|rs)$/.test(path);
    on('file-save', ({ path }) => { if (decidesAboutProject(path)) scheduleProjectRead(); });
    on('files-changed', ({ paths }) => { if (!paths || paths.some(decidesAboutProject)) scheduleProjectRead(); });

    /* ---- What Run runs ---- */

    function runEntries() {
        return [CURRENT_FILE_ENTRY, ...(state.project ? state.project.entries : [])];
    }

    function selectedRunEntry() {
        const id = state.runEntries[state.workspaceId];
        return runEntries().find(entry => entry.id === id) || CURRENT_FILE_ENTRY;
    }

    function runEntryLabel(entry) {
        return entry === CURRENT_FILE_ENTRY ? tr('codeStudio.currentFile', 'Current file') : entry.label;
    }

    function runEntryAvailable(entry) {
        return entry === CURRENT_FILE_ENTRY ? !policyDisables('run') : canWrite();
    }

    function selectRunEntry(entry) {
        const id = state.workspaceId;
        // The choice belongs to the workspace, so every window of it shows it.
        workspaceWindows(id).forEach(instance => runWithInstance(instance, () => {
            if (entry === CURRENT_FILE_ENTRY) delete state.runEntries[id];
            else state.runEntries[id] = entry.id;
            renderDeckState();
            renderWindowMenus();
        }));
        saveState();
    }

    // A command of the project runs with what is on screen: open changes are saved first.
    async function runSelectedEntry() {
        const target = state;
        const entry = selectedRunEntry();
        if (entry === CURRENT_FILE_ENTRY) return runCurrentFile();
        if (!await saveAllFiles() || !canWrite(target)) return;
        runWithInstance(target, () => runInTerminal(`cd '${WORKSPACE_ROOT}' && ${entry.command}`, { kind: entry.kind, entry: entry.id }));
    }

    function runEntryMenu() {
        const selected = selectedRunEntry();
        const tab = activeTab();
        const item = entry => ({
            type: 'radio', label: runEntryLabel(entry), checked: entry === selected, run: () => selectRunEntry(entry),
            badge: entry !== CURRENT_FILE_ENTRY ? RUN_ENTRY_FILES[entry.kind] : isSourceTab(tab) ? tab.path : '', icon: 'run-file',
            detail: entry !== CURRENT_FILE_ENTRY ? entry.command : isSourceTab(tab) ? baseName(tab.path) : ''
        });
        return [
            { header: tr('codeStudio.runWhat', 'Run') }, ...runEntries().map(item), { type: 'separator' },
            ...commandMenu(['?stop-run', 'run-checks', 'new-terminal'])
        ];
    }
