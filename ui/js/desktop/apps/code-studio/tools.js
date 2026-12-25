    // Which programs the workspace has: compilers, package managers, Docker. The answer of the server is kept for each
    // workspace and shared by its windows. For the other parts:
    //   workspaceTools({ refresh })     resolves with { tools: { go: true, … }, image_outdated }. It rejects when nobody knows,
    //                                   with an error for codeText('run', err). A container that sleeps goes on sleeping:
    //                                   then the code is container_not_running
    //   knownTools()                    the last answer and when it came, { answer, at }; answer is null when there is none
    //   hasTool(name)                   true, false, or null while it is not known. It never asks by itself
    //   toolRemedy(tool, { project })   what helps, see remedyFor() in tools-model.js; for this workspace and project
    //   event 'tools'                   the answer has changed. { tools, image_outdated }

    const TOOLS_MODEL = window.CodeStudioToolsModel;
    const TOOLS_FRESH_MS = 5 * 60 * 1000;   // The server keeps its answer as long.
    const toolBooks = new Map();            // The id of the workspace and { answer, at, loading }
    const TOOL_SETUPS = { cargo: TOOLS_MODEL.RUST_SETUP };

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
        const path = '/api/code-studio/tools' + (refresh ? '?refresh=1' : '');
        // api() would start a container that sleeps, and nobody who looks at a list has asked for that.
        const send = workspaceIsRemote() ? () => api(path) : () => sendRequest(path, undefined, WS_MODEL.LOCAL_ID);
        const loading = requestsOf(instance)(send).then(answer => {
            const known = JSON.stringify(book.answer);
            Object.assign(book, { answer: { tools: answer.tools || {}, image_outdated: answer.image_outdated === true }, at: Date.now() });
            if (JSON.stringify(book.answer) !== known) windowsOnWorkspace(id).forEach(window => runWithInstance(window, () => emit('tools', book.answer)));
            return book.answer;
        }).finally(() => { if (book.loading === loading) book.loading = null; });
        book.loading = loading;
        return loading;
    }

    function knownTools() { return toolBook(); }

    function hasTool(name) {
        const { answer } = toolBook();
        const there = answer ? answer.tools[name] : undefined;
        return typeof there === 'boolean' ? there : null;
    }

    function toolRemedy(tool, { project = null } = {}) {
        const { answer } = toolBook();
        const remote = workspaceIsRemote();
        const info = remote ? null : state.containerInfo;
        return TOOLS_MODEL.remedyFor(tool, {
            project, remote, setups: TOOL_SETUPS, tools: answer ? answer.tools : {}, network: info ? info.network !== 'none' : null,
            outdated: !!answer && answer.image_outdated, renewable: !!info && info.update_available === true
        });
    }

    // An installation may have brought a tool, and a container that is back may be another one.
    on('run-exit', ({ run }) => { if (run && run.kind === 'task' && toolBook().answer) workspaceTools({ refresh: true }).catch(() => {}); });
    on('workspace', () => { toolBook().at = 0; });
    on('container', () => {
        const book = toolBook();
        book.at = 0;
        if (book.answer) workspaceTools().catch(() => {});
    });
