    const SESSION_SKIP_APP_IDS = new Set(['sip-phone', 'live-speech', 'quick-connect', 'galaxa-deluxe', 'aura-drift', 'aura-saga', 'music-player', 'startrader', 'unkernel']);
    const SESSION_CONTEXT_KEYS = ['path', 'category', 'flowId', 'dashboard_id', 'page_id', 'anchor'];
    // Keys with a fixed id shape are only saved and restored when they match it.
    const SESSION_CONTEXT_PATTERNS = {
        flowId: /^flow_[a-z0-9]{10}$/,
        dashboard_id: /^d_[a-z2-7]{12}$/,
        page_id: /^[a-z0-9][a-z0-9_-]{0,31}$/,
        anchor: /^(?:[a-z0-9][a-z0-9-]{0,127}|search:[^\x00-\x1f]{1,100})$/
    };
    let sessionPersistTimer = 0;
    let desktopSessionEnded = false;

    function registerWindowSessionAction(id, participant) {
        if (!state.windows.has(id) && participant) return;
        return window.AuraDesktopSessionActions?.register(id, participant);
    }

    async function decideDesktopSessionAction(options = {}) {
        const title = options.title || t('desktop.session_controls');
        const label = options.label || options.detail || title;
        const choice = await modalDialog({
            title: t('desktop.session_action_question_title'),
            message: t('desktop.session_action_question_message', { title, label }),
            choices: [
                { value: 'keep', label: t('desktop.session_action_keep') },
                { value: 'save', label: t('desktop.session_action_save') }
            ]
        });
        return choice === 'save' || choice === 'keep' ? choice : 'cancel';
    }

    function syncDesktopSessionControls() {
        const footer = document.getElementById('vd-start-session');
        if (!footer) return;
        const enabled = window._auragoAuthEnabled === true && !desktopSessionEnded;
        footer.hidden = !enabled;
        footer.setAttribute('aria-label', t('desktop.session_controls'));
        footer.querySelector('span').textContent = t('desktop.session_signed_in');
        const button = footer.querySelector('button');
        button.textContent = t('desktop.session_logout');
        button.disabled = !enabled || !!window._logoutInProgress;
    }

    function initDesktopSessionActions() {
        window.AuraDesktopSessionActions?.configure({
            getWindows: () => [...state.windows.values()].filter(win => !win.isGadget && !win.closing && win.element?.isConnected)
                .map(win => ({ id: win.id, title: win.title || win.element.querySelector('.vd-window-title')?.textContent || win.appId,
                    appId: win.appId, beforeClose: win.beforeClose })),
            canLogout: () => window._auragoAuthEnabled === true && !desktopSessionEnded && !window._logoutInProgress,
            logout: () => window.performAuthenticatedLogout(),
            onProblem: async problem => {
                if (problem.code === 'auth_disabled' || desktopSessionEnded) return;
                if (problem.windowId && state.windows.has(problem.windowId)) focusWindow(problem.windowId);
                const prefix = problem.code === 'unknown_guard' ? 'desktop.logout_unavailable'
                    : problem.code === 'save_failed' ? 'desktop.logout_save_failed' : 'desktop.logout_changed';
                await modalDialog({ title: t(prefix + '_title'), message: t(prefix + '_message', { title: problem.title || t('desktop.session_controls') }) });
            }
        });
        document.getElementById('vd-start-logout')?.addEventListener('click', () => { closeStartMenu(); void window.performLogout(); });
        document.addEventListener('aurago:auth-status', syncDesktopSessionControls);
        document.addEventListener('aurago:auth-ended', () => { desktopSessionEnded = true; syncDesktopSessionControls(); });
        window.addEventListener('aurago:language-changed', syncDesktopSessionControls);
        syncDesktopSessionControls();
    }

    function saveSetting(key, value, keepalive = false) {
        return writeDesktopSettings({ [key]: value }, keepalive);
    }

    function defaultDockPinIds() {
        return ['files', 'writer', 'code-studio', 'settings', 'calendar'];
    }

    function parseDockPinsRaw() {
        const raw = settingValue('appearance.dock_pins');
        if (!raw) return defaultDockPinIds();
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed.filter(id => typeof id === 'string' && id) : defaultDockPinIds();
        } catch (_) {
            return defaultDockPinIds();
        }
    }

    function dockPinIds() {
        const pins = parseDockPinsRaw();
        const valid = pins.filter(id => userFacingApps().some(app => app.id === id));
        return valid.length ? valid : defaultDockPinIds();
    }

    function isAppDockPinned(appId) {
        return dockPinIds().includes(appId);
    }

    async function setDockPins(appIds) {
        const json = JSON.stringify(appIds);
        await saveSetting('appearance.dock_pins', json);
        if (state.bootstrap) {
            state.bootstrap.settings = Object.assign({}, state.bootstrap.settings || {}, { 'appearance.dock_pins': json });
        }
        renderTaskbar();
    }

    async function toggleDockPin(appId) {
        const pins = dockPinIds().slice();
        const idx = pins.indexOf(appId);
        if (idx >= 0) pins.splice(idx, 1);
        else pins.push(appId);
        await setDockPins(pins);
    }

    function sessionRestoreEnabled() {
        return settingBool('windows.restore_session');
    }

    function sanitizeSessionContext(context) {
        if (!context || typeof context !== 'object') return {};
        const out = {};
        SESSION_CONTEXT_KEYS.forEach(key => {
            const value = context[key];
            if (value == null || value === '') return;
            const pattern = SESSION_CONTEXT_PATTERNS[key];
            if (pattern && (typeof value !== 'string' || !pattern.test(value))) return;
            out[key] = value;
        });
        if (/^[a-f0-9]{64}$/.test(context.conversation_id || '')) out.conversation_id = context.conversation_id;
        if (context.storage != null) {
            const loc = context.storage;
            const path = loc && loc.path;
            if (['local', 'webdav', 'koofr'].includes(loc?.provider) && typeof path === 'string' && !/[\\\x00-\x1f]/.test(path) && !path.startsWith('/') && !path.split('/').some(part => part === '..' || part === '.') && (loc.provider !== 'koofr' || typeof loc.mount_id === 'string' && !!loc.mount_id)) {
                out.storage = { provider: loc.provider, mount_id: loc.provider === 'koofr' ? loc.mount_id : '', path };
                out.path = path;
            } else {
                // Invalid remote identities must never reopen as local paths.
                delete out.path;
            }
        }
        return out;
    }

    function captureSessionSnapshot() {
        const windows = [];
        state.windows.forEach(item => {
            if (!item || !item.appId || item.isGadget || item.closing) return;
            if (String(item.appId).startsWith('widget:')) return;
            if (SESSION_SKIP_APP_IDS.has(item.appId)) return;
            const el = item.element;
            if (!el) return;
            const snapped = sessionSnapZone(item.snapped);
            const bounds = ((item.maximized || snapped) && item.restoreBounds) || el.style;
            const restoreSize = item.appId === 'calculator' ? item.viewportRestoreSize : null;
            const viewportRestoreSize = restoreSize && Number.isFinite(restoreSize.width) && Number.isFinite(restoreSize.height)
                && restoreSize.width > 0 && restoreSize.height > 0
                ? { width: Math.round(restoreSize.width), height: Math.round(restoreSize.height) }
                : null;
            windows.push({
                key: item.sessionKey || item.id,
                appId: item.appId,
                left: parseInt(bounds.left, 10) || 0,
                top: parseInt(bounds.top, 10) || 0,
                width: parseInt(bounds.width, 10) || 800,
                height: parseInt(bounds.height, 10) || 600,
                ...(viewportRestoreSize ? { viewportRestoreSize } : {}),
                maximized: !!item.maximized,
                snapped,
                minimized: el.style.display === 'none',
                z: parseInt(el.style.zIndex, 10) || 0,
                spaceId: windowSpaceId(item),
                alwaysOnTop: !!item.alwaysOnTop,
                context: sanitizeSessionContext(item.context)
            });
        });
        return {
            version: 2,
            activeSpaceId: normalizeSpaceId(state.activeSpaceId),
            activeWindowKey: state.windows.get(state.activeWindowId)?.sessionKey || state.activeWindowId || '',
            windows
        };
    }

    function scheduleSessionPersist() {
        if (!sessionRestoreEnabled() || state.sessionRestoring || desktopSessionEnded) return;
        if (sessionPersistTimer) window.clearTimeout(sessionPersistTimer);
        sessionPersistTimer = window.setTimeout(persistSessionSnapshot, 800);
    }

    async function persistSessionSnapshot(keepalive = false) {
        if (sessionPersistTimer) window.clearTimeout(sessionPersistTimer);
        sessionPersistTimer = 0;
        if (!sessionRestoreEnabled() || state.sessionRestoring || desktopSessionEnded) return;
        try {
            await queueDesktopSettingsWrite(() => ({ settings: { 'session.windows': JSON.stringify(captureSessionSnapshot()) },
                revision: desktopWorkspaceRevision() }), keepalive);
        } catch (err) {
            if (!keepalive) showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    function parseSessionSnapshot() {
        const raw = settingValue('session.windows');
        if (!raw) return null;
        try {
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.windows)) return null;
            return parsed;
        } catch (_) {
            return null;
        }
    }

    function sessionSnapZone(value) {
        return value !== 'maximize' && DESKTOP_WINDOW_LAYOUT_ZONES.includes(value) ? value : '';
    }

    function sessionWindowGeometry(entry) {
        const room = windowWorkspaceSize();
        const defaults = appWindowSize(entry.appId);
        const minimum = appWindowMinSize(entry.appId);
        const number = (value, fallback) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
        const width = Math.min(room.width, Math.max(minimum.width, number(entry.width, defaults.width)));
        const height = Math.min(room.height, Math.max(minimum.height, number(entry.height, defaults.height)));
        const savedRestoreSize = entry.appId === 'calculator' ? entry.viewportRestoreSize : null;
        const restoreWidth = savedRestoreSize && typeof savedRestoreSize === 'object' && Number.isFinite(savedRestoreSize.width)
            ? Math.round(savedRestoreSize.width)
            : 0;
        const restoreHeight = savedRestoreSize && typeof savedRestoreSize === 'object' && Number.isFinite(savedRestoreSize.height)
            ? Math.round(savedRestoreSize.height)
            : 0;
        return { width, height,
            ...(restoreWidth > 0 && restoreHeight > 0 ? { viewportRestoreSize: {
                width: Math.min(defaults.width, Math.max(minimum.width, restoreWidth)),
                height: Math.min(defaults.height, Math.max(minimum.height, restoreHeight))
            } } : {}),
            left: Math.max(0, Math.min(room.width - width, number(entry.left, 0))),
            top: Math.max(0, Math.min(room.height - height, number(entry.top, 0))) };
    }

    async function restoreDesktopSession() {
        if (!sessionRestoreEnabled() || state._sessionRestored) return;
        state._sessionRestored = true;
        const snapshot = parseSessionSnapshot();
        if (!snapshot || !snapshot.windows.length) return;
        state.sessionRestoring = true;
        restoreActiveSpaceFromSnapshot(snapshot);
        renderSpacePager();
        const sorted = snapshot.windows.slice().sort((a, b) => (a.z || 0) - (b.z || 0));
        try {
            for (let i = 0; i < sorted.length; i++) {
                const entry = sorted[i];
                if (!entry || !entry.appId || SESSION_SKIP_APP_IDS.has(entry.appId)) continue;
                if (!appById(entry.appId)) continue;
                const ctx = Object.assign({}, sanitizeSessionContext(entry.context), {
                    forceNew: true,
                    sessionRestore: {
                        key: typeof entry.key === 'string' ? entry.key : '',
                        ...sessionWindowGeometry(entry),
                        maximized: !!entry.maximized,
                        snapped: sessionSnapZone(entry.snapped),
                        minimized: !!entry.minimized,
                        z: entry.z || 0,
                        spaceId: entry.spaceId,
                        alwaysOnTop: !!entry.alwaysOnTop,
                    }
                });
                openApp(entry.appId, ctx);
                await new Promise(resolve => window.setTimeout(resolve, 60));
            }
            applySpaceVisibility();
            const visibleOnSpace = taskbarWindows().filter(win => win.element && win.element.style.display !== 'none');
            if (visibleOnSpace.length) {
                const top = visibleOnSpace.reduce((best, win) => {
                    const z = parseInt(win.element.style.zIndex, 10) || 0;
                    const bestZ = parseInt(best.element.style.zIndex, 10) || 0;
                    return z >= bestZ ? win : best;
                });
                const active = visibleOnSpace.find(win => snapshot.activeWindowKey && win.sessionKey === snapshot.activeWindowKey);
                focusWindow((active || top).id);
            } else {
                state.activeWindowId = '';
            }
        } finally {
            state.sessionRestoring = false;
        }
        scheduleSessionPersist();
    }

    function parseDefaultAppsMap() {
        const raw = settingValue('files.default_apps');
        if (!raw) return {};
        try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (_) {
            return {};
        }
    }

    let defaultAppsSaveQueue = Promise.resolve();
    function setDefaultAppForExtension(ext, appId) {
        const normalized = String(ext || '').toLowerCase().replace(/^\./, '');
        if (!/^[a-z0-9][a-z0-9_+.-]{0,31}$/.test(normalized) || desktopReadonly()) return Promise.reject(new Error(t('desktop.action_unavailable')));
        const pending = defaultAppsSaveQueue.then(async () => {
            if (appId && !desktopAssociationCandidates({ name: 'file.' + normalized, path: 'Shared/file.' + normalized, type: 'file' }).some(app => app.appId === appId)) throw new Error(t('desktop.action_unavailable'));
            const map = parseDefaultAppsMap();
            if (appId) map[normalized] = appId;
            else delete map[normalized];
            await saveDesktopPreference('files.default_apps', JSON.stringify(map));
        });
        defaultAppsSaveQueue = pending.catch(() => {});
        return pending;
    }

    function defaultAppForExtension(ext) {
        const normalized = String(ext || '').toLowerCase().replace(/^\./, '');
        const map = parseDefaultAppsMap();
        const mapped = map[normalized] || (normalized === 'lyl' ? 'layerling' : normalized === 'bas' ? 'wasbas' : '');
        return mapped && appById(mapped) ? mapped : '';
    }

    const RECENT_FILES_KEY = 'aurago.desktop.recentFiles.v2';
    const RECENT_FILES_MAX = 12;
    const RECENT_DIRECTORY_CONTEXT_APPS = new Set(['files', 'terminal']);

    function normalizeRecentFileEntry(entry) {
        if (!entry || !entry.path || entry.kind === 'directory' || RECENT_DIRECTORY_CONTEXT_APPS.has(entry.appId)) return null;
        const path = normalizeDesktopPath(entry.path);
        if (!path) return null;
        return Object.assign({}, entry, {
            path,
            name: pathBaseName(path),
            appId: entry.appId || '',
            kind: 'file'
        });
    }

    function readRecentFiles() {
        const stored = readJSONStorage(RECENT_FILES_KEY, []);
        const source = Array.isArray(stored) ? stored : [];
        const recent = source.map(normalizeRecentFileEntry).filter(Boolean).slice(0, RECENT_FILES_MAX);
        if (JSON.stringify(source) !== JSON.stringify(recent)) writeJSONStorage(RECENT_FILES_KEY, recent);
        return recent;
    }

    function recordRecentFile(path, appId, pathKind) {
        const normalized = normalizeDesktopPath(path);
        if (!normalized) return;
        const recent = readRecentFiles().filter(entry => entry.path !== normalized);
        if (pathKind === 'directory' || RECENT_DIRECTORY_CONTEXT_APPS.has(appId)) {
            writeJSONStorage(RECENT_FILES_KEY, recent);
            return;
        }
        const name = pathBaseName(normalized);
        recent.unshift({ path: normalized, name, appId: appId || '', kind: 'file', openedAt: Date.now() });
        writeJSONStorage(RECENT_FILES_KEY, recent.slice(0, RECENT_FILES_MAX));
    }

    function removeRecentFilesAtPath(path) {
        const normalized = normalizeDesktopPath(path);
        if (!normalized) return;
        const prefix = normalized + '/';
        const recent = readRecentFiles();
        const filtered = recent.filter(entry => {
            const entryPath = normalizeDesktopPath(entry.path);
            return entryPath !== normalized && !entryPath.startsWith(prefix);
        });
        if (filtered.length !== recent.length) writeJSONStorage(RECENT_FILES_KEY, filtered);
    }
