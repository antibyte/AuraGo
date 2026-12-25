    // Which programs the workspace has: compilers, package managers, Docker. The answer of the server is kept for each
    // workspace and shared by its windows. For the other parts:
    //   workspaceTools({ refresh })     resolves with { tools: { go: true, … }, image_outdated }. It rejects when nobody knows,
    //                                   with an error for codeText('run', err); container_not_running starts nothing
    //   hasTool(name)                   true, false, or null while it is not known. It never asks by itself
    //   toolRemedy(tool, { project })   what helps, see remedyFor() in tools-model.js; for this workspace and project
    //   registerToolSetup(tool, command)  this command installs a tool in the home folder, so remedyFor() can offer it
    //   event 'tools'                   the answer has changed. { tools, image_outdated }

    const TOOLS_MODEL = window.CodeStudioToolsModel;
    const TOOLS_FRESH_MS = 5 * 60 * 1000;   // The server keeps its answer as long.
    const toolBooks = new Map();            // The id of the workspace and { answer, at, loading }
    const toolSetups = {};

    function toolBook(id = state.workspaceId) {
        if (!toolBooks.has(id)) toolBooks.set(id, { answer: null, at: 0, loading: null });
        return toolBooks.get(id);
    }

    function workspaceTools({ refresh = false } = {}) {
        const instance = state;
        const id = instance.workspaceId;
        const book = toolBook();
        if (book.loading && !refresh) return book.loading;
        if (!refresh && book.answer && Date.now() - book.at < TOOLS_FRESH_MS) return Promise.resolve(book.answer);
        const loading = requestsOf(instance)(() => api('/api/code-studio/tools' + (refresh ? '?refresh=1' : ''))).then(answer => {
            const known = JSON.stringify(book.answer);
            Object.assign(book, { answer: { tools: answer.tools || {}, image_outdated: answer.image_outdated === true }, at: Date.now() });
            if (JSON.stringify(book.answer) !== known) windowsOnWorkspace(id).forEach(window => runWithInstance(window, () => emit('tools', book.answer)));
            return book.answer;
        }).finally(() => { if (book.loading === loading) book.loading = null; });
        book.loading = loading;
        return loading;
    }

    function hasTool(name) {
        const { answer } = toolBook();
        const there = answer ? answer.tools[name] : undefined;
        return typeof there === 'boolean' ? there : null;
    }

    function registerToolSetup(tool, command) { toolSetups[tool] = command; }

    function toolRemedy(tool, { project = null } = {}) {
        const { answer } = toolBook();
        return TOOLS_MODEL.remedyFor(tool, {
            project, commands: toolSetups, remote: workspaceIsRemote(), network: workspaceIsRemote() || !state.containerInfo ? null : state.containerInfo.network !== 'none',
            outdated: !!answer && answer.image_outdated
        });
    }

    // An installation may have brought a tool. The container was perhaps made anew with a workspace that opens.
    on('run-exit', ({ run }) => { if (run && run.kind === 'task' && toolBook().answer) workspaceTools({ refresh: true }).catch(() => {}); });
    on('workspace', () => { toolBook().at = 0; });
