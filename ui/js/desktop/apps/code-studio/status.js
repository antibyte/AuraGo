    // Status bar. Each piece is an item of the registry: registerStatusItem({ id, side, order, render }). render() answers
    // null when there is nothing to say, else { text, icon, tone, title, run } and, when needed, busy: true for a spinner,
    // dot: 'ready' | 'busy' | 'error' for a coloured dot instead of the icon, className, and dataset for hooks.

    function renderStatus(message) {
        const bar = shellPart('[data-statusbar]');
        if (!bar) return;
        state.statusNote = message === undefined ? state.statusMessage || '' : message;
        if (!bar.firstChild) {
            bar.innerHTML = '<div class="cs-status-side" data-side="left"></div><div class="cs-status-side" data-side="right"></div><span class="cs-sr" role="status"></span>';
        }
        ['left', 'right'].forEach(side => syncChildren(bar.querySelector(`[data-side="${side}"]`),
            state.phase === 'loading' ? [] : statusItems(side).map(item => ({ key: item.id + (item.run ? '' : ':text'), item })), createStatusItem, updateStatusItem));
        setText(bar.lastChild, state.statusNote);
    }

    function createStatusItem({ item }) {
        const element = document.createElement(item.run ? 'button' : 'span');
        if (item.run) {
            element.type = 'button';
            element.addEventListener('click', () => element.csRun(element));
        }
        element.innerHTML = '<span class="cs-status-icon"></span><span class="cs-status-text"></span>';
        return element;
    }

    function updateStatusItem(element, { item }) {
        const icon = element.firstChild;
        const className = `cs-status-item${item.className ? ' ' + item.className : ''}`;
        if (element.className !== className) element.className = className;
        element.csRun = item.run;
        setAttribute(element, 'data-status-item', item.id);
        setAttribute(element, 'data-cs-tone', item.tone || null);
        setAttribute(element, 'title', item.title || null);
        setAttribute(element, 'aria-haspopup', item.menu ? 'menu' : null);
        setAttribute(element, 'aria-label', item.run ? [item.text, item.title].filter(Boolean).join(', ') : null);
        Object.entries(item.dataset || {}).forEach(([name, value]) => { if (element.dataset[name] !== String(value)) element.dataset[name] = value; });
        icon.classList.toggle('cs-loader', !!item.busy);
        icon.classList.toggle('cs-status-dot', !!item.dot && !item.busy);
        setAttribute(icon, 'data-state', item.dot || null);
        setIcon(icon, item.busy || item.dot ? '' : item.icon || '', 12);
        icon.hidden = !(item.busy || item.dot || item.icon);
        setText(element.lastChild, item.text || '');
    }

    registerStatusItem({ id: 'workspace', side: 'left', order: 10, render: workspaceStatusItem });

    registerStatusItem({
        id: 'branch', side: 'left', order: 20,
        render() {
            if (state.gitIsRepo !== true) return null;
            const tracking = state.gitReview.tracking || {};
            const steps = [[tracking.ahead, '\u2191'], [tracking.behind, '\u2193']].filter(([count]) => Number(count) > 0).map(([count, arrow]) => arrow + count).join(' ');
            return {
                icon: 'git', text: (state.gitBranch || tr('codeStudio.gitDetached', 'Detached HEAD')) + (steps ? ' ' + steps : ''), menu: true, dataset: { statusBranch: '' },
                title: tr('codeStudio.gitBranchMenu', 'Switch, create or delete branches'), run: element => showGitBranchMenu(element)
            };
        }
    });

    registerStatusItem({
        id: 'problems', side: 'left', order: 30,
        render() {
            const { errors, warnings } = problemCounts();
            if (!errors && !warnings) return null;
            const parts = [];
            if (errors) parts.push(errors === 1 ? tr('codeStudio.oneError', '1 error') : tr('codeStudio.countErrors', '{{count}} errors', { count: errors }));
            if (warnings) parts.push(warnings === 1 ? tr('codeStudio.oneWarning', '1 warning') : tr('codeStudio.countWarnings', '{{count}} warnings', { count: warnings }));
            return {
                icon: errors ? 'error' : 'warning', tone: errors ? 'danger' : 'warning', text: parts.join(', '), title: commandTitle('panel-problems'),
                className: 'cs-status-problems', run: () => runCommand('panel-problems')
            };
        }
    });

    registerStatusItem({
        id: 'read-only', side: 'left', order: 40,
        render: () => (state.readOnly ? { icon: 'lock', text: tr('codeStudio.readOnly', 'Read-only'), tone: 'warning' } : null)
    });

    registerStatusItem({
        id: 'network', side: 'left', order: 50,
        render: () => (!workspaceIsRemote() && (state.containerInfo || {}).network === 'none'
            ? { icon: 'offline', text: tr('codeStudio.networkOff', 'Network off'), dataset: { network: 'none' } } : null)
    });

    registerStatusItem({
        id: 'idle', side: 'left', order: 60,
        render() {
            const text = workspaceIsRemote() ? '' : containerIdleLabel(state.containerInfo);
            return text ? { icon: 'clock', text } : null;
        }
    });

    registerStatusItem({
        id: 'unsaved', side: 'left', order: 70,
        render() {
            const count = state.openTabs.filter(tab => tab.modified).length;
            return count ? {
                dot: 'busy', text: tr('codeStudio.countUnsaved', '{{count}} unsaved', { count }), title: commandTitle('save-all'), className: 'cs-status-unsaved', run: () => runCommand('save-all')
            } : null;
        }
    });

    registerStatusItem({
        id: 'message', side: 'left', order: 1000,
        render: () => (state.statusNote ? { text: state.statusNote, title: state.statusNote, className: 'cs-status-message' } : null)
    });

    registerStatusItem({
        id: 'cursor', side: 'right', order: 10,
        render() {
            const text = cursorPositionText(activeTab());
            return text ? { text, title: commandTitle('go-to-line'), className: 'cs-status-cursor', run: () => runCommand('go-to-line') } : null;
        }
    });

    registerStatusItem({
        id: 'indent', side: 'right', order: 20,
        render() {
            if (!isSourceTab(activeTab())) return null;
            const { insertSpaces, tabSize } = editorSettings();
            return {
                text: insertSpaces ? tr('codeStudio.statusSpaces', 'Spaces: {{size}}', { size: tabSize }) : tr('codeStudio.statusTabs', 'Tabs: {{size}}', { size: tabSize }),
                title: commandLabel('open-settings'), className: 'cs-status-extra', dataset: { statusIndent: '' }, run: () => runCommand('open-settings')
            };
        }
    });

    registerStatusItem({
        id: 'language', side: 'right', order: 30,
        render() {
            const text = isSourceTab(activeTab()) ? languageName(activeTab().language) : '';
            return text ? { text, title: tr('codeStudio.language', 'Language'), className: 'cs-status-extra' } : null;
        }
    });

    registerStatusItem({ id: 'language-server', side: 'right', order: 40, render: lspStatusItem });

    // Only a size other than the standard is worth a place in the bar. The item stays while its menu is open: stepping through
    // the standard size must not take the menu away from under the pointer.
    registerStatusItem({
        id: 'zoom', side: 'right', order: 50,
        render: () => (state.editorFontSize === DEFAULT_EDITOR_FONT_SIZE && !(state.zoomMenu && state.zoomMenu.open) ? null : {
            icon: 'text-size', text: tr('codeStudio.pixels', '{{count}} px', { count: state.editorFontSize }), title: tr('codeStudio.settingsFontSize', 'Font size'), menu: true,
            className: 'cs-status-zoom', dataset: { statusZoom: '' }, run(element) {
                const items = () => commandMenu(['zoom-in', 'zoom-out', '-', 'zoom-reset']).map(item => Object.assign(item, { keepOpen: true }));
                state.zoomMenu = openMenu(element, items, {
                    onClose() {
                        renderStatus();
                        if (document.activeElement === document.body) focusEditor(); // the item had the keyboard and is gone
                    }
                });
            }
        })
    });

    const LANGUAGE_NAMES = {
        javascript: 'JavaScript', jsx: 'JavaScript JSX', typescript: 'TypeScript', tsx: 'TypeScript JSX', python: 'Python', go: 'Go', wasbas: 'WasBas', c: 'C', rust: 'Rust', json: 'JSON',
        html: 'HTML', css: 'CSS', markdown: 'Markdown', yaml: 'YAML', sql: 'SQL', java: 'Java', php: 'PHP', xml: 'XML', shell: 'Shell', toml: 'TOML', dockerfile: 'Dockerfile'
    };

    function languageName(language) {
        return LANGUAGE_NAMES[language] || language || tr('codeStudio.plainText', 'Plain text');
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
        const view = isSourceTab(tab) ? focusedEditorView(tab) || tab.view : null;
        if (!view) return '';
        let line = 1, col = 1, selected = 0;
        if (view.state && view.state.doc) {
            const head = view.state.selection.main.head;
            const ln = view.state.doc.lineAt(head);
            line = ln.number;
            col = head - ln.from + 1;
            selected = view.state.selection.ranges.reduce((sum, range) => sum + range.to - range.from, 0);
        } else if (view.textarea) {
            const value = view.textarea.value.slice(0, view.textarea.selectionStart || 0);
            selected = view.textarea.selectionEnd - view.textarea.selectionStart;
            const lines = value.split('\n');
            line = lines.length;
            col = lines[lines.length - 1].length + 1;
        }
        const position = tr('codeStudio.cursorPosition', undefined, { line, column: col });
        return selected ? `${position} (${tr('codeStudio.countSelected', '{{count}} selected', { count: selected })})` : position;
    }
