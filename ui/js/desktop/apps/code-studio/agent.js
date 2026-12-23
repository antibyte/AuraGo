    registerView({
        id: 'aura', dock: 'right', order: 10, icon: 'spark', tabIcon: true, shortcut: 'Ctrl+Shift+A',
        title: () => tr('codeStudio.auraView', 'Aura'),
        mount(host) {
            host.classList.add('cs-agent');
            host.dataset.agentPanel = '';
            renderAgentPanel();
            return {
                update: renderAgentPanel,
                focus: focusAgentInput,
                actions: () => [{ id: 'new-chat', icon: 'plus', title: tr('codeStudio.agentNewChat', 'New chat'), disabled: state.agentBusy || !state.agentMessages.length, run: clearAgentChat }]
            };
        }
    });

    function focusAgentInput() {
        const input = shellPart('[data-agent-panel] [name="message"]');
        if (input) input.focus();
    }

    function clearAgentChat() {
        state.agentMessages = [];
        state.pendingSuggestion = null;
        renderAgentPanel();
        refreshHeads();
        focusAgentInput();
    }

    function renderAgentPanel() {
        const panel = viewHost('aura');
        if (!panel) return;
        const active = document.activeElement;
        const typing = active && panel.contains(active) && active.name === 'message' ? [active.selectionStart, active.selectionEnd] : null;
        const messages = state.agentMessages.map(message => {
            const roleClass = message.role === 'user' ? 'user' : 'agent';
            const content = message.role === 'user' ? esc(message.text) : renderMarkdown(message.text);
            return `<div class="cs-agent-message ${roleClass}"><div class="cs-md-content">${content}</div></div>`;
        }).join('');
        const tasks = [['explain', 'ai-explain', tr('codeStudio.explain', 'Explain')], ['tests', 'ai-test', tr('codeStudio.generateTests', 'Tests')],
            ['comments', 'ai-document', tr('codeStudio.generateComments', 'Comments')], ['refactor', 'ai-edit', tr('codeStudio.refactor', 'Refactor')]];
        // An empty chat offers the four tasks with their names. Once there is a conversation they stay at hand in the field below.
        const quickActions = messages ? '' : `<div class="cs-quick-actions">${tasks.map(([id, icon, label]) =>
            `<button type="button" class="cs-quick-action cs-row" data-code-action="${id}">${csIcon(icon, 15)}<span class="cs-row-label">${esc(label)}</span></button>`).join('')}</div>`;
        const taskButtons = !messages ? '' : tasks.map(([id, icon, label]) =>
            `<button type="button" class="cs-iconbtn" data-code-action="${id}" aria-label="${esc(label)}">${csIcon(icon, 15)}</button>`).join('');
        const welcome = `<div class="cs-agent-welcome"><p>${esc(tr('codeStudio.agentWelcome', 'Ask about this project or give a task. Aura sees the open file and your selection.'))}</p>${quickActions}</div>`;

        const pending = state.pendingSuggestion;
        const suggestion = pending ? `<div class="cs-agent-suggestion cs-card">
            <div class="cs-card-head">
                <strong class="cs-row-label">${esc(tr('codeStudio.applyChanges', 'Apply Changes'))}</strong>
                <button type="button" class="cs-iconbtn is-small is-ai" data-agent-apply${suggestionCanApply(pending) ? '' : ' disabled'} title="${esc(tr('codeStudio.applyChanges', 'Apply Changes'))}" aria-label="${esc(tr('codeStudio.applyChanges', 'Apply Changes'))}">${csIcon('check', 15)}</button>
                <button type="button" class="cs-iconbtn is-small" data-agent-copy title="${esc(tr('desktop.copy'))}" aria-label="${esc(tr('desktop.copy'))}">${csIcon('copy', 15)}</button>
                <button type="button" class="cs-iconbtn is-small" data-agent-discard title="${esc(tr('codeStudio.discardChanges', 'Discard Changes'))}" aria-label="${esc(tr('codeStudio.discardChanges', 'Discard Changes'))}">${csIcon('x', 15)}</button>
            </div>
            <p data-agent-suggestion-note>${esc(suggestionNote(pending))}</p>
            <pre>${esc(pending.text)}</pre>
        </div>` : '';

        const typingIndicator = state.agentBusy ? `<div class="cs-agent-typing"><span class="cs-typing-dot"></span><span class="cs-typing-dot"></span><span class="cs-typing-dot"></span></div>` : '';

        const placeholder = tr('codeStudio.agentPlaceholder', 'Task or question');
        const send = state.agentBusy
            ? `<button type="button" class="cs-iconbtn cs-agent-stop" data-agent-stop title="${esc(tr('codeStudio.stop', 'Stop'))}" aria-label="${esc(tr('codeStudio.stop', 'Stop'))}">${csIcon('stop', 14)}</button>`
            : `<button type="submit" class="cs-iconbtn is-ai cs-agent-send" title="${esc(tr('desktop.send', 'Send'))}" aria-label="${esc(tr('desktop.send', 'Send'))}"${(state.agentDraft || '').trim() ? '' : ' disabled'}>${csIcon('send', 15)}</button>`;
        panel.innerHTML = `<div class="cs-agent-log cs-scroll" role="log" aria-live="polite">${messages || welcome}${typingIndicator}${suggestion}</div>
        <form class="cs-agent-form" data-agent-form>
            <div class="cs-agent-context" data-agent-context></div>
            <textarea name="message" rows="1" autocomplete="off" spellcheck="false" enterkeyhint="send" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}">${esc(state.agentDraft || '')}</textarea>
            <div class="cs-agent-tools">${taskButtons}<span class="cs-agent-space"></span>
                ${window.AuraDictation ? window.AuraDictation.buttonMarkup({ target: '[name="message"]', scope: '[data-agent-form]' }) : ''}
                ${send}
            </div>
        </form>`;
        renderAgentContext();
        updatePolicyControls();
        panel.querySelectorAll('[data-code-action]').forEach(btn => {
            btn.addEventListener('click', bind(() => runCodeAction(btn.dataset.codeAction)));
        });
        // The panel is rebuilt on every message; keep typed and dictated text across re-renders.
        const box = panel.querySelector('[name="message"]');
        const grow = () => {
            box.style.height = 'auto';
            box.style.height = Math.min(180, box.scrollHeight) + 'px';
        };
        box.addEventListener('input', bind(() => {
            state.agentDraft = box.value;
            const button = panel.querySelector('.cs-agent-send');
            if (button) button.disabled = !box.value.trim();
            grow();
        }));
        box.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
            event.preventDefault();
            box.form.requestSubmit();
        });
        if (box.value) grow();
        panel.querySelector('[data-agent-form]').addEventListener('submit', bind(event => {
            event.preventDefault();
            const input = event.currentTarget.elements.message;
            const message = input.value.trim();
            if (!message || state.agentBusy) return;
            input.value = '';
            state.agentDraft = '';
            sendAgentMessage(message);
        }));
        const stopBtn = panel.querySelector('[data-agent-stop]');
        if (stopBtn) stopBtn.addEventListener('click', bind(() => {
            if (state.agentAbortController) {
                state.agentAbortController.abort();
                state.agentAbortController = null;
            }
            const last = state.agentMessages.at(-1);
            if (last && last.role === 'agent') last.text = tr('codeStudio.stopped', 'Stopped');
            state.agentBusy = false;
            renderAgentPanel();
        }));
        const apply = panel.querySelector('[data-agent-apply]');
        if (apply) apply.addEventListener('click', bind(applyAgentSuggestion));
        const copy = panel.querySelector('[data-agent-copy]');
        if (copy) copy.addEventListener('click', bind(() => copyTextToClipboard(pending.text)));
        const discard = panel.querySelector('[data-agent-discard]');
        if (discard) discard.addEventListener('click', bind(() => {
            state.pendingSuggestion = null;
            renderAgentPanel();
        }));
        panel.querySelectorAll('.cs-md-code-copy').forEach(btn => {
            btn.addEventListener('click', bind(() => {
                const code = btn.closest('pre')?.querySelector('code');
                if (code) {
                    copyTextToClipboard(code.textContent);
                }
            }));
        });
        const log = panel.querySelector('.cs-agent-log');
        if (log) log.scrollTop = log.scrollHeight;
        if (typing) {
            box.focus({ preventScroll: true });
            box.setSelectionRange(Math.min(typing[0], box.value.length), Math.min(typing[1], box.value.length));
        }
    }

    // What goes along with the next message: the open file and the selected lines.
    function renderAgentContext() {
        const host = shellPart('[data-agent-panel] [data-agent-context]');
        if (!host) return;
        const tab = activeTab();
        const selection = isSourceTab(tab) ? codeStudioSelection() : { text: '' };
        const view = focusedEditorView(tab);
        let lines = '';
        if (selection.text && view && view.state) {
            const from = view.state.doc.lineAt(selection.from).number;
            const to = view.state.doc.lineAt(selection.to).number;
            lines = from === to ? tr('codeStudio.agentLine', 'Line {{line}}', { line: from }) : tr('codeStudio.agentLines', 'Lines {{from}} to {{to}}', { from, to });
        }
        const signature = isSourceTab(tab) ? tab.path + '|' + lines : '';
        updateQuickActions();
        if (host.dataset.signature === signature) return;
        host.dataset.signature = signature;
        host.hidden = !signature;
        host.innerHTML = signature ? `<span class="cs-chip" title="${esc(tab.path)}">${fileBadge(tab.path)}<span class="cs-row-label">${esc(baseName(tab.path))}</span></span>${lines ? `<span class="cs-chip">${esc(lines)}</span>` : ''}` : '';
    }

    function updateQuickActions() {
        const panel = viewHost('aura');
        if (!panel) return;
        panel.querySelectorAll('[data-code-action]').forEach(button => {
            const id = button.dataset.codeAction;
            const label = button.getAttribute('aria-label'); // only the buttons without a written name have one
            const reason = unavailableReason(id);
            button.disabled = !!reason || state.agentBusy;
            setAttribute(button, 'title', label ? titleWithReason(label, id) : reason || null);
        });
    }

    ['selection', 'editor-focus', 'layout'].forEach(event => on(event, renderAgentContext)); // and renderTabs()

    function renderMarkdown(text) {
        if (!text) return '';
        const blocks = [];
        const inline = [];
        const marker = '\u0000';
        let source = String(text).replace(/\r\n?/g, '\n');
        source = source.replace(/```([\w+#.-]*)[ \t]*\n([\s\S]*?)```/g, (_, lang, code) => {
            const language = String(lang || '').toLowerCase();
            const index = blocks.length;
            blocks.push(`<pre${language ? ` data-lang="${esc(language)}"` : ''}><code class="language-${esc(language || 'text')}">${esc(code.replace(/\n$/, ''))}</code><button type="button" class="cs-md-code-copy">${esc(tr('desktop.copy'))}</button></pre>`);
            return `\n${marker}BLOCK${index}${marker}\n`;
        });
        source = source.replace(/`([^`\n]+)`/g, (_, code) => {
            inline.push(`<code>${esc(code)}</code>`);
            return `${marker}INLINE${inline.length - 1}${marker}`;
        });
        let html = esc(source);
        html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
        html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
        html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');
        html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>');
        html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');
        html = html.replace(/^---$/gm, '<hr>');
        html = html.replace(/^[\-\*] (.+)$/gm, '<li data-list="ul">$1</li>');
        html = html.replace(/^\d+\. (.+)$/gm, '<li data-list="ol">$1</li>');
        html = html.replace(/((?:<li data-list="ul">.*<\/li>\n?)+)/g, '<ul>$1</ul>');
        html = html.replace(/((?:<li data-list="ol">.*<\/li>\n?)+)/g, '<ol>$1</ol>');
        html = html.replace(/ data-list="(?:ul|ol)"/g, '');
        html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => `<a href="${sanitizeMarkdownHref(href)}" target="_blank" rel="noopener">${label}</a>`);
        html = html.replace(/^(?!<[a-z/]|\u0000)((?!<).+)$/gm, '<p>$1</p>');
        html = html.replace(/<p>\s*<\/p>/g, '');
        html = html.replace(/\u0000BLOCK(\d+)\u0000/g, (_, index) => blocks[Number(index)] || '');
        html = html.replace(/\u0000INLINE(\d+)\u0000/g, (_, index) => inline[Number(index)] || '');
        return html;
    }

    function sanitizeMarkdownHref(rawHref) {
        const href = String(rawHref || '').trim();
        try {
            const parsed = new URL(href, window.location.origin);
            const protocol = parsed.protocol;
            if (protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:') {
                return href;
            }
        } catch (_) {}
        return '#';
    }

    function toggleAgentPanel() {
        toggleView('aura');
    }

    async function sendAgentMessage(message, intent) {
        const target = state;
        if (!isLiveInstance(target)) return;
        if (state.agentBusy) return;
        const tab = activeTab();
        const selection = codeStudioSelection();
        const source = {
            windowId: target.windowId, tab, path: tab && tab.path,
            revision: tab && (tab.revision || 0), intent,
            from: selection.text ? selection.from : 0,
            to: selection.text ? selection.to : editorValue(tab).length
        };
        const controller = new AbortController();
        const reply = { role: 'agent', text: tr('desktop.thinking', 'Working...') };
        let context;
        runWithInstance(target, () => {
            state.agentMessages.push({ role: 'user', text: message });
            state.agentMessages.push(reply);
            state.agentBusy = true;
            state.agentAbortController = controller;
            state.pendingSuggestion = null;
            context = codeStudioAgentContext();
            showView('aura');
            renderAgentPanel();
            refreshHeads();
            emit('agent-turn', { phase: 'start', message, intent: intent || '' });
        });
        try {
            const response = await api('/api/desktop/chat', {
                method: 'POST',
                body: JSON.stringify({ message, context }),
                signal: controller.signal
            });
            if (!isLiveInstance(target) || target.agentAbortController !== controller || controller.signal.aborted) return;
            const answer = response.answer || tr('desktop.done', 'Done');
            runWithInstance(target, () => {
                reply.text = answer;
                const suggestion = extractFirstCodeBlock(answer);
                if (suggestion) state.pendingSuggestion = {
                    ...source, text: suggestion,
                    canReplace: ['refactor', 'comments'].includes(intent) && (answer.match(/```/g) || []).length === 2
                };
            });
        } catch (err) {
            if (isLiveInstance(target) && target.agentAbortController === controller && err.name !== 'AbortError') {
                runWithInstance(target, () => {
                    reply.text = err.message || String(err);
                });
            }
        } finally {
            if (isLiveInstance(target) && target.agentAbortController === controller) {
                runWithInstance(target, () => {
                    state.agentBusy = false;
                    state.agentAbortController = null;
                    renderAgentPanel();
                    refreshHeads();
                    emit('agent-turn', { phase: 'end', message, intent: intent || '', reply: reply.text });
                });
            }
        }
    }

    function runCodeAction(action) {
        const tab = activeTab();
        if (!tab || isVirtualTab(tab) || action !== 'explain' && !canWrite()) return;
        const selection = codeStudioSelection();
        const target = selection.text ? tr('codeStudio.promptSelection', 'selected code') : tr('codeStudio.promptFile', 'current file');
        const vars = { target, path: tab.path };
        const prompts = {
            explain: tr('codeStudio.promptExplain', 'Explain the {{target}} in {{path}}.', vars),
            comments: tr('codeStudio.promptComments', 'Add clear comments to the {{target}} in {{path}}. Return only the modified code.', vars),
            tests: tr('codeStudio.promptTests', 'Generate useful tests for {{path}}. Return code blocks for new or changed files.', vars),
            refactor: tr('codeStudio.promptRefactor', 'Refactor the {{target}} in {{path}}. Return only the modified code.', vars)
        };
        sendAgentMessage(prompts[action] || prompts.explain, action);
    }

    // 'local' or the id of a saved folder on another computer.
    function agentWorkspaceId() {
        const id = state && state.workspaceId;
        return typeof id === 'string' && id ? id : 'local';
    }

    // code_studio_file_changed {workspace_id, path} follows code_studio_workspace writes (path '' after run_command).
    // Clean tabs of that workspace re-read the file (dirty tabs keep the user's text), the ready language servers
    // hear about it, and the open folder in the Explorer refreshes when the file sits in it.
    function watchAgentFileChanges() {
        const instance = state;
        const sse = window.AuraSSE;
        if (!sse || typeof sse.on !== 'function') return;
        const onEvent = bindInstance(instance, rawEvent => {
            const event = rawEvent && rawEvent.type === 'virtual_desktop_event' && rawEvent.payload ? rawEvent.payload : rawEvent;
            if (!event || event.type !== 'code_studio_file_changed') return;
            const payload = event.payload || {};
            if (String(payload.workspace_id || '') !== agentWorkspaceId()) return;
            const changed = typeof payload.path === 'string' && payload.path ? normalizeCodeStudioPath(payload.path) : '';
            const tabs = state.openTabs.filter(tab => !isVirtualTab(tab) && (!changed || tab.path === changed));
            tabs.forEach(tab => { reloadCleanTabFromDisk(instance, tab); });
            lspNotifyFilesChanged(changed ? [{ path: changed, type: 2 }] : tabs.map(tab => ({ path: tab.path, type: 2 })));
            if (!changed || parentPath(changed) === state.currentPath) refreshFiles(state.currentPath);
        });
        sse.on('virtual_desktop_event', onEvent);
        registerDisposer(() => { if (typeof sse.off === 'function') sse.off('virtual_desktop_event', onEvent); });
    }

    function codeStudioAgentContext() {
        const tab = activeTab();
        const cursor = codeStudioCursor();
        const selection = codeStudioSelection();
        const content = tab ? editorValue(tab) : '';
        return {
            source: 'code-studio',
            workspace_id: agentWorkspaceId(),
            current_file: tab && !isVirtualTab(tab) ? tab.path : '',
            current_language: tab ? tab.language : '',
            current_content: selection.text ? '' : content,
            cursor_line: cursor.line,
            cursor_column: cursor.column,
            selected_text: selection.text,
            open_files: state.openTabs.filter(item => !isVirtualTab(item)).map(item => item.path)
        };
    }

    function extractFirstCodeBlock(text) {
        const match = String(text || '').match(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/);
        return match ? match[1].trimEnd() : '';
    }

    function suggestionCanApply(suggestion) {
        return canWrite() && !isVirtualTab(activeTab()) && suggestion && suggestion.canReplace && suggestion.tab && !isVirtualTab(suggestion.tab) && suggestion.windowId === state.windowId &&
            state.openTabs.includes(suggestion.tab) && suggestion.tab.path === suggestion.path &&
            !suggestion.tab.pathMutation && (suggestion.tab.revision || 0) === suggestion.revision;
    }

    function suggestionNote(suggestion) {
        if (!suggestion.canReplace) return tr('codeStudio.suggestionCopyOnly');
        return suggestionCanApply(suggestion) ? suggestion.path : tr('codeStudio.suggestionStale');
    }

    function updateSuggestionStatus() {
        const suggestion = state.pendingSuggestion;
        if (!suggestion) return;
        const apply = state.root.querySelector('[data-agent-apply]');
        const note = state.root.querySelector('[data-agent-suggestion-note]');
        if (apply) apply.disabled = !suggestionCanApply(suggestion);
        if (note) note.textContent = suggestionNote(suggestion);
    }

    function applyAgentSuggestion() {
        const suggestion = state.pendingSuggestion;
        if (!suggestion) return;
        if (!suggestionCanApply(suggestion)) {
            updateSuggestionStatus();
            return;
        }
        const tab = suggestion.tab;
        if (activeTab() !== tab) activateTab(state.openTabs.indexOf(tab));
        if (tab.view && tab.view.state && tab.view.state.doc) {
            tab.view.dispatch({ changes: { from: suggestion.from, to: suggestion.to, insert: suggestion.text }, userEvent: 'input' });
        } else if (tab.view && tab.view.textarea) {
            tab.view.setValue(tab.content.slice(0, suggestion.from) + suggestion.text + tab.content.slice(suggestion.to));
        }
        state.pendingSuggestion = null;
        renderTabs();
        renderStatus();
        renderAgentPanel();
    }

    function showCodeActionMenu(event) {
        const tab = activeTab();
        const hasSelection = !!codeStudioSelection().text;
        const items = [];
        if (tab) {
            items.push({ id: 'save', label: tr('codeStudio.save', 'Save'), icon: 'save', shortcut: 'Ctrl+S', disabled: !tab.modified, action: bind(() => saveCurrentFile()) });
            items.push({ id: 'run', label: tr('codeStudio.run', 'Run'), icon: 'run', shortcut: 'F5', action: bind(() => runCurrentFile()), hidden: !isSourceTab(tab) });
            items.push({ id: 'copy-path', label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', action: bind(() => copyTextToClipboard(tab.path)) });
            items.push({ separator: true });
        }
        items.push({ id: 'explain', label: tr('codeStudio.explain', 'Explain'), icon: 'ai-explain', disabled: !tab, action: bind(() => runCodeAction('explain')) });
        items.push({ id: 'comments', label: tr('codeStudio.generateComments', 'Generate Comments'), icon: 'ai-document', disabled: !tab, action: bind(() => runCodeAction('comments')) });
        items.push({ id: 'tests', label: tr('codeStudio.generateTests', 'Generate Tests'), icon: 'ai-test', disabled: !tab, action: bind(() => runCodeAction('tests')) });
        items.push({ id: 'refactor', label: tr('codeStudio.refactor', 'Refactor'), icon: 'ai-edit', disabled: !tab, action: bind(() => runCodeAction('refactor')) });
        if (hasSelection) {
            items.push({ separator: true });
            items.push({ id: 'ask-agent', label: tr('codeStudio.askAura', 'Ask Aura'), icon: 'ask', action: bind(() => showView('aura', { focus: true })) });
        }
        showStudioContextMenu(event, items);
    }
