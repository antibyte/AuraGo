    // The files of the workspace as one list, and the symbols that are defined in them. There is one list for each workspace,
    // shared by its windows. For the other parts:
    //   projectFiles()          the names of all files from the workspace on, such as src/app.ts; empty until the list is there
    //   refreshProjectIndex()   resolves when the list is as fresh as it needs to be. isMissed: somebody looks for a file that is
    //                           not in it, so it is read again at once unless that takes long
    // The names come from a script in the workspace (project-index-model.js). On a read-only desktop no command may run, so
    // there the folders are read one after the other.

    const INDEX_MODEL = window.CodeStudioProjectIndexModel;
    const INDEX_FRESH_MS = 10000;
    const INDEX_QUICK_MS = 1500;
    const INDEX_FOLDERS = 400;
    const INDEX_SKIPPED = new Set('.git node_modules bower_components .venv venv __pycache__ .tox site-packages .cache .next .nuxt .svn .hg'.split(' '));
    const SYMBOL_HITS = 400;
    const SYMBOL_SEARCH_MS = 2000;
    const projectIndexes = new Map(); // The id of the workspace and its list

    function projectIndex(instance = state) {
        const id = instance.workspaceId;
        if (!projectIndexes.has(id)) {
            projectIndexes.set(id, { files: null, names: new Set(), repositories: [], partial: '', error: '', at: 0, took: 0, changed: true, loading: null, symbols: new Map() });
        }
        return projectIndexes.get(id);
    }

    function projectFiles() {
        const { files } = projectIndex();
        return files ? files.paths : [];
    }

    // Long work in pieces, so that a key press never waits for it. step() returns true when it is done.
    async function workInSlices(step) {
        for (;;) {
            const until = performance.now() + 8;
            do { if (step()) return; } while (performance.now() < until);
            await new Promise(done => { setTimeout(done); });
        }
    }

    async function readIndexScript(instance) {
        const result = await runAsyncStep(instance, () => api('/api/code-studio/exec', {
            method: 'POST', body: JSON.stringify({ command: INDEX_MODEL.indexScript(), cwd: WORKSPACE_ROOT, timeout_seconds: 60 })
        }));
        if (!result) return null;
        const reader = INDEX_MODEL.indexReader(result.output);
        await workInSlices(() => reader.read(400));
        const list = reader.result();
        return list && Object.assign(list, { partial: list.partial ? 'limit' : '' });
    }

    async function readIndexFolders(instance) {
        const id = instance.workspaceId;
        const paths = [];
        const waiting = [WORKSPACE_ROOT];
        let read = 0;
        while (waiting.length && read < INDEX_FOLDERS) {
            const folders = waiting.splice(0, Math.min(4, INDEX_FOLDERS - read));
            read += folders.length;
            const answers = await Promise.all(folders.map(folder => runAsyncStep(instance, () => apiClient.files(folder)).catch(err => {
                if (folder === WORKSPACE_ROOT) throw err;
                return { files: [] }; // One folder that cannot be read is no reason to know nothing.
            })));
            if (!isLiveInstance(instance) || instance.workspaceId !== id) return null; // The rest would come from another workspace.
            answers.forEach(answer => ((answer && answer.files) || []).forEach(file => {
                if (file.type !== 'directory') paths.push(codeStudioDesktopPath(file.path));
                else if (!INDEX_SKIPPED.has(file.name)) waiting.push(file.path);
            }));
        }
        return { paths, repositories: [], partial: waiting.length ? 'folders' : '' };
    }

    async function loadProjectIndex(instance, entry) {
        const started = performance.now();
        const id = instance.workspaceId;
        const mayRun = canWrite(instance);
        let failure = null;
        let list = mayRun ? await readIndexScript(instance).catch(err => { failure = err; return null; }) : null;
        // A command that never ran, because the container or the host is away, would fail the same way for each folder.
        if (!list && isLiveInstance(instance) && instance.workspaceId === id && !(failure && !failure.status)) list = await readIndexFolders(instance);
        if (!list) throw failure || new Error('');
        entry.partial = list.partial;
        entry.repositories = list.repositories;
        const same = entry.files && entry.files.count === list.paths.length && list.paths.every((path, i) => path === entry.files.paths[i]);
        if (!same) {
            const files = PALETTE_MODEL.newFileIndex(list.paths);
            let at = 0;
            await workInSlices(() => {
                PALETTE_MODEL.fillFileIndex(files, at, at += 200);
                return at >= files.count;
            });
            entry.names = new Set(list.paths);
            entry.files = files;
            entry.symbols.clear();
        }
        entry.took = performance.now() - started;
    }

    // Reads the list when there is none or when it can be out of date. A large project is read less often. Nothing is thrown:
    // what went wrong stands in error, and the last list stays.
    function refreshProjectIndex(instance = state, { isMissed = false } = {}) {
        const entry = projectIndex(instance);
        const age = Date.now() - entry.at;
        if (entry.loading) return entry.loading;
        const isFresh = !(isMissed && entry.took < INDEX_QUICK_MS) && age < Math.max(INDEX_FRESH_MS, entry.took * 20);
        if (entry.files && !entry.changed && isFresh) return Promise.resolve();
        entry.changed = false;
        entry.loading = loadProjectIndex(instance, entry).then(() => { entry.error = ''; }, err => { entry.error = runWithInstance(instance, () => errorText(err)); }).then(() => {
            entry.at = Date.now();
            entry.loading = null;
        });
        return entry.loading;
    }

    // A window that closes or changes its workspace leaves a list behind that nobody needs.
    function forgetUnusedIndexes() {
        const used = new Set(Array.from(instances.values(), instance => instance.workspaceId));
        projectIndexes.forEach((_, id) => { if (!used.has(id)) projectIndexes.delete(id); });
    }

    // The list is read ahead, so that the first Ctrl+P does not have to wait.
    on('workspace', () => {
        const instance = state;
        const id = instance.workspaceId;
        forgetUnusedIndexes();
        if (!instance.indexWatched) {
            instance.indexWatched = true;
            registerDisposer(() => setTimeout(forgetUnusedIndexes));
        }
        setTimeout(bindInstance(instance, () => { if (instance.workspaceId === id && canWrite()) refreshProjectIndex(); }), 1500);
    });
    on('git-status', () => { projectIndex().changed = true; });
    on('file-save', ({ path }) => {
        const entry = projectIndex();
        if (!entry.names.has(codeStudioDesktopPath(path))) entry.changed = true;
        entry.symbols.clear();
    });
    on('files-changed', () => {
        const entry = projectIndex();
        entry.changed = true;
        entry.symbols.clear();
    });

    /* ---- Symbols of the project ---- */

    const outlineRulesFor = path => OUTLINE_RULES[languageForPath(path)] || null;
    const symbolWord = text => String(text).toLowerCase().split(/[.#:\s]+/).pop();

    // The definitions in the open file, also those that are not saved yet.
    function openFileSymbols(tab = activeTab()) {
        if (!isSourceTab(tab) || tab.problem || !outlineRulesFor(tab.path)) return [];
        const symbols = symbolsOfTab(tab);
        if (!tab.symbolList || tab.symbolList.symbols !== symbols) tab.symbolList = { symbols, found: symbols.map(symbol => Object.assign({}, symbol, { path: tab.path })) };
        return tab.symbolList.found;
    }

    // What is known about a name without asking: { symbols, complete }. What was found for "pu" holds everything with "put".
    function knownProjectSymbols(text) {
        const word = symbolWord(text);
        const { symbols } = projectIndex();
        for (let length = word.length; length > 1; length -= 1) {
            const found = symbols.get(word.slice(0, length));
            if (!found) continue;
            const complete = length === word.length || (found.complete && PALETTE_MODEL.findSymbols(found.symbols, text, 1).total > 0);
            return { symbols: INDEX_MODEL.mergeSymbols(openFileSymbols(), found.symbols), complete };
        }
        return { symbols: openFileSymbols(), complete: word.length < 2 };
    }

    // The language servers that run now and know the symbols of the whole project.
    function symbolServers() {
        return LSP_LANGUAGES.filter(language => lspSupports(language, 'workspaceSymbolProvider'));
    }

    // Looks a name up: the language servers that run know it exactly, a search for the lines that define something knows the
    // other languages. Resolves when knownProjectSymbols() has the whole answer; came() is called for each part before, so that a
    // slow server holds nothing up. signal takes the questions to the servers back.
    async function lookUpProjectSymbols(text, { signal, came = () => {} } = {}) {
        const instance = state;
        const id = instance.workspaceId;
        const entry = projectIndex();
        const word = symbolWord(text);
        const servers = symbolServers();
        // A search in a repository leaves out what Git ignores. Without one the list of files tells what belongs to the project.
        const places = entry.repositories.length ? entry.repositories.slice(0, 8).map(repo => ({ source: 'git', repo })) : [{ exclude: 'node_modules' }];
        let truncated = entry.repositories.length > 8;
        const search = async loose => {
            const pattern = INDEX_MODEL.symbolPattern(word, loose);
            if (!pattern || instance.workspaceId !== id) return [];
            const answers = await Promise.all(places.map(place => runAsyncStep(instance, () => apiClient.search(Object.assign({ q: pattern, regex: 'true', limit: SYMBOL_HITS }, place)))));
            if (answers.some(answer => answer && answer.truncated)) truncated = true;
            const hits = answers.flatMap(answer => (answer && answer.results) || []);
            return INDEX_MODEL.symbolsFromHits(hits.filter(hit => entry.repositories.length || !entry.files || entry.names.has(codeStudioDesktopPath(hit.path))), outlineRulesFor, { containerOf: SYMBOL_MODEL.receiverOf, signOf: outlineTypeSign });
        };
        const asked = servers.map(language => runWithInstance(instance, () => lspRequest(language, 'workspace/symbol', { query: word }, { timeoutMs: SYMBOL_SEARCH_MS, signal }))
            .then(list => INDEX_MODEL.symbolsFromServer(list, LSP_PROTOCOL.pathForUri, kind => SYMBOL_MODEL.signOfKind(kind, language)), () => []));
        // The servers come first in the list, whoever answers first.
        const parts = [];
        const keep = complete => {
            if (entry.symbols.size > 40) entry.symbols.clear();
            entry.symbols.set(word, { symbols: INDEX_MODEL.mergeSymbols(...parts.filter(Boolean)), complete });
        };
        const questions = asked.concat(search(false)).map((question, place) => question.then(list => {
            parts[place] = list;
            if (!list.length || (signal && signal.aborted) || instance.workspaceId !== id) return;
            keep(false);
            came();
        }));
        try {
            await Promise.all(questions);
        } catch (err) {
            entry.symbols.delete(word);
            throw err;
        }
        if (INDEX_MODEL.mergeSymbols(...parts).length < 3 && word.length > 2) parts.push(await search(true));
        // What was taken back halfway is not the whole answer.
        if (signal && signal.aborted) entry.symbols.delete(word);
        else keep(!truncated);
    }

    // A server that has just started knows more than the search did.
    on('lsp', () => projectIndex().symbols.clear());
