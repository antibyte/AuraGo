    // Sources and storage helpers of the central file picker: workspace and app-supplied sources, remembered
    // preferences, favourites shared with the file manager, recursive search, upload with progress.
    const FILE_DIALOG_PREFS_KEY = 'aurago.fileDialog.v1';
    const FILE_DIALOG_FAVORITES_KEY = 'aurago.fm.favorites';
    const FILE_DIALOG_THUMB_PATTERN = /\.(png|jpe?g|gif|webp)$/i;
    const FILE_DIALOG_TEXT_EXTENSIONS = new Set(['txt', 'md', 'markdown', 'json', 'js', 'mjs', 'ts', 'go', 'py', 'css', 'html', 'htm', 'xml', 'yaml', 'yml', 'csv', 'tsv', 'log', 'ini', 'toml', 'sh', 'bat', 'c', 'h', 'cpp', 'hpp', 'java', 'rs', 'sql', 'conf', 'cfg', 'env', 'svg', 'tex', 'rb', 'php', 'lua']);

    function fileDialogReadPrefs() {
        let raw = {};
        try { raw = JSON.parse(localStorage.getItem(FILE_DIALOG_PREFS_KEY) || '{}') || {}; } catch (_) { raw = {}; }
        const lastByApp = raw.lastByApp && typeof raw.lastByApp === 'object' && !Array.isArray(raw.lastByApp) ? raw.lastByApp : {};
        return {
            view: raw.view === 'grid' ? 'grid' : 'list',
            sortBy: ['name', 'date', 'size', 'type'].includes(raw.sortBy) ? raw.sortBy : 'name',
            sortAsc: raw.sortAsc !== false,
            preview: raw.preview !== false,
            hidden: raw.hidden === true,
            recent: (Array.isArray(raw.recent) ? raw.recent : []).filter(item => typeof item === 'string' && item).slice(0, 5),
            lastByApp
        };
    }

    function fileDialogWritePrefs(patch) {
        const prefs = Object.assign(fileDialogReadPrefs(), patch || {});
        try { localStorage.setItem(FILE_DIALOG_PREFS_KEY, JSON.stringify(prefs)); } catch (_) { /* private mode or quota */ }
        return prefs;
    }

    function fileDialogRememberFolder(app, path) {
        const folder = normalizeFileDialogPath(path);
        const prefs = fileDialogReadPrefs();
        const lastByApp = Object.assign({}, prefs.lastByApp);
        if (app) lastByApp[String(app)] = folder;
        const recent = [folder].concat(prefs.recent.filter(item => item !== folder)).filter(Boolean).slice(0, 5);
        fileDialogWritePrefs({ lastByApp, recent });
    }

    function fileDialogReadFavorites() {
        try {
            const value = JSON.parse(localStorage.getItem(FILE_DIALOG_FAVORITES_KEY) || '[]');
            return Array.isArray(value) ? value : [];
        } catch (_) { return []; }
    }

    // A favourite is a string or a storage object; only local ones belong to the workspace picker.
    function fileDialogFavoritePath(item) {
        if (typeof item === 'string') return normalizeFileDialogPath(item);
        if (item && typeof item === 'object' && (!item.provider || item.provider === 'local') && !item.mount_id && typeof item.path === 'string') {
            return normalizeFileDialogPath(item.path);
        }
        return null;
    }

    function fileDialogLocalFavorites() {
        const seen = new Set();
        return fileDialogReadFavorites().map(fileDialogFavoritePath).filter(path => {
            if (!path || seen.has(path)) return false;
            seen.add(path);
            return true;
        });
    }

    function fileDialogToggleFavorite(path) {
        const target = normalizeFileDialogPath(path);
        if (!target) return false;
        const list = fileDialogReadFavorites();
        const index = list.findIndex(item => fileDialogFavoritePath(item) === target);
        const added = index < 0;
        if (added) list.push({ provider: 'local', mount_id: '', path: target });
        else list.splice(index, 1);
        try { localStorage.setItem(FILE_DIALOG_FAVORITES_KEY, JSON.stringify(list)); } catch (_) { return !added; }
        try { window.dispatchEvent(new CustomEvent('aurago:fm-favorites')); } catch (_) { /* no CustomEvent */ }
        return added;
    }

    // ---- paths of relative ('a/b') and absolute ('/a/b') sources ----
    function fileDialogStylePath(path, style) {
        const clean = normalizeFileDialogPath(path);
        return style === 'absolute' ? '/' + clean : clean;
    }

    function fileDialogStyleParent(path, style) {
        return fileDialogStylePath(fileDialogDirName(path), style);
    }

    function fileDialogStyleJoin(base, name, style) {
        return fileDialogStylePath(fileDialogJoinPath(base, name), style);
    }

    function fileDialogSegments(path) {
        return normalizeFileDialogPath(path).split('/').filter(Boolean);
    }

    // ---- sources ----
    function fileDialogWorkspaceSource(options) {
        options = options || {};
        return {
            id: 'workspace',
            workspace: true,
            style: 'relative',
            label: fileDialogText('desktop.file_dialog_workspace', 'Workspace'),
            rootLabel: fileDialogText('desktop.file_dialog_workspace', 'Workspace'),
            icon: 'folder',
            readonly: false,
            places: [],
            recent: [],
            async list(path, ctx) {
                const endpoint = options.filesEndpoint || '/api/desktop/files';
                const body = await api(endpoint + '?path=' + encodeURIComponent(normalizeFileDialogPath(path)), ctx && ctx.signal ? { signal: ctx.signal } : undefined);
                return { entries: Array.isArray(body && body.files) ? body.files : [], path: normalizeFileDialogPath(path) };
            },
            async mkdir(path) {
                await api('/api/desktop/directory', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ path: normalizeFileDialogPath(path) })
                });
            }
        };
    }

    function fileDialogNormalizeSource(source, options) {
        if (!source || typeof source.list !== 'function') return fileDialogWorkspaceSource(options);
        const style = source.style === 'absolute' ? 'absolute' : 'relative';
        const labelled = list => (Array.isArray(list) ? list : []).filter(item => item && typeof item.path === 'string')
            .map(item => ({ path: fileDialogStylePath(item.path, style), label: String(item.label || fileDialogBaseName(item.path) || item.path) }));
        return {
            id: String(source.id || 'custom'),
            workspace: false,
            style,
            label: String(source.label || source.id || ''),
            rootLabel: String(source.rootLabel || source.label || '/'),
            icon: source.icon || 'folder',
            readonly: !!source.readonly,
            home: typeof source.home === 'string' && source.home ? fileDialogStylePath(source.home, style) : '',
            places: labelled(source.places),
            recent: labelled(source.recent),
            async list(path, ctx) {
                const result = await source.list(path, ctx || {});
                const entries = Array.isArray(result) ? result : (result && Array.isArray(result.entries) ? result.entries : []);
                const resolved = result && !Array.isArray(result) && typeof result.path === 'string' ? result.path : path;
                return { entries, path: fileDialogStylePath(resolved, style) };
            },
            mkdir: typeof source.mkdir === 'function' ? async path => { await source.mkdir(path); } : null
        };
    }

    // Entries keep every field the app supplied; only the contract fields are normalised.
    function fileDialogNormalizeEntry(raw, dirPath, style) {
        const entry = Object.assign({}, raw);
        const dir = fileDialogIsDirectory(raw);
        entry.type = dir ? 'directory' : 'file';
        entry.name = String(raw.name || fileDialogBaseName(raw.path || raw.full_path) || '');
        const path = raw.path || raw.full_path || fileDialogJoinPath(dirPath, entry.name);
        entry.path = fileDialogStylePath(path, style);
        entry.size = Number(raw.size) >= 0 ? Number(raw.size) : 0;
        if (raw.modified == null && (raw.mod_time || raw.mtime)) entry.modified = raw.mod_time || raw.mtime;
        return entry;
    }

    async function fileDialogSourceList(source, path, signal) {
        const result = await source.list(path, { signal });
        return {
            path: result.path,
            entries: (result.entries || []).filter(Boolean).map(raw => fileDialogNormalizeEntry(raw, result.path, source.style))
        };
    }

    // ---- search below the current folder ----
    async function fileDialogSearchSubfolders(query, path, signal) {
        const body = await api('/api/desktop/search?query=' + encodeURIComponent(query) + '&path=' + encodeURIComponent(normalizeFileDialogPath(path)) + '&limit=100', { signal });
        return { files: Array.isArray(body && body.files) ? body.files : [], truncated: !!(body && (body.truncated || body.has_more)) };
    }

    // ---- presentation helpers ----
    function fileDialogExtension(name) {
        const base = fileDialogBaseName(name);
        const dot = base.lastIndexOf('.');
        return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
    }

    function fileDialogHasThumbnail(entry) {
        return !fileDialogIsDirectory(entry) && FILE_DIALOG_THUMB_PATTERN.test(String(entry.name || ''));
    }

    function fileDialogThumbnailURL(entry, size) {
        return '/api/desktop/thumbnail?path=' + encodeURIComponent(normalizeFileDialogPath(entry.path)) + '&size=' + size + '&v=' + encodeURIComponent(String(entry.modified || entry.size || ''));
    }

    function fileDialogIsTextLike(entry) {
        const mime = fileDialogEntryMime(entry);
        return mime.startsWith('text/') || mime === 'application/json' || mime === 'application/xml' || FILE_DIALOG_TEXT_EXTENSIONS.has(fileDialogExtension(entry.name));
    }

    function fileDialogFormatSize(bytes) {
        const value = Number(bytes);
        if (!(value >= 0)) return '';
        if (value < 1024) return value + ' B';
        const units = ['KB', 'MB', 'GB', 'TB'];
        let size = value / 1024;
        let unit = 0;
        while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
        const digits = size >= 100 || size % 1 === 0 ? 0 : 1;
        let formatted;
        try {
            formatted = size.toLocaleString(document.documentElement.lang || undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
        } catch (_) { formatted = size.toFixed(digits); }
        return formatted + ' ' + units[unit];
    }

    function fileDialogFormatDate(value) {
        if (!value) return '';
        const time = typeof value === 'number' ? value * (value < 1e11 ? 1000 : 1) : Date.parse(value);
        if (!Number.isFinite(time)) return '';
        try { return new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (_) { return new Date(time).toISOString().slice(0, 16).replace('T', ' '); }
    }

    function fileDialogTime(value) {
        if (!value) return 0;
        const time = typeof value === 'number' ? value * (value < 1e11 ? 1000 : 1) : Date.parse(value);
        return Number.isFinite(time) ? time : 0;
    }

    function fileDialogTypeLabel(entry) {
        if (fileDialogIsDirectory(entry)) return fileDialogText('desktop.file_dialog_folder', 'Folder');
        const ext = fileDialogExtension(entry.name);
        if (ext) return ext.toUpperCase();
        return entry.media_kind || fileDialogEntryMime(entry) || fileDialogText('desktop.file_dialog_file', 'File');
    }

    // ---- a File from the accept attribute's point of view ----
    function fileDialogFileMatchesAccept(file, accept) {
        const tokens = String(accept || '').split(',').map(token => token.trim().toLowerCase()).filter(Boolean);
        if (!tokens.length) return true;
        const name = String(file.name || '').toLowerCase();
        const type = String(file.type || '').toLowerCase();
        return tokens.some(token => token.startsWith('.') ? name.endsWith(token)
            : token.endsWith('/*') ? type.startsWith(token.slice(0, -1)) : token === type);
    }

    // ---- workspace file -> File, upload with progress ----
    async function fileDialogFetchFile(entry, signal) {
        const resp = await fetch('/api/desktop/download?path=' + encodeURIComponent(normalizeFileDialogPath(entry.path)), { credentials: 'same-origin', signal });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const blob = await resp.blob();
        const modified = fileDialogTime(entry.modified);
        return new File([blob], entry.name || fileDialogBaseName(entry.path), { type: blob.type || fileDialogEntryMime(entry), lastModified: modified || Date.now() });
    }

    function fileDialogSendUpload(url, options, onProgress) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            const signal = options.signal;
            const onAbort = () => xhr.abort();
            const done = (fn, value) => { if (signal) signal.removeEventListener('abort', onAbort); fn(value); };
            xhr.open('POST', url);
            xhr.withCredentials = true;
            options.headers.forEach((value, name) => xhr.setRequestHeader(name, value));
            xhr.upload.onprogress = event => { if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total); };
            xhr.onload = () => {
                let body = {};
                try { body = JSON.parse(xhr.responseText || '{}') || {}; } catch (_) { body = {}; }
                done(resolve, { ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, body, etag: xhr.getResponseHeader('ETag') || '' });
            };
            xhr.onerror = () => done(reject, new Error(fileDialogText('desktop.file_dialog_upload_error', 'Import failed.')));
            xhr.onabort = () => done(reject, new DOMException('Aborted', 'AbortError'));
            if (signal) {
                if (signal.aborted) { xhr.abort(); return; }
                signal.addEventListener('abort', onAbort, { once: true });
            }
            xhr.send(options.body);
        });
    }

    // The upload goes through the same create-only and conflict handling as api(): a 412 asks once.
    async function fileDialogUploadFile(file, destPath, config) {
        config = config || {};
        const form = new FormData();
        form.append('path', normalizeFileDialogPath(destPath));
        form.append('file', file);
        const url = '/api/desktop/upload';
        const request = { method: 'POST', body: form, signal: config.signal, headers: new Headers() };
        const mutation = prepareDesktopFileMutation(url, request);
        for (;;) {
            const result = await fileDialogSendUpload(url, request, config.onProgress);
            if (result.ok) {
                window.AuraDesktopFileHistory?.invalidateRedo?.();
                const saved = result.body || {};
                if (result.etag) saved.version = result.etag;
                return saved;
            }
            if (await resolveDesktopFileConflict(mutation, request, result.body || {})) continue;
            throw new Error((result.body && (result.body.error || result.body.message)) || ('HTTP ' + result.status));
        }
    }

    // The browser's own chooser, for "This device" and Import. The input is ours and never carries data-vd-picker.
    function fileDialogPickNative(config) {
        config = config || {};
        const input = document.createElement('input');
        input.type = 'file';
        input.hidden = true;
        input.multiple = config.multiple !== false;
        if (config.accept) input.accept = String(config.accept);
        (document.querySelector('dialog.vd-file-dialog-backdrop[open]') || document.body).appendChild(input);
        return new Promise(resolve => {
            let settled = false;
            const finish = files => {
                if (settled) return;
                settled = true;
                window.removeEventListener('focus', onFocus);
                if (config.signal) config.signal.removeEventListener('abort', onAbort);
                input.remove();
                resolve(files);
            };
            const onAbort = () => finish([]);
            // Older engines send no cancel event: after the chooser closes the window regains focus.
            const onFocus = () => window.setTimeout(() => { if (!settled && !(input.files && input.files.length)) finish([]); }, 600);
            input.addEventListener('change', () => finish(Array.from(input.files || [])), { once: true });
            input.addEventListener('cancel', () => finish([]), { once: true });
            window.addEventListener('focus', onFocus);
            if (config.signal) {
                if (config.signal.aborted) { finish([]); return; }
                config.signal.addEventListener('abort', onAbort, { once: true });
            }
            input.click();
        });
    }
