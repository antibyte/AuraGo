    // Status bar: container, workspace and branch on the left, cursor, language and zoom on the right, plus the
    // short messages (flashStatus) that replace the file name for a moment.

    function renderStatus(message) {
        const statusEl = shellPart('[data-statusbar]');
        if (!statusEl) return;
        if (message === undefined && state.statusMessage) message = state.statusMessage;
        const tab = activeTab();
        const lang = tab ? tab.language || '' : '';
        const lineInfo = tab ? cursorPositionText(tab) : '';
        const modifiedCount = state.openTabs.filter(item => item.modified).length;
        const leftItems = [];
        const remote = workspaceIsRemote();
        const chipFocused = !!document.activeElement && statusEl.contains(document.activeElement) && document.activeElement.matches('[data-status-remote]');
        leftItems.push(workspaceStatusChipMarkup()); // Plan C: the workspace chip sits at the far left
        if (!remote) leftItems.push(`<span class="cs-status-item cs-status-container" title="${esc(containerStatusLabel())}"><span class="cs-status-dot" data-status="${esc(state.containerStatus || 'unknown')}"></span>${esc(containerStatusLabel())}</span>`);
        if (state.gitIsRepo === true) leftItems.push(`<span class="cs-status-item cs-status-branch" data-clickable data-status-branch title="${esc(tr('codeStudio.gitBranchMenu', 'Switch, create or delete branches'))}">${gitBranchIconMarkup(12)}<span>${esc(state.gitBranch || tr('codeStudio.gitDetached', 'Detached HEAD'))}</span></span>`);
        const info = state.containerInfo || {};
        if (info.read_only) leftItems.push(`<span class="cs-status-item">${esc(tr('codeStudio.readOnly', 'Read-only'))}</span>`);
        if (!remote && info.network === 'none') leftItems.push(`<span class="cs-status-item" data-network="none">${esc(tr('codeStudio.networkOff', 'Network off'))}</span>`);
        const idleLabel = remote ? '' : containerIdleLabel(info);
        if (idleLabel) leftItems.push(`<span class="cs-status-item">${esc(idleLabel)}</span>`);
        if (message) leftItems.push(`<span class="cs-status-item cs-status-message">${esc(message)}</span>`);
        else if (tab) leftItems.push(`<span class="cs-status-item" title="${esc(tab.path)}">${tab.modified ? '<span class="cs-status-modified">\u25cf</span> ' : ''}${esc(baseName(tab.path))}</span>`);
        if (modifiedCount > 0) leftItems.push(`<span class="cs-status-item cs-status-unsaved" title="${esc(tr('codeStudio.unsavedChanges', 'Unsaved changes'))}">\u25cf ${modifiedCount}</span>`);
        const rightItems = [];
        if (state.splitMode) rightItems.push(`<span class="cs-status-item" title="${esc(tr(state.splitMode === 'right' ? 'codeStudio.splitRight' : 'codeStudio.splitDown', 'Split'))}">${state.splitMode === 'right' ? '\u25eb' : '\u2b12'}</span>`);
        const counts = problemCounts();
        if (counts.errors || counts.warnings) {
            rightItems.push(`<span class="cs-status-item cs-status-problems" data-clickable data-status-problems title="${esc(tr('codeStudio.panelProblems', 'Problems'))}">${counts.errors ? `<span class="cs-status-badge error">✖ ${esc(String(counts.errors))}</span>` : ''}${counts.warnings ? `<span class="cs-status-badge warning">⚠ ${esc(String(counts.warnings))}</span>` : ''}</span>`);
        }
        if (lineInfo) rightItems.push(`<span class="cs-status-item">${esc(lineInfo)}</span>`);
        if (isSourceTab(tab)) rightItems.push(editorIndentStatusMarkup()); // IDE package 1A
        if (lang) rightItems.push(`<span class="cs-status-item" title="${esc(tr('codeStudio.language', 'Language'))}">${esc(lang)}</span>`);
        const lspItem = lspStatusMarkup(tab); // IDE package 2b: the active file's language server
        if (lspItem) rightItems.push(lspItem);
        // The font size group: minus/plus steppers around the value, which resets the zoom on click.
        const zoomSize = clampEditorFontSize(state.editorFontSize);
        const zoomGlyph = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" width="12" height="12"><path d="${path}"/></svg>`;
        rightItems.push(`<span class="cs-status-item cs-status-zoom" role="group" aria-label="${esc(tr('codeStudio.settingsFontSize', 'Font size'))}"><button type="button" class="cs-status-zoom-btn" data-status-zoom-out title="${esc(tr('codeStudio.zoomOut', 'Zoom Out') + ' (Ctrl+-)')}" aria-label="${esc(tr('codeStudio.zoomOut', 'Zoom Out'))}"${zoomSize <= MIN_EDITOR_FONT_SIZE ? ' disabled' : ''}>${zoomGlyph('M5 12h14')}</button><button type="button" class="cs-status-zoom-value" data-status-zoom title="${esc(tr('codeStudio.zoomReset', 'Reset Zoom') + ' (Ctrl+0)')}"${zoomSize === DEFAULT_EDITOR_FONT_SIZE ? ' disabled' : ''}>${zoomSize}px</button><button type="button" class="cs-status-zoom-btn" data-status-zoom-in title="${esc(tr('codeStudio.zoomIn', 'Zoom In') + ' (Ctrl+=)')}" aria-label="${esc(tr('codeStudio.zoomIn', 'Zoom In'))}"${zoomSize >= MAX_EDITOR_FONT_SIZE ? ' disabled' : ''}>${zoomGlyph('M12 5v14M5 12h14')}</button></span>`);
        rightItems.push(`<span class="cs-status-item cs-status-engine">${esc(state.editorType === 'codemirror' ? 'CodeMirror' : tr('codeStudio.editorFallback', 'Basic'))}</span>`);
        statusEl.innerHTML = leftItems.join('') + '<span class="cs-status-spacer"></span>' + rightItems.join('');
        wireWorkspaceChip(statusEl, chipFocused); // Plan C
        const zoom = statusEl.querySelector('[data-status-zoom]');
        if (zoom) zoom.addEventListener('click', bind(resetEditorZoom));
        const zoomIn = statusEl.querySelector('[data-status-zoom-in]');
        if (zoomIn) zoomIn.addEventListener('click', bind(() => adjustEditorZoom(1)));
        const zoomOut = statusEl.querySelector('[data-status-zoom-out]');
        if (zoomOut) zoomOut.addEventListener('click', bind(() => adjustEditorZoom(-1)));
        const indent = statusEl.querySelector('[data-status-indent]');
        if (indent) indent.addEventListener('click', bind(() => openEditorSettings())); // IDE package 1A
        const problems = statusEl.querySelector('[data-status-problems]');
        if (problems) problems.addEventListener('click', bind(() => setActivePanel('problems')));
        const branch = statusEl.querySelector('[data-status-branch]');
        if (branch) branch.addEventListener('click', bind(() => {
            const rect = branch.getBoundingClientRect();
            showGitBranchMenu(rect.left, rect.top - 4);
        }));
        const lspStatus = statusEl.querySelector('[data-status-lsp]');
        if (lspStatus) lspStatus.addEventListener('click', bind(() => lspRestart(lspStatus.dataset.statusLsp))); // IDE package 2b
    }

    function flashStatus(message, duration) {
        const instance = state;
        if (!instance) return;
        if (instance.statusTimer) clearTimeout(instance.statusTimer);
        instance.statusMessage = message;
        renderStatus(message);
        instance.statusTimer = setTimeout(bindInstance(instance, () => {
            instance.statusTimer = null;
            instance.statusMessage = '';
            renderStatus();
        }), duration || 2500);
    }

    function containerStatusLabel() {
        switch (state.containerStatus) {
            case 'running': return tr('codeStudio.containerRunning', 'Container running');
            case 'error': return tr('codeStudio.containerFailed', 'Container error');
            default: return tr('codeStudio.containerStarting', 'Container starting...');
        }
    }

    function containerWaitMessage(payload) {
        const info = payload || {};
        const detail = String(info.state || '').trim();
        const problem = String(info.error || '').trim();
        if (detail && problem) return detail + ': ' + problem;
        if (problem) return problem;
        if (detail && detail !== 'running') return detail;
        return tr('codeStudio.starting', 'Starting container...');
    }

    function containerIdleLabel(info) {
        if (!info || !info.running || info.active_terminal_sessions > 0) return '';
        const minutes = Number(info.auto_stop_minutes);
        if (!Number.isFinite(minutes) || minutes <= 0) return '';
        const started = Date.parse(info.last_activity);
        if (!Number.isFinite(started)) return '';
        const until = new Date(started + minutes * 60000);
        return tr('codeStudio.idleUntil', 'Idle until {{time}}', { time: until.toLocaleString() });
    }

    function cursorPositionText(tab) {
        if (!tab || !tab.view) return '';
        let line = 1, col = 1;
        if (tab.view.state && tab.view.state.doc) {
            const head = tab.view.state.selection.main.head;
            const ln = tab.view.state.doc.lineAt(head);
            line = ln.number;
            col = head - ln.from + 1;
        } else if (tab.view.textarea) {
            const value = tab.view.textarea.value.slice(0, tab.view.textarea.selectionStart || 0);
            const lines = value.split('\n');
            line = lines.length;
            col = lines[lines.length - 1].length + 1;
        }
        return tr('codeStudio.cursorPosition', undefined, { line, column: col });
    }

    // Status bar entry "Spaces: 4" or "Tab Size: 4"; a click opens the settings.
    function editorIndentStatusMarkup() {
        const settings = editorSettings();
        const label = settings.insertSpaces
            ? tr('codeStudio.statusSpaces', 'Spaces: {{size}}', { size: settings.tabSize })
            : tr('codeStudio.statusTabSize', 'Tab Size: {{size}}', { size: settings.tabSize });
        return `<span class="cs-status-item" data-clickable data-status-indent title="${esc(tr('codeStudio.settingsTitle', 'Editor Settings'))}">${esc(label)}</span>`;
    }
