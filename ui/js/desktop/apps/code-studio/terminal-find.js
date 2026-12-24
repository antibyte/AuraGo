    // Search in the output of a terminal: the bar of the editor, over the screen with the keyboard. What was printed last is
    // the most likely thing to look for, so the search begins at the end and Enter goes up.

    const TERMINAL_FIND_LIMIT = 1000;    // from here on the addon marks nothing more and knows no position
    // Button in the field: the option of the addon, icon, and its key together with Alt.
    const TERMINAL_FIND_OPTIONS = { caseSensitive: ['case', 'KeyC'], wholeWord: ['whole-word', 'KeyW'], regex: ['regex', 'KeyR'] };
    const terminalSearchAddons = new WeakMap();

    // What there is to search in: { term, host }.
    function terminalFindScreen() {
        const item = activeTerminalItem();
        if (item) return typeof item.search === 'function' ? callTerminalItem(item, 'search') || null : null;
        const session = activeTerminalSession();
        return session && session.term ? { term: session.term, host: session.pane } : null;
    }

    function openTerminalFind() {
        const screen = terminalFindScreen();
        if (!screen || !window.SearchAddon) return;
        const selected = screen.term.getSelection();
        let find = state.terminalFind;
        if (!find || find.term !== screen.term) {
            closeTerminalFind();
            find = state.terminalFind = { ...screen, options: {}, ...(state.terminalFindLast || {}), index: -1, count: 0 };
            find.bar = createTerminalFindBar(find);
            screen.host.append(find.bar);
            find.results = terminalSearch(find.term).onDidChangeResults(bind(({ resultIndex, resultCount }) => {
                find.index = resultIndex;
                find.count = resultCount;
                renderTerminalFind(find);
            }));
        }
        if (selected && !selected.includes('\n') && selected.trim()) find.query = selected.trim();
        const input = find.bar.querySelector('input');
        input.value = find.query || '';
        input.focus();
        input.select();
        findInTerminal('type');
    }

    function closeTerminalFind(back) {
        const find = state.terminalFind;
        if (!find) return;
        state.terminalFind = null;
        state.terminalFindLast = { query: find.query, options: find.options };
        find.results.dispose();
        find.bar.remove();
        if (!find.term.element) return;
        terminalSearch(find.term).clearDecorations();
        if (back) find.term.focus();
    }

    function terminalSearch(term) {
        if (!terminalSearchAddons.has(term)) {
            const addon = new window.SearchAddon.SearchAddon({ highlightLimit: TERMINAL_FIND_LIMIT });
            term.loadAddon(addon);
            terminalSearchAddons.set(term, addon);
        }
        return terminalSearchAddons.get(term);
    }

    // where: 'up', 'down', or 'type' for the nearest place while the text changes.
    function findInTerminal(where) {
        const find = state.terminalFind;
        if (!find || !find.term.element) return;
        const addon = terminalSearch(find.term);
        find.invalid = false;
        if (find.options.regex) try { RegExp(find.query); } catch (_) { find.invalid = true; }
        if (!find.query || find.invalid) {
            addon.clearDecorations();
            find.term.clearSelection();
            find.count = 0;
            renderTerminalFind(find);
            return;
        }
        const mark = resolveColor('--cs-find');
        const active = resolveColor('--cs-find-active');
        const border = resolveColor('--cs-warning');
        const options = {
            ...find.options, incremental: where === 'type',
            decorations: { matchBackground: mark, matchOverviewRuler: border, activeMatchBackground: active, activeMatchBorder: border, activeMatchColorOverviewRuler: border }
        };
        const found = where === 'down' ? addon.findNext(find.query, options) : addon.findPrevious(find.query, options);
        if (!found) find.count = 0;
        renderTerminalFind(find);
    }

    // The colours of the marks are part of them.
    function refreshTerminalFind() {
        if (!state.terminalFind) return;
        terminalSearch(state.terminalFind.term).clearDecorations();
        findInTerminal('type');
    }

    /* ---- The bar ---- */

    function createTerminalFindBar(find) {
        const bar = document.createElement('div');
        const button = (hook, icon, label, keys) => `<button type="button" class="cs-iconbtn is-small" ${hook} title="${esc(`${label} (${shortcutText(keys)})`)}" aria-label="${esc(label)}">${csIcon(icon, 14)}</button>`;
        const label = tr('codeStudio.terminalFind', 'Find in Terminal');
        const words = { caseSensitive: tr('codeStudio.findCase', 'Match case'), wholeWord: tr('codeStudio.findWholeWord', 'Match whole word'), regex: tr('codeStudio.findRegex', 'Use regular expression') };
        bar.className = 'cs-find-widget cs-terminal-find';
        bar.dataset.terminalFind = '';
        bar.setAttribute('role', 'search');
        bar.setAttribute('aria-label', label);
        bar.innerHTML = `<div class="cs-field"><input type="text" placeholder="${esc(tr('codeStudio.findPlaceholder', 'Find'))}" aria-label="${esc(label)}" spellcheck="false" autocomplete="off" autocapitalize="off">${
            Object.entries(TERMINAL_FIND_OPTIONS).map(([id, [icon, code]]) => button(`data-terminal-find-option="${id}" aria-pressed="false"`, icon, words[id], 'Alt+' + code.slice(3))).join('')}</div>
            <span class="cs-find-count" role="status"></span>
            <div class="cs-find-steps">${button('data-terminal-find-step="up"', 'up', tr('codeStudio.findPrevious', 'Previous match'), 'Enter')}${button('data-terminal-find-step="down"', 'down', tr('codeStudio.findNext', 'Next match'), 'Shift+Enter')}</div>
            ${button('data-terminal-find-close', 'close', tr('desktop.close', 'Close'), 'Escape')}`;
        const input = bar.querySelector('input');
        const toggle = id => {
            find.options = { ...find.options, [id]: !find.options[id] };
            findInTerminal('type');
        };
        input.addEventListener('input', bind(() => {
            find.query = input.value;
            findInTerminal('type');
        }));
        bar.addEventListener('click', bind(event => {
            const pressed = event.target.closest('button');
            if (!pressed) return;
            const { terminalFindOption, terminalFindStep } = pressed.dataset;
            if (terminalFindOption) toggle(terminalFindOption);
            else if (terminalFindStep) findInTerminal(terminalFindStep);
            else closeTerminalFind(true);
        }));
        bar.addEventListener('keydown', bind(event => {
            if (event.isComposing) return;
            const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
            const option = event.altKey && !event.ctrlKey && !event.metaKey && Object.keys(TERMINAL_FIND_OPTIONS).find(id => TERMINAL_FIND_OPTIONS[id][1] === event.code);
            if (event.key === 'Escape') closeTerminalFind(true);
            else if (option) toggle(option);
            else if (plain && event.key === 'Enter' && event.target === input) findInTerminal(event.shiftKey ? 'down' : 'up');
            else if (plain && event.key === 'F3') findInTerminal(event.shiftKey ? 'up' : 'down');
            else if (window.CodeStudioShortcutKeys.matches(event, 'Ctrl+F', studioKeyboard())) input.select();
            else return;
            event.preventDefault();
            event.stopPropagation();
        }));
        const width = new ResizeObserver(() => bar.classList.toggle('is-narrow', bar.parentElement && bar.parentElement.clientWidth < 340));
        width.observe(find.host);
        return bar;
    }

    function terminalFindLabel({ query, invalid, count, index }) {
        if (!query) return '';
        if (invalid) return tr('codeStudio.findInvalid', 'Not valid');
        if (!count) return tr('codeStudio.findNoResults', 'No results');
        const total = formatNumber(count) + (count >= TERMINAL_FIND_LIMIT ? '+' : '');
        return index >= 0 ? tr('codeStudio.findCounter', '{{current}} of {{total}}', { current: formatNumber(index + 1), total }) : tr('codeStudio.findMany', '{{count}} matches', { count: total });
    }

    function renderTerminalFind(find) {
        const { bar, query, options, invalid, count } = find;
        const label = bar.querySelector('.cs-find-count');
        setText(label, terminalFindLabel(find));
        label.classList.toggle('is-empty', !!query && !count);
        setAttribute(bar.querySelector('input'), 'aria-invalid', invalid ? 'true' : null);
        bar.querySelectorAll('[data-terminal-find-step]').forEach(button => { button.disabled = !count; });
        bar.querySelectorAll('[data-terminal-find-option]').forEach(button => {
            const on = !!options[button.dataset.terminalFindOption];
            button.classList.toggle('is-active', on);
            setAttribute(button, 'aria-pressed', String(on));
        });
    }
