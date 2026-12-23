(function () {
    const WORKSPACE_ROOT = '/workspace';
    const DEFAULT_EDITOR_FONT_SIZE = 13;
    const MIN_EDITOR_FONT_SIZE = 10;
    const MAX_EDITOR_FONT_SIZE = 24;

    const instances = new Map();
    let state = null;
    let latestWindowId = '';

    function createInstance(container, windowId, context) {
        return {
            root: container,
            windowId,
            context: context || {},
            readOnly: !!(context && context.readonly),
            policyRevision: 0,
            phase: 'loading', // 'loading', 'ready' or 'error'
            booted: false,    // the workspace, its files and the tabs of last time are there
            saveWaits: false, // the tabs were not stored yet, see saveState()
            disposers: [],

            // The frame: which docks and views are open (layout.js) and the deck above it (deck.js).
            layout: null,
            layoutMode: '',
            views: new Map(),
            zenMode: false,
            deck: null,

            // Workspace: 'local' or a saved SSH workspace, its connection and its container.
            workspaceId: 'local',
            workspace: null,
            workspaces: [],
            workspaceStatus: 'local',
            workspaceError: null,
            workspaceWasLost: false,
            workspaceSwitching: false,
            workspaceSwitchTarget: '',
            workspaceRetryAttempt: 0,
            workspaceRetryAt: 0,
            workspaceRetryTimer: 0,
            workspaceRetryTick: 0,
            workspaceDialog: null,
            containerStatus: 'unknown',
            containerInfo: null,
            project: null,
            projectNames: {}, // by workspace, from last time
            runEntries: {},   // by workspace: what Run runs

            // Files
            currentPath: WORKSPACE_ROOT,
            selectedDir: WORKSPACE_ROOT,
            files: [],
            filesLoaded: false,
            treeError: '',
            treeCache: {},
            expandedDirs: new Set(),
            recentFiles: [],

            // Editor
            editorType: null,
            cmModule: null,
            editorFontSize: DEFAULT_EDITOR_FONT_SIZE,
            openTabs: [],
            activeTabIndex: -1,
            tabNavigation: createTabNavigation(),
            // The split: the tab of each pane, the focused pane and the paths saved for the next start.
            splitMode: null,
            splitRatio: 0.5,
            splitPrimaryTab: null,
            splitSecondaryTab: null,
            splitFocus: 'primary',
            splitRestore: null,
            findOpen: false,
            findReplaceOpen: false,
            findQuery: '',
            findReplaceText: '',
            findCaseSensitive: false,
            findWholeWord: false,
            findRegex: false,
            findMatches: [],
            findIndex: -1,

            // Search in files
            searchResults: [],
            searchPerformed: false,
            searchTruncated: false,
            searchQuery: '',
            searchOptions: null,

            // Bottom dock
            terminal: null,
            fitAddon: null,
            ws: null,
            terminalSessions: [],
            activeTerminalSession: 0,
            terminalFitScheduled: false,
            problems: [],
            diagnosticsRunning: false,
            diagnosticsRequest: null,
            lastDiagnosticsAt: 0,
            outputLines: [],
            outputSource: '',

            // Aura
            agentMessages: [],
            agentBusy: false,
            agentAbortController: null,
            pendingSuggestion: null,

            // Git. gitRepository is the path of the project below the workspace root; '' is the root itself.
            gitRepository: '',
            gitReview: newGitReview(),
            gitBranch: '',
            gitChanges: [],
            gitLog: [],
            gitIsRepo: null,
            gitHistory: [],
            gitHistoryOpen: true,
            gitHistoryPath: '',
            gitHistoryRequest: null,
            gitCommitMessage: '',
            gitIdentityPrompt: false,
            gitIdentityName: '',
            gitIdentityEmail: '',

            statusMessage: '',
            statusTimer: null,

            // What is on screen, for code that only asks. Changing it goes through showView(), hideDock() and toggleDock().
            get sidebarVisible() { return dockIsVisible('left', this); },
            get panelVisible() { return dockIsVisible('bottom', this); },
            get activePanel() { return runWithInstance(this, () => activeView('bottom')); },
            get agentVisible() { return runWithInstance(this, () => viewIsVisible('aura')); },
            get gitVisible() { return runWithInstance(this, () => viewIsVisible('git')); },
            get searchVisible() { return runWithInstance(this, () => viewIsVisible('search')); }
        };
    }

    function currentInstance() {
        if (state && instances.get(state.windowId) === state) return state;
        if (latestWindowId && instances.has(latestWindowId)) return instances.get(latestWindowId);
        const iterator = instances.values().next();
        return iterator.done ? null : iterator.value;
    }

    function isLiveInstance(instance) {
        return instance && instances.get(instance.windowId) === instance;
    }

    function sessionRevision(instance) {
        return JSON.stringify(instance.openTabs.map(tab => [tab.path, tab.kind || '', editorValue(tab)]));
    }

    function sessionDirty(instance) {
        return instance.openTabs.some(tab => tab.modified || !!tab.pendingSave);
    }

    function registerSessionAction(instance) {
        const context = instance.context;
        if (typeof context.registerSessionAction !== 'function') return;
        instance.sessionActionOff = context.registerSessionAction(instance.windowId, {
            inspect: () => ({
                dirty: sessionDirty(instance),
                revision: sessionRevision(instance),
                label: instance.openTabs[instance.activeTabIndex]?.path || 'Code Studio'
            }),
            decide: snapshot => context.decideSessionAction?.({ title: snapshot.title, label: snapshot.label, dirty: snapshot.dirty }),
            save: async expectedRevision => {
                if (!isLiveInstance(instance) || !canWrite(instance) || sessionRevision(instance) !== expectedRevision) return false;
                const pending = instance.openTabs.map(tab => tab.pendingSave).filter(Boolean);
                if (pending.length) await Promise.all(pending);
                if (!isLiveInstance(instance) || sessionRevision(instance) !== expectedRevision) return false;
                // Save actions would change the text and break the revision handshake, so this save writes the buffers as they are.
                if (sessionDirty(instance) && !await runWithInstance(instance, () => saveAllFiles({ skipSaveActions: true }))) return false;
                return !sessionDirty(instance) && sessionRevision(instance) === expectedRevision
                    ? { revision: expectedRevision }
                    : false;
            }
        });
    }

    function runWithInstance(instance, fn) {
        if (!instance || typeof fn !== 'function') return undefined;
        const previous = state;
        state = instance;
        try {
            return fn();
        } finally {
            state = previous;
        }
    }

    async function runAsyncStep(instance, fn) {
        if (!isLiveInstance(instance)) return undefined;
        return runWithInstance(instance, () => fn(instance));
    }

    function bindInstance(instance, fn) {
        return function boundCodeStudioHandler(...args) {
            if (!isLiveInstance(instance)) return undefined;
            return runWithInstance(instance, () => fn.apply(this, args));
        };
    }

    function bind(fn) {
        return bindInstance(state, fn);
    }

    function addDisposer(instance, disposeFn) {
        if (instance && typeof disposeFn === 'function') instance.disposers.push(disposeFn);
    }

    function registerDisposer(disposeFn) {
        if (!state || typeof disposeFn !== 'function') return () => {};
        const owner = state;
        owner.disposers.push(disposeFn);
        return () => {
            if (state === owner) state.disposers = state.disposers.filter(item => item !== disposeFn);
            else owner.disposers = owner.disposers.filter(item => item !== disposeFn);
        };
    }

    function clampEditorFontSize(value) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return DEFAULT_EDITOR_FONT_SIZE;
        return Math.min(MAX_EDITOR_FONT_SIZE, Math.max(MIN_EDITOR_FONT_SIZE, Math.round(numeric)));
    }

    function tr(key, fallback, vars) {
        const translator = typeof window.t === 'function'
            ? window.t
            : (window.AuraGo && typeof window.AuraGo.t === 'function' ? window.AuraGo.t : null);
        let text = translator ? translator(key, vars || {}) : key;
        if (text === key) text = fallback || key;
        Object.entries(vars || {}).forEach(([name, value]) => {
            text = text.replaceAll('{{' + name + '}}', String(value));
            text = text.replaceAll('{' + name + '}', String(value));
        });
        return text;
    }

    function esc(value) {
        return String(value == null ? '' : value)
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    }

    function normalizeCodeStudioPath(rawPath) {
        let value = String(rawPath || '').replace(/\\/g, '/').replace(/\0/g, '');
        if (!value) return WORKSPACE_ROOT;
        value = value.replace(/^file:\/+/i, '/').replace(/\/+/g, '/');
        if (/^[a-zA-Z]:\//.test(value) || value.startsWith('~')) return WORKSPACE_ROOT;
        const lower = value.toLowerCase();
        if (lower.startsWith('/home/') || lower.startsWith('/users/') || lower.startsWith('/var/') || lower.startsWith('/tmp/')) return WORKSPACE_ROOT;
        if (value === 'workspace' || lower.startsWith('workspace/')) {
            value = '/' + value;
        } else if (!value.startsWith('/')) {
            value = WORKSPACE_ROOT + '/' + value.replace(/^\.\//, '');
        }
        if (value !== WORKSPACE_ROOT && !value.startsWith(WORKSPACE_ROOT + '/')) return WORKSPACE_ROOT;
        const parts = [];
        for (const part of value.split('/')) {
            if (!part || part === '.') continue;
            if (part === '..') {
                if (parts.length <= 1) return WORKSPACE_ROOT;
                parts.pop();
                continue;
            }
            parts.push(part);
        }
        if (!parts.length || parts[0] !== 'workspace') return WORKSPACE_ROOT;
        return '/' + parts.join('/');
    }

    function codeStudioDesktopPath(rawPath) {
        const path = normalizeCodeStudioPath(rawPath);
        return path === WORKSPACE_ROOT ? '' : path.slice(WORKSPACE_ROOT.length + 1);
    }

    function desktopToCodeStudioPath(rawPath) {
        const value = String(rawPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!value) return WORKSPACE_ROOT;
        if (value === 'workspace' || value.startsWith('workspace/')) return normalizeCodeStudioPath(value);
        return normalizeCodeStudioPath(WORKSPACE_ROOT + '/' + value);
    }

    function codeStudioParentPath(rawPath) {
        const path = normalizeCodeStudioPath(rawPath);
        if (path === WORKSPACE_ROOT) return WORKSPACE_ROOT;
        const index = path.lastIndexOf('/');
        if (index <= WORKSPACE_ROOT.length) return WORKSPACE_ROOT;
        return path.slice(0, index) || WORKSPACE_ROOT;
    }

    async function render(container, windowId, context) {
        if (!container) return;
        dispose(windowId);
        const instance = createInstance(container, windowId, context);
        instances.set(windowId, instance);
        registerSessionAction(instance);
        // Its button stays off the page, the command send-email presses it.
        instance.emailExport = window.AuraDesktopEmail?.attach(windowId, () => null, () => {
            const tab = instance.openTabs[instance.activeTabIndex];
            return {key:tab, disabled:!isLiveInstance(instance)||!tab||tab.binary||isVirtualTab(tab), subject:tab?.path.split('/').pop(),
                formats:tab?[{id:'source',label:tab.path.split('/').pop()}]:[],
                createFiles:async()=>[new File([tab.content],tab.path.split('/').pop(),{type:'text/plain;charset=utf-8'})]};
        });
        latestWindowId = windowId;
        runWithInstance(instance, () => {
            watchStudioPolicy();
            watchAgentFileChanges();
            loadState();
            container.innerHTML = shellMarkup();
            watchStudioTheme();
            buildShell();
            coverEditor(tr('codeStudio.starting', 'Starting container...'));
        });
        try {
            // The editor and its font load while the container starts.
            const editorReady = runWithInstance(instance, () => Promise.all([loadEditorModule(instance), loadCodeFont()]));
            await runAsyncStep(instance, prepareContainer);
            await editorReady;
            if (!isLiveInstance(instance)) return;
            runWithInstance(instance, renderShell);
            if (context && typeof context.setWindowBeforeClose === 'function') {
                context.setWindowBeforeClose(windowId, () => confirmWindowClose(instance));
            }
            // The workspace of last time: the container or an SSH folder, which connects first.
            await runAsyncStep(instance, workspaceBoot);
            await runAsyncStep(instance, () => refreshFiles(instance.currentPath));
            await runAsyncStep(instance, restoreTabs);
            if (context && context.path) await runAsyncStep(instance, () => openPath(context.path));
            await runAsyncStep(instance, workspaceReady);
        } catch (err) {
            if (isLiveInstance(instance)) runWithInstance(instance, () => renderError(err.message || String(err)));
        }
    }

    // The files and tabs of a workspace are there: the editor appears, and what waits for a workspace starts.
    function workspaceReady() {
        state.booted = true;
        if (state.saveWaits) saveState();
        uncoverEditor();
        startTerminal();
        scheduleGitRefresh();
        emit('workspace', { id: state.workspaceId, workspace: activeWorkspace() });
    }

    // Text measured with a fallback font would move when the real one arrives.
    function loadCodeFont() {
        const font = getComputedStyle(studioRoot()).getPropertyValue('--cs-code-font').trim();
        if (!font || !document.fonts || !document.fonts.load) return Promise.resolve();
        return Promise.race([document.fonts.load('13px ' + font), new Promise(resolve => setTimeout(resolve, 1500))]).catch(() => {});
    }

    function dispose(windowId) {
        if (!windowId) {
            const instance = currentInstance();
            windowId = instance && instance.windowId;
        }
        const instance = instances.get(windowId);
        if (!instance) return;
        instance.sessionActionOff?.();
        if (instance.agentAbortController) instance.agentAbortController.abort();
        if (instance.knowledgeClose) instance.knowledgeClose();
        disposeViews(instance);
        closeTerminalSessionSockets(instance);
        closeOverlays(windowId);
        window.CodeStudioCommandPalette?.close(windowId);
        if (instance.gitRefreshTimer) clearTimeout(instance.gitRefreshTimer);
        if (instance.checkTimer) clearTimeout(instance.checkTimer);
        for (const disposeFn of [...(instance.disposers || [])]) {
            try { disposeFn(); } catch (_) {}
        }
        instance.openTabs.forEach(tab => destroyTabView(tab, true));
        if (instance.statusTimer) clearTimeout(instance.statusTimer);
        instances.delete(windowId);
        if (state === instance) state = null;
        if (latestWindowId === windowId) latestWindowId = instances.size ? Array.from(instances.keys()).pop() : '';
    }

    function closeTerminalSessionSockets(instance) {
        if (!instance) return;
        instance.terminalSessions.forEach(session => session.dispose && session.dispose());
        instance.terminalSessions = [];
        instance.ws = instance.terminal = instance.fitAddon = instance.runSession = null;
    }

    function rememberContainerStatus(payload, policyRevision) {
        const info = payload || {};
        state.containerInfo = info;
        if (policyRevision === state.policyRevision && typeof info.read_only === 'boolean') applyStudioPolicy(info.read_only);
        info.read_only = state.readOnly;
        if (info.running) state.containerStatus = 'running';
        else if (info.error || info.state === 'error') state.containerStatus = 'error';
        else state.containerStatus = 'starting';
    }

    function canWrite(instance = state) {
        return isLiveInstance(instance) && !instance.readOnly;
    }

    function policyDisables(id, tab = activeTab()) {
        if (id === 'run-current') id = 'run';
        const writes = ['new-file', 'new-folder', 'save', 'save-all', 'upload', 'rename', 'delete', 'run', 'run-entry', 'new-terminal', 'comments', 'tests', 'refactor'];
        if (!canWrite() && writes.includes(id)) return true;
        return ['save', 'run', 'split-right', 'split-down', 'explain', 'comments', 'tests', 'refactor'].includes(id) && (!tab || isVirtualTab(tab));
    }

    // Why a command cannot run now, for its tooltip.
    function unavailableReason(id, tab = activeTab()) {
        if (!policyDisables(id, tab)) return '';
        return policyDisables(id, { path: '' }) ? tr('codeStudio.readOnlyReason', 'The desktop is read-only.') : tr('codeStudio.noFileOpen', 'No file open');
    }

    function watchStudioPolicy() {
        const instance = state;
        const onPolicy = bindInstance(instance, event => {
            const policy = event.detail || {};
            if (typeof policy.readonly === 'boolean') {
                instance.policyRevision++;
                applyStudioPolicy(policy.readonly);
            }
        });
        document.addEventListener('aurago:desktop-policy', onPolicy);
        registerDisposer(() => document.removeEventListener('aurago:desktop-policy', onPolicy));
    }

    function applyStudioPolicy(readOnly) {
        if (state.readOnly === readOnly) return;
        state.readOnly = readOnly;
        state.context.readonly = readOnly;
        if (state.containerInfo) state.containerInfo.read_only = readOnly;
        state.openTabs.forEach(tab => (tab.views || []).forEach(view => {
            if (view.csPolicy) view.dispatch({ effects: view.csPolicy.reconfigure(editorPolicyExtensions(state.cmModule)) });
            if (view.textarea) view.textarea.readOnly = readOnly;
        }));
        lspApplyAvailability(); // A read-only desktop turns LSP off; the bridge would refuse it anyway
        if (readOnly) {
            state.terminalSessions.forEach(session => session.dispose && session.dispose());
            state.terminalSessions = [];
            state.runSession = null;
            syncTerminalAliases();
        }
        // While the container starts only the rule is kept; renderShell() draws with it.
        if (state.phase !== 'ready') return;
        startTerminal();
        renderTerminal();
        renderWindowMenus();
        renderDeckState();
        refreshHeads();
        updatePolicyControls();
        updateSuggestionStatus();
        renderStatus();
        window.CodeStudioCommandPalette?.refresh(state.windowId);
    }

    // The controls inside the views that write, run or change something.
    function updatePolicyControls() {
        const root = studioRoot();
        if (!root) return;
        updateFileActionPolicy(root);
        updateGitControls();
        updateQuickActions();
        const message = root.querySelector('[data-git-commit-msg]');
        if (message) message.readOnly = !canWrite();
        updateProjectReplaceControls();
    }

    async function prepareContainer(instance) {
        const target = instance || state;
        let policyRevision = target.policyRevision;
        const status = await apiClient.status();
        const payload = status.code_studio || {};
        if (!payload.enabled) throw new Error(tr('codeStudio.dockerUnavailable', 'Docker is not available. Code Studio requires Docker.'));
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => rememberContainerStatus(payload, policyRevision));
        if (payload.running) return;
        if (payload.error) throw new Error(payload.error);
        runWithInstance(target, () => coverEditor(containerWaitMessage(payload)));
        await apiClient.files(WORKSPACE_ROOT);
        if (!isLiveInstance(target)) return;
        policyRevision = target.policyRevision;
        const started = await apiClient.status();
        if (!isLiveInstance(target)) return;
        const next = started.code_studio || {};
        if (!next.running && next.error) throw new Error(next.error);
        runWithInstance(target, () => {
            rememberContainerStatus(next.running ? next : Object.assign({}, next, { running: true, state: 'running' }), policyRevision);
        });
    }

    async function loadEditorModule(instance) {
        const target = instance || state;
        try {
            const cmModule = await import('/js/vendor/codemirror-bundle.esm.js');
            if (!isLiveInstance(target)) return;
            runWithInstance(target, () => {
                state.cmModule = cmModule;
                state.editorType = 'codemirror';
            });
        } catch (err) {
            console.warn('CodeMirror ESM failed, using textarea fallback', err);
            if (!isLiveInstance(target)) return;
            runWithInstance(target, () => {
                state.cmModule = null;
                state.editorType = 'textarea';
            });
        }
    }

    // Wires the frame of a new window. The docks are there at once, their views follow when the container runs.
    function buildShell() {
        const root = studioRoot();
        if (typeof state.context.wireContextMenuBoundary === 'function') state.context.wireContextMenuBoundary(root);
        root.style.setProperty('--cs-code-size', clampEditorFontSize(state.editorFontSize) + 'px');
        mountDeck();
        wireTabBar();
        wireResizers();
        wireDockOverlays();
        wireShortcuts();
        watchStudioSize();
        root.querySelector('[data-zen-exit]').addEventListener('click', bind(toggleZenMode));
        renderLayout();
    }

    function renderShell() {
        state.phase = 'ready';
        studioRoot().dataset.phase = 'ready';
        renderLayout();
        renderFindWidget();
        renderStatus();
    }

    // Lies over the editor while there is nothing to edit yet, and tells why.
    function coverEditor(message) {
        const cover = shellPart('[data-editor-cover]');
        cover.hidden = false;
        cover.innerHTML = `<div class="cs-cover-wait" role="status"><span class="cs-loader" aria-hidden="true"></span><span>${esc(message)}</span></div>`;
    }

    function uncoverEditor() {
        const cover = shellPart('[data-editor-cover]');
        cover.hidden = true;
        cover.replaceChildren();
    }

    function renderError(message) {
        state.containerStatus = 'error';
        state.phase = 'error';
        studioRoot().dataset.phase = 'error';
        renderLayout();
        const cover = shellPart('[data-editor-cover]');
        cover.hidden = false;
        cover.innerHTML = `<div class="cs-empty" role="alert">${csIcon('error', 32)}
            <div class="cs-empty-title">${esc(tr('codeStudio.startFailed', 'Code Studio could not start'))}</div>
            <div class="cs-empty-hint">${esc(message)}</div>
            <div class="cs-empty-actions"><button type="button" class="cs-btn is-primary" data-retry>${csIcon('refresh', 14)}<span>${esc(tr('codeStudio.tryAgain', 'Try again'))}</span></button></div>
        </div>`;
        cover.querySelector('[data-retry]').addEventListener('click', bind(() => render(state.root, state.windowId, state.context || {})));
    }

    async function confirmWindowClose(instance) {
        if (!isLiveInstance(instance)) return true;
        const dirty = instance.openTabs.filter(tab => tab.modified);
        if (!dirty.length) return true;
        return runWithInstance(instance, () => confirmValue(
            tr('codeStudio.unsavedWindowPrompt', '{{count}} files have unsaved changes. Close Code Studio anyway?', { count: dirty.length }),
            { confirmLabel: tr('codeStudio.discard', 'Discard'), confirmIcon: 'trash' }
        ));
    }

    async function restoreTabs() {
        const target = state;
        if (!target) return;
        const savedPaths = target.openTabs.map(tab => tab.path);
        const pinnedPaths = new Set(target.openTabs.filter(tab => tab.pinned).map(tab => tab.path));
        const navigation = target.tabNavigation;
        if (!savedPaths.length && !(target.context && target.context.path) && !workspaceIsRemote(target)) {
            for (const name of ['hello.go', 'hello.py', 'hello.c', 'hello.js', 'hello.ts']) {
                const path = WORKSPACE_ROOT + '/' + name;
                if (target.files.some(file => file.path === path && file.type !== 'directory')) savedPaths.push(path);
            }
        }
        const desiredPath = savedPaths[target.activeTabIndex] || savedPaths[0];
        state.openTabs = [];
        const contents = await Promise.all(savedPaths.map(path => runAsyncStep(target, () => apiClient.file(path)).catch(err => {
            console.warn('Failed to restore Code Studio tab', path, err);
            return null;
        })));
        if (!isLiveInstance(target) || target.tabNavigation !== navigation) return;
        const restored = savedPaths.map((path, index) => contents[index] && !target.openTabs.some(tab => tab.path === path && isSourceTab(tab))
            ? newFileTab(path, contents[index].content) : null).filter(Boolean);
        const current = target.openTabs[target.activeTabIndex]; // Something was opened in the meantime.
        target.openTabs.unshift(...restored);
        if (current) target.activeTabIndex = target.openTabs.indexOf(current);
        runWithInstance(target, () => {
            for (const tab of restored) tab.pinned = pinnedPaths.has(tab.path);
            restoreSplitTabs(); // before the remembered tab lands in the focused pane
            const desired = current ? state.activeTabIndex : Math.max(0, state.openTabs.findIndex(tab => tab.path === desiredPath));
            activateTab(state.openTabs.length ? desired : -1, state.openTabs.length > 0, false);
            restored.forEach(tab => emit('file-open', { tab, path: tab.path, restored: true }));
        });
    }

    function newFileTab(path, content) {
        return { path, content: content || '', modified: false, language: languageForPath(path), view: null };
    }

    function tabHasLocalState(tab) {
        return !tab || isVirtualTab(tab) || tab.modified || !!tab.pathMutation || !!tab.pendingSave;
    }

    // An open tab goes stale when something else (the agent) writes its file. A tab without
    // local changes re-reads the file; the new text only lands while the buffer is still untouched.
    async function reloadCleanTabFromDisk(target, tab) {
        if (tabHasLocalState(tab)) return;
        const path = tab.path;
        let content;
        try {
            const result = await apiClient.file(path);
            content = result && typeof result.content === 'string' ? result.content : '';
        } catch (_) {
            return;
        }
        if (!isLiveInstance(target) || !target.openTabs.includes(tab) || tab.path !== path || tabHasLocalState(tab)) return;
        runWithInstance(target, () => {
            if (content === editorValue(tab)) return;
            tab.content = content;
            tab.revision = (tab.revision || 0) + 1;
            // Drop the live views and both snapshots: createCodeMirrorEditor reuses a snapshot's state
            // and renderEditor would take a fresh snapshot of a live view, either brings the stale text back.
            destroyTabView(tab, true);
            if (activeTab() === tab) renderEditor();
            renderTabs();
            renderStatus();
            updateSuggestionStatus();
            scheduleDocumentCheck();
        });
    }

    async function openFile(path, persist, onReady) {
        const target = state;
        if (!target) return;
        const request = target.openRequest = Symbol();
        path = normalizeCodeStudioPath(path);
        if (path === WORKSPACE_ROOT) {
            await refreshFiles(WORKSPACE_ROOT);
            return;
        }
        const existing = state.openTabs.findIndex(tab => tab.path === path && !isVirtualTab(tab));
        if (existing >= 0) {
            const tab = state.openTabs[existing];
            activateTab(existing);
            emit('file-open', { tab, path });
            await reloadCleanTabFromDisk(target, tab);
            if (isLiveInstance(target) && typeof onReady === 'function') runWithInstance(target, () => {
                if (activeTab() === tab && tab.path === path) onReady(tab);
            });
            return;
        }
        renderStatus(tr('codeStudio.editorLoading', 'Loading editor...'));
        const result = await apiClient.file(path);
        if (!isLiveInstance(target) || target.openRequest !== request) return;
        runWithInstance(target, () => {
            const tab = newFileTab(path, result.content);
            state.openTabs.push(tab);
            state.tabNavigation.closed = state.tabNavigation.closed.filter(item => item.path !== path);
            state.recentFiles = [path, ...state.recentFiles.filter(item => item !== path)].slice(0, 20);
            activateTab(state.openTabs.length - 1, persist !== false);
            emit('file-open', { tab, path });
            if (typeof onReady === 'function') onReady(tab);
        });
        if (persist !== false) runAsyncStep(target, () => revealInTree(path));
    }

    async function openPath(path, persist) {
        const target = state;
        if (!isLiveInstance(target)) return;
        path = normalizeCodeStudioPath(path);
        const request = target.pathRequest = Symbol();
        try {
            if (path === WORKSPACE_ROOT) return await refreshFiles(path);
            const parent = await apiClient.files(parentPath(path));
            if (!isLiveInstance(target) || target.pathRequest !== request) return;
            const entry = (parent.files || []).find(file => file.path === path);
            if (entry && entry.type === 'directory') await runAsyncStep(target, () => refreshFiles(path));
            else await runAsyncStep(target, () => openFile(path, persist));
        } catch (err) {
            if (isLiveInstance(target) && target.pathRequest === request) runWithInstance(target, () => showOperationError(err));
        }
    }

    function activateTab(index, persist, track = true) {
        if (persist !== false && track && index !== state.activeTabIndex) rememberTabLocation();
        state.openRequest = null;
        state.activeTabIndex = index;
        renderTabs();
        renderBreadcrumbs();
        renderEditor();
        renderStatus();
        if (persist !== false) saveState();
    }

    async function closeTab(index, force) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        const tab = target.openTabs[index];
        if (!tab) return false;
        if (tab.modified && !force) {
            const confirmed = await confirmValue(
                tr('codeStudio.unsavedClosePrompt', '{{name}} has unsaved changes. Close anyway?', { name: baseName(tab.path) }),
                { confirmLabel: tr('codeStudio.discard', 'Discard'), confirmIcon: 'trash' }
            );
            if (!confirmed || !isLiveInstance(target)) return false;
            index = target.openTabs.indexOf(tab);
            if (index < 0) return false;
        }
        runWithInstance(target, () => {
            const wasActive = state.activeTabIndex === index;
            const restoreFocus = shellPart('[data-tabs]')?.contains(document.activeElement)
                || shellPart('[data-editor]')?.contains(document.activeElement);
            rememberClosedTabs([tab]);
            // Closing the secondary pane's tab closes the split; the primary pane's tab stays active.
            const splitKeep = closeSplitForTab(tab);
            destroyTabView(tab, true);
            state.openTabs.splice(index, 1);
            if (splitKeep) state.activeTabIndex = state.openTabs.indexOf(splitKeep);
            else if (wasActive) state.activeTabIndex = Math.min(index, state.openTabs.length - 1);
            else if (state.activeTabIndex > index) state.activeTabIndex -= 1;
            if (state.activeTabIndex >= state.openTabs.length) state.activeTabIndex = state.openTabs.length - 1;
            renderTabs();
            renderBreadcrumbs();
            renderEditor();
            renderStatus();
            saveState();
            if (restoreFocus) focusAfterTabClose();
        });
        return true;
    }

    async function closeTabs(predicate) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        const victims = target.openTabs.filter(predicate);
        if (!victims.length) return false;
        const dirty = victims.filter(tab => tab.modified);
        if (dirty.length) {
            const confirmed = await confirmValue(
                tr('codeStudio.unsavedTabsPrompt', '{{count}} files have unsaved changes. Close them anyway?', { count: dirty.length }),
                { confirmLabel: tr('codeStudio.discard', 'Discard'), confirmIcon: 'trash' }
            );
            if (!confirmed || !isLiveInstance(target) || victims.some(tab => !target.openTabs.includes(tab) || !predicate(tab))) return false;
        }
        runWithInstance(target, () => {
            const keep = activeTab();
            rememberClosedTabs(victims);
            victims.forEach(tab => destroyTabView(tab, true));
            state.openTabs = state.openTabs.filter(tab => !victims.includes(tab));
            const keepIndex = state.openTabs.indexOf(keep);
            state.activeTabIndex = keepIndex >= 0 ? keepIndex : Math.min(Math.max(state.activeTabIndex, 0), state.openTabs.length - 1);
            renderTabs();
            renderBreadcrumbs();
            renderEditor();
            renderStatus();
            saveState();
        });
        return true;
    }

    function saveTab(target, tab) {
        if (!canWrite(target) || !tab || isVirtualTab(tab) || !target.openTabs.includes(tab) || tab.pathMutation) return Promise.resolve(false);
        const content = editorValue(tab);
        const path = tab.path;
        const pending = (tab.pendingSave || Promise.resolve()).then(async () => {
            if (!canWrite(target) || !target.openTabs.includes(tab) || tab.path !== path) return false;
            try {
                await apiClient.writeFile(path, content);
            } catch (err) {
                // The tab stays dirty; in an SSH workspace a toast says why.
                if (isLiveInstance(target)) runWithInstance(target, () => { showOperationError(err); workspaceSaveFailed(tab, err); });
                return false;
            }
            if (!canWrite(target) || !target.openTabs.includes(tab) || tab.path !== path) return false;
            return runWithInstance(target, () => {
                scheduleGitRefresh();
                lspNotifyFilesChanged([{ path, type: 2 }]); // DidSave + didChangeWatchedFiles
                tab.modified = editorValue(tab) !== content;
                // Menu eligibility must see the acknowledged write, but never clear a newer queued save.
                if (tab.pendingSave === pending) tab.pendingSave = null;
                renderTabs();
                if (!tab.modified) flashStatus(tr('codeStudio.saved', 'Saved'));
                saveState();
                emit('file-save', { tab, path });
                return !tab.modified;
            });
        });
        tab.pendingSave = pending;
        pending.finally(() => { if (tab.pendingSave === pending) tab.pendingSave = null; });
        return pending;
    }

    function saveCurrentFile() {
        // An explicit save runs the save actions of the editor settings first.
        return saveTabWithActions(state, activeTab());
    }

    async function saveAllFiles(options) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        // The desktop's session save passes skipSaveActions and writes the buffers as they are.
        const save = options && options.skipSaveActions === true ? saveTab : saveTabWithActions;
        const results = await Promise.all(target.openTabs.filter(tab => tab.modified).map(tab => save(target, tab)));
        return results.every(Boolean);
    }

    async function mutatePath(target, file, operation) {
        if (!canWrite(target) || isVirtualTab(file)) return false;
        const tabs = target.openTabs.filter(tab => tab.path === file.path || tab.path.startsWith(file.path + '/'));
        if (tabs.some(tab => tab.pathMutation)) return false;
        tabs.forEach(tab => { tab.pathMutation = true; });
        target.openRequest = null;
        try {
            await Promise.all(tabs.map(tab => tab.pendingSave));
            if (!canWrite(target)) return false;
            await operation();
            if (isLiveInstance(target)) runWithInstance(target, scheduleGitRefresh);
            return isLiveInstance(target);
        } finally {
            tabs.forEach(tab => { tab.pathMutation = false; });
        }
    }

    async function openFileFromDialog() {
        const target = state;
        if (!isLiveInstance(target)) return;
        const ctx = target.context || {};
        if (typeof ctx.openFileDialog !== 'function') return;
        const result = await ctx.openFileDialog({
            title: tr('desktop.file_dialog_open', 'Open'),
            initialPath: codeStudioDesktopPath(target.currentPath),
            filters: [{
                label: tr('codeStudio.files', 'Files'),
                extensions: ['.c', '.h', '.go', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.rs', '.json', '.html', '.css', '.md', '.txt', '.yaml', '.yml']
            }]
        });
        if (!result || result.canceled || !result.path || !isLiveInstance(target)) return;
        await runAsyncStep(target, () => openFile(desktopToCodeStudioPath(result.path)));
    }

    // Brings the terminal to the front and returns the session to write into: the given one, the one in front or a new one.
    // A shell that has ended, for example after a restart of the container, is started again.
    function focusRunTerminal(session) {
        showView('terminal');
        if (!activeTerminalSession()) addTerminalSession();
        const terminal = session && state.terminalSessions.includes(session) ? session : activeTerminalSession();
        if (!terminal) return null;
        const index = state.terminalSessions.indexOf(terminal);
        if (terminal.ws && terminal.ws.readyState > WebSocket.OPEN) {
            state.activeTerminalSession = index;
            restartTerminalSession();
        } else if (index !== state.activeTerminalSession) {
            switchTerminalSession(index);
        } else if (terminal.term && typeof terminal.term.focus === 'function') {
            terminal.term.focus();
        }
        return activeTerminalSession();
    }

    // Types a command into the terminal. detail goes along with 'run-start', for example { kind: 'file', path }.
    function runInTerminal(command, detail) {
        if (!canWrite()) return;
        const terminal = focusRunTerminal();
        if (!terminal) return;
        state.runSession = terminal;
        command = workspaceShellCommand(command);
        renderStatus(tr('codeStudio.running', 'Running...'));
        writeTerminalBytes(command + '\n', terminal);
        renderTerminal();
        emit('run-start', Object.assign({ command, session: terminal }, detail));
    }

    async function runCurrentFile() {
        const target = state;
        if (!canWrite(target)) return;
        const tab = activeTab();
        if (!tab || isVirtualTab(tab)) return;
        const path = tab.path;
        let content = editorValue(tab);
        if (tab.modified || tab.pendingSave) {
            // The save runs the save actions, which may change the text that gets saved and run.
            if (!await saveTabWithActions(target, tab)) return;
            content = editorValue(tab);
        }
        if (!canWrite(target) || !target.openTabs.includes(tab) || tab.path !== path || tab.pathMutation || tab.modified || editorValue(tab) !== content) return;
        runWithInstance(target, () => {
            const command = runCommandFor(path);
            if (command) runInTerminal(command, { kind: 'file', path });
            else flashStatus(tr('codeStudio.noRunner', 'No runner for this file'));
        });
    }

    function toggleSidebar() { toggleDock('left'); }

    function showOperationError(err) {
        const message = err && err.message ? err.message : String(err || '');
        // In an SSH workspace the error is not a container error.
        renderStatus(workspaceIsRemote() ? workspaceErrorText('other', { error: message }) : tr('codeStudio.containerError', 'Container error: {error}', { error: message }));
        writeTerminalLine(message);
    }

    function languageForPath(path) {
        // A Dockerfile is recognised by its name (Dockerfile, Dockerfile.dev, app.dockerfile).
        const name = String(path || '').split('/').pop();
        if (/^dockerfile(\.|$)/i.test(name) || /\.dockerfile$/i.test(name)) return 'dockerfile';
        const ext = String(path || '').split('.').pop().toLowerCase();
        return ({ js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx', py: 'python', go: 'go', bas: 'wasbas', c: 'c', h: 'c', rs: 'rust', json: 'json', html: 'html', htm: 'html', css: 'css', md: 'markdown', yml: 'yaml', yaml: 'yaml', sql: 'sql', java: 'java', php: 'php', xml: 'xml', svg: 'xml', sh: 'shell', bash: 'shell', toml: 'toml' })[ext] || '';
    }

    function languageExtension(cm, language) {
        // The JavaScript family shares one CodeMirror mode; the dialect decides how
        // TypeScript and JSX are parsed and highlighted.
        const map = {
            javascript: () => cm.javascript && cm.javascript(),
            jsx: () => cm.javascript && cm.javascript({ jsx: true }),
            typescript: () => cm.javascript && cm.javascript({ typescript: true }),
            tsx: () => cm.javascript && cm.javascript({ jsx: true, typescript: true }),
            python: () => cm.python && cm.python(),
            go: () => cm.go && cm.go(),
            c: () => cm.cpp && cm.cpp(),
            rust: () => cm.rust && cm.rust(),
            json: () => cm.json && cm.json(),
            html: () => cm.html && cm.html(),
            css: () => cm.css && cm.css(),
            markdown: () => cm.markdown && cm.markdown(),
            yaml: () => cm.yaml && cm.yaml(),
            sql: () => cm.sql && cm.sql(),
            java: () => cm.java && cm.java(),
            php: () => cm.php && cm.php(),
            xml: () => cm.xml && cm.xml(),
            shell: () => streamLanguageSupport(cm, cm.shell),
            dockerfile: () => streamLanguageSupport(cm, cm.dockerFile),
            toml: () => streamLanguageSupport(cm, cm.toml)
        };
        const factory = map[language];
        if (typeof factory !== 'function') return [];
        const support = factory();
        return support ? [support] : [];
    }

    // Legacy modes (shell, Dockerfile, TOML) become a language through StreamLanguage, once per page.
    const streamLanguageCache = new Map();

    function streamLanguageSupport(cm, parser) {
        if (!cm.StreamLanguage || !parser) return null;
        if (!streamLanguageCache.has(parser)) streamLanguageCache.set(parser, cm.StreamLanguage.define(parser));
        return streamLanguageCache.get(parser);
    }

    // A WasBas project is the workspace root with its entry file (wasbas.json, src/main.bas or main.bas) and the
    // modules it imports. Run starts the project when the workspace has such an entry, so that the modules of the
    // entry resolve; without one it runs the file alone, like the other languages.
    function wasbasProjectRoot() {
        const current = normalizeCodeStudioPath(state.currentPath);
        const root = current === WORKSPACE_ROOT ? state.files : state.treeCache[WORKSPACE_ROOT];
        const names = (root || []).map(entry => entry.name || '');
        const src = (state.treeCache[WORKSPACE_ROOT + '/src'] || []).map(entry => entry.name || '');
        return names.includes('wasbas.json') || names.includes('main.bas') || src.includes('main.bas') ? WORKSPACE_ROOT : '';
    }

    function runCommandFor(path) {
        const quoted = "'" + String(path).replaceAll("'", "'\"'\"'") + "'";
        const ext = String(path || '').split('.').pop().toLowerCase();
        const lang = languageForPath(path);
        if (lang === 'go') return 'go run ' + quoted;
        if (lang === 'python') return 'python3 ' + quoted;
        if (lang === 'wasbas') {
            const project = wasbasProjectRoot();
            return 'wasbas-dev run ' + (project ? "'" + project + "'" : quoted);
        }
        if (ext === 'js' || ext === 'mjs' || ext === 'cjs') return 'node ' + quoted;
        if (ext === 'jsx' || ext === 'ts' || ext === 'tsx') return 'tsx ' + quoted;
        if (ext === 'c') {
            return '(cs_run_dir=$(mktemp -d /tmp/cs-run.XXXXXX) && ' +
                'trap \'rm -rf "$cs_run_dir"\' EXIT && ' +
                'gcc -std=c17 -Wall -Wextra -x c ' + quoted + ' -o "$cs_run_dir/program" && "$cs_run_dir/program")';
        }
        if (lang === 'rust') {
            return '(cs_run_dir=$(mktemp -d /tmp/cs-run.XXXXXX) && ' +
                'trap \'rm -rf "$cs_run_dir"\' EXIT && ' +
                'rustc ' + quoted + ' -o "$cs_run_dir/program" && "$cs_run_dir/program")';
        }
        return null;
    }

    // A tab with a kind is no file: a Git diff, a commit, the settings. It is never saved, run, remembered or sent to Aura.
    function isVirtualTab(tab) {
        return !!tab && !!tab.kind;
    }

    function studioTabLabel(tab) {
        return isVirtualTab(tab) ? editorKindTitle(tab) : baseName(tab.path);
    }

    function editorValue(tab) {
        if (!tab) return '';
        if (tab.view && tab.view.state && tab.view.state.doc) return tab.view.state.doc.toString();
        if (tab.view && typeof tab.view.getValue === 'function') return tab.view.getValue();
        return tab.content || '';
    }

    function activeTab() {
        if (!state) return null;
        return state.openTabs[state.activeTabIndex] || null;
    }

    function currentDirectory() {
        const tab = activeTab();
        if (isSourceTab(tab)) return tab.path.slice(0, Math.max(WORKSPACE_ROOT.length, tab.path.lastIndexOf('/')));
        return state && state.currentPath || WORKSPACE_ROOT;
    }

    function studioRoot() {
        if (!state || !state.root) return null;
        return state.root.querySelector('[data-code-studio]');
    }

    function ensureShellRoot() {
        let root = studioRoot();
        if (!root) {
            state.root.innerHTML = shellMarkup();
            root = studioRoot();
        }
        return root;
    }

    function shellPart(selector) {
        const root = ensureShellRoot();
        return root ? root.querySelector(selector) : null;
    }

    function joinPath(base, name) {
        if (!base || base === WORKSPACE_ROOT) return WORKSPACE_ROOT + '/' + name;
        return base + '/' + name;
    }

    function parentPath(path) {
        const clean = String(path || WORKSPACE_ROOT).replace(/\/+$/, '');
        const index = clean.lastIndexOf('/');
        if (index <= 0) return WORKSPACE_ROOT;
        return clean.slice(0, index) || WORKSPACE_ROOT;
    }

    function baseName(path) {
        return String(path || '').split('/').filter(Boolean).pop() || WORKSPACE_ROOT;
    }

    function formatBytes(size) {
        const n = Number(size || 0);
        if (n < 1024) return tr('desktop.bytes', undefined, { count: n });
        if (n < 1024 * 1024) return tr('desktop.kib', undefined, { count: (n / 1024).toFixed(1) });
        if (n < 1024 * 1024 * 1024) return tr('desktop.mib', undefined, { count: (n / (1024 * 1024)).toFixed(1) });
        if (n < 1024 * 1024 * 1024 * 1024) return tr('desktop.gib', undefined, { count: (n / (1024 * 1024 * 1024)).toFixed(1) });
        return tr('desktop.tib', undefined, { count: (n / (1024 * 1024 * 1024 * 1024)).toFixed(1) });
    }

    function runOnWindow(windowId, fn) {
        const instance = windowId ? instances.get(windowId) : currentInstance();
        if (!instance) return undefined;
        latestWindowId = instance.windowId;
        return runWithInstance(instance, fn);
    }
