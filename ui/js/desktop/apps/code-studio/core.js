(function () {
    const STATE_KEY = 'aurago.codeStudio.state.v1';
    const WORKSPACE_ROOT = '/workspace';
    const DEFAULT_EDITOR_FONT_SIZE = 11;
    // Sessions written before the explicit-zoom flag always stored the size, so a stored 12px without
    // that flag is the mirrored former default, never a deliberate choice.
    const LEGACY_DEFAULT_EDITOR_FONT_SIZE = 12;
    const MIN_EDITOR_FONT_SIZE = 10;
    const MAX_EDITOR_FONT_SIZE = 24;
    const MIN_SIDEBAR_WIDTH = 180;
    const MAX_SIDEBAR_WIDTH = 500;
    const MIN_TERMINAL_HEIGHT = 80;
    const MAX_TERMINAL_HEIGHT = 600;
    const MAX_PERSISTED_PATHS = 20;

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
            editorType: null,
            cmModule: null,
            files: [],
            openTabs: [],
            activeTabIndex: -1,
            tabNavigation: createTabNavigation(),
            terminal: null,
            fitAddon: null,
            ws: null,
            terminalSessions: [],
            activeTerminalSession: 0,
            currentPath: WORKSPACE_ROOT,
            recentFiles: [],
            containerStatus: 'unknown',
            containerInfo: null,
            terminalVisible: true,
            panelVisible: true,
            activePanel: 'terminal',
            terminalHeight: 220,
            problems: [],
            diagnosticsRunning: false,
            diagnosticsRequest: null,
            lastDiagnosticsAt: 0,
            outputLines: [],
            outputSource: '',
            findOpen: false,
            findReplaceOpen: false,
            findQuery: '',
            findReplaceText: '',
            findCaseSensitive: false,
            findWholeWord: false,
            findRegex: false,
            findMatches: [],
            findIndex: -1,
            sidebarView: 'explorer',
            sidebarVisible: true,
            sidebarWidth: 280,
            editorFontSize: DEFAULT_EDITOR_FONT_SIZE,
            searchVisible: false,
            searchResults: [],
            agentVisible: false,
            agentMessages: [],
            agentBusy: false,
            agentAbortController: null,
            pendingSuggestion: null,
            shortcutsWired: false,
            zenMode: false,
            expandedDirs: new Set(),
            treeCache: {},
            gitVisible: false,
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
            splitMode: null,
            splitRatio: 0.5,
            // IDE package 1A: the tab of each split pane, the focused pane and the paths saved for the next start.
            splitPrimaryTab: null,
            splitSecondaryTab: null,
            splitFocus: 'primary',
            splitRestore: null,
            selectedDir: WORKSPACE_ROOT,
            searchPerformed: false,
            searchTruncated: false,
            searchQuery: '',
            searchOptions: null,
            statusMessage: '',
            statusTimer: null,
            terminalObserver: null,
            terminalFitScheduled: false,
            // Plan C: the active workspace ('local' or a saved SSH workspace) and its connection state.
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
            workspaceMenu: null,
            workspaceDialog: null,
            iconMarkup: context && typeof context.iconMarkup === 'function' ? context.iconMarkup : null,
            disposers: []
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

    function withCurrentInstance(fn) {
        const instance = currentInstance();
        if (!instance) return undefined;
        return runWithInstance(instance, fn);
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

    function clampDimension(value, minimum, maximum, fallback) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return fallback;
        return Math.min(maximum, Math.max(minimum, Math.round(numeric)));
    }

    function normalizePersistedPaths(values) {
        const unique = [];
        const seen = new Set();
        for (const item of Array.isArray(values) ? values : []) {
            const rawPath = typeof item === 'string' ? item : (item && item.path);
            const path = normalizeCodeStudioPath(rawPath);
            if (path === WORKSPACE_ROOT || seen.has(path)) continue;
            seen.add(path);
            unique.push(path);
            if (unique.length >= MAX_PERSISTED_PATHS) break;
        }
        return unique;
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

    // The shared mini sprite scales 64px artwork down to 15px; thin strokes such as the copy
    // glyph collapse into an unreadable block. These actions get crisp line glyphs instead,
    // painted in the button's own text colour so they follow every theme.
    const CS_LINE_GLYPHS = {
        'tab-pin': '<path d="m9 2 5 5m-4-4L7 6l-3 .5 5.5 5.5.5-3 3-3M7 9l-5 5"/>',
        'tab-back': '<path d="M14 8H2m5-5L2 8l5 5"/>',
        'tab-forward': '<path d="M2 8h12m-5-5 5 5-5 5"/>',
        'tab-list': '<path d="M3 4h10M3 8h10M3 12h6"/>',
        'tab-reopen': '<path d="M2.5 7A5.5 5.5 0 1 1 4 12M2 3v4h4M8 5v3l2 1"/>',
        copy: '<rect x="2.75" y="6" width="8.5" height="7.5" rx="1.75"/><path d="M5.5 4.5v-.25A1.75 1.75 0 0 1 7.25 2.5h5A1.75 1.75 0 0 1 14 4.25v5A1.75 1.75 0 0 1 12.25 11v-.25"/>'
    };

    function iconMarkup(key, fallback, className, size) {
        const glyph = CS_LINE_GLYPHS[key];
        if (glyph) {
            const pixels = Number(size || 15) || 15;
            return `<svg class="${esc(className || 'cs-papirus-icon')} cs-line-glyph" viewBox="0 0 16 16" width="${pixels}" height="${pixels}" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${glyph}</svg>`;
        }
        if (state && typeof state.iconMarkup === 'function') {
            return state.iconMarkup(key, fallback, className || 'cs-papirus-icon', size || 15);
        }
        const pixels = Number(size || 15) || 15;
        return `<span class="${esc(className || 'cs-papirus-icon')}" style="font-size:${pixels}px">${esc(fallback || key || '')}</span>`;
    }

    function buttonIcon(key, fallback) {
        return iconMarkup(key, fallback, 'cs-button-icon', 15);
    }

    function fileIconName(name) {
        const lang = languageForPath(name);
        return ({
            javascript: 'javascript',
            jsx: 'javascript',
            typescript: 'javascript',
            tsx: 'javascript',
            python: 'python',
            go: 'go',
            wasbas: 'code',
            c: 'code',
            rust: 'code',
            json: 'json',
            html: 'html',
            css: 'css',
            markdown: 'markdown'
        })[lang] || 'text';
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

    async function api(path, options) {
        const requestOptions = Object.assign({
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' }
        }, options || {});
        if (requestOptions.body instanceof FormData) delete requestOptions.headers;
        // Plan C: scoped requests name their workspace. The id is read when the request starts, so a request on its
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
                error.code = body.code || '';
                error.body = body;
            }
            workspaceNoteRequestError(instance, workspaceId, error);
            throw error;
        }
        if (response.status === 204) return {};
        return response.json();
    }

    const apiClient = {
        status: () => api('/api/code-studio/status'),
        files: path => api('/api/code-studio/files?path=' + encodeURIComponent(path || WORKSPACE_ROOT)),
        file: path => api('/api/code-studio/file?path=' + encodeURIComponent(path)),
        writeFile: (path, content, createOnly) => api('/api/code-studio/file', {
            method: 'PUT',
            body: JSON.stringify({ path, content, create_only: !!createOnly })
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
        // IDE package 1A: runs args directly and pipes stdin into the process (Format Document).
        execInput: (args, stdin, timeoutSeconds) => api('/api/code-studio/exec', {
            method: 'POST',
            body: JSON.stringify({ args, stdin, timeout_seconds: timeoutSeconds || 60 })
        }),
        search: options => api('/api/code-studio/search?' + new URLSearchParams(options)),
        agentChat: (message, context) => api('/api/desktop/chat', {
            method: 'POST',
            body: JSON.stringify({ message, context })
        }),
        gitStatus: () => api('/api/code-studio/git/status'),
        gitDiff: (file, staged, untracked) => api('/api/code-studio/git/diff?' + new URLSearchParams({ file, staged: String(!!staged), untracked: String(!!untracked) })),
        gitHunk: selection => api('/api/code-studio/git/hunk', { method: 'POST', body: JSON.stringify(selection) }),
        gitSync: target => api('/api/code-studio/git/sync', { method: 'POST', body: JSON.stringify(target) }),
        gitStashes: () => api('/api/code-studio/git/stash'),
        gitStashDiff: hash => api('/api/code-studio/git/stash?hash=' + encodeURIComponent(hash)),
        gitStash: options => api('/api/code-studio/git/stash', { method: 'POST', body: JSON.stringify(options) }),
        // Commits the index as it is; addAll stages every change first, after the user confirmed it.
        gitCommit: (message, options) => api('/api/code-studio/git/commit', {
            method: 'POST',
            body: JSON.stringify({ message, add_all: !!(options && options.addAll), staged_only: !(options && options.addAll), paths: [] })
        }),
        gitIdentity: (name, email) => api('/api/code-studio/git/identity', {
            method: 'POST',
            body: JSON.stringify({ name, email })
        }),
        gitBranch: (name, action) => {
            if (action === 'create' || action === 'switch' || action === 'delete') {
                return api('/api/code-studio/git/branch', {
                    method: 'POST',
                    body: JSON.stringify({ name, action })
                });
            }
            return api('/api/code-studio/git/branch');
        },
        gitLog: (path, count) => api('/api/code-studio/git/log?' + new URLSearchParams({ path: path || '', count: String(count || 20) })),
        gitStage: paths => api('/api/code-studio/git/stage', { method: 'POST', body: JSON.stringify({ paths }) }),
        gitUnstage: paths => api('/api/code-studio/git/unstage', { method: 'POST', body: JSON.stringify({ paths }) }),
        gitDiscard: paths => api('/api/code-studio/git/discard', { method: 'POST', body: JSON.stringify({ paths }) }),
        gitInit: () => api('/api/code-studio/git/init', { method: 'POST' }),
        gitShow: hash => api('/api/code-studio/git/show?hash=' + encodeURIComponent(hash)),
        gitBlame: path => api('/api/code-studio/git/blame?path=' + encodeURIComponent(path)),
        // Plan C: workspaces and the SSH folder picker (unscoped, see workspace-model.js).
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

    function loadState() {
        try {
            const raw = localStorage.getItem(STATE_KEY);
            if (!raw) return;
            const saved = JSON.parse(raw);
            const savedOpenPaths = normalizePersistedPaths(saved.openTabs);
            const requestedActiveIndex = Number(saved.activeTabIndex);
            state.sidebarVisible = saved.sidebarVisible !== false;
            state.sidebarWidth = clampDimension(saved.sidebarWidth, MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH, 280);
            // Zoom: only an explicit choice is honoured. A legacy stored size equal to the former default
            // was never a deliberate pick, so it follows the current default instead of pinning the old one.
            const savedFontSize = Number(saved.editorFontSize);
            state.editorFontSize = Number.isFinite(savedFontSize)
                && (saved.editorZoomExplicit === true || savedFontSize !== LEGACY_DEFAULT_EDITOR_FONT_SIZE)
                ? clampEditorFontSize(savedFontSize)
                : DEFAULT_EDITOR_FONT_SIZE;
            // Sessions from before the bottom panel keep their terminal visibility.
            state.panelVisible = saved.panelVisible === undefined ? saved.terminalVisible !== false : saved.panelVisible !== false;
            state.terminalVisible = state.panelVisible;
            state.activePanel = ['problems', 'output', 'terminal'].includes(saved.activePanel) ? saved.activePanel : 'terminal';
            state.sidebarView = saved.sidebarView === 'outline' ? 'outline' : 'explorer';
            state.terminalHeight = clampDimension(saved.terminalHeight, MIN_TERMINAL_HEIGHT, MAX_TERMINAL_HEIGHT, 220);
            state.recentFiles = normalizePersistedPaths(saved.recentFiles);
            restoreSplitPreference(saved.split); // IDE package 1A
            state.openTabs = savedOpenPaths.map(path => ({
                path,
                content: '',
                modified: false,
                language: languageForPath(path),
                view: null
            }));
            state.activeTabIndex = state.openTabs.length && Number.isInteger(requestedActiveIndex)
                ? Math.min(Math.max(requestedActiveIndex, 0), state.openTabs.length - 1)
                : -1;
        } catch (err) {
            console.warn('Failed to load Code Studio state', err);
        }
    }

    function saveState() {
        const openPaths = normalizePersistedPaths(state.openTabs.filter(tab => !isVirtualTab(tab)));
        const recentPaths = normalizePersistedPaths(state.recentFiles);
        const pinnedTabs = state.openTabs.filter(tab => tab.pinned && isSourceTab(tab)).map(tab => tab.path);
        const activeIndex = openPaths.length ? Math.max(0, openPaths.indexOf(activeTab()?.path)) : -1;
        const split = splitStatePayload(); // IDE package 1A
        // Plan C: the tabs belong to the active workspace; the legacy key keeps only the local workspace's tabs.
        workspaceSaveSession({ openTabs: openPaths, pinnedTabs, activeTabIndex: activeIndex, recentFiles: recentPaths, split });
        let legacy = null;
        if (workspaceIsRemote()) {
            try { legacy = JSON.parse(localStorage.getItem(STATE_KEY) || 'null') || {}; } catch (_) { legacy = {}; }
        }
        const payload = {
            openTabs: legacy ? (Array.isArray(legacy.openTabs) ? legacy.openTabs : []) : openPaths.map(path => ({ path })),
            activeTabIndex: legacy ? (Number.isInteger(legacy.activeTabIndex) ? legacy.activeTabIndex : -1) : activeIndex,
            sidebarVisible: state.sidebarVisible,
            sidebarWidth: clampDimension(state.sidebarWidth, MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH, 280),
            // Only an explicit zoom choice is persisted; the default follows code updates instead of pinning itself.
            ...(state.editorFontSize !== DEFAULT_EDITOR_FONT_SIZE ? { editorFontSize: state.editorFontSize, editorZoomExplicit: true } : {}),
            terminalVisible: state.panelVisible,
            panelVisible: state.panelVisible,
            activePanel: state.activePanel,
            sidebarView: state.sidebarView,
            terminalHeight: clampDimension(state.terminalHeight, MIN_TERMINAL_HEIGHT, MAX_TERMINAL_HEIGHT, 220),
            recentFiles: legacy ? (Array.isArray(legacy.recentFiles) ? legacy.recentFiles : []) : recentPaths,
            split: legacy ? (legacy.split || null) : split
        };
        localStorage.setItem(STATE_KEY, JSON.stringify(payload));
    }

    async function render(container, windowId, context) {
        if (!container) return;
        dispose(windowId);
        const instance = createInstance(container, windowId, context);
        instances.set(windowId, instance);
        registerSessionAction(instance);
        window.AuraDesktopEmail?.attach(windowId, '.code-studio-toolbar', () => {
            const tab = instance.openTabs[instance.activeTabIndex];
            return {key:tab, disabled:!isLiveInstance(instance)||!tab||tab.binary||isVirtualTab(tab), subject:tab?.path.split('/').pop(),
                formats:tab?[{id:'source',label:tab.path.split('/').pop()}]:[],
                createFiles:async()=>[new File([tab.content],tab.path.split('/').pop(),{type:'text/plain;charset=utf-8'})]};
        });
        latestWindowId = windowId;
        runWithInstance(instance, watchStudioPolicy);
        runWithInstance(instance, watchAgentFileChanges);
        runWithInstance(instance, () => {
            loadState();
            container.innerHTML = shellMarkup();
            renderLoading(tr('codeStudio.starting', 'Starting container...'));
        });
        try {
            await runAsyncStep(instance, prepareContainer);
            if (!isLiveInstance(instance)) return;
            await runAsyncStep(instance, loadEditorModule);
            if (!isLiveInstance(instance)) return;
            runWithInstance(instance, () => {
                container.innerHTML = shellMarkup();
                renderShell();
            });
            if (context && typeof context.setWindowBeforeClose === 'function') {
                context.setWindowBeforeClose(windowId, () => confirmWindowClose(instance));
            }
            // Plan C: pick the workspace (local or this browser's last SSH workspace) and connect it.
            await runAsyncStep(instance, workspaceBoot);
            if (!isLiveInstance(instance)) return;
            await runAsyncStep(instance, () => refreshFiles(instance.currentPath));
            if (!isLiveInstance(instance)) return;
            await runAsyncStep(instance, restoreTabs);
            if (!isLiveInstance(instance)) return;
            if (context && context.path) {
                await runAsyncStep(instance, () => openPath(context.path));
                if (!isLiveInstance(instance)) return;
            }
            runWithInstance(instance, () => { connectTerminal(); scheduleGitRefresh(); });
        } catch (err) {
            if (isLiveInstance(instance)) runWithInstance(instance, () => renderError(err.message || String(err)));
        }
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
        closeTerminalSessionSockets(instance);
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
        const writes = ['new-file', 'new-folder', 'save', 'save-all', 'upload', 'rename', 'delete', 'run', 'new-terminal', 'comments', 'tests', 'refactor'];
        if (!canWrite() && writes.includes(id)) return true;
        return ['save', 'run', 'split-right', 'split-down', 'explain', 'comments', 'tests', 'refactor'].includes(id) && (!tab || isVirtualTab(tab));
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
        lspApplyAvailability(); // IDE package 2b: a read-only desktop turns LSP off; the bridge would refuse it anyway
        if (readOnly) {
            state.terminalSessions.forEach(session => session.dispose && session.dispose());
            state.terminalSessions = [];
            state.runSession = null;
            syncTerminalAliases();
        }
        // Before shell readiness only retain the policy; rendering is done by renderShell.
        if (!state.root.querySelector('[data-action="save"]')) return;
        renderTerminal();
        renderWindowMenus();
        updatePolicyControls();
        updateSuggestionStatus();
        renderStatus();
        window.CodeStudioCommandPalette?.refresh(state.windowId);
    }

    function updatePolicyControls() {
        state.root.querySelectorAll('[data-action], [data-sidebar-tool]').forEach(button => {
            button.disabled = policyDisables(button.dataset.action || button.dataset.sidebarTool);
        });
        state.root.querySelectorAll('[data-file-action]').forEach(control => {
            const disabled = policyDisables(control.dataset.fileAction);
            control.setAttribute('aria-disabled', String(disabled));
            control.tabIndex = disabled ? -1 : 0;
        });
        state.root.querySelectorAll('[data-terminal-add], [data-terminal-stop]').forEach(control => { control.disabled = !canWrite(); });
        updateGitControls();
        state.root.querySelectorAll('[data-code-action]').forEach(button => { button.disabled = policyDisables(button.dataset.codeAction); });
        const message = state.root.querySelector('[data-git-commit-msg]');
        if (message) message.readOnly = !canWrite();
        const knowledge = state.root.querySelector('[data-action="knowledge"]');
        if (knowledge) knowledge.disabled = !window.AuraGoLearnings || typeof window.AuraGoLearnings.open !== 'function';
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
        runWithInstance(target, () => renderLoading(containerWaitMessage(payload)));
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

    function shellMarkup() {
        return `<div class="code-studio" data-code-studio>
            <div class="code-studio-toolbar" data-toolbar></div>
            <div class="code-studio-search" data-search hidden></div>
            <div class="cs-ws-banner" data-ws-banner hidden></div>
            <div class="code-studio-body">
                <nav class="code-studio-activity-bar" data-activity-bar>
                    <button type="button" class="cs-activity-btn active" data-activity="explorer" title="${esc(tr('codeStudio.explorer', 'Explorer'))}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>
                    </button>
                    <button type="button" class="cs-activity-btn" data-activity="search" title="${esc(tr('codeStudio.search', 'Search'))}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
                    </button>
                    <button type="button" class="cs-activity-btn" data-activity="git" title="${esc(tr('codeStudio.gitPanel', 'Git'))}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 012 2v7"/><line x1="6" y1="9" x2="6" y2="21"/></svg>
                    </button>
                    <button type="button" class="cs-activity-btn" data-activity="agent" title="${esc(tr('codeStudio.agentChat', 'Agent'))}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>
                    </button>
                    <button type="button" class="cs-activity-btn" data-activity="outline" title="${esc(tr('codeStudio.outline', 'Outline'))}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h4M12 6h8M4 12h10M18 12h2M4 18h7M15 18h5"/><circle cx="10" cy="6" r="1.6"/><circle cx="16" cy="12" r="1.6"/><circle cx="13" cy="18" r="1.6"/></svg>
                    </button>
                    <span class="cs-activity-spacer"></span>
                    <button type="button" class="cs-activity-btn" data-activity="settings" title="${esc(tr('codeStudio.settingsTitle', 'Editor Settings'))}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                    </button>
                    <button type="button" class="cs-activity-btn" data-activity="terminal" title="${esc(tr('codeStudio.toggleTerminal', 'Terminal'))}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>
                    </button>
                </nav>
                <aside class="code-studio-sidebar" data-sidebar></aside>
                <main class="code-studio-main">
                    ${tabBarMarkup()}
                    <div class="code-studio-breadcrumbs" data-breadcrumbs></div>
                    <div class="code-studio-editor" data-editor></div>
                    <div class="cs-find-widget" data-find-widget hidden></div>
                    <div class="code-studio-panel" data-panel>
                        <div class="cs-panel-resize" data-panel-resize role="separator" aria-orientation="horizontal"></div>
                        <div class="cs-panel-head">
                            <div class="cs-panel-tabs" role="tablist" data-panel-tabs>
                                <button type="button" class="cs-panel-tab" role="tab" data-panel-tab="problems" aria-selected="false">
                                    <span>${esc(tr('codeStudio.panelProblems', 'Problems'))}</span>
                                    <span class="cs-panel-badge" data-panel-badge="problems" hidden></span>
                                </button>
                                <button type="button" class="cs-panel-tab" role="tab" data-panel-tab="output" aria-selected="false">
                                    <span>${esc(tr('codeStudio.panelOutput', 'Output'))}</span>
                                </button>
                                <button type="button" class="cs-panel-tab" role="tab" data-panel-tab="terminal" aria-selected="false">
                                    <span>${esc(tr('codeStudio.panelTerminal', 'Terminal'))}</span>
                                </button>
                            </div>
                            <div class="cs-panel-actions">
                                <button type="button" class="cs-panel-action" data-panel-action="diagnostics" title="${esc(tr('codeStudio.runDiagnostics', 'Run Checks'))}">${esc(tr('codeStudio.runDiagnostics', 'Run Checks'))}</button>
                                <button type="button" class="cs-panel-action" data-panel-action="clear" title="${esc(tr('codeStudio.clearPanel', 'Clear'))}">${esc(tr('codeStudio.clearPanel', 'Clear'))}</button>
                                <button type="button" class="cs-panel-action icon" data-panel-action="close" title="${esc(tr('desktop.close', 'Close'))}">${iconMarkup('x', 'X', 'cs-icon-button-icon', 12)}</button>
                            </div>
                        </div>
                        <div class="cs-panel-body">
                            <div class="cs-panel-pane" data-panel-pane="problems" data-problems-panel hidden></div>
                            <div class="cs-panel-pane" data-panel-pane="output" data-output-panel hidden></div>
                            <div class="cs-panel-pane" data-panel-pane="terminal" data-terminal-pane>
                                <div class="code-studio-terminal" data-terminal></div>
                            </div>
                        </div>
                    </div>
                </main>
                <aside class="code-studio-htmlpreview" data-html-preview hidden></aside>
                <aside class="code-studio-chat" data-agent-panel></aside>
                <aside class="code-studio-git" data-git-panel hidden></aside>
            </div>
            <div class="code-studio-statusbar" data-statusbar></div>
            <button type="button" class="cs-zen-exit" data-zen-exit title="${esc(tr('codeStudio.exitZen', 'Exit Zen Mode'))}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><path d="M8 3v3a2 2 0 01-2 2H3m18 0h-3a2 2 0 01-2-2V3m0 18v-3a2 2 0 012-2h3M3 16h3a2 2 0 012 2v3"/></svg>
                <span>${esc(tr('codeStudio.exitZen', 'Exit Zen Mode'))}</span>
            </button>
        </div>`;
    }

    function renderShell() {
        const root = ensureShellRoot();
        if (state.context && typeof state.context.wireContextMenuBoundary === 'function') state.context.wireContextMenuBoundary(root);
        root.style.setProperty('--cs-sidebar-width', clampDimension(state.sidebarWidth, MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH, 280) + 'px');
        root.style.setProperty('--cs-terminal-height', clampDimension(state.terminalHeight, MIN_TERMINAL_HEIGHT, MAX_TERMINAL_HEIGHT, 220) + 'px');
        root.style.setProperty('--cs-editor-font-size', clampEditorFontSize(state.editorFontSize) + 'px');
        root.dataset.terminal = state.panelVisible ? 'visible' : 'hidden';
        root.dataset.panel = state.panelVisible ? 'visible' : 'hidden';
        root.dataset.sidebar = state.sidebarVisible ? 'visible' : 'hidden';
        root.dataset.agent = state.agentVisible ? 'visible' : 'hidden';
        root.dataset.git = state.gitVisible ? 'visible' : 'hidden';
        root.dataset.zen = state.zenMode ? 'true' : 'false';
        renderToolbar();
        renderSearchPanel();
        renderSidebar();
        wireTabBar();
        renderTabs();
        renderBreadcrumbs();
        renderEditor();
        renderTerminal();
        renderBottomPanel();
        renderFindWidget();
        renderAgentPanel();
        renderGitPanel();
        renderPreviewPane(); // Plan B: HTML preview pane
        renderStatus();
        renderWindowMenus();
        renderActivityBar();
        wireShortcuts();
        wireSidebarResize();
        wirePanelResize();
        wireBottomPanelEvents();
        const zenExit = root.querySelector('[data-zen-exit]');
        if (zenExit) zenExit.addEventListener('click', bind(() => toggleZenMode()));
    }

    function renderToolbar() {
        const toolbar = shellPart('[data-toolbar]');
        if (!toolbar) return;
        const tab = activeTab();
        const fileName = tab ? baseName(tab.path) : '';
        toolbar.innerHTML = `
            <span class="cs-toolbar-group">
                <button type="button" class="cs-icon-button" data-action="new-file" title="${esc(tr('codeStudio.newFile', 'New File'))} (Ctrl+N)">${iconMarkup('file-plus', '+', 'cs-icon-button-icon', 16)}</button>
                <button type="button" class="cs-icon-button" data-action="new-folder" title="${esc(tr('codeStudio.newFolder', 'New Folder'))}">${iconMarkup('folder-plus', '+', 'cs-icon-button-icon', 16)}</button>
                <button type="button" class="cs-icon-button" data-action="open-file-dialog" title="${esc(tr('desktop.file_dialog_open', 'Open'))} (Ctrl+O)">${iconMarkup('folder-open', 'O', 'cs-icon-button-icon', 16)}</button>
                <button type="button" class="cs-icon-button" data-action="save" title="${esc(tr('codeStudio.save', 'Save'))} (Ctrl+S)">${iconMarkup('save', 'S', 'cs-icon-button-icon', 16)}</button>
            </span>
            <span class="cs-toolbar-separator"></span>
            <span class="cs-toolbar-group">
                <button type="button" class="cs-icon-button" data-action="upload" title="${esc(tr('codeStudio.upload', 'Upload'))}">${iconMarkup('upload', 'U', 'cs-icon-button-icon', 16)}</button>
                <button type="button" class="cs-icon-button" data-action="refresh" title="${esc(tr('codeStudio.refresh', 'Refresh'))}">${iconMarkup('refresh', 'R', 'cs-icon-button-icon', 16)}</button>
            </span>
            <span class="cs-toolbar-filename">${fileName ? '<strong>' + esc(fileName) + '</strong>' + (tab && tab.modified ? ' <span class="cs-toolbar-modified"></span>' : '') : esc(tr('codeStudio.title', 'Code Studio'))}</span>
            <span class="cs-toolbar-group">
                <button type="button" class="cs-icon-button" data-action="command-palette" title="${esc(tr('codeStudio.commandPalette', 'Command Palette'))} (Ctrl+Shift+P)">${iconMarkup('search', 'P', 'cs-icon-button-icon', 16)}</button>
                <button type="button" class="cs-button primary" data-action="run" title="${esc(tr('codeStudio.run', 'Run'))} (F5)">${iconMarkup('run', 'R', 'cs-button-icon', 15)}<span>${esc(tr('codeStudio.run', 'Run'))}</span></button>
            </span>`;
        const knowledge = document.createElement('button');
        knowledge.type = 'button'; knowledge.className = 'cs-button'; knowledge.dataset.action = 'knowledge';
        knowledge.textContent = tr('codeStudio.knowledge', 'Insights');
        knowledge.disabled = !window.AuraGoLearnings || typeof window.AuraGoLearnings.open !== 'function';
        knowledge.addEventListener('click', bind(showProjectKnowledge)); toolbar.append(knowledge);
        toolbar.querySelector('[data-action="new-file"]').addEventListener('click', bind(createNewFile));
        toolbar.querySelector('[data-action="new-folder"]').addEventListener('click', bind(createNewFolder));
        toolbar.querySelector('[data-action="open-file-dialog"]').addEventListener('click', bind(openFileFromDialog));
        toolbar.querySelector('[data-action="save"]').addEventListener('click', bind(saveCurrentFile));
        toolbar.querySelector('[data-action="run"]').addEventListener('click', bind(runCurrentFile));
        toolbar.querySelector('[data-action="upload"]').addEventListener('click', bind(uploadFile));
        toolbar.querySelector('[data-action="refresh"]').addEventListener('click', bind(() => refreshFiles(state.currentPath)));
        const cpBtn = toolbar.querySelector('[data-action="command-palette"]');
        if (cpBtn) cpBtn.addEventListener('click', bind(() => {
            if (typeof window.CodeStudioCommandPalette === 'object' && window.CodeStudioCommandPalette.toggle) {
                window.CodeStudioCommandPalette.toggle(state.windowId);
            }
        }));
    }

    function updateToolbarTitle() {
        const label = shellPart('.cs-toolbar-filename');
        if (!label) return;
        const tab = activeTab();
        const fileName = tab ? baseName(tab.path) : '';
        label.title = tab ? tab.path : '';
        label.innerHTML = fileName
            ? '<strong>' + esc(fileName) + '</strong>' + (tab.modified ? ' <span class="cs-toolbar-modified"></span>' : '')
            : esc(tr('codeStudio.title', 'Code Studio'));
    }

    function renderLoading(message) {
        state.root.innerHTML = `<div class="code-studio"><div class="code-studio-loading">
            <div class="cs-loader"></div><div>${esc(message)}</div>
        </div></div>`;
    }

    function renderError(message) {
        state.containerStatus = 'error';
        state.root.innerHTML = `<div class="code-studio"><div class="code-studio-error">
            <strong>${esc(tr('codeStudio.containerError', 'Container error: {error}', { error: message }))}</strong>
            <button type="button" class="cs-button primary" data-retry>${esc(tr('codeStudio.refresh', 'Refresh'))}</button>
        </div></div>`;
        state.root.querySelector('[data-retry]').addEventListener('click', bind(() => render(state.root, state.windowId, state.context || {})));
    }

    async function confirmWindowClose(instance) {
        if (!isLiveInstance(instance)) return true;
        const dirty = instance.openTabs.filter(tab => tab.modified);
        if (!dirty.length) return true;
        return runWithInstance(instance, () => confirmValue(
            tr('codeStudio.unsavedWindowPrompt', '{{count}} files have unsaved changes. Close Code Studio anyway?', { count: dirty.length }),
            { confirmLabel: tr('codeStudio.discard', 'Discard'), confirmIcon: 'x' }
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
        const desiredActive = target.activeTabIndex;
        state.openTabs = [];
        for (const path of savedPaths) {
            try {
                await runAsyncStep(target, () => openFile(path, false));
            } catch (err) {
                console.warn('Failed to restore Code Studio tab', path, err);
            }
            if (!isLiveInstance(target) || target.tabNavigation !== navigation) return;
        }
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            for (const tab of state.openTabs) tab.pinned = pinnedPaths.has(tab.path);
            restoreSplitTabs(); // IDE package 1A: before the remembered tab lands in the focused pane
            if (state.openTabs.length) {
                const desired = state.openTabs.findIndex(tab => tab.path === savedPaths[desiredActive]);
                activateTab(Math.max(0, desired), true, false);
            } else {
                renderTabs();
                renderEditor();
            }
        });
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
            const tab = {
                path,
                content: result.content || '',
                modified: false,
                language: languageForPath(path),
                view: null
            };
            state.openTabs.push(tab);
            state.tabNavigation.closed = state.tabNavigation.closed.filter(item => item.path !== path);
            state.recentFiles = [path, ...state.recentFiles.filter(item => item !== path)].slice(0, 20);
            activateTab(state.openTabs.length - 1, persist !== false);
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
                { confirmLabel: tr('codeStudio.discard', 'Discard'), confirmIcon: 'x' }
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
            // IDE package 1A: closing the secondary pane's tab closes the split; the primary pane's tab stays active.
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
                { confirmLabel: tr('codeStudio.discard', 'Discard'), confirmIcon: 'x' }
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
                // Plan C: the tab stays dirty; in an SSH workspace a toast says why.
                if (isLiveInstance(target)) runWithInstance(target, () => { showOperationError(err); workspaceSaveFailed(tab, err); });
                return false;
            }
            if (!canWrite(target) || !target.openTabs.includes(tab) || tab.path !== path) return false;
            return runWithInstance(target, () => {
                scheduleGitRefresh();
                lspNotifyFilesChanged([{ path, type: 2 }]); // IDE package 2b: didSave + didChangeWatchedFiles
                tab.modified = editorValue(tab) !== content;
                // Menu eligibility must see the acknowledged write, but never clear a newer queued save.
                if (tab.pendingSave === pending) tab.pendingSave = null;
                renderTabs();
                if (!tab.modified) flashStatus(tr('codeStudio.saved', 'Saved'));
                saveState();
                return !tab.modified;
            });
        });
        tab.pendingSave = pending;
        pending.finally(() => { if (tab.pendingSave === pending) tab.pendingSave = null; });
        return pending;
    }

    function saveCurrentFile() {
        // IDE package 1A: an explicit save runs the save actions of the editor settings first.
        return saveTabWithActions(state, activeTab());
    }

    async function saveAllFiles(options) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        // IDE package 1A: the desktop's session save passes skipSaveActions and writes the buffers as they are.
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

    function focusRunTerminal(session) {
        const root = ensureShellRoot();
        let revealed = false;
        if (state.zenMode) {
            state.zenMode = false;
            if (root) root.dataset.zen = 'false';
            revealed = true;
        }
        if (!state.panelVisible || state.activePanel !== 'terminal') {
            state.panelVisible = true;
            state.activePanel = 'terminal';
            if (root) {
                root.dataset.terminal = 'visible';
                root.dataset.panel = 'visible';
            }
            revealed = true;
        }
        if (revealed) {
            saveState();
            renderActivityBar();
            renderWindowMenus();
            renderBottomPanel();
        }
        if (session && state.terminalSessions && state.terminalSessions.includes(session)) {
            const index = state.terminalSessions.indexOf(session);
            if (index !== (state.activeTerminalSession || 0)) switchTerminalSession(index);
            else if (session.term && typeof session.term.focus === 'function') session.term.focus();
        }
        if (revealed && state.fitAddon) setTimeout(bind(() => { if (state.fitAddon) state.fitAddon.fit(); }), 50);
        scheduleTerminalFit();
    }

    async function runCurrentFile() {
        const target = state;
        if (!canWrite(target)) return;
        const tab = activeTab();
        if (!tab || isVirtualTab(tab)) return;
        const path = tab.path;
        let content = editorValue(tab);
        const terminal = activeTerminalSession();
        if (tab.modified || tab.pendingSave) {
            // IDE package 1A: the save runs the save actions, which may change the text that gets saved and run.
            if (!await saveTabWithActions(target, tab)) return;
            content = editorValue(tab);
        }
        if (!canWrite(target) || !target.openTabs.includes(tab) || tab.path !== path || tab.pathMutation || tab.modified || editorValue(tab) !== content) return;
        const command = runCommandFor(path);
        if (!command) {
            runWithInstance(target, () => {
                renderStatus(tr('codeStudio.noRunner', 'No runner for this file'));
            });
            return;
        }
        runWithInstance(target, () => {
            state.runSession = terminal;
            focusRunTerminal(terminal);
            renderStatus(tr('codeStudio.running', 'Running...'));
            writeTerminalBytes(command + '\n', terminal);
        });
    }

    function toggleSidebar() {
        state.sidebarVisible = !state.sidebarVisible;
        ensureShellRoot().dataset.sidebar = state.sidebarVisible ? 'visible' : 'hidden';
        saveState();
        renderActivityBar();
        renderWindowMenus();
        scheduleTerminalFit();
    }

    function toggleOutline() {
        state.sidebarView = state.sidebarView === 'outline' ? 'explorer' : 'outline';
        state.sidebarVisible = true;
        const root = ensureShellRoot();
        root.dataset.sidebar = 'visible';
        saveState();
        renderSidebar();
        renderActivityBar();
        renderWindowMenus();
    }

    function toggleZenMode() {
        state.zenMode = !state.zenMode;
        const root = ensureShellRoot();
        root.dataset.zen = state.zenMode ? 'true' : 'false';
        renderWindowMenus();
        scheduleTerminalFit();
        const tab = activeTab();
        if (tab && tab.view && typeof tab.view.focus === 'function') tab.view.focus();
    }

    function showOperationError(err) {
        const message = err && err.message ? err.message : String(err || '');
        // Plan C: in an SSH workspace the error is not a container error.
        renderStatus(workspaceIsRemote() ? workspaceErrorText('other', { error: message }) : tr('codeStudio.containerError', 'Container error: {error}', { error: message }));
        writeTerminalLine(message);
    }

    function languageForPath(path) {
        // IDE package 1A: a Dockerfile is recognised by its name (Dockerfile, Dockerfile.dev, app.dockerfile).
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
            // IDE package 1A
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

    // IDE package 1A: legacy modes (shell, Dockerfile, TOML) become a language through StreamLanguage, once per page.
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

    function fileIcon(name) {
        const lang = languageForPath(name);
        return ({ javascript: 'JS', jsx: 'JS', typescript: 'TS', tsx: 'TS', python: 'PY', go: 'GO', wasbas: 'BAS', c: 'C', rust: 'RS', json: '{}', html: '<>', css: '#', markdown: 'MD' })[lang] || '\u2022';
    }

    // Diff and commit tabs show git data, not a file: they are never saved, run, persisted,
    // split, listed as files or sent to the agent.
    function isVirtualTab(tab) {
        return !!tab && (tab.kind === 'diff' || tab.kind === 'commit');
    }

    function studioTabLabel(tab) {
        if (tab.kind === 'commit') return tr('codeStudio.gitCommitTab', 'Commit {{hash}}', { hash: tab.short || String(tab.hash || '').slice(0, 7) });
        return baseName(tab.path) + (tab.kind === 'diff' ? ' · ' + tr('codeStudio.gitDiff', 'Git Diff') : '');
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
        if (tab && tab.path) return tab.path.slice(0, Math.max(WORKSPACE_ROOT.length, tab.path.lastIndexOf('/')));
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
