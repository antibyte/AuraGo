    // The way to the caret above the editor: folders, file, and the symbols around the caret. Every part opens a menu: a
    // folder its files, the file and a symbol the symbols of the file. When the room ends, the first folders go into "…".

    const CRUMB_DELAY_MS = 60;
    const CRUMB_MENU_FILES = 200;

    function renderBreadcrumbs() {
        drawBreadcrumbs();
        renderOutline();
        previewAfterTabChange();
    }

    function drawBreadcrumbs() {
        const bar = shellPart('[data-breadcrumbs]');
        if (!bar) return;
        const tab = activeTab();
        const file = isSourceTab(tab) ? tab : null;
        if (!bar.csWired) wireBreadcrumbs(bar);
        bar.hidden = !file;
        if (!file) {
            bar.replaceChildren();
            return;
        }
        const names = codeStudioDesktopPath(file.path).split('/').filter(Boolean);
        const items = [{ key: 'more', kind: 'more' }];
        names.forEach((name, index) => {
            const path = WORKSPACE_ROOT + '/' + names.slice(0, index + 1).join('/');
            items.push({ key: 'path:' + path, kind: index === names.length - 1 ? 'file' : 'folder', name, path });
        });
        symbolsAtCaret(file).forEach((symbol, index) => items.push({ key: 'symbol:' + index, kind: 'symbol', symbol: symbol.kind, name: symbol.name }));
        items.forEach((item, index) => { item.last = index === items.length - 1; });
        syncChildren(bar, items, createCrumb, updateCrumb);
        keepOneTabStop(bar, '.cs-crumb', '.is-current');
        fitBreadcrumbs(bar);
    }

    function createCrumb(item) {
        const part = document.createElement('span');
        part.className = 'cs-crumb-part';
        part.innerHTML = `<span class="cs-crumb-sep" aria-hidden="true">${csIcon('chevron-right', 12)}</span><button type="button" class="cs-crumb" aria-haspopup="menu"></button>`;
        const button = part.lastChild;
        button.addEventListener('click', bind(() => openCrumbMenu(button, part.csItem)));
        if (item.kind === 'more') {
            button.textContent = '…';
            button.dataset.bcMore = '';
            button.title = tr('codeStudio.crumbsHidden', 'Folders in front');
            button.setAttribute('aria-label', button.title);
        }
        return part;
    }

    function updateCrumb(part, item) {
        const button = part.lastChild;
        part.csItem = item;
        part.dataset.crumb = item.kind;
        if (item.kind === 'more') return;
        if (part.dataset.name !== item.name) {
            part.dataset.name = item.name;
            button.innerHTML = item.kind === 'symbol' ? esc(item.name) : cutNameHtml(item.name, 10);
        }
        setAttribute(button, 'data-bc-path', item.path || null);
        setAttribute(button, 'data-symbol-kind', item.symbol || null);
        setAttribute(button, 'title', item.path ? codeStudioDesktopPath(item.path) : item.name);
        button.classList.toggle('is-current', item.last);
        setAttribute(button, 'aria-current', item.last ? 'location' : null);
    }

    function wireBreadcrumbs(bar) {
        bar.csWired = true;
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-label', tr('codeStudio.crumbs', 'Place in the project'));
        bar.addEventListener('keydown', bind(event => {
            if (event.key === 'ArrowDown' && event.target.matches('.cs-crumb')) {
                event.preventDefault();
                event.target.click();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                focusEditor();
            } else moveInToolbar(event, bar, '.cs-crumb');
        }));
        const observer = new ResizeObserver(bind(() => fitBreadcrumbs(bar)));
        observer.observe(bar);
        registerDisposer(() => observer.disconnect());
    }

    // The file and its symbols matter most. Folders go from the front, then the names lose their middle.
    function fitBreadcrumbs(bar) {
        const more = bar.firstElementChild;
        if (!more || !bar.clientWidth) return;
        const folders = Array.from(bar.children).filter(part => part.dataset.crumb === 'folder');
        more.hidden = true;
        folders.forEach(part => { part.hidden = false; });
        for (const part of folders) {
            if (bar.scrollWidth <= bar.clientWidth) return;
            more.hidden = false;
            part.hidden = true;
        }
    }

    /* ---- Symbols ---- */

    // From the syntax tree of the editor. A language without one gets the symbols of the outline.
    function symbolsAtCaret(tab) {
        const view = focusedEditorView(tab);
        const cm = state.cmModule;
        if (tab.problem || !view) return [];
        if (view.state && cm && cm.ensureSyntaxTree) {
            const head = view.state.selection.main.head;
            const tree = cm.ensureSyntaxTree(view.state, head, 15);
            if (tree && tree.topNode.firstChild) return CodeStudioCrumbModel.symbolsAt(tree.resolveInner(head, -1), (from, to) => view.state.sliceDoc(from, to));
        }
        return DOC.symbolPath(symbolsOfTab(tab), codeStudioCursor().line);
    }

    // The scan reads the whole file, so one result serves until the text changes.
    function symbolsOfTab(tab) {
        const known = tab.symbolScan;
        if (known && known.revision === (tab.revision || 0) && known.path === tab.path) return known.symbols;
        const symbols = scanDocumentSymbols(tab);
        tab.symbolScan = { revision: tab.revision || 0, path: tab.path, symbols };
        return symbols;
    }

    function scheduleBreadcrumbs() {
        const instance = state;
        clearTimeout(instance.crumbTimer);
        instance.crumbTimer = setTimeout(bindInstance(instance, drawBreadcrumbs), CRUMB_DELAY_MS);
    }

    on('selection', ({ tab }) => { if (tab === activeTab()) scheduleBreadcrumbs(); });
    on('file-change', ({ tab }) => { if (tab === activeTab()) scheduleBreadcrumbs(); });
    on('editor-focus', ({ tab }) => { if (tab === activeTab()) scheduleBreadcrumbs(); });

    /* ---- Menus ---- */

    function openCrumbMenu(button, item) {
        if (item.kind === 'symbol' || item.kind === 'file') openSymbolMenu(button);
        else if (item.kind === 'folder') openFolderMenu(button, item.path);
        else openMenu(button, () => Array.from(button.closest('[data-breadcrumbs]').children).filter(part => part.csItem.kind === 'folder' && part.hidden)
            .map(part => ({ label: part.csItem.name, icon: 'folder', run: () => openFolderMenu(button, part.csItem.path) })), { label: button.title });
    }

    // The symbols of the file with a filter. It starts at the one around the caret.
    function openSymbolMenu(button) {
        const tab = activeTab();
        const symbols = isSourceTab(tab) && !tab.problem ? symbolsOfTab(tab) : [];
        const around = DOC.symbolPath(symbols, codeStudioCursor().line);
        const filter = tr('codeStudio.filterSymbols', 'Filter symbols');
        const none = tr('codeStudio.noOutline', 'No symbols found in this file.');
        let shown = symbols;
        let selected = Math.max(0, symbols.indexOf(around[around.length - 1]));
        openPopover(button, (body, handle) => {
            body.innerHTML = symbols.length ? `<div class="cs-popover-head cs-tab-filter">${csIcon('search', 15)}<input type="text" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-label="${esc(filter)}" placeholder="${esc(filter)}"></div>
                <div class="cs-popover-scroll cs-symbol-list" role="listbox"></div>` : `<div class="cs-popover-scroll cs-symbol-list"><p>${esc(none)}</p></div>`;
            const input = body.querySelector('input');
            const list = body.querySelector('.cs-symbol-list');
            if (!input) return;
            const select = index => {
                selected = index;
                list.querySelectorAll('[data-symbol]').forEach((row, at) => {
                    row.classList.toggle('is-selected', at === index);
                    row.setAttribute('aria-selected', at === index ? 'true' : 'false');
                    if (at === index) row.scrollIntoView({ block: 'nearest' });
                });
            };
            const draw = () => {
                list.innerHTML = shown.length ? shown.map((symbol, index) => `<button type="button" class="cs-row" role="option" tabindex="-1" data-symbol="${index}" style="--cs-depth:${input.value ? 0 : Math.min(symbol.level, 6)}">
                    <span class="cs-outline-sign" data-kind="${esc(symbol.kind)}" aria-hidden="true">${esc(outlineSymbolSign(symbol.kind))}</span><span class="cs-row-label">${esc(symbol.name)}</span><span class="cs-symbol-line">${symbol.line}</span></button>`).join('')
                    : `<p>${esc(tr('codeStudio.noResults', 'No results found'))}</p>`;
                select(shown.length ? Math.min(selected, shown.length - 1) : -1);
            };
            const go = symbol => {
                if (!symbol) return;
                handle.close();
                if (activeTab() === tab) jumpToLine(symbol.line, symbol.column);
            };
            input.addEventListener('input', bind(() => {
                const terms = input.value.toLowerCase().split(/\s+/);
                shown = symbols.filter(symbol => terms.every(term => symbol.name.toLowerCase().includes(term)));
                selected = 0;
                draw();
            }));
            body.addEventListener('keydown', bind(event => {
                const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[event.key];
                if (step && shown.length) select(Math.abs(step) === 1 ? (selected + step + shown.length) % shown.length : Math.max(0, Math.min(shown.length - 1, selected + step)));
                else if (event.key === 'Enter' && !event.isComposing) go(shown[selected]);
                else return;
                event.preventDefault();
            }));
            list.addEventListener('click', bind(event => {
                const row = event.target.closest('[data-symbol]');
                if (row) go(shown[Number(row.dataset.symbol)]);
            }));
            draw();
        }, { label: tr('codeStudio.symbolsOf', 'Symbols in {{name}}', { name: baseName(tab.path) }), title: baseName(tab.path), className: 'cs-symbol-menu', placement: 'bottom-start', focus: 'input', sheet: true });
    }

    // One menu for the way through the folders: a folder in it shows its own files in the same place.
    function openFolderMenu(button, path) {
        const target = state;
        const view = { path, entries: null, failed: false };
        const active = activeTab() ? activeTab().path : '';
        const items = () => {
            const list = [];
            if (view.path !== WORKSPACE_ROOT) list.push({ label: parentPath(view.path) === WORKSPACE_ROOT ? projectName() : baseName(parentPath(view.path)), icon: 'back', keepOpen: true, run: () => show(parentPath(view.path)) });
            list.push({ label: tr('codeStudio.showFolder', 'Show in the file tree'), icon: 'reveal', run: () => revealFolder(view.path) }, { type: 'separator' });
            if (view.failed) list.push({ label: tr('codeStudio.folderUnreadable', 'This folder cannot be read now.'), disabled: true });
            else if (!view.entries) list.push({ label: tr('codeStudio.loading', 'Loading…'), disabled: true });
            else if (!view.entries.length) list.push({ label: tr('codeStudio.emptyFolder', 'Empty folder'), disabled: true });
            (view.entries || []).slice(0, CRUMB_MENU_FILES).forEach(entry => list.push(entry.type === 'directory'
                ? { label: entry.name, icon: 'folder', keepOpen: true, checked: active.startsWith(entry.path + '/'), type: 'radio', run: () => show(entry.path) }
                : { label: entry.name, badge: entry.path, checked: entry.path === active, type: 'radio', run: () => openFilePreview(entry.path) }));
            if (view.entries && view.entries.length > CRUMB_MENU_FILES) {
                list.push({ label: tr('codeStudio.moreFiles', '{{count}} more files', { count: view.entries.length - CRUMB_MENU_FILES }), icon: 'more', run: () => revealFolder(view.path) });
            }
            return list;
        };
        const show = async next => {
            Object.assign(view, { path: next, entries: null, failed: false });
            let answer = null;
            try {
                answer = await runAsyncStep(target, () => apiClient.files(next));
            } catch (_) {
                view.failed = true;
            }
            if (!isLiveInstance(target) || view.path !== next) return;
            const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
            if (answer) view.entries = (answer.files || []).slice().sort((a, b) => Number(b.type === 'directory') - Number(a.type === 'directory') || order.compare(a.name, b.name));
            if (menu && menu.open) runWithInstance(target, () => menu.update(items));
        };
        const loading = show(path);
        let menu = null;
        // A fast answer opens the finished menu; a slow one opens it with a word about it.
        Promise.race([loading, new Promise(resolve => setTimeout(resolve, 160))]).then(bindInstance(target, () => {
            if (button.isConnected) menu = openMenu(button, items, { label: baseName(path), title: baseName(path), className: 'cs-crumb-menu' });
        }));
    }

    // Shows a folder in the tree: opens the files view, unfolds the way to it and puts the keyboard on its row.
    async function revealFolder(path) {
        const target = state;
        showView('files');
        if (path !== state.currentPath && !path.startsWith(state.currentPath + '/')) await refreshFiles(WORKSPACE_ROOT);
        await runAsyncStep(target, () => revealInTree(path + '/-'));
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            state.selectedDir = path;
            renderTree();
            const tree = viewHost('files') && viewHost('files').querySelector('[data-file-tree]');
            const row = tree && treeRow(tree, path);
            if (!row) return;
            row.scrollIntoView({ block: 'nearest' });
            row.focus({ preventScroll: true });
        });
    }
