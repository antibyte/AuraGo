    // Which programs the workspace has: compilers, package managers, Docker. The answer of the server is kept for each
    // workspace and shared by its windows. For the other parts:
    //   workspaceTools({ refresh })     resolves with { tools: { go: true, … }, image_outdated, debuggers }. It rejects when nobody knows,
    //                                   with an error for codeText('run', err). A container that sleeps goes on sleeping:
    //                                   then the code is container_not_running
    //   checkTools()                    looks now. The server does that every five seconds at most, so it can wait that long
    //   knownTools()                    the last answer and when it came, { answer, at }; answer is null when there is none
    //   hasTool(name)                   true, false, or null while it is not known. It never asks by itself
    //   toolRemedy(tool, { project })   what helps, see remedyFor() in tools-model.js; for this workspace and project
    //   event 'tools'                   the answer has changed. { tools, image_outdated, debuggers }

    const TOOLS_MODEL = window.CodeStudioToolsModel;
    const TOOLS_FRESH_MS = 5 * 60 * 1000;   // The server keeps its answer as long.
    const TOOLS_AGAIN_MS = 5000;            // What it has found is no older than this when somebody asks it to look again.
    const toolBooks = new Map();            // The id of the workspace and { answer, at, loading, checking }
    const TOOL_SETUPS = { cargo: TOOLS_MODEL.RUST_SETUP };

    function toolBook(id = state.workspaceId) {
        if (!toolBooks.has(id)) toolBooks.set(id, { answer: null, at: 0, loading: null, checking: null });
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
            Object.assign(book, { answer: { tools: answer.tools || {}, image_outdated: answer.image_outdated === true, debuggers: answer.debuggers || null }, at: Date.now() });
            if (JSON.stringify(book.answer) !== known) windowsOnWorkspace(id).forEach(window => runWithInstance(window, () => emit('tools', book.answer)));
            return book.answer;
        }).finally(() => { if (book.loading === loading) book.loading = null; });
        book.loading = loading;
        return loading;
    }

    function checkTools() {
        const book = toolBook();
        const ask = requestsOf(state);
        const look = async () => {
            const rest = book.at + TOOLS_AGAIN_MS - Date.now();
            if (rest > 0) await new Promise(resolve => setTimeout(resolve, rest));
            return ask(() => workspaceTools({ refresh: true }));
        };
        if (!book.checking) book.checking = look().finally(() => { book.checking = null; });
        return book.checking;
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
            project, remote, setups: TOOL_SETUPS, tools: answer ? answer.tools : {}, debuggers: answer ? answer.debuggers : null, network: info ? info.network !== 'none' : null,
            outdated: !!answer && answer.image_outdated, renewable: !!info && info.update_available === true
        });
    }

    // An installation may have brought a tool, and a container that is back may be another one.
    on('run-exit', ({ run }) => { if (run && run.kind === 'task' && toolBook().answer) checkTools().catch(() => {}); });
    on('workspace', () => { toolBook().at = 0; });
    on('container', ({ back }) => {
        if (!back) return;
        const book = toolBook();
        book.at = 0;
        if (book.answer) workspaceTools().catch(() => {});
    });
