    // Requests of Code Studio. api() names the workspace of the window in each request that belongs to one; gitApi() also
    // names the repository inside the workspace when it is not the workspace root itself. apiLines() reads an answer while
    // it is still being made.
    // An error carries status, code and body of the answer, and with retryAfter the seconds that the server asks to wait.

    const api = (path, options) => requestInWindow(path, options);

    // An answer with one JSON object in each line. take(object) may return a promise: the next line waits for it, and so
    // does the workspace. Resolves when the answer has ended; whether it was whole is for take() to see.
    async function apiLines(path, take, options) {
        const reader = (await requestInWindow(path, options, response => response.body)).getReader();
        const decoder = new TextDecoder();
        let rest = '';
        try {
            for (;;) {
                const { done, value } = await reader.read();
                const lines = (rest + (done ? decoder.decode() : decoder.decode(value, { stream: true }))).split('\n');
                rest = done ? '' : lines.pop();
                for (const line of lines) if (line.trim()) await take(JSON.parse(line));
                if (done) return;
            }
        } finally {
            reader.cancel().catch(() => {}); // Nobody reads the rest.
        }
    }

    async function requestInWindow(path, options, read) {
        // Scoped requests name their workspace. The id is read when the request starts, so a request on its
        // way stays with the workspace it was started for (switching waits for pending saves).
        const instance = requestWindow(path);
        const scoped = WS_MODEL.isScopedPath(path);
        const workspaceId = instance && scoped ? instance.workspaceId : 'local';
        for (let turn = 1; ; turn += 1) {
            try {
                return await sendRequest(path, options, workspaceId, read);
            } catch (err) {
                workspaceNoteRequestError(instance, workspaceId, err);
                // Refused because the container does not run: it is started once for all who wait, then this is sent again.
                if (turn > 2 || !scoped || workspaceId !== 'local' || !CONTAINER_MODEL.needOfError(err)) throw err;
                await containerForRequest(instance, err, options && options.signal);
            }
        }
    }

    // One request for the named workspace, without a window. Everybody but container-start.js uses api().
    async function sendRequest(path, options, workspaceId, read = readAnswer) {
        // Two workspaces have the same address and another header. With its cache on, the browser would let the second request
        // wait for the first, so a slow computer would hold up the files of this one.
        const requestOptions = Object.assign({
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' }
        }, options || {});
        if (requestOptions.body instanceof FormData) delete requestOptions.headers;
        const response = await fetch(path, WS_MODEL.withWorkspaceHeaders(requestOptions, workspaceId, path));
        if (!response.ok) {
            const text = await response.text().catch(() => '');
            let body = null;
            try { body = text ? JSON.parse(text) : null; } catch (_) { body = null; }
            const error = new Error((body && (body.error || body.message)) || text || response.statusText);
            error.status = response.status;
            error.retryAfter = window.CodeStudioAIModel.retryAfterSeconds(response.headers.get('Retry-After')); // in seconds, 0 when nobody said
            if (body && typeof body === 'object') {
                error.body = body;
                error.code = body.code || '';
                // Some Git routes put the code where the message belongs.
                if (path.startsWith('/api/code-studio/git/')) error.code = window.CodeStudioGitModel.errorCode(error);
            }
            // What a hook of the commit has printed. Without a code only Git itself knows what is wrong.
            error.printed = path.startsWith('/api/code-studio/git/') && (response.status === 400 || response.status === 409)
                && (!error.code || error.code === 'git_commit_failed');
            throw error;
        }
        noteServerTime(response.headers.get('Date'));
        return read(response);
    }

    async function readAnswer(response) {
        if (response.status === 204) return {};
        try {
            return await response.json();
        } catch (err) {
            if (!(err instanceof SyntaxError)) throw err;
            // Cut off, or the page of a proxy. What the parser says about it is of no use to anybody.
            throw Object.assign(new Error('The answer is no JSON'), { status: response.status, code: 'answer_unreadable' });
        }
    }

    // `state` names the window only until the first await. A request without it could only guess, and with two windows the
    // same path can lie on another computer. So it says so, and with more than one window it is not sent.
    function requestWindow(path) {
        if (state || !WS_MODEL.isScopedPath(path)) return state || currentInstance();
        console.error('Code Studio: request without its window, use requestsOf(): ' + path.split('?')[0]);
        if (instances.size > 1) throw workspaceChangedError(false);
        return currentInstance();
    }

    // Every request after an await goes through this. It belongs to one window and to the workspace that window has now:
    //     const ask = requestsOf(target);          at the start of the function
    //     await ask(() => apiClient.deletePath(path));
    // When the window is closed or shows another workspace, nothing more is sent. An answer that comes too late is dropped
    // with the same error, code workspace_changed: what it says is not about the files the window shows now. ask.here() says
    // whether the window is still where it was; a loop over many files stops when it is not.
    function requestsOf(instance = state) {
        const workspaceId = instance.workspaceId;
        const here = () => isLiveInstance(instance) && instance.workspaceId === workspaceId;
        const ask = async request => {
            if (!here()) throw workspaceChangedError(false);
            const [answer] = await Promise.allSettled([runWithInstance(instance, async () => request())]);
            if (!here()) throw workspaceChangedError(answer.status === 'fulfilled', answer.value);
            if (answer.status === 'rejected') throw answer.reason;
            return answer.value;
        };
        return Object.assign(ask, { here });
    }

    // sent: the server has done it, only this window no longer needs the answer.
    function workspaceChangedError(sent, answer) {
        const error = new Error(tr('codeStudio.workspaceChanged', 'The workspace was changed in the meantime, so this was not carried out.'));
        error.code = 'workspace_changed';
        error.sent = sent;
        error.answer = answer;
        return error;
    }

    // Every Git request goes through here. The server takes "repo" as a query parameter on every Git route, also with POST;
    // without it the request means the workspace root. repository: a path below the root for a request that does not mean
    // the active one, such as the diff of a tab that stayed open.
    function gitApi(path, params, body, repository) {
        const instance = state || currentInstance();
        const repo = repository === undefined ? instance && instance.gitRepository : repository;
        const query = new URLSearchParams(params || {});
        if (repo) query.set('repo', repo);
        const search = query.toString();
        return api(path + (search ? '?' + search : ''), body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
    }

    const apiClient = {
        files: path => api('/api/code-studio/files?path=' + encodeURIComponent(path || WORKSPACE_ROOT)),
        // The names of all files, in pieces: take({ paths }) for each, take({ status, complete, reason, … }) at the end.
        fileList: (take, signal) => apiLines('/api/code-studio/files/list', take, { signal }),
        file: path => api('/api/code-studio/file?path=' + encodeURIComponent(path)),
        // expectedSha: the sha of the answer the change is based on. The server refuses with file_changed when somebody else
        // has written the file since. undefined writes in any case.
        writeFile: (path, content, createOnly, expectedSha) => api('/api/code-studio/file', {
            method: 'PUT',
            body: JSON.stringify({ path, content, create_only: !!createOnly, expected_sha: expectedSha })
        }),
        // Refused with file_exists when something else has the new name. replace: a file takes the place of a file, and the
        // answer names the old one in "kept" or "not_kept".
        renamePath: (oldPath, newPath, replace) => api('/api/code-studio/file', {
            method: 'PATCH',
            body: JSON.stringify({ old_path: oldPath, new_path: newPath, replace: replace || undefined })
        }),
        // Takes as long as the copy does. Ended with the signal before that, there is no copy. Refused like renamePath().
        copyPath: (path, newPath, replace, signal) => api('/api/code-studio/file/copy', {
            method: 'POST', signal,
            body: JSON.stringify({ path, new_path: newPath, replace: replace || undefined })
        }),
        deletePath: path => api('/api/code-studio/file?path=' + encodeURIComponent(path), { method: 'DELETE' }),
        createDirectory: path => api('/api/code-studio/directory', {
            method: 'POST',
            body: JSON.stringify({ path })
        }),
        exec: (command, cwd, timeoutSeconds) => api('/api/code-studio/exec', {
            method: 'POST',
            body: JSON.stringify({ command, cwd: cwd || currentDirectory(), timeout_seconds: timeoutSeconds || 300 })
        }),
        // Runs args directly and pipes stdin into the process (Format Document).
        execInput: (args, stdin, timeoutSeconds) => api('/api/code-studio/exec', {
            method: 'POST',
            body: JSON.stringify({ args, stdin, timeout_seconds: timeoutSeconds || 60 })
        }),
        search: (options, signal) => api('/api/code-studio/search?' + new URLSearchParams(options), { signal }),
        // Local history. restoreVersion takes an entry of "kept", see undo-notice.js; the rest is for timeline-versions.js.
        fileHistory: path => api('/api/code-studio/history?path=' + encodeURIComponent(path)),
        historyVersion: (id, signal) => api('/api/code-studio/history/' + encodeURIComponent(id), { signal }),
        deleteHistory: path => api('/api/code-studio/history' + (path ? '?path=' + encodeURIComponent(path) : ''), { method: 'DELETE' }), // without a path: of all files
        historyEnabled: async path => (await api('/api/code-studio/history?path=' + encodeURIComponent(path))).enabled !== false,
        restoreVersion: item => api('/api/code-studio/history/restore', { method: 'POST', body: JSON.stringify({ id: item.id, expected_sha: item.sha }) }),
        gitRepositories: () => api('/api/code-studio/git/repositories'),
        gitStatus: repository => gitApi('/api/code-studio/git/status', null, undefined, repository),
        // Without a file: the patch of all files.
        gitDiff: (file, staged, untracked, repository) =>
            gitApi('/api/code-studio/git/diff', { file, staged: String(!!staged), untracked: String(!!untracked) }, undefined, repository),
        gitSync: target => gitApi('/api/code-studio/git/sync', null, target),
        gitStashes: () => gitApi('/api/code-studio/git/stash'),
        gitStashDiff: (hash, repository) => gitApi('/api/code-studio/git/stash', { hash }, undefined, repository),
        gitStash: options => gitApi('/api/code-studio/git/stash', null, options),
        // Commits the index as it is; addAll stages every change first, after the user confirmed it.
        // amend replaces the last commit, which has to be head. asIs: also files with the marks of a conflict.
        gitCommit: (message, { addAll, amend, head, asIs } = {}) => gitApi('/api/code-studio/git/commit', null,
            { message, add_all: !!addAll, staged_only: !addAll, paths: [], ...(amend && { amend: true, head }), ...(asIs && { as_is: true }) }),
        gitUndoCommit: head => gitApi('/api/code-studio/git/undo-commit', null, { head }),
        gitRemotes: () => gitApi('/api/code-studio/git/remote'),
        gitRemote: change => gitApi('/api/code-studio/git/remote', null, change),
        gitTags: () => gitApi('/api/code-studio/git/tag'),
        gitTag: change => gitApi('/api/code-studio/git/tag', null, change),
        gitIdentity: (name, email) => gitApi('/api/code-studio/git/identity', null, { name, email }),
        gitBranch: (name, action) => {
            const changes = action === 'create' || action === 'switch' || action === 'delete';
            return gitApi('/api/code-studio/git/branch', null, changes ? { name, action } : undefined);
        },
        // options: limit and skip, q, author, path, and scope or branch. The answer says whether the repository is a shallow copy.
        gitGraph: options => gitApi('/api/code-studio/git/graph', options),
        gitFetch: options => gitApi('/api/code-studio/git/fetch', null, options),
        // A merge, rebase, cherry-pick or revert that waits. ref: what one with this commit or branch would mean.
        gitOperation: ref => gitApi('/api/code-studio/git/operation', ref ? { ref } : null),
        // { kind, action, head } and, to start one, { ref, hash, parent }. See git-operations.js.
        gitOperate: request => gitApi('/api/code-studio/git/operation', null, request),
        // What the user says about the programs that a repository names, see git-programs.js.
        gitPrograms: (id, allow) => gitApi('/api/code-studio/git/programs', null, { programs_id: id, allow }),
        gitCheckout: hash => gitApi('/api/code-studio/git/checkout', null, { hash }),
        // The text of a file at "HEAD", ":0" to ":3" (stages of the index) or a commit. known: a blob whose text is already here.
        gitFile: (path, ref, known, repository) => gitApi('/api/code-studio/git/file', { path, ref, ...(known ? { known } : {}) }, undefined, repository),
        // The next text of the index. Refused when the index no longer has the blob it was made from.
        gitStageContent: (path, blob, content, repository) => gitApi('/api/code-studio/git/stage-content', null, { path, expected_blob: blob, content }, repository),
        gitStage: (paths, repository) => gitApi('/api/code-studio/git/stage', null, { paths }, repository),
        gitUnstage: (paths, repository) => gitApi('/api/code-studio/git/unstage', null, { paths }, repository),
        gitDiscard: paths => gitApi('/api/code-studio/git/discard', null, { paths }),
        gitResolve: (path, action) => gitApi('/api/code-studio/git/resolve', null, { path, action }),
        gitInit: () => gitApi('/api/code-studio/git/init', null, {}),
        gitShow: (hash, repository) => gitApi('/api/code-studio/git/show', { hash }, undefined, repository),
        gitBlame: (path, repository) => gitApi('/api/code-studio/git/blame', { path, rev: 'HEAD' }, undefined, repository),
        // Workspaces and the SSH folder picker (unscoped, see workspace-model.js).
        workspaces: () => api('/api/code-studio/workspaces'),
        createWorkspace: body => api('/api/code-studio/workspaces', { method: 'POST', body: JSON.stringify(body) }),
        deleteWorkspace: id => api('/api/code-studio/workspaces/' + encodeURIComponent(id), { method: 'DELETE' }),
        connectWorkspace: (id, trust, signal) => api('/api/code-studio/workspaces/' + encodeURIComponent(id) + '/connect', {
            method: 'POST', signal,
            body: JSON.stringify(trust ? { trust_host_key: trust } : {})
        }),
        // Contract: POST /remote/trust stores the fingerprint; the caller then repeats the original call.
        trustRemoteHost: (deviceId, fingerprint) => api('/api/code-studio/remote/trust', {
            method: 'POST',
            body: JSON.stringify({ device_id: deviceId, fingerprint })
        }),
        remoteDevices: () => api('/api/code-studio/remote/devices'),
        createRemoteDevice: body => api('/api/code-studio/remote/devices', { method: 'POST', body: JSON.stringify(body) }),
        // The browse endpoint has no trust parameter: an unknown host key is trusted through POST /remote/trust first.
        remoteBrowse: (deviceId, path) => {
            const query = new URLSearchParams({ device_id: deviceId });
            if (path) query.set('path', path);
            return api('/api/code-studio/remote/browse?' + query);
        },
    };
