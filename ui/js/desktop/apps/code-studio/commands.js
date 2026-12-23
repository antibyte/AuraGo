    // The commands of Code Studio and the menus built from them. Every control goes through runCommand(id): menus, palette,
    // shortcuts and buttons know only the id. A command is grey, or missing in the palette, while its "when" says no.
    // Besides the fields of registerCommand() an entry can have
    //   checked: () => bool   a tick in the menus; group: true makes it one of several (a radio item)
    //   scope                 where its shortcut works, see shortcuts.js

    function registerStudioCommands(category, commands) {
        commands.forEach(([id, label, options]) => registerCommand(Object.assign({ category }, options, {
            id, label, when: () => !policyDisables(id) && (!options.when || options.when())
        })));
    }

    const hasSourceTab = () => isSourceTab(activeTab());
    const editorCommand = (name, options) => Object.assign({ when: hasSourceTab, writes: true, scope: 'editor', run: () => runEditorCommand(name) }, options);

    registerStudioCommands('file', [
        ['new-file', () => tr('codeStudio.newFile', 'New File'), { icon: 'file-plus', shortcut: 'Ctrl+N', scope: 'global', run: () => createNewFile() }],
        ['new-folder', () => tr('codeStudio.newFolder', 'New Folder'), { icon: 'folder-plus', run: () => createNewFolder() }],
        ['open-file-dialog', () => tr('codeStudio.openFile', 'Open File…'), {
            icon: 'folder-open', shortcut: 'Ctrl+O', scope: 'global', when: () => typeof state.context.openFileDialog === 'function', run: () => openFileFromDialog()
        }],
        ['upload', () => tr('codeStudio.upload', 'Upload'), { icon: 'upload', run: () => uploadFile() }],
        ['workspace-switch', () => tr('codeStudio.switchWorkspace', 'Switch Workspace…'), { icon: 'container', run: () => openWorkspaceMenu() }],
        ['workspace-connect', () => tr('codeStudio.workspaceConnect', 'Connect to SSH Folder…'), { icon: 'server-connect', run: () => openConnectDialog() }],
        ['workspace-reconnect', () => tr('codeStudio.workspaceReconnect', 'Reconnect'), { icon: 'refresh', when: () => workspaceIsRemote(), run: () => workspaceReconnect() }],
        ['workspace-disconnect', () => tr('codeStudio.workspaceDisconnect', 'Disconnect'), { icon: 'disconnect', when: () => workspaceIsRemote(), run: () => switchWorkspace(WS_MODEL.LOCAL_ID) }],
        ['save', () => tr('codeStudio.save', 'Save'), { icon: 'save', shortcut: 'Ctrl+S', scope: 'global', run: () => saveCurrentFile() }],
        ['save-all', () => tr('codeStudio.saveAll', 'Save All'), { icon: 'save-all', when: () => state.openTabs.some(tab => tab.modified), run: () => saveAllFiles() }],
        ['send-email', () => tr('desktop.email_export', 'Email …'), {
            icon: 'mail', writes: true, when: () => hasSourceTab() && !activeTab().binary && !!state.emailExport, run: () => { state.emailExport.refresh(); state.emailExport.activate(); }
        }],
        ['refresh', () => tr('codeStudio.refresh', 'Refresh'), { icon: 'refresh', run: () => refreshFiles(state.currentPath) }],
        ['collapse-all', () => tr('codeStudio.collapseAll', 'Collapse all'), { icon: 'collapse-all', when: () => state.expandedDirs.size > 0, run: () => collapseAllDirectories() }],
        ['reveal-file', () => tr('codeStudio.revealFile', 'Show the open file in the tree'), {
            icon: 'reveal', when: hasSourceTab, run: () => { showView('files'); return revealInTree(activeTab().path); }
        }],
        ['knowledge', () => tr('codeStudio.knowledge', 'Insights'), {
            icon: 'learnings', when: () => !!window.AuraGoLearnings && typeof window.AuraGoLearnings.open === 'function', run: () => showProjectKnowledge()
        }],
        ['open-settings', () => tr('codeStudio.settingsTitle', 'Editor Settings'), { icon: 'settings', shortcut: 'Ctrl+,', run: () => openEditorSettings() }],
        ['shortcuts', () => tr('codeStudio.keyboardShortcuts', 'Keyboard Shortcuts'), { icon: 'keyboard', shortcut: '?', scope: 'text', run: () => showShortcutOverlay() }]
    ]);

    registerStudioCommands('tabs', [
        ['switch-tab', () => tr('codeStudio.tabPicker', 'Switch tabs'), {
            icon: 'tabs', shortcut: 'Ctrl+Shift+E', scope: 'text', when: () => state.openTabs.length > 0 || state.tabNavigation.closed.length > 0, run: () => toggleTabPicker()
        }],
        ['pin-tab', () => pinTabLabel(activeTab()), { icon: 'pin', when: hasSourceTab, run: () => toggleTabPin() }],
        ['reopen-tab', () => tr('codeStudio.reopenTab', 'Reopen closed tab'), {
            icon: 'tab-reopen', shortcut: 'Alt+Shift+T', scope: 'text', when: () => state.tabNavigation.closed.length > 0, run: () => reopenClosedTab()
        }],
        ['close-tab', () => tr('codeStudio.closeTab', 'Close tab'), { icon: 'close', when: () => !!activeTab(), run: () => closeTab(state.activeTabIndex) }],
        ['close-others', () => tr('codeStudio.closeOthers', 'Close others'), {
            icon: 'close-others', when: () => state.openTabs.some(tab => !tab.pinned && tab !== activeTab()), run: () => closeOtherTabs(state.activeTabIndex)
        }],
        ['close-saved', () => tr('codeStudio.closeSavedTabs', 'Close saved tabs'), { icon: 'close-saved', when: () => state.openTabs.some(canCloseSavedTab), run: () => closeSavedTabs() }],
        ['close-all', () => closeAllLabel(), { icon: 'close-all', when: () => state.openTabs.some(tab => !tab.pinned), run: () => closeAllTabs() }]
    ]);

    registerStudioCommands('edit', [
        ['undo', () => tr('codeStudio.undo', 'Undo'), editorCommand('undo', { icon: 'undo', shortcut: 'Ctrl+Z' })],
        ['redo', () => tr('codeStudio.redo', 'Redo'), editorCommand('redo', { icon: 'redo', shortcut: 'Ctrl+Y' })],
        ['find', () => tr('codeStudio.findInFile', 'Find in File'), { icon: 'find', shortcut: 'Ctrl+F', when: hasSourceTab, run: () => openFindWidget(false) }],
        ['replace', () => tr('codeStudio.replaceInFile', 'Replace in File'), { icon: 'replace', shortcut: 'Ctrl+H', when: hasSourceTab, run: () => openFindWidget(true) }],
        ['find-next', () => tr('codeStudio.findNext', 'Next match'), { icon: 'change-next', shortcut: 'F3', when: () => state.findOpen, run: () => refreshFindMatches('next') }],
        ['find-previous', () => tr('codeStudio.findPrevious', 'Previous match'), { icon: 'change-previous', shortcut: 'Shift+F3', when: () => state.findOpen, run: () => refreshFindMatches('previous') }],
        ['search', () => tr('codeStudio.searchFiles', 'Search in Files'), { icon: 'search', shortcut: 'Ctrl+Shift+F', scope: 'global', run: () => toggleSearch() }],
        ['format-document', () => tr('codeStudio.formatDocument', 'Format Document'), { icon: 'format', shortcut: 'Shift+Alt+F', writes: true, when: hasSourceTab, run: () => formatActiveDocument() }],
        ['toggle-comment', () => tr('codeStudio.toggleComment', 'Toggle Line Comment'), editorCommand('toggleComment', { icon: 'comment', shortcut: 'Ctrl+/' })],
        ['select-next-occurrence', () => tr('codeStudio.selectNextOccurrence', 'Add Selection to Next Match'), editorCommand('selectNextOccurrence', { icon: 'expand-selection', shortcut: 'Ctrl+D', writes: false })],
        ['move-line-up', () => tr('codeStudio.moveLineUp', 'Move Line Up'), editorCommand('moveLineUp', { icon: 'change-previous', shortcut: 'Alt+Up' })],
        ['move-line-down', () => tr('codeStudio.moveLineDown', 'Move Line Down'), editorCommand('moveLineDown', { icon: 'change-next', shortcut: 'Alt+Down' })],
        ['copy-line-up', () => tr('codeStudio.copyLineUp', 'Copy Line Up'), editorCommand('copyLineUp', { icon: 'duplicate', shortcut: 'Shift+Alt+Up' })],
        ['copy-line-down', () => tr('codeStudio.copyLineDown', 'Copy Line Down'), editorCommand('copyLineDown', { icon: 'duplicate', shortcut: 'Shift+Alt+Down' })],
        ['delete-line', () => tr('codeStudio.deleteLine', 'Delete Line'), editorCommand('deleteLine', { icon: 'trash', shortcut: 'Ctrl+Shift+K' })],
        ['fold', () => tr('codeStudio.foldRegion', 'Fold'), editorCommand('foldCode', { icon: 'fold', shortcut: 'Ctrl+Shift+[', writes: false })],
        ['unfold', () => tr('codeStudio.unfoldRegion', 'Unfold'), editorCommand('unfoldCode', { icon: 'unfold', shortcut: 'Ctrl+Shift+]', writes: false })],
        ['lsp-rename', () => tr('codeStudio.lspRenameSymbol', 'Rename Symbol'), { icon: 'rename', shortcut: 'F2', scope: 'editor', writes: true, when: hasSourceTab, run: () => lspRenameSymbolCommand() }],
        ['lsp-quick-fix', () => tr('codeStudio.lspQuickFix', 'Quick Fix...'), { icon: 'quick-fix', shortcut: 'Ctrl+.', scope: 'editor', writes: true, when: hasSourceTab, run: () => lspQuickFixCommand() }]
    ]);

    registerStudioCommands('view', [
        ['command-palette', () => tr('codeStudio.commandPalette', 'Command Palette'), { icon: 'command', shortcut: 'Ctrl+Shift+P', scope: 'global', run: () => openCommandPalette() }],
        ['layout-code', () => tr('codeStudio.layoutCode', 'Code layout'), { icon: 'code', group: true, checked: () => currentLayout() === 'code', run: () => applyLayout('code') }],
        ['layout-debug', () => tr('codeStudio.layoutDebug', 'Debug layout'), {
            icon: 'debug', group: true, when: () => layoutAvailable('debug'), checked: () => currentLayout() === 'debug', run: () => applyLayout('debug')
        }],
        ['layout-review', () => tr('codeStudio.layoutReview', 'Review layout'), { icon: 'review', group: true, checked: () => currentLayout() === 'review', run: () => applyLayout('review') }],
        ['sidebar', () => tr('codeStudio.dockLeft', 'Left sidebar'), { icon: 'panel-left', shortcut: 'Ctrl+B', scope: 'global', checked: () => dockIsVisible('left'), run: () => toggleSidebar() }],
        ['bottom-dock', () => tr('codeStudio.dockBottom', 'Bottom panel'), { icon: 'panel-bottom', shortcut: 'Ctrl+J', scope: 'global', checked: () => dockIsVisible('bottom'), run: () => toggleBottomDock() }],
        ['right-dock', () => tr('codeStudio.dockRight', 'Right sidebar'), { icon: 'panel-right', shortcut: 'Ctrl+Alt+B', scope: 'global', checked: () => dockIsVisible('right'), run: () => toggleDock('right') }],
        ['outline', () => tr('codeStudio.outline', 'Outline'), { icon: 'outline', shortcut: 'Ctrl+Shift+O', checked: () => viewIsVisible('files') && sectionIsOpen('outline'), run: () => toggleOutline() }],
        ['git-panel', () => tr('codeStudio.gitPanel', 'Source Control'), { icon: 'git', shortcut: 'Ctrl+Shift+G', checked: () => viewIsVisible('git'), run: () => toggleGitPanel() }],
        ['agent-panel', () => tr('codeStudio.auraView', 'Aura'), { icon: 'spark', shortcut: 'Ctrl+Shift+A', scope: 'global', checked: () => viewIsVisible('aura'), run: () => showView('aura', { focus: true }) }],
        ['html-preview', () => tr('codeStudio.previewToggle', 'Toggle HTML Preview'), {
            icon: 'preview', shortcut: 'Ctrl+Shift+V', scope: 'text', checked: () => viewIsVisible('preview'), run: () => togglePreviewPane()
        }],
        ['preview-browser-tab', () => tr('codeStudio.previewOpenTab', 'Preview: Open in Browser Tab'), {
            icon: 'external', when: () => hasSourceTab() && window.CodeStudioPreviewModel.isPreviewablePath(activeTab().path), run: () => previewOpenInBrowserTabCommand()
        }],
        ['panel-terminal', () => tr('codeStudio.panelTerminal', 'Terminal'), { icon: 'terminal', checked: () => viewIsVisible('terminal'), run: () => toggleView('terminal') }],
        ['panel-problems', () => tr('codeStudio.panelProblems', 'Problems'), { icon: 'warning', shortcut: 'Ctrl+Shift+M', checked: () => viewIsVisible('problems'), run: () => showView('problems', { focus: true }) }],
        ['panel-output', () => tr('codeStudio.panelOutput', 'Output'), { icon: 'output', shortcut: 'Ctrl+Shift+U', checked: () => viewIsVisible('output'), run: () => showView('output', { focus: true }) }],
        ['split-right', () => tr('codeStudio.splitRight', 'Split Right'), { icon: 'split-right', checked: () => state.splitMode === 'right', run: () => splitEditor('right') }],
        ['split-down', () => tr('codeStudio.splitDown', 'Split Down'), { icon: 'split-down', checked: () => state.splitMode === 'down', run: () => splitEditor('down') }],
        ['toggle-split', () => tr('codeStudio.toggleSplit', 'Toggle Split Editor'), {
            icon: 'split-right', shortcut: 'Ctrl+' + String.fromCharCode(92), when: () => !!state.splitMode || hasSourceTab(), run: () => toggleSplitEditor()
        }],
        ['zen', () => tr('codeStudio.zenMode', 'Zen Mode'), { icon: 'zen', shortcut: 'Ctrl+K', scope: 'global', checked: () => state.zenMode, run: () => toggleZenMode() }],
        ['zoom-in', () => tr('codeStudio.zoomIn', 'Zoom In'), { icon: 'zoom-in', shortcut: 'Ctrl+=', scope: 'global', when: () => state.editorFontSize < MAX_EDITOR_FONT_SIZE, run: () => adjustEditorZoom(1) }],
        ['zoom-out', () => tr('codeStudio.zoomOut', 'Zoom Out'), { icon: 'zoom-out', shortcut: 'Ctrl+-', scope: 'global', when: () => state.editorFontSize > MIN_EDITOR_FONT_SIZE, run: () => adjustEditorZoom(-1) }],
        ['zoom-reset', () => tr('codeStudio.zoomReset', 'Reset Zoom'), { icon: 'zoom-reset', shortcut: 'Ctrl+0', scope: 'global', when: () => state.editorFontSize !== DEFAULT_EDITOR_FONT_SIZE, run: () => resetEditorZoom() }]
    ]);

    registerStudioCommands('go', [
        ['navigate-back', () => tr('codeStudio.navigateBack', 'Go back'), {
            icon: 'back', shortcut: 'Alt+Left', scope: 'text', when: () => state.tabNavigation.back.length > 0, run: () => navigateTabHistory(-1)
        }],
        ['navigate-forward', () => tr('codeStudio.navigateForward', 'Go forward'), {
            icon: 'forward', shortcut: 'Alt+Right', scope: 'text', when: () => state.tabNavigation.forward.length > 0, run: () => navigateTabHistory(1)
        }],
        ['go-to-file', () => tr('codeStudio.quickOpen', 'Quick open'), { icon: 'file', shortcut: 'Ctrl+P', scope: 'global', run: () => openCommandPalette() }],
        ['go-to-symbol', () => tr('codeStudio.goToSymbol', 'Go to Symbol...'), { icon: 'symbol', when: hasSourceTab, run: () => openGoToSymbol() }],
        ['go-to-line', () => tr('codeStudio.goToLine', 'Go to Line...'), { icon: 'goto-line', shortcut: 'Ctrl+G', when: hasSourceTab, run: () => openGoToLine() }],
        ['lsp-references', () => tr('codeStudio.lspFindReferences', 'Find All References'), { icon: 'references', shortcut: 'Shift+F12', scope: 'editor', when: hasSourceTab, run: () => lspFindReferencesCommand() }],
        ['next-problem', () => tr('codeStudio.nextProblem', 'Next problem'), { icon: 'change-next', shortcut: 'F8', when: () => state.problems.length > 0, run: () => nextProblem(1) }],
        ['previous-problem', () => tr('codeStudio.previousProblem', 'Previous problem'), { icon: 'change-previous', shortcut: 'Shift+F8', when: () => state.problems.length > 0, run: () => nextProblem(-1) }]
    ]);

    registerStudioCommands('run', [
        ['run-entry', () => tr('codeStudio.runNamed', 'Run: {{name}}', { name: runEntryLabel(selectedRunEntry()) }), {
            icon: 'run', shortcut: 'F5', scope: 'global', when: () => runEntryAvailable(selectedRunEntry()), run: () => runSelectedEntry()
        }],
        ['run-current', () => tr('codeStudio.runCurrent', 'Run current file'), { icon: 'run-file', run: () => runCurrentFile() }],
        ['stop-run', () => tr('codeStudio.stopRun', 'Stop (Ctrl+C in the terminal)'), { icon: 'stop', writes: true, when: () => !!state.runSession, run: () => stopTerminalRun() }],
        ['run-checks', () => tr('codeStudio.runDiagnostics', 'Run Checks'), { icon: 'check', writes: true, run: () => runDiagnostics() }],
        ['new-terminal', () => tr('codeStudio.newTerminal', 'New Terminal'), { icon: 'terminal-new', run: () => addTerminalSession() }]
    ]);

    registerStudioCommands('git', [
        ['git-toggle-blame', () => tr('codeStudio.gitToggleBlame', 'Git: Toggle Blame'), { icon: 'blame', when: hasSourceTab, run: () => toggleGitBlame() }],
        ['git-file-history', () => tr('codeStudio.gitFileHistory', 'Git: File History'), { icon: 'git-history', when: hasSourceTab, run: () => showGitFileHistory() }]
    ]);

    // The bottom dock is the terminal most of the time: opening it by key means typing there next.
    function toggleBottomDock() {
        toggleDock('bottom');
        if (dockIsVisible('bottom')) focusView(activeView('bottom'));
    }

    /* ---- Menus ---- */

    // '-' separates, '?id' leaves the command out while it makes no sense instead of showing it in grey.
    const STUDIO_MENUS = [
        ['file', () => tr('desktop.menu_file', 'File'), ['new-file', 'new-folder', 'open-file-dialog', 'upload', '-', 'workspace-switch', 'workspace-connect', '?workspace-reconnect', '?workspace-disconnect',
            '-', 'save', 'save-all', '-', 'close-tab', 'close-others', 'close-saved', 'close-all', 'reopen-tab', '-', 'open-settings', 'shortcuts']],
        ['edit', () => tr('desktop.menu_edit', 'Edit'), ['undo', 'redo', '-', 'find', 'replace', 'search', '-', 'toggle-comment', 'format-document', '-', 'select-next-occurrence',
            'move-line-up', 'move-line-down', 'copy-line-up', 'copy-line-down', 'delete-line', '-', 'fold', 'unfold', '-', 'lsp-rename', 'lsp-quick-fix']],
        ['view', () => tr('desktop.menu_view', 'View'), ['command-palette', '-', 'layout-code', '?layout-debug', 'layout-review', '-', 'sidebar', 'bottom-dock', 'right-dock', '-', 'outline', 'git-panel',
            'agent-panel', 'html-preview', '-', 'panel-terminal', 'panel-problems', 'panel-output', '-', 'split-right', 'split-down', 'zen', '-', 'zoom-in', 'zoom-out', 'zoom-reset']],
        ['go', () => tr('codeStudio.menuGo', 'Go to'), ['navigate-back', 'navigate-forward', 'switch-tab', '-', 'go-to-file', 'go-to-symbol', 'go-to-line', '-', 'lsp-references', '-', 'next-problem', 'previous-problem']],
        ['run', () => tr('desktop.menu_run', 'Run'), ['run-entry', 'run-current', 'stop-run', '-', 'run-checks', '-', 'new-terminal']]
    ];

    function commandLabel(id) {
        const command = commandTable.get(id);
        return command ? String(callExtension(`label() of command "${id}"`, command.label, id)) : '';
    }

    // A tooltip that also says why its control cannot be used.
    function titleWithReason(title, id) {
        const reason = unavailableReason(id);
        return reason ? `${title}\n${reason}` : title;
    }

    // Commands as menu items: with icons for context menus and buttons, plain for the menu bar.
    function commandMenu(ids, options) {
        return ids.map(entry => {
            if (entry === '-') return { type: 'separator' };
            const optional = entry[0] === '?';
            const id = optional ? entry.slice(1) : entry;
            const command = commandTable.get(id);
            if (!command || (optional && !commandAvailable(id))) return null;
            const item = {
                id, label: commandLabel(id), shortcut: shortcutText(command.shortcut), icon: options && options.plain ? '' : command.icon,
                disabled: !commandAvailable(id), reason: unavailableReason(id), run: () => runCommand(id)
            };
            if (command.checked) {
                item.type = command.group ? 'radio' : 'checkbox';
                item.checked = !!callExtension(`checked() of command "${id}"`, command.checked, false);
            }
            return item;
        }).filter(Boolean);
    }

    function studioMenus() {
        return STUDIO_MENUS.map(([id, label, commands]) => ({ id, label: label(), items: () => commandMenu(commands, { plain: true }) }));
    }

    // The same menus for the desktop: it shows them in its global menu bar, where a theme has one. The shortcuts stay as
    // they are written, because the desktop compares them with the keys.
    function studioMenuModel() {
        return studioMenus().map(menu => ({
            id: menu.id,
            label: menu.label,
            items: menu.items().map(item => (item.type === 'separator' ? item : {
                id: item.id, label: item.label, shortcut: commandTable.get(item.id).shortcut, disabled: item.disabled, checked: item.checked, action: bind(item.run)
            }))
        }));
    }

    function renderWindowMenus() {
        if (!state || !state.context || typeof state.context.setWindowMenus !== 'function') return;
        // Many things call this, often several in a row. The desktop builds its menu bar anew each time, so once is enough.
        if (state.menuFrame) return;
        const instance = state;
        const draw = bindInstance(instance, () => {
            instance.menuFrame = 0;
            const menus = studioMenuModel();
            const signature = JSON.stringify(menus);
            if (instance.menuSignature === signature) return;
            instance.menuSignature = signature;
            state.context.setWindowMenus(state.windowId, menus);
        });
        instance.menuFrame = requestAnimationFrame(draw);
    }
