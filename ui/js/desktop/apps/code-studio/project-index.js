    // The files of the workspace as one list, and the symbols that are defined in them. There is one list for each workspace,
    // shared by its windows. For the other parts:
    //   projectFiles()          the names of all files from the workspace on, such as src/app.ts; empty until the list is there
    //   refreshProjectIndex()   resolves when the list is as fresh as it needs to be. isMissed: somebody looks for a file that is
    //                           not in it, so it is read again at once unless that takes long
    //   followProjectIndex(fn)  the same, and calls fn() when there is more to see
    // The names come in pieces while the workspace still looks (GET /files/list). The first list can be searched while it
    // grows, a later one takes the place of the one before when it is whole.

    const INDEX_MODEL = window.CodeStudioProjectIndexModel;
    const INDEX_FRESH_MS = 10000;
    const INDEX_QUICK_MS = 1500;
    const INDEX_DRAW_MS = 250;
    const SYMBOL_HITS = 400;
    const SYMBOL_SEARCH_MS = 2000;
    const projectIndexes = new Map(); // The id of the workspace and its list

    function projectIndex(instance = state) {
        const id = instance.workspaceId;
        if (!projectIndexes.has(id)) {
            projectIndexes.set(id, { files: null, names: new Set(), repositories: [], unreadable: null, partial: '', error: '', at: 0, took: 0, changed: true, loading: null, growing: false, stop: null, symbols: new Map() });
        }
        return projectIndexes.get(id);
    }

    function projectFiles() {
        const { files } = projectIndex();
        return files ? files.paths : [];
    }

    // Long work in pieces, so that a key press never waits for it: await rest() between two pieces.
    function workInPieces() {
        let until = performance.now() + 8;
        return async () => {
            if (performance.now() < until) return;
            await new Promise(done => { setTimeout(done); });
            until = performance.now() + 8;
        };
    }

    async function loadProjectIndex(instance, entry) {
        const started = performance.now();
        const before = entry.files;
        const rest = workInPieces();
        const list = { files: PALETTE_MODEL.newFileIndex(), names: new Set() };
        const read = []; // The new names, as long as the list before may be the same.
        let end = null;
        const add = async paths => {
            for (let at = 0; at < paths.length; at += 200) {
                const piece = paths.slice(at, at + 200);
                PALETTE_MODEL.addFiles(list.files, piece);
                piece.forEach(name => list.names.add(name));
                await rest();
            }
        };
        const take = async answer => {
            if (!answer.paths) end = answer;
            else if (before) answer.paths.forEach(name => read.push(name));
            else {
                if (!entry.files) Object.assign(entry, list, { growing: true });
                await add(answer.paths);
            }
            await rest();
        };
        entry.stop = new AbortController();
        let trouble = null;
        await runWithInstance(instance, () => apiClient.fileList(take, entry.stop.signal)).catch(err => { trouble = err; });
        if (!trouble && (!end || end.reason === 'failed')) trouble = Object.assign(new Error((end && end.error) || tr('codeStudio.indexBroken', 'The list of files broke off.')), { code: (end && end.code) || '' });
        // A piece of a list is better than none, and worse than the whole one of before.
        if (trouble && (before || !entry.files)) throw trouble;
        if (before) {
            let same = before.count === read.length;
            for (let i = 0; same && i < read.length; i += 1) {
                same = read[i] === before.paths[i];
                if (i % 1000 === 999) await rest();
            }
            if (!same) {
                await add(read);
                Object.assign(entry, list);
                entry.symbols.clear();
            }
        } else Object.assign(entry, list);
        const repositories = (end && end.repositories) || [];
        const partial = trouble ? 'broken' : end.complete ? '' : end.reason;
        if (partial !== entry.partial || JSON.stringify(repositories) !== JSON.stringify(entry.repositories)) entry.symbols.clear();
        entry.partial = partial;
        entry.repositories = repositories;
        entry.unreadable = (end && end.unreadable && end.unreadable.count && end.unreadable) || null;
        entry.took = performance.now() - started;
        if (trouble) throw trouble;
    }

    // Reads the list when there is none or when it can be out of date. A large project is read less often. Nothing is thrown:
    // what went wrong stands in error, and the last list stays.
    function refreshProjectIndex(instance = state, { isMissed = false } = {}) {
        if (!isLiveInstance(instance)) return Promise.resolve();
        watchIndex(instance);
        const entry = projectIndex(instance);
        const age = Date.now() - entry.at;
        if (entry.loading) return entry.loading;
        const isFresh = !(isMissed && entry.took < INDEX_QUICK_MS) && age < Math.max(INDEX_FRESH_MS, entry.took * 20);
        if (entry.files && !entry.changed && isFresh) return Promise.resolve();
        entry.changed = false;
        entry.loading = loadProjectIndex(instance, entry).then(() => { entry.error = ''; }, err => {
            entry.error = runWithInstance(instance, () => errorText(err));
            entry.changed = true;
        }).then(() => Object.assign(entry, { at: Date.now(), loading: null, growing: false, stop: null }));
        return entry.loading;
    }

    // Reads the list when it has to, and calls draw() while the first one grows and when it is there.
    function followProjectIndex(draw, options) {
        const entry = projectIndex();
        const loading = refreshProjectIndex(state, options);
        let shown = entry.files ? entry.files.count : 0;
        const timer = setInterval(() => {
            if (!entry.growing || entry.files.count === shown) return;
            shown = entry.files.count;
            draw();
        }, INDEX_DRAW_MS);
        return loading.then(() => {
            clearInterval(timer);
            draw();
        });
    }

    // A window that closes or changes its workspace leaves a list behind that nobody needs.
    function forgetUnusedIndexes() {
        const used = new Set(Array.from(instances.values(), instance => instance.workspaceId));
        projectIndexes.forEach((entry, id) => {
            if (used.has(id)) return;
            projectIndexes.delete(id);
            if (entry.stop) entry.stop.abort();
        });
    }

    // From the first question on, which can come before the window has started.
    function watchIndex(instance) {
        if (instance.indexWatched) return;
        instance.indexWatched = true;
        runWithInstance(instance, () => registerDisposer(() => setTimeout(forgetUnusedIndexes)));
    }

    // The list is read ahead, so that the first Ctrl+P does not have to wait.
    on('workspace', () => {
        const instance = state;
        const id = instance.workspaceId;
        forgetUnusedIndexes();
        setTimeout(bindInstance(instance, () => { if (instance.workspaceId === id) refreshProjectIndex(); }), 1500);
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
            const exact = length === word.length;
            const complete = found.complete && (exact || PALETTE_MODEL.findSymbols(found.symbols, text, 1).total > 0);
            return { ...found, symbols: INDEX_MODEL.mergeSymbols(openFileSymbols(), found.symbols), complete, finished: complete || (exact && found.finished) };
        }
        return { symbols: openFileSymbols(), complete: word.length < 2, finished: word.length < 2 };
    }

    // The language servers that run now and know the symbols of the whole project.
    function symbolServers() {
        return LSP_LANGUAGES.filter(language => lspSupports(language, 'workspaceSymbolProvider'));
    }

    // Search all known repositories, at most eight requests at a time. A finished search can have partial coverage.
    async function lookUpProjectSymbols(text, { signal, came = () => {} } = {}) {
        const instance = state;
        const here = sameWorkspace(instance);
        const entry = projectIndex();
        const word = symbolWord(text);
        if (!entry.files || entry.loading || entry.changed) await refreshProjectIndex(instance);
        if (!here() || signal?.aborted) return;
        const previous = entry.symbols.get(word);
        if (previous?.complete) return;
        const repositories = entry.repositories;
        const places = repositories.length ? repositories.map(repo => ({ source: 'git', repo })) : [{ exclude: 'node_modules' }];
        const found = { symbols: [], searched: 0, total: repositories.length, complete: false, finished: false };
        if (entry.symbols.size > 40) entry.symbols.clear();
        entry.symbols.set(word, found);
        const current = () => !signal?.aborted && here() && entry.symbols.get(word) === found;
        let truncated = !!(entry.partial || entry.unreadable || entry.error);
        const parts = [];
        const publish = () => {
            if (!current()) return;
            found.symbols = INDEX_MODEL.mergeSymbols(...parts.filter(Boolean));
            came();
        };
        const search = async loose => {
            const pattern = INDEX_MODEL.symbolPattern(word, loose);
            if (!pattern) return;
            for (let i = 0; i < places.length && current(); i += 8) {
                const answers = await Promise.all(places.slice(i, i + 8).map(place => runAsyncStep(instance, () =>
                    apiClient.search({ q: pattern, regex: 'true', limit: SYMBOL_HITS, ...place }, signal))));
                if (!current()) return;
                const hits = answers.flatMap(answer => answer?.results || []);
                if (answers.some(answer => !answer || answer.truncated) || hits.some(hit => hit.preview_truncated)) truncated = true;
                if (!loose) found.searched += answers.length;
                parts.push(INDEX_MODEL.symbolsFromHits(hits.filter(hit => repositories.length || !entry.files || entry.names.has(codeStudioDesktopPath(hit.path))), outlineRulesFor, { containerOf: SYMBOL_MODEL.receiverOf, signOf: outlineTypeSign }));
                publish();
            }
        };
        const servers = runWithInstance(instance, symbolServers);
        parts.length = servers.length;
        const asked = servers.map((language, index) => runWithInstance(instance, () => lspRequest(language, 'workspace/symbol', { query: word }, { timeoutMs: SYMBOL_SEARCH_MS, signal }))
            .then(list => {
                parts[index] = INDEX_MODEL.symbolsFromServer(list, LSP_PROTOCOL.pathForUri, kind => SYMBOL_MODEL.signOfKind(kind, language));
                publish();
            }, () => { truncated = true; }));
        try {
            await Promise.all([...asked, search(false)]);
            if (current() && found.symbols.length < 3 && word.length > 2) await search(true);
            if (current()) {
                found.finished = true;
                found.complete = !truncated;
            }
        } finally {
            if (!found.finished && entry.symbols.get(word) === found) {
                if (previous?.finished) entry.symbols.set(word, previous);
                else entry.symbols.delete(word);
            }
        }
    }

    // A server that has just started knows more than the search did.
    on('lsp', () => projectIndex().symbols.clear());
