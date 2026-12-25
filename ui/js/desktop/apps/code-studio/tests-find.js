    // The tests of a workspace: the tools that can run them and what its source shows. There is one book for each workspace,
    // shared by its windows, so all of them show the same results. For the other parts:
    //   testBook()              { model, owners, isKnown, isCut, error, loading, runs, last, ... }, model is that of test-model.js
    //   testOwnerOf(path)       who has the tests of a file, or null: { key, dir, project, runner, whole }, one for each project
    //                           and tool. whole: the tool names no single tests. path is one of the workspace
    //   findTests()             reads the source again. Nothing is thrown, what went wrong stands in error
    //   testsAreRead()          resolves when the files that were saved last have been read too
    //   showTests(id)           something has changed: every window hears the event 'tests' soon, at most ten times a second
    // A search gives the lines that can be tests (test-scan.js), so this works on a read-only desktop too. The server cuts long
    // answers off: then the names of the files are shared out among several searches.

    const TESTS = window.CodeStudioTestRunners;
    const TEST_SCAN = window.CodeStudioTestScan;
    const TEST_EVENTS = window.CodeStudioTestEvents;
    const TEST_MODEL = window.CodeStudioTestModel;
    const TEST_NOTICES = window.CodeStudioTestNotices;
    const TEST_LANES = 4;                 // requests at a time
    const TEST_SEARCHES_MAX = 300;
    const TEST_READS_MAX = 400;           // files that are read as a whole
    const TEST_FILES_AT_ONCE = 8;         // more changed files than that: everything is read again
    const TEST_FILES_PER_STEP = 10;       // so that a key press never waits for the reading
    const TEST_REST_MS = 300;
    const TEST_AGAIN_MS = 2000;           // after a branch or a turn of Aura has changed many files
    const TEST_SLOW_MS = 4000;            // Reading took longer: it is done again only when somebody looks at the tests.
    const TEST_DRAW_MS = 100;
    const TEST_NAME = /test|spec|\.rs$/i; // Another file has no tests, so saving it asks for nothing.
    // Without a list of the files, because it could not be read, the search says which ones have tests.
    const TEST_FILES_LIKE = { go: [['go', 'a_test.go']], node: [['node', 'a.spec.js'], ['node', 'a_test.js']], python: [['pytest', 'test_a.py']], rust: [['rust', 'a.rs']] };
    const testBooks = new Map();          // The id of the workspace and its tests

    function newTestBook(id) {
        return {
            id, model: TEST_MODEL.createTestModel(), owners: [], files: new Map(), lines: new Map(),
            isKnown: false, isStale: false, seeks: null, isCut: false, error: null, loading: null, took: 0, waiting: new Set(), timer: 0, again: 0, branches: new Map(),
            drawnAt: 0, drawing: 0, drawTook: 0, names: null,
            // What tests-run.js knows about the runs
            runs: new Map(), last: new Map(), wish: null, seen: new Set(), scopes: new Map(), lastScope: undefined, turn: 0, saves: 0, savedFiles: new Set(), problems: new Map(), reading: null, replays: []
        };
    }

    function testBook(id = state.workspaceId) {
        if (!testBooks.has(id)) testBooks.set(id, newTestBook(id));
        return testBooks.get(id);
    }

    function testOwnerOf(path) { return testBook().files.get(codeStudioDesktopPath(path)) || null; }

    // The path in the workspace of a file of a project, for the requests and the tabs.
    function testFilePath(owner, file) { return projectPath(owner.dir, file); }

    function showTests(id) {
        const book = testBooks.get(id);
        if (!book || book.drawing) return;
        // Drawing never takes more than a small part of the time, however many tests there are.
        const wait = Math.max(TEST_DRAW_MS, book.drawTook * 8) - (performance.now() - book.drawnAt);
        book.drawing = setTimeout(() => {
            const begun = performance.now();
            windowsOnWorkspace(id).forEach(instance => runWithInstance(instance, () => emit('tests', { summary: testSummary() })));
            Object.assign(book, { drawing: 0, drawnAt: performance.now(), drawTook: performance.now() - begun });
        }, Math.max(0, wait));
    }

    /* ---- Reading everything ---- */

    // The names that matter for tests, null without a list. There can be very many others.
    async function namesForTests(instance, book) {
        const all = runWithInstance(instance, projectFiles);
        const count = all.length;
        if (!count) return null;
        if (book.names && book.names.all === all && book.names.count === count) return book.names.found;
        const found = [];
        const rest = workInPieces();
        for (let at = 0; at < count; at += 1) {
            if (TESTS.mattersForTests(all[at])) found.push(all[at]);
            if (at % 500 === 499) await rest();
        }
        book.names = { all, count, found };
        return found;
    }

    // What has to be searched for, one entry for each language: { runner, files }, files from the workspace on. paths: see namesForTests.
    function testSearches(projects, paths) {
        const searches = new Map();
        const put = (runner, files) => {
            const search = TEST_SCAN.testSearch({ id: runner, files });
            if (!search) return;
            const known = searches.get(search.query + search.include) || { runner, files: [] };
            known.files.push(...files);
            searches.set(search.query + search.include, known);
        };
        if (paths) {
            const byRunner = new Map();
            TESTS.testProjects(projects, paths).forEach(({ project, runners }) => runners.forEach(runner => {
                const id = ['vitest', 'jest'].includes(runner.id) ? 'node' : runner.id;
                byRunner.set(id, [...(byRunner.get(id) || []), ...runner.files.map(file => joinNames(project.dir, file))]);
            }));
            byRunner.forEach((files, id) => put(id, files));
            return [...searches.values()].map(({ runner, files }) => ({ ...TEST_SCAN.testSearch({ id: runner, files }), files }));
        }
        const kinds = new Set(projects.flatMap(project => project.kinds));
        return Object.entries(TEST_FILES_LIKE).filter(([kind]) => kinds.has(kind)).flatMap(([, some]) => some.map(([id, file]) => ({ ...TEST_SCAN.testSearch({ id, files: [file] }), files: null })));
    }

    function joinNames(dir, file) { return dir ? `${dir}/${file}` : file; }

    // The hits as Map(file -> Map(line -> text)), and whether something can be missing.
    async function readTestLines(instance, ask, projects, paths) {
        const found = { lines: new Map(), isCut: false };
        const searches = testSearches(projects, paths);
        if (!searches.length) return found;
        const { places, cut } = await codeTaskPlaces(instance, ask);
        found.isCut = cut;
        const toRead = new Set();
        let asked = 0;

        async function searchPlace({ place, search, files }) {
            asked += 1;
            const { query, include, limit } = search;
            const answer = await ask(() => apiClient.search({ q: query, regex: 'true', case: 'true', limit: String(limit), include, ...place })).catch(err => {
                if (!place.source || !isGitAnswer(err)) throw err;
                return null;
            });
            // Git has gone since the repositories were listed.
            if (!answer) return [{ place: { path: taskFolder({ path: place.repo }), exclude: 'node_modules' }, search, files }];
            const parts = answer.truncated && files ? TEST_SCAN.splitSearch(include, files) : null;
            if (parts && asked < TEST_SEARCHES_MAX) {
                parts.filter(part => !part.include).forEach(part => part.files.forEach(file => toRead.add(file)));
                return parts.filter(part => part.include).map(part => ({ place, search: { ...search, include: part.include }, files: part.files }));
            }
            // Few files, or all of the same name, which no search can tell apart.
            if (answer.truncated && files && (!parts || files.length <= TEST_FILES_AT_ONCE)) {
                files.forEach(file => toRead.add(file));
                return [];
            }
            if (answer.truncated) found.isCut = true;
            for (const hit of answer.results || []) {
                if (!hit || TODO_MODEL.isForeign(hit.path)) continue;
                const file = codeStudioDesktopPath(hit.path);
                if (search.read) toRead.add(file);
                else if (found.lines.has(file)) found.lines.get(file).set(hit.line, hit.preview);
                else found.lines.set(file, new Map([[hit.line, hit.preview]]));
            }
            return [];
        }

        const inPlace = (place, files) => (files && place.repo ? files.filter(file => file.startsWith(place.repo + '/')) : files);
        let jobs = searches.flatMap(({ files, ...search }) => places.map(place => ({ place, search, files: inPlace(place, files) }))).filter(job => !job.files || job.files.length);
        while (jobs.length) {
            const next = [];
            await treeInParallel(jobs, ask.here, async job => { next.push(...await searchPlace(job)); }, TEST_LANES);
            jobs = next;
        }
        if (toRead.size > TEST_READS_MAX) found.isCut = true;
        await treeInParallel([...toRead].slice(0, TEST_READS_MAX), ask.here, async file => {
            const text = await readTestFile(ask, file);
            if (text !== null) found.lines.set(file, linesOfTests(text));
        }, TEST_LANES);
        return found;
    }

    // null when it is gone or the server does not give it out, for example because it is too large.
    async function readTestFile(ask, file) {
        return ask(() => apiClient.file(desktopToCodeStudioPath(file))).then(answer => String(answer.content || ''), projectRefusal);
    }

    function linesOfTests(text) {
        const lines = new Map();
        text.split('\n').forEach((line, at) => { if (line.trim()) lines.set(at + 1, line); });
        return lines;
    }

    function findTests() {
        const instance = state;
        const book = testBook();
        const id = instance.workspaceId;
        if (book.loading) {
            book.isStale = true;
            return book.loading;
        }
        if (!projectsAreRead()) return Promise.resolve();
        clearTimeout(book.again);
        const load = async () => {
            const begun = performance.now();
            const ask = requestsOf(instance);
            Object.assign(book, { isStale: false, again: 0 });
            book.waiting.clear();
            try {
                await refreshProjectIndex(instance); // While it grows, the list lacks files.
                if (!ask.here()) throw workspaceChangedError(false);
                const projects = runWithInstance(instance, studioProjects);
                const { lines, isCut } = await readTestLines(instance, ask, projects, await namesForTests(instance, book));
                if (!ask.here()) throw workspaceChangedError(false);
                Object.assign(book, { lines, isCut });
                await placeTests(instance, book);
                Object.assign(book, { isKnown: true, error: null });
            } catch (err) {
                if (err.code === 'workspace_changed') book.isStale = true;
                else book.error = err;
            }
            book.took = performance.now() - begun;
            book.loading = null;
            waitForProjects(instance, book);
            showTests(id);
            // The window that was reading has gone or has turned to another workspace, or something has changed meanwhile.
            const [other] = windowsOnWorkspace(id);
            if (other) runWithInstance(other, () => (book.isStale ? findTestsSoon(book) : testsAreFound()));
        };
        book.loading = load();
        showTests(id);
        return book.loading;
    }

    // At first only the projects near the root are known. Until the others are there, nobody can say that there are no tests.
    function waitForProjects(instance, book) {
        const { loading } = projectBook(instance);
        if (book.seeks || !loading || book.owners.length) return;
        book.seeks = loading.then(async () => {
            if (book.loading) await book.loading;
            book.seeks = null;
            showTests(book.id);
        });
    }

    /* ---- Whose tests they are ---- */

    // Puts what was read into the model. changed: only these files, else everything.
    async function placeTests(instance, book, changed = null) {
        // The window can turn to another workspace while the names are sorted out.
        const projects = runWithInstance(instance, studioProjects);
        const { names } = projectIndex(instance);
        const known = await namesForTests(instance, book);
        const paths = known ? [...known] : [...book.lines.keys()];
        // A new file is not in the list of files yet.
        if (changed && known) paths.push(...changed.filter(file => book.lines.has(file) && !names.has(file)));
        const python = [...book.lines].filter(([file]) => file.endsWith('.py')).flatMap(([file, lines]) => Array.from(lines, ([line, text]) => ({ file, line, text })));
        const found = TESTS.testProjects(projects, paths, { lines: python });
        book.owners = found.flatMap(({ project, runners }) => runners.map(runner => ({
            key: `${project.dir}|${runner.id}`, dir: project.dir, project, runner, whole: !runner.can.one && !runner.can.file && !runner.can.live,
            caseOf: (tests, event) => TEST_SCAN.caseOf(runner, tests, event),
            unitOf: ({ file, place }) => TESTS.testUnit(runner.id, file, place)
        })));
        book.files = new Map(book.owners.flatMap(owner => owner.runner.files.map(file => [joinNames(owner.dir, file), owner])));
        const { model } = book;
        model.owners(book.owners);
        const steps = book.owners.flatMap(owner => {
            const files = owner.runner.files.filter(file => book.lines.has(joinNames(owner.dir, file)) && (!changed || changed.includes(joinNames(owner.dir, file))));
            const there = new Set(files);
            const gone = [...new Set(model.known(owner.key).filter(test => !there.has(test.file) && (!changed || changed.includes(joinNames(owner.dir, test.file)))).map(test => test.file))].filter(Boolean);
            const list = gone.length ? [{ owner, files: gone, tests: [] }] : [];
            for (let at = 0; at < files.length; at += TEST_FILES_PER_STEP) list.push({ owner, files: files.slice(at, at + TEST_FILES_PER_STEP) });
            return list;
        });
        const rest = workInPieces();
        for (const { owner, files, tests } of steps) {
            const lines = files.flatMap(file => Array.from(book.lines.get(joinNames(owner.dir, file)) || [], ([line, text]) => ({ file, line, text })));
            model.discover(owner.key, tests || TEST_SCAN.testsInLines(owner.runner, lines), files);
            await rest();
        }
    }

    /* ---- Single files ---- */

    function testFilesChanged(paths) {
        const book = testBook();
        const files = paths.map(codeStudioDesktopPath).filter(file => book.files.has(file) || TEST_NAME.test(file));
        if (!files.length || !book.isKnown && !book.loading) return;
        files.forEach(file => book.waiting.add(file));
        clearTimeout(book.timer);
        book.timer = setTimeout(bind(readChangedTests), TEST_REST_MS);
    }

    async function readChangedTests() {
        const instance = state;
        const book = testBook();
        clearTimeout(book.timer);
        if (book.loading || !book.waiting.size) return;    // While everything is read, the files wait.
        const files = [...book.waiting];
        book.waiting.clear();
        if (files.length > TEST_FILES_AT_ONCE) {
            findTestsSoon(book);
            return;
        }
        const ask = requestsOf(instance);
        try {
            const texts = await Promise.all(files.map(file => readTestFile(ask, file)));
            files.forEach((file, at) => (texts[at] === null ? book.lines.delete(file) : book.lines.set(file, linesOfTests(texts[at]))));
            await placeTests(instance, book, files);
        } catch (err) {
            if (err.code !== 'workspace_changed') book.error = err;
            else files.forEach(file => book.waiting.add(file));
        }
        showTests(book.id);
    }

    async function testsAreRead() {
        const book = testBook();
        if (book.loading) await book.loading;
        if (book.waiting.size && state.workspaceId === book.id) await readChangedTests();
    }

    // The text that was just saved is known, so nobody has to ask for it.
    function takeSavedTests(tab, path) {
        const book = testBook();
        const file = codeStudioDesktopPath(path);
        if (!book.isKnown || !(book.files.has(file) || TEST_NAME.test(file))) return;
        book.lines.set(file, linesOfTests(String(tab.saved)));
        placeTests(state, book, [file]).then(() => showTests(book.id));
    }

    /* ---- When to look again ---- */

    // In a large project only when somebody looks: a search through thousands of files is nothing for every change.
    function findTestsSoon(book) {
        book.isStale = true;
        if (book.took > TEST_SLOW_MS && !windowsOnWorkspace(book.id).some(instance => runWithInstance(instance, () => viewIsVisible('tests')))) return;
        clearTimeout(book.again);
        book.again = setTimeout(() => {
            const [instance] = windowsOnWorkspace(book.id);
            if (instance) runWithInstance(instance, () => { findTests(); });
        }, TEST_AGAIN_MS);
    }

    function testsAreLookedAt() {
        const book = testBook();
        if (book.isStale || book.error) findTests();
    }

    function forgetUnusedTests() {
        testBooks.forEach((book, id) => {
            if (windowsOnWorkspace(id).length) return;
            [book.timer, book.again, book.drawing].forEach(clearTimeout);
            testBooks.delete(id);
        });
    }

    on('workspace', (_detail, instance) => {
        forgetUnusedTests();
        if (!instance.testsWatched) {
            instance.testsWatched = true;
            registerDisposer(() => setTimeout(forgetUnusedTests));
        }
        showTests(instance.workspaceId);
    });
    // Every window hears of the projects, and one of them reads for all.
    on('projects', () => { if (windowsOnWorkspace(state.workspaceId)[0] === state) findTests(); });
    on('file-save', ({ tab, path }) => takeSavedTests(tab, path));
    on('files-changed', ({ paths }) => {
        if (windowsOnWorkspace(state.workspaceId)[0] !== state) return;
        const book = testBook();
        const isFolder = path => !/\.[^/]*$/.test(path);
        if (!paths || paths.some(isFolder)) findTestsSoon(book);
        else testFilesChanged(paths);
    });
    on('agent-turn', event => { if (event && event.phase === 'end' && windowsOnWorkspace(state.workspaceId)[0] === state) findTestsSoon(testBook()); });
    on('git-status', ({ isRepo, repository, branch }) => {
        const { branches } = testBook();
        const before = branches.get(repository);
        if (!isRepo) return;
        branches.set(repository, branch);
        if (before !== undefined && before !== branch) findTestsSoon(testBook());
    });
