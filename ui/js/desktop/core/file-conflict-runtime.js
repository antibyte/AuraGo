    // A user who confirmed "replace" in the file dialog is not asked a second time by the write that follows.
    // The confirmation belongs to one exact path and expires after a minute.
    const desktopOverwriteConfirmations = new Map();
    function overwriteConfirmationKey(path) {
        return String(path || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+|\/+$/g, '');
    }

    function rememberDesktopOverwrite(path) {
        const key = overwriteConfirmationKey(path);
        if (key) desktopOverwriteConfirmations.set(key, Date.now() + 60000);
    }

    function forgetDesktopOverwrite(path) {
        desktopOverwriteConfirmations.delete(overwriteConfirmationKey(path));
    }

    function consumeDesktopOverwrite(path) {
        const key = overwriteConfirmationKey(path);
        const until = desktopOverwriteConfirmations.get(key);
        desktopOverwriteConfirmations.delete(key);
        return !!until && until > Date.now();
    }

    // Versions belong to the editor/SDK client that read the bytes, never to a
    // global path cache (another window may have read a newer revision).
    function prepareDesktopFileMutation(url, options) {
        const endpoint = String(url).split('?')[0];
        const method = String(options.method || 'GET').toUpperCase();
        let field = '';
        if (endpoint === '/api/desktop/file' && method === 'PUT') field = 'path';
        if (endpoint === '/api/desktop/file' && method === 'PATCH') field = 'new_path';
        if (endpoint === '/api/desktop/copy' && method === 'POST') field = 'dest_path';
        if (endpoint === '/api/pixel/save' && method === 'POST') field = 'path';
        const archive = endpoint === '/api/desktop/archive' && method === 'POST';
        if (archive) field = 'dest';
        const trash = endpoint === '/api/desktop/trash' && method === 'POST';
        const upload = endpoint === '/api/desktop/upload' && method === 'POST' && options.body instanceof FormData;
        if (!field && !upload && !trash) return null;
        const headers = new Headers(options.headers || {});
        if (!headers.has('If-Match') && !headers.has('If-None-Match')) headers.set('If-None-Match', '*');
        options.headers = headers;
        const body = upload ? options.body : JSON.parse(options.body || '{}');
        const file = upload ? body.get('file') : null;
        const originalPath = upload ? workspaceJoinPath(body.get('path') || '', file.name) : body[field];
        return { body, file, field, upload, trash, archive, originalPath, copy: 0, copying: false };
    }

    async function resolveDesktopFileConflict(mutation, options, body) {
        if (!mutation || !['file_conflict', 'directory_conflict'].includes(body.code)) return false;
        if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const conflict = body.conflict || {};
        // Confirm the archive version here, never a path remembered by another window.
        const confirmed = !mutation.archive && !mutation.copying && !mutation.trash && !!conflict.version && !!(consumeDesktopOverwrite(mutation.originalPath) | consumeDesktopOverwrite(conflict.path));
        const decision = confirmed ? 'replace' : mutation.copying ? 'copy' : await modalDialog({
            title: t('desktop.file_conflict_title'),
            message: t('desktop.file_conflict_message').replace('{{path}}', conflict.path || mutation.originalPath),
            signal: options.signal,
            choices: [
                { value: 'replace', label: t('desktop.file_conflict_replace'), disabled: !conflict.version },
                { value: 'copy', label: t('desktop.file_conflict_copy') }
            ]
        });
        if (!decision) throw new DOMException('Cancelled', 'AbortError');
        if (mutation.trash) {
            mutation.body.resolutions ||= {};
            const previous = mutation.body.resolutions[conflict.source] || {};
            const destination = Object.hasOwn(previous, 'destination') ? { destination: previous.destination } : {};
            mutation.body.resolutions[conflict.source] = decision === 'replace'
                ? { ...destination, version: String(conflict.version) }
                : { ...destination, copy: true };
            options.body = JSON.stringify(mutation.body);
            return true;
        }
        options.headers.delete('If-Match');
        options.headers.delete('If-None-Match');
        if (decision === 'replace' && conflict.version) {
            options.headers.set('If-Match', conflict.version);
        } else {
            // Only retry a create-only copy, never an uncertain mutation or an
            // overwrite. Each occupied candidate is rejected by the server.
            if (++mutation.copy > 999) return false;
            mutation.copying = true;
            const path = mutation.originalPath;
            const name = pathBaseName(path);
            const dot = mutation.archive && /\.tar\.(gz|xz|zst)$/i.test(name)
                ? name.toLowerCase().lastIndexOf('.tar.') : name.lastIndexOf('.');
            const copyName = dot > 0 ? name.slice(0, dot) + ' (' + mutation.copy + ')' + name.slice(dot) : name + ' (' + mutation.copy + ')';
            if (mutation.upload) mutation.body.set('file', mutation.file, copyName);
            else mutation.body[mutation.field] = workspaceJoinPath(pathDir(path), copyName);
            options.headers.set('If-None-Match', '*');
        }
        options.body = mutation.upload ? mutation.body : JSON.stringify(mutation.body);
        return true;
    }
