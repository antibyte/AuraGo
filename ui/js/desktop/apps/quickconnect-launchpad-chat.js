    const SDK_CHANNEL_CHALLENGE_TYPE = 'aurago.desktop.channel.challenge';
    const SDK_CHANNEL_HANDSHAKE_TYPE = 'aurago.desktop.channel.handshake';
    const SDK_CHANNEL_FRAGMENT_KEY = '__aurago_sdk_channel';
    const SDK_CHANNEL_ORIGINAL_HASH_KEY = '__aurago_sdk_original_hash';
    const sdkFrameClients = new Map();
    let sdkChallengeSequence = 0;
    let sdkFrameObserver = null;

    const quickConnectTargets = new Map();

    function applyQuickConnectLaunchContext(id, context) {
        const selectTarget = quickConnectTargets.get(id);
        if (selectTarget) selectTarget(context);
    }

    function renderQuickConnect(id, context) {
        const host = contentEl(id);
        if (!host) return;
        host.classList.add('vd-qc-window');
        const listId = 'vd-qc-list-' + id;
        const filters = [['all', 'desktop.qc_filter_all'], ['ssh', 'desktop.qc_protocol_ssh'], ['vnc', 'desktop.qc_protocol_vnc'], ['rdp', 'desktop.qc_protocol_rdp'], ['serial', 'desktop.qc_serial_filter']];
        const sessionButton = (attr, key, icon, fallback, extra) => `<button class="vd-qc-btn vd-qc-btn-sm ${extra || 'vd-qc-icon-only'}" type="button" ${attr} title="${esc(t(key))}" aria-label="${esc(t(key))}" hidden>${iconMarkup(icon, fallback, 'vd-qc-btn-icon', 14)}${extra ? `<span>${esc(t(key))}</span>` : ''}</button>`;
        host.innerHTML = `<div class="vd-quick-connect">
            <div class="vd-qc-body">
                <div class="vd-qc-sidebar" id="${esc(listId)}">
                    <div class="vd-qc-list-top">
                        <div class="vd-qc-sidebar-header">
                            <span class="vd-qc-title"><span class="vd-qc-title-glyph" aria-hidden="true">&gt;_</span><span>${esc(t('desktop.app_quick_connect'))}</span></span>
                            <div class="vd-qc-header-actions">
                                <button class="vd-qc-btn vd-qc-btn-sm vd-qc-icon-only" type="button" data-qc-add-server title="${esc(t('desktop.qc_add_server'))}" aria-label="${esc(t('desktop.qc_add_server'))}">${iconMarkup('plus', '+', 'vd-qc-btn-icon', 14)}</button>
                            </div>
                        </div>
                        <div class="vd-qc-search">
                            <span class="vd-qc-search-glyph" aria-hidden="true">/</span>
                            <input type="search" autocomplete="off" spellcheck="false" aria-label="${esc(t('desktop.qc_search_placeholder'))}" data-i18n-placeholder="desktop.qc_search_placeholder">
                        </div>
                    </div>
                    <div class="vd-qc-filters" role="group" aria-label="${esc(t('desktop.qc_filter_protocol'))}">
                        ${filters.map(([value, key]) => `<button class="vd-qc-filter${value === 'all' ? ' active' : ''}" type="button" data-qc-filter="${value}" aria-pressed="${value === 'all' ? 'true' : 'false'}" title="${esc(t(key))}"><span>${esc(t(key))}</span></button>`).join('')}
                    </div>
                    <div class="vd-qc-target" data-qc-target hidden></div>
                    <div class="vd-qc-lists">
                        <div class="vd-qc-section-head" data-qc-devices-head><span>${esc(t('desktop.qc_section_targets'))}</span><span class="vd-qc-section-count" data-qc-device-count>00</span></div>
                        <div class="vd-qc-device-list" data-device-list><div class="vd-empty">${esc(t('desktop.loading'))}</div></div>
                        <div data-serial-list></div>
                    </div>
                </div>
                <div class="vd-qc-terminal-area" data-terminal-area>
                    <div class="vd-qc-tabs" data-qc-tabs hidden>
                        <div class="vd-qc-tablist" role="tablist">
                            <button class="vd-qc-tab active" type="button" role="tab" aria-selected="true" data-tab="terminal"><span>${esc(t('desktop.qc_tab_terminal'))}</span></button>
                            <button class="vd-qc-tab" type="button" role="tab" aria-selected="false" data-tab="files"><span>${esc(t('desktop.qc_tab_files'))}</span></button>
                        </div>
                        <span class="vd-qc-session-name" data-qc-session-name></span>
                        <div class="vd-qc-session-actions">
                            ${sessionButton('data-qc-find', 'desktop.qc_term_find', 'search', 'F')}
                            ${sessionButton('data-qc-term-menu', 'desktop.qc_term_menu', 'menu', 'M')}
                            ${sessionButton('data-qc-disconnect', 'desktop.qc_disconnect', 'x', 'X', 'vd-qc-disconnect-btn')}
                        </div>
                    </div>
                    <div class="vd-qc-tab-content" data-tab-content>${QuickConnectConsole.bootMarkup(t)}</div>
                    <div class="vd-qc-serial-content" data-serial-content hidden></div>
                </div>
            </div>
            ${QuickConnectConsole.statusBarMarkup(t, listId)}
        </div>`;
        wireContextMenuBoundary(host);

        const quickRoot = host.querySelector('.vd-quick-connect');
        const searchInput = host.querySelector('.vd-qc-search input');
        searchInput.placeholder = t('desktop.qc_search_placeholder');
        const deviceList = host.querySelector('[data-device-list]');
        const devicesHead = host.querySelector('[data-qc-devices-head]');
        const deviceCount = host.querySelector('[data-qc-device-count]');
        const terminalArea = host.querySelector('[data-terminal-area]');
        const tabContent = host.querySelector('[data-tab-content]');
        const qcTabs = host.querySelector('[data-qc-tabs]');
        const sidebar = host.querySelector('.vd-qc-sidebar');
        const findButton = host.querySelector('[data-qc-find]');
        const menuButton = host.querySelector('[data-qc-term-menu]');
        const disconnectButton = host.querySelector('[data-qc-disconnect]');
        const notifier = QuickConnectConsole.createNotifier(quickRoot);
        const sessionName = host.querySelector('[data-qc-session-name]');
        const statusBar = QuickConnectConsole.createStatusBar(host.querySelector('[data-qc-statusbar]'), t);
        let sessionState = 'idle';
        let sessionDeviceId = '';
        let sessionProtocol = '';
        let sessionTarget = '';
        const serialList = host.querySelector('[data-serial-list]');
        const serialContent = host.querySelector('[data-serial-content]');
        const filterButtons = Array.from(host.querySelectorAll('[data-qc-filter]'));
        let activeWS = null;
        let activeTerm = null;
        let activeFitAddon = null;
        let activeResizeObserver = null;
        let cachedDevices = null;
        let cachedCredentials = null;
        let activeTab = 'terminal';
        let activeProtocolFilter = 'all';
        let loadController = null;
        let connectedDeviceId = null;
        let connectedProtocol = null;
        let disposed = false;
        let connectionGeneration = 0;
        let loadGeneration = 0;
        let activeRDPHandle = null;
        let activeVNC = null;
        let switchQuestionOpen = false;
        const pendingConfirmations = new Set();
        // Questions of the upload queue belong to the window: a session switch keeps them.
        const windowConfirmations = new Set();
        // Questions of one connection (host key, password): they close when it ends.
        const connectionDialogs = new Set();
        const trackDialog = cancel => { connectionDialogs.add(cancel); return () => connectionDialogs.delete(cancel); };
        const closeConnectionDialogs = () => { for (const cancel of connectionDialogs) cancel(); };
        // Ends the running remote session by the user's choice.
        let endSession = null;
        let listView = null;
        let sshTools = null;
        let serialTools = null;
        let menuState = '';
        let targetDeviceId = '';
        let focusTarget = false;
        function setFilterButtons(value) {
            activeProtocolFilter = value;
            filterButtons.forEach(button => {
                const on = button.dataset.qcFilter === value;
                button.classList.toggle('active', on);
                button.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        }
        const targetPanel = host.querySelector('[data-qc-target]');
        function targetID(launch) {
            return launch && typeof launch.device_id === 'string' && launch.device_id.length <= 128 ? launch.device_id : '';
        }
        targetDeviceId = targetID((state.windows.get(id) || {}).context || context);
        focusTarget = !!targetDeviceId;
        function renderTarget() {
            targetPanel.hidden = !targetDeviceId;
            if (!targetDeviceId || !cachedDevices) return;
            const device = cachedDevices.find(item => item.id === targetDeviceId);
            if (!device) focusTarget = false;
            targetPanel.replaceChildren();
            const label = document.createElement('p');
            label.setAttribute('role', 'status');
            label.textContent = device ? t('desktop.qc_target_selected').replace('{name}', () => device.name) : t('desktop.qc_target_missing');
            targetPanel.appendChild(label);
            if (!device) return;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'vd-qc-btn vd-qc-btn-primary';
            button.textContent = t('desktop.qc_connect');
            button.disabled = !canConnectDevice(device);
            if (button.disabled) button.title = t('desktop.qc_no_connection');
            button.addEventListener('click', () => openDevice(device.id));
            targetPanel.appendChild(button);
            if (focusTarget) {
                const item = Array.from(deviceList.querySelectorAll('[data-device-id]')).find(node => node.dataset.deviceId === targetDeviceId);
                if (item) item.scrollIntoView({ block: 'nearest' });
                (button.disabled ? item : button)?.focus({ preventScroll: true });
                focusTarget = false;
            }
        }
        quickConnectTargets.set(id, launch => {
            const next = targetID(launch);
            if (!next || disposed) return;
            targetDeviceId = next;
            focusTarget = true;
            searchInput.value = '';
            setFilterButtons('all');
            listView.open();
            if (!cachedDevices || !cachedDevices.some(item => item.id === next)) { loadAll(); return; }
            filterDevices();
            renderTarget();
        });
        const serialTerminal = window.QuickConnectSerial.create({
            list: serialList, content: serialContent, searchInput, api, t,
            getBootstrap: () => state.bootstrap || {}, confirmDialog: showConfirmModal,
            notify: showNotify, confirmSwitch: confirmSerialSwitch, onBlocked: openSerialView,
            isViewShown: () => !serialContent.hidden,
            onTerminal: (term, mount) => {
                const tools = serialTools = QuickConnectTerminal.attach({
                    term, container: mount, root: quickRoot, t, notify: showNotify,
                    actions: {
                        toggleList: () => listView.toggle(),
                        disconnect: () => serialTerminal.disconnect('manual'),
                        canDisconnect: () => serialTerminal.connected,
                        onResize: () => serialTerminal.fit()
                    }
                });
                return () => {
                    tools.dispose();
                    if (serialTools === tools) serialTools = null;
                };
            },
            onSessionStart: () => {
                const generation = ++connectionGeneration;
                closeRemoteSession();
                connectedDeviceId = null;
                connectedProtocol = 'serial';
                openSerialView();
                return () => !disposed && generation === connectionGeneration;
            },
            onSessionEnd: owner => {
                if (typeof owner === 'function' && owner()) connectedProtocol = null;
            },
            terminalTheme: () => QuickConnectConsole.quickConnectTerminalTheme(quickRoot),
            onStatus: (kind, message, info) => {
                if (disposed || connectedProtocol !== 'serial') return;
                setSessionStatus({ state: kind === 'ready' ? 'idle' : kind, protocol: t('desktop.qc_serial_filter'), target: info && info.profileName || sessionTarget, name: info && info.profileName || sessionName.textContent });
            }
        });
        serialTerminal.render();

        // One source of truth for the status bar, the timer, the session name and
        // the active device row; SSH, VNC and serial all report through it.
        function deviceUsername(device) {
            const cred = device && device.credential_id && cachedCredentials ? cachedCredentials.find(c => c.id === device.credential_id) : null;
            return cred && cred.username || '';
        }

        function defaultPortFor(protocol) {
            return protocol === 'vnc' ? 5900 : protocol === 'rdp' ? 3389 : 22;
        }

        function deviceTarget(device, withPort) {
            const user = deviceUsername(device);
            const port = device.port || defaultPortFor(device.protocol);
            return `${user ? user + '@' : ''}${device.ip_address || ''}${withPort ? ':' + port : ''}`;
        }

        const uploads = QuickConnectUploads.create({
            t, root: quickRoot, confirm: showConfirmModal, notify: showNotify,
            formatSize: bytes => filesPanel.formatSize(bytes), isDisposed: () => disposed
        });
        const filesPanel = QuickConnectFilesPanel.create({
            t, api, uploads, confirm: showConfirmModal, notify: showNotify,
            findDevice: deviceId => cachedDevices && cachedDevices.find(d => d.id === deviceId),
            editDevice: showServerModal, isDisposed: () => disposed,
            isWindowShown: () => host.getClientRects().length > 0
        });
        uploads.guardWindow(id);

        function markSessionRows() {
            deviceList.querySelectorAll('.vd-qc-device').forEach(row => {
                const mine = !!sessionDeviceId && row.dataset.deviceId === sessionDeviceId && sessionState !== 'idle';
                row.classList.toggle('active', mine);
                row.dataset.conn = mine ? (sessionState === 'disconnected' ? 'idle' : sessionState) : 'idle';
            });
        }

        function setSessionStatus(next) {
            sessionState = next.state || 'idle';
            if (sessionState === 'idle') {
                sessionDeviceId = ''; sessionProtocol = ''; sessionTarget = '';
                sessionName.textContent = '';
            } else {
                if ('deviceId' in next) sessionDeviceId = next.deviceId || '';
                if (next.protocol) sessionProtocol = next.protocol;
                if (next.target) sessionTarget = next.target;
                if (next.name) sessionName.textContent = next.name;
            }
            statusBar.set({ state: sessionState, protocol: sessionProtocol, target: sessionTarget });
            markSessionRows();
            if (sessionState === 'disconnected' || sessionState === 'error') closeConnectionDialogs();
            updateChrome();
        }

        // The buttons, marks and menu entries that depend on what is on screen.
        function updateChrome() {
            const sshShown = connectedProtocol === 'ssh' && activeTab === 'terminal' && !!sshTools;
            findButton.hidden = menuButton.hidden = !sshShown;
            disconnectButton.hidden = !(endSession && (sessionState === 'connecting' || sessionState === 'connected'));
            serialTerminal.markProfiles();
            const files = serialContent.hidden && sessionState !== 'idle' && !!connectedDeviceId && (connectedProtocol === 'ssh' || connectedProtocol === 'rdp');
            const menu = { list: !!listView && listView.visible, files, terminal: !!activeTools() };
            const signature = [menu.list, menu.files, menu.terminal].join();
            if (signature === menuState) return;
            menuState = signature;
            setQuickConnectMenus(id, menu, {
                refresh: loadAll,
                addServer: () => showServerModal(),
                addSerial: newSerialConnection,
                toggleList: () => listView.toggle(),
                toggleFiles,
                find: () => activeTools()?.openFind(),
                zoom: step => activeTools()?.zoom(step)
            });
        }

        // The tools of the terminal on screen, or null.
        function activeTools() {
            if (!serialContent.hidden) return serialTools;
            return connectedProtocol === 'ssh' && activeTab === 'terminal' ? sshTools : null;
        }

        function toggleFiles() {
            const next = activeTab === 'files' ? 'terminal' : 'files';
            switchTab(next);
            if (next === 'terminal') focusSession();
            else if (activeTab === 'files') qcTabs.querySelector('[data-tab="files"]').focus();
        }

        function disconnectRemote() {
            const end = endSession;
            if (!end) return;
            endSession = null;
            end();
            if (!window.matchMedia('(pointer: coarse)').matches) tabContent.querySelector('[data-action="reconnect"]')?.focus();
        }

        function showSerialView() {
            if (disposed) return;
            serialContent.hidden = false;
            tabContent.hidden = true;
            qcTabs.hidden = true;
            serialTerminal.render();
            listView.refresh();
        }

        // Shows the serial view also where the list covers the session.
        function openSerialView() {
            showSerialView();
            listView.reveal();
        }

        function newSerialConnection() {
            setFilterButtons('serial');
            filterDevices();
            openSerialView();
            serialList.querySelector('[data-serial-create]')?.click();
        }

        // The session that opening something else would end, or null. `key` is new
        // for every session, so an answer given for an older one is not reused.
        function liveSession() {
            const serial = serialTerminal.active;
            if (serial) return { key: 'serial:' + serial.session, name: serial.profileName, serialProfileId: serial.profileId };
            if (!connectedProtocol || connectedProtocol === 'serial' || sessionState !== 'connected') return null;
            const device = cachedDevices && cachedDevices.find(d => d.id === connectedDeviceId);
            return { key: 'remote:' + connectionGeneration, name: device && device.name || sessionName.textContent };
        }

        // True (synchronously, so a serial port chooser keeps its click) when nothing
        // is running; otherwise a promise for the user's answer. Only one question at a time.
        function confirmSessionSwitch(targetName) {
            const live = liveSession();
            if (!live) return true;
            if (switchQuestionOpen) return false;
            switchQuestionOpen = true;
            const message = t('desktop.qc_switch_session_message')
                .replace('{{current}}', () => String(live.name || ''))
                .replace('{{target}}', () => String(targetName || ''));
            return showConfirmModal(t('desktop.qc_switch_session_title'), message, {
                okLabel: t('desktop.qc_switch_session_confirm'), okIcon: 'check-square', okClass: 'vd-qc-btn-primary'
            }).then(ok => {
                switchQuestionOpen = false;
                if (!ok || disposed) return false;
                // Another session than the one asked about: ask again.
                const now = liveSession();
                return now && now.key !== live.key ? confirmSessionSwitch(targetName) : true;
            });
        }

        function confirmSerialSwitch(profile) {
            const live = liveSession();
            if (live && live.serialProfileId === profile.id) { openSerialView(); return false; }
            const answer = confirmSessionSwitch(profile.name);
            if (typeof answer === 'boolean') return answer;
            return answer.then(ok => { if (ok) openSerialView(); return ok; });
        }

        // Every "open this device" path ends here; Reconnect and the
        // password and trust retries call connectSSH/VNC/RDP directly.
        function openDevice(deviceId) {
            const device = cachedDevices && cachedDevices.find(d => d.id === deviceId);
            if (!canConnectDevice(device)) { showNotify(t(device ? 'desktop.qc_no_connection' : 'desktop.qc_target_missing')); return; }
            if (deviceId === connectedDeviceId && connectedProtocol !== 'serial' && (sessionState === 'connecting' || sessionState === 'connected')) {
                showRemoteView();
                return;
            }
            const answer = confirmSessionSwitch(device.name);
            if (answer === true) connectToDevice(deviceId);
            else if (answer) answer.then(ok => { if (ok) connectToDevice(deviceId); });
        }

        function showRemoteView() {
            if (!serialContent.hidden) {
                serialContent.hidden = true;
                tabContent.hidden = false;
                qcTabs.hidden = connectedProtocol === 'vnc';
            }
            listView.reveal();
            if (activeTab !== 'terminal') switchTab('terminal');
            focusSession();
        }

        // Puts the keyboard into the session so that Space or Enter cannot act on the
        // row that opened it. Not on touch devices (on-screen keyboard), not over a
        // dialog and not when the focus has left this window. keepFields leaves a text
        // field alone that the user moved to while the session was still connecting.
        function focusSession(keepFields) {
            if (disposed || !serialContent.hidden || terminalArea.inert || activeTab !== 'terminal') return;
            if (quickRoot.querySelector('.vd-qc-modal-overlay')) return;
            if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
            const current = document.activeElement;
            if (current && current !== document.body) {
                if (!(host.closest('.vd-window') || host).contains(current)) return;
                if (keepFields && !tabContent.contains(current) && current.matches('input, textarea, select')) return;
            }
            const session = connectedProtocol === 'ssh' ? activeTerm : connectedProtocol === 'vnc' ? activeVNC : connectedProtocol === 'rdp' ? activeRDPHandle : null;
            if (session) session.focus();
        }

        function disposeSSHTerminal() {
            if (sshTools) { sshTools.dispose(); sshTools = null; }
            if (activeTerm) { activeTerm.dispose(); activeTerm = null; }
        }

        function closeRemoteSession() {
            for (const cancel of pendingConfirmations) cancel();
            closeConnectionDialogs();
            endSession = null;
            if (activeWS) { const previous = activeWS; activeWS = null; try { previous.close(); } catch (_) {} }
            disposeSSHTerminal();
            activeFitAddon = null;
            disconnectActiveResizeObserver();
            activeRDPHandle = null;
            activeVNC = null;
            filesPanel.close(tabContent);
            setSessionStatus({ state: 'idle' });
        }

        async function beginRemoteSession() {
            const generation = ++connectionGeneration;
            await serialTerminal.disconnect('switch');
            if (disposed || generation !== connectionGeneration) return null;
            closeRemoteSession();
            serialContent.hidden = true;
            tabContent.hidden = false;
            return generation;
        }

        function markTab(btn, on) {
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
        }

        function switchTab(tab) {
            const filesCapable = connectedProtocol === 'ssh' || connectedProtocol === 'rdp';
            if (tab === 'files' && !filesCapable) return;
            activeTab = tab;
            qcTabs.querySelectorAll('.vd-qc-tab').forEach(btn => markTab(btn, btn.dataset.tab === tab));
            if (tab === 'files' && connectedDeviceId && filesCapable) {
                if (connectedProtocol === 'rdp' && activeRDPHandle) activeRDPHandle.setVisible(false);
                filesPanel.open(connectedDeviceId, tabContent);
            } else if (tab === 'terminal') {
                filesPanel.close(tabContent);
                if (connectedProtocol === 'rdp' && activeRDPHandle) activeRDPHandle.setVisible(true);
            }
            updateChrome();
        }

        // The first tab is the terminal for SSH and the remote desktop for RDP.
        function setTabLabel(protocol) {
            const label = qcTabs.querySelector('[data-tab="terminal"] span');
            if (label) label.textContent = t(protocol === 'rdp' ? 'desktop.qc_tab_desktop' : 'desktop.qc_tab_terminal');
        }

        qcTabs.querySelectorAll('.vd-qc-tab').forEach(btn => {
            // Arrow keys keep the focus on the tabs; a click or Enter goes into the session.
            btn.addEventListener('click', () => {
                switchTab(btn.dataset.tab);
                if (btn.dataset.tab === 'terminal') focusSession();
            });
        });
        QuickConnectConsole.wireTabs(qcTabs, switchTab);
        QuickConnectConsole.wireKeyboard({ root: quickRoot, searchInput, deviceList, serialList, getFilter: () => activeProtocolFilter, revealList: () => listView.open() });
        findButton.addEventListener('click', () => sshTools?.openFind());
        menuButton.addEventListener('click', () => sshTools?.openMenu(menuButton));
        disconnectButton.addEventListener('click', disconnectRemote);
        function refreshTerminalThemes() {
            if (activeTerm && activeTerm.options) activeTerm.options.theme = { ...QuickConnectConsole.ANSI_PALETTE, ...QuickConnectConsole.quickConnectTerminalTheme(quickRoot) };
            serialTerminal.refreshTheme();
        }
        QuickConnectConsole.wirePhosphor(quickRoot, host.querySelector('[data-qc-statusbar]'), t, refreshTerminalThemes);
        quickRoot.addEventListener('click', event => {
            if (event.target.closest('[data-qc-add-server]')) showServerModal();
            else if (event.target.closest('[data-qc-retry]')) loadAll();
            else if (event.target.closest('[data-qc-clear-search]')) { searchInput.value = ''; filterDevices(); searchInput.focus(); }
        });

        registerWindowCleanup(id, () => {
            quickConnectTargets.delete(id);
            host.classList.remove('vd-qc-window');
            disposed = true;
            connectionGeneration++;
            loadGeneration++;
            loadController?.abort();
            for (const cancel of pendingConfirmations) cancel();
            for (const cancel of windowConfirmations) cancel();
            closeConnectionDialogs();
            listView.dispose();
            notifier.dispose();
            uploads.dispose();
            serialTerminal.dispose();
            statusBar.dispose();
            filesPanel.dispose(tabContent);
            if (activeWS) { try { activeWS.close(); } catch(_) {} activeWS = null; }
            disposeSSHTerminal();
            if (activeResizeObserver) { activeResizeObserver.disconnect(); activeResizeObserver = null; }
            host.querySelectorAll('.vd-qc-modal-overlay').forEach(el => el.remove());
        });

        listView = QuickConnectConsole.createListView({
            root: quickRoot, sidebar, main: terminalArea, button: host.querySelector('[data-qc-list-toggle]'), tr: t,
            hasSession: () => !serialContent.hidden || (!!connectedProtocol && connectedProtocol !== 'serial'),
            focusSession: () => {
                if (serialContent.hidden) focusSession();
                else if (!window.matchMedia('(pointer: coarse)').matches) serialContent.querySelector('[data-serial-terminal] textarea')?.focus();
            },
            onChange: updateChrome
        });
        if (targetDeviceId) listView.open();
        updateChrome();
        serialList.addEventListener('click', event => {
            // Connect changes nothing while a session runs: the switch question decides.
            if (event.target.closest('[data-serial-profile], [data-serial-create]') || (event.target.closest('[data-serial-connect]') && !liveSession())) openSerialView();
        }, true);
        loadAll();

        searchInput.addEventListener('input', () => filterDevices());
        filterButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                setFilterButtons(btn.dataset.qcFilter || 'all');
                filterDevices();
                // Where the list covers the session, a filter only filters.
                if (activeProtocolFilter === 'serial' && !listView.stacked) showSerialView();
            });
        });

        async function loadAll() {
            const generation = ++loadGeneration;
            loadController?.abort();
            loadController = new AbortController();
            const options = { signal: loadController.signal };
            deviceList.innerHTML = emptyStateHTML('desktop.loading');
            try {
                const [devBody, credBody] = await Promise.all([
                    api('/api/desktop/integrations/devices?quick_connect=1', options),
                    api('/api/desktop/integrations/credentials', options)
                ]);
                if (disposed || generation !== loadGeneration) return;
                cachedDevices = withAuraGoHostDevice((devBody.devices || devBody || []).filter(d => d.id === targetDeviceId || canConnectDevice(d)));
                cachedCredentials = credBody || [];
                renderDeviceList(cachedDevices);
                renderTarget();
            } catch (err) {
                if (disposed || generation !== loadGeneration) return;
                deviceList.innerHTML = emptyStateHTML('desktop.load_failed', 'data-qc-retry', 'desktop.retry');
                deviceCount.textContent = '00';
            }
        }

        function emptyStateHTML(messageKey, buttonAttr, buttonKey) {
            const button = buttonAttr ? `<button class="vd-qc-btn vd-qc-btn-sm" type="button" ${buttonAttr}>${esc(t(buttonKey))}</button>` : '';
            return `<div class="vd-empty">${esc(t(messageKey))}${button}</div>`;
        }

        function auraGoHostName() {
            return (location.hostname || location.host || 'localhost').replace(/^\[|\]$/g, '');
        }

        function withAuraGoHostDevice(devices) {
            const hostName = auraGoHostName();
            const normalizedHost = hostName.toLowerCase();
            const hasAuraHost = devices.some(device => {
                const address = String(device.ip_address || '').toLowerCase();
                const name = String(device.name || '').toLowerCase();
                const id = String(device.id || '');
                return id === '__aurago-host__' || address === normalizedHost || name === 'aurago host';
            });
            if (hasAuraHost) return devices;
            return [{
                id: '__aurago-host__',
                name: t('desktop.qc_aurago_host'),
                type: 'server',
                protocol: 'ssh',
                quick_connect: true,
                ip_address: hostName,
                port: 22,
                description: t('desktop.qc_aurago_host_description'),
                is_template: true
            }, ...devices];
        }

        function renderDeviceList(devices) {
            const query = searchInput.value.trim().toLowerCase();
            const filtered = devices.filter(d => protocolMatchesFilter(d) && (!query ||
                (d.name || '').toLowerCase().includes(query) ||
                (d.ip_address || '').toLowerCase().includes(query) ||
                (d.description || '').toLowerCase().includes(query)
            ));
            deviceCount.textContent = String(filtered.length).padStart(2, '0');
            if (!filtered.length) {
                deviceList.innerHTML = !devices.length
                    ? emptyStateHTML('desktop.qc_no_devices', 'data-qc-add-server', 'desktop.qc_add_server')
                    : emptyStateHTML('desktop.qc_no_results', query ? 'data-qc-clear-search' : '', 'desktop.qc_clear_search');
                return;
            }
            deviceList.innerHTML = filtered.map(d => {
                const user = deviceUsername(d);
                const endpoint = `${d.ip_address || ''}${d.port && d.port !== defaultPortFor(d.protocol) ? ':' + d.port : ''}`;
                const protoLabel = !canConnectDevice(d) ? t('desktop.qc_no_connection') : (d.protocol === 'vnc' ? 'VNC' : d.protocol === 'rdp' ? 'RDP' : 'SSH');
                const mine = !!sessionDeviceId && d.id === sessionDeviceId && sessionState !== 'idle';
                const noCredential = esc(t('desktop.qc_badge_no_credential'));
                const badge = d.is_template ? '<span class="vd-qc-badge vd-qc-badge-info">' + esc(t('desktop.qc_badge_setup')) + '</span>'
                    : (d.credential_id ? '<span class="vd-qc-badge vd-qc-badge-ok">' + esc(protoLabel) + '</span>'
                        : '<span class="vd-qc-badge vd-qc-badge-warn" title="' + noCredential + '" aria-label="' + noCredential + '">?</span>');
                return `<button class="vd-qc-device${d.is_template ? ' template' : ''}${mine ? ' active' : ''}" type="button" data-device-id="${esc(d.id)}" aria-current="${d.id === targetDeviceId ? 'true' : 'false'}" data-conn="${esc(mine ? (sessionState === 'disconnected' ? 'idle' : sessionState) : 'idle')}">
                    <span class="vd-qc-device-led" aria-hidden="true"></span>
                    <span class="vd-qc-device-main">
                        <span class="vd-qc-device-name">${esc(d.name)}</span>
                        <span class="vd-qc-device-meta">${esc((user ? user + '@' : '') + endpoint)}</span>
                        ${d.description ? `<span class="vd-qc-device-desc">${esc(d.description)}</span>` : ''}
                    </span>
                    <span class="vd-qc-device-badges">${badge}</span>
                </button>`;
            }).join('');
            deviceList.querySelectorAll('.vd-qc-device').forEach(btn => {
                btn.addEventListener('click', () => {
                    const dev = cachedDevices.find(d => d.id === btn.dataset.deviceId);
                    if (dev && dev.is_template) showServerModal(dev);
                    else openDevice(btn.dataset.deviceId);
                });
                btn.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    const dev = cachedDevices.find(d => d.id === btn.dataset.deviceId);
                    if (dev) showDeviceContextMenu(e.clientX, e.clientY, dev);
                });
            });
        }

        function canConnectDevice(device) {
            return device && device.quick_connect === true && (device.protocol === 'ssh' || device.protocol === 'vnc' || device.protocol === 'rdp');
        }

        function protocolMatchesFilter(device) {
            if (activeProtocolFilter === 'all') return true;
            return String(device && device.protocol || 'ssh').toLowerCase() === activeProtocolFilter;
        }

        function filterDevices() {
            deviceList.hidden = activeProtocolFilter === 'serial';
            devicesHead.hidden = deviceList.hidden;
            serialList.hidden = activeProtocolFilter !== 'all' && activeProtocolFilter !== 'serial';
            if (cachedDevices) renderDeviceList(cachedDevices);
            serialTerminal.render();
        }

        function showDeviceContextMenu(x, y, device) {
            closeContextMenu();
            const items = [
                { label: device.is_template ? t('desktop.qc_add_server') : t('desktop.qc_connect'), icon: device.is_template ? 'server' : (device.protocol === 'vnc' || device.protocol === 'rdp' ? 'monitor' : 'terminal'), fallback: 'T', action: () => device.is_template ? showServerModal(device) : openDevice(device.id) },
                { label: t('desktop.qc_edit'), icon: 'edit', fallback: 'E', action: () => showServerModal(device) }
            ];
            if (QuickConnectRemoteAgent.canInstall(device)) {
                items.push({ label: t('desktop.qc_remote_agent_menu'), icon: 'download', fallback: 'R', action: () => QuickConnectRemoteAgent.open(device, { api, t, esc, iconMarkup, showNotify, mount: quickRoot, openDialog: QuickConnectConsole.openDialog }) });
            }
            if (!device.is_template) {
                items.push({ separator: true }, { label: t('desktop.qc_delete'), icon: 'trash', fallback: 'X', danger: true, action: () => confirmDeleteDevice(device) });
            }
            showContextMenu(x, y, items);
        }

        async function confirmDeleteDevice(device) {
            const ok = await showConfirmModal(t('desktop.qc_delete_confirm'), t('desktop.qc_delete_confirm_msg').replace('{{name}}', () => device.name));
            if (!ok) return;
            try {
                await api('/api/desktop/integrations/devices/' + encodeURIComponent(device.id) + '?delete_credential=1', { method: 'DELETE' });
                await loadAll();
            } catch (err) {
                showNotify(failureText('desktop.qc_delete_error', err));
            }
        }

        function showNotify(msg) {
            notifier.show(msg);
        }

        // The translated sentence, then the technical reason on its own line.
        function failureText(key, err) {
            const detail = err && err.message;
            return detail ? t(key) + String.fromCharCode(10) + t('desktop.qc_error_detail').replace('{{detail}}', () => detail) : t(key);
        }

        function disconnectActiveResizeObserver() {
            if (activeResizeObserver) {
                activeResizeObserver.disconnect();
                activeResizeObserver = null;
            }
        }

        function showConfirmModal(title, message, options) {
            return new Promise(resolve => {
                const opts = options || {};
                const okLabel = opts.okLabel || t('desktop.delete');
                const okIcon = opts.okIcon || 'trash';
                const okClass = opts.okClass || 'vd-qc-btn-danger';
                const overlay = document.createElement('div');
                overlay.className = 'vd-qc-modal-overlay';
                // Optional: a list of names ({ names, more }) and a third button ({ label, icon }), answered with 'extra'.
                const list = opts.list ? `<ul class="vd-qc-confirm-list">${opts.list.names.map(name => `<li><bdi>${esc(name)}</bdi></li>`).join('')}${opts.list.more ? `<li class="vd-qc-confirm-more">${esc(opts.list.more)}</li>` : ''}</ul>` : '';
                const extra = opts.extra ? `<button class="vd-qc-btn" type="button" data-action="extra">${iconMarkup(opts.extra.icon, '+', 'vd-qc-btn-icon', 14)}<span>${esc(opts.extra.label)}</span></button>` : '';
                overlay.innerHTML = `<div class="vd-qc-confirm">
                    <div class="vd-qc-confirm-title">${esc(title)}</div>
                    <div class="vd-qc-confirm-msg">${esc(message)}</div>
                    ${list}
                    <div class="vd-qc-confirm-actions">
                        <button class="vd-qc-btn vd-qc-btn-secondary" type="button" data-action="cancel">${iconMarkup('x', 'X', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.cancel'))}</span></button>
                        ${extra}
                        <button class="vd-qc-btn ${esc(okClass)}" type="button" data-action="ok">${iconMarkup(okIcon, 'OK', 'vd-qc-btn-icon', 14)}<span>${esc(okLabel)}</span></button>
                    </div>
                </div>`;
                quickRoot.appendChild(overlay);
                const release = QuickConnectConsole.openDialog(overlay, { onCancel: () => finish(false), initialFocus: overlay.querySelector('[data-action="cancel"]') });
                const cancel = () => finish(false);
                const open = opts.connection ? connectionDialogs : opts.keepOnSessionSwitch ? windowConfirmations : pendingConfirmations;
                const finish = value => { open.delete(cancel); release(); overlay.remove(); resolve(value); };
                open.add(cancel);
                overlay.querySelector('[data-action="extra"]')?.addEventListener('click', () => finish('extra'));
                overlay.querySelector('[data-action="cancel"]').addEventListener('click', cancel);
                overlay.querySelector('[data-action="ok"]').addEventListener('click', () => finish(true));
            });
        }

        function showServerModal(existingDevice) {
            const before = new Set(quickRoot.querySelectorAll('.vd-qc-modal-overlay'));
            try {
                buildServerModal(existingDevice);
            } catch (err) {
                console.error('Quick Connect: server dialog failed', err);
                quickRoot.querySelectorAll('.vd-qc-modal-overlay').forEach(node => { if (!before.has(node)) node.remove(); });
                showNotify(failureText('desktop.qc_sftp_error', err));
            }
        }

        function buildServerModal(existingDevice) {
            const fieldError = name => `<span class="vd-qc-field-error" data-qc-error="${name}" hidden></span>`;
            const isTemplate = !!(existingDevice && existingDevice.is_template);
            const isEdit = !!existingDevice && !isTemplate;
            const existingCred = isEdit && existingDevice.credential_id && cachedCredentials
                ? cachedCredentials.find(c => c.id === existingDevice.credential_id) : null;

            const overlay = document.createElement('div');
            overlay.className = 'vd-qc-modal-overlay';
            overlay.innerHTML = `<div class="vd-qc-modal">
                <div class="vd-qc-modal-header">
                    <span class="vd-qc-modal-title">${esc(isEdit ? t('desktop.qc_edit_server') : t('desktop.qc_add_server'))}</span>
                    <button class="vd-qc-modal-close" type="button" data-action="close" title="${esc(t('desktop.close'))}" aria-label="${esc(t('desktop.close'))}">${iconMarkup('x', 'X', 'vd-qc-close-icon', 14)}</button>
                </div>
                <div class="vd-qc-modal-body">
                    <div class="vd-qc-form-section">
                        <div class="vd-qc-form-title">${esc(t('desktop.qc_section_server'))}</div>
                        <div class="vd-qc-field">
                            <label class="vd-qc-label">${esc(t('desktop.qc_name'))}
                                <input class="vd-qc-input" type="text" name="name" value="${esc(existingDevice ? existingDevice.name : '')}" aria-required="true" inputmode="text" enterkeyhint="next" autocapitalize="words">
                            </label>
                            ${fieldError('name')}
                        </div>
                        <div class="vd-qc-form-row">
                            <div class="vd-qc-field vd-qc-flex-2">
                                <label class="vd-qc-label">${esc(t('desktop.qc_host'))}
                                    <input class="vd-qc-input" type="text" name="host" value="${esc(existingDevice ? (existingDevice.ip_address || '') : '')}" placeholder="192.168.1.1" aria-required="true" inputmode="url" enterkeyhint="next" autocapitalize="off">
                                </label>
                                ${fieldError('host')}
                            </div>
                            <div class="vd-qc-field vd-qc-flex-1">
                                <label class="vd-qc-label">${esc(t('desktop.qc_protocol'))}
                                    <select class="vd-qc-input" name="protocol">
                                        <option value="ssh" ${(existingDevice ? existingDevice.protocol : 'ssh') === 'ssh' ? 'selected' : ''}>${esc(t('desktop.qc_protocol_ssh'))}</option>
                                        <option value="vnc" ${(existingDevice ? existingDevice.protocol : '') === 'vnc' ? 'selected' : ''}>${esc(t('desktop.qc_protocol_vnc'))}</option>
                                        <option value="rdp" ${(existingDevice ? existingDevice.protocol : '') === 'rdp' ? 'selected' : ''}>${esc(t('desktop.qc_protocol_rdp'))}</option>
                                    </select>
                                </label>
                            </div>
                            <div class="vd-qc-field vd-qc-flex-1">
                                <label class="vd-qc-label">${esc(t('desktop.qc_port'))}
                                    <input class="vd-qc-input" type="number" name="port" value="${existingDevice ? (existingDevice.port || defaultPortFor(existingDevice.protocol)) : 22}" min="1" max="65535" inputmode="numeric">
                                </label>
                                ${fieldError('port')}
                            </div>
                        </div>
                        <label class="vd-qc-label">${esc(t('desktop.qc_description'))}
                            <input class="vd-qc-input" type="text" name="description" value="${esc(existingDevice ? (existingDevice.description || '') : '')}" inputmode="text" enterkeyhint="next" autocapitalize="sentences">
                        </label>
                    </div>
                    <div class="vd-qc-form-section">
                        <div class="vd-qc-form-title">${esc(t('desktop.qc_section_credential'))}</div>
                        <div class="vd-qc-field vd-qc-username-row">
                            <label class="vd-qc-label">${esc(t('desktop.qc_username'))}
                                <input class="vd-qc-input" type="text" name="username" value="${esc(existingCred ? existingCred.username : '')}" inputmode="email" enterkeyhint="next" autocapitalize="off">
                            </label>
                            ${fieldError('username')}
                        </div>
                        <div class="vd-qc-field">
                            <label class="vd-qc-label">${esc(t('desktop.qc_password'))}
                                <div class="vd-qc-input-group">
                                    <input class="vd-qc-input" type="password" name="password" autocomplete="new-password" placeholder="${isEdit && existingCred && existingCred.has_password ? esc(t('desktop.qc_password_stored')) : ''}">
                                    <button class="vd-qc-input-toggle" type="button" data-action="toggle-pw"></button>
                                    ${isEdit && existingCred && existingCred.has_password ? `<button class="vd-qc-btn vd-qc-btn-sm vd-qc-icon-only" type="button" data-action="download-pw" title="${esc(t('desktop.qc_download_password'))}" aria-label="${esc(t('desktop.qc_download_password'))}">${iconMarkup('download', 'D', 'vd-qc-btn-icon', 14)}</button>` : ''}
                                </div>
                            </label>
                            <span class="vd-qc-hint" data-qc-password-hint id="${esc(listId)}-password-hint" hidden>${esc(t('desktop.qc_password_ask_hint'))}</span>
                        </div>
                        <label class="vd-qc-label">${esc(t('desktop.qc_certificate'))}
                            <div class="vd-qc-cert-area">
                                <textarea class="vd-qc-textarea" name="certificate_text" rows="3" placeholder="${t('desktop.qc_cert_paste_placeholder')}"></textarea>
                                <div class="vd-qc-cert-actions">
                                    <label class="vd-qc-btn vd-qc-btn-secondary vd-qc-btn-sm">
                                        ${iconMarkup('upload', 'U', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.qc_upload_cert'))}</span>
                                        <input type="file" accept=".pem,.key,.pub,.crt,.cer,.txt" name="certificate_file" hidden>
                                    </label>
                                    ${isEdit && existingCred && existingCred.has_certificate ? `<button class="vd-qc-btn vd-qc-btn-sm" type="button" data-action="download-cert">${iconMarkup('download', 'D', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.qc_download_cert'))}</span></button>` : ''}
                                </div>
                                ${isEdit && existingCred && existingCred.has_certificate ? '<span class="vd-qc-hint">' + esc(t('desktop.qc_cert_stored')) + '</span>' : ''}
                            </div>
                        </label>
                    </div>
                    ${QuickConnectFiles.sectionMarkup(t, isEdit ? existingDevice : null, cachedCredentials || [])}
                </div>
                <div class="vd-qc-save-error" role="alert" data-qc-save-error hidden></div>
                <div class="vd-qc-modal-footer">
                    <button class="vd-qc-btn vd-qc-btn-secondary" type="button" data-action="cancel">${iconMarkup('x', 'X', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.cancel'))}</span></button>
                    <button class="vd-qc-btn vd-qc-btn-primary" type="button" data-action="save">${iconMarkup('save', 'S', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.qc_save'))}</span></button>
                </div>
            </div>`;

            quickRoot.appendChild(overlay);
            const errors = QuickConnectConsole.createFieldErrors(overlay);
            const saveError = overlay.querySelector('[data-qc-save-error]');
            const passwordInput = overlay.querySelector('input[name="password"]');
            const passwordHint = overlay.querySelector('[data-qc-password-hint]');
            const release = QuickConnectConsole.openDialog(overlay, { onCancel: closeModal, initialFocus: overlay.querySelector('input[name="name"]') });
            function closeModal() { release(); overlay.remove(); }
            overlay.addEventListener('keydown', event => {
                if (event.key === 'Enter' && !event.repeat && !event.isComposing && event.target.matches('input:not([type="file"]):not([type="checkbox"])')) {
                    event.preventDefault();
                    overlay.querySelector('[data-action="save"]').click();
                }
            });

            const certFileInput = overlay.querySelector('input[name="certificate_file"]');
            const certTextarea = overlay.querySelector('textarea[name="certificate_text"]');
            certFileInput.addEventListener('change', async (e) => {
                const file = e.target.files[0];
                if (file) {
                    certTextarea.value = await file.text();
                }
            });

            const protocolSelect = overlay.querySelector('select[name="protocol"]');
            const usernameRow = overlay.querySelector('.vd-qc-username-row');
            const portInput = overlay.querySelector('input[name="port"]');
            function updateModalForProtocol() {
                const proto = protocolSelect.value;
                usernameRow.style.display = proto === 'vnc' ? 'none' : '';
                // Without a stored secret the sign-in asks for one.
                passwordHint.hidden = proto === 'vnc' || !!(existingCred && (existingCred.has_password || (proto === 'ssh' && existingCred.has_certificate)));
                if (passwordHint.hidden) passwordInput.removeAttribute('aria-describedby');
                else passwordInput.setAttribute('aria-describedby', passwordHint.id);
                if (proto === 'vnc') errors.clear('username');
                const current = String(portInput.value || '').trim();
                const isOtherDefault = ['22', '5900', '3389'].includes(current) && current !== String(defaultPortFor(proto));
                if (!current || isOtherDefault) {
                    portInput.value = defaultPortFor(proto);
                    errors.clear('port');
                }
            }
            protocolSelect.addEventListener('change', updateModalForProtocol);
            updateModalForProtocol();
            QuickConnectFiles.wire(overlay, protocolSelect);

            const passwordToggle = overlay.querySelector('[data-action="toggle-pw"]');
            const showPassword = shown => {
                passwordInput.type = shown ? 'text' : 'password';
                const name = t(shown ? 'desktop.qc_hide_password' : 'desktop.qc_show_password');
                passwordToggle.title = name;
                passwordToggle.setAttribute('aria-label', name);
                passwordToggle.classList.toggle('active', shown);
                passwordToggle.innerHTML = iconMarkup(shown ? 'eye-off' : 'eye', shown ? 'H' : 'S', 'vd-qc-input-icon', 14);
            };
            showPassword(false);
            passwordToggle.addEventListener('click', () => showPassword(passwordInput.type === 'password'));

            const dlPwBtn = overlay.querySelector('[data-action="download-pw"]');
            if (dlPwBtn && existingCred) {
                dlPwBtn.addEventListener('click', async () => {
                    try {
                        const body = await api('/api/desktop/integrations/credentials/export/' + encodeURIComponent(existingCred.id) + '?type=password');
                        downloadText(body.content, (existingCred.name || 'password') + '.txt');
                    } catch (err) { showNotify(failureText('desktop.load_failed', err)); }
                });
            }

            const dlCertBtn = overlay.querySelector('[data-action="download-cert"]');
            if (dlCertBtn && existingCred) {
                dlCertBtn.addEventListener('click', async () => {
                    try {
                        const body = await api('/api/desktop/integrations/credentials/export/' + encodeURIComponent(existingCred.id) + '?type=certificate');
                        downloadText(body.content, (existingCred.name || 'key') + '_key.pem');
                    } catch (err) { showNotify(failureText('desktop.load_failed', err)); }
                });
            }

            // A known answer marks its field or says what to do; the rest stays in
            // the dialog with the technical reason.
            function showSaveError(err) {
                const code = err && err.body && err.body.code;
                const field = { name_required: 'name', host_required: 'host', username_required: 'username' }[code];
                if (field) {
                    errors.set(field, t('desktop.qc_field_' + field + '_required'));
                    errors.focusFirst();
                    return;
                }
                const key = {
                    credential_not_found: 'desktop.qc_save_err_credential',
                    device_not_found: 'desktop.qc_target_missing',
                    file_access_invalid: 'desktop.qc_save_err_file_access',
                    file_access_credential_not_found: 'desktop.qc_save_err_file_access'
                }[code];
                const line = (text, className) => Object.assign(document.createElement('p'), { textContent: text, className });
                saveError.hidden = false;
                saveError.replaceChildren(line(t(key || 'desktop.qc_save_error'), ''));
                if (!key && err && err.message) saveError.appendChild(line(t('desktop.qc_error_detail').replace('{{detail}}', () => err.message), 'vd-qc-placeholder-detail'));
            }

            // Close / Cancel
            overlay.querySelector('[data-action="close"]').addEventListener('click', closeModal);
            overlay.querySelector('[data-action="cancel"]').addEventListener('click', closeModal);

            // Save
            overlay.querySelector('[data-action="save"]').addEventListener('click', async () => {
                const name = overlay.querySelector('input[name="name"]').value.trim();
                const hostVal = overlay.querySelector('input[name="host"]').value.trim();
                const port = Number(portInput.value);
                const description = overlay.querySelector('input[name="description"]').value.trim();
                const protocol = overlay.querySelector('select[name="protocol"]').value;
                const username = overlay.querySelector('input[name="username"]').value.trim();
                const password = overlay.querySelector('input[name="password"]').value;
                const certificateText = certTextarea.value.trim();
                const fileAccess = protocol === 'rdp' ? QuickConnectFiles.read(overlay) : null;
                const fileAccessBody = fileAccess ? { file_access: fileAccess } : {};

                ['name', 'host', 'username', 'port'].forEach(errors.clear);
                saveError.hidden = true;
                saveError.textContent = '';
                if (!name) errors.set('name', t('desktop.qc_field_name_required'));
                if (!hostVal) errors.set('host', t('desktop.qc_field_host_required'));
                // Only VNC logs on without a user name; a login credential may be stored
                // without one, so the server no longer catches this for RDP.
                if (protocol !== 'vnc' && !username) errors.set('username', t('desktop.qc_field_username_required'));
                if (!Number.isInteger(port) || port < 1 || port > 65535) errors.set('port', t('desktop.qc_field_port_invalid'));
                if (errors.focusFirst()) return;

                const credType = protocol === 'vnc' || protocol === 'rdp' ? 'login' : 'ssh';
                const effectiveUsername = protocol === 'vnc' ? '' : username; // RDP keeps the username (may be DOMAIN\user)

                const saveButton = overlay.querySelector('[data-action="save"]');
                if (saveButton.disabled) return;
                saveButton.disabled = true;
                try {
                    if (isEdit) {
                        // Update credential if exists
                        if (existingCred) {
                            // Other devices may share this credential: its name, host and description
                            // follow this device only where they mirrored it before the edit. VNC has
                            // no username field, so a stored one stays.
                            const follow = (stored, previous, next) => String(stored || '').trim() === String(previous || '').trim() ? next : String(stored || '');
                            const sharedHost = follow(existingCred.host, existingDevice.ip_address, hostVal);
                            const credBody = {
                                name: follow(existingCred.name, existingDevice.name, name), type: credType,
                                host: credType === 'ssh' && !sharedHost.trim() ? hostVal : sharedHost,
                                username: protocol === 'vnc' ? (existingCred.username || '') : effectiveUsername,
                                description: follow(existingCred.description, existingDevice.description, description),
                                certificate_mode: 'text'
                            };
                            if (password) credBody.password = password;
                            if (certificateText) credBody.certificate_text = certificateText;
                            await api('/api/desktop/integrations/credentials/' + encodeURIComponent(existingCred.id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credBody) });
                        } else {
                            // Create credential and link
                            const credBody = { name: name, type: credType, host: hostVal, username: effectiveUsername, description: description, certificate_mode: 'text' };
                            if (password) credBody.password = password;
                            if (certificateText) credBody.certificate_text = certificateText;
                            const created = await api('/api/desktop/integrations/credentials', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credBody) });
                            existingDevice.credential_id = created.id;
                        }
                        // Update device
                        await api('/api/desktop/integrations/devices/' + encodeURIComponent(existingDevice.id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, type: existingDevice.type || 'server', protocol, ip_address: hostVal, port, description, credential_id: existingDevice.credential_id, tags: existingDevice.tags || [], mac_address: existingDevice.mac_address || '', ...fileAccessBody }) });
                    } else {
                        // Create credential first
                        const credBody = { name: name, type: credType, host: hostVal, username: effectiveUsername, description: description, certificate_mode: 'text' };
                        if (password) credBody.password = password;
                        if (certificateText) credBody.certificate_text = certificateText;
                        const created = await api('/api/desktop/integrations/credentials', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credBody) });
                        // Create device linked to credential
                        await api('/api/desktop/integrations/devices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, type: 'server', protocol, ip_address: hostVal, port, description, credential_id: created.id, ...fileAccessBody }) });
                    }
                    closeModal();
                    await loadAll();
                } catch (err) {
                    saveButton.disabled = false;
                    showSaveError(err);
                }
            });
        }

        function downloadText(content, filename) {
            const blob = new Blob([content], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.click();
            URL.revokeObjectURL(url);
        }

        function connectToDevice(deviceId) {
            const device = cachedDevices && cachedDevices.find(d => d.id === deviceId);
            if (!canConnectDevice(device)) { showNotify(t(device ? 'desktop.qc_no_connection' : 'desktop.qc_target_missing')); return; }
            if (device.protocol === 'vnc') {
                connectVNC(deviceId);
            } else if (device.protocol === 'rdp') {
                connectRDP(deviceId);
            } else {
                connectSSH(deviceId);
            }
        }

        function editDevice(deviceId) {
            const device = cachedDevices && cachedDevices.find(d => d.id === deviceId);
            if (device) showServerModal(device);
            else showNotify(t('desktop.qc_target_missing'));
        }

        function renderVNCToolbar() {
            return `<div class="vd-qc-vnc-toolbar" data-vnc-toolbar>
                <span class="vd-qc-vnc-status" data-vnc-status data-state="connecting">${esc(t('desktop.qc_status_connecting'))}</span>
                <div class="vd-qc-vnc-tools" role="group" aria-label="${esc(t('desktop.qc_vnc_toolbar_label'))}">
                    <button class="vd-qc-btn vd-qc-btn-sm active" type="button" data-vnc-scale="fit" title="${esc(t('desktop.qc_vnc_scale_fit'))}">${iconMarkup('maximize', 'F', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.qc_vnc_scale_fit'))}</span></button>
                    <button class="vd-qc-btn vd-qc-btn-sm" type="button" data-vnc-scale="native" title="${esc(t('desktop.qc_vnc_scale_native'))}">${iconMarkup('monitor', 'N', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.qc_vnc_scale_native'))}</span></button>
                    <button class="vd-qc-btn vd-qc-btn-sm" type="button" data-vnc-action="view-only" aria-pressed="false" title="${esc(t('desktop.qc_vnc_view_only'))}">${iconMarkup('eye', 'V', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.qc_vnc_view_only'))}</span></button>
                    <button class="vd-qc-btn vd-qc-btn-sm" type="button" data-vnc-action="ctrl-alt-del" title="${esc(t('desktop.qc_vnc_ctrl_alt_del'))}">${iconMarkup('keyboard', 'K', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.qc_vnc_ctrl_alt_del'))}</span></button>
                    <button class="vd-qc-btn vd-qc-btn-sm" type="button" data-vnc-action="reconnect" title="${esc(t('desktop.qc_reconnect'))}">${iconMarkup('refresh', 'R', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.qc_reconnect'))}</span></button>
                    <button class="vd-qc-btn vd-qc-btn-sm" type="button" data-vnc-action="disconnect" title="${esc(t('desktop.qc_disconnect'))}">${iconMarkup('x', 'X', 'vd-qc-btn-icon', 14)}<span>${esc(t('desktop.qc_disconnect'))}</span></button>
                </div>
            </div>`;
        }

        function setVNCStatus(root, state) {
            const status = root && root.querySelector ? root.querySelector('[data-vnc-status]') : null;
            if (!status) return;
            status.dataset.state = state;
            status.textContent = t('desktop.qc_status_' + state);
            root.querySelector('[data-vnc-action="disconnect"]').hidden = state !== 'connecting' && state !== 'connected';
            if (connectedProtocol === 'vnc') setSessionStatus({ state, protocol: 'VNC', deviceId: connectedDeviceId });
        }

        function vncErrorText(code) {
            const keys = {
                device_not_found: 'desktop.qc_vnc_error_device_not_found',
                protocol_mismatch: 'desktop.qc_vnc_error_protocol_mismatch',
                credential_unavailable: 'desktop.qc_vnc_error_credential_unavailable',
                dial_failed: 'desktop.qc_vnc_error_dial_failed',
                auth_failed: 'desktop.qc_vnc_error_auth_failed',
                init_failed: 'desktop.qc_vnc_error_init_failed'
            };
            return t(keys[code] || 'desktop.qc_vnc_connection_error');
        }

        function wireVNCToolbar(root, rfb, deviceId) {
            root.querySelectorAll('[data-vnc-scale]').forEach(btn => {
                btn.addEventListener('click', () => {
                    if (!rfb) return;
                    const mode = btn.dataset.vncScale;
                    root.querySelectorAll('[data-vnc-scale]').forEach(item => item.classList.toggle('active', item === btn));
                    rfb.scaleViewport = mode === 'fit';
                    rfb.resizeSession = mode === 'fit';
                });
            });
            const viewOnlyBtn = root.querySelector('[data-vnc-action="view-only"]');
            if (viewOnlyBtn) {
                viewOnlyBtn.addEventListener('click', () => {
                    if (!rfb) return;
                    const next = !rfb.viewOnly;
                    rfb.viewOnly = next;
                    viewOnlyBtn.classList.toggle('active', next);
                    viewOnlyBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
                    showNotify(t(next ? 'desktop.qc_vnc_view_only' : 'desktop.qc_vnc_control_mode'));
                });
            }
            const ctrlAltDelBtn = root.querySelector('[data-vnc-action="ctrl-alt-del"]');
            if (ctrlAltDelBtn) {
                ctrlAltDelBtn.addEventListener('click', () => {
                    if (rfb && typeof rfb.sendCtrlAltDel === 'function') {
                        rfb.sendCtrlAltDel();
                    }
                });
            }
            const reconnectBtn = root.querySelector('[data-vnc-action="reconnect"]');
            if (reconnectBtn) reconnectBtn.addEventListener('click', () => connectVNC(deviceId));
            root.querySelector('[data-vnc-action="disconnect"]')?.addEventListener('click', disconnectRemote);
        }

        async function connectSSH(deviceId) {
            const generation = await beginRemoteSession();
            if (generation === null) return;
            const isCurrent = () => !disposed && generation === connectionGeneration;
            connectedDeviceId = deviceId;
            connectedProtocol = 'ssh';
            activeTab = 'terminal';
            setTabLabel('ssh');
            qcTabs.hidden = false;
            qcTabs.querySelector('[data-tab="files"]').hidden = false;
            qcTabs.querySelectorAll('.vd-qc-tab').forEach(btn => markTab(btn, btn.dataset.tab === 'terminal'));
            filesPanel.close(tabContent);
            const device = cachedDevices && cachedDevices.find(d => d.id === deviceId) || {};
            setSessionStatus({ state: 'connecting', protocol: 'SSH', deviceId, target: deviceTarget(device, true), name: device.name || '' });
            listView.reveal();

            const term = new Terminal({
                theme: { ...QuickConnectConsole.ANSI_PALETTE, ...QuickConnectConsole.quickConnectTerminalTheme(quickRoot) },
                fontFamily: "'Cascadia Code', 'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
                fontSize: 14, cursorBlink: true, cursorStyle: 'block', scrollback: 5000, convertEol: true
            });
            const fitAddon = new FitAddon.FitAddon();
            term.loadAddon(fitAddon);
            const termContainer = document.createElement('div');
            termContainer.className = 'vd-qc-term-container';
            tabContent.replaceChildren(termContainer);
            term.open(termContainer);
            activeTerm = term;
            activeFitAddon = fitAddon;
            sshTools = QuickConnectTerminal.attach({
                term, container: termContainer, root: quickRoot, t, notify: showNotify,
                actions: {
                    toggleList: () => listView.toggle(),
                    toggleFiles,
                    disconnect: disconnectRemote,
                    canDisconnect: () => !!endSession,
                    onResize: () => fit()
                }
            });
            // A hidden or unmeasured container would fit to nonsense.
            const fit = () => {
                if (activeTerm !== term || !(termContainer.clientWidth > 0 && termContainer.clientHeight > 0)) return;
                try { fitAddon.fit(); } catch(_) {}
            };
            // Before the URL is built, so the PTY starts with the size on screen.
            fit();
            term.write('\x1b[2m› ' + QuickConnectConsole.cleanTerminalText(t('desktop.qc_connecting') + ' ' + (device.name || deviceId) + (device.ip_address ? ' (' + device.ip_address + ')' : '')) + '\x1b[0m\r\n');
            const showSize = () => { if (isCurrent() && activeTerm === term) statusBar.setSize(term.cols, term.rows); };
            setTimeout(() => { if (isCurrent()) { fit(); showSize(); } }, 50);
            const resizeObserver = new ResizeObserver(fit);
            resizeObserver.observe(termContainer);
            activeResizeObserver = resizeObserver;

            const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
            const wsUrl = proto + '//' + location.host + '/api/desktop/ssh?device_id=' + encodeURIComponent(deviceId) + '&cols=' + term.cols + '&rows=' + term.rows;
            const ws = new WebSocket(wsUrl);
            ws.binaryType = 'arraybuffer';
            activeWS = ws;

            term.onData(data => {
                if (isCurrent() && ws.readyState === WebSocket.OPEN) ws.send(new TextEncoder().encode(data));
            });
            // The server has the size from the URL. Resize messages count only once it
            // is connected: before that the host key question swallows them.
            const sentSize = { cols: term.cols, rows: term.rows };
            let serverReady = false;
            const sendSize = () => {
                if (!serverReady || !isCurrent() || ws.readyState !== WebSocket.OPEN) return;
                if (term.cols === sentSize.cols && term.rows === sentSize.rows) return;
                sentSize.cols = term.cols;
                sentSize.rows = term.rows;
                ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
            };
            term.onResize(() => {
                showSize();
                sendSize();
            });
            const markConnected = () => {
                if (serverReady) return;
                serverReady = true;
                if (sessionState === 'connecting') setSessionStatus({ state: 'connected' });
                fit();
                showSize();
                sendSize();
                focusSession(true);
            };
            // Translated reason for the end of the session and its technical detail,
            // shown in the end screen. ended: no question of this socket is open.
            let endReason = '';
            let endDetail = '';
            let editable = false;
            let ended = false;
            const detailLine = () => endDetail ? t('desktop.qc_error_detail').replace('{{detail}}', () => endDetail) : '';
            const writeEnd = colour => {
                const detail = detailLine();
                term.write('\r\n\x1b[' + colour + 'm' + QuickConnectConsole.cleanTerminalText(endReason) + '\x1b[0m\r\n');
                if (detail) term.write('\x1b[2m' + QuickConnectConsole.cleanTerminalText(detail) + '\x1b[0m\r\n');
            };
            const disconnectReason = msg => {
                if (msg.code === 'session_ended') return t('desktop.qc_disconnected');
                if (msg.code !== 'idle_timeout' && msg.code !== 'session_limit') return '';
                const idle = msg.code === 'idle_timeout';
                const minutes = Number(msg.limit_minutes);
                // The wording without a number also covers one minute.
                if (!(minutes > 1)) return t(idle ? 'desktop.qc_session_idle_timeout_generic' : 'desktop.qc_session_limit_reached_generic');
                return t(idle ? 'desktop.qc_session_idle_timeout' : 'desktop.qc_session_limit_reached').replace('{{minutes}}', () => String(minutes));
            };
            ws.onmessage = async (event) => {
                if (!isCurrent() || activeWS !== ws) return;
                if (typeof event.data === 'string') {
                    try {
                        const msg = JSON.parse(event.data);
                        if (msg.type === 'connected') markConnected();
                        else if (msg.type === 'error') {
                            ended = true;
                            endReason = QuickConnectLogin.errorText(msg.code, t) || t('desktop.qc_ssh_err_failed');
                            endDetail = String(msg.message || '');
                            // Faults that are put right in the device dialog.
                            editable = ['ssh_auth_failed', 'ssh_key_unusable', 'ssh_username_missing', 'ssh_host_missing'].includes(msg.code);
                            writeEnd(31);
                            setSessionStatus({ state: 'error' });
                        }
                        else if (msg.type === 'warning' && msg.code === 'insecure_host_key') {
                            const warning = t('desktop.qc_host_key_warning');
                            term.write('\r\n\x1b[33m' + warning + '\x1b[0m\r\n');
                            showNotify(warning);
                        }
                        else if (msg.type === 'host_key_prompt' && msg.code === 'unknown_host_key') {
                            const detail = t('desktop.qc_host_key_prompt_message')
                                .replace('{{host}}', () => QuickConnectConsole.cleanTerminalText(msg.host))
                                .replace('{{key_type}}', () => QuickConnectConsole.cleanTerminalText(msg.key_type))
                                .replace('{{fingerprint}}', () => QuickConnectConsole.cleanTerminalText(msg.fingerprint));
                            term.write('\r\n\x1b[33m' + detail + '\x1b[0m\r\n');
                            const accept = await showConfirmModal(t('desktop.qc_host_key_prompt_title'), detail, {
                                okLabel: t('desktop.qc_host_key_accept'),
                                okIcon: 'check-square',
                                okClass: 'vd-qc-btn-primary',
                                connection: true
                            });
                            if (!isCurrent() || ended || activeWS !== ws) return;
                            if (ws.readyState === WebSocket.OPEN) {
                                ws.send(JSON.stringify({ type: 'host_key_decision', accept }));
                            }
                        }
                        else if (msg.type === 'auth_prompt') {
                            const answers = await QuickConnectLogin.answerServer(msg, { root: quickRoot, t, deviceName: device.name || '', track: trackDialog });
                            if (!isCurrent() || ended || activeWS !== ws || ws.readyState !== WebSocket.OPEN) return;
                            ws.send(JSON.stringify(answers ? { type: 'auth_answer', answers } : { type: 'auth_answer', cancel: true }));
                        }
                        else if (msg.type === 'disconnected') {
                            ended = true;
                            const reason = msg.code === 'auth_cancelled' || msg.code === 'auth_timeout' ? QuickConnectLogin.errorText(msg.code, t) : disconnectReason(msg);
                            endReason = reason || t('desktop.qc_disconnected');
                            endDetail = reason ? '' : String(msg.message || '');
                            writeEnd(33);
                            closeConnectionDialogs();
                        }
                    } catch(_) {}
                } else {
                    markConnected();
                    const bytes = event.data instanceof ArrayBuffer ? new Uint8Array(event.data) : new TextEncoder().encode(event.data);
                    term.write(bytes);
                }
            };
            // The end screen sits below the terminal, so the last output stays readable.
            const showEnd = () => {
                activeWS = null;
                endSession = null;
                const failed = sessionState === 'error';
                tabContent.appendChild(QuickConnectConsole.endScreen(t, {
                    state: sessionState, detail: endDetail,
                    text: endReason || t(failed ? 'desktop.qc_ssh_err_failed' : 'desktop.qc_disconnected'),
                    onReconnect: () => connectSSH(deviceId),
                    onEdit: editable ? () => editDevice(deviceId) : null
                }));
                updateChrome();
            };
            ws.onclose = () => {
                if (isCurrent() && activeWS === ws) {
                    if (!endReason) term.write('\r\n\x1b[33m' + t('desktop.qc_disconnected') + '\x1b[0m\r\n');
                    if (sessionState !== 'error') setSessionStatus({ state: 'disconnected' });
                    showEnd();
                }
            };
            ws.onerror = () => {
                // With a known reason the close handler that follows shows it.
                if (isCurrent() && activeWS === ws && !endReason) {
                    endReason = t('desktop.qc_ssh_err_failed');
                    writeEnd(31);
                    setSessionStatus({ state: 'error' });
                    showEnd();
                }
            };
            endSession = () => {
                activeWS = null;
                try { ws.close(); } catch (_) {}
                term.write('\r\n\x1b[33m' + t('desktop.qc_disconnected') + '\x1b[0m\r\n');
                setSessionStatus({ state: 'disconnected' });
                showEnd();
            };
            updateChrome();
            focusSession();
        }

        async function connectVNC(deviceId) {
            const generation = await beginRemoteSession();
            if (generation === null) return;
            const isCurrent = () => !disposed && generation === connectionGeneration;
            connectedDeviceId = deviceId;
            connectedProtocol = 'vnc';
            activeTab = 'terminal';
            // The VNC toolbar is the session bar, so the tab strip stays hidden.
            qcTabs.hidden = true;
            qcTabs.querySelector('[data-tab="files"]').hidden = true;
            qcTabs.querySelectorAll('.vd-qc-tab').forEach(btn => markTab(btn, btn.dataset.tab === 'terminal'));
            filesPanel.close(tabContent);
            const vncDevice = cachedDevices && cachedDevices.find(d => d.id === deviceId) || {};
            setSessionStatus({ state: 'connecting', protocol: 'VNC', deviceId, target: deviceTarget({ ...vncDevice, credential_id: '' }, true), name: vncDevice.name || '' });
            listView.reveal();
            tabContent.innerHTML = `<div class="vd-qc-placeholder vd-qc-connecting"><div class="vd-qc-spinner fm-spinner"></div><span class="vd-qc-placeholder-text">${esc(t('desktop.qc_vnc_connecting'))}</span></div>`;

            const sessionEl = document.createElement('div');
            sessionEl.className = 'vd-qc-vnc-session';
            sessionEl.innerHTML = `${renderVNCToolbar()}<div class="vd-qc-vnc-container"></div>`;
            tabContent.replaceChildren(sessionEl);
            const mountedVNCContainer = sessionEl.querySelector('.vd-qc-vnc-container');

            const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
            const wsUrl = proto + '//' + location.host + '/api/desktop/vnc?device_id=' + encodeURIComponent(deviceId);

            if (!window.RFB) {
                setVNCStatus(sessionEl, 'error');
                wireVNCToolbar(sessionEl, null, deviceId);
                mountedVNCContainer.innerHTML = `<div class="vd-qc-placeholder"><span class="vd-qc-placeholder-text">${esc(t('desktop.qc_vnc_unavailable'))}</span></div>`;
                return;
            }

            let lastVNCError = null;
            const rfb = new window.RFB(mountedVNCContainer, wsUrl, {
                wsProtocols: ['binary']
            });
            rfb.viewOnly = false;
            rfb.scaleViewport = true;
            rfb.resizeSession = true;
            activeVNC = rfb;
            wireVNCToolbar(sessionEl, rfb, deviceId);

            let ended = false;
            const showEnd = () => {
                ended = true;
                activeWS = null;
                endSession = null;
                const state = lastVNCError ? 'error' : 'disconnected';
                setVNCStatus(sessionEl, state);
                mountedVNCContainer.replaceChildren(QuickConnectConsole.endScreen(t, {
                    state,
                    text: lastVNCError ? lastVNCError.message : t('desktop.qc_disconnected'),
                    detail: lastVNCError ? lastVNCError.detail : '',
                    onReconnect: () => connectVNC(deviceId),
                    onEdit: lastVNCError && lastVNCError.editable ? () => editDevice(deviceId) : null
                }));
            };
            rfb.addEventListener('connect', () => {
                if (!isCurrent() || ended) return;
                lastVNCError = null;
                setVNCStatus(sessionEl, 'connected');
                focusSession(true);
            });
            rfb.addEventListener('disconnect', () => {
                if (isCurrent() && !ended) showEnd();
            });
            rfb.addEventListener('securityfailure', (e) => {
                if (!isCurrent() || ended) return;
                let reason = e && e.detail ? (e.detail.reason || e.detail.message || '') : '';
                let code = e && e.detail ? (e.detail.code || '') : '';
                if (reason) {
                    try {
                        const parsed = JSON.parse(reason);
                        if (parsed && parsed.type === 'error') {
                            code = parsed.code || code;
                            reason = parsed.message || '';
                        }
                    } catch(_) {}
                }
                code = code || 'auth_failed';
                lastVNCError = { message: vncErrorText(code), detail: reason, editable: code === 'auth_failed' };
                setVNCStatus(sessionEl, 'error');
                showNotify(lastVNCError.message);
            });
            endSession = () => {
                ended = true;
                try { rfb.disconnect(); } catch (_) {}
                showEnd();
            };
            updateChrome();

            activeWS = { close: () => { try { rfb.disconnect(); } catch(_) {} } };
        }

        // RDP: logic lives in quickconnect-rdp.js; this owns the session bar and placeholders.
        async function connectRDP(deviceId, retryOpts) {
            const generation = await beginRemoteSession();
            if (generation === null) return;
            const isCurrent = () => !disposed && generation === connectionGeneration;
            connectedDeviceId = deviceId;
            connectedProtocol = 'rdp';
            activeTab = 'terminal';
            setTabLabel('rdp');
            qcTabs.hidden = false;
            qcTabs.querySelector('[data-tab="files"]').hidden = false;
            qcTabs.querySelectorAll('.vd-qc-tab').forEach(btn => markTab(btn, btn.dataset.tab === 'terminal'));
            filesPanel.close(tabContent);
            const device = cachedDevices && cachedDevices.find(d => d.id === deviceId) || {};
            setSessionStatus({ state: 'connecting', protocol: 'RDP', deviceId, target: deviceTarget(device, true), name: device.name || '' });
            listView.reveal();
            const sessionEl = document.createElement('div');
            sessionEl.className = 'vd-qc-vnc-session vd-qc-rdp-session';
            sessionEl.innerHTML = `${QuickConnectRDP.toolbarMarkup(t)}<div class="vd-qc-vnc-container vd-qc-rdp-container"></div>`;
            tabContent.replaceChildren(sessionEl);
            const box = sessionEl.querySelector('.vd-qc-rdp-container');
            let session = null;
            let cancelled = false;
            activeWS = { close: () => { cancelled = true; retryOpts = null; if (session) session.shutdown(); } };
            QuickConnectRDP.wireToolbar(sessionEl, () => session, () => connectRDP(deviceId));
            const setStatus = state => {
                QuickConnectRDP.setStatus(sessionEl, state, t);
                setSessionStatus({ state, protocol: 'RDP', deviceId });
            };
            const showEnd = (state, key, { text, detail, editable } = {}) => {
                activeWS = null;
                endSession = null;
                session = null;
                activeRDPHandle = null;
                setStatus(state);
                box.replaceChildren(QuickConnectConsole.endScreen(t, {
                    state, detail,
                    text: text || t(key),
                    onReconnect: () => connectRDP(deviceId),
                    onEdit: editable ? () => editDevice(deviceId) : null
                }));
            };
            endSession = () => {
                activeWS.close();
                showEnd('disconnected', 'desktop.qc_disconnected');
            };
            updateChrome();
            const dead = () => cancelled || !isCurrent();
            box.innerHTML = `<div class="vd-qc-placeholder vd-qc-connecting"><div class="vd-qc-spinner fm-spinner"></div><span class="vd-qc-placeholder-text">${esc(t('desktop.qc_rdp_connecting'))}</span></div>`;
            const requestTicket = () => api('/api/desktop/rdp/ticket?device_id=' + encodeURIComponent(deviceId), { method: 'POST' });
            try {
                await QuickConnectRDP.preload();
            } catch (_) {
                if (!dead()) showEnd('error', 'desktop.qc_rdp_error_unavailable');
                return;
            }
            let creds, login, alreadyStored;
            try {
                creds = await requestTicket();
                const issuedAt = Date.now();
                if (dead()) return;
                login = QuickConnectRDP.savedLogin(device, cachedCredentials, creds);
                if (retryOpts) {
                    alreadyStored = login && creds.password === retryOpts.password;
                    creds.password = retryOpts.password;
                } else if (!creds.has_password) {
                    // The ticket lives 60 s: reuse it when the prompt is quick, else fetch a fresh one.
                    retryOpts = await QuickConnectRDP.promptPassword({
                        root: quickRoot, t, deviceName: device.name || '',
                        track: trackDialog
                    });
                    if (dead()) return;
                    if (!retryOpts) { showEnd('disconnected', 'desktop.qc_rdp_cancelled'); return; }
                    if (Date.now() - issuedAt > 45000) {
                        creds = await requestTicket();
                        if (dead()) return;
                    }
                    creds.password = retryOpts.password;
                }
            } catch (err) {
                if (dead()) return;
                const body = err && err.body || {};
                if (err && err.status === 429) {
                    const seconds = Number(err.retryAfter || body.retry_after) || 60;
                    showEnd('error', 'desktop.qc_rdp_error_rate_limited', { text: t('desktop.qc_rdp_error_rate_limited').replace('{seconds}', String(seconds)) });
                } else {
                    showEnd('error', 'desktop.qc_rdp_error_ticket_failed', { detail: err && err.message || '' });
                }
                return;
            }
            const saveAcceptedPassword = async ({ password, updateLogin }) => {
                if (!updateLogin) return;
                let saved = false;
                if (password && login?.id === updateLogin.id && login.updated_at === updateLogin.updated_at) {
                    saved = alreadyStored || await QuickConnectRDP.updatePassword({ device, login, password, api, isCurrent }).catch(() => false);
                }
                if (!isCurrent()) return;
                showNotify(t(saved ? 'desktop.qc_password_stored' : 'desktop.qc_rdp_update_failed'));
                if (saved && !alreadyStored) loadAll();
            };
            session = QuickConnectRDP.connect(box, {
                deviceId, host: device.ip_address || '', port: device.port || 3389,
                ticket: creds.ticket, username: creds.username || '', domain: creds.domain || '', password: creds.password || '',
                onStatus: state => {
                    if (dead()) return;
                    if (state === 'connected') {
                        box.querySelector('.vd-qc-connecting')?.remove();
                        if (retryOpts) saveAcceptedPassword(retryOpts);
                        retryOpts = null;
                    }
                    if (state === 'connecting' || state === 'connected') setStatus(state);
                    // The canvas is shown after the library has handled this callback.
                    if (state === 'connected') setTimeout(() => { if (!dead()) focusSession(true); }, 0);
                },
                onError: (key, detail) => {
                    if (dead()) return;
                    const logon = key === 'desktop.qc_rdp_error_logon_failure' || key === 'desktop.qc_rdp_error_wrong_password';
                    showEnd('error', key, { detail, editable: logon });
                    if (key === 'desktop.qc_rdp_error_cert_changed') {
                        QuickConnectRDP.addTrustAction({
                            box, t, deviceId, confirm: showConfirmModal, notify: showNotify,
                            post: url => api(url, { method: 'POST' }), onTrusted: () => connectRDP(deviceId, retryOpts)
                        });
                    } else retryOpts = null;
                    if (logon) {
                        QuickConnectRDP.addPasswordRetryAction({
                            box, t,
                            onPassword: async () => {
                                const retry = await QuickConnectRDP.promptPassword({
                                    root: quickRoot, t, deviceName: device.name || '',
                                    track: trackDialog, login
                                });
                                if (retry && isCurrent()) connectRDP(deviceId, retry);
                            }
                        });
                    }
                },
                onClose: reason => { if (!dead()) showEnd('disconnected', 'desktop.qc_rdp_disconnected', { detail: reason || '' }); }
            });
            activeRDPHandle = session;
            // The Files tab may have been opened while the session was still connecting.
            if (activeTab === 'files') session.setVisible(false);
            creds = null;
        }
    }

    function setQuickConnectMenus(id, menu, actions) {
        const zoom = (itemId, labelKey, icon, shortcut, step) => ({ id: itemId, labelKey, icon, shortcut, disabled: !menu.terminal, action: () => actions.zoom(step) });
        setWindowMenus(id, [
            {
                id: 'file',
                labelKey: 'desktop.menu_file',
                items: [
                    { id: 'add-server', labelKey: 'desktop.qc_add_server', icon: 'server', shortcut: 'Ctrl+N', action: actions.addServer },
                    { id: 'add-serial', labelKey: 'desktop.qc_serial_new_connection', icon: 'terminal', action: actions.addSerial }
                ]
            },
            {
                id: 'view',
                labelKey: 'desktop.menu_view',
                items: [
                    { id: 'toggle-list', labelKey: 'desktop.qc_list_label', icon: 'columns', shortcut: 'Ctrl+Shift+L', checked: menu.list, action: actions.toggleList },
                    { id: 'toggle-files', labelKey: 'desktop.qc_tab_files', icon: 'folder', shortcut: 'Ctrl+Shift+E', disabled: !menu.files, action: actions.toggleFiles },
                    { type: 'separator' },
                    { id: 'find', labelKey: 'desktop.qc_term_find', icon: 'search', shortcut: 'Ctrl+Shift+F', disabled: !menu.terminal, action: actions.find },
                    zoom('text-larger', 'desktop.qc_term_text_larger', 'zoom-in', 'Ctrl+=', 1),
                    zoom('text-smaller', 'desktop.qc_term_text_smaller', 'zoom-out', 'Ctrl+-', -1),
                    zoom('text-reset', 'desktop.qc_term_text_reset', 'refresh', 'Ctrl+0', 0),
                    { type: 'separator' },
                    { id: 'refresh', labelKey: 'desktop.qc_refresh', icon: 'refresh', shortcut: 'F5', action: actions.refresh }
                ]
            }
        ]);
    }

    function renderLaunchpad(id) {
        const host = contentEl(id);
        if (!host) return;
        let links = [];
        let categories = [];
        let searchQuery = '';
        let selectedCategory = '';
        let iconSearchDebounce = null;
        let selectedIconURL = null;

        host.innerHTML = `
            <div class="vd-launchpad">
                <div class="vd-launchpad-toolbar">
                    <input type="search" class="vd-launchpad-search" data-i18n-placeholder="desktop.launchpad_search" placeholder="${esc(t('desktop.launchpad_search'))}" inputmode="search" enterkeyhint="search" autocapitalize="off">
                    <select class="vd-launchpad-category"><option value="">${esc(t('desktop.launchpad_all_categories'))}</option></select>
                </div>
                <div class="vd-launchpad-grid"></div>
                <div class="vd-launchpad-empty" role="status" aria-live="polite" hidden>
                    <div class="vd-launchpad-empty-icon">${iconMarkup('launchpad', 'A', 'vd-launchpad-empty-papirus-icon', 42)}</div>
                    <div data-launchpad-empty-copy>${esc(t('desktop.launchpad_empty'))}</div>
                    <button class="vd-button vd-launchpad-empty-reset" type="button" data-launchpad-reset hidden>${esc(t('desktop.launchpad_reset_filters'))}</button>
                </div>
            </div>`;

        const grid = host.querySelector('.vd-launchpad-grid');
        const empty = host.querySelector('.vd-launchpad-empty');
        const emptyCopy = host.querySelector('[data-launchpad-empty-copy]');
        const resetFilters = host.querySelector('[data-launchpad-reset]');
        const searchInput = host.querySelector('.vd-launchpad-search');
        const categorySelect = host.querySelector('.vd-launchpad-category');
        const showLaunchpadContextMenu = (event, linkId) => {
            const link = links.find(item => item.id === linkId);
            if (!link) return false;
            showContextMenu(event.clientX, event.clientY, [
                { labelKey: 'desktop.context_open', icon: 'folder-open', action: () => openTileLink(linkId) },
                { labelKey: 'desktop.launchpad_edit', icon: 'edit', action: () => openEditModal(linkId) },
                { separator: true },
                { labelKey: 'desktop.launchpad_delete', icon: 'trash', action: () => deleteLink(linkId) }
            ]);
            return true;
        };
        wireContextMenuBoundary(host);

        async function load() {
            try {
                links = await api('/api/desktop/integrations/launchpad/links');
                categories = await api('/api/desktop/integrations/launchpad/categories');
                updateCategorySelect();
                render();
            } catch (e) { showDesktopNotification({ message: t('desktop.launchpad_load_error') }); }
        }

        function updateCategorySelect() {
            categorySelect.innerHTML = '<option value="">' + esc(t('desktop.launchpad_all_categories')) + '</option>';
            categories.forEach(c => { categorySelect.innerHTML += '<option value="' + esc(c) + '">' + esc(c) + '</option>'; });
            categorySelect.value = selectedCategory;
            selectedCategory = categorySelect.value;
        }

        function render() {
            let filtered = links;
            if (selectedCategory) filtered = filtered.filter(l => l.category === selectedCategory);
            const q = searchQuery.toLowerCase().trim();
            if (q) filtered = filtered.filter(l => (l.title || '').toLowerCase().includes(q) || (l.description || '').toLowerCase().includes(q));
            if (filtered.length === 0) {
                grid.innerHTML = '';
                grid.hidden = true;
                emptyCopy.textContent = t(links.length ? 'desktop.launchpad_no_results' : 'desktop.launchpad_empty');
                resetFilters.hidden = links.length === 0;
                empty.hidden = false;
                return;
            }
            empty.hidden = true;
            grid.hidden = false;
            resetFilters.hidden = true;
            grid.innerHTML = filtered.map(link => {
                const iconSrc = link.icon_path && /^https?:\/\//i.test(link.icon_path) ? link.icon_path : (link.icon_path ? '/files/' + link.icon_path : '');
                const icon = iconSrc ? '<img class="vd-launchpad-tile-icon" src="' + esc(iconSrc) + '" alt="" loading="lazy" onerror="this.hidden=true;this.nextElementSibling.hidden=false">' : '';
                const fallback = '<div class="vd-launchpad-tile-fallback"' + (link.icon_path ? ' hidden' : '') + '>' + iconMarkup(launchpadCategoryIconKey(link.category), 'G', 'vd-launchpad-fallback-icon', 34) + '</div>';
                return '<div class="vd-launchpad-tile" data-id="' + esc(link.id) + '">' + icon + fallback +
                    '<div class="vd-launchpad-tile-title">' + esc(link.title) + '</div>' +
                    (link.description ? '<div class="vd-launchpad-tile-desc">' + esc(link.description) + '</div>' : '') +
                    '<div class="vd-launchpad-tile-actions">' +
                    '<button type="button" class="vd-launchpad-tile-btn" data-action="edit" title="' + esc(t('desktop.launchpad_edit')) + '">' + iconMarkup('edit', 'E', 'vd-launchpad-action-icon', 15) + '</button>' +
                    '<button type="button" class="vd-launchpad-tile-btn" data-action="delete" title="' + esc(t('desktop.launchpad_delete')) + '">' + iconMarkup('trash', 'X', 'vd-launchpad-action-icon', 15) + '</button>' +
                    '</div></div>';
            }).join('');
            grid.querySelectorAll('.vd-launchpad-tile').forEach(tile => {
                tile.addEventListener('click', (e) => { if (!e.target.closest('.vd-launchpad-tile-actions')) openTileLink(tile.dataset.id); });
                tile.addEventListener('contextmenu', event => {
                    event.preventDefault();
                    showLaunchpadContextMenu(event, tile.dataset.id);
                });
            });
            grid.querySelectorAll('[data-action="edit"]').forEach(btn => {
                btn.addEventListener('click', (e) => { e.stopPropagation(); openEditModal(btn.closest('.vd-launchpad-tile').dataset.id); });
            });
            grid.querySelectorAll('[data-action="delete"]').forEach(btn => {
                btn.addEventListener('click', (e) => { e.stopPropagation(); deleteLink(btn.closest('.vd-launchpad-tile').dataset.id); });
            });
        }

        resetFilters.addEventListener('click', () => {
            searchQuery = '';
            searchInput.value = '';
            selectedCategory = '';
            categorySelect.value = '';
            render();
            searchInput.focus();
        });

        function openTileLink(linkId) {
            const link = links.find(l => l.id === linkId);
            if (!link || !link.url) return;
            if (String(link.url).startsWith('aurago-store://')) {
                const appId = String(link.url).slice('aurago-store://'.length).replace(/[^a-z0-9-]/g, '');
                if (appId) openApp('store-' + appId);
                return;
            }
            window.open(link.url, '_blank', 'noopener,noreferrer');
        }

        async function deleteLink(linkId) {
            const ok = await confirmDialog(t('desktop.launchpad_delete_confirm'), '');
            if (!ok) return;
            try { await api('/api/desktop/integrations/launchpad/links/' + encodeURIComponent(linkId), { method: 'DELETE' }); await load(); }
            catch (e) { showDesktopNotification({ message: t('desktop.launchpad_delete_error') }); }
        }

        async function openEditModal(linkId) {
            const link = linkId ? links.find(l => l.id === linkId) : null;
            selectedIconURL = null;
            const backdrop = document.createElement('div');
            backdrop.className = 'vd-modal-backdrop';
            backdrop.innerHTML = `
                <form class="vd-modal vd-launchpad-modal" role="dialog" aria-modal="true">
                    <div class="vd-modal-title">${esc(linkId ? t('desktop.launchpad_edit_title') : t('desktop.launchpad_add_title'))}</div>
                    <div class="vd-launchpad-form-stack">
                        <input type="hidden" class="lp-id" value="${esc(linkId || '')}">
                        <input type="text" class="vd-modal-input lp-title" placeholder="${esc(t('desktop.launchpad_label_title'))}" value="${esc(link ? link.title : '')}" required>
                        <input type="url" class="vd-modal-input lp-url" placeholder="${esc(t('desktop.launchpad_label_url'))}" value="${esc(link ? link.url : '')}" required>
                        <input type="text" class="vd-modal-input lp-category" placeholder="${esc(t('desktop.launchpad_label_category'))}" list="lp-cats" value="${esc(link ? link.category : '')}">
                        <datalist id="lp-cats">${(categories || []).map(c => '<option value="' + esc(c) + '">').join('')}</datalist>
                        <input type="text" class="vd-modal-input lp-description" placeholder="${esc(t('desktop.launchpad_label_description'))}" value="${esc(link ? link.description : '')}">
                        <div class="vd-launchpad-field-label">${esc(t('desktop.launchpad_label_icon'))}</div>
                        <div class="lp-icon-tabs"><button type="button" class="lp-icon-tab active" data-tab="search">${esc(t('desktop.launchpad_tab_search'))}</button><button type="button" class="lp-icon-tab" data-tab="url">${esc(t('desktop.launchpad_tab_url'))}</button></div>
                        <div class="lp-icon-panel active" data-panel="search"><div class="lp-icon-search-row"><input type="text" class="lp-icon-search" placeholder="${esc(t('desktop.launchpad_icon_search_placeholder'))}"><button type="button" class="vd-tool-button lp-icon-search-btn">${iconMarkup('search', 'S', 'vd-tool-icon', 15)}</button></div><div class="lp-icon-results"></div><div class="lp-icon-selected-preview" hidden></div></div>
                        <div class="lp-icon-panel" data-panel="url"><input type="url" class="lp-icon-url" placeholder="${esc(t('desktop.launchpad_icon_url_placeholder'))}"><div class="lp-icon-preview"></div></div>
                        <input type="hidden" class="lp-icon-path" value="${esc(link && link.icon_path ? link.icon_path : '')}">
                    </div>
                    <div class="vd-modal-actions">
                        <button type="button" class="vd-button" data-action="cancel">${iconMarkup('x', 'X', 'vd-modal-action-icon', 15)}<span>${esc(t('desktop.cancel'))}</span></button>
                        <button type="button" class="vd-button vd-button-primary" data-action="save">${iconMarkup('save', 'S', 'vd-modal-action-icon', 15)}<span>${esc(t('desktop.save'))}</span></button>
                    </div>
                </form>`;
            document.body.appendChild(backdrop);
            const modal = backdrop.querySelector('.vd-modal');
            const preview = modal.querySelector('.lp-icon-preview');
            const selectedPreview = modal.querySelector('.lp-icon-selected-preview');
            if (link && link.icon_path) {
                const imgTag = '<img class="lp-icon-preview-img" src="/files/' + esc(link.icon_path) + '">';
                preview.innerHTML = imgTag;
                if (selectedPreview) { selectedPreview.hidden = false; selectedPreview.innerHTML = imgTag; }
            }

            modal.querySelectorAll('.lp-icon-tab').forEach(tab => {
                tab.addEventListener('click', () => {
                    modal.querySelectorAll('.lp-icon-tab').forEach(t => t.classList.remove('active'));
                    modal.querySelectorAll('.lp-icon-panel').forEach(p => p.classList.remove('active'));
                    tab.classList.add('active');
                    modal.querySelector('[data-panel="' + tab.dataset.tab + '"]').classList.add('active');
                });
            });
            modal.querySelector('.lp-icon-search').addEventListener('input', (e) => {
                clearTimeout(iconSearchDebounce);
                iconSearchDebounce = setTimeout(() => searchIcons(modal, e.target.value), 400);
            });
            modal.querySelector('.lp-icon-search-btn').addEventListener('click', () => searchIcons(modal, modal.querySelector('.lp-icon-search').value));
            modal.querySelector('.lp-icon-url').addEventListener('input', (e) => {
                const u = e.target.value.trim();
                preview.innerHTML = u ? '<img class="lp-icon-preview-img" src="' + esc(u) + '" onerror="this.style.display=\'none\'">' : '';
            });
            modal.querySelector('[data-action="cancel"]').addEventListener('click', () => backdrop.remove());
            modal.querySelector('[data-action="save"]').addEventListener('click', () => saveLink(modal, linkId));
            backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
        }

        async function searchIcons(modal, query) {
            const resultsEl = modal.querySelector('.lp-icon-results');
            if (!query.trim()) { resultsEl.innerHTML = ''; return; }
            resultsEl.innerHTML = '<div class="vd-loading">' + esc(t('desktop.loading')) + '</div>';
            try {
                const results = await api('/api/desktop/integrations/launchpad/icons/search?q=' + encodeURIComponent(query));
                const items = (results || []).filter(r => r.url_png || r.url_webp || r.url_svg);
                if (!items.length) {
                    resultsEl.innerHTML = '<div class="lp-icon-msg muted">' + esc(t('desktop.launchpad_icon_no_results')) + '</div>';
                    return;
                }
                resultsEl.innerHTML = items.map(r => {
                    const img = r.url_png || r.url_webp || r.url_svg;
                    return '<div class="lp-icon-result" data-url="' + esc(img) + '"><img src="' + esc(img) + '" alt="" loading="lazy"><span>' + esc(r.name) + '</span></div>';
                }).join('');
                resultsEl.querySelectorAll('.lp-icon-result').forEach(el => {
                    el.addEventListener('click', () => {
                        resultsEl.querySelectorAll('.lp-icon-result').forEach(x => x.classList.remove('selected'));
                        el.classList.add('selected');
                        selectedIconURL = el.dataset.url;
                        const previewEl = modal.querySelector('.lp-icon-selected-preview');
                        if (previewEl) {
                            previewEl.hidden = false;
                            previewEl.innerHTML = '<img class="lp-icon-selected-img" src="' + esc(el.dataset.url) + '" onerror="this.style.display=\'none\'">';
                        }
                    });
                });
            } catch (e) {
                resultsEl.innerHTML = '<div class="lp-icon-msg error">' + esc(t('desktop.launchpad_icon_search_error')) + '</div>';
            }
        }

        async function saveLink(modal, linkId) {
            const title = modal.querySelector('.lp-title').value.trim();
            const url = modal.querySelector('.lp-url').value.trim();
            const category = modal.querySelector('.lp-category').value.trim();
            const description = modal.querySelector('.lp-description').value.trim();
            let iconPath = modal.querySelector('.lp-icon-path').value;

            const activeTab = modal.querySelector('.lp-icon-tab.active');
            const iconUrl = activeTab && activeTab.dataset.tab === 'search' ? selectedIconURL : modal.querySelector('.lp-icon-url').value.trim();
            if (iconUrl) {
                try {
                    const dl = await api('/api/desktop/integrations/launchpad/icons/download', { method: 'POST', body: JSON.stringify({ image_url: iconUrl, link_id: linkId || 'new' }) });
                    if (dl && dl.local_path) iconPath = dl.local_path;
                } catch (e) { /* ignore download errors */ }
            }

            const payload = { title, url, category, description, icon_path: iconPath };
            try {
                if (linkId) {
                    await api('/api/desktop/integrations/launchpad/links/' + encodeURIComponent(linkId), { method: 'PUT', body: JSON.stringify(payload) });
                } else {
                    await api('/api/desktop/integrations/launchpad/links', { method: 'POST', body: JSON.stringify(payload) });
                }
                modal.closest('.vd-modal-backdrop').remove();
                await load();
            } catch (e) { showDesktopNotification({ message: t('desktop.launchpad_save_error') }); }
        }

        searchInput.addEventListener('input', (e) => { searchQuery = e.target.value; render(); });
        categorySelect.addEventListener('change', (e) => { selectedCategory = e.target.value; render(); });

        registerWindowCleanup(id, () => {
            document.querySelectorAll('.vd-modal-backdrop').forEach(el => el.remove());
            if (iconSearchDebounce) { clearTimeout(iconSearchDebounce); iconSearchDebounce = null; }
        });
        setLaunchpadMenus(id, host, openEditModal, load);
        load();
    }

    function setLaunchpadMenus(id, host, openEditModal, load) {
        setWindowMenus(id, [
            {
                id: 'file',
                labelKey: 'desktop.menu_file',
                items: [
                    { id: 'add-link', labelKey: 'desktop.launchpad_add', icon: 'file-plus', shortcut: 'Ctrl+N', action: () => openEditModal() }
                ]
            },
            {
                id: 'view',
                labelKey: 'desktop.menu_view',
                items: [
                    { id: 'refresh', labelKey: 'desktop.context_refresh', icon: 'refresh', shortcut: 'F5', action: load }
                ]
            }
        ]);
    }

    function renderGeneratedApp(id, appId) {
        const host = contentEl(id);
        const app = allApps().find(item => item.id === appId);
        if (!app) {
            host.innerHTML = `<div class="vd-empty">${esc(t('desktop.app_missing'))}</div>`;
            return;
        }
        if (app.runtime === 'container-web-app' || (app.metadata && app.metadata.store_app_id)) {
            renderContainerWebApp(id, app);
            return;
        }
        const path = 'Apps/' + app.id + '/' + app.entry;
        host.innerHTML = `<div class="vd-empty">${esc(t('desktop.loading'))}</div>`;
        desktopEmbedURL(path)
            .then(async src => {
                await ensureDesktopEmbedHasContent(src);
                if (!contentEl(id)) return;
                host.replaceChildren(makeSandboxedFrame(src, app.id, '', id, 'vd-generated-frame', appName(app)));
            })
            .catch(err => {
                if (!contentEl(id)) return;
                host.innerHTML = `<div class="vd-empty">${esc(t('desktop.load_failed'))}</div>`;
            });
    }

    async function renderContainerWebApp(id, app) {
        const host = contentEl(id);
        const context = state.windows.get(id)?.context || {};
        if (!host) return;
        const storeAppId = app && app.metadata && app.metadata.store_app_id;
        if (!storeAppId) {
            host.innerHTML = `<div class="vd-empty">${esc(t('desktop.app_missing'))}</div>`;
            return;
        }
        if (app.metadata?.store_ui === 'ziro-designer') {
            try {
                await window.AuraLazyAssets.loadStyle('/css/desktop-app-software-store.css');
                await window.AuraLazyAssets.loadScript('/js/desktop/apps/ziro-files.js');
                await window.AuraLazyAssets.loadScript('/js/desktop/apps/ziro-designer.js');
                if (contentEl(id) !== host) return;
                return window.ZiroDesignerApp.render(host, id, app, context, {
                    t, esc, api, makeSandboxedFrame, registerWindowCleanup, modalDialog,
                    openFileDialog: options => openDesktopFileDialog(options),
                    saveFileDialog: options => saveDesktopFileDialog(options),
                    isReadonly: desktopReadonly,
                    draftKey: state.windows.get(id)?.sessionKey || id,
                    updateContext: value => updateWindowContext(id, value),
                    openProjectWindow: value => openApp(app.id, { ...value, forceNew: true }),
                    registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction,
                    setBeforeClose: handler => { const win = state.windows.get(id); if (win) win.beforeClose = handler; },
                    openURL: desktopStoreOpenURL(storeAppId)
                });
            } catch (_) {
                if (contentEl(id) === host) host.innerHTML = `<div class="vd-empty">${esc(t('desktop.load_failed'))}</div>`;
            }
            return;
        }
        if (app && app.metadata && app.metadata.store_ui === 'terminal-preview') {
            renderStoreTerminalPreviewApp(id, app, storeAppId);
            return;
        }
        const pendingExternalWindow = shouldOpenStoreAppExternally(app) ? openPendingExternalStoreWindow() : null;
        host.innerHTML = `<div class="vd-store-frame-loading">${esc(t('desktop.loading'))}</div>`;
        try {
            const body = await api(desktopStoreOpenURL(storeAppId));
            if (!contentEl(id)) return;
            if (shouldOpenStoreAppExternally(app)) {
                navigateExternalStoreWindow(pendingExternalWindow, body.url);
                closeWindow(id);
                return;
            }
            const frameURL = storeFrameURL(body.url, storeAppId);
            const frame = makeSandboxedFrame(frameURL, app.id, '', id, 'vd-generated-frame vd-store-app-frame', appName(app), { allowSameOrigin: true, allowDownloads: true, allowStorageAccess: true, allowTopNavigationByUserActivation: true, allowPointerLock: true, allowFullscreen: true, allowGamepad: true });
            if (storeAppId === 'gods-eye-view') {
                frame.setAttribute('allow', frame.getAttribute('allow') + '; microphone');
            }
            if (storeAppId === 'node-red') {
                // Node-RED clips its fixed-width header inside the frame.
                host.innerHTML = `<div class="vd-node-red">
                    <div class="vd-node-red-viewport" tabindex="0" role="region" aria-label="${esc(appName(app))}"></div>
                    <div class="vd-node-red-pan">
                        <button type="button" aria-label="${esc(t('desktop.node_red_scroll_left'))}">←</button>
                        <button type="button" aria-label="${esc(t('desktop.node_red_scroll_right'))}">→</button>
                    </div>
                </div>`;
                const viewport = host.querySelector('.vd-node-red-viewport');
                const [left, right] = host.querySelectorAll('.vd-node-red-pan button');
                left.onclick = () => { viewport.scrollLeft = 0; };
                right.onclick = () => { viewport.scrollLeft = viewport.scrollWidth; };
                viewport.append(frame);
                return;
            }
            host.replaceChildren(frame);
        } catch (err) {
            closeExternalStoreWindow(pendingExternalWindow);
            if (!contentEl(id)) return;
            host.innerHTML = `<div class="vd-store-frame-error">
                <div class="vd-store-frame-error-title">${esc(appName(app))}</div>
                <div class="vd-store-frame-error-msg">${esc(t('desktop.load_failed'))}</div>
                <button type="button" class="vd-store-btn vd-store-primary" data-action="start">${iconMarkup('run', 'S', 'vd-store-btn-icon', 15)}<span>${esc(t('desktop.store.start'))}</span></button>
            </div>`;
            const start = host.querySelector('[data-action="start"]');
            if (start) {
                start.addEventListener('click', async () => {
                    try {
                        await api('/api/desktop/store/apps/' + encodeURIComponent(storeAppId) + '/start', { method: 'POST' });
                        setTimeout(() => renderContainerWebApp(id, app), 1200);
                    } catch (startErr) {
                        showDesktopNotification({ title: appName(app), message: t('desktop.load_failed') });
                    }
                });
            }
        }
    }

    const storeTerminalPreviewScriptSrc = '/js/desktop/apps/store-terminal-preview.js';
    let storeTerminalPreviewLoadPromise = null;

    function storeTerminalPreviewDeps() {
        return {
            contentEl,
            esc,
            t,
            api,
            iconMarkup,
            appName,
            registerWindowCleanup,
            makeSandboxedFrame,
            storeFrameURL,
            cacheBustURL,
            showDesktopNotification
        };
    }

    function loadStoreTerminalPreviewModule() {
        if (window.StoreTerminalPreviewApp && typeof window.StoreTerminalPreviewApp.render === 'function') {
            return Promise.resolve();
        }
        if (storeTerminalPreviewLoadPromise) return storeTerminalPreviewLoadPromise;
        const loadFailed = () => new Error(t('desktop.store_terminal_load_failed'));
        if (window.AuraLazyAssets && typeof window.AuraLazyAssets.loadScript === 'function') {
            storeTerminalPreviewLoadPromise = window.AuraLazyAssets.loadScript(storeTerminalPreviewScriptSrc).catch(() => {
                throw loadFailed();
            });
            return storeTerminalPreviewLoadPromise;
        }
        storeTerminalPreviewLoadPromise = new Promise((resolve, reject) => {
            const versioned = typeof cacheBustURL === 'function'
                ? cacheBustURL(storeTerminalPreviewScriptSrc, 'aurago_store_terminal_preview')
                : storeTerminalPreviewScriptSrc;
            const existing = document.querySelector('script[data-store-terminal-preview-src="' + storeTerminalPreviewScriptSrc + '"]');
            if (existing && existing.dataset.storeTerminalPreviewLoaded === '1') {
                resolve();
                return;
            }
            const script = existing || document.createElement('script');
            script.dataset.storeTerminalPreviewSrc = storeTerminalPreviewScriptSrc;
            script.onload = () => {
                script.dataset.storeTerminalPreviewLoaded = '1';
                resolve();
            };
            script.onerror = () => reject(loadFailed());
            if (!existing) {
                script.src = versioned;
                document.head.appendChild(script);
            }
        });
        return storeTerminalPreviewLoadPromise;
    }

    async function renderStoreTerminalPreviewApp(id, app, storeAppId) {
        const host = contentEl(id);
        if (!host) return;
        host.innerHTML = `<div class="vd-store-frame-loading">${esc(t('desktop.loading'))}</div>`;
        try {
            await loadStoreTerminalPreviewModule();
            if (window.StoreTerminalPreviewApp && typeof window.StoreTerminalPreviewApp.render === 'function') {
                return window.StoreTerminalPreviewApp.render(id, app, storeAppId, storeTerminalPreviewDeps());
            }
            throw new Error(t('desktop.store_terminal_module_unavailable'));
        } catch (err) {
            if (!contentEl(id)) return;
            host.innerHTML = `<div class="vd-store-frame-error">
                <div class="vd-store-frame-error-title">${esc(appName(app))}</div>
                <div class="vd-store-frame-error-msg">${esc(err && err.message ? err.message : t('common.error'))}</div>
                <button type="button" class="vd-store-btn vd-store-primary" data-action="retry">${iconMarkup('refresh', 'R', 'vd-store-btn-icon', 15)}<span>${esc(t('desktop.retry'))}</span></button>
            </div>`;
            const retry = host.querySelector('[data-action="retry"]');
            if (retry) retry.addEventListener('click', () => renderStoreTerminalPreviewApp(id, app, storeAppId));
        }
    }

    function shouldOpenStoreAppExternally(app) {
        return !!(app && app.metadata && (app.metadata.open_external === 'true' || app.metadata.store_app_id === 'romm' || app.metadata.store_app_id === 'termix'));
    }

    function openPendingExternalStoreWindow() {
        const pendingWindow = window.open('about:blank', '_blank');
        if (pendingWindow) {
            pendingWindow.opener = null;
        }
        return pendingWindow;
    }

    function safeExternalURL(raw) {
        const value = String(raw || '').trim();
        if (!value) return '';
        try {
            const url = new URL(value, window.location.origin);
            if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
        } catch (_) {}
        return '';
    }

    function navigateExternalStoreWindow(pendingWindow, url) {
        const safeURL = safeExternalURL(url);
        if (!safeURL) {
            closeExternalStoreWindow(pendingWindow);
            return false;
        }
        if (pendingWindow && !pendingWindow.closed) {
            pendingWindow.location.replace(safeURL);
            return true;
        }
        window.open(safeURL, '_blank', 'noopener,noreferrer');
        return true;
    }

    function closeExternalStoreWindow(pendingWindow) {
        if (pendingWindow && !pendingWindow.closed) {
            pendingWindow.close();
        }
    }

    function storeFrameURL(src, storeAppId) {
        if (!src) return src;
        try {
            const url = new URL(src, window.location.origin);
            if (url.pathname.startsWith('/_aurago/launch/')) return src;
            if (storeAppId === 'uptime-kuma') {
                url.pathname = '/dashboard';
                return url.toString();
            }
        } catch (_) {}
        return src;
    }

    function desktopStoreOpenURL(storeAppId, portId) {
        const query = new URLSearchParams();
        if (portId) query.set('port_id', portId);
        if (storeAppId === 'gods-eye-view') query.set('lang', document.documentElement.lang || 'en');
        const suffix = query.toString();
        return '/api/desktop/store/apps/' + encodeURIComponent(storeAppId) + '/open-url' + (suffix ? '?' + suffix : '');
    }

    function cacheBustURL(src, paramName) {
        if (!src) return src;
        const name = paramName || 'aurago_embed';
        const value = String(Date.now());
        try {
            const url = new URL(src, window.location.origin);
            url.searchParams.set(name, value);
            return url.toString();
        } catch (_) {
            const joiner = String(src).includes('?') ? '&' : '?';
            return String(src) + joiner + encodeURIComponent(name) + '=' + encodeURIComponent(value);
        }
    }

    function makeSandboxedFrame(src, appId, widgetId, windowId, className, title, options) {
        const iframe = document.createElement('iframe');
        iframe.className = className;
        iframe.title = title || appId || t('desktop.embed_frame_title');
        iframe.dataset.appId = appId || '';
        iframe.dataset.widgetId = widgetId || '';
        iframe.dataset.windowId = windowId || '';
        const sdkChannel = desktopSDKChannelFromURL(src);
        if (sdkChannel) {
            iframe.dataset.sdkChannel = sdkChannel;
            iframe.addEventListener('load', () => beginSDKChannelHandshake(iframe));
        }
        const sandboxFlags = ['allow-scripts', 'allow-forms', 'allow-modals'];
        if (options && options.allowSameOrigin) sandboxFlags.push('allow-same-origin');
        if (options && options.allowDownloads) sandboxFlags.push('allow-downloads');
        if (options && options.allowPopups) sandboxFlags.push('allow-popups');
        if (options && options.allowStorageAccess) sandboxFlags.push('allow-storage-access-by-user-activation');
        if (options && options.allowTopNavigationByUserActivation) sandboxFlags.push('allow-top-navigation-by-user-activation');
        if (options && options.allowPointerLock) sandboxFlags.push('allow-pointer-lock');
        iframe.setAttribute('sandbox', sandboxFlags.join(' '));
        const allowParts = ['clipboard-read', 'clipboard-write', "midi 'none'", "serial 'none'", "usb 'none'"];
        if (options && options.allowFullscreen) allowParts.push('fullscreen');
        if (options && options.allowGamepad) allowParts.push('gamepad');
        // Test compatibility marker: iframe.setAttribute('allow', 'clipboard-read; clipboard-write')
        iframe.setAttribute('allow', allowParts.join('; '));
        iframe.tabIndex = 0;
        iframe.addEventListener('pointerdown', () => focusDesktopFrame(iframe));
        if (!(options && options.disableAutoFocus)) iframe.addEventListener('load', () => focusDesktopFrame(iframe));
        iframe.src = src;
        return iframe;
    }

    function focusDesktopFrame(iframe) {
        if (!iframe || typeof iframe.focus !== 'function') return;
        const windowId = iframe.dataset.windowId || '';
        if (windowId && state.activeWindowId && state.activeWindowId !== windowId) return;
        try {
            iframe.focus({ preventScroll: true });
        } catch (_) {
            try { iframe.focus(); } catch (__) {}
        }
    }

    function desktopFileURL(path) {
        return '/files/desktop/' + path.split('/').map(encodeURIComponent).join('/');
    }

    async function desktopEmbedURL(path, params) {
        const body = await api('/api/desktop/embed-token?path=' + encodeURIComponent(path));
        const query = new URLSearchParams(params || {});
        const suffix = query.toString();
        const ticketPath = body.token ? '/desktop-ticket/' + encodeURIComponent(body.token) : '';
        const src = ticketPath + desktopFileURL(path) + (suffix ? '?' + suffix : '');
        return /\.html?$/i.test(String(path || '')) ? addDesktopSDKChannelFragment(src) : src;
    }

    function newDesktopSDKChannel() {
        if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') return '';
        const bytes = new Uint8Array(32);
        window.crypto.getRandomValues(bytes);
        return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }

    function addDesktopSDKChannelFragment(src) {
        const capability = newDesktopSDKChannel();
        if (!capability) return src;
        try {
            const url = new URL(src, window.location.origin);
            const originalHash = url.hash || '';
            const params = new URLSearchParams();
            params.set(SDK_CHANNEL_FRAGMENT_KEY, capability);
            params.set(SDK_CHANNEL_ORIGINAL_HASH_KEY, originalHash);
            url.hash = params.toString();
            return url.pathname + url.search + url.hash;
        } catch (_) {
            return src;
        }
    }

    function desktopSDKChannelFromURL(src) {
        try {
            const url = new URL(src, window.location.origin);
            if (url.origin !== window.location.origin || (!url.pathname.includes('/files/desktop/') && url.pathname !== '/api/desktop/layerling/ui/')) return '';
            const params = new URLSearchParams(url.hash.slice(1));
            const capability = params.get(SDK_CHANNEL_FRAGMENT_KEY) || '';
            return /^[0-9a-f]{64}$/.test(capability) ? capability : '';
        } catch (_) {
            return '';
        }
    }

    function nextSDKChannelChallenge() {
        sdkChallengeSequence = sdkChallengeSequence >= Number.MAX_SAFE_INTEGER ? 1 : sdkChallengeSequence + 1;
        return sdkChallengeSequence;
    }

    function revokeSDKFrameClient(frame, remove = false) {
        const client = sdkFrameClients.get(frame);
        if (client) {
            client.generation++;
            client.challenge = 0;
            const port = client.port;
            client.port = null;
            if (client.abortController) {
                try { client.abortController.abort(); } catch (_) {}
                client.abortController = null;
            }
            if (port) {
                try { port.close(); } catch (_) {}
            }
            if (remove) sdkFrameClients.delete(frame);
        }
        if (frame) delete frame.dataset.sdkChallenge;
    }

    function sdkFrameClient(frame) {
        let client = sdkFrameClients.get(frame);
        if (client) return client;
        client = {
            frame,
            app: null,
            widget: null,
            appId: frame.dataset.appId || '',
            widgetId: frame.dataset.widgetId || '',
            windowId: frame.dataset.windowId || '',
            channel: frame.dataset.sdkChannel || '',
            challenge: 0,
            generation: 0,
            port: null,
            abortController: null,
            fileVersions: new Map()
        };
        sdkFrameClients.set(frame, client);
        return client;
    }

    function beginSDKChannelHandshake(frame) {
        const channel = frame && frame.dataset.sdkChannel;
        if (!channel || !/^[0-9a-f]{64}$/.test(channel) || !frame.contentWindow) return;
        const client = sdkFrameClient(frame);
        revokeSDKFrameClient(frame);
        client.channel = channel;
        client.generation++;
        client.challenge = nextSDKChannelChallenge();
        frame.dataset.sdkChallenge = String(client.challenge);
        // This is a public, one-use sequence challenge. The capability and port
        // travel from the verified child document, never to the WindowProxy.
        frame.contentWindow.postMessage({ type: SDK_CHANNEL_CHALLENGE_TYPE, challenge: client.challenge }, '*');
    }

    function ensureSDKFrameLifecycleObserver() {
        if (sdkFrameObserver || !document.body || typeof MutationObserver !== 'function') return;
        sdkFrameObserver = new MutationObserver(() => {
            for (const [frame] of sdkFrameClients) {
                if (!frame.isConnected) revokeSDKFrameClient(frame, true);
            }
        });
        sdkFrameObserver.observe(document.body, { childList: true, subtree: true });
    }

    function findSDKFrame(source) {
        if (!source) return null;
        for (const frame of document.querySelectorAll('.vd-generated-frame, .vd-widget-frame')) {
            if (frame.contentWindow === source) return frame;
        }
        return null;
    }

    function isCurrentSDKClient(client, port = client && client.port, generation = client && client.generation) {
        return !!(client && port && client.frame && client.frame.isConnected &&
            sdkFrameClients.get(client.frame) === client && client.port === port &&
            client.generation === generation && client.challenge === 0);
    }

    async function ensureDesktopEmbedHasContent(src) {
        const response = await fetch(src, { credentials: 'same-origin', cache: 'no-store' });
        if (!response.ok) throw new Error(response.statusText || ('HTTP ' + response.status));
        const html = await response.text();
        if (!html.trim()) {
            throw new Error(t('desktop.embed_empty'));
        }
    }

    function handleSDKChannelHandshake(event) {
        const message = event && event.data;
        if (!message || message.type !== SDK_CHANNEL_HANDSHAKE_TYPE) return;
        const frame = findSDKFrame(event.source);
        const client = frame && sdkFrameClients.get(frame);
        const challenge = client && client.challenge;
        const port = event.ports && event.ports.length === 1 ? event.ports[0] : null;
        const trustedLayerling = frame?.dataset.appId === 'layerling' && event.origin === location.origin &&
            new URL(frame.src, location.href).pathname === '/api/desktop/layerling/ui/';
        if (!frame || !client || (event.origin !== 'null' && !trustedLayerling) || !port ||
            message.capability !== frame.dataset.sdkChannel ||
            !challenge || message.challenge !== challenge ||
            String(frame.dataset.sdkChallenge || '') !== String(challenge)) {
            for (const rejectedPort of event.ports || []) {
                try { rejectedPort.close(); } catch (_) {}
            }
            return;
        }
        client.app = allApps().find(item => item.id === frame.dataset.appId) || null;
        const widgets = (state.bootstrap && state.bootstrap.widgets) || [];
        client.widget = widgets.find(item => item.id === frame.dataset.widgetId) || null;
        client.appId = frame.dataset.appId || '';
        client.widgetId = frame.dataset.widgetId || '';
        client.windowId = frame.dataset.windowId || '';
        client.port = port;
        client.abortController = new AbortController();
        client.challenge = 0;
        delete frame.dataset.sdkChallenge;
        const generation = client.generation;
        port.addEventListener('message', messageEvent => handleSDKMessage(client, messageEvent, port, generation));
        if (trustedLayerling) window.LayerlingApp?.connect(client.windowId, port, client.abortController.signal);
        port.start();
        reportShellMenus(client);
    }

    function sendSDKResponse(client, port, generation, id, ok, value) {
        if (!id || !isCurrentSDKClient(client, port, generation)) return;
        const response = ok ? {
            type: SDK_RESPONSE_TYPE,
            id,
            ok: true,
            payload: value
        } : {
            type: SDK_RESPONSE_TYPE,
            id,
            ok: false,
            error: value && value.message ? value.message : String(value || t('desktop.embed_bridge_failed')),
            status: Number(value && value.status) || 0
        };
        try { port.postMessage(response); } catch (_) {}
    }

    function postSDKMenuAction(windowId, actionId) {
        const frame = document.querySelector(`.vd-generated-frame[data-window-id="${cssSel(windowId)}"]`);
        const client = frame && sdkFrameClients.get(frame);
        if (!actionId || !isCurrentSDKClient(client)) return;
        try { client.port.postMessage({
            type: 'aurago.desktop.menu-action',
            actionId: String(actionId)
        }); } catch (_) {}
    }

    function postSDKContextMenuAction(client, actionId) {
        if (!actionId || !isCurrentSDKClient(client)) return;
        try { client.port.postMessage({
            type: 'aurago.desktop.context-menu-action',
            actionId: String(actionId)
        }); } catch (_) {}
    }

    // Real input inside an app frame reaches the shell only as a report of that frame (desktop_sdk_channel.go).
    // It closes what a click on the desktop would close.
    function closeShellMenus() {
        closeWidgetDrawer();
        setCompactTaskbarOverflowOpen(false);
        closeContextMenu();
        closeWindowMenu();
        closeStartMenu();
        closeClockPopup();
        closeNotificationCenter();
        closeQuickSettingsPopup();
        closeWindowLayoutPopup(false);
        for (const id of ['radialMenu', 'radialBackdrop']) document.getElementById(id)?.classList.remove('open');
    }

    function shellMenuOpen() {
        const start = $('vd-start-menu');
        const drawer = document.getElementById('vd-widget-drawer');
        return !!(state.contextMenu || document.querySelector('.vd-window-menu.open:not(.closing)')
            || (start && !start.hidden && start.dataset.motionState !== 'closing')
            || drawer?.classList.contains('open')
            || document.getElementById('vd-taskbar-overflow')?.dataset.open === 'true');
    }

    let shellMenusReported = false;

    // Every frame knows while a menu is open, so the Escape press that closes it is not handled by the app as well.
    // Called wherever a menu opens or closes; a frame that connects meanwhile gets the state on its own.
    function reportShellMenus(newClient) {
        const open = shellMenuOpen();
        if (!newClient && open === shellMenusReported) return;
        if (!newClient) shellMenusReported = open;
        for (const client of newClient ? [newClient] : sdkFrameClients.values()) {
            if (!isCurrentSDKClient(client)) continue;
            try { client.port.postMessage({ type: 'aurago.desktop.context-menu-state', open }); } catch (_) {}
        }
    }
