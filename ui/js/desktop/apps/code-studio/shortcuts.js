    function isEditableTarget(element) {
        if (!element || element === document.body) return false;
        const tag = String(element.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || element.isContentEditable === true;
    }

    // The terminal belongs to the shell: its keys must not be swallowed by the studio.
    // The class is used on purpose: the studio root itself carries a data-terminal
    // attribute for the stylesheet, which would match every element of the studio.
    function isTerminalTarget(element) {
        return !!(element && typeof element.closest === 'function' && element.closest('.code-studio-terminal'));
    }

    function openCommandPalette() {
        if (window.CodeStudioCommandPalette && typeof window.CodeStudioCommandPalette.toggle === 'function') {
            window.CodeStudioCommandPalette.toggle(state.windowId);
        }
    }

    function wireShortcuts() {
        if (state.shortcutsWired) return;
        state.shortcutsWired = true;
        const instance = state;
        const onKeydown = bindInstance(instance, event => {
            if (!state.root || !studioRoot()) return;
            const activeElement = document.activeElement;
            if (activeElement && !state.root.contains(activeElement)) return;
            const key = String(event.key || '').toLowerCase();
            const mod = event.ctrlKey || event.metaKey;
            const editing = isEditableTarget(event.target) || isEditableTarget(activeElement);
            const inTerminal = isTerminalTarget(event.target) || isTerminalTarget(activeElement);
            const tabKeys = !inTerminal && !event.isComposing && (!editing || event.target.closest?.('[data-editor]'));
            if (tabKeys && !mod && event.altKey && !event.shiftKey && (key === 'arrowleft' || key === 'arrowright')) {
                event.preventDefault();
                navigateTabHistory(key === 'arrowleft' ? -1 : 1);
            } else if (tabKeys && mod && !event.altKey && event.shiftKey && key === 'e') {
                event.preventDefault();
                toggleTabPicker();
            } else if (tabKeys && !mod && event.altKey && event.shiftKey && (key === 't' || event.code === 'KeyT')) {
                event.preventDefault();
                if (!event.repeat) reopenClosedTab();
            } else if (mod && event.shiftKey && key === 'p') {
                event.preventDefault();
                openCommandPalette();
            } else if (mod && !event.shiftKey && key === 'p') {
                event.preventDefault();
                openCommandPalette();
            } else if (mod && !event.shiftKey && key === 's') {
                event.preventDefault();
                saveCurrentFile();
            } else if (mod && event.shiftKey && key === 'f') {
                event.preventDefault();
                if (!state.searchVisible) toggleSearch();
                else {
                    const input = shellPart('[data-search] input[name="q"]');
                    if (input) { input.focus(); input.select(); }
                }
            } else if (mod && !event.shiftKey && key === 'f' && !inTerminal) {
                event.preventDefault();
                openFindWidget(false);
            } else if (mod && !event.shiftKey && key === 'h' && !inTerminal) {
                event.preventDefault();
                openFindWidget(true);
            } else if (mod && event.shiftKey && key === 'm' && !inTerminal) {
                event.preventDefault();
                setActivePanel('problems');
            } else if (mod && event.shiftKey && key === 'u' && !inTerminal) {
                event.preventDefault();
                setActivePanel('output');
            } else if (mod && event.shiftKey && key === 'o' && !inTerminal) {
                event.preventDefault();
                toggleOutline();
            } else if (mod && !event.shiftKey && key === 'j' && !inTerminal) {
                event.preventDefault();
                togglePanel(activePanelView());
            } else if (event.key === 'F8' && !inTerminal) {
                event.preventDefault();
                nextProblem(event.shiftKey ? -1 : 1);
            } else if (event.key === 'F3' && !inTerminal) {
                event.preventDefault();
                if (state.findOpen) refreshFindMatches(event.shiftKey ? 'previous' : 'next');
            } else if (mod && !event.shiftKey && !event.altKey && key === 'g' && !inTerminal) {
                // IDE package 1A: Ctrl+G Go to Line, Ctrl+Backslash toggles the split, Shift+Alt+F Format Document
                event.preventDefault();
                openGoToLine();
            } else if (mod && !event.shiftKey && !event.altKey && (key === '\\' || event.code === 'Backslash') && !inTerminal) {
                event.preventDefault();
                toggleSplitEditor();
            } else if (!mod && event.shiftKey && event.altKey && (key === 'f' || event.code === 'KeyF') && !inTerminal) {
                event.preventDefault();
                formatActiveDocument();
            } else if (mod && event.shiftKey && !event.altKey && (key === 'v' || event.code === 'KeyV') && !inTerminal && (!editing || isCodeEditorTarget(event.target))) {
                // Plan B: Ctrl+Shift+V toggles the HTML preview. Inputs and the terminal keep paste-as-plain-text.
                event.preventDefault();
                togglePreviewPane();
            } else if (mod && event.shiftKey && key === 'a') {
                event.preventDefault();
                if (!state.agentVisible) toggleAgentPanel();
            } else if (mod && key === 'b') {
                event.preventDefault();
                toggleSidebar();
            } else if (mod && key === 'n') {
                event.preventDefault();
                createNewFile();
            } else if (mod && key === 'o') {
                event.preventDefault();
                openFileFromDialog();
            } else if (mod && key === 'k' && !event.shiftKey && !event.altKey) {
                event.preventDefault();
                toggleZenMode();
            } else if (mod && (key === '=' || key === '+')) {
                event.preventDefault();
                adjustEditorZoom(1);
            } else if (mod && (key === '-' || key === '_')) {
                event.preventDefault();
                adjustEditorZoom(-1);
            } else if (mod && key === '0') {
                event.preventDefault();
                resetEditorZoom();
            } else if (event.key === 'F5') {
                event.preventDefault();
                runCurrentFile();
            } else if (event.key === 'Escape') {
                if (state.findOpen) {
                    event.preventDefault();
                    closeFindWidget();
                } else if (state.zenMode) {
                    event.preventDefault();
                    toggleZenMode();
                } else if (state.searchVisible && activeElement && activeElement.closest('[data-search]')) {
                    event.preventDefault();
                    toggleSearch();
                }
            } else if (event.key === '?' && !mod && !event.altKey && !editing) {
                event.preventDefault();
                showShortcutOverlay();
            }
        });
        document.addEventListener('keydown', onKeydown);
        state.disposers.push(() => { document.removeEventListener('keydown', onKeydown); });
    }

    function showShortcutOverlay() {
        const instance = state;
        if (instance.shortcutClose) { instance.shortcutClose(); return; }
        const overlay = document.createElement('div');
        overlay.className = 'cs-shortcut-overlay';
        const sections = [
            { title: tr('codeStudio.shortcutsFile', 'File'), items: [
                { label: tr('codeStudio.newFile', 'New File'), keys: 'Ctrl+N' },
                { label: tr('desktop.file_dialog_open', 'Open'), keys: 'Ctrl+O' },
                { label: tr('codeStudio.tabPicker', 'Switch tabs'), keys: 'Ctrl+Shift+E' },
                { label: tr('codeStudio.reopenTab', 'Reopen closed tab'), keys: 'Alt+Shift+T' },
                { label: tr('codeStudio.navigateBack', 'Go back'), keys: 'Alt+←' },
                { label: tr('codeStudio.navigateForward', 'Go forward'), keys: 'Alt+→' },
                { label: tr('codeStudio.save', 'Save'), keys: 'Ctrl+S' },
                { label: tr('codeStudio.run', 'Run'), keys: 'F5' }
            ]},
            { title: tr('codeStudio.shortcutsEditor', 'Editor'), items: [
                { label: tr('codeStudio.quickOpen', 'Quick open'), keys: 'Ctrl+P' },
                { label: tr('codeStudio.commandPalette', 'Command Palette'), keys: 'Ctrl+Shift+P' },
                { label: tr('codeStudio.searchFiles', 'Search in Files'), keys: 'Ctrl+Shift+F' },
                { label: tr('codeStudio.findInFile', 'Find in File'), keys: 'Ctrl+F' },
                { label: tr('codeStudio.replaceInFile', 'Replace in File'), keys: 'Ctrl+H' },
                { label: tr('codeStudio.findNext', 'Next match'), keys: 'F3' },
                { label: tr('codeStudio.nextProblem', 'Next problem'), keys: 'F8' },
                { label: tr('codeStudio.zoomIn', 'Zoom In'), keys: 'Ctrl+=' },
                { label: tr('codeStudio.zoomOut', 'Zoom Out'), keys: 'Ctrl+-' },
                { label: tr('codeStudio.zoomReset', 'Reset Zoom'), keys: 'Ctrl+0' }
            ]},
            // IDE package 1A
            { title: tr('codeStudio.shortcutsEditing', 'Editing'), items: [
                { label: tr('codeStudio.goToLine', 'Go to Line...'), keys: 'Ctrl+G' },
                { label: tr('codeStudio.goToSymbol', 'Go to Symbol...'), keys: 'Ctrl+P @' },
                { label: tr('codeStudio.formatDocument', 'Format Document'), keys: 'Shift+Alt+F' },
                { label: tr('codeStudio.selectNextOccurrence', 'Add Selection to Next Match'), keys: 'Ctrl+D' },
                { label: tr('codeStudio.addCursor', 'Add Cursor'), keys: 'Ctrl+Click' },
                { label: tr('codeStudio.moveLineUp', 'Move Line Up'), keys: 'Alt+↑' },
                { label: tr('codeStudio.moveLineDown', 'Move Line Down'), keys: 'Alt+↓' },
                { label: tr('codeStudio.copyLineUp', 'Copy Line Up'), keys: 'Shift+Alt+↑' },
                { label: tr('codeStudio.copyLineDown', 'Copy Line Down'), keys: 'Shift+Alt+↓' },
                { label: tr('codeStudio.toggleComment', 'Toggle Line Comment'), keys: 'Ctrl+/' },
                { label: tr('codeStudio.deleteLine', 'Delete Line'), keys: 'Ctrl+Shift+K' },
                { label: tr('codeStudio.foldRegion', 'Fold'), keys: 'Ctrl+Shift+[' },
                { label: tr('codeStudio.unfoldRegion', 'Unfold'), keys: 'Ctrl+Shift+]' },
                { label: tr('codeStudio.toggleSplit', 'Toggle Split Editor'), keys: 'Ctrl+\\' },
                { label: tr('codeStudio.openToSide', 'Open to the Side'), keys: 'Ctrl+P, Ctrl+Enter' },
                // IDE package 2C: language server actions in the editor
                { label: tr('codeStudio.lspFindReferences', 'Find All References'), keys: 'Shift+F12' },
                { label: tr('codeStudio.lspRenameSymbol', 'Rename Symbol'), keys: 'F2' },
                { label: tr('codeStudio.lspQuickFix', 'Quick Fix...'), keys: 'Ctrl+.' }
            ]},
            { title: tr('codeStudio.shortcutsView', 'View'), items: [
                { label: tr('codeStudio.sidebar', 'Sidebar'), keys: 'Ctrl+B' },
                { label: tr('codeStudio.panelProblems', 'Problems'), keys: 'Ctrl+Shift+M' },
                { label: tr('codeStudio.panelOutput', 'Output'), keys: 'Ctrl+Shift+U' },
                { label: tr('codeStudio.panelTerminal', 'Terminal'), keys: 'Ctrl+J' },
                { label: tr('codeStudio.outline', 'Outline'), keys: 'Ctrl+Shift+O' },
                { label: tr('codeStudio.agentChat', 'Agent Chat'), keys: 'Ctrl+Shift+A' },
                { label: tr('codeStudio.zenMode', 'Zen Mode'), keys: 'Ctrl+K' },
                { label: tr('codeStudio.previewToggle', 'Toggle HTML Preview'), keys: 'Ctrl+Shift+V' },
                { label: tr('codeStudio.shortcutsHelp', 'Show keyboard shortcuts'), keys: '?' }
            ]},
            { title: tr('codeStudio.shortcutsExplorer', 'Explorer'), items: [
                { label: tr('codeStudio.treeNavigate', 'Navigate with arrow keys'), keys: '↑ ↓ ← →' },
                { label: tr('codeStudio.renameFile', 'Rename File'), keys: 'F2' },
                { label: tr('desktop.delete', 'Delete'), keys: 'Del' }
            ]}
        ];
        const bodyHtml = sections.map(section => `
            <div class="cs-shortcut-section">
                <h4>${esc(section.title)}</h4>
                ${section.items.map(item => `
                    <div class="cs-shortcut-row">
                        <span>${esc(item.label)}</span>
                        ${item.keys ? `<kbd>${esc(item.keys)}</kbd>` : ''}
                    </div>`).join('')}
            </div>`).join('');
        overlay.innerHTML = `<div class="cs-shortcut-modal" role="dialog" aria-modal="true">
            <div class="cs-shortcut-modal-head">
                <h3>${esc(tr('codeStudio.keyboardShortcuts', 'Keyboard Shortcuts'))}</h3>
                <button type="button" class="cs-icon-button" data-close-overlay title="${esc(tr('desktop.close', 'Close'))}">${esc('×')}</button>
            </div>
            <div class="cs-shortcut-modal-body">${bodyHtml}</div>
        </div>`;
        document.body.appendChild(overlay);
        const releaseFocus = trapDialogFocus(overlay);
        let unregister = () => {};
        const close = () => {
            unregister();
            instance.shortcutClose = null;
            releaseFocus();
            overlay.removeEventListener('keydown', onKey);
            overlay.remove();
        };
        const onKey = event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                close();
            }
        };
        unregister = registerDisposer(close);
        instance.shortcutClose = close;
        overlay.addEventListener('keydown', onKey);
        overlay.querySelector('[data-close-overlay]').addEventListener('click', close);
        overlay.addEventListener('mousedown', event => { if (event.target === overlay) close(); });
        overlay.querySelector('[data-close-overlay]').focus();
    }

    function studioCommandTable() {
        return {
            // Plan C: workspaces
            openConnectDialog: () => openConnectDialog(),
            openWorkspaceSwitcher,
            reconnectWorkspace: () => workspaceReconnect(),
            disconnectWorkspace: () => switchWorkspace('local'),
            switchWorkspace,
            // IDE package 1A
            openToSide,
            toggleSplitEditor,
            openGoToLine,
            openGoToSymbol,
            jumpToLine,
            formatActiveDocument,
            openEditorSettings,
            runEditorCommand,
            toggleZenMode,
            adjustEditorZoom,
            resetEditorZoom,
            saveCurrentFile,
            saveAllFiles,
            toggleTabPicker,
            toggleTabPin: () => toggleTabPin(),
            reopenClosedTab: () => reopenClosedTab(),
            navigateTabHistory,
            closeSavedTabs,
            closeTab,
            closeOtherTabs,
            closeAllTabs,
            toggleSidebar,
            toggleTerminal,
            togglePanel,
            setActivePanel,
            toggleOutline,
            openFindWidget,
            closeFindWidget,
            runDiagnostics,
            nextProblem,
            toggleAgentPanel,
            toggleGitPanel,
            toggleGitBlame,
            showGitFileHistory,
            toggleSearch,
            createNewFile,
            createNewFolder,
            runCurrentFile,
            refreshFiles: () => refreshFiles(state.currentPath),
            uploadFile,
            openFileFromDialog,
            openFile,
            splitEditor,
            showShortcutOverlay,
            collapseAllDirectories,
            // IDE package 2C: language server actions for the command palette
            lspFindReferencesCommand,
            lspRenameSymbolCommand,
            lspQuickFixCommand,
            // Plan B: HTML preview
            togglePreviewPane,
            openPreview,
            closePreviewPane,
            resetPreview,
            previewOpenToSideCommand,
            previewOpenInBrowserTabCommand
        };
    }

    function exposedCommand(name, args, windowId) {
        const table = studioCommandTable();
        const fn = table[name];
        if (typeof fn !== 'function') return undefined;
        return runOnWindow(windowId, () => fn(...(Array.isArray(args) ? args : [])));
    }

    function exposedLoadState(windowId) {
        return runOnWindow(windowId, loadState);
    }

    function exposedSaveState(windowId) {
        return runOnWindow(windowId, saveState);
    }

    function exposedRefreshFiles(path, windowId) {
        return runOnWindow(windowId, () => refreshFiles(path || state.currentPath));
    }

    function exposedOpenFile(path, persist, windowId) {
        return runOnWindow(windowId, () => openFile(path, persist));
    }

    function exposedOpenPath(path, persist, windowId) {
        return runOnWindow(windowId, () => openPath(path, persist));
    }

    function exposedSaveCurrentFile(windowId) {
        return runOnWindow(windowId, saveCurrentFile);
    }

    function exposedOpenFileFromDialog(windowId) {
        return runOnWindow(windowId, openFileFromDialog);
    }

    function exposedUploadFile(windowId) {
        return runOnWindow(windowId, uploadFile);
    }

    function exposedDownloadFile(file, windowId) {
        return runOnWindow(windowId, () => downloadFile(file));
    }

    function exposedParseDiagnostics(output, source, windowId) {
        return runOnWindow(windowId, () => parseDiagnosticOutput(output, source)) || [];
    }

    function exposedKnownFiles(windowId) {
        return runOnWindow(windowId, () => {
            const seen = new Set();
            const files = [];
            const push = entry => {
                if (!entry || entry.type !== 'file' || seen.has(entry.path)) return;
                seen.add(entry.path);
                files.push({ path: entry.path, name: entry.name });
            };
            (state.files || []).forEach(push);
            Object.values(state.treeCache || {}).forEach(list => (list || []).forEach(push));
            return files;
        }) || [];
    }

    // IDE package 1A: the outline symbols of the active file tab, for the palette's '@' mode.
    function exposedDocumentSymbols(windowId) {
        return runOnWindow(windowId, () => {
            const tab = activeTab();
            return isSourceTab(tab) ? scanDocumentSymbols(tab) : [];
        }) || [];
    }

    window.CodeStudioApp = {
        render,
        dispose,
        get state() { return currentInstance(); },
        instances,
        trapDialogFocus,
        api: apiClient,
        isVirtualTab,
        command: exposedCommand,
        knownFiles: exposedKnownFiles,
        documentSymbols: exposedDocumentSymbols,
        loadState: exposedLoadState,
        saveState: exposedSaveState,
        refreshFiles: exposedRefreshFiles,
        openFile: exposedOpenFile,
        openPath: exposedOpenPath,
        openFileFromDialog: exposedOpenFileFromDialog,
        saveCurrentFile: exposedSaveCurrentFile,
        uploadFile: exposedUploadFile,
        downloadFile: exposedDownloadFile,
        parseDiagnostics: exposedParseDiagnostics
    };
    window.CodeStudioApp.dispose = dispose;
    window.CodeStudio = window.CodeStudioApp;
})();
