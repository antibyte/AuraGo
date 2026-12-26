    // The projects of the workspace, see project-model.js for what one is. There is one list for each workspace, shared by
    // its windows. For the other parts:
    //   studioProjects()             the projects, the one in the root first; empty until the first ones are read
    //   projectsAreRead()            false until then
    //   refreshProjects({ wait })    resolves with the list once it is read again. wait: now, also when nothing seems to have
    //                                changed; without it a moment later, because several files often change together
    //   activeProject()              the one of the file in front, else of the chosen start entry, else the only one, else null
    //   projectOfPath(path)          the one a file of the workspace belongs to, or null
    //   projectIsFound(path)         resolves when that is certain: also for a folder that another program has made meanwhile
    //   runConfigOf(dir)             the own start entries of a folder: { path, entries, problems, config, sha }, see run-config.js.
    //                                sha is null while there is no such file
    //   event 'projects'             after a change
    // The names of the files say where a project is (project-index.js). Its manifests are read once and then only after their
    // size or time has changed. While the list of files cannot be read, the root and its folders are looked at instead.

    const PROJECTS = window.CodeStudioProjects;
    const RUN_CONFIG = window.CodeStudioRunConfig;
    const PROJECT_READS = 6;
    const PROJECT_FOLDERS_MAX = 100;
    const PROJECT_REST_MS = 250;
    const PROJECT_INDEX_MS = 1500;       // The list of files is read ahead after so long, see project-index.js.
    const PROJECT_PAUSE_MS = 5000;       // Between two looks because of commands in a terminal.
    const PROJECT_RETRY_MS = 15000;      // After the server has not answered.
    const PROJECT_SIGNS = ['node_modules', '.venv', 'venv', '.code-studio'];
    // Folders of tools, in which nobody looks for a project of his own.
    const PROJECT_SKIPPED = new Set(['.git', '.hg', '.svn', 'node_modules', 'bower_components', '.venv', 'venv', '__pycache__', '.tox', 'site-packages', '.cache', '.next', '.nuxt']);
    const projectBooks = new Map();      // The id of the workspace and what is known about its projects

    function projectBook(instance = state) {
        const id = instance.workspaceId;
        if (!projectBooks.has(id)) projectBooks.set(id, { projects: null, configs: new Map(), written: new Map(), writes: 0, texts: new Map(), folders: new Map(), drawn: '', loading: null, again: false, timer: 0, resting: null, look: 0, lookedAt: 0, fromTree: false, names: null });
        return projectBooks.get(id);
    }

    function studioProjects() { return projectBook().projects || []; }

    function projectsAreRead() { return !!projectBook().projects; }

    function projectOfPath(path) { return PROJECTS.projectOf(codeStudioDesktopPath(path), studioProjects()); }

    // An entry that somebody has written can run in another project than the one whose run.json it stands in.
    function projectOfEntry({ kind, dir, cwd = dir }) { return kind === 'own' ? projectOfPath(projectPath(cwd, 'x')) : studioProjects().find(project => project.dir === dir) || null; }

    // The folders above a file without a project of its own are looked at, because no list knows what was made elsewhere.
    async function projectIsFound(path) {
        const instance = state;
        const ask = requestsOf(instance);
        const again = () => runWithInstance(instance, () => refreshProjects({ wait: true }));
        if (!projectsAreRead()) return again();
        const project = projectOfPath(path);
        if (project && project.dir) return null;
        const folders = [];
        for (let dir = parentPath(path); dir !== WORKSPACE_ROOT; dir = parentPath(dir)) folders.push(codeStudioDesktopPath(dir));
        let found = false;
        await treeInParallel(folders, () => ask.here() && !found, async dir => {
            const entries = await readProjectFolder(ask, dir);
            if (entries && entries.some(entry => entry.type !== 'directory' && PROJECTS.isProjectFile(entry.path))) found = true;
        }, PROJECT_READS).catch(() => { /* Then what is known has to do. */ });
        return found && ask.here() ? again() : null;
    }

    function activeProject() {
        const tab = activeTab();
        const projects = studioProjects();
        const entry = selectedRunEntry();
        return (isSourceTab(tab) && projectOfPath(tab.path)) || (entry.kind !== 'file' && projectOfEntry(entry)) || (projects.length === 1 ? projects[0] : null);
    }

    function runConfigOf(dir) {
        return projectBook().configs.get(dir) || { path: projectPath(dir, RUN_CONFIG.CONFIG_NAME), ...RUN_CONFIG.parseRunConfig(''), sha: null };
    }

    // dir and name from the workspace on, as a path for the requests.
    function projectPath(dir, name = '') { return [WORKSPACE_ROOT, dir, name].filter(Boolean).join('/'); }

    /* ---- Reading ---- */

    // For a request that failed: null when the server says no to this one folder or file, which is no reason to know nothing
    // about the others. When nobody answers, or the login has ended, the whole reading ends and what is known stays.
    function projectRefusal(err) {
        err.unanswered = !err.status || [401, 502, 503, 504].includes(err.status);
        if (err.unanswered || err.code === 'workspace_changed') throw err;
        return null;
    }

    // The names around the root, known after a few requests: the start page and the run button wait for them.
    async function readNearNames(ask) {
        const names = new Map([['', await readProjectFolder(ask, '')]]);
        const inside = (dir, wanted) => (names.get(dir) || []).filter(entry => entry.type === 'directory' && wanted(entry.name)).map(entry => (dir ? dir + '/' : '') + entry.name);
        const read = folders => treeInParallel(folders, ask.here, async folder => { names.set(folder, await readProjectFolder(ask, folder)); }, PROJECT_READS);
        await read(inside('', name => ['cmd', 'src', 'app'].includes(name)));
        await read([...inside('cmd', () => true).slice(0, 20), ...inside('src', name => name === 'bin')]);
        return names;
    }

    async function readProjectFolder(ask, dir) {
        const answer = await ask(() => apiClient.files(projectPath(dir))).catch(projectRefusal);
        return answer ? answer.files || [] : null;
    }

    // The names that say something about a project. There can be very many others, and most of the time the list is the same.
    async function namesOfProjects(book, all) {
        if (book.names && book.names.all === all && book.names.count === all.length) return book.names.found;
        const count = all.length;
        const found = [];
        const rest = workInPieces();
        for (let at = 0; at < count; at += 1) {
            if (PROJECTS.isProjectFile(all[at])) found.push(all[at]);
            if (at % 500 === 499) await rest();
        }
        book.names = { all, count, found };
        return found;
    }

    // Their names, and the folders of the repositories.
    async function readAllNames(instance, book, ask) {
        await refreshProjectIndex(instance);
        if (!ask.here()) return null;
        const { files, repositories } = projectIndex(instance);
        if (files) return { paths: await namesOfProjects(book, files.paths), repositories };
        const names = await readNearNames(ask);
        const folders = (names.get('') || []).filter(entry => entry.type === 'directory' && !names.has(entry.name)).map(entry => entry.name).filter(name => !PROJECT_SKIPPED.has(name)).slice(0, PROJECT_FOLDERS_MAX);
        await treeInParallel(folders, ask.here, async folder => { names.set(folder, await readProjectFolder(ask, folder)); }, PROJECT_READS);
        return { paths: namesAsPaths(names), repositories: [] };
    }

    function namesAsPaths(names) {
        return Array.from(names.values()).flatMap(entries => entries || []).filter(entry => entry.type !== 'directory').map(entry => codeStudioDesktopPath(entry.path));
    }

    // The text of a manifest, null when it cannot be read or is too large to be one.
    async function readManifest(ask, book, dir, entry) {
        const path = projectPath(dir, entry.name);
        const stamp = `${entry.size}|${entry.modified}`;
        const known = book.texts.get(path);
        if (known && known.stamp === stamp) return known.text;
        const text = entry.size > PROJECTS.MAX_BYTES ? null : await ask(() => apiClient.file(path)).then(file => String(file.content || ''), projectRefusal);
        book.texts.set(path, { stamp, text });
        return text;
    }

    async function readRunConfig(ask, dir) {
        const path = projectPath(dir, RUN_CONFIG.CONFIG_NAME);
        try {
            const file = await ask(() => apiClient.file(path));
            return { path, ...RUN_CONFIG.parseRunConfig(file.content), sha: typeof file.sha === 'string' ? file.sha : undefined };
        } catch (err) {
            return projectRefusal(err);
        }
    }

    // Everything about the projects in these names. near: listings that are known already.
    async function readTheirManifests(ask, book, { paths, repositories }, near = new Map()) {
        const found = PROJECTS.findProjects(paths);
        const projects = [];
        const configs = new Map();
        const folders = new Set(['', ...found.map(project => project.dir)]);
        const lists = new Map(near);
        await treeInParallel(Array.from(folders).filter(dir => !lists.has(dir)), ask.here, async dir => { lists.set(dir, await readProjectFolder(ask, dir)); }, PROJECT_READS);
        if (ask.here()) book.folders = new Map(Array.from(lists).filter(([, entries]) => entries).map(([dir, entries]) => [dir, folderSignature(entries)]));
        const foldersIn = dir => (lists.get(dir) ? lists.get(dir).filter(entry => entry.type === 'directory').map(entry => entry.name) : null);
        const above = dir => found.some(other => other.dir !== dir && (other.dir === '' || dir.startsWith(other.dir + '/')) && (foldersIn(other.dir) || []).includes('node_modules'));
        await treeInParallel(found, ask.here, async project => {
            const texts = {};
            const entries = lists.get(project.dir) || [];
            for (const name of PROJECTS.manifestsToRead(project)) {
                // The list of files can be a little older than the folder.
                const entry = entries.find(item => item.name === name);
                texts[name] = entry ? await readManifest(ask, book, project.dir, entry) : '';
            }
            projects.push(PROJECTS.describeProject(project, texts, { folders: foldersIn(project.dir), above: above(project.dir), repositories }));
        }, PROJECT_READS);
        await treeInParallel(Array.from(folders).filter(dir => (foldersIn(dir) || []).includes('.code-studio')), ask.here, async dir => {
            const config = await readRunConfig(ask, dir);
            if (config) configs.set(dir, config);
        }, PROJECT_READS);
        const order = found.map(project => project.dir);
        return { projects: projects.sort((a, b) => order.indexOf(a.dir) - order.indexOf(b.dir)), configs };
    }

    async function loadProjects(instance, book) {
        const ask = requestsOf(instance);
        const begun = book.writes;
        if (!book.projects) {
            const near = await readNearNames(ask);
            const first = await readTheirManifests(ask, book, { paths: namesAsPaths(near), repositories: [] }, near);
            if (!ask.here()) return;
            showProjects(instance.workspaceId, book, keepWritten(book, begun, first));
            await new Promise(done => { setTimeout(done, PROJECT_INDEX_MS); });
            if (!ask.here()) return;
        }
        const names = await readAllNames(instance, book, ask);
        if (!names || !ask.here()) return;
        const all = await readTheirManifests(ask, book, names);
        if (ask.here()) showProjects(instance.workspaceId, book, keepWritten(book, begun, all));
    }

    // A run.json that was written here while the files were read is newer than what has been read of it.
    function keepWritten(book, begun, found) {
        book.written.forEach((at, dir) => { if (at > begun) found.configs.set(dir, book.configs.get(dir)); });
        return found;
    }

    // Every window of the workspace shows them. Nothing is drawn when nothing has changed.
    function showProjects(id, book, { projects, configs }) {
        const drawn = JSON.stringify([projects, Array.from(configs)]);
        const first = !book.projects;
        Object.assign(book, { projects, configs });
        if (!first && drawn === book.drawn) return;
        book.drawn = drawn;
        windowsOnWorkspace(id).forEach(instance => runWithInstance(instance, () => {
            rememberProjectName();
            renderDeckState();
            refreshHeads();
            refreshStartPage();
            emit('projects', { projects });
        }));
    }

    // A read that is asked for while one is on its way comes after it: the running one may have passed the change already.
    function refreshProjects({ wait = false } = {}) {
        const instance = state;
        const book = projectBook();
        const id = instance.workspaceId;
        clearTimeout(book.timer);
        // Everything is read now, so nobody has to look whether that is needed.
        clearTimeout(book.look);
        book.look = 0;
        if (!wait) {
            // Everybody who asks during the rest gets the same answer.
            if (!book.resting) {
                book.resting = {};
                book.resting.promise = new Promise(done => { book.resting.done = done; });
            }
            book.timer = setTimeout(() => {
                const window = isLiveInstance(instance) && instance.workspaceId === id ? instance : windowsOnWorkspace(id).find(other => other.booted);
                const { done } = book.resting;
                book.resting = null;
                done(window ? runWithInstance(window, () => refreshProjects({ wait: true })) : book.projects || []);
            }, PROJECT_REST_MS);
            return book.resting.promise;
        }
        projectIndex().changed = true;
        if (book.loading) {
            book.again = true;
            return book.loading;
        }
        const load = async () => {
            do {
                book.again = false;
                await loadProjects(instance, book).catch(err => {
                    if (err.code === 'workspace_changed') return;
                    if (!err.unanswered) reportExtensionError('reading the projects', err);
                    else if (err.status !== 401) book.timer = setTimeout(bindInstance(instance, () => { refreshProjects(); }), PROJECT_RETRY_MS);
                });
            } while (book.again && isLiveInstance(instance) && instance.workspaceId === id);
            book.loading = null;
            // The window that was reading has gone, another one still shows the workspace.
            const other = (book.again || !book.projects) && windowsOnWorkspace(id).find(window => window !== instance && window.booted);
            if (other) runWithInstance(other, () => { refreshProjects(); });
            return book.projects || [];
        };
        book.loading = load();
        return book.loading;
    }

    /* ---- When to look again ---- */

    // Called when folders of the tree were read. Only what decides about projects counts: another file does not matter. A folder
    // that is unfolded for the first time is no change, unless it has a file that the list of files does not know.
    function projectFilesChanged() {
        const before = state.projectSigns;
        const now = state.projectSigns = projectSigns();
        if (!before || !state.booted || !projectsAreRead()) return;
        const { files, growing, names } = projectIndex();
        const unknown = folder => state.treeCache[folder].some(entry => entry.type !== 'directory' && PROJECTS.isProjectFile(entry.path) && !names.has(codeStudioDesktopPath(entry.path)));
        if (Array.from(before).some(([folder, signs]) => (now.get(folder) || '') !== signs)
            || (files && !growing && Array.from(now.keys()).some(folder => now.get(folder) && !before.has(folder) && unknown(folder)))) refreshProjects();
    }

    // For each folder that the tree has read.
    function projectSigns() {
        return new Map(Object.entries(state.treeCache).map(([folder, entries]) => [folder, (entries || [])
            .filter(entry => (entry.type === 'directory' ? PROJECT_SIGNS.includes(entry.name) : PROJECTS.isProjectFile(entry.path)))
            .map(entry => (entry.type === 'directory' ? entry.name : `${entry.name}|${entry.modified}`)).sort().join('\n')]));
    }

    function forgetUnusedProjects() {
        const used = new Set(Array.from(instances.values(), instance => instance.workspaceId));
        projectBooks.forEach((book, id) => {
            if (used.has(id)) return;
            clearTimeout(book.timer);
            clearTimeout(book.look);
            if (book.resting) book.resting.done(book.projects || []);
            projectBooks.delete(id);
        });
    }

    on('workspace', (_detail, instance) => {
        forgetUnusedProjects();
        if (!instance.projectsWatched) {
            instance.projectsWatched = true;
            registerDisposer(() => setTimeout(forgetUnusedProjects));
        }
        instance.projectSigns = projectSigns();
        refreshProjects({ wait: true });
    });
    on('file-save', ({ path }) => { if (PROJECTS.isProjectFile(path)) refreshProjects(); });
    // Folders come without what is in them, so everything that can be one counts.
    on('files-changed', ({ paths }) => {
        if (!paths) lookAtProjectsSoon({ treeReads: true });
        else if (paths.some(path => PROJECTS.isProjectFile(path) || !/\.[^/]*$/.test(path))) refreshProjects();
    });
    on('agent-turn', ({ phase }) => { if (phase === 'end') refreshProjects(); });
    // Git names new files, also those a command has made in a folder nobody has open.
    on('git-status', () => {
        const names = Array.from(state.gitReview.files.keys()).filter(path => PROJECTS.isProjectFile(path)).sort().join('\n');
        if (names === state.projectChanges) return;
        const known = state.projectChanges !== undefined;
        state.projectChanges = names;
        if (known) refreshProjects();
    });
    // A program that has ended may have written files. What it was says how much there is to look at. Without a run it is a
    // command in a terminal, which only its own window hears of.
    on('run-exit', ({ run, command }) => {
        if (!run && !TERMINAL_MODEL.onlyLooks(command || '')) collectDiskNews(state.workspaceId, null);
        if (!run || run.kind === 'test') return;
        // Every window hears of the end, and one of them tells all.
        if (windowsOnWorkspace(state.workspaceId)[0] === state) filesChangedOnDisk(run.kind === 'clone' && run.dir ? [run.dir] : null);
        if (['clone', 'task'].includes(run.kind)) refreshProjects();
    });

    // Most programs have changed nothing about the projects. So two folders are looked at, and only a new folder or manifest in
    // them means reading everything again. treeReads: the tree reads what it shows after the same change, and that is enough.
    function lookAtProjectsSoon({ treeReads = false } = {}) {
        const book = projectBook();
        if (!book.projects) return;
        book.fromTree = treeReads && (book.fromTree || !book.look);
        if (book.look) return;
        const pause = Math.max(PROJECT_REST_MS, book.lookedAt + PROJECT_PAUSE_MS - Date.now());
        book.look = setTimeout(bind(() => { lookAtProjectFolders(book); }), pause);
    }

    async function lookAtProjectFolders(book) {
        const instance = state;
        const ask = requestsOf(instance);
        const active = activeProject();
        const folders = new Set(['', ...(active ? [active.dir] : [])]);
        book.lookedAt = Date.now();
        const { fromTree } = book;
        if (fromTree) await runAsyncStep(instance, treeIsRead);
        const inTree = path => fromTree && (path === instance.currentPath || (instance.expandedDirs.has(path) && TREE_MODEL.isInside(path, instance.currentPath))) && instance.treeCache[path];
        let changed = false;
        await treeInParallel(Array.from(folders), ask.here, async dir => {
            const entries = inTree(projectPath(dir)) || await readProjectFolder(ask, dir);
            const signature = entries && folderSignature(entries);
            if (signature && book.folders.has(dir) && book.folders.get(dir) !== signature) changed = true;
        }).catch(() => {});
        book.look = 0;
        if (changed && ask.here()) runWithInstance(instance, () => { refreshProjects(); });
    }

    // Folders count with their names, files only when they say something about a project. The tree does not know .git.
    function folderSignature(entries) {
        return entries.filter(entry => (entry.type === 'directory' ? entry.name !== '.git' : PROJECTS.isProjectFile(entry.path))).map(entry => (entry.type === 'directory' ? entry.name + '/' : `${entry.name}|${entry.size}|${entry.modified}`)).sort().join('\n');
    }

    /* ---- The name of the whole ---- */

    // The project in the root gives the workspace its name: in the deck, above the tree and on the start page.
    function rootProjectName() {
        const root = projectsAreRead() && studioProjects().find(project => project.dir === '');
        return root ? shownName(root.name) : '';
    }

    function rememberProjectName() {
        const name = rootProjectName();
        if ((state.projectNames[state.workspaceId] || '') === name) return;
        if (name) state.projectNames[state.workspaceId] = name;
        else delete state.projectNames[state.workspaceId];
        saveState();
    }

    // '' when the workspace has no name of its own. Until the files are read it is the one of last time.
    function knownProjectName() { return projectsAreRead() ? rootProjectName() : state.projectNames[state.workspaceId] || ''; }

    function projectName() {
        const known = knownProjectName();
        if (known) return known;
        if (!workspaceIsRemote()) return tr('codeStudio.workspaceRoot', 'Workspace');
        const root = activeWorkspace().root;
        return String(root || '').split('/').filter(Boolean).pop() || '/';
    }
