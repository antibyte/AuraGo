    // What Run runs: the start entries of all projects in the workspace, the open file, and the one of them that is chosen in
    // the deck. For the other parts:
    //   runEntries()              CURRENT_FILE_ENTRY, then the entries of the projects as run-entries.js finds them
    //   selectedRunEntry()        the chosen one, CURRENT_FILE_ENTRY without a choice
    //   selectRunEntry(entry)     chooses it, in every window of the workspace
    //   runEntryLabel(entry)      its name for the user; with several projects "shop · dev"
    //   runEntrySign(entry)       a file name for fileBadge(), '' for the open file
    //   runEntryReason(entry)     why it cannot be started, '' when it can
    //   newestRunOf(entry)        the last run of it that the server still knows, or null; the open file has a run for each file
    //   currentFileRun(tab)       { command, dir, name, entry } for an open file, or null when nothing starts such a file

    const RUN_ENTRY_MODEL = window.CodeStudioRunEntries;
    const CURRENT_FILE_ENTRY = Object.freeze({ id: 'file', dir: '', kind: 'file', label: '', command: '' });
    const RUN_ENTRY_FILES = { npm: 'package.json', go: 'main.go', cargo: 'main.rs', make: 'Makefile', python: 'main.py', wasbas: 'main.bas', compose: 'compose.yaml', app: 'manifest.json', own: 'run.sh' };

    // The deck asks after every step, so they are kept until the projects or Docker change.
    function projectRunEntries() {
        const book = projectBook();
        const { projects, configs, entries } = book;
        const docker = hasTool('docker') === true;
        if (entries && entries.projects === projects && entries.configs === configs && entries.docker === docker) return entries.list;
        const own = Array.from(configs, ([dir, config]) => RUN_CONFIG.ownEntries(config.entries, dir)).flat();
        const found = (projects || []).flatMap(project => RUN_ENTRY_MODEL.detectRunEntries(project, { docker, local: !workspaceIsRemote() }));
        book.entries = { projects, configs, docker, list: RUN_ENTRY_MODEL.mergeEntries(found, own) };
        return book.entries.list;
    }

    function runEntries() { return [CURRENT_FILE_ENTRY, ...projectRunEntries()]; }

    function selectedRunEntry() {
        const stored = state.runEntries[state.workspaceId];
        return (stored && projectRunEntries().find(entry => RUN_ENTRY_MODEL.sameKey(stored, RUN_ENTRY_MODEL.entryKey(entry)))) || CURRENT_FILE_ENTRY;
    }

    function selectRunEntry(entry) {
        const id = state.workspaceId;
        workspaceWindows(id).forEach(instance => runWithInstance(instance, () => {
            if (entry === CURRENT_FILE_ENTRY) delete state.runEntries[id];
            else state.runEntries[id] = RUN_ENTRY_MODEL.entryKey(entry);
            renderDeckState();
            renderWindowMenus();
        }));
        saveState();
    }

    function runEntryLabel(entry) {
        if (entry === CURRENT_FILE_ENTRY) return tr('codeStudio.currentFile', 'Current file');
        const label = entry.kind === 'app' ? tr('codeStudio.runPublishApp', 'Publish and open') : entry.label;
        const projects = studioProjects();
        const project = projects.find(other => other.dir === entry.dir);
        return projects.length > 1 && project ? `${RUNS.cleanLabel(PROJECTS.projectLabel(project, projects), 30)} · ${label}` : label;
    }

    function runEntrySign(entry) { return RUN_ENTRY_FILES[entry.kind] || ''; }

    function runEntryReason(entry) {
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        return entry === CURRENT_FILE_ENTRY && !isSourceTab(activeTab()) ? tr('codeStudio.noFileOpen', 'No file open') : '';
    }

    // The key goes along with each run, so that a run is found again after a reload and in another window.
    function runKeyOf(entry) {
        if (entry !== CURRENT_FILE_ENTRY) return RUN_ENTRY_MODEL.entryKey(entry);
        const tab = activeTab();
        return isSourceTab(tab) ? RUN_ENTRY_MODEL.entryKey({ dir: '', id: 'file:' + codeStudioDesktopPath(tab.path) }) : '';
    }

    function newestRunOf(entry) {
        const key = runKeyOf(entry);
        return studioRuns().find(run => RUNS.sameEntry(run, key)) || null;
    }

    function currentFileRun(tab = activeTab()) {
        if (!isSourceTab(tab)) return null;
        const path = codeStudioDesktopPath(tab.path);
        const found = RUN_ENTRY_MODEL.runCommandFor(path, languageForPath(path), projectOfPath(tab.path));
        return found && { ...found, name: RUNS.cleanLabel(baseName(path)), entry: RUN_ENTRY_MODEL.entryKey({ dir: '', id: 'file:' + path }) };
    }

    // Docker is worth a question only where a compose file could use it. The local workspace has none.
    on('projects', ({ projects }) => { if (workspaceIsRemote() && hasTool('docker') === null && projects.some(project => project.kinds.includes('compose'))) workspaceTools().catch(() => {}); });
    on('tools', () => {
        renderDeckState();
        refreshStartPage('run');
    });
