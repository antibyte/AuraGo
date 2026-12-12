(function () {
    'use strict';

    let backdrop = null;
    let owner = null;
    let releaseFocus = null;
    let selectedIndex = 0;
    let filteredItems = [];
    let lastQuery = '';

    function esc(value) {
        return String(value == null ? '' : value)
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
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

    function getApp() {
        return window.CodeStudioApp || window.CodeStudio || null;
    }

    function getState() {
        const app = getApp();
        return app && owner && app.instances.get(owner.windowId) === owner ? owner : null;
    }

    function iconMarkup(key, fallback) {
        const state = getState();
        if (state && typeof state.iconMarkup === 'function') return state.iconMarkup(key, fallback, 'cs-cp-papirus-icon', 16);
        return esc(fallback || '');
    }

    function fuzzyMatch(query, text) {
        const q = query.toLowerCase();
        const t = text.toLowerCase();
        if (t.includes(q)) return { match: true, score: t.indexOf(q) === 0 ? 2 : 1 };
        let qi = 0;
        for (let ti = 0; ti < t.length && qi < q.length; ti++) {
            if (t[ti] === q[qi]) qi++;
        }
        return { match: qi === q.length, score: qi === q.length ? 0.5 : 0 };
    }

    function highlightMatch(text, query) {
        if (!query) return esc(text);
        const q = query.toLowerCase();
        const t = text;
        const tl = t.toLowerCase();
        const idx = tl.indexOf(q);
        if (idx >= 0) {
            return esc(t.slice(0, idx)) + '<mark>' + esc(t.slice(idx, idx + q.length)) + '</mark>' + esc(t.slice(idx + q.length));
        }
        let result = '';
        let qi = 0;
        for (let i = 0; i < t.length; i++) {
            if (qi < q.length && t[i].toLowerCase() === q[qi]) {
                result += '<mark>' + esc(t[i]) + '</mark>';
                qi++;
            } else {
                result += esc(t[i]);
            }
        }
        return result;
    }

    function getCommands() {
        const state = getState();
        if (!state) return [];
        const hasTab = !!(state.openTabs && state.openTabs.length);
        const sourceTab = hasTab && !getApp().isVirtualTab(state.openTabs[state.activeTabIndex]);
        const modified = !!(state.openTabs || []).some(tab => tab.modified);
        const activeFile = hasTab ? state.openTabs[state.activeTabIndex] : null;
        const previewable = sourceTab && !!window.CodeStudioPreviewModel && window.CodeStudioPreviewModel.isPreviewablePath(activeFile && activeFile.path);
        const remote = !!state.workspaceId && state.workspaceId !== 'local';
        return [
            { id: 'new-file', label: tr('codeStudio.newFile', 'New File'), shortcut: 'Ctrl+N', icon: 'file-plus', run: 'createNewFile' },
            { id: 'new-folder', label: tr('codeStudio.newFolder', 'New Folder'), icon: 'folder-plus', run: 'createNewFolder' },
            { id: 'open-file', label: tr('desktop.file_dialog_open', 'Open'), shortcut: 'Ctrl+O', icon: 'folder-open', run: 'openFileFromDialog' },
            { id: 'workspace-connect', label: tr('codeStudio.workspaceMenu', 'Workspaces') + ': ' + tr('codeStudio.workspaceConnect', 'Connect to SSH Folder…'), icon: 'server', run: 'openConnectDialog' },
            { id: 'workspace-switch', label: tr('codeStudio.workspaceMenu', 'Workspaces') + '…', icon: 'folder-open', run: 'openWorkspaceSwitcher' },
            { id: 'workspace-reconnect', label: tr('codeStudio.workspaceMenu', 'Workspaces') + ': ' + tr('codeStudio.workspaceReconnect', 'Reconnect'), icon: 'refresh', run: 'reconnectWorkspace', disabled: !remote },
            { id: 'workspace-disconnect', label: tr('codeStudio.workspaceMenu', 'Workspaces') + ': ' + tr('codeStudio.workspaceDisconnect', 'Disconnect'), icon: 'x', run: 'disconnectWorkspace', disabled: !remote },
            { id: 'save', label: tr('codeStudio.save', 'Save'), shortcut: 'Ctrl+S', icon: 'save', run: 'saveCurrentFile', disabled: !hasTab },
            { id: 'save-all', label: tr('codeStudio.saveAll', 'Save All'), icon: 'save', run: 'saveAllFiles', disabled: !modified },
            { id: 'switch-tab', label: tr('codeStudio.tabPicker', 'Switch tabs'), icon: 'list', shortcut: 'Ctrl+Shift+E', run: 'toggleTabPicker', disabled: !hasTab && !state.tabNavigation.closed.length },
            { id: 'pin-tab', label: activeFile?.pinned ? tr('codeStudio.unpinTab', 'Unpin tab') : tr('codeStudio.pinTab', 'Pin tab'), icon: 'pin', run: 'toggleTabPin', disabled: !sourceTab },
            { id: 'reopen-tab', label: tr('codeStudio.reopenTab', 'Reopen closed tab'), icon: 'clock', shortcut: 'Alt+Shift+T', run: 'reopenClosedTab', disabled: !state.tabNavigation.closed.length },
            { id: 'navigate-back', label: tr('codeStudio.navigateBack', 'Go back'), icon: 'arrow-left', shortcut: 'Alt+←', run: 'navigateTabHistory', args: [-1], disabled: !state.tabNavigation.back.length },
            { id: 'navigate-forward', label: tr('codeStudio.navigateForward', 'Go forward'), icon: 'arrow-right', shortcut: 'Alt+→', run: 'navigateTabHistory', args: [1], disabled: !state.tabNavigation.forward.length },
            { id: 'close-tab', label: tr('codeStudio.closeTab', 'Close tab'), icon: 'x', run: 'closeTab', args: [state.activeTabIndex], disabled: !hasTab },
            { id: 'close-others', label: tr('codeStudio.closeOthers', 'Close others'), icon: 'x', run: 'closeOtherTabs', args: [state.activeTabIndex], disabled: !state.openTabs.some(tab => !tab.pinned && tab !== activeFile) },
            { id: 'close-saved', label: tr('codeStudio.closeSavedTabs', 'Close saved tabs'), icon: 'x', run: 'closeSavedTabs', disabled: !state.openTabs.some(tab => !tab.kind && !tab.pinned && !tab.modified && !tab.pendingSave && !tab.pathMutation) },
            { id: 'close-all', label: state.openTabs.some(tab => tab.pinned) ? tr('codeStudio.closeUnpinned', 'Close unpinned tabs') : tr('codeStudio.closeAll', 'Close all'), icon: 'x', run: 'closeAllTabs', disabled: !state.openTabs.some(tab => !tab.pinned) },
            { id: 'run', label: tr('codeStudio.run', 'Run'), shortcut: 'F5', icon: 'run', run: 'runCurrentFile', disabled: !hasTab },
            { id: 'upload', label: tr('codeStudio.upload', 'Upload'), icon: 'upload', run: 'uploadFile' },
            { id: 'refresh', label: tr('codeStudio.refresh', 'Refresh'), icon: 'refresh', run: 'refreshFiles' },
            { id: 'collapse-all', label: tr('codeStudio.collapseAll', 'Collapse all'), icon: 'chevron-up', run: 'collapseAllDirectories' },
            { id: 'toggle-sidebar', label: tr('codeStudio.sidebar', 'Sidebar'), shortcut: 'Ctrl+B', icon: 'columns', run: 'toggleSidebar' },
            { id: 'toggle-outline', label: tr('codeStudio.outline', 'Outline'), shortcut: 'Ctrl+Shift+O', icon: 'list', run: 'toggleOutline' },
            { id: 'toggle-terminal', label: tr('codeStudio.toggleTerminal', 'Toggle Terminal'), icon: 'terminal', run: 'toggleTerminal' },
            { id: 'show-problems', label: tr('codeStudio.panelProblems', 'Problems'), shortcut: 'Ctrl+Shift+M', icon: 'info', run: 'setActivePanel', args: ['problems'] },
            { id: 'show-output', label: tr('codeStudio.panelOutput', 'Output'), shortcut: 'Ctrl+Shift+U', icon: 'terminal', run: 'setActivePanel', args: ['output'] },
            { id: 'run-checks', label: tr('codeStudio.runDiagnostics', 'Run Checks'), icon: 'info', run: 'runDiagnostics' },
            { id: 'find', label: tr('codeStudio.findInFile', 'Find in File'), shortcut: 'Ctrl+F', icon: 'search', run: 'openFindWidget', args: [false], disabled: !hasTab },
            { id: 'replace', label: tr('codeStudio.replaceInFile', 'Replace in File'), shortcut: 'Ctrl+H', icon: 'edit', run: 'openFindWidget', args: [true], disabled: !hasTab },
            // IDE package 1A
            { id: 'go-to-line', label: tr('codeStudio.goToLine', 'Go to Line...'), shortcut: 'Ctrl+G', icon: 'search', run: 'openGoToLine', disabled: !sourceTab },
            { id: 'go-to-symbol', label: tr('codeStudio.goToSymbol', 'Go to Symbol...'), shortcut: '@', icon: 'list', run: 'openGoToSymbol', disabled: !sourceTab },
            { id: 'format-document', label: tr('codeStudio.formatDocument', 'Format Document'), shortcut: 'Shift+Alt+F', icon: 'edit', run: 'formatActiveDocument', disabled: !sourceTab || state.readOnly },
            // IDE package 2C: language server actions on the focused editor (without a ready server they show a notice)
            { id: 'lsp-references', label: tr('codeStudio.lspFindReferences', 'Find All References'), shortcut: 'Shift+F12', icon: 'search', run: 'lspFindReferencesCommand', disabled: !sourceTab },
            { id: 'lsp-rename', label: tr('codeStudio.lspRenameSymbol', 'Rename Symbol'), shortcut: 'F2', icon: 'edit', run: 'lspRenameSymbolCommand', disabled: !sourceTab || state.readOnly },
            { id: 'lsp-quick-fix', label: tr('codeStudio.lspQuickFix', 'Quick Fix...'), shortcut: 'Ctrl+.', icon: 'info', run: 'lspQuickFixCommand', disabled: !sourceTab || state.readOnly },
            { id: 'open-settings', label: tr('codeStudio.openSettings', 'Preferences: Open Settings'), icon: 'settings', run: 'openEditorSettings' },
            { id: 'toggle-split', label: tr('codeStudio.toggleSplit', 'Toggle Split Editor'), shortcut: 'Ctrl+\\', icon: 'columns', run: 'toggleSplitEditor', disabled: !sourceTab },
            // Plan B: HTML preview
            { id: 'preview-side', label: tr('codeStudio.previewOpenSide', 'Preview: Open to the Side'), shortcut: 'Ctrl+Shift+V', icon: 'columns', run: 'previewOpenToSideCommand', disabled: !previewable },
            { id: 'preview-browser-tab', label: tr('codeStudio.previewOpenTab', 'Preview: Open in Browser Tab'), icon: 'layout', run: 'previewOpenInBrowserTabCommand', disabled: !previewable },
            { id: 'fold', label: tr('codeStudio.foldRegion', 'Fold'), shortcut: 'Ctrl+Shift+[', icon: 'list', run: 'runEditorCommand', args: ['foldCode'], disabled: !sourceTab },
            { id: 'unfold', label: tr('codeStudio.unfoldRegion', 'Unfold'), shortcut: 'Ctrl+Shift+]', icon: 'list', run: 'runEditorCommand', args: ['unfoldCode'], disabled: !sourceTab },
            { id: 'select-next-occurrence', label: tr('codeStudio.selectNextOccurrence', 'Add Selection to Next Match'), shortcut: 'Ctrl+D', icon: 'search', run: 'runEditorCommand', args: ['selectNextOccurrence'], disabled: !sourceTab },
            { id: 'move-line-up', label: tr('codeStudio.moveLineUp', 'Move Line Up'), shortcut: 'Alt+Up', icon: 'code', run: 'runEditorCommand', args: ['moveLineUp'], disabled: !sourceTab || state.readOnly },
            { id: 'move-line-down', label: tr('codeStudio.moveLineDown', 'Move Line Down'), shortcut: 'Alt+Down', icon: 'code', run: 'runEditorCommand', args: ['moveLineDown'], disabled: !sourceTab || state.readOnly },
            { id: 'copy-line-up', label: tr('codeStudio.copyLineUp', 'Copy Line Up'), shortcut: 'Shift+Alt+Up', icon: 'copy', run: 'runEditorCommand', args: ['copyLineUp'], disabled: !sourceTab || state.readOnly },
            { id: 'copy-line-down', label: tr('codeStudio.copyLineDown', 'Copy Line Down'), shortcut: 'Shift+Alt+Down', icon: 'copy', run: 'runEditorCommand', args: ['copyLineDown'], disabled: !sourceTab || state.readOnly },
            { id: 'toggle-comment', label: tr('codeStudio.toggleComment', 'Toggle Line Comment'), shortcut: 'Ctrl+/', icon: 'code', run: 'runEditorCommand', args: ['toggleComment'], disabled: !sourceTab || state.readOnly },
            { id: 'delete-line', label: tr('codeStudio.deleteLine', 'Delete Line'), shortcut: 'Ctrl+Shift+K', icon: 'trash', run: 'runEditorCommand', args: ['deleteLine'], disabled: !sourceTab || state.readOnly },
            { id: 'toggle-agent', label: tr('codeStudio.agentChat', 'Agent Chat'), shortcut: 'Ctrl+Shift+A', icon: 'chat', run: 'toggleAgentPanel' },
            { id: 'toggle-git', label: tr('codeStudio.gitPanel', 'Source Control'), icon: 'network', run: 'toggleGitPanel' },
            { id: 'git-toggle-blame', label: tr('codeStudio.gitToggleBlame', 'Git: Toggle Blame'), icon: 'info', run: 'toggleGitBlame', disabled: !sourceTab },
            { id: 'git-file-history', label: tr('codeStudio.gitFileHistory', 'Git: File History'), icon: 'list', run: 'showGitFileHistory', disabled: !sourceTab },
            { id: 'toggle-search', label: tr('codeStudio.searchFiles', 'Search in Files'), shortcut: 'Ctrl+Shift+F', icon: 'search', run: 'toggleSearch' },
            { id: 'split-right', label: tr('codeStudio.splitRight', 'Split Right'), icon: 'columns', run: 'splitEditor', args: ['right'], disabled: !hasTab },
            { id: 'split-down', label: tr('codeStudio.splitDown', 'Split Down'), icon: 'layout', run: 'splitEditor', args: ['down'], disabled: !hasTab },
            { id: 'toggle-zen', label: tr('codeStudio.zenMode', 'Toggle Zen Mode'), shortcut: 'Ctrl+K', icon: 'maximize', run: 'toggleZenMode' },
            { id: 'zoom-in', label: tr('codeStudio.zoomIn', 'Zoom In'), shortcut: 'Ctrl+=', icon: 'zoom-in', run: 'adjustEditorZoom', args: [1] },
            { id: 'zoom-out', label: tr('codeStudio.zoomOut', 'Zoom Out'), shortcut: 'Ctrl+-', icon: 'zoom-out', run: 'adjustEditorZoom', args: [-1] },
            { id: 'zoom-reset', label: tr('codeStudio.zoomReset', 'Reset Zoom'), shortcut: 'Ctrl+0', icon: 'zoom-reset', run: 'resetEditorZoom' },
            { id: 'shortcuts', label: tr('codeStudio.keyboardShortcuts', 'Keyboard Shortcuts'), shortcut: '?', icon: 'help', run: 'showShortcutOverlay' }
        ].filter(cmd => !cmd.disabled && !(state.readOnly && ['createNewFile', 'createNewFolder', 'saveCurrentFile', 'saveAllFiles', 'runCurrentFile', 'uploadFile'].includes(cmd.run)) && !(!sourceTab && ['saveCurrentFile', 'runCurrentFile', 'splitEditor'].includes(cmd.run)));
    }

    function fileLabel(path) {
        return String(path || '').split('/').filter(Boolean).pop() || path;
    }

    function getFileItems() {
        const state = getState();
        if (!state) return [];
        const app = getApp();
        const seen = new Set();
        const items = [];
        const push = (path, type, icon) => {
            if (!path || seen.has(path)) return;
            seen.add(path);
            items.push({ id: type + ':' + path, label: fileLabel(path), path, icon, type });
        };
        (state.openTabs || []).filter(tab => !app.isVirtualTab(tab)).forEach(tab => push(tab.path, 'file', 'file'));
        (state.recentFiles || []).slice(0, 8).forEach(path => push(path, 'recent', 'clock'));
        const known = app && typeof app.knownFiles === 'function' ? app.knownFiles(owner.windowId) : [];
        known.forEach(entry => push(entry.path, 'file', 'file'));
        return items;
    }

    // IDE package 1A: ':' and '@' modes. The active tab is a file tab when it has no kind (Git diffs have one).
    function activePaletteTab() {
        const state = getState();
        const tab = state && state.openTabs ? state.openTabs[state.activeTabIndex] : null;
        return tab && !tab.kind ? tab : null;
    }

    function activeLineCount(tab) {
        const view = tab.focusedView || tab.view;
        if (view && view.state && view.state.doc) return view.state.doc.lines;
        return String(tab.content || '').split('\n').length;
    }

    function goToLineItems(rest) {
        const tab = activePaletteTab();
        if (!tab) return [{ type: 'hint', id: 'hint', icon: 'search', label: tr('codeStudio.noFileOpen', 'No file open') }];
        const count = activeLineCount(tab);
        const match = /^\s*(\d+)\s*(?:[:,]\s*(\d+)\s*)?$/.exec(rest);
        if (!match) {
            return [{ type: 'hint', id: 'hint', icon: 'search', label: tr('codeStudio.goToLineHint', 'Type a line number between 1 and {{count}}. Add :column to jump to a column.', { count }) }];
        }
        const line = Math.min(Math.max(1, Number(match[1])), count);
        const column = match[2] ? Math.max(1, Number(match[2])) : 0;
        return [{
            type: 'goto-line',
            id: 'goto-line',
            icon: 'search',
            line,
            column: column || 1,
            label: column
                ? tr('codeStudio.goToLineColumnItem', 'Go to line {{line}}, column {{column}}', { line, column })
                : tr('codeStudio.goToLineItem', 'Go to line {{line}}', { line })
        }];
    }

    function symbolItems(rest) {
        const app = getApp();
        if (!activePaletteTab() || !owner) return [{ type: 'hint', id: 'hint', icon: 'list', label: tr('codeStudio.noFileOpen', 'No file open') }];
        const symbols = app && typeof app.documentSymbols === 'function' ? app.documentSymbols(owner.windowId) : [];
        const query = String(rest || '').trim();
        const items = symbols.map((symbol, index) => ({
            type: 'symbol',
            id: 'symbol:' + index,
            icon: 'list',
            label: symbol.name,
            detail: symbol.kind + ' · ' + tr('codeStudio.cursorPosition', 'Ln {{line}}, Col {{column}}', { line: symbol.line, column: symbol.column }),
            line: symbol.line,
            column: symbol.column,
            score: query ? fuzzyMatch(query, symbol.name) : { match: true, score: 1 }
        })).filter(item => item.score.match);
        if (query) items.sort((a, b) => b.score.score - a.score.score);
        return items.length ? items : [{ type: 'hint', id: 'hint', icon: 'list', label: tr('codeStudio.noOutline', 'No symbols found in this file.') }];
    }

    function getAllItems() {
        const commands = getCommands().map(cmd => ({ ...cmd, type: 'command' }));
        return [...commands, ...getFileItems()];
    }

    function executeItem(item, origin, toSide) {
        const app = getApp();
        if (!app || !item || (!origin || app.instances.get(origin.windowId) !== origin)) return;
        // IDE package 1A: line and symbol targets jump in the active editor; hints do nothing.
        if (item.type === 'hint') return;
        if (item.type === 'goto-line' || item.type === 'symbol') {
            if (typeof app.command === 'function') app.command('jumpToLine', [item.line, item.column], origin.windowId);
            return;
        }
        if (item.type === 'file' || item.type === 'recent') {
            if (toSide && typeof app.command === 'function') {
                app.command('openToSide', [item.path], origin.windowId);
                return;
            }
            if (typeof app.command === 'function') app.command('openFile', [item.path], origin.windowId);
            else if (typeof app.openFile === 'function') app.openFile(item.path, true, origin.windowId);
            return;
        }
        if (item.run && typeof app.command === 'function') {
            app.command(item.run, item.args || [], origin.windowId);
        }
    }

    function renderPalette(windowId, initialQuery) {
        if (backdrop) closePalette();
        const app = getApp();
        owner = app && (windowId ? app.instances.get(windowId) : app.state);
        if (!owner) return;
        backdrop = document.createElement('div');
        backdrop.className = 'cs-command-palette-backdrop';
        backdrop.innerHTML = `<div class="cs-command-palette" role="dialog" aria-modal="true" aria-label="${esc(tr('codeStudio.commandPalette', 'Command Palette'))}">
            <div class="cs-command-palette-input">
                <span class="cs-cp-icon">${iconMarkup('search', '>')}</span>
                <input type="text" placeholder="${esc(tr('codeStudio.cpPlaceholder', 'Search files, commands, tabs...'))}" autocomplete="off" spellcheck="false" inputmode="search" enterkeyhint="search" autocapitalize="off">
                <kbd class="cs-cp-hint">Esc</kbd>
            </div>
            <div class="cs-command-palette-results" data-cp-results role="listbox"></div>
        </div>`;
        document.body.appendChild(backdrop);
        releaseFocus = getApp().trapDialogFocus(backdrop);

        const input = backdrop.querySelector('input');
        const resultsEl = backdrop.querySelector('[data-cp-results]');

        selectedIndex = 0;
        // IDE package 1A: Ctrl+G opens the palette with ':' and Go to Symbol with '@'.
        lastQuery = typeof initialQuery === 'string' ? initialQuery : '';
        input.value = lastQuery;
        filteredItems = lastQuery ? filterItems(lastQuery) : getAllItems();
        renderResults(resultsEl, lastQuery);

        input.addEventListener('input', () => {
            lastQuery = input.value.trim();
            filteredItems = filterItems(lastQuery);
            selectedIndex = 0;
            renderResults(resultsEl, lastQuery);
        });

        input.addEventListener('keydown', event => {
            if (event.key === 'ArrowDown') {
                event.preventDefault();
                selectedIndex = Math.min(selectedIndex + 1, filteredItems.length - 1);
                renderResults(resultsEl, lastQuery);
                scrollToSelected(resultsEl);
            } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                selectedIndex = Math.max(selectedIndex - 1, 0);
                renderResults(resultsEl, lastQuery);
                scrollToSelected(resultsEl);
            } else if (event.key === 'Enter') {
                event.preventDefault();
                const item = filteredItems[selectedIndex];
                if (item && item.type !== 'hint') {
                    const origin = owner;
                    closePalette();
                    // IDE package 1A: Ctrl+Enter opens a file in the other split pane.
                    executeItem(item, origin, event.ctrlKey || event.metaKey);
                }
            } else if (event.key === 'Escape') {
                event.preventDefault();
                closePalette();
            }
        });

        backdrop.addEventListener('mousedown', event => {
            if (event.target === backdrop) closePalette();
        });

        requestAnimationFrame(() => {
            if (!input.isConnected) return;
            input.focus();
            input.setSelectionRange(input.value.length, input.value.length);
        });
    }

    function filterItems(query) {
        // IDE package 1A: ':' goes to a line of the active file, '@' to one of its symbols.
        if (query.startsWith(':')) return goToLineItems(query.slice(1));
        if (query.startsWith('@')) return symbolItems(query.slice(1));
        const items = getAllItems();
        if (!query) return items;
        return items
            .map(item => {
                const labelMatch = fuzzyMatch(query, item.label);
                const pathMatch = item.path ? fuzzyMatch(query, item.path) : { match: false, score: 0 };
                const best = labelMatch.score >= pathMatch.score ? labelMatch : pathMatch;
                return { ...item, _match: best, _labelMatch: labelMatch };
            })
            .filter(item => item._match.match)
            .sort((a, b) => b._match.score - a._match.score);
    }

    function renderResults(container, query) {
        if (!filteredItems.length) {
            container.innerHTML = `<div class="cs-cp-empty">${esc(tr('codeStudio.noResults', 'No results found'))}</div>`;
            return;
        }

        const commands = filteredItems.filter(i => i.type === 'command');
        const files = filteredItems.filter(i => i.type === 'file' || i.type === 'recent');
        // IDE package 1A: results of the ':' and '@' modes
        const targets = filteredItems.filter(i => i.type === 'goto-line' || i.type === 'symbol' || i.type === 'hint');

        let html = '';
        if (targets.length) {
            const symbolMode = String(query || '').startsWith('@');
            html += `<div class="cs-cp-section-label">${esc(symbolMode ? tr('codeStudio.symbols', 'Symbols') : tr('codeStudio.goToLine', 'Go to Line...'))}</div>`;
            targets.forEach(item => {
                html += renderItem(item, filteredItems.indexOf(item), item.type === 'symbol' ? String(query || '').slice(1).trim() : '');
            });
        }
        if (commands.length) {
            html += `<div class="cs-cp-section-label">${esc(tr('codeStudio.commands', 'Commands'))}</div>`;
            commands.forEach(item => {
                html += renderItem(item, filteredItems.indexOf(item), query);
            });
        }
        if (files.length) {
            html += `<div class="cs-cp-section-label">${esc(tr('codeStudio.files', 'Files'))}</div>`;
            files.forEach(item => {
                html += renderItem(item, filteredItems.indexOf(item), query);
            });
        }
        container.innerHTML = html;

        container.querySelectorAll('.cs-cp-item').forEach(el => {
            el.addEventListener('click', () => {
                const idx = Number(el.dataset.index);
                if (filteredItems[idx] && filteredItems[idx].type !== 'hint') {
                    const item = filteredItems[idx];
                    const origin = owner;
                    closePalette();
                    executeItem(item, origin);
                }
            });
            el.addEventListener('mouseenter', () => {
                selectedIndex = Number(el.dataset.index);
                container.querySelectorAll('.cs-cp-item').forEach(item => item.classList.toggle('selected', Number(item.dataset.index) === selectedIndex));
            });
        });
    }

    function renderItem(item, index, query) {
        const isSelected = index === selectedIndex;
        const glyph = item.icon === 'file' ? '{ }' : item.icon === 'clock' ? '⏱' : '>';
        const iconHtml = `<span class="cs-cp-item-icon">${iconMarkup(item.icon || 'tools', glyph)}</span>`;
        const shortcutHtml = item.shortcut ? `<span class="cs-cp-item-shortcut">${esc(item.shortcut)}</span>` : '';
        const detail = item.path || item.detail;
        const pathHtml = detail ? `<span class="cs-cp-item-path">${esc(detail)}</span>` : '';
        return `<button type="button" class="cs-cp-item${isSelected ? ' selected' : ''}${item.type === 'hint' ? ' cs-cp-hint' : ''}" data-index="${index}" role="option" aria-selected="${isSelected ? 'true' : 'false'}">
            ${iconHtml}
            <span class="cs-cp-item-label">${highlightMatch(item.label, query)}</span>
            ${pathHtml}
            ${shortcutHtml}
        </button>`;
    }

    function scrollToSelected(container) {
        const selected = container.querySelector('.cs-cp-item.selected');
        if (selected) selected.scrollIntoView({ block: 'nearest' });
    }

    function closePalette(windowId) {
        if (windowId && owner?.windowId !== windowId) return;
        if (backdrop) {
            backdrop.remove();
            backdrop = null;
            if (releaseFocus) releaseFocus();
            releaseFocus = null;
        }
        owner = null;
        filteredItems = [];
    }

    function togglePalette(windowId) {
        if (backdrop && (!windowId || owner?.windowId === windowId)) closePalette();
        else renderPalette(windowId);
    }

    function refreshPalette(windowId) {
        if (!backdrop || owner?.windowId !== windowId) return;
        filteredItems = filterItems(lastQuery);
        selectedIndex = 0;
        renderResults(backdrop.querySelector('[data-cp-results]'), lastQuery);
    }

    window.CodeStudioCommandPalette = {
        open: renderPalette,
        close: closePalette,
        toggle: togglePalette,
        refresh: refreshPalette
    };
})();
