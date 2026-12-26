    // What has to be read before something is debugged, because only the disk knows it. All of them are asked with requestsOf().
    // An answer that does not come changes a detail of the start and never prevents it, unless the window has turned to another
    // workspace.
    //   debugFileText(instance, ask, path) -> text or null     what is on the disk: the text of the tab, which is saved by then
    //   debugGoMains(ask, folder) -> number                    the files in this folder, and not below it, that are a program of
    //                                                          their own together with the others there
    //   goBuildsFolder(instance, ask, path) -> bool            the program of this Go file is its whole folder, and not the file alone
    //   debugPytestSettings(ask, project)                      what the project gives to every start of pytest
    //   debugTestPackages(dir) -> [folder]                     the folders with Go tests in the module in dir, from the workspace on

    const DEBUG_GO_LINES = '^func[[:space:]]+main[(]|^//go:build|^package[[:space:]]';
    const DEBUG_GO_LINES_MAX = 400;
    const DEBUG_PYTEST_FILES = ['pytest.ini', '.pytest.ini', 'pyproject.toml', 'tox.ini', 'setup.cfg'];
    const DEBUG_GO = window.CodeStudioDebugLaunchGo;
    const DEBUG_PYTHON = window.CodeStudioDebugLaunchPython;

    async function debugFact(ask, read, otherwise) {
        try {
            return await read();
        } catch (err) {
            if (!ask.here()) throw err;
            return otherwise;
        }
    }

    async function debugFileText(instance, ask, path) {
        const tab = instance.openTabs.find(other => other.path === path && !isVirtualTab(other));
        const doc = tab && !tab.modified ? runWithInstance(instance, () => tabDoc(tab)) : null;
        return doc ? doc.toString() : debugFact(ask, () => readTestFile(ask, codeStudioDesktopPath(path)), null);
    }

    // A file that is built alone says nothing about its neighbours: "//go:build ignore" stands above many small helpers.
    async function debugGoMains(ask, folder) {
        const answer = await debugFact(ask, () => ask(() => apiClient.search({ q: DEBUG_GO_LINES, regex: 'true', case: 'true', limit: String(DEBUG_GO_LINES_MAX), include: '*.go', path: folder })), null);
        const files = new Map();
        for (const hit of answer && answer.results || []) {
            if (!hit || hit.path.endsWith('_test.go') || codeStudioDesktopPath(parentPath(hit.path)) !== codeStudioDesktopPath(folder)) continue;
            files.set(hit.path, [...(files.get(hit.path) || []), hit]);
        }
        return Array.from(files.values(), hits => hits.sort((a, b) => a.line - b.line).map(({ preview }) => String(preview).trim()).join('\n'))
            .filter(text => DEBUG_GO.isGoProgram(text) && /^func\s+main\(/m.test(text) && !DEBUG_GO.isBuiltAlone(text)).length;
    }

    async function goBuildsFolder(instance, ask, path) {
        const text = await debugFileText(instance, ask, path);
        if (text === null) return false;
        const mains = await debugGoMains(ask, parentPath(path));
        const { dir = '', module = '' } = runWithInstance(instance, () => projectOfPath(path)) || {};
        const { launch } = DEBUG_GO.goFileLaunch({ path, text, mains, folder: projectPath(dir), module });
        return !!launch && launch.program !== path;
    }

    async function debugPytestSettings(ask, project) {
        const dir = project ? project.dir : '';
        const files = new Set(projectFiles());
        const names = DEBUG_PYTEST_FILES.map(name => joinNames(dir, name)).filter(name => (files.size ? files.has(name) : !!project && project.manifests.some(manifest => name === joinNames(dir, manifest))));
        const texts = await Promise.all(names.map(name => debugFact(ask, () => readTestFile(ask, name), null)));
        return DEBUG_PYTHON.pytestSettings(Object.fromEntries(names.map((name, index) => [name, texts[index]])));
    }

    function debugTestPackages(dir) {
        const folders = Array.from(testBook().files).filter(([path, owner]) => owner.dir === dir && path.endsWith('_test.go')).map(([path]) => path.split('/').slice(0, -1).join('/'));
        return [...new Set(folders)].sort((a, b) => a.localeCompare(b));
    }
