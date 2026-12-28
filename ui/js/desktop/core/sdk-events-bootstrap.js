    function sdkMenuItems(client, items) {
        return (Array.isArray(items) ? items : []).map(item => {
            if (!item || item.hidden) return null;
            if (item.type === 'separator' || item.separator) return { type: 'separator' };
            const actionId = item.actionId || (typeof item.action === 'string' ? item.action : '') || item.id || '';
            const submenuItems = item.items || item.children;
            const normalized = {
                id: item.id || actionId,
                label: item.label || '',
                labelKey: item.labelKey || '',
                icon: item.icon || '',
                fallback: item.fallback || '',
                shortcut: item.shortcut || '',
                disabled: !!item.disabled,
                checked: !!item.checked
            };
            if (submenuItems) {
                normalized.items = sdkMenuItems(client, submenuItems);
            } else if (actionId) {
                normalized.action = () => postSDKMenuAction(client.windowId, actionId);
            }
            return normalized;
        }).filter(Boolean);
    }

    function sdkMenus(client, menus) {
        return (Array.isArray(menus) ? menus : []).map(menu => ({
            id: menu && menu.id || '',
            label: menu && menu.label || '',
            labelKey: menu && menu.labelKey || '',
            items: sdkMenuItems(client, menu && menu.items)
        }));
    }

    function sdkContextMenuItems(client, items) {
        return (Array.isArray(items) ? items : []).map(item => {
            if (!item || item.hidden) return null;
            if (item.type === 'separator' || item.separator) return { type: 'separator' };
            const actionId = item.actionId || (typeof item.action === 'string' ? item.action : '') || item.id || '';
            const normalized = {
                id: item.id || actionId,
                label: item.label || '',
                labelKey: item.labelKey || '',
                icon: item.icon || '',
                fallback: item.fallback || '',
                shortcut: item.shortcut || '',
                disabled: !!item.disabled,
                checked: !!item.checked
            };
            const submenuItems = item.items || item.children;
            if (submenuItems) {
                normalized.items = sdkContextMenuItems(client, submenuItems);
            } else if (actionId) {
                normalized.action = () => postSDKContextMenuAction(client, actionId);
            }
            return normalized;
        }).filter(Boolean);
    }

    function declaredPermissions(client) {
        const appPermissions = (client.app && client.app.permissions) || [];
        const widgetPermissions = (client.widget && client.widget.permissions) || [];
        return new Set([...appPermissions, ...widgetPermissions].map(item => String(item).toLowerCase().trim()).filter(Boolean));
    }

    function hasPermission(client, permission) {
        if (!permission) return true;
        const permissions = declaredPermissions(client);
        const normalized = String(permission).toLowerCase();
        const prefix = normalized.includes(':') ? normalized.split(':')[0] + ':*' : '';
        return permissions.has('*') || permissions.has(normalized) || (prefix && permissions.has(prefix));
    }

    function requirePermission(client, permissions) {
        const required = Array.isArray(permissions) ? permissions : [permissions];
        if (required.some(permission => hasPermission(client, permission))) return;
        throw new Error('Permission denied: ' + required.join(' or '));
    }

    async function handleSDKMessage(client, event, port, generation) {
        if (!isCurrentSDKClient(client, port, generation)) return;
        const msg = event.data;
        if (!msg || msg.type !== SDK_REQUEST_TYPE) return;
        client.app = allApps().find(item => item.id === client.appId) || null;
        const widgets = (state.bootstrap && state.bootstrap.widgets) || [];
        client.widget = widgets.find(item => item.id === client.widgetId) || null;
        const widgetAction = msg.action === 'desktop:widget:resize' || msg.action === 'desktop:widget:reload';
        // Widgets may belong to no app; their input closes the shell's menus all the same.
        if (!client || (!client.app && !widgetAction && msg.action !== 'desktop:context-menu:clear')) return;
        const assertCurrent = () => {
            if (!isCurrentSDKClient(client, port, generation)) throw new Error('Desktop SDK connection was revoked.');
        };
        try {
            const result = await runSDKAction(client, msg.action, msg.payload || {}, assertCurrent);
            assertCurrent();
            sendSDKResponse(client, port, generation, msg.id, true, result);
        } catch (err) {
            sendSDKResponse(client, port, generation, msg.id, false, err);
        }
    }


    // Sandboxed apps must not steer endpoints, sources or the remembered folder of another app.
    function sdkFileDialogOptions(client, payload, signal, kind) {
        const clean = Object.assign({}, payload || {});
        ['filesEndpoint', 'fileEndpoint', 'uploadURL', 'uploadEndpoint', 'source', 'app', 'device', 'asFiles', 'confirmOverwrite', 'readonly', 'importDisabled'].forEach(key => { delete clean[key]; });
        if (kind === 'open') {
            // Reading permission must not be able to write: the open action only opens, whatever the payload says.
            delete clean.content;
            if (!['open-file', 'open-files', 'select-folder'].includes(clean.mode)) clean.mode = 'open-file';
        }
        clean.app = String((client && client.appId) || '');
        clean.signal = signal;
        return clean;
    }

    async function runSDKAction(client, action, payload, assertCurrent) {
        const guard = typeof assertCurrent === 'function' ? assertCurrent : function () {};
        const signal = client.abortController && client.abortController.signal;
        switch (action) {
            case 'desktop:context':
                return {
                    runtime: SDK_RUNTIME,
                    app: client.app,
                    widget: client.widget || null,
                    bootstrap: sdkBootstrap(),
                    icon_manifest: state.iconManifest,
                    icon_theme_manifests: state.iconThemeManifests,
                    icon_appearance: desktopIconAppearance(),
                    build_version: window.BUILD_VERSION || 'dev'
                };
            case 'desktop:widget:resize':
                guard();
                if (!client.widgetId) throw new Error('Widget resize is only available inside widget frames.');
                resizeWidgetToContent(client.widgetId, payload || {});
                return { status: 'ok' };
            case 'desktop:widget:reload':
                guard();
                if (!client.widgetId) throw new Error('Widget reload is only available inside widget frames.');
                { const reloaded = await reloadWidgetFrame(client.widgetId, payload || {}); guard(); return { status: 'ok', reloaded }; }
            case 'desktop:menu:set':
                guard();
                if (!client.windowId) throw new Error('Menus are only available for app windows.');
                setWindowMenus(client.windowId, sdkMenus(client, payload.menus || []));
                return { status: 'ok' };
            case 'desktop:menu:clear':
                guard();
                if (client.windowId) clearWindowMenus(client.windowId);
                return { status: 'ok' };
            case 'desktop:context-menu:show':
                guard();
                {
                    const point = sdkContextMenuPoint(client, payload);
                    if (point) showContextMenu(point.x, point.y, sdkContextMenuItems(client, payload.items || []));
                }
                return { status: 'ok' };
            case 'desktop:context-menu:clear':
                guard();
                // Apps also clear their own context menu without any input, for example while they start.
                if (payload.input === true) closeShellMenus();
                else closeContextMenu();
                return { status: 'ok' };
            case 'desktop:clipboard:read-text': {
                if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') throw new Error(t('desktop.clipboard_read_unavailable'));
                const text = await navigator.clipboard.readText(); guard(); return { text };
            }
            case 'desktop:clipboard:write-text':
                if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error(t('desktop.clipboard_write_unavailable'));
                guard();
                await navigator.clipboard.writeText(String(payload.text || ''));
                guard();
                return { status: 'ok' };
            case 'fs:list':
                requirePermission(client, ['files:read', 'filesystem:read']);
                guard();
                return api('/api/desktop/files?path=' + encodeURIComponent(payload.path || ''), { signal });
            case 'fs:read': {
                requirePermission(client, ['files:read', 'filesystem:read']);
                guard();
                const result = await api('/api/desktop/file?path=' + encodeURIComponent(payload.path || ''), { signal });
                guard();
                if (!client.fileVersions) client.fileVersions = new Map();
                client.fileVersions.set(payload.path || '', result.version);
                return result;
            }
            case 'fs:write': {
                requirePermission(client, ['files:write', 'filesystem:write']);
                const version = payload.version || client.fileVersions?.get(payload.path || '');
                guard();
                const result = await api('/api/desktop/file', {
                    method: 'PUT',
                    signal,
                    headers: Object.assign({ 'Content-Type': 'application/json' }, version ? { 'If-Match': version } : { 'If-None-Match': '*' }),
                    body: JSON.stringify({ path: payload.path || '', content: payload.content || '' })
                });
                guard();
                if (!client.fileVersions) client.fileVersions = new Map();
                client.fileVersions.set(result.path || payload.path || '', result.version);
                await loadBootstrap();
                guard();
                return result;
            }
            case 'dialog:open-file':
                requirePermission(client, ['files:read', 'filesystem:read']);
                guard(); { const result = await openDesktopFileDialog(sdkFileDialogOptions(client, payload, signal, 'open')); guard(); return result; }
            case 'dialog:save-file':
                requirePermission(client, ['files:write', 'filesystem:write']);
                guard(); { const result = await saveDesktopFileDialog(sdkFileDialogOptions(client, payload, signal, 'save')); guard(); return result; }
            case 'dialog:import-files':
                requirePermission(client, ['files:write', 'filesystem:write']);
                guard(); { const result = await importHostFiles(sdkFileDialogOptions(client, payload, signal, 'import')); guard(); return result; }
            case 'dialog:export-file':
                requirePermission(client, ['files:read', 'filesystem:read']);
                guard(); { const result = await exportWorkspaceFile(payload || {}); guard(); return result; }
            case 'app:open':
                requirePermission(client, ['apps:open']);
                guard();
                openApp(payload.app_id || payload.id || client.appId);
                return { status: 'ok' };
            case 'notification:show':
                requirePermission(client, ['notifications']);
                guard();
                showDesktopNotification({ title: payload.title || client.app.name, message: payload.message || payload.content || '', appId: client.appId });
                return { status: 'ok' };
            case 'widget:upsert': {
                requirePermission(client, ['widgets:write']);
                guard();
                const widget = Object.assign({}, payload || {});
                if (!widget.app_id) widget.app_id = client.appId;
                if (!widget.icon && client.app && client.app.icon) widget.icon = client.app.icon;
                await api('/api/desktop/widgets', {
                    method: 'POST',
                    signal,
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(widget)
                });
                guard();
                await loadBootstrap();
                guard();
                return { status: 'ok' };
            }
            default:
                throw new Error('Unsupported desktop SDK action: ' + action);
        }
    }

    function sdkBootstrap() {
        const boot = state.bootstrap || {};
        const workspace = boot.workspace || {};
        const iconCatalog = Object.assign({}, boot.icon_catalog || {});
        if (boot.icon_catalog) iconCatalog.theme = settingValue('appearance.icon_theme');
        return {
            enabled: !!boot.enabled,
            readonly: !!boot.readonly,
            allow_generated_apps: !!boot.allow_generated_apps,
            allow_python_jobs: !!boot.allow_python_jobs,
            workspace: {
                directories: workspace.directories || [],
                max_file_size: workspace.max_file_size || 0
            },
            installed_apps: boot.installed_apps || [],
            widgets: boot.widgets || [],
            settings: boot.settings || {},
            icon_catalog: boot.icon_catalog ? iconCatalog : null
        };
    }

    let wsReconnectAttempts = 0;
    let wsReconnectDelay = 2000;
    let wsReconnectTimer = null;
    let wsGeneration = 0;
    const MAX_WS_RETRIES = 10;
    const WS_MAX_DELAY = 30000;

    function cleanupDesktopWS() {
        if (typeof state.wsCleanup === 'function') {
            try { state.wsCleanup(); } catch (_) {}
            state.wsCleanup = null;
        }
        if (state.ws) {
            try { state.ws.close(); } catch (_) {}
            state.ws = null;
        }
    }

    function cleanupDesktopShellRuntime() {
        endWindowSwitcherHold(false);
        if (state._clockTimer) {
            clearInterval(state._clockTimer);
            state._clockTimer = null;
        }
        cleanupDesktopWS();
        closeSIPPhoneShellRuntime();
        if (wsReconnectTimer) {
            clearTimeout(wsReconnectTimer);
            wsReconnectTimer = null;
        }
    }

    function connectWS() {
        if (wsReconnectTimer) {
            clearTimeout(wsReconnectTimer);
            wsReconnectTimer = null;
        }
        cleanupDesktopWS();
        const generation = ++wsGeneration;
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(proto + '//' + location.host + '/api/desktop/ws');
        state.ws = ws;

        function staleSocket() {
            if (generation !== wsGeneration || ws !== state.ws) return true;
            return false;
        }

        function onOpen() {
            if (generation !== wsGeneration || ws !== state.ws) return;
            wsReconnectAttempts = 0;
            wsReconnectDelay = 2000;
            setWSState(true);
        }

        function onClose() {
            if (staleSocket()) return;
            const policy = { serial_browser_enabled: false, usb_browser_enabled: false, serial_host_enabled: false };
            Object.assign(state.bootstrap || (state.bootstrap = {}), policy);
            document.dispatchEvent(new CustomEvent('aurago:desktop-policy', { detail: policy }));
            if (wsReconnectAttempts >= MAX_WS_RETRIES) {
                setWSState(false, true);
                return;
            }
            setWSState(false);
            wsReconnectTimer = setTimeout(() => {
                if (staleSocket()) return;
                wsReconnectAttempts++;
                wsReconnectDelay = Math.min(wsReconnectDelay * 2, WS_MAX_DELAY);
                connectWS();
            }, wsReconnectDelay);
        }

        function onMessage(event) {
            if (staleSocket()) return;
            let msg;
            try { msg = JSON.parse(event.data); } catch (_) { return; }
            try {
                handleDesktopEvent(msg.type === 'welcome' ? { type: 'welcome', payload: msg.payload } : msg);
            } catch (_) {}
        }

        ws.addEventListener('open', onOpen);
        ws.addEventListener('close', onClose);
        ws.addEventListener('message', onMessage);
        state.wsCleanup = () => {
            ws.removeEventListener('open', onOpen);
            ws.removeEventListener('close', onClose);
            ws.removeEventListener('message', onMessage);
        };
    }

    function setWSState(online, failed) {
        const dot = $('vd-ws-state');
        if (!dot) return;
        if (online) {
            dot.dataset.state = 'online';
            dot.title = '';
        } else if (failed) {
            dot.dataset.state = 'offline';
            dot.title = t('desktop.ws_connection_lost');
        } else {
            dot.dataset.state = 'reconnecting';
            dot.title = t('desktop.ws_reconnecting');
        }
    }

    // The launch payload of the agent tool ecalc: a calculator id, variable values as raw text and choice options. It
    // comes from a model, so it is rebuilt here from checked parts and ECalc still ignores ids it does not know. Ids start
    // with a letter like the catalog's (which also keeps "__proto__" out), at most 32 values and 32 choices of at most
    // 256 and 32 characters.
    const ECALC_LAUNCH_PAGE = /^[a-z][a-z0-9_]{0,63}$/;
    const ECALC_LAUNCH_NAME = /^[a-z][a-z0-9_]{0,31}$/;
    function sanitizeECalcLaunchPairs(raw, valueLimit, valuePattern) {
        const out = {};
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
        let count = 0;
        for (const name of Object.keys(raw)) {
            if (count >= 32) break;
            const value = raw[name];
            if (!ECALC_LAUNCH_NAME.test(name) || typeof value !== 'string' || value.length > valueLimit) continue;
            if (valuePattern && !valuePattern.test(value)) continue;
            out[name] = value;
            count++;
        }
        return out;
    }
    function sanitizeECalcLaunch(raw) {
        if (!raw || typeof raw !== 'object' || typeof raw.page !== 'string' || !ECALC_LAUNCH_PAGE.test(raw.page)) return null;
        return {
            page: raw.page,
            values: sanitizeECalcLaunchPairs(raw.values, 256, null),
            choices: sanitizeECalcLaunchPairs(raw.choices, 32, ECALC_LAUNCH_NAME)
        };
    }

    async function handleDesktopEvent(event) {
        if (!event || !event.type) return;
        if (desktopEventAlreadyHandled(event.id)) return;
        if (event.type === 'desktop_policy') {
            Object.assign(state.bootstrap || (state.bootstrap = {}), event.payload || {});
            document.dispatchEvent(new CustomEvent('aurago:desktop-policy', { detail: event.payload || {} }));
            return;
        }
        if (event.type === 'rtl_sdr_recording_soon') {
            await window.AuraDesktopModules.loadAppI18nSections('rtl-sdr');
            showDesktopNotification({ title: 'RTL-SDR', message: t('rtlSdr.recording_soon'), appId: 'rtl-sdr' });
            return;
        }
        const forwarded = { flows_changed: 'aurago:flows-changed', bluetooth_changed: 'aurago:bluetooth-change', code_studio_run: 'aurago:code-studio-run' }[event.type];
        if (forwarded) {
            document.dispatchEvent(new CustomEvent(forwarded, { detail: event.payload || {} }));
            return;
        }
        if (event.type === 'bluetooth_interaction') {
            document.dispatchEvent(new CustomEvent('aurago:bluetooth-interaction', { detail: event.payload || {} }));
            if (!document.querySelector('.bt-app')) {
                await window.AuraDesktopModules.loadAppI18nSections('bluetooth');
                showDesktopNotification({ title: t('bluetooth.notification_title'), message: t('bluetooth.notification_message'), appId: 'bluetooth' });
            }
            return;
        }
        if (event.type === 'plant_changed' || event.type === 'welcome') {
            document.dispatchEvent(new CustomEvent('aurago:plant-change', { detail: event.payload || {} }));
            if (event.type === 'plant_changed') return;
        }
        if (event.type === 'meshcore_changed') {
            const change = event.payload || {};
            document.dispatchEvent(new CustomEvent('aurago:meshcore-change', { detail: change }));
            if (change.incoming && !change.muted) {
                state.meshcoreNotified = state.meshcoreNotified || new Set();
                if (!state.meshcoreNotified.has(change.message_id)) {
                    state.meshcoreNotified.add(change.message_id);
                    if (state.meshcoreNotified.size > 256) state.meshcoreNotified.delete(state.meshcoreNotified.values().next().value);
                    showDesktopNotification({ title: 'MeshCore', message: t('desktop.meshcore_notification'), appId: 'meshcore', context: { conversation_id: change.conversation_id } });
                }
            }
            return;
        }
        if (event.type === 'welcome') {
            document.dispatchEvent(new CustomEvent('aurago:meshcore-change', { detail: {} }));
            acceptDesktopBootstrap(event.payload || state.bootstrap);
            document.dispatchEvent(new CustomEvent('aurago:desktop-policy', { detail: state.bootstrap || {} }));
            renderDesktop();
            refreshPetRuntime();
            return;
        }
        if (event.type === 'desktop_changed') {
            const change = event.payload || {};
            if (change.settings && typeof change.settings['ha_switchboard.board'] === 'string') {
                document.dispatchEvent(new CustomEvent('aurago:ha-board-change', { detail: { raw: change.settings['ha_switchboard.board'] } }));
            }
            if (change.operation === 'delete_path') removeRecentFilesAtPath(change.path);
            else if (change.operation === 'move_path') removeRecentFilesAtPath(change.old_path);
            await loadBootstrap();
            return;
        }
        if (event.type === 'open_widget' && event.payload && event.payload.path) {
            openStandaloneWidget(event.payload.path, event.payload.widget_id, event.payload);
            return;
        }
        if (event.type === 'open_app' && event.payload && event.payload.app_id) {
            if (event.payload.path && isStandaloneWidgetPath(event.payload.path) && !appById(event.payload.app_id)) {
                openStandaloneWidget(event.payload.path, event.payload.widget_id || event.payload.app_id, event.payload);
                return;
            }
            const launch = {};
            if (event.payload.path) launch.path = event.payload.path;
            if (typeof event.payload.game === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(event.payload.game)) launch.game = event.payload.game;
            if (event.payload.app_id === 'storymaker' && typeof event.payload.project_id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(event.payload.project_id)) launch.projectId = event.payload.project_id;
            if (launch.projectId && typeof event.payload.storymaker_export === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(event.payload.storymaker_export)) launch.storymakerExport = event.payload.storymaker_export;
            if (event.payload.app_id === 'ecalc') {
                const ecalcLaunch = sanitizeECalcLaunch(event.payload.ecalc);
                if (ecalcLaunch) launch.launch = ecalcLaunch;
            }
            openApp(event.payload.app_id, Object.keys(launch).length ? launch : undefined);
            return;
        }
        if (event.type === 'notification') {
            showDesktopNotification(event.payload || {});
            return;
        }
        if (event.type === 'pet_changed' || event.type === 'pet_reaction_changed' || event.type === 'pet_say' || event.type === 'pet_setting_changed') {
            if (window.PetRuntime && typeof window.PetRuntime.handleEvent === 'function') {
                window.PetRuntime.handleEvent(event);
            }
            return;
        }
    }

    // Shared event ids deduplicate WebSocket, SSE and direct voice-action delivery.
    const DESKTOP_EVENT_SEEN_MS = 60000;
    const DESKTOP_EVENT_SEEN_MAX = 512;
    const desktopEventSeen = new Map();

    function desktopEventAlreadyHandled(id) {
        if (typeof id !== 'string' || !id) return false;
        const now = Date.now();
        for (const [seenId, seenAt] of desktopEventSeen) {
            if (now - seenAt < DESKTOP_EVENT_SEEN_MS && desktopEventSeen.size < DESKTOP_EVENT_SEEN_MAX) break;
            desktopEventSeen.delete(seenId);
        }
        if (desktopEventSeen.has(id)) return true;
        desktopEventSeen.set(id, now);
        return false;
    }

    // MeshCore messages are conversations; otherwise the payload type picks the notice (unknown types are info).
    function notificationSoundEvent(payload) {
        if (payload.appId === 'meshcore') return 'notify.message';
        const type = String(payload.type || '').toLowerCase();
        if (type === 'error') return 'notify.error';
        if (type === 'warning' || type === 'warn') return 'notify.warning';
        if (type === 'success') return 'notify.success';
        return 'notify.info';
    }

    function showDesktopNotification(payload) {
        payload = payload || {};
        const policy = window.AuraDesktopNotificationCenter;
        const delivery = policy && typeof policy.delivery === 'function' ? policy.delivery(payload) : { toast: true, sound: true };
        pushNotificationRecord(payload);
        if (delivery.sound) desktopSound(notificationSoundEvent(payload));
        if (!delivery.toast) return;
        ringNotificationBell();
        return showDesktopToast(payload, payload.action);
    }

    function showDesktopToast(payload, action) {
        const container = document.getElementById('vd-toast-container');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className = 'vd-toast';
        const title = esc(payload.title || t('desktop.notification'));
        const message = esc(payload.message || '');
        toast.innerHTML = `<div><div class="vd-toast-title">${title}</div>${message ? `<div class="vd-toast-message">${message}</div>` : ''}</div><button class="vd-toast-close" type="button" aria-label="${esc(t('desktop.close'))}">✕</button>`;
        container.appendChild(toast);
        toast.querySelector('.vd-toast-close').addEventListener('click', () => removeToast(toast));
        if (action && typeof action.run === 'function') {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'vd-toast-action';
            button.textContent = action.label;
            toast.firstElementChild.appendChild(button);
            button.addEventListener('click', async () => {
                if (button.disabled) return;
                button.disabled = true;
                try { await action.run(); }
                catch (err) { showDesktopNotification({ type: 'error', message: err.message || t('desktop.action_unavailable') }); }
                finally { removeToast(toast); }
            });
        }
        const duration = Number(payload.duration) || 5500;
        toast.dataset.type = payload.type === 'error' ? 'error' : 'info';
        toast.style.setProperty('--vd-toast-life', duration + 'ms');
        // Keyboard and pointer interaction hold the toast until both leave it.
        let remaining = duration;
        let started = Date.now();
        const arm = () => {
            if (toast._toastRemoved || toast._toastTimer || toast.matches(':hover, :focus-within')) return;
            started = Date.now();
            toast._toastTimer = setTimeout(() => removeToast(toast), remaining);
        };
        const pause = () => {
            if (toast._toastTimer) {
                clearTimeout(toast._toastTimer);
                toast._toastTimer = null;
                remaining = Math.max(0, remaining - (Date.now() - started));
            }
            toast.classList.add('vd-toast-paused');
        };
        const resume = () => {
            if (toast._toastRemoved || toast.matches(':hover, :focus-within')) return;
            toast.classList.remove('vd-toast-paused');
            arm();
        };
        toast.addEventListener('mouseenter', pause);
        toast.addEventListener('focusin', pause);
        toast.addEventListener('mouseleave', resume);
        toast.addEventListener('focusout', () => queueMicrotask(resume));
        arm();
        return toast;
    }

    function removeToast(toast) {
        if (!toast || toast._toastRemoved) return;
        toast._toastRemoved = true;
        if (toast._toastTimer) clearTimeout(toast._toastTimer);
        if (animationsEnabled()) {
            toast.classList.add('vd-toast-closing');
            setTimeout(() => toast.remove(), 150);
        } else {
            toast.remove();
        }
    }

    function updateClock() {
        // "AM" or "PM" is a part of its own (with the space next to it): a phone taskbar has no room for it.
        const parts = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' }).formatToParts(new Date());
        const isPeriod = (part, i) => part.type === 'dayPeriod' || (!part.value.trim() && [parts[i - 1], parts[i + 1]].some(near => near && near.type === 'dayPeriod'));
        document.querySelectorAll('.vd-clock').forEach(clock => {
            const time = document.createElement('span');
            parts.forEach((part, i) => {
                const piece = time.appendChild(document.createElement('span'));
                if (isPeriod(part, i)) piece.className = 'vd-clock-period';
                piece.textContent = part.value;
            });
            clock.replaceChildren(time);
        });
    }

    function initDesktopFileHistory() {
        const history = window.AuraDesktopFileHistory;
        if (!history) return;
        let sessionActive = true;
        history.configure({ api, refresh: refreshDesktopAfterFileChange, notify: showDesktopNotification, isReadonly: desktopReadonly,
            isSessionActive: () => sessionActive,
            t: (key, _fallback, vars) => t(key, vars) });
        let toast = null, lastId = '';
        const updateToast = snapshot => {
            if (!snapshot.undoCount) {
                removeToast(toast);
                toast = null;
                lastId = '';
                return;
            }
            if (toast) {
                const button = toast.querySelector('.vd-toast-action');
                if (button) button.disabled = !snapshot.canUndo;
            }
            if (snapshot.busy || snapshot.undoId === lastId) return;
            lastId = snapshot.undoId;
            removeToast(toast);
            toast = null;
            if (!snapshot.canUndo) return;
            const undoId = snapshot.undoId;
            toast = showDesktopToast({ title: t('desktop.menu_undo'), message: snapshot.undoLabel, duration: 8000 }, {
                label: t('desktop.menu_undo'),
                run: () => history.snapshot().undoId === undoId ? history.undo() : false
            });
            if (toast) toast.dataset.fileUndo = undoId;
        };
        history.subscribe(updateToast);
        document.addEventListener('aurago:desktop-policy', () => updateToast(history.snapshot()));
        document.addEventListener('aurago:auth-ended', () => { sessionActive = false; history.clear(); });
    }

    function wireChrome() {
        window.addEventListener('keydown', handleWidgetDrawerEscapeKeydown, true);
        window.addEventListener('keyup', handleWidgetDrawerEscapeKeyup, true);
        $('vd-start-button').addEventListener('click', toggleStartMenu);
        $('vd-agent-button').addEventListener('click', () => openApp('agent-chat'));
        const liveSpeechButton = $('vd-live-speech-button');
        if (liveSpeechButton) liveSpeechButton.addEventListener('click', () => openApp('live-speech'));
        const widgetDrawerBtn = document.getElementById('vd-widget-drawer-btn');
        if (widgetDrawerBtn) widgetDrawerBtn.addEventListener('click', toggleWidgetDrawer);
        const showDesktopBtn = document.getElementById('vd-show-desktop-btn');
        if (showDesktopBtn) showDesktopBtn.addEventListener('click', toggleShowDesktop);

        // Hide shortcuts and widgets buttons on mobile (they make little sense on phones)
        updateTaskbarSystemButtonsForMobile();
        // Re-evaluate on rotation / major viewport changes
        window.addEventListener('resize', () => {
            if (window.useMobileDesktopMode) updateTaskbarSystemButtonsForMobile();
        }, { passive: true });
        let startSearchTimer = null;
        $('vd-start-search').addEventListener('input', (event) => {
            state.startQuery = event.target.value;
            clearTimeout(startSearchTimer);
            startSearchTimer = setTimeout(() => renderStartApps({ switching: true }), 150);
        });
        $('vd-start-menu').addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeStartMenu();
                const startButton = $('vd-start-button');
                if (startButton) startButton.focus();
                return;
            }
            if (event.target.closest('.vd-start-session')) return;
            if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
                const search = $('vd-start-search');
                if (search && document.activeElement !== search) search.focus();
                return;
            }
            if (event.target.closest('.vd-start-rail')) return; // the category rail handles its own arrows
            const items = [...$('vd-start-menu').querySelectorAll('.vd-start-item')];
            const activeCategory = $('vd-start-menu').querySelector('.vd-start-category[aria-selected="true"]');
            if (!items.length) {
                if (activeCategory && (event.key === 'ArrowLeft' || event.key === 'ArrowDown')) { event.preventDefault(); activeCategory.focus(); }
                return;
            }
            const idx = items.indexOf(document.activeElement);
            const firstTop = items[0].offsetTop;
            let columns = 1;
            while (columns < items.length && items[columns].offsetTop === firstTop) columns++;
            let next = -1;
            if (event.key === 'ArrowDown') next = idx < 0 ? 0 : Math.min(items.length - 1, idx + columns);
            else if (event.key === 'ArrowUp') next = idx < 0 ? items.length - 1 : Math.max(0, idx - columns);
            else if (event.key === 'ArrowRight' && columns > 1) next = idx < 0 ? 0 : Math.min(items.length - 1, idx + 1);
            else if (event.key === 'ArrowLeft') {
                // Leftmost column (or a single column) hands focus back to the active category.
                if (columns > 1 && idx > 0 && idx % columns !== 0) next = idx - 1;
                else if (activeCategory) { event.preventDefault(); activeCategory.focus(); return; }
                else return;
            }
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = items.length - 1;
            else return;
            event.preventDefault();
            items[next].focus();
        });
        renderStartButtonIcon();
        document.addEventListener('click', (event) => {
            if (!event.target.closest('.vd-context-menu')) closeContextMenu();
            if (!event.target.closest('.vd-window-menubar')) closeWindowMenu();
            const menu = $('vd-start-menu');
            // Protect every launcher (classic start button, Fruity dock orb, Fruity menubar brand) from
            // the outside-click closer. A target that a re-render detached was inside the menu too.
            if (!menu.hidden && event.target.isConnected && !menu.contains(event.target) && !event.target.closest('#vd-start-button, [data-fruity-dock-orb], .vd-global-brand')) {
                closeStartMenu();
            }
        });
        wireCompactTaskbar();
        const taskbarEl = document.querySelector('.vd-taskbar');
        if (taskbarEl) {
            taskbarEl.addEventListener('contextmenu', (event) => {
                if (event.target.closest('button, input, a, .vd-start-menu')) return;
                event.preventDefault();
                const overviewOpener = document.activeElement;
                showContextMenu(event.clientX, event.clientY, [
                    { id: 'window-overview', label: t('desktop.window_overview_title'), icon: 'grid', fallback: 'W', action: () => showWindowSwitcher(overviewOpener) },
                    { label: t('desktop.context_settings'), icon: 'settings', fallback: 'S', action: () => openApp('settings', { category: 'appearance' }) },
                    { separator: true },
                    { label: t('desktop.context_system_info'), icon: 'analytics', fallback: 'i', action: () => openApp('system-info') },
                    { label: t('desktop.context_log_viewer'), icon: 'monitor', fallback: 'l', action: () => openApp('log-viewer') }
                ]);
            });
        }
        $('vd-workspace').addEventListener('contextmenu', showDesktopContextMenu);
        $('vd-workspace').addEventListener('pointerdown', startDesktopSelectionDrag);
        $('vd-workspace').addEventListener('pointermove', updateDesktopSelectionDrag);
        $('vd-workspace').addEventListener('pointerup', finishDesktopSelectionDrag);
        $('vd-workspace').addEventListener('pointercancel', finishDesktopSelectionDrag);
        $('vd-workspace').addEventListener('click', event => {
            if (desktopSelectionSuppressClick) {
                desktopSelectionSuppressClick = false;
                event.preventDefault();
                return;
            }
            if (event.target === $('vd-workspace') || event.target === $('vd-icons')) selectDesktopIcon(null);
        });
        wireDesktopFileDrops();
        document.addEventListener('keydown', handleDesktopKeydown);
        document.addEventListener('keyup', handleDesktopKeyup);
        wireStartMenuSwipe();
        if (window.AuraSSE && typeof window.AuraSSE.on === 'function') {
            window.AuraSSE.on('virtual_desktop_event', handleDesktopEvent);
        }
        window.addEventListener('aurago:desktop-event', event => handleDesktopEvent(event.detail));
        ensureSDKFrameLifecycleObserver();
        window.addEventListener('message', handleSDKChannelHandshake);
    }

    function wireCompactTaskbar() {
        const more = document.getElementById('vd-taskbar-more');
        const overview = document.getElementById('vd-taskbar-window-overview');
        const panel = document.getElementById('vd-taskbar-overflow');
        if (!more || !overview || !panel) return;

        const compact = window.matchMedia('(max-width: 540px)');
        const isCompact = () => compact.matches && document.body?.dataset.shell !== 'dock';
        const close = (restoreFocus = false) => setCompactTaskbarOverflowOpen(false, restoreFocus);
        const sync = () => {
            const enabled = isCompact();
            more.hidden = !enabled;
            overview.hidden = !enabled;
            if (!enabled) close(false);
        };

        more.addEventListener('click', event => {
            if (panel.dataset.open === 'true') {
                close(false);
                return;
            }
            setCompactTaskbarOverflowOpen(true);
            panel.querySelector('button:not([disabled]), [role="button"]')?.focus({ preventScroll: true });
        });
        overview.addEventListener('click', event => {
            event.preventDefault();
            showWindowSwitcher(overview);
        });
        panel.addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target : null;
            const control = target?.closest('button, [role="button"]');
            if (!control || control.id === 'vd-widget-drawer-btn') return;
            queueMicrotask(() => {
                if (panel.dataset.open !== 'true') return;
                close(panel.contains(document.activeElement));
            });
        }, true);
        document.addEventListener('click', event => {
            if (panel.dataset.open !== 'true') return;
            const path = event.composedPath();
            if (path.includes(panel) || path.includes(more)
                || path.some(node => node instanceof Element && node.matches('#vd-widget-drawer, #vd-widget-drawer-backdrop'))) return;
            close(false);
        });
        compact.addEventListener?.('change', sync);
        window.addEventListener('resize', sync, { passive: true });
        window.addEventListener('aurago:desktop-settings', sync);
        sync();
    }

    function setCompactTaskbarOverflowOpen(open, restoreFocus = false) {
        const panel = document.getElementById('vd-taskbar-overflow');
        const more = document.getElementById('vd-taskbar-more');
        if (!panel || !more) return;
        const wasOpen = panel.dataset.open === 'true';
        panel.dataset.open = open ? 'true' : 'false';
        more.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (restoreFocus && !more.hidden) more.focus();
        if (wasOpen !== open) reportShellMenus();
    }

    function toggleWidgetDrawer() {
        const drawer = document.getElementById('vd-widget-drawer');
        const backdrop = document.getElementById('vd-widget-drawer-backdrop');
        if (!drawer || !backdrop) return;
        if (drawer.classList.contains('open')) {
            desktopSound('menu.close');
            closeWidgetDrawer();
            return;
        }

        desktopSound('menu.open');
        drawer.classList.add('open');
        drawer.removeAttribute('inert');
        drawer.setAttribute('aria-hidden', 'false');
        backdrop.hidden = false;
        const drawerBtn = document.getElementById('vd-widget-drawer-btn');
        if (drawerBtn) drawerBtn.setAttribute('aria-expanded', 'true');
        reportShellMenus();
        window.requestAnimationFrame(() => backdrop.classList.add('active'));

        if (!drawer.dataset.controlsWired) {
            drawer.dataset.controlsWired = 'true';
            backdrop.addEventListener('click', closeWidgetDrawer);
            const closeBtn = document.getElementById('vd-widget-drawer-close');
            if (closeBtn) closeBtn.addEventListener('click', closeWidgetDrawer);
        }

        renderWidgetDrawerContent(drawer);
    }

    function closeWidgetDrawer() {
        const drawer = document.getElementById('vd-widget-drawer');
        const backdrop = document.getElementById('vd-widget-drawer-backdrop');
        if (!drawer || !backdrop || !drawer.classList.contains('open')) return false;
        const drawerBtn = document.getElementById('vd-widget-drawer-btn');
        drawer.classList.remove('open');
        backdrop.classList.remove('active');
        if (drawerBtn) {
            drawerBtn.setAttribute('aria-expanded', 'false');
            if (drawerBtn.getClientRects().length) drawerBtn.focus({ preventScroll: true });
        }
        drawer.setAttribute('inert', '');
        drawer.setAttribute('aria-hidden', 'true');
        window.setTimeout(() => {
            if (!drawer.classList.contains('open')) backdrop.hidden = true;
        }, 220);
        reportShellMenus();
        return true;
    }

    let shellEscapeOwner = '';

    function handleWidgetDrawerEscapeKeydown(event) {
        if (event.key !== 'Escape') return;
        if (shellEscapeOwner) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        const drawer = document.getElementById('vd-widget-drawer');
        const panel = document.getElementById('vd-taskbar-overflow');
        if (event.defaultPrevented) return;
        if (drawer?.classList.contains('open')) shellEscapeOwner = 'widget-drawer';
        else if (panel?.dataset.open === 'true') shellEscapeOwner = 'taskbar-overflow';
        else return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (shellEscapeOwner === 'widget-drawer') toggleWidgetDrawer();
        else setCompactTaskbarOverflowOpen(false, true);
    }

    function handleWidgetDrawerEscapeKeyup(event) {
        if (event.key !== 'Escape' || !shellEscapeOwner) return;
        shellEscapeOwner = '';
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    window.addEventListener('blur', () => { shellEscapeOwner = ''; });

    function wireStartMenuSwipe() {
        const menu = $('vd-start-menu');
        if (!menu) return;
        let swipe = null;
        menu.addEventListener('pointerdown', event => {
            if (!isCompactViewport() || !isTouchLikePointer(event) || event.button !== 0) return;
            if (event.target.closest('input, button, a')) return;
            swipe = { pointerId: event.pointerId, y: event.clientY };
            menu.setPointerCapture(event.pointerId);
        });
        menu.addEventListener('pointerup', event => {
            if (!swipe || swipe.pointerId !== event.pointerId) return;
            const dy = event.clientY - swipe.y;
            if (menu.hasPointerCapture && menu.hasPointerCapture(event.pointerId)) {
                menu.releasePointerCapture(event.pointerId);
            }
            swipe = null;
            if (dy > 60) closeStartMenu();
        });
        menu.addEventListener('pointercancel', event => {
            if (swipe && swipe.pointerId === event.pointerId) {
                swipe = null;
                if (menu.hasPointerCapture && menu.hasPointerCapture(event.pointerId)) {
                    menu.releasePointerCapture(event.pointerId);
                }
            }
        });
    }

    function showWindowSwitcher(opener) {
        windowSwitcherHold = null;
        return openDesktopWindowOverview({ mode: 'switcher', opener });
    }

    // Desktop icon shortcuts act only while the keyboard belongs to
    // the desktop: a focused icon, or the page body after the last press landed on the desktop.
    // A press inside a window or other shell surface keeps them off the icon even when the
    // pressed element cannot hold focus and the keys arrive at the page body.
    let desktopKeyboardOnSurface = true;

    function trackDesktopKeyboardScope(event) {
        const target = event.target instanceof Element ? event.target : null;
        const workspace = $('vd-workspace');
        desktopKeyboardOnSurface = !!(target && workspace && workspace.contains(target)
            && !target.closest('.vd-window, .vd-widget, .vd-start-menu, .vd-taskbar, .vd-sip-phone-gadget'));
    }

    function desktopIconKeysAllowed(event) {
        if (event.defaultPrevented) return false;
        const target = event.target;
        const icons = $('vd-icons');
        if (icons && target instanceof Node && icons.contains(target)) return true;
        const onPage = !target || target === document.body || target === document.documentElement;
        return onPage && desktopKeyboardOnSurface;
    }

    document.addEventListener('pointerdown', trackDesktopKeyboardScope, true);

    // An Escape press that the shell used belongs to it as a whole: repeats and keyup do not go to the active app either.
    let escapeUsedByShell = false;
    const shellActivationKeys = new Set();

    function handleDesktopKeydown(event) {
        if (event.key === 'Enter' || event.key === ' ') {
            if (!event.repeat) shellActivationKeys.delete(event.key);
            if (isTitlebarControl(event.target)) {
                shellActivationKeys.add(event.key);
            }
            // A native click can remove its button before repeats and keyup.
            if (shellActivationKeys.has(event.key) && !event.ctrlKey && !event.altKey && !event.metaKey) return;
        }
        if (event.key === 'Escape') {
            if (event.repeat && escapeUsedByShell) return;
            escapeUsedByShell = true;
        }
        if (event.defaultPrevented || hasOtherDesktopModal()) return;
        if (handleWindowSwitcherKeydown(event)) return;
        if (window.AuraDesktopWindowOverview?.isOpen()) return;
        if (handleWindowMenuShortcut(event)) return;
        if (handleDesktopMediaKeydown(event)) return;
        if (handleSpaceShortcut(event)) return;
        if (handleSpacesOverviewShortcut(event)) return;
        if (handleWindowSnapShortcut(event)) return;
        if (isEditableTarget(event.target)) return;
        if ((event.ctrlKey || event.metaKey) && !event.altKey && desktopIconKeysAllowed(event)) {
            const key = event.key.toLowerCase();
            if (key === 'z' || key === 'y') {
                event.preventDefault();
                const history = window.AuraDesktopFileHistory;
                if (key === 'y' || event.shiftKey) history?.redo();
                else history?.undo();
                return;
            }
        }
        if (event.key === 'Escape') {
            if (closeTopShellLayer()) return;
            escapeUsedByShell = false;
        }
        if (relayGeneratedFrameKeyboardEvent(event)) return;
        if (event.ctrlKey && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            openSpotlight();
            return;
        }
        if (event.key === 'F1') {
            event.preventDefault();
            showShortcutsHelp();
            return;
        }
        if (event.ctrlKey && event.code === 'Space') {
            event.preventDefault();
            $('vd-start-button').click();
            return;
        }
        if (event.altKey && event.key === 'F4') {
            event.preventDefault();
            if (state.activeWindowId) closeWindow(state.activeWindowId);
            return;
        }
        if ((event.ctrlKey || event.metaKey) && event.altKey && event.key === 'w') {
            event.preventDefault();
            beginWindowSwitcherHold(false);
            return;
        }
        if (event.key === 'F11') {
            event.preventDefault();
            if (state.activeWindowId) toggleMaximizeWindow(state.activeWindowId);
            return;
        }
        if ((event.key === 'Enter' || event.key === 'Delete' || event.key === 'F2') && !desktopIconKeysAllowed(event)) return;
        switch (event.key) {
        case 'Enter': {
            const focusedIcon = event.target instanceof Element ? event.target.closest('.vd-icon') : null;
            const icon = focusedIcon || selectedDesktopIcon();
            if (focusedIcon) {
                event.preventDefault();
                selectDesktopIcon(focusedIcon);
            }
            if (icon) activateDesktopItem(icon);
            return;
        }
        case 'Delete': {
            const paths = desktopBatchPaths();
            if (paths.length) {
                event.preventDefault();
                deleteDesktopPaths(paths);
            }
            return;
        }
        case 'F2': {
            const icon = selectedFileDirectoryIcon();
            if (icon) {
                event.preventDefault();
                renamePath(icon.dataset.path);
            }
            return;
        }
        }
    }

    function handleDesktopKeyup(event) {
        if (handleWindowSwitcherKeyup(event)) return;
        if (shellActivationKeys.delete(event.key)) return;
        if (event.key === 'Escape' && escapeUsedByShell) { escapeUsedByShell = false; return; }
        relayGeneratedFrameKeyboardEvent(event);
    }

    function relayGeneratedFrameKeyboardEvent(event) {
        if (!event || event.defaultPrevented || isEditableTarget(event.target)) return false;
        if (event.ctrlKey || event.metaKey || event.altKey) return false;
        const frame = state.activeWindowId
            ? document.querySelector(`.vd-generated-frame[data-window-id="${cssSel(state.activeWindowId)}"]`)
            : null;
        if (!frame || !frame.contentWindow) return false;
        const client = sdkFrameClients.get(frame);
        if (!isCurrentSDKClient(client)) return false;
        try {
            client.port.postMessage({
                type: 'aurago.desktop.key-event',
                eventType: event.type === 'keyup' ? 'keyup' : 'keydown',
                key: event.key,
                code: event.code,
                location: event.location || 0,
                repeat: !!event.repeat,
                ctrlKey: !!event.ctrlKey,
                shiftKey: !!event.shiftKey,
                altKey: !!event.altKey,
                metaKey: !!event.metaKey
            });
        } catch (_) {
            return false;
        }
        if (event.cancelable && (event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar' || String(event.key || '').indexOf('Arrow') === 0)) {
            event.preventDefault();
        }
        return true;
    }

    function selectedDesktopIcon() {
        if (state.selectedIconId) {
            const active = document.querySelector(`.vd-icon[data-id="${cssSel(state.selectedIconId)}"]`);
            if (active && active.classList.contains('selected')) return active;
        }
        const icons = selectedDesktopIcons();
        return icons.length ? icons[0] : null;
    }

    function selectedFileDirectoryIcon() {
        const icon = selectedDesktopIcon();
        if (!icon || !icon.dataset.path) return null;
        return icon.dataset.kind === 'file' || icon.dataset.kind === 'directory' ? icon : null;
    }

    async function init() {
        if (state._initialized) return;
        state._initialized = true;
        const perfOn = typeof location !== 'undefined' && /(?:\?|&)vd_perf=1(?:&|$)/.test(location.search || '');
        const mark = (name) => {
            if (!perfOn || !window.performance || typeof performance.mark !== 'function') return;
            try { performance.mark('vd:' + name); } catch (_) { /* ignore */ }
        };
        mark('init-start');
        initDesktopFileHistory();
        initDesktopSessionActions();
        initDesktopWorkspaceSettings();
        ['vd-icons', 'vd-widgets', 'vd-window-layer', 'vd-taskbar-apps', 'vd-start-apps', 'vd-start-menu', 'vd-start-search', 'vd-ws-state', 'vd-clock', 'vd-workspace', 'vd-disabled'].forEach(id => { els[id] = $(id); });
        ensureDesktopRadialMenuAnchor();
        bindViewportMetrics();
        wireChrome();
        wireShellChromeControls();
        document.addEventListener('focusin', ensureFocusedControlVisible);
        updateClock();
        state._clockTimer = setInterval(updateClock, 15000);
        window.addEventListener('beforeunload', cleanupDesktopShellRuntime);
        window.addEventListener('pagehide', () => {
            if (state._initialAppOpened) persistSessionSnapshot(true);
        });
        // Load icon manifests and bootstrap state in parallel, then render once.
        mark('parallel-fetch-start');
        await Promise.all([
            loadIconManifest().catch(() => null),
            (window.AuraDesktopNotificationCenter && typeof window.AuraDesktopNotificationCenter.init === 'function'
                ? window.AuraDesktopNotificationCenter.init().catch(() => null)
                : Promise.resolve()),
            (async () => {
                if (bootstrapReloadPromise) return bootstrapReloadPromise;
                bootstrapReloadPromise = fetchBootstrapState()
                    .finally(() => { bootstrapReloadPromise = null; });
                return bootstrapReloadPromise;
            })()
        ]);
        mark('parallel-fetch-done');
        renderDesktop();
        desktopWorkspaceUIReady = true;
        initSpacesRuntime();
        openDesktopFullscreenOnStartup();
        initSpacesOverviewRuntime();
        initTaskbarThumbnailsRuntime();
        initWindowOverviewRuntime();
        initDesktopMediaKeysRuntime();
        initSIPPhoneShellRuntime();
        if (window.SipPhoneGadget && typeof window.SipPhoneGadget.init === 'function') window.SipPhoneGadget.init();
        refreshPetRuntime();
        mark('first-render');
        await restoreDesktopSession();
        openInitialDesktopApp();
        desktopSound('session.start');
        if (state.bootstrap && state.bootstrap.enabled) connectWS();
        if (window.PetRuntime && typeof window.PetRuntime.init === 'function') {
            window.PetRuntime.init();
        }
        if (perfOn && window.performance && typeof performance.measure === 'function') {
            try {
                performance.measure('vd:boot', 'vd:init-start', 'vd:first-render');
                const m = performance.getEntriesByName('vd:boot').pop();
                console.info('[VD perf] boot ms=', m && Math.round(m.duration));
            } catch (_) { /* ignore */ }
        }
    }

    ensureDesktopRadialMenuAnchor();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
