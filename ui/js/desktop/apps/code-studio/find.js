    // Find and replace in the file. The bar floats in the pane with the focus. Typing looks from the place where the search
    // began, Enter and F3 walk on, and every change of the text is counted again. The calculations are in find-model.js, the
    // marks in find-marks.js. In the text field without CodeMirror everything works except the marks.

    const FIND_REFRESH_MS = 90;
    const FIND_GAP = 8;
    const FIND_HISTORY = 20;
    const FIND_SELECT_LIMIT = 2000;
    // Button in the field: its state, and its key together with Alt.
    const FIND_OPTIONS = { case: ['findCaseSensitive', 'KeyC'], whole: ['findWholeWord', 'KeyW'], regex: ['findRegex', 'KeyR'] };

    // What is searched. A comparison answers for itself (diff-find.js): there matches have a second place, the one in their text.
    function findTarget() {
        const tab = activeTab();
        if (tab && tab.diff && !tab.patchView) return diffFindTarget(tab.diff);
        const part = isSourceTab(tab) && tabView(tab) && viewPageOf(tab); // The first part of a file that is too long.
        const view = part ? part.editor || null : isSourceTab(tab) ? focusedEditorView(tab) : tab && tab.textView || null; // the output of a run, a patch
        if (!view) return null;
        if (view.state && state.cmModule) {
            return {
                view, element: view.dom,
                text: () => view.state.doc.toString(),
                selection: () => ({ from: view.state.selection.main.from, to: view.state.selection.main.to }),
                select: (from, to) => view.dispatch({ selection: { anchor: from, head: to }, effects: findScroll(view, from, to), userEvent: 'select.search' }),
                replace: changes => { if (!view.state.readOnly) view.dispatch({ changes, userEvent: 'input.replace' }); }
            };
        }
        const { textarea } = view;
        if (!textarea) return null;
        return {
            view, element: textarea.parentElement,
            text: () => textarea.value,
            selection: () => ({ from: textarea.selectionStart, to: textarea.selectionEnd }),
            select: (from, to) => textarea.setSelectionRange(from, to),
            replace: changes => {
                textarea.value = changes.reduceRight((text, change) => text.slice(0, change.from) + change.insert + text.slice(change.to), textarea.value);
                textarea.dispatchEvent(new Event('input', { bubbles: true }));
            }
        };
    }

    // A match that can be seen stays where it is. One outside, at the edge, under the bar or under the head lines that stay
    // comes into the middle.
    function findScroll(view, from, to) {
        const { EditorView } = state.cmModule;
        const start = view.coordsAtPos(from);
        const box = (view.csScroller || view.scrollDOM).getBoundingClientRect();
        const bar = shellPart('[data-find-widget]').getBoundingClientRect();
        const line = view.defaultLineHeight;
        const seen = !!start && start.top >= Math.max(box.top + stickyHeight(view), bar.bottom) + line && start.bottom <= box.bottom - 2 * line;
        const range = state.cmModule.EditorSelection.range(from, to);
        return EditorView.scrollIntoView(range, { y: seen ? 'nearest' : 'center', x: 'nearest', xMargin: 40 });
    }

    function findOptions() {
        return { caseSensitive: !!state.findCaseSensitive, wholeWord: !!state.findWholeWord, regex: !!state.findRegex };
    }

    // how: 'type' looks from the place where the search began, 'next' and 'previous' go on from the selection. Without it the
    // matches are only counted again.
    function refreshFindMatches(how) {
        clearTimeout(state.findTimer);
        const target = findTarget();
        if (!target) {
            state.findMatches = [];
            state.findIndex = -1;
            renderFindWidget();
            return;
        }
        const result = target.find ? target.find(state.findQuery, findOptions()) : findMatches(target.text(), state.findQuery, findOptions(), findPartOf(target.view));
        state.findMatches = result.matches;
        state.findResult = { invalid: result.invalid, more: result.more, pattern: result.pattern };
        const { matches } = result;
        if (how && matches.length) {
            const began = state.findStart === null || state.findStart === undefined ? target.selection().from : state.findStart;
            const index = how === 'type' ? findStep(matches, { from: began, to: began }, 'here') : findStep(matches, target.selection(), how);
            selectFindMatch(target, matches[index]);
            if (how !== 'type') state.findStart = matches[index].from;
        }
        state.findIndex = findSelected(matches, target.selection());
        const current = matches[state.findIndex] || null;
        if (target.marks) target.marks(result, current);
        else if (target.view.state) showFindMarks(target.view, { matches, current });
        renderFindWidget();
    }

    function selectFindMatch(target, match) {
        state.findMoves = true; // The selection is ours and not a new place to begin.
        try {
            if (target.selectMatch) target.selectMatch(match);
            else target.select(match.from, match.to);
        } finally {
            state.findMoves = false;
        }
    }

    function findMatchLabel() {
        const total = state.findMatches.length;
        const { invalid, more } = state.findResult || {};
        if (!state.findQuery) return '';
        if (invalid) return tr('codeStudio.findInvalid', 'Not valid');
        if (!total) return tr('codeStudio.findNoResults', 'No results');
        const count = formatNumber(total) + (more ? '+' : '');
        if (state.findIndex >= 0) return tr('codeStudio.findCounter', '{{current}} of {{total}}', { current: formatNumber(state.findIndex + 1), total: count });
        return total === 1 ? tr('codeStudio.findOne', '1 match') : tr('codeStudio.findMany', '{{count}} matches', { count });
    }

    /* ---- The bar ---- */

    function findWidgetMarkup() {
        const button = (hook, icon, label, keys = '') => {
            const title = label + (keys ? ` (${shortcutText(keys)})` : '');
            return `<button type="button" class="cs-iconbtn is-small" ${hook} title="${esc(title)}" aria-label="${esc(label)}">${csIcon(icon, 14)}</button>`;
        };
        const field = (hook, label, inside = '') => `<div class="cs-field"><input type="text" ${hook} placeholder="${esc(label)}" aria-label="${esc(label)}" spellcheck="false" autocomplete="off" autocapitalize="off">${inside}</div>`;
        const options = button('data-find-option="case" aria-pressed="false"', 'case', tr('codeStudio.findCase', 'Match case'), 'Alt+C')
            + button('data-find-option="whole" aria-pressed="false"', 'whole-word', tr('codeStudio.findWholeWord', 'Match whole word'), 'Alt+W')
            + button('data-find-option="regex" aria-pressed="false"', 'regex', tr('codeStudio.findRegex', 'Use regular expression'), 'Alt+R');
        return `${button('data-find-replace-toggle aria-expanded="false"', 'chevron-right', tr('codeStudio.findToggleReplace', 'Toggle replace'))}
            ${field('data-find-input', tr('codeStudio.findPlaceholder', 'Find'), options)}
            <span class="cs-find-count" data-find-count role="status"></span>
            <div class="cs-find-steps">
                ${button('data-find-prev', 'up', tr('codeStudio.findPrevious', 'Previous match'), 'Shift+Enter')}
                ${button('data-find-next', 'down', tr('codeStudio.findNext', 'Next match'), 'Enter')}
                ${button('data-find-part aria-pressed="false"', 'in-selection', tr('codeStudio.findInSelection', 'Find in selection'), 'Alt+L')}
            </div>
            ${button('data-find-close', 'close', tr('desktop.close', 'Close'), 'Escape')}
            <div class="cs-find-replace-row" data-find-replace-row hidden>
                ${field('data-find-replace', tr('codeStudio.replacePlaceholder', 'Replace'))}
                <span class="cs-find-steps">${button('data-find-replace-one', 'replace', tr('codeStudio.replaceOne', 'Replace'), 'Enter')}${button('data-find-replace-all', 'replace-all', tr('codeStudio.replaceAll', 'Replace All'), 'Ctrl+Enter')}</span>
            </div>`;
    }

    // The bar is built once and then only updated, so typing never loses the caret.
    function renderFindWidget() {
        const widget = shellPart('[data-find-widget]');
        if (!widget) return;
        const visible = !!state.findOpen && !!findTarget();
        if (visible && !widget.firstElementChild) {
            widget.setAttribute('role', 'search');
            widget.setAttribute('aria-label', tr('codeStudio.findInFile', 'Find in File'));
            widget.innerHTML = findWidgetMarkup();
            wireFindWidget(widget);
        }
        if (widget.hidden === visible) widget.hidden = !visible;
        if (visible) updateFindWidget(widget);
        placeFindWidget(widget, visible);
    }

    function updateFindWidget(widget) {
        const part = selector => widget.querySelector(selector);
        const target = findTarget();
        const { invalid } = state.findResult || {};
        const total = state.findMatches.length;
        const locked = target.locked !== undefined ? target.locked : canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        const write = (input, value) => { if (input !== document.activeElement && input.value !== value) input.value = value; };
        const input = part('[data-find-input]');
        write(input, state.findQuery || '');
        write(part('[data-find-replace]'), state.findReplaceText || '');
        setAttribute(input, 'aria-invalid', invalid ? 'true' : null);
        const count = part('[data-find-count]');
        setText(count, findMatchLabel());
        setAttribute(count, 'title', invalid ? tr('codeStudio.findInvalidHint', 'This regular expression is not finished or not valid.') : null);
        count.classList.toggle('is-empty', !!state.findQuery && !total);
        for (const [id, [key]] of Object.entries(FIND_OPTIONS)) {
            const button = part(`[data-find-option="${id}"]`);
            button.classList.toggle('is-active', !!state[key]);
            setAttribute(button, 'aria-pressed', String(!!state[key]));
        }
        ['[data-find-prev]', '[data-find-next]'].forEach(selector => { part(selector).disabled = !total; });
        const limit = part('[data-find-part]');
        const limited = !!findPartOf(target.view);
        limit.hidden = !target.view.state || !!target.find;
        limit.classList.toggle('is-active', limited);
        limit.disabled = !limited && !findLinesSelected(target);
        setAttribute(limit, 'aria-pressed', String(limited));
        const toggle = part('[data-find-replace-toggle]');
        setAttribute(toggle, 'aria-expanded', String(!!state.findReplaceOpen));
        part('[data-find-replace-row]').hidden = !state.findReplaceOpen;
        [['[data-find-replace-one]', tr('codeStudio.replaceOne', 'Replace'), 'Enter'], ['[data-find-replace-all]', tr('codeStudio.replaceAll', 'Replace All'), 'Ctrl+Enter']].forEach(([selector, label, keys]) => {
            const button = part(selector);
            button.disabled = !!locked || !total;
            setAttribute(button, 'title', `${label} (${shortcutText(keys)})` + (locked ? '\n' + locked : ''));
        });
    }

    // Upper right in the pane that is searched. The editor gets as much room above its first line as the bar takes, so no
    // line of the file can only be read under it; the text in view does not move for that.
    function placeFindWidget(widget, visible) {
        const editor = shellPart('[data-editor]');
        const target = visible ? findTarget() : null;
        const pane = target ? target.element.closest('.code-studio-split-pane') || editor : null;
        if (state.findPane && state.findPane !== pane) giveFindRoom(state.findPane, 0);
        state.findPane = pane;
        if (!pane) return;
        const left = pane === editor ? 0 : pane.offsetLeft;
        const top = editor.offsetTop + (pane === editor ? 0 : pane.offsetTop) + (target.head || 0);
        widget.style.top = top + FIND_GAP + 'px';
        widget.style.right = editor.clientWidth - left - pane.clientWidth + minimapWidth(target.view) + 14 + 'px';
        widget.style.maxWidth = Math.max(200, pane.clientWidth - 24) + 'px';
        widget.classList.toggle('is-narrow', pane.clientWidth < 460);
        giveFindRoom(pane, widget.offsetHeight + FIND_GAP);
        if (!state.findObserver) {
            state.findObserver = new ResizeObserver(bind(() => { if (state.findOpen) placeFindWidget(shellPart('[data-find-widget]'), true); }));
            registerDisposer(() => state.findObserver.disconnect());
            state.findObserver.observe(editor);
        }
        if (state.findObserved !== pane) {
            if (state.findObserved && state.findObserved !== editor) state.findObserver.unobserve(state.findObserved);
            state.findObserver.observe(pane);
            state.findObserved = pane;
        }
    }

    function giveFindRoom(pane, room) {
        const before = Number(pane.dataset.findRoom) || 0;
        if (before === room) return;
        pane.classList.toggle('is-finding', room > 0);
        if (room) pane.dataset.findRoom = room;
        else delete pane.dataset.findRoom;
        pane.style.setProperty('--cs-find-room', room + 'px');
        const scroller = pane.querySelector('[data-diff-mode="split"] > .cs-diff-scroll, .cm-scroller');
        if (scroller) scroller.scrollTop += room - before;
        measureVisibleEditors();
    }

    function wireFindWidget(widget) {
        const input = widget.querySelector('[data-find-input]');
        const replaceInput = widget.querySelector('[data-find-replace]');
        const click = (selector, run) => widget.querySelector(selector).addEventListener('click', bind(run));
        input.addEventListener('input', bind(() => {
            state.findQuery = input.value;
            state.findHistoryAt = -1;
            refreshFindMatches('type');
        }));
        input.addEventListener('keydown', bind(event => {
            if (event.isComposing) return;
            if (event.key === 'Enter' && event.altKey) selectAllMatches();
            else if (event.key === 'Enter') walkFindMatches(event.shiftKey ? 'previous' : 'next');
            else if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !event.altKey && !event.ctrlKey && !event.metaKey) recallFindQuery(event.key === 'ArrowUp' ? 1 : -1, input);
            else return;
            event.preventDefault();
        }));
        replaceInput.addEventListener('input', bind(() => { state.findReplaceText = replaceInput.value; }));
        replaceInput.addEventListener('keydown', bind(event => {
            if (event.key !== 'Enter' || event.isComposing) return;
            event.preventDefault();
            if (event.ctrlKey || event.metaKey) replaceAllMatches();
            else replaceCurrentMatch();
        }));
        widget.addEventListener('keydown', bind(event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                closeFindWidget();
            } else if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                const option = Object.keys(FIND_OPTIONS).find(id => FIND_OPTIONS[id][1] === event.code);
                if (!option && event.code !== 'KeyL') return;
                event.preventDefault();
                if (option) toggleFindOption(option);
                else toggleFindPart();
            }
        }));
        Object.keys(FIND_OPTIONS).forEach(id => click(`[data-find-option="${id}"]`, () => toggleFindOption(id)));
        click('[data-find-prev]', () => walkFindMatches('previous'));
        click('[data-find-next]', () => walkFindMatches('next'));
        click('[data-find-part]', toggleFindPart);
        click('[data-find-close]', closeFindWidget);
        click('[data-find-replace-one]', replaceCurrentMatch);
        click('[data-find-replace-all]', replaceAllMatches);
        click('[data-find-replace-toggle]', () => {
            state.findReplaceOpen = !state.findReplaceOpen;
            renderFindWidget();
            (state.findReplaceOpen ? replaceInput : input).focus();
        });
    }

    function toggleFindOption(id) {
        const [key] = FIND_OPTIONS[id];
        state[key] = !state[key];
        refreshFindMatches('type');
    }

    function walkFindMatches(how) {
        rememberFindQuery();
        refreshFindMatches(how);
    }

    // The last queries of this window. Arrow up in the field brings them back.
    function rememberFindQuery() {
        if (!state.findQuery) return;
        state.findHistory = [state.findQuery, ...(state.findHistory || []).filter(query => query !== state.findQuery)].slice(0, FIND_HISTORY);
        state.findHistoryAt = 0;
    }

    function recallFindQuery(step, input) {
        const list = state.findHistory || [];
        const at = Math.max(-1, Math.min(list.length - 1, (state.findHistoryAt ?? -1) + step));
        if (at === state.findHistoryAt || !list.length) return;
        state.findHistoryAt = at;
        state.findQuery = input.value = at < 0 ? '' : list[at];
        input.select();
        refreshFindMatches('type');
    }

    /* ---- Only in the marked lines ---- */

    function findLinesSelected(target) {
        if (!target.view.state || target.find) return false;
        const { from, to } = target.selection();
        return target.view.state.doc.lineAt(from).number !== target.view.state.doc.lineAt(to).number;
    }

    function limitFindToSelection(target) {
        const { doc } = target.view.state;
        const { from, to } = target.selection();
        const last = doc.lineAt(to);
        // The caret at the start of a line does not mean that line.
        showFindMarks(target.view, { part: { from: doc.lineAt(from).from, to: last.from === to && to > from ? to - 1 : last.to } });
        state.findStart = from;
    }

    function toggleFindPart() {
        const target = findTarget();
        if (!target || !target.view.state) return;
        if (findPartOf(target.view)) showFindMarks(target.view, { part: null });
        else if (findLinesSelected(target)) limitFindToSelection(target);
        else return;
        refreshFindMatches('type');
    }

    /* ---- Open and close ---- */

    // Marked text becomes the question, marked lines limit the search to them.
    function openFindWidget(showReplace) {
        const target = findTarget();
        if (!target) return;
        const widget = shellPart('[data-find-widget]');
        const inside = widget.contains(document.activeElement);
        let seeded = false;
        state.findOpen = true;
        if (showReplace) state.findReplaceOpen = true;
        if (!inside) {
            const { from, to } = target.selection();
            state.findStart = from;
            if (findLinesSelected(target)) limitFindToSelection(target);
            else if (to > from) {
                const text = target.selected ? target.selected() : target.text().slice(from, to);
                if (text) state.findQuery = state.findRegex ? escapeRegExp(text) : text;
                seeded = !!text;
            }
        }
        renderFindWidget();
        refreshFindMatches(inside ? undefined : 'type');
        const field = widget.querySelector(showReplace && (seeded || inside) ? '[data-find-replace]' : '[data-find-input]');
        field.focus();
        field.select();
    }

    function closeFindWidget() {
        const widget = shellPart('[data-find-widget]');
        const outside = widget && document.activeElement !== document.body && !widget.contains(document.activeElement);
        rememberFindQuery();
        clearTimeout(state.findTimer);
        state.findOpen = false;
        state.findMatches = [];
        state.findIndex = -1;
        if (state.cmModule) clearFindMarks();
        renderFindWidget();
        if (!outside) focusEditor();
    }

    // Another file, another pane or another text: the open bar goes on there, and only there are marks.
    function syncFindWidget() {
        if (!state.findOpen) return;
        const target = findTarget();
        if (state.cmModule) clearFindMarks(target && target.view);
        if (target) state.findStart = target.selection().from;
        refreshFindMatches();
    }

    on('editor-focus', () => syncFindWidget());

    on('selection', () => {
        if (!state.findOpen || state.findMoves) return;
        scheduleFindRefresh();
        const target = findTarget();
        if (target) state.findStart = target.selection().from;
    });
    on('file-change', () => { if (state.findOpen) scheduleFindRefresh(); });
    on('settings', () => { if (state.findOpen) requestAnimationFrame(bind(renderFindWidget)); }); // The minimap came or went.

    function scheduleFindRefresh() {
        clearTimeout(state.findTimer);
        state.findTimer = setTimeout(bind(() => { if (state.findOpen) refreshFindMatches(); }), FIND_REFRESH_MS);
    }

    /* ---- Replace ---- */

    // Replaces the match that is selected and goes to the next one. When none is selected, it only goes there: nobody should
    // replace what he has not seen.
    function replaceCurrentMatch() {
        const target = findTarget();
        if (!target || target.locked || !canWrite()) return;
        refreshFindMatches();
        const found = state.findMatches[state.findIndex];
        const match = found && target.place ? target.place(found) : found;
        if (!match) {
            refreshFindMatches('next');
            return;
        }
        const insert = findReplacement(target.text(), match, state.findResult.pattern, state.findReplaceText || '', !!state.findRegex);
        state.findMoves = true;
        try {
            target.replace([{ from: match.from, to: match.to, insert }]);
            target.select(match.from + insert.length, match.from + insert.length);
        } finally {
            state.findMoves = false;
        }
        state.findStart = findTarget().selection().from;
        refreshFindMatches('type');
    }

    // One step for "undo". The text may have changed since the last search, so it is searched again first.
    function replaceAllMatches() {
        const target = findTarget();
        if (!target || target.locked || !canWrite()) return;
        rememberFindQuery();
        refreshFindMatches();
        const matches = target.place ? state.findMatches.map(target.place).filter(Boolean) : state.findMatches;
        if (!matches.length) return;
        const text = target.text();
        const { pattern, more } = state.findResult;
        target.replace(matches.map(match => ({ from: match.from, to: match.to, insert: findReplacement(text, match, pattern, state.findReplaceText || '', !!state.findRegex) })));
        refreshFindMatches();
        flashStatus(matches.length === 1 ? tr('codeStudio.replaceDoneOne', '1 match replaced') : tr('codeStudio.replaceDone', '{{count}} replacements', { count: formatNumber(matches.length) + (more ? '+' : '') }), 4000);
    }

    // A caret at every match. Typing then writes everywhere at once.
    function selectAllMatches() {
        const target = findTarget();
        const matches = state.findMatches.filter(match => match.to > match.from);
        if (!target || !target.view.state || !matches.length) return;
        if (matches.length > FIND_SELECT_LIMIT) {
            flashStatus(tr('codeStudio.findSelectLimit', 'Too many matches to select at once. Narrow the search down.'), 5000);
            return;
        }
        if (target.selectAll) {
            target.selectAll(matches);
            return;
        }
        const { EditorSelection } = state.cmModule;
        target.view.dispatch({ selection: EditorSelection.create(matches.map(match => EditorSelection.range(match.from, match.to)), Math.max(0, state.findIndex)), userEvent: 'select.search' });
        target.view.focus();
    }

    registerStudioCommands('edit', [
        ['find-select-all', () => tr('codeStudio.findSelectAll', 'Select all matches'), { icon: 'find', when: () => state.findOpen && state.findMatches.length > 0, run: () => selectAllMatches() }]
    ]);
