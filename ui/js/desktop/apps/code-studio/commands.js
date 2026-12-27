    // The commands of Code Studio and the menus built from them. Every control goes through runCommand(id): menus, command
    // search, shortcuts and buttons know only the id. A command is grey while its "when" says no.
    // Besides the fields of registerCommand() an entry can have
    //   checked: () => bool   a tick in the menus; group: true makes it one of several (a radio item)
    //   scope                 where its shortcut works, see shortcuts.js
    //   moreShortcuts, mac    further shortcuts, and those of a Mac, see shortcut-keys.js
    //   words                 what people call it as well; those of the commands below are in command-words.js
    //   needsFile: true       it works on the open file, so that a person learns why it is grey
    //   tabAction: 'find'     or on a tab of another kind whose mount() returned a function of that name
    //   why: () => text       why "when" says no: a key that does nothing looks broken
    //   repeats: true         it runs again and again while its keys are held down; a function says each time if it may
    //   takesKey: place => bool   its keys are only sometimes its own, see commandForKey() in shortcuts.js

    // The first shortcut that can work in this browser becomes the one that is shown. One that the browser keeps works all the
    // same where it lets go of it, in full screen for example. Other parts call this while the bundle loads, before the
    // constants of this one exist.
    function registerStudioCommands(category, commands) {
        commands.forEach(([id, label, options]) => {
            const keys = window.CodeStudioShortcutKeys;
            const [shortcut = '', ...moreShortcuts] = keys.shortcutsOf(options, studioKeyboard());
            const possible = () => (!options.needsFile || isSourceTab(activeTab()) || tabOffers(options.tabAction)) && (!options.when || options.when());
            registerCommand(Object.assign({ category, words: window.CodeStudioCommandWords[id] }, options, {
                id, label, shortcut, moreShortcuts, allShortcuts: keys.allShortcutsOf(options, studioKeyboard()), when: () => !policyDisables(id) && possible()
            }));
        });
    }

    // A tab without a file can offer the same: its editor kind returns a function of that name from mount().
    function tabOffers(name) {
        const tab = name ? activeTab() : null;
        return !!(tab && tab.kindHandle && tab.kindHandle.has(name));
    }

    const noTabOpen = () => tr('codeStudio.noTabOpen', 'No tab is open');
    const editorCommand = (name, options) => Object.assign({ needsFile: true, tabAction: 'editor', writes: true, scope: 'editor', run: () => runEditorCommand(name) }, options);

    registerStudioCommands('file', [
        ['new-file', () => tr('codeStudio.newFile', 'New File'), { icon: 'file-plus', shortcut: 'Ctrl+Alt+N', moreShortcuts: ['Ctrl+N'], run: () => createNewFile() }],
        ['new-folder', () => tr('codeStudio.newFolder', 'New Folder'), { icon: 'folder-plus', run: () => createNewFolder() }],
        ['open-file-dialog', () => tr('codeStudio.openFile', 'Open File…'), {
            icon: 'folder-open', shortcut: 'Ctrl+O', when: () => typeof state.context.openFileDialog === 'function', run: () => openFileFromDialog()
        }],
        ['upload', () => tr('codeStudio.upload', 'Upload'), { icon: 'upload', run: () => uploadFile() }],
        ['workspace-switch', () => tr('codeStudio.switchWorkspace', 'Switch Workspace…'), { icon: 'container', run: () => openWorkspaceMenu() }],
        ['workspace-connect', () => tr('codeStudio.workspaceConnect', 'Connect to SSH Folder…'), { icon: 'server-connect', run: () => openConnectDialog() }],
        ['workspace-reconnect', () => tr('codeStudio.workspaceReconnect', 'Reconnect'), { icon: 'refresh', when: () => workspaceIsRemote(), run: () => workspaceReconnect() }],
        ['workspace-disconnect', () => tr('codeStudio.workspaceDisconnect', 'Disconnect'), { icon: 'disconnect', when: () => workspaceIsRemote(), run: () => switchWorkspace(WS_MODEL.LOCAL_ID) }],
        ['save', () => tr('codeStudio.save', 'Save'), { icon: 'save', shortcut: 'Ctrl+S', run: () => saveCurrentFile() }],
        ['recovery', () => tr('codeStudio.recovery', 'Recovery center'), { icon: 'history', run: () => openRecovery() }],
        ['save-all', () => tr('codeStudio.saveAll', 'Save All'), { icon: 'save-all', why: () => tr('codeStudio.noChanges', 'No changes'), when: () => state.openTabs.some(tab => tab.modified), run: () => saveAllFiles() }],
        ['send-email', () => tr('desktop.email_export', 'Email …'), {
            icon: 'mail', writes: true, needsFile: true, when: () => !activeTab().binary && !!state.emailExport, run: () => { state.emailExport.refresh(); state.emailExport.activate(); }
        }],
        ['refresh', () => tr('codeStudio.refresh', 'Refresh'), { icon: 'refresh', run: () => { filesChangedOnDisk(null, { only: state }); refreshProjects(); return treeIsRead(); } }],
        ['collapse-all', () => tr('codeStudio.collapseAll', 'Collapse all'), { icon: 'collapse-all', why: () => tr('codeStudio.noFolderExpanded', 'No folder is expanded'), when: () => state.expandedDirs.size > 0, run: () => collapseAllDirectories() }],
        ['reveal-file', () => tr('codeStudio.revealFile', 'Show the open file in the tree'), {
            icon: 'reveal', needsFile: true, run: () => revealFileInTree(activeTab().path)
        }],
        ['knowledge', () => tr('codeStudio.knowledge', 'Insights'), {
            icon: 'learnings', when: () => !!window.AuraGoLearnings && typeof window.AuraGoLearnings.open === 'function', run: () => showProjectKnowledge()
        }],
        ['open-settings', () => tr('desktop.app_settings', 'Settings'), { icon: 'settings', shortcut: 'Ctrl+,', run: () => openEditorSettings() }],
        ['color-theme', () => tr('codeStudio.colorTheme', 'Color theme'), { icon: 'theme', words: ['colour scheme', 'syntax highlighting', 'farben', 'syntaxfarben'], run: () => openColorThemePicker() }],
        ['shortcuts', () => tr('codeStudio.keyboardShortcuts', 'Keyboard Shortcuts'), { icon: 'keyboard', shortcut: '?', scope: 'text', run: () => showShortcutOverlay() }]
    ]);

    registerStudioCommands('tabs', [
        ['switch-tab', () => tr('codeStudio.tabPicker', 'Switch tabs'), {
            icon: 'tabs', shortcut: 'Ctrl+Shift+E', why: noTabOpen, when: () => state.openTabs.length > 0 || state.tabNavigation.closed.length > 0, run: () => toggleTabPicker()
        }],
        ['pin-tab', () => pinTabLabel(activeTab()), { icon: 'pin', needsFile: true, run: () => toggleTabPin() }],
        ['reopen-tab', () => tr('codeStudio.reopenTab', 'Reopen closed tab'), {
            icon: 'tab-reopen', shortcut: 'Alt+Shift+T', moreShortcuts: ['Ctrl+Shift+T'], why: () => tr('codeStudio.noClosedTab', 'No tab was closed'),
            when: () => state.tabNavigation.closed.length > 0, run: () => reopenClosedTab()
        }],
        ['close-tab', () => tr('codeStudio.closeTab', 'Close tab'), {
            icon: 'close', shortcut: 'Alt+W', moreShortcuts: ['Ctrl+W'], why: noTabOpen, when: () => !!activeTab(), run: () => closeTab(state.activeTabIndex)
        }],
        ['close-others', () => tr('codeStudio.closeOthers', 'Close others'), {
            icon: 'close-others', why: () => tr('codeStudio.noOtherTab', 'No other tab is open'), when: () => state.openTabs.some(tab => !tab.pinned && tab !== activeTab()), run: () => closeOtherTabs(state.activeTabIndex)
        }],
        ['close-saved', () => tr('codeStudio.closeSavedTabs', 'Close saved tabs'), {
            icon: 'close-saved', why: () => tr('codeStudio.noSavedTab', 'No saved tab is open'), when: () => state.openTabs.some(canCloseSavedTab), run: () => closeSavedTabs()
        }],
        ['close-all', () => closeAllLabel(), { icon: 'close-all', why: noTabOpen, when: () => state.openTabs.some(tab => !tab.pinned), run: () => closeAllTabs() }]
    ]);

    const nothingSearched = () => tr('codeStudio.nothingSearched', 'Search in the file first');
    registerStudioCommands('edit', [
        ['undo', () => tr('codeStudio.undo', 'Undo'), editorCommand('undo', { icon: 'undo', shortcut: 'Ctrl+Z' })],
        ['redo', () => tr('codeStudio.redo', 'Redo'), editorCommand('redo', { icon: 'redo', shortcut: 'Ctrl+Y', moreShortcuts: ['Ctrl+Shift+Z'], mac: 'Ctrl+Shift+Z', repeats: true })],
        ['find', () => tr('codeStudio.findInFile', 'Find in File'), { icon: 'find', shortcut: 'Ctrl+F', needsFile: true, tabAction: 'find', run: () => (tabOffers('find') ? activeTab().kindHandle.call('find') : openFindWidget(false)) }],
        ['replace', () => tr('codeStudio.replaceInFile', 'Replace in File'), { icon: 'replace', shortcut: 'Ctrl+H', mac: 'Ctrl+Alt+F', needsFile: true, tabAction: 'replace', run: () => (tabOffers('replace') ? activeTab().kindHandle.call('replace') : openFindWidget(true)) }],
        ['find-next', () => tr('codeStudio.findNext', 'Next match'), {
            icon: 'change-next', shortcut: 'F3', mac: ['Ctrl+G', 'F3'], repeats: true, why: nothingSearched, when: () => state.findOpen, run: () => refreshFindMatches('next')
        }],
        ['find-previous', () => tr('codeStudio.findPrevious', 'Previous match'), {
            icon: 'change-previous', shortcut: 'Shift+F3', repeats: true, why: nothingSearched, when: () => state.findOpen, run: () => refreshFindMatches('previous')
        }],
        ['search', () => tr('codeStudio.searchFiles', 'Search in Files'), { icon: 'search', shortcut: 'Ctrl+Shift+F', run: () => toggleSearch() }],
        ['format-document', () => tr('codeStudio.formatDocument', 'Format Document'), { icon: 'format', shortcut: 'Shift+Alt+F', writes: true, needsFile: true, run: () => formatActiveDocument() }],
        ['toggle-comment', () => tr('codeStudio.toggleComment', 'Toggle Line Comment'), editorCommand('toggleComment', { icon: 'comment', shortcut: 'Ctrl+/' })],
        ['select-next-occurrence', () => tr('codeStudio.selectNextOccurrence', 'Add Next Match to Selection'), editorCommand('selectNextOccurrence', { icon: 'next-match', shortcut: 'Ctrl+D', writes: false })],
        ['move-line-up', () => tr('codeStudio.moveLineUp', 'Move Line Up'), editorCommand('moveLineUp', { icon: 'change-previous', shortcut: 'Alt+Up' })],
        ['move-line-down', () => tr('codeStudio.moveLineDown', 'Move Line Down'), editorCommand('moveLineDown', { icon: 'change-next', shortcut: 'Alt+Down' })],
        ['copy-line-up', () => tr('codeStudio.copyLineUp', 'Copy Line Up'), editorCommand('copyLineUp', { icon: 'duplicate', shortcut: 'Shift+Alt+Up' })],
        ['copy-line-down', () => tr('codeStudio.copyLineDown', 'Copy Line Down'), editorCommand('copyLineDown', { icon: 'duplicate', shortcut: 'Shift+Alt+Down' })],
        ['delete-line', () => tr('codeStudio.deleteLine', 'Delete Line'), editorCommand('deleteLine', { icon: 'trash', shortcut: 'Ctrl+Shift+K' })],
        ['fold', () => tr('codeStudio.foldRegion', 'Fold'), editorCommand('foldCode', { icon: 'fold', shortcut: 'Ctrl+Shift+[', mac: 'Ctrl+Alt+[', writes: false })],
        ['unfold', () => tr('codeStudio.unfoldRegion', 'Unfold'), editorCommand('unfoldCode', { icon: 'unfold', shortcut: 'Ctrl+Shift+]', mac: 'Ctrl+Alt+]', writes: false })],
        ['lsp-rename', () => tr('codeStudio.lspRenameSymbol', 'Rename Symbol'), { icon: 'rename', shortcut: 'F2', scope: 'editor', writes: true, needsFile: true, run: () => lspRenameSymbolCommand() }],
        ['lsp-quick-fix', () => tr('codeStudio.lspQuickFix', 'Quick Fix…'), { icon: 'quick-fix', shortcut: 'Ctrl+.', scope: 'editor', writes: true, needsFile: true, run: () => lspQuickFixCommand() }]
    ]);

    registerStudioCommands('view', [
        ['home', () => tr('codeStudio.home', 'Home'), { icon: 'home', words: ['start page', 'welcome', 'startseite', 'willkommen'], checked: () => startPageIsShown(), run: () => toggleStartPage() }],
        ['command-palette', () => tr('codeStudio.commandPalette', 'Command Palette'), { icon: 'command', shortcut: 'Ctrl+Shift+P', moreShortcuts: ['F1'], run: () => openCommandSearch('>') }],
        ['layout-code', () => tr('codeStudio.layoutCode', 'Code layout'), { icon: 'code', group: true, checked: () => currentLayout() === 'code', run: () => applyLayout('code') }],
        ['layout-debug', () => tr('codeStudio.layoutDebug', 'Debug layout'), {
            icon: 'debug', group: true, when: () => layoutAvailable('debug'), checked: () => currentLayout() === 'debug', run: () => applyLayout('debug')
        }],
        ['layout-review', () => tr('codeStudio.layoutReview', 'Review layout'), { icon: 'review', group: true, checked: () => currentLayout() === 'review', run: () => applyLayout('review') }],
        ['sidebar', () => tr('codeStudio.dockLeft', 'Left sidebar'), { icon: 'panel-left', shortcut: 'Ctrl+B', checked: () => dockIsVisible('left'), run: () => toggleSidebar() }],
        ['bottom-dock', () => tr('codeStudio.dockBottom', 'Bottom panel'), { icon: 'panel-bottom', shortcut: 'Ctrl+J', checked: () => dockIsVisible('bottom'), run: () => toggleBottomDock() }],
        ['right-dock', () => tr('codeStudio.dockRight', 'Right sidebar'), { icon: 'panel-right', shortcut: 'Ctrl+Alt+B', checked: () => dockIsVisible('right'), run: () => toggleDock('right') }],
        ['outline', () => tr('codeStudio.outline', 'Outline'), { icon: 'outline', checked: () => viewIsVisible('files') && sectionIsOpen('outline'), run: () => toggleOutline() }],
        ['git-panel', () => tr('codeStudio.gitPanel', 'Source control'), { icon: 'git', shortcut: 'Ctrl+Shift+G', checked: () => viewIsVisible('git'), run: () => toggleGitPanel() }],
        ['agent-panel', () => tr('codeStudio.auraView', 'Aura'), { icon: 'spark', shortcut: 'Ctrl+Shift+A', checked: () => viewIsVisible('aura'), run: () => showView('aura', { focus: true }) }],
        ['html-preview', () => tr('codeStudio.previewToggleAny', 'Show or hide the preview'), {
            icon: 'preview', shortcut: 'Ctrl+Shift+V', scope: 'text', checked: () => viewIsVisible('preview'), run: () => togglePreviewPane()
        }],
        ['preview-browser-tab', () => tr('codeStudio.previewOpenTab', 'Preview: Open in Browser Tab'), {
            icon: 'external', needsFile: true, when: () => window.CodeStudioPreviewModel.isPreviewablePath(activeTab().path), run: () => previewOpenInBrowserTabCommand()
        }],
        ['panel-terminal', () => tr('codeStudio.panelTerminal', 'Terminal'), { icon: 'terminal', shortcut: 'Control+`', checked: () => viewIsVisible('terminal'), run: () => toggleTerminal() }],
        ['panel-problems', () => tr('codeStudio.panelProblems', 'Problems'), { icon: 'warning', shortcut: 'Ctrl+Shift+M', checked: () => viewIsVisible('problems'), run: () => showView('problems', { focus: true }) }],
        ['panel-output', () => tr('codeStudio.panelOutput', 'Output'), { icon: 'output', shortcut: 'Ctrl+Shift+U', checked: () => viewIsVisible('output'), run: () => showView('output', { focus: true }) }],
        ['split-right', () => tr('codeStudio.splitRight', 'Split Right'), {
            icon: 'split-right', checked: () => state.splitMode === 'right', why: () => tr('codeStudio.noFileOpen', 'No file open'), when: () => canSplitEditor('right'), run: () => splitEditor('right')
        }],
        ['split-down', () => tr('codeStudio.splitDown', 'Split Down'), {
            icon: 'split-down', checked: () => state.splitMode === 'down', why: () => tr('codeStudio.noFileOpen', 'No file open'), when: () => canSplitEditor('down'), run: () => splitEditor('down')
        }],
        ['toggle-split', () => tr('codeStudio.toggleSplit', 'Toggle Split Editor'), {
            icon: 'split-right', shortcut: 'Ctrl+' + String.fromCharCode(92), why: () => tr('codeStudio.noFileOpen', 'No file open'), when: () => canSplitEditor('right'), run: () => toggleSplitEditor()
        }],
        ['zen', () => tr('codeStudio.zenMode', 'Zen mode'), { icon: 'zen', shortcut: 'Ctrl+K', checked: () => state.zenMode, run: () => toggleZenMode() }],
        ['zoom-in', () => tr('codeStudio.zoomIn', 'Zoom In'), { icon: 'zoom-in', shortcut: 'Ctrl+=',
            repeats: true, why: () => tr('codeStudio.zoomLargest', 'The text cannot get larger'), when: () => state.editorFontSize < MAX_EDITOR_FONT_SIZE, run: () => adjustEditorZoom(1)
        }],
        ['zoom-out', () => tr('codeStudio.zoomOut', 'Zoom Out'), { icon: 'zoom-out', shortcut: 'Ctrl+-',
            repeats: true, why: () => tr('codeStudio.zoomSmallest', 'The text cannot get smaller'), when: () => state.editorFontSize > MIN_EDITOR_FONT_SIZE, run: () => adjustEditorZoom(-1)
        }],
        ['zoom-reset', () => tr('codeStudio.zoomReset', 'Reset Zoom'), { icon: 'zoom-reset', shortcut: 'Ctrl+0',
            why: () => tr('codeStudio.zoomNormal', 'The text has its normal size'), when: () => state.editorFontSize !== DEFAULT_EDITOR_FONT_SIZE, run: () => resetEditorZoom()
        }]
    ]);

    const noProblemKnown = () => tr('codeStudio.noProblemKnown', 'No problem is known');
    registerStudioCommands('go', [
        ['navigate-back', () => tr('codeStudio.navigateBack', 'Go back'), {
            icon: 'back', shortcut: 'Alt+Left', mac: 'Control+-', why: () => tr('codeStudio.noEarlierPlace', 'No earlier place'), when: () => state.tabNavigation.back.length > 0, run: () => navigateTabHistory(-1)
        }],
        ['navigate-forward', () => tr('codeStudio.navigateForward', 'Go forward'), {
            icon: 'forward', shortcut: 'Alt+Right', mac: 'Control+Shift+-', why: () => tr('codeStudio.noLaterPlace', 'No later place'), when: () => state.tabNavigation.forward.length > 0, run: () => navigateTabHistory(1)
        }],
        ['go-to-file', () => tr('codeStudio.goToFile', 'Go to File…'), { icon: 'file', shortcut: 'Ctrl+P', run: () => openCommandSearch('') }],
        ['go-to-symbol', () => tr('codeStudio.goToFileSymbol', 'Go to Symbol in File…'), { icon: 'symbol', shortcut: 'Ctrl+Shift+O', needsFile: true, run: () => openGoToSymbol() }],
        ['go-to-project-symbol', () => tr('codeStudio.goToProjectSymbol', 'Go to Symbol in Project…'), {
            icon: 'symbol', shortcut: 'Alt+T', moreShortcuts: ['Ctrl+T'], mac: ['Control+Alt+T', 'Ctrl+T'], run: () => openCommandSearch('#')
        }],
        ['go-to-line', () => tr('codeStudio.goToLineMenu', 'Go to Line…'), { icon: 'goto-line', shortcut: 'Ctrl+G', mac: 'Control+G', needsFile: true, run: () => openGoToLine() }],
        ['lsp-references', () => tr('codeStudio.lspFindReferences', 'Find All References'), { icon: 'references', shortcut: 'Shift+F12', scope: 'editor', needsFile: true, run: () => lspFindReferencesCommand() }],
        ['next-problem', () => tr('codeStudio.nextProblem', 'Next problem'), { icon: 'change-next', shortcut: 'F8', repeats: true, why: noProblemKnown, when: () => state.problems.length > 0, run: () => nextProblem(1) }],
        ['previous-problem', () => tr('codeStudio.previousProblem', 'Previous problem'), {
            icon: 'change-previous', shortcut: 'Shift+F8', repeats: true, why: noProblemKnown, when: () => state.problems.length > 0, run: () => nextProblem(-1)
        }]
    ]);

    registerStudioCommands('run', [
        ['run-entry', () => runEntryTitle(), {
            icon: 'run', shortcut: 'F5', why: () => whyNotStart(), when: () => !whyNotStart(), run: () => startChosenEntry()
        }],
        ['run-current', () => tr('codeStudio.runCurrent', 'Run current file'), { icon: 'run-file', run: () => runCurrentFile() }],
        ['stop-run', () => stopLabel(), {
            icon: 'stop', shortcut: 'Shift+F5', why: () => whyNotStop(), when: () => somethingCanStop(), run: () => stopWhatRuns()
        }],
        ['run-checks', () => tr('codeStudio.runDiagnostics', 'Run Checks'), { icon: 'check', writes: true, run: () => runDiagnostics() }],
        ['new-terminal', () => tr('codeStudio.newTerminal', 'New Terminal'), { icon: 'terminal-new', run: () => addTerminalSession() }]
    ]);

    registerStudioCommands('git', [
        ['git-toggle-blame', () => tr('codeStudio.gitToggleBlame', 'Git: Toggle Blame'), { icon: 'blame', needsFile: true, run: () => toggleGitBlame() }],
        ['git-file-history', () => tr('codeStudio.gitFileHistory', 'Git: File History'), { icon: 'git-history', needsFile: true, why: gitWhy(), when: () => state.gitIsRepo === true, run: () => showGitFileHistory() }]
    ]);

    // The bottom dock is the terminal most of the time: opening it by key means typing there next.
    function toggleBottomDock() {
        toggleDock('bottom');
        if (dockIsVisible('bottom')) focusView(activeView('bottom'));
    }

    // Shows the terminal and types there. From the terminal the same key leads back to the code.
    function toggleTerminal() {
        const host = viewHost('terminal');
        if (viewIsVisible('terminal') && host && host.contains(document.activeElement)) hideDock('bottom');
        else showView('terminal', { focus: true });
    }

    /* ---- What a command is called ---- */

    function commandCategory(category) {
        const names = {
            file: tr('desktop.menu_file', 'File'), tabs: tr('codeStudio.categoryTabs', 'Tabs'), edit: tr('desktop.menu_edit', 'Edit'), view: tr('desktop.menu_view', 'View'),
            go: tr('codeStudio.menuGo', 'Go to'), run: tr('desktop.menu_run', 'Run'), debug: tr('codeStudio.categoryDebug', 'Debugging'), git: 'Git', aura: tr('codeStudio.auraView', 'Aura'), ai: tr('codeStudio.categoryAI', 'AI in the editor')
        };
        return names[category] || '';
    }

    // Why a command is grey, as far as it is known. Empty while it can run.
    function knownReason(id) {
        const command = commandTable.get(id);
        if (!command || commandAvailable(id)) return '';
        const policy = unavailableReason(id);
        if (policy) return policy;
        if (command.writes && !canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        if (command.needsFile && !isSourceTab(activeTab())) return tr('codeStudio.noFileOpen', 'No file open');
        return command.why ? String(callExtension(`why() of command "${id}"`, command.why, '')) : '';
    }

    // The same with an answer in every case.
    function commandReason(id) {
        return commandTable.has(id) && !commandAvailable(id) ? knownReason(id) || tr('codeStudio.notPossibleNow', 'Not possible right now') : '';
    }

    /* ---- Menus ---- */

    // '-' separates, '?id' leaves the command out while it makes no sense instead of showing it in grey. A command that is
    // not here works on something a menu bar cannot point at (refresh, collapse-all, knowledge); its button is in its view.
    // [label, ids] is a menu inside the menu.
    const STUDIO_MENUS = [
        ['file', () => tr('desktop.menu_file', 'File'), ['new-file', 'new-folder', 'open-file-dialog', 'upload', '-', 'project-new', 'project-clone', '-', 'workspace-switch', 'workspace-connect', '?workspace-reconnect', '?workspace-disconnect', '?workspace-renew',
            '-', 'save', 'save-all', '?reload-from-disk', '?overwrite-on-disk', '?send-email', '-',
            [() => tr('codeStudio.settingsHistory', 'Local history'), ['recovery', 'timeline', '?history-restore', '-', 'history-delete', 'history-delete-all']], '-', '?keep-tab', '?pin-tab', '?move-tab-left', '?move-tab-right', 'close-tab', 'close-others', 'close-saved', 'close-all', 'reopen-tab', '-', 'open-settings', 'color-theme', 'shortcuts']],
        ['edit', () => tr('desktop.menu_edit', 'Edit'), ['undo', 'redo', '?undo-removal', '-', 'find', '?find-next', '?find-previous', '?find-select-all', 'replace', '-', 'search', 'search-replace', '-', [() => tr('codeStudio.menuFileTree', 'In the file tree'), ['tree-cut', 'tree-copy', 'tree-paste', 'tree-duplicate', '-', 'tree-download']], '-', 'toggle-comment', 'format-document', '-', 'expand-selection', 'shrink-selection', 'select-next-occurrence', '-',
            'move-line-up', 'move-line-down', 'copy-line-up', 'copy-line-down', 'delete-line', '-', 'fold', 'unfold', '-', 'lsp-rename', 'lsp-quick-fix', '?ai-edit', 'insert-snippet', '?change-color']],
        ['view', () => tr('desktop.menu_view', 'View'), ['command-palette', 'home', '-', 'layout-code', '?layout-debug', 'layout-review', '-', 'sidebar', 'bottom-dock', 'right-dock', '-', 'outline', 'git-panel', 'tasks-panel',
            'debug-show', 'tests-show', 'agent-panel', 'html-preview', '?preview-browser-tab', '?view-source', '?view-picture', '?view-bytes', '-', '?debug-console-show', '?debug-console-filter', 'panel-terminal', 'panel-problems', 'panel-output', 'tests-results', 'ports-show', 'tools-show', '-', 'split-right', 'split-down', 'toggle-split', 'zen', '-',
            [() => tr('codeStudio.menuInEditor', 'In the editor'), ['toggle-minimap', 'toggle-sticky-scroll', 'toggle-indent-guides', 'toggle-bracket-colors', 'toggle-color-swatches', '-', 'change-marks', 'blame-line', '?git-toggle-blame', '-',
                'toggle-code-hints', 'toggle-reference-counts', 'debug-values', 'toggle-snippets']],
            [() => tr('codeStudio.menuComparison', 'Comparison'), ['diff-file', 'compare-saved', 'compare-with', '-', 'diff-mode', 'diff-fold', 'diff-blank']], '-', 'zoom-in', 'zoom-out', 'zoom-reset']],
        ['go', () => tr('codeStudio.menuGo', 'Go to'), ['navigate-back', 'navigate-forward', 'switch-tab', '-', 'go-to-file', 'go-to-symbol', 'go-to-project-symbol', 'go-to-line', '-', 'lsp-definition', 'lsp-implementation', 'lsp-type-definition', 'lsp-references', 'lsp-call-hierarchy', '-', '?git-file-history', '-', 'filter-files', '?reveal-file', '-',
            'next-problem', 'previous-problem', 'next-change', 'previous-change', '?next-changed-file', '?previous-changed-file', '?next-conflict', '?previous-conflict', '?search-next', '?search-previous', '?task-next', '?task-previous']],
        ['run', () => tr('desktop.menu_run', 'Run'), ['run-entry', 'run-pick', 'run-current', 'run-restart', 'stop-run', '?run-stop-all', '-', 'debug-start', 'debug-pick', 'debug-current', 'debug-test', 'debug-last',
            [() => tr('codeStudio.menuWhileDebugging', 'While debugging'), ['debug-continue', 'debug-over', 'debug-into', 'debug-out', 'debug-cursor', '-', 'debug-stop', '-', 'debug-value-here', 'debug-watch-add', 'debug-explain', '-', 'debug-libraries']],
            [() => tr('codeStudio.menuBreakpoints', 'Breakpoints'), ['breakpoint-toggle', 'breakpoint-edit', 'breakpoint-log', 'breakpoint-function', '-', 'debug-exceptions', '-', 'debug-mute', 'debug-clear']], '-',
            'tests-cursor', 'tests-file', 'tests-all', 'tests-failed', 'tests-on-save', '-',
            'run-checks', '?app-publish', 'port-open', '-', 'run-new-entry', 'run-edit-config', '-', 'new-terminal', 'terminal-split', 'terminal-find', 'terminal-clear']]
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
            if (Array.isArray(entry)) return { label: entry[0](), items: () => commandMenu(entry[1], options) };
            const optional = entry[0] === '?';
            const id = optional ? entry.slice(1) : entry;
            const command = commandTable.get(id);
            if (!command || (optional && !commandAvailable(id))) return null;
            const item = {
                id, label: commandLabel(id), shortcut: shortcutText(command.shortcut), icon: options && options.plain ? '' : command.icon,
                disabled: !commandAvailable(id), reason: knownReason(id), run: () => runCommand(id)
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

    // The same menus for the desktop: it shows them in its global menu bar, where a theme has one. The shortcut is only a
    // hint there, because shortcuts.js takes the keys. The desktop would take them from the shell in the terminal as well.
    function studioMenuModel() {
        const model = items => items.map((item, index) => (item.type === 'separator' ? item : item.items ? { id: 'more-' + index, label: item.label, items: model(item.items()) } : {
            id: item.id, label: item.label, shortcutHint: item.shortcut, disabled: item.disabled, checked: item.checked, action: bind(item.run)
        }));
        return studioMenus().map(menu => ({ id: menu.id, label: menu.label, items: model(menu.items()) }));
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
