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
            launchPaths: context && context.path ? [context.path] : [], // see desktop-files.js
            readOnly: !!(context && context.readonly),
            policyRevision: 0,
            phase: 'loading', // 'loading', 'ready' or 'error'
            tabsKnown: false, // the strip has the tabs of last time, their files are still on the way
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
            workspaceTurn: null,
            workspaceSwitchTarget: '',
            workspaceRetryAttempt: 0,
            workspaceRetryAt: 0,
            workspaceRetryTimer: 0,
            workspaceRetryTick: 0,
            workspaceDialog: null,
            workspaceVisit: null, // another one with each workspace the window turns to, see workspaceOpen()
            containerInfo: null,  // what the server last said about the container, see container-start.js
            containerWait: false, // the window waits for it and says so in the place of the editor
            projectNames: {}, // by workspace, from last time
            runEntries: {},   // by workspace: what Run runs, see run-choice.js
            testsOnSave: {},  // by workspace: true when the tests run with every save, see tests-start.js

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
            searchLimited: false,
            searchOversized: false,
            searchUnreadable: false,
            get searchTruncated() { return this.searchLimited || this.searchUnreadable; },
            searchQuery: '',
            searchOptions: null,

            // Bottom dock
            terminal: null,
            fitAddon: null,
            ws: null,
            terminalSessions: [],
            activeTerminalSession: 0,
            problems: [],
            diagnosticsRunning: false,
            diagnosticsRequest: null,
            outputLines: [],

            // Aura and the AI in the editor, see aura-session.js, ai-api.js and ai-activity.js.
            aura: newAura(),
            auraPanel: null,
            aiRequests: new Set(),
            aiTrouble: null,
            aiWork: [],
            aiWorkList: null,

            // Git. gitRepository is the path of the project below the workspace root; '' is the root itself.
            gitRepository: '',
            gitReview: newGitReview(),
            gitBranch: '',
            gitChanges: [],
            gitLog: [],
            gitIsRepo: null,
            gitHistory: [],
            gitCommitMessage: '',
            gitIdentityPrompt: false,
            gitIdentityName: '',
            gitIdentityEmail: '',

            statusMessage: '',
            statusTimer: null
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
        return instance.openTabs.some(tab => tab.modified || tabWork(tab).length);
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
                const pending = instance.openTabs.flatMap(tabWork);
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

    // What is counted is written as the language of the page writes numbers. A port, a line and a year are no such thing.
    const COUNTED = new Set(['count', 'files', 'total', 'done', 'added', 'removed']);

    // Most values are names of files, branches and people. They show what nobody would see in them, and one that is written from
    // right to left leaves the words around it alone (hidden-signs-view.js). exact: for a sentence that is sent or stored, where
    // each value stays as it is.
    function tr(key, fallback, vars, { exact = false } = {}) {
        const translator = typeof window.t === 'function'
            ? window.t
            : (window.AuraGo && typeof window.AuraGo.t === 'function' ? window.AuraGo.t : null);
        let text = translator ? translator(key, {}) : key;
        if (text === key) text = fallback || key;
        const signs = window.CodeStudioHiddenSigns;
        return !vars ? text : text.replace(/\{\{(\w+)\}\}|\{(\w+)\}/g, (place, name, short) => {
            if (!Object.hasOwn(vars, name || short)) return place;
            const value = vars[name || short];
            if (!exact && typeof value === 'number' && COUNTED.has(name || short)) return formatNumber(value);
            return exact || !signs ? String(value) : signs.named(String(value));
        });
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
            watchNetwork();
            loadState();
            container.innerHTML = shellMarkup();
            offerMenusByPress(container.firstElementChild);
            watchStudioTheme();
            buildShell();
            coverEditor(tr('codeStudio.starting', 'Starting container…'));
        });
        try {
            // The editor and its font load while the server tells about the container.
            const editorReady = runWithInstance(instance, () => Promise.all([loadEditorModule(instance), loadCodeFont()]));
            const container = await runAsyncStep(instance, readContainerStatus);
            if (container && !container.enabled) throw Object.assign(new Error('Code Studio is switched off'), { code: 'code_studio_disabled' });
            await editorReady;
            if (!isLiveInstance(instance)) return;
            runWithInstance(instance, renderShell);
            if (context && typeof context.setWindowBeforeClose === 'function') {
                context.setWindowBeforeClose(windowId, () => confirmWindowClose(instance));
            }
            // The workspace of last time: the container or an SSH folder, which connects first.
            await runAsyncStep(instance, workspaceBoot);
            // Whoever did not want to wait for another computer has turned to a workspace already, and may be typing in it.
            if (isLiveInstance(instance) && !instance.workspaceVisit) await runAsyncStep(instance, () => workspaceOpen({ container }));
        } catch (err) {
            if (isLiveInstance(instance)) runWithInstance(instance, () => renderError(errorText(err)));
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
        openLaunchPaths();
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
        stopAllAIWork(instance);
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

    function canWrite(instance = state) {
        return isLiveInstance(instance) && !instance.readOnly;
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
        delete cover.dataset.yields;
        cover.replaceChildren();
    }

    function renderError(message) {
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

    function toggleSidebar() { toggleDock('left'); }

    function showOperationError(err) {
        if (err?.code === 'workspace_changed' && err.sent) return; // Done, but it is about a workspace this window has left.
        showNotice({ text: errorText(err), tone: 'danger' });
    }

    function languageForPath(path) {
        // A Dockerfile is recognised by its name (Dockerfile, Dockerfile.dev, app.dockerfile).
        const name = String(path || '').split('/').pop();
        if (/^dockerfile(\.|$)/i.test(name) || /\.dockerfile$/i.test(name)) return 'dockerfile';
        const ext = String(path || '').split('.').pop().toLowerCase();
        return ({ js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx', py: 'python', go: 'go', bas: 'wasbas', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hh: 'cpp', hpp: 'cpp', hxx: 'cpp', ino: 'cpp', rs: 'rust', json: 'json', html: 'html', htm: 'html', css: 'css', md: 'markdown', yml: 'yaml', yaml: 'yaml', sql: 'sql', java: 'java', php: 'php', xml: 'xml', svg: 'xml', sh: 'shell', bash: 'shell', toml: 'toml' })[ext] || '';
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
            cpp: () => cm.cpp && cm.cpp(),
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
            toml: () => streamLanguageSupport(cm, cm.toml),
            wasbas: () => wasbasSupport(cm)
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

    // The colours, folds and indentation of the WasBas app, with the names of wasbas-words.js.
    let wasbasLanguage = null;

    function wasbasSupport(cm) {
        const mode = window.WasBasIDE && window.WasBasIDE.lang;
        if (!wasbasLanguage && mode) [wasbasLanguage] = mode.support(cm, { ...WASBAS_WORDS, builtins: WASBAS_WORDS.builtins.map(name => ({ name })) });
        return wasbasLanguage;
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

    function runOnWindow(windowId, fn) {
        const instance = windowId ? instances.get(windowId) : currentInstance();
        if (!instance) return undefined;
        latestWindowId = instance.windowId;
        return runWithInstance(instance, fn);
    }
