    // The palette: files and commands in one list, ":" goes to a line and "@" to a symbol of the open file. The commands
    // come from the registry. There is one palette for all windows; it belongs to the window that opened it.

    const palette = { owner: null, element: null, items: [], selected: 0, query: '', release: null };

    // How well a text fits: at the start of a word is better than inside of one, letters in order are the last resort.
    function paletteScore(query, text) {
        const wanted = query.toLowerCase();
        const value = String(text || '').toLowerCase();
        const at = value.indexOf(wanted);
        if (at === 0) return 4;
        if (at > 0) return /[a-z0-9]/.test(value[at - 1]) ? 2 : 3;
        let index = 0;
        for (const letter of value) if (letter === wanted[index]) index += 1;
        return index === wanted.length ? 1 : 0;
    }

    function paletteHighlight(text, query) {
        const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
        if (at >= 0) return `${esc(text.slice(0, at))}<mark>${esc(text.slice(at, at + query.length))}</mark>${esc(text.slice(at + query.length))}`;
        let index = 0;
        return Array.from(text, letter => {
            if (index >= query.length || letter.toLowerCase() !== query[index].toLowerCase()) return esc(letter);
            index += 1;
            return `<mark>${esc(letter)}</mark>`;
        }).join('');
    }

    function paletteFiles() {
        const seen = new Set();
        const files = [];
        const add = (path, group) => {
            if (!path || seen.has(path)) return;
            seen.add(path);
            files.push({ type: 'file', group, path, label: baseName(path), detail: codeStudioDesktopPath(parentPath(path)) });
        };
        state.openTabs.filter(isSourceTab).forEach(tab => add(tab.path, 'recent'));
        state.recentFiles.slice(0, 8).forEach(path => add(path, 'recent'));
        knownFiles().forEach(file => add(file.path, 'files'));
        return files;
    }

    function paletteCommands() {
        return availableCommands().filter(command => command.id !== 'command-palette' && command.id !== 'go-to-file')
            .map(command => Object.assign({ type: 'command', group: 'commands' }, command));
    }

    function paletteHint(label, icon) {
        return [{ type: 'hint', group: 'target', icon, label }];
    }

    function paletteLine(rest) {
        const tab = activeTab();
        if (!isSourceTab(tab)) return paletteHint(tr('codeStudio.noFileOpen', 'No file open'), 'goto-line');
        const view = focusedEditorView(tab);
        const count = view && view.state && view.state.doc ? view.state.doc.lines : String(tab.content || '').split('\n').length;
        const match = /^\s*(\d+)\s*(?:[:,]\s*(\d+)\s*)?$/.exec(rest);
        if (!match) return paletteHint(tr('codeStudio.goToLineHint', 'Type a line number between 1 and {{count}}. Add :column to jump to a column.', { count }), 'goto-line');
        const line = Math.min(Math.max(1, Number(match[1])), count);
        const column = match[2] ? Math.max(1, Number(match[2])) : 0;
        return [{
            type: 'line', group: 'target', icon: 'goto-line', line, column: column || 1,
            label: column ? tr('codeStudio.goToLineColumnItem', 'Go to line {{line}}, column {{column}}', { line, column }) : tr('codeStudio.goToLineItem', 'Go to line {{line}}', { line })
        }];
    }

    function paletteSymbols(query) {
        if (!isSourceTab(activeTab())) return paletteHint(tr('codeStudio.noFileOpen', 'No file open'), 'symbol');
        const symbols = documentSymbols().map(symbol => ({
            type: 'line', group: 'target', icon: 'symbol', label: symbol.name, line: symbol.line, column: symbol.column,
            detail: symbol.kind + ' · ' + tr('codeStudio.cursorPosition', 'Ln {{line}}, Col {{column}}', { line: symbol.line, column: symbol.column }),
            score: query ? paletteScore(query, symbol.name) : 1
        })).filter(symbol => symbol.score);
        if (query) symbols.sort((a, b) => b.score - a.score);
        return symbols.length ? symbols : paletteHint(tr('codeStudio.noOutline', 'No symbols found in this file.'), 'symbol');
    }

    function paletteItems(query) {
        if (query[0] === ':') return paletteLine(query.slice(1));
        if (query[0] === '@') return paletteSymbols(query.slice(1).trim());
        const files = paletteFiles();
        if (!query) return [...files.filter(file => file.group === 'recent'), ...paletteCommands()];
        const rank = item => Object.assign(item, { score: Math.max(paletteScore(query, item.label) * 2, item.path ? paletteScore(query, codeStudioDesktopPath(item.path)) : 0) });
        const found = list => list.map(rank).filter(item => item.score).sort((a, b) => b.score - a.score);
        const hits = [found(files).slice(0, 60).map(item => Object.assign(item, { group: 'files' })), found(paletteCommands())];
        // The group with the best match stands first.
        return (hits[1][0]?.score || 0) > (hits[0][0]?.score || 0) ? hits.reverse().flat() : hits.flat();
    }

    function renderPaletteItems() {
        const { element, query } = palette;
        const list = element.querySelector('[data-cp-results]');
        const input = element.querySelector('input');
        const names = {
            recent: tr('codeStudio.paletteRecent', 'Recently opened'), files: tr('codeStudio.files', 'Files'), commands: tr('codeStudio.commands', 'Commands'),
            target: query[0] === '@' ? tr('codeStudio.symbols', 'Symbols') : tr('codeStudio.goToLine', 'Go to Line...')
        };
        const marked = query[0] === '@' ? query.slice(1).trim() : query[0] === ':' ? '' : query;
        let group = '';
        list.innerHTML = palette.items.map((item, index) => {
            const head = item.group === group ? '' : `<div class="cs-cp-section-label" role="presentation">${esc(names[item.group])}</div>`;
            group = item.group;
            const sign = item.type === 'file' ? fileBadge(item.path) : csIcon(item.icon || 'command', 16);
            return `${head}<div class="cs-cp-item${item.type === 'hint' ? ' cs-cp-hint' : ''}" id="cs-cp-${index}" data-index="${index}" role="option" aria-selected="false">
                <span class="cs-cp-item-icon">${sign}</span><span class="cs-cp-item-label">${paletteHighlight(item.label, marked)}</span>
                ${item.detail ? `<span class="cs-cp-item-path">${esc(item.detail)}</span>` : ''}${item.shortcut ? `<kbd class="cs-kbd">${esc(shortcutText(item.shortcut, ' '))}</kbd>` : ''}
            </div>`;
        }).join('') || `<div class="cs-cp-empty" role="status">${esc(tr('codeStudio.noResults', 'No results found'))}</div>`;
        input.setAttribute('aria-expanded', String(palette.items.length > 0));
        list.scrollTop = 0;
        selectPaletteItem(0);
    }

    function selectPaletteItem(index, scroll) {
        const { element } = palette;
        palette.selected = Math.max(0, Math.min(index, palette.items.length - 1));
        element.querySelectorAll('.cs-cp-item').forEach(row => {
            const selected = Number(row.dataset.index) === palette.selected;
            row.classList.toggle('selected', selected);
            row.setAttribute('aria-selected', String(selected));
            if (selected && scroll) row.scrollIntoView({ block: 'nearest' });
        });
        setAttribute(element.querySelector('input'), 'aria-activedescendant', palette.items.length ? 'cs-cp-' + palette.selected : null);
    }

    function runPaletteItem(index, side) {
        const item = palette.items[index];
        const instance = palette.owner;
        if (!item || item.type === 'hint') return;
        closePalette();
        if (!isLiveInstance(instance)) return;
        runWithInstance(instance, () => {
            if (item.type === 'line') jumpToLine(item.line, item.column);
            else if (item.type === 'file') (side ? openToSide(item.path) : openFile(item.path).then(bind(focusEditor)).catch(bind(showOperationError)));
            else runCommand(item.id);
        });
    }

    function openPalette(windowId, query) {
        closePalette();
        const instance = windowId ? instances.get(windowId) : currentInstance();
        if (!isLiveInstance(instance)) return;
        closeOverlays();
        const placeholder = tr('codeStudio.cpPlaceholder', 'Search files, commands, tabs...');
        const element = document.createElement('div');
        element.className = 'cs-command-palette-backdrop';
        element.innerHTML = `<div class="cs-command-palette" role="dialog" aria-modal="true" aria-label="${esc(tr('codeStudio.commandPalette', 'Command Palette'))}">
            <div class="cs-command-palette-input">${csIcon('search', 16)}
                <input type="text" role="combobox" aria-expanded="true" aria-controls="cs-cp-list" aria-autocomplete="list" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" autocomplete="off" spellcheck="false" inputmode="search" enterkeyhint="go" autocapitalize="off">
            </div>
            <div class="cs-command-palette-results cs-scroll" id="cs-cp-list" data-cp-results role="listbox"></div>
            <div class="cs-command-palette-foot" aria-hidden="true">
                <span><kbd class="cs-kbd">:</kbd>${esc(tr('codeStudio.paletteLine', 'Line'))}</span><span><kbd class="cs-kbd">@</kbd>${esc(tr('codeStudio.symbols', 'Symbols'))}</span>
                <span class="cs-palette-side"><kbd class="cs-kbd">${esc(shortcutText('Ctrl+Enter', ' '))}</kbd>${esc(tr('codeStudio.openToSide', 'Open to the Side'))}</span>
            </div>
        </div>`;
        document.body.append(element);
        Object.assign(palette, { owner: instance, element, query: typeof query === 'string' ? query : '', release: trapDialogFocus(element) });
        runWithInstance(instance, placePalette);
        const input = element.querySelector('input');
        const list = element.querySelector('[data-cp-results]');
        const row = event => event.target.closest('.cs-cp-item');
        const inside = fn => bindInstance(instance, fn);
        input.value = palette.query;
        input.addEventListener('input', inside(() => {
            palette.query = input.value.trim();
            palette.items = paletteItems(palette.query);
            renderPaletteItems();
        }));
        input.addEventListener('keydown', inside(event => {
            const steps = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 };
            if (event.isComposing) return;
            if (steps[event.key]) {
                const last = palette.items.length - 1;
                const next = palette.selected + steps[event.key];
                selectPaletteItem(Math.abs(steps[event.key]) > 1 ? next : next < 0 ? last : next > last ? 0 : next, true);
            } else if (event.key === 'Enter') runPaletteItem(palette.selected, event.ctrlKey || event.metaKey);
            else if (event.key === 'Escape') closePalette();
            else return;
            event.preventDefault();
            event.stopPropagation();
        }));
        element.addEventListener('mousedown', event => {
            if (event.target === element) closePalette();
            else if (event.target !== input) event.preventDefault(); // The keyboard stays in the field.
        });
        list.addEventListener('click', inside(event => { if (row(event)) runPaletteItem(Number(row(event).dataset.index), event.ctrlKey || event.metaKey); }));
        list.addEventListener('mousemove', inside(event => {
            const target = row(event);
            if (target && Number(target.dataset.index) !== palette.selected) selectPaletteItem(Number(target.dataset.index));
        }));
        runWithInstance(instance, () => {
            palette.items = paletteItems(palette.query);
            renderPaletteItems();
        });
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
    }

    // Unfolds out of the command center, over the window it belongs to.
    function placePalette() {
        const frame = (state.root.closest('.vd-window') || state.root).getBoundingClientRect();
        const box = palette.element.querySelector('.cs-command-palette');
        const width = Math.min(640, frame.width - 24, window.innerWidth - 24);
        const top = Math.max(8, frame.top + 7);
        box.style.width = width + 'px';
        box.style.left = Math.round(Math.max(12, Math.min(frame.left + (frame.width - width) / 2, window.innerWidth - width - 12))) + 'px';
        box.style.top = Math.round(top) + 'px';
        box.style.maxHeight = Math.round(Math.max(220, Math.min(560, window.innerHeight - top - 16))) + 'px';
    }

    function closePalette(windowId) {
        if (!palette.element || (windowId && palette.owner.windowId !== windowId)) return;
        const { element, release } = palette;
        Object.assign(palette, { owner: null, element: null, items: [], release: null });
        element.remove();
        release();
    }

    window.CodeStudioCommandPalette = {
        open: openPalette,
        close: closePalette,
        toggle(windowId) {
            if (palette.element && (!windowId || palette.owner.windowId === windowId)) closePalette();
            else openPalette(windowId);
        },
        // What is possible has changed, for example the desktop is read-only now.
        refresh(windowId) {
            if (!palette.element || palette.owner.windowId !== windowId) return;
            runWithInstance(palette.owner, () => {
                palette.items = paletteItems(palette.query);
                renderPaletteItems();
            });
        }
    };
