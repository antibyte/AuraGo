    // The file .code-studio/run.json as it stands in the workspace. run-config.js and run-start-model.js know its content,
    // projects.js reads it. For the other parts of the run view:
    //   changeRunConfig(dir, change)   resolves with what changeConfig() says about the file as it is now: only 'ok' has written
    //                                  something. Also { kind: 'typed', tab }: somebody is editing it here, or
    //                                  { kind: 'unread', text }. It rejects when the server refuses. dir: the folder it lies in
    //   runConfigTrouble(dir)          why its entries are not there, or not all of them: { key, text, action }, else null
    //   runConfigTroubles()            that of all projects
    //   runConfigIsTyped(dir)          it is open here with text nobody has saved
    //   openRunConfig(dir, line)       opens it in the editor, of the active project without dir
    //   hasRunConfig()                 whether there is one to open without dir
    // The file belongs to the user and to Git: it is written with the version it was read in, so nobody's change is lost.

    const RUN_CONFIG_TRIES = 4;

    function runConfigTab(dir) {
        const path = desktopToCodeStudioPath(runConfigOf(dir).path);
        return state.openTabs.find(tab => isSourceTab(tab) && tab.path === path) || null;
    }

    function runConfigIsTyped(dir) {
        const tab = runConfigTab(dir);
        return !!tab && !!tab.modified;
    }

    async function changeRunConfig(dir, change) {
        const instance = state;
        const ask = requestsOf(instance);
        const { path } = runConfigOf(dir);
        const typed = runConfigTab(dir);
        if (typed && (typed.modified || typed.conflict)) return { kind: 'typed', tab: typed };
        for (let tries = 1; ; tries += 1) {
            const read = await ask(() => readTabFile(instance, desktopToCodeStudioPath(path)));
            if (!read) throw workspaceChangedError(false);
            if (read.problem) return { kind: 'unread', text: readProblemLine({ path }, read.problem) };
            const text = read.gone ? '' : String(read.file.content || '');
            const result = RUN_START.changeConfig(text, change);
            if (result.kind !== 'ok') return result;
            if (result.text === text) return result;
            try {
                const saved = await ask(() => apiClient.writeFile(path, result.text, false, read.gone ? '' : read.file.sha));
                runWithInstance(instance, () => takeRunConfig(dir, result.text, saved && saved.sha));
                return result;
            } catch (err) {
                // Somebody else has written it since. The change is made in what stands there now.
                if (err.code !== 'file_changed' || tries >= RUN_CONFIG_TRIES) throw err;
            }
        }
    }

    // Every window knows it at once; the tree, Git and an open tab hear of the file as of any other.
    function takeRunConfig(dir, text, sha) {
        const book = projectBook();
        const path = projectPath(dir, RUN_CONFIG.CONFIG_NAME);
        book.written.set(dir, book.writes += 1);
        if (book.projects) showProjects(state.workspaceId, book, { projects: book.projects, configs: new Map(book.configs).set(dir, { path, ...RUN_CONFIG.parseRunConfig(text), sha }) });
        filesChangedOnDisk([path]);
    }

    /* ---- What is wrong with it ---- */

    function runConfigTroubles() {
        return Array.from(projectBook().configs.keys(), runConfigTrouble).filter(Boolean);
    }

    function runConfigTrouble(dir) {
        const { problems, config } = runConfigOf(dir);
        const problem = problems[0];
        if (!problem) return null;
        const name = (dir ? RUNS.cleanLabel(dir, 60) + '/' : '') + 'run.json';
        const { line, index } = problem;
        const text = problem.kind === 'version' ? tr('codeStudio.runConfigNewer', '{{name}} was written by a newer AuraGo and is not changed here.', { name })
            : problem.kind === 'entry' ? tr('codeStudio.runConfigEntry', 'Entry {{number}} in {{name}} cannot be used: it has no command, or its id is there twice.', { number: formatNumber(index + 1), name })
                : line ? tr('codeStudio.runConfigBroken', '{{name}} cannot be read (line {{line}}).', { name, line: formatNumber(line) }) : tr('codeStudio.runConfigBrokenPlain', '{{name}} cannot be read.', { name });
        return { key: 'trouble:' + dir, text, writable: !!config, action: { id: 'open-config', icon: 'file', label: tr('codeStudio.runConfigOpen', 'Open file'), run: () => openRunConfig(dir, line) } };
    }

    // The one of the active project, else the one of the workspace. null when neither has one.
    function runConfigHome() {
        const project = activeProject();
        const has = dir => projectBook().configs.has(dir) && runConfigOf(dir).sha !== null;
        return project && has(project.dir) ? project.dir : has('') ? '' : null;
    }

    function hasRunConfig() { return runConfigHome() !== null; }

    function openRunConfig(dir = runConfigHome(), line = 0) {
        const config = dir === null ? null : runConfigOf(dir);
        if (!config || config.sha === null) {
            flashStatus(tr('codeStudio.runNoConfig', 'This project has no entries of its own yet.'), 4000);
            return;
        }
        const path = desktopToCodeStudioPath(config.path);
        if (line) openSearchResult(path, line);
        else openFile(path, true);
    }
