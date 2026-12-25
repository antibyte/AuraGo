    // The tasks in the code (TODO, FIXME ...) as the server finds them. There is one list for each workspace, shared by its
    // windows, by the view in todo-view.js and by the start page. What counts as a task is in todo-model.js.
    //
    //   codeTasks()                  the list with everything that is known about it, see newCodeTasks()
    //   refreshCodeTasks()           reads it anew; what is known stays until the answer is there
    //   codeTaskFilesChanged(id, paths)   asks again only for these files of the workspace
    //
    // In a repository the search leaves out what Git ignores. Where there is none, the usual folders of dependencies are left
    // out, and generated files can be among the hits: that is what "loose" tells.

    const TODO_MODEL = window.CodeStudioTodoModel;
    const TASK_HITS = 2000;          // the most the server lists for one place
    const TASK_LANES = 4;            // requests at a time
    const TASK_REPOSITORIES = 24;
    const TASK_LOOSE_PLACES = 24;    // files and folders beside the repositories
    const TASK_LOOSE_FOLDERS = 12;   // folders that are listed to find them
    const TASK_FILES_AT_ONCE = 8;    // more changed files than that: everything is read anew
    const TASK_FRESH_MS = 10000;
    const TASK_REST_MS = 300;
    const codeTaskLists = new Map(); // The id of the workspace and its list

    function newCodeTasks() {
        return {
            files: [], known: false,
            tags: '',        // what was asked for last
            cut: false,      // a place had more hits than the server lists, or there were too many places
            loose: false,    // a folder without Git was searched
            error: null, stale: true, at: 0, loading: null,
            repositories: [], branches: new Map(), waiting: new Set(), timer: 0
        };
    }

    function codeTasks(instance = state) {
        const id = instance.workspaceId;
        if (!codeTaskLists.has(id)) {
            const used = new Set(Array.from(instances.values(), other => other.workspaceId));
            codeTaskLists.forEach((_, other) => { if (!used.has(other)) codeTaskLists.delete(other); });
            codeTaskLists.set(id, newCodeTasks());
        }
        return codeTaskLists.get(id);
    }

    function codeTaskTags() { return TODO_MODEL.readTags(editorSettings().taskTags); }

    function taskSearch(tags, place) {
        return { q: TODO_MODEL.taskQuery(tags), regex: 'true', whole: 'true', case: 'true', limit: String(TASK_HITS), ...place };
    }

    /* ---- Where to look ---- */

    const taskFolder = repository => (repository.path ? joinPath(WORKSPACE_ROOT, repository.path) : WORKSPACE_ROOT);
    const isGitAnswer = err => /^git_/.test(GIT_MODEL.errorCode(err) || '');

    // Every repository for itself, because the search in one ends where another begins, and what lies beside them.
    async function codeTaskPlaces(instance, ask) {
        let repositories = [];
        if (workspaceHas('git', instance)) {
            try {
                repositories = GIT_MODEL.normalizeRepositories(await ask(() => apiClient.gitRepositories()));
            } catch (err) {
                if (!isGitAnswer(err)) throw err; // Without Git on the host the files can be searched all the same.
            }
        }
        repositories = repositories.filter(repository => !TODO_MODEL.isForeign(taskFolder(repository) + '/.'));
        if (!repositories.length) return { repositories, places: [{ exclude: 'node_modules' }], cut: false };
        const places = repositories.slice(0, TASK_REPOSITORIES).map(repository => ({ source: 'git', repo: repository.path }));
        let cut = repositories.length > places.length;
        if (repositories.some(repository => !repository.path)) return { repositories, places, cut };
        const roots = repositories.map(taskFolder);
        const waiting = [WORKSPACE_ROOT];
        const beside = [];
        for (let read = 0; waiting.length && read < TASK_LOOSE_FOLDERS; read += 1) {
            const folder = waiting.shift();
            const answer = await ask(() => apiClient.files(folder));
            const found = TODO_MODEL.placesBeside((answer && answer.files) || [], roots);
            beside.push(...found.places);
            waiting.push(...found.folders);
        }
        cut = cut || waiting.length > 0 || beside.length > TASK_LOOSE_PLACES;
        return { repositories, places: places.concat(beside.slice(0, TASK_LOOSE_PLACES).map(path => ({ path, exclude: 'node_modules' }))), cut };
    }

    // The hits of one place. Git may be gone since the repositories were listed; then the folder is searched without it.
    async function searchTaskPlace(ask, tags, place) {
        try {
            const answer = await ask(() => apiClient.search(taskSearch(tags, place)));
            const results = (answer && answer.results) || [];
            return { results: place.source ? results : results.filter(hit => hit && !TODO_MODEL.isForeign(hit.path)), cut: !!(answer && answer.truncated), loose: !place.source };
        } catch (err) {
            if (!place.source || !isGitAnswer(err)) throw err;
            return searchTaskPlace(ask, tags, { path: place.path || taskFolder({ path: place.repo }), exclude: 'node_modules' });
        }
    }

    async function searchCodeTasks(instance, tags) {
        const ask = requestsOf(instance);
        const { repositories, places, cut } = await codeTaskPlaces(instance, ask);
        const answers = [];
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(TASK_LANES, places.length) }, async () => {
            while (next < places.length) {
                const at = next;
                next += 1;
                answers[at] = await searchTaskPlace(ask, tags, places[at]);
            }
        }));
        const read = TODO_MODEL.taskReader(tags);
        return {
            files: TODO_MODEL.readList(answers.flatMap(answer => answer.results), read), repositories,
            cut: cut || answers.some(answer => answer.cut), loose: answers.some(answer => answer.loose)
        };
    }

    /* ---- Reading ---- */

    // Nothing is thrown: what went wrong stands in error, and the last list stays.
    function refreshCodeTasks(instance = state) {
        const entry = codeTasks(instance);
        const { workspaceId } = instance;
        if (entry.loading) return entry.loading;
        const { tags, text } = codeTaskTags();
        entry.stale = false;
        entry.tags = text;
        entry.waiting.clear();
        entry.loading = searchCodeTasks(instance, tags).then(found => {
            Object.assign(entry, found, { known: true, error: null });
        }, err => {
            // The window that asked shows another workspace by now. Another one that still needs the list asks again.
            if (err && err.code === 'workspace_changed') entry.stale = true;
            else entry.error = err;
        }).then(() => {
            entry.at = Date.now();
            entry.loading = null;
            if (entry.waiting.size) readChangedTaskFiles(workspaceId);
            showCodeTasks(workspaceId);
        });
        showCodeTasks(workspaceId);
        return entry.loading;
    }

    // For the moment in which the list comes on screen: it is shown at once and read again when it is no longer fresh.
    function codeTasksOpened() {
        const entry = codeTasks();
        if (entry.stale || Date.now() - entry.at > TASK_FRESH_MS) refreshCodeTasks();
    }

    function codeTasksAreOld(workspaceId) {
        const entry = codeTaskLists.get(workspaceId);
        if (!entry) return;
        entry.stale = true;
        showCodeTasks(workspaceId);
    }

    // Draws the list wherever it is on screen, and reads it when it is old there.
    function showCodeTasks(workspaceId) {
        windowsOnWorkspace(workspaceId).forEach(instance => runWithInstance(instance, () => {
            renderCodeTasks();
            refreshStartPage('tasks');
        }));
    }

    /* ---- Single files ---- */

    function codeTaskFilesChanged(workspaceId, paths) {
        const entry = codeTaskLists.get(workspaceId);
        if (!entry || !paths.length || (!entry.known && !entry.loading)) return;
        paths.forEach(path => entry.waiting.add(path));
        clearTimeout(entry.timer);
        entry.timer = setTimeout(() => readChangedTaskFiles(workspaceId), TASK_REST_MS);
    }

    async function readChangedTaskFiles(workspaceId) {
        const entry = codeTaskLists.get(workspaceId);
        const [instance] = windowsOnWorkspace(workspaceId);
        if (!entry || !instance || entry.loading || !entry.waiting.size) return; // While all of it is read, the files wait.
        const paths = Array.from(entry.waiting);
        entry.waiting.clear();
        if (paths.length > TASK_FILES_AT_ONCE) {
            codeTasksAreOld(workspaceId);
            return;
        }
        const { tags, text } = codeTaskTags();
        const ask = requestsOf(instance);
        const answers = await Promise.all(paths.map(path => {
            const repository = GIT_MODEL.repositoryOf(path, entry.repositories);
            return searchTaskPlace(ask, tags, repository ? { source: 'git', repo: repository.path, path } : { path }).then(answer => answer.results, err => (err && err.status === 404 ? [] : null));
        }));
        if (entry.loading || entry.tags !== text) return;
        // Without an answer the old tasks of a file stay, and the next look reads everything.
        if (answers.includes(null)) entry.at = 0;
        const read = TODO_MODEL.taskReader(tags);
        const known = paths.filter((_, index) => answers[index]);
        entry.files = TODO_MODEL.replacePaths(entry.files, known, TODO_MODEL.readList(answers.flatMap(results => results || []), read));
        showCodeTasks(workspaceId);
    }

    // An entry has another path or is gone. No request: its tasks are known.
    function codeTaskPathMoved(workspaceId, from, to) {
        const entry = codeTaskLists.get(workspaceId);
        if (!entry || !entry.known) return;
        const files = to ? TODO_MODEL.movePath(entry.files, from, to) : TODO_MODEL.replacePaths(entry.files, [from], []);
        if (files === entry.files || (!to && files.length === entry.files.length)) return;
        entry.files = files;
        showCodeTasks(workspaceId);
    }

    /* ---- What makes it old ---- */

    on('file-save', ({ path }) => codeTaskFilesChanged(state.workspaceId, [path]));
    on('files-changed', change => {
        const { paths, gone } = change;
        gone.forEach(path => codeTaskPathMoved(state.workspaceId, path));
        if (paths) codeTaskFilesChanged(state.workspaceId, textsToRead(change).filter(path => !gone.includes(path)));
        else codeTasksAreOld(state.workspaceId);
    });
    on('agent-turn', event => { if (event && event.phase === 'end') codeTasksAreOld(state.workspaceId); });
    on('workspace', () => {
        const entry = codeTasks();
        if (Date.now() - entry.at > TASK_FRESH_MS) entry.stale = true;
        renderCodeTasks();
    });
    // Another branch has other files. After a failure an answer of Git says that the workspace can be reached again.
    on('git-status', ({ isRepo, repository, branch }) => {
        const entry = codeTasks();
        const before = entry.branches.get(repository);
        if (isRepo) entry.branches.set(repository, branch);
        if ((isRepo && before !== undefined && before !== branch) || (entry.error && !entry.loading && Date.now() - entry.at > TASK_FRESH_MS)) codeTasksAreOld(state.workspaceId);
    });
    on('settings', ({ source }) => {
        const entry = codeTasks();
        if (source === 'editor' && !entry.stale && entry.tags !== codeTaskTags().text) codeTasksAreOld(state.workspaceId);
    });
