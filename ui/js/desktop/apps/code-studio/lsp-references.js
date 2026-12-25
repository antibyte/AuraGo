    // Find references (Shift+F12): a view of the bottom dock, grouped by file, with the line of each place.

    // place: the symbol { name, line, column } instead of the one at the cursor, as the counts above the functions ask. They
    // count who uses it, so its own declaration is not in the list then.
    async function lspActFindReferences(view, place) {
        const target = state;
        const ctx = lspActContext(view);
        if (!ctx) return;
        const { doc } = view.state;
        const head = place ? lspActOffset(doc, { line: place.line - 1, character: place.column - 1 }) : view.state.selection.main.head;
        const word = view.state.wordAt(head);
        if (!word && !place) {
            flashStatus(tr('codeStudio.lspNoSymbol', 'There is no symbol at the cursor.'));
            return;
        }
        const symbol = place ? place.name : doc.sliceString(word.from, word.to);
        const position = CodeStudioLSPProtocol.offsetToPosition(doc, head);
        const client = await lspActClient(target, ctx.language);
        if (!client) return;
        const request = Symbol('references');
        runWithInstance(target, () => {
            target.lspActReferences = { request, workspaceId: target.workspaceId, status: 'loading', symbol, groups: [], total: 0, outside: 0, message: '' };
            showView('references');
        });
        let result;
        try {
            result = await lspActRequest(target, ctx.language, 'textDocument/references', {
                textDocument: { uri: ctx.uri },
                position,
                context: { includeDeclaration: !place }
            });
        } catch (err) {
            lspActUpdateReferences(target, request, {
                status: 'error',
                message: lspActIsTimeout(err)
                    ? tr('codeStudio.lspTimeout', 'The language server did not answer in time. Try again.')
                    : tr('codeStudio.lspRequestFailed', 'Language server error: {{message}}', { message: lspActErrorText(err) })
            });
            return;
        }
        if (!lspActReferencesCurrent(target, request)) return;
        const grouped = CodeStudioLSPEdits.referencesToGroups(result);
        const groups = grouped.groups.map(group => ({
            path: group.path,
            label: searchResultLabel(group.path),
            collapsed: false,
            items: group.items.map(item => Object.assign({ preview: null }, item))
        }));
        await lspActFillPreviews(target, groups);
        lspActUpdateReferences(target, request, { status: 'ready', groups, total: grouped.total, outside: grouped.outside });
    }

    function lspActReferencesCurrent(target, request) {
        return isLiveInstance(target) && !!target.lspActReferences && target.lspActReferences.request === request;
    }

    function lspActUpdateReferences(target, request, changes) {
        if (!lspActReferencesCurrent(target, request)) return;
        runWithInstance(target, () => {
            target.lspActReferences = Object.assign({}, target.lspActReferences, changes);
            renderReferencesPanel();
        });
    }

    // Line previews come from the open buffer of a file, otherwise from the file API, six files at a time and at most
    // LSP_ACT_PREVIEW_FILES files; the others keep their line numbers.
    async function lspActFillPreviews(target, groups) {
        const here = sameWorkspace(target);
        const pending = [];
        groups.forEach(group => {
            const text = runWithInstance(target, () => {
                const tab = lspActOpenTab(group.path);
                return tab ? editorValue(tab) : null;
            });
            if (text !== null) lspActSetPreviews(group, text);
            else if (pending.length < LSP_ACT_PREVIEW_FILES) pending.push(group);
        });
        for (let index = 0; index < pending.length; index += 6) {
            await Promise.all(pending.slice(index, index + 6).map(async group => {
                try {
                    const result = await runAsyncStep(target, () => apiClient.file(group.path));
                    if (here() && result && typeof result.content === 'string') lspActSetPreviews(group, result.content);
                } catch (_) {
                    // A file that cannot be read keeps its line numbers without a preview.
                }
            }));
            if (!here()) return;
        }
    }

    function lspActSetPreviews(group, text) {
        group.items.forEach(item => { item.preview = CodeStudioLSPEdits.referencePreview(text, item, 160); });
    }

    // Draws only when the result changed, or when forced: the folded groups keep their state.
    function renderReferencesPanel(force) {
        const pane = viewHost('references');
        if (!pane) return;
        const data = state.lspActReferences || null;
        if (!force && pane.lspActShown === data) return;
        pane.lspActShown = data;
        if (!data) {
            pane.innerHTML = emptyPage('references', '', tr('codeStudio.lspReferencesEmpty', 'Place the cursor on a symbol and press Shift+F12 to list its references.'));
            return;
        }
        if (data.status === 'loading') {
            pane.innerHTML = lspActWaitingPage(tr('codeStudio.lspReferencesLoading', 'Finding references to {{symbol}}…', { symbol: data.symbol }));
            return;
        }
        if (data.status === 'error') {
            pane.innerHTML = emptyPage('error', '', data.message, { role: 'alert' });
            return;
        }
        const outside = data.outside
            ? `<span class="cs-references-outside">${esc(countedText('codeStudio.lspReferencesOutside', ['1 more result is outside the workspace and not listed.', '{{count}} more results are outside the workspace and not listed.', '{{count}} more results are outside the workspace and not listed.'], data.outside, 0))}</span>`
            : '';
        if (!data.total) {
            pane.innerHTML = emptyPage('references', '', tr('codeStudio.lspReferencesNone', 'No references found for {{symbol}}.', { symbol: data.symbol }))
                + (outside ? `<div class="cs-references-summary">${outside}</div>` : '');
            return;
        }
        const summary = `<div class="cs-references-summary"><span>${esc(countedText('codeStudio.lspReferencesSummary', ['1 reference to {{symbol}} in 1 file', '{{count}} references to {{symbol}} in 1 file', '{{count}} references to {{symbol}} in {{files}} files'], data.total, data.groups.length, { symbol: data.symbol }))}</span>${outside}</div>`;
        let budget = LSP_ACT_MAX_REFERENCES;
        let hidden = 0;
        const groups = data.groups.map((group, groupIndex) => {
            const visible = group.collapsed ? [] : group.items.slice(0, budget);
            budget -= visible.length;
            if (!group.collapsed) hidden += group.items.length - visible.length;
            const rows = visible.map((item, index) => {
                const preview = item.preview;
                const code = preview ? `${markedHTML(preview.before)}<mark>${markedHTML(preview.match)}</mark>${markedHTML(preview.after)}` : '';
                return `<button type="button" class="cs-reference" data-ref="${groupIndex}|${index}" title="${esc(signName(group.label))}:${esc(item.line + 1)}"><em class="cs-search-line">${esc(item.line + 1)}</em><code>${code}</code></button>`;
            }).join('');
            return `<div class="cs-references-group${group.collapsed ? ' collapsed' : ''}">
                <button type="button" class="cs-references-file" data-ref-group="${groupIndex}" aria-expanded="${group.collapsed ? 'false' : 'true'}" title="${esc(signName(group.path))}">
                    ${csIcon(group.collapsed ? 'chevron-right' : 'chevron-down', 12)}
                    <strong>${signHTML(group.label)}</strong>
                    <span class="cs-references-count">${esc(group.items.length)}</span>
                </button>${rows}
            </div>`;
        }).join('');
        const moreNote = hidden ? `<div class="cs-references-summary"><span>${esc(lspActMoreText(hidden))}</span></div>` : '';
        pane.innerHTML = summary + groups + moreNote;
        pane.querySelectorAll('[data-ref-group]').forEach(button => {
            button.addEventListener('click', bind(() => {
                const index = Number(button.dataset.refGroup);
                const group = data.groups[index];
                if (!group) return;
                group.collapsed = !group.collapsed;
                renderReferencesPanel(true);
                const again = pane.querySelector(`[data-ref-group="${index}"]`);
                if (again) again.focus();
            }));
        });
        pane.querySelectorAll('[data-ref]').forEach(button => {
            button.addEventListener('click', bind(() => {
                const [groupIndex, index] = button.dataset.ref.split('|').map(Number);
                const group = data.groups[groupIndex];
                const item = group && group.items[index];
                if (item) lspActOpenLocation(group.path, item.line, item.character);
            }));
        });
    }

    // Without a result the view has no purpose and leaves the dock.
    function clearReferences() {
        state.lspActReferences = null;
        renderReferencesPanel(true);
        renderLayout();
    }

    // The files of another workspace have the same names.
    on('workspace', () => { if (state.lspActReferences && state.lspActReferences.workspaceId !== state.workspaceId) clearReferences(); });

    registerView({
        id: 'references', dock: 'bottom', order: 25, icon: 'references', shortcut: 'Shift+F12',
        title: () => tr('codeStudio.panelReferences', 'References'),
        when: () => !!state.lspActReferences,
        mount(host) {
            host.classList.add('cs-scroll');
            host.dataset.referencesPanel = '';
            renderReferencesPanel(true);
            return {
                update: () => renderReferencesPanel(),
                actions: () => [{ id: 'clear', icon: 'trash', title: tr('codeStudio.clearPanel', 'Clear'), run: clearReferences }]
            };
        }
    });

    // Opens a reference: the file's tab comes forward (or opens) and the cursor lands on the reference.
    async function lspActOpenLocation(path, line, character) {
        const target = state;
        if (!isLiveInstance(target)) return;
        const stays = !!activeTab() && activeTab().path === normalizeCodeStudioPath(path);
        try {
            await runAsyncStep(target, () => openFile(path));
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
            return;
        }
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            const tab = activeTab();
            const view = tab && tab.path === normalizeCodeStudioPath(path) ? focusedEditorView(tab) : null;
            if (!view || !view.state || !view.state.doc || !state.cmModule || !state.cmModule.EditorView) return;
            const pos = lspActOffset(view.state.doc, { line, character });
            if (stays && pos !== view.state.selection.main.head) rememberTabLocation(); // Another file is remembered when it opens.
            view.dispatch({ selection: { anchor: pos }, effects: state.cmModule.EditorView.scrollIntoView(pos, { y: 'center' }) });
            view.focus();
            renderStatus();
        });
    }
