    // Requests of Code Studio. api() names the workspace of the window in each request that belongs to one; gitApi() also
    // names the repository inside the workspace when it is not the workspace root itself.
    // An error carries status, code and body of the answer.

    async function api(path, options) {
        const requestOptions = Object.assign({
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' }
        }, options || {});
        if (requestOptions.body instanceof FormData) delete requestOptions.headers;
        // Scoped requests name their workspace. The id is read when the request starts, so a request on its
        // way stays with the workspace it was started for (switching waits for pending saves).
        const instance = state || currentInstance();
        const workspaceId = instance && WS_MODEL.isScopedPath(path) ? instance.workspaceId : 'local';
        let response;
        try {
            response = await fetch(path, WS_MODEL.withWorkspaceHeaders(requestOptions, workspaceId, path));
        } catch (err) {
            workspaceNoteRequestError(instance, workspaceId, err);
            throw err;
        }
        if (!response.ok) {
            const text = await response.text().catch(() => '');
            let body = null;
            try { body = text ? JSON.parse(text) : null; } catch (_) { body = null; }
            const error = new Error((body && (body.error || body.message)) || text || response.statusText);
            error.status = response.status;
            if (body && typeof body === 'object') {
                error.body = body;
                error.code = body.code || '';
                // Some Git routes put the code where the message belongs.
                if (path.startsWith('/api/code-studio/git/')) error.code = window.CodeStudioGitModel.errorCode(error);
            }
            workspaceNoteRequestError(instance, workspaceId, error);
            throw error;
        }
        if (response.status === 204) return {};
        return response.json();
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

    // For what no route offers: ending a merge or a rebase, bringing in the other side of a branch. Runs in the active
    // repository. The output of Git is the message of the error.
    async function gitCommand(args) {
        const instance = state || currentInstance();
        const result = await api('/api/code-studio/exec', {
            method: 'POST',
            body: JSON.stringify({ args: ['git', ...args], cwd: window.CodeStudioGitModel.workspacePath(instance.gitRepository, ''), timeout_seconds: 60 })
        });
        if (result.exit_code) throw new Error(String(result.output || '').trim() || 'git ' + args[0]);
        return result;
    }

    const apiClient = {
        status: () => api('/api/code-studio/status'),
        files: path => api('/api/code-studio/files?path=' + encodeURIComponent(path || WORKSPACE_ROOT)),
        file: path => api('/api/code-studio/file?path=' + encodeURIComponent(path)),
        // expectedSha: the sha of the answer the change is based on. The server refuses with file_changed when somebody else
        // has written the file since. undefined writes in any case.
        writeFile: (path, content, createOnly, expectedSha) => api('/api/code-studio/file', {
            method: 'PUT',
            body: JSON.stringify({ path, content, create_only: !!createOnly, expected_sha: expectedSha })
        }),
        renamePath: (oldPath, newPath) => api('/api/code-studio/file', {
            method: 'PATCH',
            body: JSON.stringify({ old_path: oldPath, new_path: newPath })
        }),
        deletePath: path => api('/api/code-studio/file?path=' + encodeURIComponent(path), { method: 'DELETE' }),
        uploadFile: (path, file) => {
            const body = new FormData();
            body.append('path', path || WORKSPACE_ROOT);
            body.append('file', file);
            return api('/api/code-studio/upload', { method: 'POST', body });
        },
        createDirectory: path => api('/api/code-studio/directory', {
            method: 'POST',
            body: JSON.stringify({ path })
        }),
        exec: (command, cwd, timeoutSeconds) => runOnWindow(null, () => api('/api/code-studio/exec', {
            method: 'POST',
            body: JSON.stringify({ command, cwd: cwd || currentDirectory(), timeout_seconds: timeoutSeconds || 300 })
        })),
        // Runs args directly and pipes stdin into the process (Format Document).
        execInput: (args, stdin, timeoutSeconds) => api('/api/code-studio/exec', {
            method: 'POST',
            body: JSON.stringify({ args, stdin, timeout_seconds: timeoutSeconds || 60 })
        }),
        search: (options, signal) => api('/api/code-studio/search?' + new URLSearchParams(options), { signal }),
        // Local history. restoreVersion takes an entry of "kept", see undo-notice.js.
        historyEnabled: async path => (await api('/api/code-studio/history?path=' + encodeURIComponent(path))).enabled !== false,
        restoreVersion: item => api('/api/code-studio/history/restore', { method: 'POST', body: JSON.stringify({ id: item.id, expected_sha: item.sha }) }),
        agentChat: (message, context) => api('/api/desktop/chat', {
            method: 'POST',
            body: JSON.stringify({ message, context })
        }),
        gitRepositories: () => api('/api/code-studio/git/repositories'),
        gitStatus: repository => gitApi('/api/code-studio/git/status', null, undefined, repository),
        // Without a file: the patch of all files.
        gitDiff: (file, staged, untracked, repository) =>
            gitApi('/api/code-studio/git/diff', { file, staged: String(!!staged), untracked: String(!!untracked) }, undefined, repository),
        gitHunk: (selection, repository) => gitApi('/api/code-studio/git/hunk', null, selection, repository),
        gitSync: target => gitApi('/api/code-studio/git/sync', null, target),
        gitStashes: () => gitApi('/api/code-studio/git/stash'),
        gitStashDiff: (hash, repository) => gitApi('/api/code-studio/git/stash', { hash }, undefined, repository),
        gitStash: options => gitApi('/api/code-studio/git/stash', null, options),
        // Commits the index as it is; addAll stages every change first, after the user confirmed it.
        gitCommit: (message, options) => gitApi('/api/code-studio/git/commit', null,
            { message, add_all: !!(options && options.addAll), staged_only: !(options && options.addAll), paths: [] }),
        gitIdentity: (name, email) => gitApi('/api/code-studio/git/identity', null, { name, email }),
        gitBranch: (name, action) => {
            const changes = action === 'create' || action === 'switch' || action === 'delete';
            return gitApi('/api/code-studio/git/branch', null, changes ? { name, action } : undefined);
        },
        gitLog: (path, count) => gitApi('/api/code-studio/git/log', { path: path || '', count: String(count || 20) }),
        gitGraph: options => gitApi('/api/code-studio/git/graph', options),
        gitStage: paths => gitApi('/api/code-studio/git/stage', null, { paths }),
        gitUnstage: paths => gitApi('/api/code-studio/git/unstage', null, { paths }),
        gitDiscard: paths => gitApi('/api/code-studio/git/discard', null, { paths }),
        gitResolve: (path, action) => gitApi('/api/code-studio/git/resolve', null, { path, action }),
        gitInit: () => gitApi('/api/code-studio/git/init', null, {}),
        gitShow: (hash, repository) => gitApi('/api/code-studio/git/show', { hash }, undefined, repository),
        gitBlame: (path, repository) => gitApi('/api/code-studio/git/blame', { path }, undefined, repository),
        // Workspaces and the SSH folder picker (unscoped, see workspace-model.js).
        workspaces: () => api('/api/code-studio/workspaces'),
        createWorkspace: body => api('/api/code-studio/workspaces', { method: 'POST', body: JSON.stringify(body) }),
        deleteWorkspace: id => api('/api/code-studio/workspaces/' + encodeURIComponent(id), { method: 'DELETE' }),
        connectWorkspace: (id, trust) => api('/api/code-studio/workspaces/' + encodeURIComponent(id) + '/connect', {
            method: 'POST',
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
