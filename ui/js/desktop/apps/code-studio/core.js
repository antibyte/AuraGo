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

    // The writing actions by name; a command can say it itself with writes: true.
    function policyDisables(id, tab = activeTab()) {
        if (id === 'run-current') id = 'run';
        const writes = ['new-file', 'new-folder', 'save', 'save-all', 'upload', 'rename', 'delete', 'run', 'run-entry', 'new-terminal', 'comments', 'tests', 'refactor'];
        if (!canWrite() && (writes.includes(id) || !!commandTable.get(id)?.writes)) return true;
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
        const ask = requestsOf(target);
        let policyRevision = target.policyRevision;
        const status = await ask(() => apiClient.status());
        const payload = status.code_studio || {};
        if (!payload.enabled) throw new Error(tr('codeStudio.dockerUnavailable', 'Docker is not available. Code Studio requires Docker.'));
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => rememberContainerStatus(payload, policyRevision));
        if (payload.running) return;
        if (payload.error) throw new Error(payload.error);
        runWithInstance(target, () => coverEditor(containerWaitMessage(payload)));
        await ask(() => apiClient.files(WORKSPACE_ROOT));
        if (!isLiveInstance(target)) return;
        policyRevision = target.policyRevision;
        const started = await ask(() => apiClient.status());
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
        if (!cover) return;
        cover.hidden = false;
        cover.innerHTML = `<div class="cs-cover-wait" role="status"><span class="cs-loader" aria-hidden="true"></span><span>${esc(message)}</span></div>`;
    }

    function uncoverEditor() {
        const cover = shellPart('[data-editor-cover]');
        if (!cover) return;
        cover.hidden = true;
        cover.replaceChildren();
    }

    function renderError(message) {
        state.containerStatus = 'error';
        state.phase = 'error';
        const cover = shellPart('[data-editor-cover]');
        if (!cover) return;
        studioRoot().dataset.phase = 'error';
        renderLayout();
        cover.hidden = false;
        cover.innerHTML = `<div class="cs-empty" role="alert">${csIcon('error', 32)}
            <div class="cs-empty-title">${esc(tr('codeStudio.startFailed', 'Code Studio could not start'))}</div>
            <div class="cs-empty-hint">${esc(message)}</div>
            <div class="cs-empty-actions"><button type="button" class="cs-btn is-primary" data-retry>${csIcon('refresh', 14)}<span>${esc(tr('codeStudio.tryAgain', 'Try again'))}</span></button></div>
        </div>`;
        cover.querySelector('[data-retry]').addEventListener('click', bind(() => render(state.root, state.windowId, state.context || {})));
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
        if (err?.code === 'workspace_changed' && err.sent) return; // Done, but it is about a workspace this window has left.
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

    // null when the window is closed or not built yet: only render() writes the frame, because it also wires it.
    function shellPart(selector) {
        const root = studioRoot();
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

    function formatNumber(value, options) {
        return new Intl.NumberFormat(document.documentElement.lang || undefined, options).format(value);
    }

    function formatBytes(size) {
        const units = ['desktop.bytes', 'desktop.kib', 'desktop.mib', 'desktop.gib', 'desktop.tib'];
        let count = Number(size || 0);
        let unit = 0;
        for (; count >= 1024 && unit < units.length - 1; unit += 1) count /= 1024;
        return tr(units[unit], undefined, { count: formatNumber(count, { maximumFractionDigits: 1 }) });
    }

    // Numbers of things in files, as words: key + "One" for one thing, key + "OneFile" for several in one file, else key.
    // texts: the English for these three. More things than files are never counted, so one thing means one file.
    function countedText(key, texts, count, files, vars) {
        const [name, text] = count === 1 ? [key + 'One', texts[0]] : files === 1 ? [key + 'OneFile', texts[1]] : [key, texts[2]];
        return tr(name, text, Object.assign({ count: formatNumber(count), files: formatNumber(files) }, vars));
    }

    function runOnWindow(windowId, fn) {
        const instance = windowId ? instances.get(windowId) : currentInstance();
        if (!instance) return undefined;
        latestWindowId = instance.windowId;
        return runWithInstance(instance, fn);
    }
