    // The window menus (File, Edit, View, Run): studioMenuModel() builds them for the current window, renderWindowMenus()
    // hands them to the desktop title bar or the global menu bar.

    function studioMenuModel() {
        const hasActiveTab = !!activeTab();
        const hasModified = state.openTabs.some(tab => tab.modified);
        const hasOtherTabs = state.openTabs.some(tab => !tab.pinned && tab !== activeTab());
        const menus = [
            {
                id: 'file',
                labelKey: 'desktop.menu_file',
                items: [
                    { id: 'new-file', label: tr('codeStudio.newFile', 'New File'), icon: 'file-plus', shortcut: 'Ctrl+N', action: bind(createNewFile) },
                    { id: 'new-folder', label: tr('codeStudio.newFolder', 'New Folder'), icon: 'folder-plus', action: bind(createNewFolder) },
                    { id: 'open-file-dialog', labelKey: 'desktop.file_dialog_open', icon: 'folder-open', shortcut: 'Ctrl+O', action: bind(openFileFromDialog) },
                    { id: 'workspace-connect', label: tr('codeStudio.workspaceConnect', 'Connect to SSH Folder…'), icon: 'server', action: bind(() => openConnectDialog()) },
                    ...(workspaceIsRemote() ? [{ id: 'workspace-disconnect', label: tr('codeStudio.workspaceDisconnect', 'Disconnect'), icon: 'x', action: bind(() => switchWorkspace('local')) }] : []),
                    { type: 'separator' },
                    { id: 'save', label: tr('codeStudio.save', 'Save'), icon: 'save', shortcut: 'Ctrl+S', disabled: !hasActiveTab, action: bind(saveCurrentFile) },
                    { id: 'save-all', label: tr('codeStudio.saveAll', 'Save All'), icon: 'save', disabled: !hasModified, action: bind(saveAllFiles) },
                    { id: 'upload', label: tr('codeStudio.upload', 'Upload'), icon: 'upload', action: bind(uploadFile) },
                    { type: 'separator' },
                    { id: 'switch-tab', label: tr('codeStudio.tabPicker', 'Switch tabs'), icon: 'list', shortcut: 'Ctrl+Shift+E', disabled: !hasActiveTab && !state.tabNavigation.closed.length, action: bind(toggleTabPicker) },
                    { id: 'pin-tab', label: pinTabLabel(activeTab()), icon: 'pin', disabled: !isSourceTab(activeTab()), action: bind(() => toggleTabPin()) },
                    { id: 'reopen-tab', label: tr('codeStudio.reopenTab', 'Reopen closed tab'), icon: 'clock', shortcut: 'Alt+Shift+T', disabled: !state.tabNavigation.closed.length, action: bind(() => reopenClosedTab()) },
                    { id: 'close-tab', label: tr('codeStudio.closeTab', 'Close tab'), icon: 'x', disabled: !hasActiveTab, action: bind(() => closeTab(state.activeTabIndex)) },
                    { id: 'close-others', label: tr('codeStudio.closeOthers', 'Close others'), icon: 'x', disabled: !hasOtherTabs, action: bind(() => closeOtherTabs(state.activeTabIndex)) },
                    { id: 'close-saved', label: tr('codeStudio.closeSavedTabs', 'Close saved tabs'), icon: 'x', disabled: !state.openTabs.some(canCloseSavedTab), action: bind(closeSavedTabs) },
                    { id: 'close-all', label: closeAllLabel(), icon: 'x', disabled: !state.openTabs.some(tab => !tab.pinned), action: bind(closeAllTabs) },
                    { type: 'separator' },
                    { id: 'refresh', label: tr('codeStudio.refresh', 'Refresh'), icon: 'refresh', action: bind(() => refreshFiles(state.currentPath)) }
                ]
            },
            {
                id: 'edit',
                labelKey: 'desktop.menu_edit',
                items: [
                    { id: 'search', label: tr('codeStudio.searchFiles', 'Search in Files'), icon: 'search', shortcut: 'Ctrl+Shift+F', checked: state.searchVisible, action: bind(toggleSearch) },
                    { id: 'find', label: tr('codeStudio.findInFile', 'Find in File'), icon: 'search', shortcut: 'Ctrl+F', action: bind(() => openFindWidget(false)) },
                    { id: 'replace', label: tr('codeStudio.replaceInFile', 'Replace in File'), icon: 'edit', shortcut: 'Ctrl+H', action: bind(() => openFindWidget(true)) },
                    { id: 'command-palette', label: tr('codeStudio.commandPalette', 'Command Palette'), icon: 'search', shortcut: 'Ctrl+Shift+P', action: bind(openCommandPalette) },
                    // IDE package 1A
                    { id: 'go-to-line', label: tr('codeStudio.goToLine', 'Go to Line...'), icon: 'search', shortcut: 'Ctrl+G', disabled: !isSourceTab(activeTab()), action: bind(openGoToLine) },
                    { id: 'go-to-symbol', label: tr('codeStudio.goToSymbol', 'Go to Symbol...'), icon: 'list', disabled: !isSourceTab(activeTab()), action: bind(openGoToSymbol) },
                    { id: 'format-document', label: tr('codeStudio.formatDocument', 'Format Document'), icon: 'edit', shortcut: 'Shift+Alt+F', disabled: !isSourceTab(activeTab()) || !canWrite(), action: bind(formatActiveDocument) },
                    { id: 'open-settings', label: tr('codeStudio.openSettings', 'Preferences: Open Settings'), icon: 'settings', action: bind(openEditorSettings) },
                    { type: 'separator' },
                    { id: 'shortcuts', label: tr('codeStudio.keyboardShortcuts', 'Keyboard Shortcuts'), icon: 'help', shortcut: '?', action: bind(showShortcutOverlay) }
                ]
            },
            {
                id: 'view',
                labelKey: 'desktop.menu_view',
                items: [
                    { id: 'sidebar', label: tr('codeStudio.sidebar', 'Sidebar'), icon: 'columns', shortcut: 'Ctrl+B', checked: state.sidebarVisible, action: bind(toggleSidebar) },
                    { id: 'outline', label: tr('codeStudio.outline', 'Outline'), icon: 'list', checked: state.sidebarView === 'outline', action: bind(toggleOutline) },
                    { type: 'separator' },
                    { id: 'panel-problems', label: tr('codeStudio.panelProblems', 'Problems'), icon: 'info', shortcut: 'Ctrl+Shift+M', checked: state.panelVisible && state.activePanel === 'problems', action: bind(() => setActivePanel('problems')) },
                    { id: 'panel-output', label: tr('codeStudio.panelOutput', 'Output'), icon: 'terminal', shortcut: 'Ctrl+Shift+U', checked: state.panelVisible && state.activePanel === 'output', action: bind(() => setActivePanel('output')) },
                    { id: 'panel-terminal', labelKey: 'desktop.menu_terminal', icon: 'terminal', checked: state.panelVisible && state.activePanel === 'terminal', action: bind(() => togglePanel('terminal')) },
                    { id: 'agent-panel', labelKey: 'desktop.menu_agent_panel', icon: 'chat', shortcut: 'Ctrl+Shift+A', checked: state.agentVisible, action: bind(toggleAgentPanel) },
                    { id: 'git-panel', label: tr('codeStudio.gitPanel', 'Git'), icon: 'network', checked: state.gitVisible, action: bind(toggleGitPanel) },
                    { id: 'html-preview', label: tr('codeStudio.previewToggle', 'Toggle HTML Preview'), icon: 'columns', shortcut: 'Ctrl+Shift+V', checked: !!(state.htmlPreview && state.htmlPreview.open), action: bind(togglePreviewPane) }, // Plan B
                    { type: 'separator' },
                    { id: 'split-right', label: tr('codeStudio.splitRight', 'Split Right'), icon: 'columns', checked: state.splitMode === 'right', disabled: !hasActiveTab && !state.splitMode, action: bind(() => splitEditor('right')) },
                    { id: 'split-down', label: tr('codeStudio.splitDown', 'Split Down'), icon: 'layout', checked: state.splitMode === 'down', disabled: !hasActiveTab && !state.splitMode, action: bind(() => splitEditor('down')) },
                    { id: 'zen', label: tr('codeStudio.zenMode', 'Zen Mode'), icon: 'maximize', shortcut: 'Ctrl+K', checked: state.zenMode, action: bind(toggleZenMode) },
                    { type: 'separator' },
                    { id: 'zoom-in', label: tr('codeStudio.zoomIn', 'Zoom In'), icon: 'zoom-in', shortcut: 'Ctrl+=', disabled: state.editorFontSize >= MAX_EDITOR_FONT_SIZE, action: bind(() => adjustEditorZoom(1)) },
                    { id: 'zoom-out', label: tr('codeStudio.zoomOut', 'Zoom Out'), icon: 'zoom-out', shortcut: 'Ctrl+-', disabled: state.editorFontSize <= MIN_EDITOR_FONT_SIZE, action: bind(() => adjustEditorZoom(-1)) },
                    { id: 'zoom-reset', label: tr('codeStudio.zoomReset', 'Reset Zoom'), icon: 'zoom-reset', shortcut: 'Ctrl+0', disabled: state.editorFontSize === DEFAULT_EDITOR_FONT_SIZE, action: bind(resetEditorZoom) }
                ]
            },
            {
                id: 'run',
                labelKey: 'desktop.menu_run',
                items: [
                    { id: 'run-current', label: tr('codeStudio.run', 'Run'), icon: 'run', shortcut: 'F5', disabled: !hasActiveTab, action: bind(runCurrentFile) },
                    { id: 'run-checks', label: tr('codeStudio.runDiagnostics', 'Run Checks'), icon: 'info', action: bind(runDiagnostics) }
                ]
            }
        ];
        menus.forEach(menu => menu.items.forEach(item => { item.disabled = !!item.disabled || policyDisables(item.id); }));
        return menus;
    }

    function renderWindowMenus() {
        if (!state || !state.context || typeof state.context.setWindowMenus !== 'function') return;
        state.context.setWindowMenus(state.windowId, studioMenuModel());
    }
