    // The documents that a language server knows, what it finds in them, and what changed on disk (see lsp.js).

    // The files a branch switch changed: HEAD@{1} is where HEAD pointed before the switch. It runs in the exec cwd
    // (WORKSPACE_ROOT), which is the folder of the active workspace, local or SSH.
    const LSP_BRANCH_DIFF_COMMAND = "git -c core.quotePath=false diff --name-status --no-renames 'HEAD@{1}' HEAD";
    let lspWorkspaceClassCache = null;

    // One LSP document per open file tab. version and doc are what the server has; views are the live editors of the
    // tab that carry this client's plugin (two in a split of the same file).
    class LspWorkspaceFile {
        constructor(workspace, uri, path, languageId, doc) {
            this.workspace = workspace;
            this.uri = uri;
            this.path = path;
            this.languageId = languageId;
            this.version = 0;
            this.doc = doc;
            this.views = new Set();
            this.contentRef = null;
        }

        getView(main) {
            if (main && this.views.has(main)) return main;
            const tab = this.workspace.tabFor(this.path);
            const focused = tab && (tab.focusedView || tab.view);
            if (focused && this.views.has(focused)) return focused;
            const first = this.views.values().next();
            return first.done ? null : first.value;
        }
    }

    // The bundle loads CodeMirror lazily, so the subclass is made on first use.
    function lspWorkspaceClass(cm) {
        if (lspWorkspaceClassCache && lspWorkspaceClassCache.base === cm.Workspace) return lspWorkspaceClassCache.cls;
        class CodeStudioLSPWorkspace extends cm.Workspace {
            constructor(client, conn) {
                super(client);
                this.conn = conn;
                this.files = [];
                this.pruneTimer = 0;
            }

            // A restart gives the connection a new client; the old workspace then stays silent.
            get live() {
                return this.conn.client === this.client;
            }

            get synced() {
                return this.live && this.conn.synced;
            }

            tabFor(path) {
                return this.conn.instance.openTabs.find(tab => isSourceTab(tab) && tab.path === path) || null;
            }

            // Servers may spell a URI differently (percent-encoding); the canonical form is the key.
            getFile(uri) {
                const path = LSP_PROTOCOL.pathForUri(uri);
                const canonical = path ? LSP_PROTOCOL.uriForPath(path) : String(uri || '');
                return this.files.find(file => file.uri === canonical) || null;
            }

            syncFiles() {
                if (this.live) lspTouchConnection(this.conn);
                if (!this.synced) return [];
                const updates = [];
                for (const file of this.files) {
                    const update = lspSyncWorkspaceFile(this, file);
                    if (update) updates.push(update);
                }
                return updates;
            }

            openFile(uri, languageId, view) {
                const known = this.getFile(uri);
                if (known) {
                    known.views.add(view);
                    // A view rebuilt from a snapshot can hold edits the server has not seen yet.
                    if (this.synced && !view.state.doc.eq(known.doc)) setTimeout(() => { if (this.synced) this.client.sync(); }, 0);
                    return;
                }
                const path = LSP_PROTOCOL.pathForUri(uri);
                if (!path) return;
                const file = new LspWorkspaceFile(this, uri, path, languageId, view.state.doc);
                file.views.add(view);
                this.files.push(file);
                if (this.synced) this.client.didOpen(file);
            }

            // Every tab switch rebuilds the views; the document stays open on the server until its tab closes.
            closeFile(uri, view) {
                const file = this.getFile(uri);
                if (!file) return;
                file.views.delete(view);
                file.contentRef = null;
                if (!this.pruneTimer) this.pruneTimer = setTimeout(() => { this.pruneTimer = 0; this.prune(); }, 0);
            }

            prune() {
                this.files = this.files.filter(file => {
                    if (file.views.size || this.tabFor(file.path)) return true;
                    if (this.synced) this.client.didClose(file.uri);
                    return false;
                });
            }

            // Documents are (re)opened by lspOpenDocuments right after "initialized".
            connected() {}

            disconnected() {}

            displayFile(uri) {
                return lspDisplayFile(this.conn.instance, uri);
            }
        }
        lspWorkspaceClassCache = { base: cm.Workspace, cls: CodeStudioLSPWorkspace };
        return CodeStudioLSPWorkspace;
    }

    // Cross-file jumps: open the tab (or activate it) and hand back its focused view. openFile is core.js's.
    async function lspDisplayFile(instance, uri) {
        const path = LSP_PROTOCOL.pathForUri(uri);
        if (!path || !isLiveInstance(instance)) return null;
        try {
            await runAsyncStep(instance, () => openFile(path));
        } catch (_) {
            return null;
        }
        if (!isLiveInstance(instance)) return null;
        const view = runWithInstance(instance, () => lspViewForPath(path));
        if (view) view.focus();
        return view;
    }

    // One file's update for client.sync(): the plugin's own changes when its base is what the server has, otherwise
    // (rebuilt view, buffer replaced while no view was mounted) the whole text as one replacement.
    function lspSyncWorkspaceFile(workspace, file) {
        const cm = workspace.conn.instance.cmModule;
        const view = file.getView();
        const plugin = view && cm.LSPPlugin.get(view);
        let doc;
        let changes;
        if (plugin) {
            doc = view.state.doc;
            if (doc === file.doc) {
                lspClearFilePlugins(cm, file);
                return null;
            }
            const base = plugin.syncedDoc;
            if (base === file.doc || base.eq(file.doc)) {
                if (plugin.unsyncedChanges.empty) {
                    file.doc = doc;
                    lspClearFilePlugins(cm, file);
                    return null;
                }
                changes = plugin.unsyncedChanges;
            } else if (doc.eq(file.doc)) {
                file.doc = doc;
                lspClearFilePlugins(cm, file);
                return null;
            } else {
                changes = cm.ChangeSet.of([{ from: 0, to: file.doc.length, insert: doc }], file.doc.length);
            }
        } else {
            const tab = workspace.tabFor(file.path);
            if (!tab || tab.content === file.contentRef) return null;
            file.contentRef = tab.content;
            const text = String(tab.content == null ? '' : tab.content);
            if (text === file.doc.toString()) return null;
            doc = lspTextOf(cm, text);
            changes = cm.ChangeSet.of([{ from: 0, to: file.doc.length, insert: doc }], file.doc.length);
        }
        const prevDoc = file.doc;
        file.doc = doc;
        file.version += 1;
        lspClearFilePlugins(cm, file);
        return { file, prevDoc, changes };
    }

    function lspTextOf(cm, content) {
        return cm.Text.of(String(content == null ? '' : content).split(/\r\n?|\n/));
    }

    function lspClearFilePlugins(cm, file) {
        file.views.forEach(view => {
            const plugin = cm.LSPPlugin.get(view);
            if (plugin) plugin.clear();
        });
    }

    // --- Diagnostics and messages -------------------------------------------------------------

    function lspHandleDiagnostics(conn, client, params) {
        if (conn.client !== client || !params || !isLiveInstance(conn.instance)) return;
        const path = LSP_PROTOCOL.pathForUri(params.uri);
        if (!path) return;
        const file = client.workspace.getFile(params.uri);
        // Findings for an older version of an open document would land on the wrong lines; a newer list follows.
        if (file && typeof params.version === 'number' && params.version !== file.version) return;
        const source = LSP_PROTOCOL.sourceForLanguage(conn.language);
        runWithInstance(conn.instance, () => replaceProblemsForFile(path, source, LSP_PROTOCOL.diagnosticsToProblems(path, params.diagnostics, source)));
    }

    function lspHandleShowMessage(conn, params) {
        if (!params || (params.type !== 1 && params.type !== 2) || !isLiveInstance(conn.instance)) return;
        runWithInstance(conn.instance, () => flashStatus(LSP_SERVER_NAMES[conn.language] + ': ' + String(params.message || ''), 6000));
    }

    function lspClearLanguageProblems(conn) {
        if (!isLiveInstance(conn.instance)) return;
        const source = LSP_PROTOCOL.sourceForLanguage(conn.language);
        runWithInstance(conn.instance, () => {
            const current = state.problems || [];
            const kept = current.filter(problem => problem.source !== source);
            if (kept.length !== current.length) setProblems(kept);
        });
    }

    // A ready server reports syntax errors itself; the bracket check's findings for its files would be duplicates.
    function lspDropSyntaxProblems(conn) {
        if (!isLiveInstance(conn.instance)) return;
        runWithInstance(conn.instance, () => {
            const current = state.problems || [];
            const kept = current.filter(problem => !(problem.source === 'syntax' && LSP_PROTOCOL.languageForPath(problem.file) === conn.language));
            if (kept.length !== current.length) setProblems(kept);
        });
    }

    function lspServesPath(path) {
        const language = LSP_PROTOCOL ? LSP_PROTOCOL.languageForPath(path) : null;
        return !!language && lspClientState(language) === 'ready';
    }

    // --- Code Studio writes ---------------------------------------------------------------------

    // After a branch switch: the changed files from git (open tabs as the fallback) go to the ready servers.
    function lspNotifyBranchSwitch() {
        const instance = state;
        if (!instance || !instance.lsp || !LSP_LANGUAGES.some(language => lspClientState(language) === 'ready')) return;
        const fallback = instance.openTabs.filter(isSourceTab).map(tab => ({ path: tab.path, type: 2 }));
        const here = sameWorkspace(instance);
        Promise.resolve(apiClient.exec(LSP_BRANCH_DIFF_COMMAND, WORKSPACE_ROOT, 30)).then(result => {
            if (!here()) return;
            const changes = lspParseNameStatus(result && result.output);
            runWithInstance(instance, () => lspNotifyFilesChanged(changes.concat(fallback)));
        }, () => {
            if (here()) runWithInstance(instance, () => lspNotifyFilesChanged(fallback));
        });
    }

    function lspParseNameStatus(output) {
        const types = { A: 1, M: 2, T: 2, D: 3 };
        return String(output || '').split('\n')
            .map(line => /^([AMTD])\t([^"].*)$/.exec(line.replace(/\r$/, '')))
            .filter(Boolean)
            .map(match => ({ path: match[2], type: types[match[1]] }));
    }

    on('files-changed', ({ paths, gone, head }, instance) => {
        if (head && !paths) {
            lspNotifyBranchSwitch();
            return;
        }
        const { files, names } = projectIndex(instance);
        const typeOf = path => (gone.includes(path) ? 3 : files && !names.has(codeStudioDesktopPath(path)) ? 1 : 2);
        lspNotifyFilesChanged(paths ? paths.map(path => ({ path, type: typeOf(path) })) : instance.openTabs.filter(isSourceTab).map(tab => ({ path: tab.path, type: 2 })));
    });

    function lspNotifyFilesChanged(changes) {
        const instance = state;
        if (!instance || !instance.lsp || !LSP_PROTOCOL) return;
        renewCounts();
        const ready = LSP_LANGUAGES.map(language => lspConnectionOf(instance, language))
            .filter(conn => conn && conn.state === 'ready' && conn.synced && conn.client);
        if (!ready.length) return;
        const events = [];
        (Array.isArray(changes) ? changes : []).forEach(change => {
            const path = change ? normalizeCodeStudioPath(change.path) : WORKSPACE_ROOT;
            const uri = path !== WORKSPACE_ROOT ? LSP_PROTOCOL.uriForPath(path) : null;
            if (!uri) return;
            events.push({ uri, language: LSP_PROTOCOL.languageForPath(path), type: [1, 2, 3].includes(change.type) ? change.type : 2 });
        });
        ready.forEach(conn => {
            // Source files go to their own server; project files (go.mod, package.json, tsconfig.json, ...) to every one.
            const mine = events.filter(event => !event.language || event.language === conn.language);
            if (!mine.length) return;
            lspTouchConnection(conn);
            conn.client.sync();
            mine.forEach(event => {
                if (event.type === 2 && conn.client.workspace.getFile(event.uri)) {
                    conn.client.notification('textDocument/didSave', { textDocument: { uri: event.uri } });
                }
            });
            conn.client.notification('workspace/didChangeWatchedFiles', { changes: mine.map(event => ({ uri: event.uri, type: event.type })) });
        });
    }
