    // The preview of HTML pages: which page is shown, its address and token, and what it reports. preview-view.js draws it.
    // The view of the right dock shows the saved file through /code-studio-preview/<token>/. The page
    // runs sandboxed without allow-same-origin (the server sends the same flags as a CSP sandbox), so it has an opaque
    // origin and can never read AuraGo cookies, storage or API responses. It reaches Code Studio only via postMessage;
    // a message counts only when its source is this pane's iframe, its origin is opaque and its shape matches.

    const PREVIEW_SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-downloads';
    const PREVIEW_VIEWPORTS = ['responsive', 'mobile', 'tablet', 'desktop'];

    function previewModel() {
        return window.CodeStudioPreviewModel || null;
    }

    // The stored object also holds the width an older build uses for its own column; it stays as it is.
    function previewPrefs() {
        try {
            const saved = JSON.parse(localStorage.getItem(LAYOUT_MODEL.PREVIEW_PREFS_KEY) || '{}');
            return saved && typeof saved === 'object' ? saved : {};
        } catch (_) {
            return {};
        }
    }

    function savePreviewPrefs() {
        try {
            localStorage.setItem(LAYOUT_MODEL.PREVIEW_PREFS_KEY, JSON.stringify(Object.assign(previewPrefs(), { viewport: previewState().viewport })));
        } catch (_) {}
    }

    // status: empty, loading, ready or error. arriving: the frame was sent to the page and has not reported yet.
    // painted: the frame shows a page, so a reload can leave it there until the new one comes.
    function previewState() {
        if (!state.htmlPreview) {
            const viewport = previewPrefs().viewport;
            state.htmlPreview = {
                opening: false, pinned: false, followedPath: '',
                path: '', directory: false, suffix: '',
                base: '', expiresAt: '', tokenRequest: null,
                status: 'empty', arriving: false, painted: false, failure: '', errorTitle: '', errorDetail: '',
                viewport: PREVIEW_VIEWPORTS.includes(viewport) ? viewport : 'responsive',
                console: [], consoleOpen: false,
                navigation: 0, pane: null, observer: null, messageWired: false
            };
        }
        return state.htmlPreview;
    }

    // The page of the workspace is on screen, and not another source, see preview-sources.js.
    function previewIsOpen() {
        return viewIsVisible('preview') && previewSourceId() === 'page';
    }

    function isPreviewablePath(path) {
        const model = previewModel();
        return !!model && model.isPreviewablePath(path);
    }

    // The file of the active tab when the preview can show it.
    function previewableActivePath() {
        const tab = activeTab();
        return isSourceTab(tab) && isPreviewablePath(tab.path) ? tab.path : '';
    }

    /* ---- Which page ---- */

    function openPreview(path, options) {
        const preview = previewState();
        const next = normalizeCodeStudioPath(path);
        if (next === WORKSPACE_ROOT) return;
        const same = previewIsOpen() && preview.path === next && !preview.directory && !preview.suffix && preview.status === 'ready';
        Object.assign(preview, { path: next, directory: false, suffix: '', followedPath: next });
        if (options && options.pin === true) preview.pinned = true;
        const built = !!preview.pane;
        preview.opening = true;
        showPreviewSource('page');
        preview.opening = false;
        if (built && !same) navigatePreview(); // Building the view loads the page by itself.
        syncPreviewEyeButton();
    }

    function openPreviewForActive() {
        const path = previewableActivePath();
        if (path) openPreview(path);
        else showPreviewSource('page');
    }

    function togglePreviewPane() {
        if (besidePath()) toggleBeside();
        else if (viewIsVisible('preview')) hideDock('right');
        else if (previewSourceId() !== 'page') showView('preview');
        else openPreviewForActive();
    }

    function previewFollowActiveTab() {
        const preview = state && state.htmlPreview;
        if (!preview || !previewIsOpen() || preview.pinned) return;
        const path = previewableActivePath();
        if (path && path !== preview.followedPath) openPreview(path);
    }

    function togglePreviewPin() {
        const preview = previewState();
        preview.pinned = !preview.pinned;
        if (!preview.pinned) {
            preview.followedPath = '';
            previewFollowActiveTab();
        }
        updatePreviewChrome();
    }

    // The workspace switch (workspaceActivate) calls this: a token names exactly one workspace, so the page goes away, the
    // token is dropped and a token request still on its way is ignored when it lands.
    function resetPreview() {
        const preview = previewState();
        resetPreviewSources();
        preview.navigation += 1;
        Object.assign(preview, { path: '', directory: false, suffix: '', base: '', expiresAt: '', tokenRequest: null, console: [], consoleOpen: false, followedPath: '', pinned: false });
        if (!preview.pane) return;
        clearPreviewFrame();
        setPreviewStatus('empty');
        updatePreviewChrome();
    }

    function previewAddressText() {
        const preview = previewState();
        const model = previewModel();
        return model ? model.addressText(preview.path, preview.directory, preview.suffix) : '';
    }

    function takePreviewAddress(parsed) {
        Object.assign(previewState(), { path: parsed.path, directory: parsed.directory, suffix: parsed.suffix });
    }

    function navigatePreviewAddress(text) {
        const model = previewModel();
        const parsed = model && model.parseAddress(text);
        markPreviewAddress(!parsed);
        if (!parsed) {
            flashStatus(tr('codeStudio.previewAddressInvalid', 'Enter a path inside the workspace.'));
            return;
        }
        takePreviewAddress(parsed);
        navigatePreview();
    }

    /* ---- Loading ---- */

    function ensurePreviewToken(target, force, path) {
        const preview = target.htmlPreview;
        const model = previewModel();
        if (!force && preview.base && !model.tokenNeedsRefresh(preview.expiresAt, Date.now())) return Promise.resolve(preview.base);
        if (!force && preview.tokenRequest) return preview.tokenRequest;
        // api() sends the workspace header of this instance, so the token belongs to the workspace shown right now. The second try
        // of navigatePreview() comes after an answer, when nothing else names the window any more.
        const request = runWithInstance(target, () => api('/api/code-studio/preview', {
            method: 'POST',
            body: JSON.stringify({ path: path || preview.path || WORKSPACE_ROOT })
        })).then(result => {
            const base = String(result && result.base || '');
            if (!base.startsWith('/code-studio-preview/') || !base.endsWith('/')) throw new Error('invalid preview response');
            // A reset (workspace switch) cleared tokenRequest meanwhile: the token is for the old workspace.
            if (preview.tokenRequest !== request) return base;
            preview.base = base;
            preview.expiresAt = String(result.expires_at || '');
            return base;
        }).finally(() => {
            if (preview.tokenRequest === request) preview.tokenRequest = null;
        });
        preview.tokenRequest = request;
        return request;
    }

    // HEAD first (the sandboxed page cannot tell the parent its status), then the iframe. A 401 means the token
    // expired or the session secret rotated: one retry with a fresh token.
    async function navigatePreview() {
        const target = state;
        const preview = previewState();
        const model = previewModel();
        if (!model || !preview.pane || !preview.path) {
            setPreviewStatus('empty');
            return;
        }
        const navigation = ++preview.navigation;
        preview.arriving = false;
        setPreviewStatus('loading');
        updatePreviewChrome();
        const current = () => isLiveInstance(target) && preview.navigation === navigation;
        let status = 0;
        let code = '';
        let url = '';
        for (let attempt = 0; attempt < 2; attempt += 1) {
            code = '';
            try {
                const base = await ensurePreviewToken(target, attempt > 0, preview.path);
                if (!current()) return;
                url = model.buildUrl(base, preview.path, preview.directory, preview.suffix);
                status = (await fetch(url, { method: 'HEAD', credentials: 'omit', cache: 'no-store' })).status;
            } catch (err) {
                status = err && err.status || 0;
                code = err && err.code || '';
                console.warn('[code-studio] preview failed:', status, code);
            }
            if (!current()) return;
            if (status !== 401) break;
            preview.base = '';
        }
        runWithInstance(target, () => {
            const frame = previewPart('[data-hp-frame]');
            if (!frame) return;
            if (status < 200 || status >= 300) {
                showPreviewError(model.failureKind(status, code));
                return;
            }
            frame.title = tr('codeStudio.previewFrameTitle', 'Preview of {{path}}', { path: previewAddressText() || '/' });
            preview.arriving = true;
            frame.src = url; // assigning the same URL navigates again, so this also reloads
        });
    }

    // The page is there: its first message (it comes before a slow image) or the end of loading, whichever is first.
    function previewArrived() {
        const preview = previewState();
        if (!preview.arriving) return;
        preview.arriving = false;
        preview.painted = true;
        if (preview.status === 'loading') setPreviewStatus('ready');
    }

    function clearPreviewFrame() {
        const preview = previewState();
        preview.arriving = false;
        preview.painted = false;
        const frame = previewPart('[data-hp-frame]');
        if (frame) frame.src = 'about:blank';
    }

    function showPreviewError(kind) {
        const preview = previewState();
        const path = previewAddressText() || '/';
        const texts = {
            missing: [tr('codeStudio.previewNotFoundTitle', 'File not found'), tr('codeStudio.previewNotFound', '{{path}} does not exist in this workspace.', { path })],
            workspace: [tr('codeStudio.previewNoWorkspaceTitle', 'Workspace not found'), tr('codeStudio.previewNoWorkspace', 'This workspace is no longer in the list. Choose another one.')],
            'too-large': [tr('codeStudio.previewTooLargeTitle', 'File too large'), tr('codeStudio.previewTooLarge', '{{path}} is larger than 25 MB and cannot be previewed.', { path })],
            'signed-out': [tr('codeStudio.previewSignedOutTitle', 'Signed out'), tr('codeStudio.auraSignedOut', 'You are signed out. Reload the page and sign in again.')],
            disconnected: [tr('codeStudio.previewDisconnectedTitle', 'Not connected'), tr('codeStudio.previewDisconnected', 'The page is on {{host}}, and there is no connection to it.', { host: workspaceHostLabel() })],
            offline: [tr('codeStudio.previewFailedTitle', 'Preview unavailable'), tr('codeStudio.auraOffline', 'No connection to AuraGo.')]
        };
        const text = texts[kind] || [tr('codeStudio.previewFailedTitle', 'Preview unavailable'), tr('codeStudio.previewNoAnswer', 'The preview cannot be loaded right now. Try again in a moment.')];
        Object.assign(preview, { failure: kind, errorTitle: text[0], errorDetail: text[1] });
        clearPreviewFrame();
        setPreviewStatus('error');
    }

    /* ---- What the page reports ---- */

    function handlePreviewMessage(event) {
        const preview = state.htmlPreview;
        const frame = preview && previewPart('[data-hp-frame]');
        // Only our own sandboxed frame counts: same WindowProxy, opaque origin, exact shape.
        if (!frame || !frame.contentWindow || event.source !== frame.contentWindow || event.origin !== 'null') return;
        const message = previewModel().normalizeMessage(event.data);
        if (!message) return;
        if (message.kind === 'location') {
            // Every load reports itself, also after a click on a link in the page: the address follows, the console starts anew.
            const parsed = previewModel().parseAddress(message.text || '/');
            if (parsed) takePreviewAddress(parsed);
            preview.console = [];
            previewArrived();
            updatePreviewChrome();
        } else if (message.kind === 'expired') {
            preview.base = '';
            navigatePreview();
        } else if (message.kind !== 'reloaded') {
            preview.console = previewModel().pushEntry(preview.console, { kind: message.kind, text: message.text, at: Date.now() });
            schedulePreviewConsole();
        }
    }

    // The task goes into the field, where it can be read and changed before it is sent.
    function askAuraAboutPreview() {
        const lines = previewState().console.slice(-5).map(entry => entry.text.split('\n')[0].slice(0, 300));
        if (!lines.length) return;
        const address = previewAddressText();
        const file = quotedPath(address);
        askAura({
            text: file ? tr('codeStudio.previewAskFile', 'The preview of {{file}} reports the attached errors. Find the cause and fix it.', { file }, { exact: true })
                : tr('codeStudio.previewAskAttached', 'The preview reports the attached errors. Find the cause and fix it.'),
            attachments: [{ kind: 'output', label: address || tr('codeStudio.previewTitle', 'Preview'), text: lines.join('\n') }]
        });
    }

    /* ---- In the browser ---- */

    function openPreviewInBrowserTab(path) {
        const target = state;
        const preview = previewState();
        const model = previewModel();
        if (!model) return;
        const vpath = path ? normalizeCodeStudioPath(path) : preview.path;
        if (!vpath || vpath === WORKSPACE_ROOT && !preview.directory) return;
        const current = vpath === preview.path;
        const urlFor = base => model.buildUrl(base, vpath, current && preview.directory, current ? preview.suffix : '');
        if (preview.base && !model.tokenNeedsRefresh(preview.expiresAt, Date.now())) {
            window.open(urlFor(preview.base), '_blank', 'noopener');
            return;
        }
        // No usable token yet: open the tab inside the click (popup blockers), cut its opener, then send it on.
        const win = window.open('about:blank', '_blank');
        if (win) {
            try { win.opener = null; } catch (_) {}
        }
        ensurePreviewToken(target, false, vpath).then(base => {
            if (win && !win.closed) win.location.replace(urlFor(base));
        }).catch(err => {
            if (win && !win.closed) win.close();
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
        });
    }

    function previewOpenInBrowserTabCommand() {
        const path = previewableActivePath();
        if (path) openPreviewInBrowserTab(path);
    }

    /* ---- What the tabs tell ---- */

    // Called when the active tab changed: follow mode, the eye button in the tab strip and the hint about unsaved text.
    function previewAfterTabChange() {
        syncPreviewEyeButton();
        previewFollowActiveTab();
        syncPreviewDirtyHint();
    }

    // Hook at the end of renderTabs: a tab turned dirty or clean.
    function previewAfterTabs() {
        besideAfterTabs();
        syncPreviewDirtyHint();
        syncPreviewEyeButton();
    }

    // The eye in the tab strip shows the active file, or closes the preview when it shows this file already.
    function previewShowsActiveFile() {
        if (besidePath()) return besideIsShown(besidePath());
        const path = previewableActivePath();
        return previewIsOpen() && (!path || previewState().path === path);
    }

    function togglePreviewOfActiveTab() {
        if (besidePath()) toggleBeside();
        else if (previewShowsActiveFile()) hideDock('right');
        else openPreviewForActive();
    }

    function syncPreviewEyeButton() {
        const eye = shellPart('[data-hp-eye]');
        if (eye) setAttribute(eye, 'aria-pressed', String(previewShowsActiveFile()));
    }

    function previewUnsavedTab() {
        const preview = state && state.htmlPreview;
        return preview && preview.path ? state.openTabs.find(tab => !isVirtualTab(tab) && tab.path === preview.path && tab.modified) || null : null;
    }

    registerCommand({
        id: 'preview-reload', category: 'view', icon: 'refresh', label: () => tr('codeStudio.previewReload', 'Reload preview'),
        words: ['refresh preview', 'reload page', 'vorschau neu laden', 'seite neu laden'],
        when: () => (previewSourceId() === 'page' ? previewIsOpen() && !!previewState().path : viewIsVisible('preview') && callPreviewSource(previewSourceId(), 'canReload', true)),
        run: () => { if (previewSourceId() === 'page') navigatePreview(); else callPreviewSource(previewSourceId(), 'reload'); }
    });
    on('layout', syncPreviewEyeButton);
