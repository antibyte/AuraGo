    // The picker body of the central file dialog: sidebar, toolbar, list/grid, preview pane, keyboard.
    // The modal dialog and embed() both mount it; it owns every listener, timer, observer and request it starts
    // and releases them in destroy().
    const FILE_DIALOG_CHUNK = 300;
    const FILE_DIALOG_COLLATOR = typeof Intl !== 'undefined' ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }) : null;

    function fileDialogGlyph(name, fallback) {
        if (typeof iconMarkup === 'function') {
            try {
                const markup = iconMarkup(name, fallback, 'vd-file-dialog-glyph', 16, 'action');
                if (markup) return markup;
            } catch (_) { /* fall back to text */ }
        }
        return `<span class="vd-file-dialog-glyph vd-file-dialog-glyph-text" aria-hidden="true">${fileDialogEscape(fallback)}</span>`;
    }

    // '' when fine, otherwise the reason. Shared by the save field, new folder and rename.
    function fileDialogNameProblem(name) {
        const value = String(name == null ? '' : name).trim();
        if (!value) return 'required';
        if (/[\\/]/.test(value) || value === '.' || value === '..' || /[\x00-\x1f\x7f]/.test(value)) return 'invalid';
        return '';
    }

    function createFileDialogView(host, cfg) {
        const source = cfg.source;
        const mode = cfg.mode;
        const isMulti = mode === 'open-files';
        const isFolder = mode === 'select-folder';
        const isSave = mode === 'save-file';
        const readonly = !!cfg.readonly || !!source.readonly;
        const compact = !!cfg.compact;
        const canMkdir = !readonly && (source.workspace || !!source.mkdir) && !cfg.noMkdir;
        const canRename = !readonly && source.workspace;
        const canUpload = !readonly && source.workspace && !cfg.device && !cfg.noUpload;
        const canFavorite = source.workspace && !compact;
        const hasPreview = !compact && cfg.preview !== false;
        const rootPath = source.style === 'absolute' ? '/' : '';
        const life = new AbortController();
        const timers = new Set();
        const prefs = fileDialogReadPrefs();
        let viewMode = prefs.view;
        let sortBy = prefs.sortBy;
        let sortAsc = prefs.sortAsc;
        let showHidden = prefs.hidden;
        let previewOn = hasPreview && prefs.preview;

        let path = rootPath;
        let entries = [];
        let shown = [];
        let firstExtra = -1;
        let searchExtras = [];
        let searchTruncated = false;
        let selected = new Set();
        let anchor = -1;
        let activeIndex = -1;
        let query = '';
        let rendered = 0;
        let rowEls = [];
        let loading = false;
        let loadError = null;
        let listingFailed = false;
        let missing = false;
        let loadGen = 0;
        let loadAbort = null;
        let pending = null;
        let searchAbort = null;
        let searchGen = 0;
        let hist = [];
        let histIdx = -1;
        let starting = false;
        let destroyed = false;
        let firstReported = false;
        let uploading = false;
        let typeBuffer = '';
        let typeTimer = 0;
        let previewTimer = 0;
        let observer = null;
        let rootNames = null;
        let sortMenu = null;
        let dragDepth = 0;
        let readyResolve;
        const readyPromise = new Promise(resolve => { readyResolve = resolve; });

        const text = (key, fallback, vars) => fileDialogText('desktop.file_dialog_' + key, fallback, vars);
        const esc = fileDialogEscape;
        const later = (fn, ms) => {
            const id = window.setTimeout(() => { timers.delete(id); if (!destroyed) fn(); }, ms);
            timers.add(id);
            return id;
        };
        const stop = id => { if (id) { window.clearTimeout(id); timers.delete(id); } };
        const tool = (action, glyph, fallback, label, extra) => `<button type="button" class="vd-file-dialog-tool" data-fd-action="${action}" title="${esc(label)}" aria-label="${esc(label)}"${extra || ''}>${fileDialogGlyph(glyph, fallback)}</button>`;

        host.innerHTML = `<div class="vd-file-dialog-layout${compact ? ' is-compact' : ''}${hasPreview ? '' : ' no-preview'}" data-view="${viewMode}" data-preview="${previewOn ? 'true' : 'false'}">
            <aside class="vd-file-dialog-sidebar" data-file-dialog-sidebar aria-label="${esc(text('places', 'Places'))}"></aside>
            <section class="vd-file-dialog-main">
                <div class="vd-file-dialog-toolbar">
                    <div class="vd-file-dialog-navgroup">
                        ${tool('back', 'chevron-left', '<', text('back', 'Back'))}${tool('forward', 'chevron-right', '>', text('forward', 'Forward'))}${tool('up', 'arrow-up', '^', text('up', 'Parent folder'))}
                    </div>
                    <nav class="vd-file-dialog-breadcrumbs" data-file-dialog-breadcrumbs aria-label="${esc(text('path_label', 'Folder path'))}"></nav>
                    <div class="vd-file-dialog-tools">
                        <input class="vd-file-dialog-search" data-file-dialog-search type="search" placeholder="${esc(text('search', 'Search'))}" aria-label="${esc(text('search', 'Search'))}" autocomplete="off" inputmode="search" enterkeyhint="search" autocapitalize="off">
                        ${canMkdir ? tool('newfolder', 'folder-plus', '+', text('new_folder', 'New folder')) : ''}
                        ${tool('sort', 'sort', 'S', text('sort', 'Sort'), ' aria-haspopup="menu" aria-expanded="false"')}
                        ${tool('view', 'grid', '#', text('view_grid', 'Grid view'))}
                        ${hasPreview ? tool('preview', 'columns', '|', text('preview', 'Preview'), ' aria-pressed="false"') : ''}
                        ${tool('hidden', 'eye', 'H', text('hidden_files', 'Show hidden files'), ' aria-pressed="false"')}
                        ${canFavorite ? tool('favorite', 'star', '*', text('favorite_add', 'Add to favorites'), ' aria-pressed="false"') : ''}
                    </div>
                </div>
                <div class="vd-file-dialog-body">
                    <div class="vd-file-dialog-listwrap">
                        <div class="vd-file-dialog-colhead" data-file-dialog-colhead>
                            <span></span>
                            <button type="button" data-fd-sort="name">${esc(text('sort_name', 'Name'))}</button>
                            <button type="button" data-fd-sort="date">${esc(text('sort_date', 'Date modified'))}</button>
                            <button type="button" data-fd-sort="type">${esc(text('sort_type', 'Type'))}</button>
                            <button type="button" data-fd-sort="size">${esc(text('sort_size', 'Size'))}</button>
                        </div>
                        <div class="vd-file-dialog-list" data-file-dialog-list data-view="${viewMode}" data-file-dialog-multi-select="${isMulti ? 'true' : 'false'}" role="listbox" tabindex="-1" aria-multiselectable="${isMulti ? 'true' : 'false'}" aria-label="${esc(text('items_count', '{{count}} items', { count: 0 }))}"></div>
                        <div class="vd-file-dialog-drop" hidden><span>${esc(text('drop_hint', 'Drop files here'))}</span></div>
                    </div>
                    ${hasPreview ? '<aside class="vd-file-dialog-preview" data-file-dialog-preview></aside>' : ''}
                </div>
                <div class="vd-file-dialog-statusbar">
                    <span class="vd-file-dialog-count" data-fd-count role="status" aria-live="polite"></span>
                    <span class="vd-file-dialog-message" data-fd-message role="status" aria-live="polite"></span>
                    <progress class="vd-file-dialog-progress" data-fd-progress max="100" value="0" hidden></progress>
                </div>
            </section>
        </div>`;
        const root = host.firstElementChild;
        const sidebar = root.querySelector('[data-file-dialog-sidebar]');
        const crumbs = root.querySelector('[data-file-dialog-breadcrumbs]');
        const searchInput = root.querySelector('[data-file-dialog-search]');
        const list = root.querySelector('[data-file-dialog-list]');
        const colhead = root.querySelector('[data-file-dialog-colhead]');
        const dropEl = root.querySelector('.vd-file-dialog-drop');
        const countEl = root.querySelector('[data-fd-count]');
        const messageEl = root.querySelector('[data-fd-message]');
        const progressEl = root.querySelector('[data-fd-progress]');
        const previewHost = root.querySelector('[data-file-dialog-preview]');
        const preview = previewHost ? createFileDialogPreview(previewHost, { workspace: source.workspace }) : null;
        const toolButton = action => root.querySelector(`[data-fd-action="${action}"]`);
        const collator = (a, b) => FILE_DIALOG_COLLATOR ? FILE_DIALOG_COLLATOR.compare(a, b) : a.localeCompare(b);

        // ---- helpers ----
        const isDir = entry => fileDialogIsDirectory(entry);
        const selectable = entry => !entry.disabled && (isFolder ? isDir(entry) : !isDir(entry));
        const parentOf = value => fileDialogStyleParent(value, source.style);
        const stylePath = value => fileDialogStylePath(value, source.style);
        const entryAt = index => shown[index];
        const indexOfPath = value => shown.findIndex(entry => entry.path === value);
        const selectedEntries = () => shown.filter(entry => selected.has(entry.path));

        function targetPath() {
            if (isFolder) {
                const folder = shown.find(entry => selected.has(entry.path) && isDir(entry));
                if (folder) return folder.path;
            }
            return path;
        }

        function say(message, isError) {
            messageEl.textContent = message || '';
            messageEl.classList.toggle('is-error', !!isError);
            if (cfg.onStatus) cfg.onStatus(message || '', !!isError);
        }

        function currentFilter() {
            return isFolder || !cfg.getFilter ? null : cfg.getFilter();
        }

        function computeShown() {
            const filter = currentFilter();
            const q = query.trim().toLowerCase();
            const visible = entry => (showHidden || !String(entry.name).startsWith('.')) && fileDialogEntryMatchesFilter(entry, filter);
            const local = entries.filter(entry => visible(entry) && (!q || String(entry.name).toLowerCase().includes(q)));
            const direction = sortAsc ? 1 : -1;
            const compare = (a, b) => {
                const ad = isDir(a) ? 0 : 1;
                const bd = isDir(b) ? 0 : 1;
                if (ad !== bd) return ad - bd;
                let result = 0;
                if (sortBy === 'size') result = (Number(a.size) || 0) - (Number(b.size) || 0);
                else if (sortBy === 'date') result = fileDialogTime(a.modified) - fileDialogTime(b.modified);
                else if (sortBy === 'type') result = collator(fileDialogExtension(a.name), fileDialogExtension(b.name));
                return (result || collator(String(a.name), String(b.name))) * direction;
            };
            local.sort(compare);
            const known = new Set(local.map(entry => entry.path));
            const extra = q ? searchExtras.filter(entry => !known.has(entry.path) && visible(entry)).sort(compare) : [];
            firstExtra = extra.length ? local.length : -1;
            shown = local.concat(extra);
        }

        // ---- sidebar ----
        function sidebarItem(item, kind, activePath) {
            const entry = { name: fileDialogBaseName(item.path) || item.label, type: 'directory', path: item.path };
            const active = kind === 'place' && activePath === item.path;
            const current = kind !== 'place' && item.path === path;
            return `<button type="button" class="vd-file-dialog-sidebar-item${active ? ' active' : ''}${current ? ' is-current' : ''}" data-root="${esc(item.path)}" data-fd-kind="${kind}" title="${esc(item.path || item.label)}"${current ? ' aria-current="true"' : ''}>` +
                `<span class="vd-file-dialog-sidebar-icon">${fileDialogIcon(entry, 16)}</span><span class="vd-file-dialog-sidebar-label">${esc(item.label)}</span></button>`;
        }

        function placeItems() {
            if (source.workspace) {
                const names = rootNames;
                let roots = fileDialogRoots();
                if (names && names.size) {
                    const existing = roots.filter(root => names.has(root.toLowerCase()));
                    if (existing.length) roots = existing;
                }
                return roots.map(root => ({ path: root, label: fileDialogBaseName(root) || root }));
            }
            const items = [{ path: rootPath, label: source.rootLabel }];
            if (source.home) items.push({ path: source.home, label: fileDialogBaseName(source.home) || source.home });
            return items.concat(source.places);
        }

        function renderSidebar() {
            const places = placeItems();
            let best = '';
            places.forEach(item => {
                const own = item.path;
                const inside = own === path || (own === rootPath ? source.workspace === false && path === rootPath : path.startsWith(own === '/' ? '/' : own + '/'));
                if (inside && own.length >= best.length) best = own;
            });
            if (source.workspace) best = fileDialogTopPath(path);
            const section = (heading, body) => body ? `<div class="vd-file-dialog-sidebar-group"><div class="vd-file-dialog-sidebar-head">${esc(heading)}</div>${body}</div>` : '';
            const recentItems = source.workspace ? fileDialogReadPrefs().recent.map(item => ({ path: item, label: fileDialogBaseName(item) || item })) : (cfg.recent || source.recent);
            const favorites = source.workspace && canFavorite ? fileDialogLocalFavorites().map(item => ({ path: item, label: fileDialogBaseName(item) || item })) : [];
            let html = '';
            if (cfg.device) {
                html += section(text('this_device', 'This device'), `<button type="button" class="vd-file-dialog-sidebar-item vd-file-dialog-device" data-fd-action="device"><span class="vd-file-dialog-sidebar-icon">${fileDialogGlyph('monitor', 'D')}</span><span class="vd-file-dialog-sidebar-label">${esc(text('choose_device', 'Choose from this device'))}</span></button>`);
            }
            html += section(text('recent', 'Recent'), (recentItems || []).slice(0, 5).map(item => sidebarItem(item, 'recent', best)).join(''));
            html += section(text('favorites', 'Favorites'), favorites.map(item => sidebarItem(item, 'favorite', best)).join(''));
            html += section(source.workspace ? text('places', 'Places') : (source.label || text('sources', 'Sources')), places.map(item => sidebarItem(item, 'place', best)).join(''));
            sidebar.innerHTML = html;
        }

        // ---- toolbar ----
        function renderCrumbs() {
            const parts = fileDialogSegments(path);
            const items = [{ path: rootPath, label: source.rootLabel }].concat(parts.map((part, index) => ({
                path: stylePath(parts.slice(0, index + 1).join('/')), label: part
            })));
            crumbs.innerHTML = items.map((item, index) => {
                const last = index === items.length - 1;
                return `<button type="button" data-crumb="${esc(item.path)}"${last ? ' aria-current="page"' : ''}>${esc(item.label)}</button>${last ? '' : '<span class="vd-file-dialog-crumb-sep" aria-hidden="true">/</span>'}`;
            }).join('') + '<span class="vd-file-dialog-crumb-fill"></span>';
            crumbs.scrollLeft = crumbs.scrollWidth;
        }

        function setPressed(action, pressed, label) {
            const button = toolButton(action);
            if (!button) return;
            button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
            if (label) { button.title = label; button.setAttribute('aria-label', label); }
        }

        function updateToolbar() {
            toolButton('back').disabled = histIdx <= 0;
            toolButton('forward').disabled = histIdx >= hist.length - 1;
            toolButton('up').disabled = path === rootPath;
            const viewButton = toolButton('view');
            const grid = viewMode === 'grid';
            const label = grid ? text('view_list', 'List view') : text('view_grid', 'Grid view');
            viewButton.title = label;
            viewButton.setAttribute('aria-label', label);
            viewButton.innerHTML = fileDialogGlyph(grid ? 'list' : 'grid', grid ? '=' : '#');
            setPressed('preview', previewOn);
            setPressed('hidden', showHidden);
            const hidden = toolButton('hidden');
            if (hidden) hidden.innerHTML = fileDialogGlyph(showHidden ? 'eye' : 'eye-off', 'H');
            const favorite = toolButton('favorite');
            if (favorite) {
                const on = !!path && fileDialogLocalFavorites().includes(path);
                favorite.disabled = !path || !!loadError;
                setPressed('favorite', on, on ? text('favorite_remove', 'Remove from favorites') : text('favorite_add', 'Add to favorites'));
                favorite.classList.toggle('is-on', on);
            }
            const newFolder = toolButton('newfolder');
            if (newFolder) newFolder.disabled = !!loadError || loading && !entries.length;
            root.dataset.view = viewMode;
            root.dataset.preview = previewOn ? 'true' : 'false';
            list.dataset.view = viewMode;
            colhead.hidden = viewMode === 'grid';
            colhead.querySelectorAll('[data-fd-sort]').forEach(button => {
                const active = button.dataset.fdSort === sortBy;
                button.classList.toggle('is-active', active);
                button.setAttribute('aria-sort', active ? (sortAsc ? 'ascending' : 'descending') : 'none');
            });
        }

        // ---- rows ----
        function rowHTML(entry, index) {
            const dir = isDir(entry);
            const dim = !selectable(entry) && (entry.disabled || (isFolder && !dir));
            const isSelected = selected.has(entry.path);
            const grid = viewMode === 'grid';
            const px = grid ? 48 : 18;
            let thumb = '';
            if (source.workspace && fileDialogHasThumbnail(entry)) {
                thumb = `<img class="vd-file-dialog-thumb" alt="" loading="lazy" decoding="async" draggable="false" src="${esc(fileDialogThumbnailURL(entry, grid ? 256 : 64))}">`;
            }
            const where = index >= firstExtra && firstExtra >= 0 ? parentOf(entry.path) : '';
            const badge = entry.badge && entry.badge.text ? `<span class="vd-file-dialog-badge" title="${esc(entry.badge.title || '')}">${esc(entry.badge.text)}</span>` : '';
            const divider = index === firstExtra && firstExtra >= 0
                ? `<div class="vd-file-dialog-divider" role="presentation">${esc(text('search_subfolders', 'From subfolders'))}</div>` : '';
            return divider + `<button type="button" class="vd-file-dialog-row${isSelected ? ' selected' : ''}${dir ? ' is-dir' : ''}${dim ? ' is-dim' : ''}" role="option" tabindex="-1" data-entry-index="${index}" data-path="${esc(entry.path)}" aria-selected="${isSelected ? 'true' : 'false'}"${dim ? ' aria-disabled="true"' : ''} title="${esc(entry.name)}">` +
                `<span class="vd-file-dialog-entry-icon">${fileDialogIcon(entry, px)}${thumb}</span>` +
                `<span class="vd-file-dialog-entry-name"><span class="vd-file-dialog-entry-label">${esc(entry.name)}</span>${badge}${where ? `<small class="vd-file-dialog-entry-where">${esc(where || '/')}</small>` : ''}</span>` +
                `<span class="vd-file-dialog-entry-date">${esc(fileDialogFormatDate(entry.modified))}</span>` +
                `<span class="vd-file-dialog-entry-type">${esc(fileDialogTypeLabel(entry))}</span>` +
                `<span class="vd-file-dialog-entry-size">${dir ? '' : esc(fileDialogFormatSize(entry.size))}</span>` +
                '<span class="vd-file-dialog-check" aria-hidden="true"></span></button>';
        }

        function appendChunk() {
            const sentinel = list.querySelector('.vd-file-dialog-sentinel');
            const end = Math.min(shown.length, rendered + FILE_DIALOG_CHUNK);
            let html = '';
            for (let index = rendered; index < end; index += 1) html += rowHTML(shown[index], index);
            const before = rowEls.length;
            if (sentinel) sentinel.insertAdjacentHTML('beforebegin', html); else list.insertAdjacentHTML('beforeend', html);
            rowEls = rowEls.concat(Array.from(list.querySelectorAll('.vd-file-dialog-row')).slice(before));
            rendered = end;
            if (rendered >= shown.length) {
                if (observer) { observer.disconnect(); observer = null; }
                sentinel?.remove();
                if (searchTruncated && query.trim() && !list.querySelector('.vd-file-dialog-note')) {
                    list.insertAdjacentHTML('beforeend', `<div class="vd-file-dialog-note">${esc(text('search_truncated', 'Only the first results are shown.'))}</div>`);
                }
            }
            refreshRoving();
        }

        function refreshRoving() {
            if (!rowEls.length) return;
            const target = activeIndex >= 0 && activeIndex < rowEls.length ? activeIndex : (rowEls.findIndex(el => el.classList.contains('selected')) >= 0 ? rowEls.findIndex(el => el.classList.contains('selected')) : 0);
            rowEls.forEach((el, index) => { el.tabIndex = index === target ? 0 : -1; });
        }

        function renderList() {
            if (observer) { observer.disconnect(); observer = null; }
            computeShown();
            rowEls = [];
            rendered = 0;
            list.setAttribute('aria-busy', loading ? 'true' : 'false');
            list.setAttribute('aria-label', text('items_count', '{{count}} items', { count: shown.length }));
            if (loadError && !shown.length) {
                list.innerHTML = `<div class="vd-file-dialog-empty is-error" role="alert"><span>${esc(loadError.message || text('error', 'Could not load folder.'))}</span><button type="button" class="vd-button" data-fd-action="retry">${esc(text('retry', 'Retry'))}</button></div>`;
            } else if (loading && !entries.length) {
                list.innerHTML = '<div class="vd-file-dialog-skeleton" aria-hidden="true">' + '<i></i>'.repeat(9) + '</div>';
            } else if (!shown.length) {
                const message = missing ? text('folder_missing', 'This folder does not exist yet. It is created when you save.')
                    : (query.trim() ? text('no_match', 'No matching files') : text('empty', 'This folder is empty'));
                list.innerHTML = `<div class="vd-file-dialog-empty"><span>${esc(message)}</span></div>`;
            } else {
                list.innerHTML = '<div class="vd-file-dialog-sentinel" aria-hidden="true"></div>';
                appendChunk();
                if (rendered < shown.length && typeof IntersectionObserver === 'function') {
                    observer = new IntersectionObserver(items => { if (items.some(item => item.isIntersecting)) appendChunk(); }, { root: list, rootMargin: '300px' });
                    observer.observe(list.querySelector('.vd-file-dialog-sentinel'));
                } else {
                    while (rendered < shown.length) appendChunk();
                }
            }
            updateCount();
        }

        function updateSelectionDOM() {
            rowEls.forEach((el, index) => {
                const entry = shown[index];
                if (!entry) return;
                const on = selected.has(entry.path);
                el.classList.toggle('selected', on);
                el.setAttribute('aria-selected', on ? 'true' : 'false');
            });
            refreshRoving();
        }

        function updateCount() {
            const picked = selectedEntries();
            let message = text('items_count', '{{count}} items', { count: shown.length });
            if (picked.length) {
                const total = picked.reduce((sum, item) => sum + (isDir(item) ? 0 : (Number(item.size) || 0)), 0);
                message = text('selected_count', '{{count}} selected', { count: picked.length }) + (total ? ' \u00b7 ' + fileDialogFormatSize(total) : '');
            }
            countEl.textContent = loading && !entries.length ? '' : message;
        }

        function snapshot() {
            return { path, selection: selectedEntries(), target: listingFailed ? '' : targetPath(), failed: listingFailed };
        }

        function notify() {
            updateCount();
            updateToolbar();
            if (preview && previewOn) {
                stop(previewTimer);
                previewTimer = later(() => preview.show(selectedEntries()), 70);
            }
            if (cfg.onChange) cfg.onChange(snapshot());
        }

        // ---- loading ----
        function recordHistory(target) {
            if (hist[histIdx] === target) return;
            hist = hist.slice(0, histIdx + 1);
            hist.push(target);
            histIdx = hist.length - 1;
        }

        async function load(target, options) {
            options = options || {};
            if (!options.fromStart) starting = false;
            target = stylePath(target);
            const gen = ++loadGen;
            pending = { target, options: { history: options.history, strict: options.strict, silent: options.silent } };
            if (loadAbort) loadAbort.abort();
            loadAbort = new AbortController();
            const signal = loadAbort.signal;
            loading = true;
            const slow = options.keepRows ? 0 : later(() => { if (gen === loadGen) { renderList(); } }, 150);
            let result;
            try {
                result = await fileDialogSourceList(source, target, signal);
            } catch (err) {
                stop(slow);
                if (destroyed || gen !== loadGen) return false;
                pending = null;
                loading = false;
                if (options.strict) {
                    if (!options.silent) { renderList(); say(err.status === 404 ? text('folder_not_found', 'Folder not found.') : (err.message || text('error', 'Could not load folder.')), true); }
                    return false;
                }
                path = target;
                if (options.history !== false) recordHistory(path);
                entries = [];
                loadError = err;
                listingFailed = true;
                selected.clear();
                searchExtras = [];
                renderSidebar(); renderCrumbs();
                if (cfg.onError && cfg.onError(err, target) === true) loadError = null;
                renderList();
                notify();
                return false;
            }
            stop(slow);
            if (destroyed || gen !== loadGen) return false;
            pending = null;
            loading = false;
            const folderChanged = result.path !== path;
            path = result.path;
            if (options.history !== false) recordHistory(path);
            entries = result.entries;
            loadError = null;
            listingFailed = false;
            missing = false;
            if (folderChanged) {
                query = '';
                searchInput.value = '';
                searchExtras = [];
                searchTruncated = false;
                selected.clear();
                anchor = -1;
                activeIndex = -1;
                stopSearch();
            } else {
                const present = new Set(entries.map(entry => entry.path));
                searchExtras.forEach(entry => present.add(entry.path));
                selected = new Set([...selected].filter(item => present.has(item)));
            }
            say('');
            renderSidebar(); renderCrumbs();
            renderList();
            if (folderChanged) list.scrollTop = 0;
            else if (source.workspace && query.trim()) {
                // The folder changed under an active search: the subfolder hits have to be found again.
                await searchNow(query.trim(), gen);
                if (destroyed || gen !== loadGen) return false;
            }
            firstReported = true;
            notify();
            return true;
        }

        function navigate(target, options) {
            return load(target, options);
        }

        async function start(candidates) {
            try { await startNow(candidates); } finally { readyResolve(); }
        }

        async function startNow(candidates) {
            starting = true;
            const alive = () => starting && !destroyed;
            for (const candidate of candidates) {
                if (!alive()) return;
                if (await load(candidate.path, { strict: true, silent: true, fromStart: true })) return;
                if (!alive()) return;
                if (candidate.missingOk) {
                    path = stylePath(candidate.path);
                    entries = [];
                    missing = true;
                    loading = false;
                    recordHistory(path);
                    renderSidebar(); renderCrumbs(); renderList();
                    notify();
                    return;
                }
            }
            let probe = stylePath((candidates[0] || { path: rootPath }).path);
            while (alive() && probe !== rootPath) {
                probe = parentOf(probe);
                if (await load(probe, { strict: true, silent: true, fromStart: true })) return;
            }
            if (alive()) await load(rootPath, { fromStart: true });
        }

        function refresh() {
            // A navigation that is still running is reloaded, not aborted.
            if (pending) return load(pending.target, Object.assign({}, pending.options, { keepRows: true }));
            return load(path, { history: false, keepRows: true });
        }

        // ---- search ----
        function stopSearch() {
            searchGen += 1;
            if (searchAbort) { searchAbort.abort(); searchAbort = null; }
            stop(searchTimer);
        }
        let searchTimer = 0;

        function onSearchInput() {
            query = searchInput.value || '';
            searchExtras = [];
            searchTruncated = false;
            stopSearch();
            activeIndex = -1;
            renderList();
            if (!source.workspace || !query.trim()) return;
            const term = query.trim();
            searchTimer = later(() => { searchNow(term); }, 300);
        }

        async function searchNow(term, loadToken) {
            stopSearch();
            const gen = searchGen;
            searchAbort = new AbortController();
            try {
                const found = await fileDialogSearchSubfolders(term, path, searchAbort.signal);
                if (destroyed || gen !== searchGen || (loadToken != null && loadToken !== loadGen)) return;
                searchExtras = found.files.map(raw => fileDialogNormalizeEntry(raw, path, 'relative'));
                searchTruncated = found.truncated;
                // Hits that vanished (renamed, moved, deleted) leave the selection.
                const present = new Set(entries.concat(searchExtras).map(entry => entry.path));
                selected = new Set([...selected].filter(item => present.has(item)));
                renderList();
            } catch (_) { /* aborted or search unavailable: the folder filter stays */ }
        }

        // ---- selection and focus ----
        function setActive(index, focus) {
            if (!rowEls.length) return;
            index = Math.max(0, Math.min(shown.length - 1, index));
            while (index >= rendered && rendered < shown.length) appendChunk();
            activeIndex = index;
            rowEls.forEach((el, i) => { el.tabIndex = i === index ? 0 : -1; });
            const el = rowEls[index];
            if (el && focus) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }); }
        }

        function select(paths, options) {
            selected = new Set(paths);
            if (options && options.anchor != null) anchor = options.anchor;
            updateSelectionDOM();
            notify();
        }

        function rangePaths(from, to) {
            const out = [];
            for (let index = Math.min(from, to); index <= Math.max(from, to); index += 1) {
                if (shown[index] && selectable(shown[index])) out.push(shown[index].path);
            }
            return out;
        }

        function pick(index, event) {
            const entry = entryAt(index);
            if (!entry) return;
            setActive(index, false);
            const touch = event && (event.pointerType === 'touch' || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && event.detail === 1 && event.type === 'click'));
            if (isDir(entry) && !isFolder && !entry.disabled && touch && event.type === 'click') { navigate(entry.path); return; }
            if (isDir(entry) && isFolder && touch && event.type === 'click' && selected.has(entry.path)) { navigate(entry.path); return; }
            if (!selectable(entry)) {
                if (!isMulti || !(event && (event.ctrlKey || event.metaKey || event.shiftKey))) select([], { anchor: index });
                return;
            }
            const additive = isMulti && event && (event.ctrlKey || event.metaKey);
            if (isMulti && event && event.shiftKey && anchor >= 0) {
                select(additive ? [...selected, ...rangePaths(anchor, index)] : rangePaths(anchor, index));
            } else if (additive || (isMulti && touch)) {
                const next = new Set(selected);
                if (next.has(entry.path)) next.delete(entry.path); else next.add(entry.path);
                select(next, { anchor: index });
            } else {
                select([entry.path], { anchor: index });
            }
        }

        function activate(index) {
            const entry = entryAt(index);
            if (!entry || entry.disabled) return;
            if (isDir(entry)) { navigate(entry.path); return; }
            if (isFolder) return;
            if (cfg.onActivate) cfg.onActivate(Object.assign({}, entry));
        }

        function columns() {
            if (viewMode !== 'grid' || !rowEls.length) return 1;
            const top = rowEls[0].offsetTop;
            let count = 0;
            while (count < rowEls.length && rowEls[count].offsetTop === top) count += 1;
            return Math.max(1, count);
        }

        function moveTo(index, event) {
            if (!shown.length) return;
            index = Math.max(0, Math.min(shown.length - 1, index));
            setActive(index, true);
            const entry = entryAt(index);
            if (event.ctrlKey || event.metaKey) return;
            if (isMulti && event.shiftKey && anchor >= 0) select(rangePaths(anchor, index));
            else if (entry && selectable(entry)) select([entry.path], { anchor: index });
            else if (selected.size) select([], { anchor: index });
        }

        function typeAhead(char) {
            typeBuffer += char.toLowerCase();
            stop(typeTimer);
            typeTimer = later(() => { typeBuffer = ''; }, 700);
            const same = typeBuffer.split('').every(item => item === typeBuffer[0]);
            const needle = same ? typeBuffer[0] : typeBuffer;
            const from = same ? activeIndex + 1 : Math.max(0, activeIndex);
            for (let step = 0; step < shown.length; step += 1) {
                const index = (from + step) % shown.length;
                if (String(shown[index].name).toLowerCase().startsWith(needle)) { moveTo(index, {}); return; }
            }
        }

        // ---- path field ----
        function startPathEdit() {
            if (crumbs.querySelector('input')) return;
            const input = document.createElement('input');
            input.className = 'vd-file-dialog-pathfield';
            input.type = 'text';
            input.value = path;
            input.setAttribute('aria-label', text('path_label', 'Folder path'));
            input.autocomplete = 'off';
            input.spellcheck = false;
            crumbs.replaceChildren(input);
            input.focus();
            input.select();
            let closed = false;
            const close = () => { if (closed) return; closed = true; renderCrumbs(); };
            input.addEventListener('keydown', async event => {
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); focusList(); }
                else if (event.key === 'Enter') {
                    event.preventDefault();
                    event.stopPropagation();
                    const target = stylePath(input.value);
                    if (target === path) { close(); focusList(); return; }
                    if (await navigate(target, { strict: true })) { close(); focusList(); }
                    else if (!destroyed) input.focus();
                }
            });
            input.addEventListener('blur', () => later(close, 0));
        }

        function focusList() {
            if (!rowEls.length) { list.focus({ preventScroll: true }); return; }
            setActive(activeIndex >= 0 ? activeIndex : 0, true);
        }

        // ---- sort menu ----
        function closeSortMenu() {
            if (!sortMenu) return;
            sortMenu.remove();
            sortMenu = null;
            toolButton('sort').setAttribute('aria-expanded', 'false');
        }

        function openSortMenu() {
            if (sortMenu) { closeSortMenu(); return; }
            const button = toolButton('sort');
            const item = (kind, value, label, checked) => `<button type="button" role="menuitemradio" aria-checked="${checked ? 'true' : 'false'}" data-fd-menu="${kind}" data-value="${value}"><span class="vd-file-dialog-menu-check" aria-hidden="true"></span>${esc(label)}</button>`;
            sortMenu = document.createElement('div');
            sortMenu.className = 'vd-file-dialog-menu';
            sortMenu.setAttribute('role', 'menu');
            sortMenu.innerHTML = [['name', text('sort_name', 'Name')], ['date', text('sort_date', 'Date modified')], ['size', text('sort_size', 'Size')], ['type', text('sort_type', 'Type')]]
                .map(([value, label]) => item('by', value, label, sortBy === value)).join('') + '<hr>' +
                item('dir', 'asc', text('sort_asc', 'Ascending'), sortAsc) + item('dir', 'desc', text('sort_desc', 'Descending'), !sortAsc);
            button.parentElement.appendChild(sortMenu);
            button.setAttribute('aria-expanded', 'true');
            sortMenu.querySelector('[aria-checked="true"]').focus();
        }

        function applySort(by, asc) {
            sortBy = by;
            sortAsc = asc;
            fileDialogWritePrefs({ sortBy, sortAsc });
            const keep = selectedEntries().map(entry => entry.path);
            renderList();
            selected = new Set(keep);
            updateSelectionDOM();
            updateToolbar();
        }

        // ---- file operations ----
        async function promptName(titleKey, titleFallback, value) {
            if (typeof modalDialog !== 'function') return '';
            const name = await modalDialog({ title: text(titleKey, titleFallback), message: titleKey === 'new_folder' ? text('new_folder_name', 'Folder name') : '', input: true, value, signal: life.signal, host: cfg.embed ? root : undefined });
            return name ? String(name).trim() : '';
        }

        async function createFolder() {
            if (!canMkdir || loadError) return;
            const name = await promptName('new_folder', 'New folder', text('new_folder', 'New folder'));
            if (!name || destroyed) return;
            if (fileDialogNameProblem(name)) { say(text('name_invalid', 'A name cannot contain / or \\ and cannot be . or ..'), true); return; }
            if (entries.some(entry => String(entry.name).toLowerCase() === name.toLowerCase())) { say(text('name_exists', 'An item with this name already exists.'), true); return; }
            const target = fileDialogStyleJoin(path, name, source.style);
            try {
                await source.mkdir(target);
                if (source.workspace) window.FileManager?.refreshLocalFileMetadata?.(target).catch(() => {});
                if (destroyed) return;
                await refresh();
                const folder = entries.find(entry => entry.path === target);
                if (folder && isFolder) select([target]);
                if (folder) { const index = indexOfPath(target); if (index >= 0) setActive(index, true); }
            } catch (err) { if (!destroyed) say(err.message || text('error', 'File dialog failed.'), true); }
        }

        async function renameActive() {
            const entry = entryAt(activeIndex);
            if (!canRename || !entry || entry.disabled) return;
            const name = await promptName('rename', 'Rename', entry.name);
            if (!name || name === entry.name || destroyed) return;
            if (fileDialogNameProblem(name)) { say(text('name_invalid', 'A name cannot contain / or \\ and cannot be . or ..'), true); return; }
            const target = fileDialogStyleJoin(parentOf(entry.path), name, source.style);
            try {
                await api('/api/desktop/file', { method: 'PATCH', signal: life.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ old_path: entry.path, new_path: target }) });
                if (destroyed) return;
                selected.delete(entry.path);
                await refresh();
                const index = indexOfPath(target);
                if (index >= 0) { setActive(index, true); if (selectable(shown[index])) select([target], { anchor: index }); }
            } catch (err) { if (!destroyed && !(err && err.name === 'AbortError')) say(err.message || text('error', 'File dialog failed.'), true); }
        }

        async function uploadFiles(files) {
            files = Array.from(files || []);
            if (!canUpload || uploading || !files.length) return [];
            uploading = true;
            const uploaded = [];
            try {
                for (const file of files) {
                    progressEl.hidden = false;
                    progressEl.value = 0;
                    say(text('uploading', 'Uploading {{name}}: {{percent}} %', { name: file.name, percent: 0 }));
                    const saved = await fileDialogUploadFile(file, path, {
                        signal: life.signal,
                        onProgress: ratio => {
                            const percent = Math.round(ratio * 100);
                            progressEl.value = percent;
                            say(text('uploading', 'Uploading {{name}}: {{percent}} %', { name: file.name, percent }));
                        }
                    });
                    uploaded.push(saved.path || fileDialogJoinPath(path, file.name));
                }
                say('');
            } catch (err) {
                if (!destroyed && !(err && err.name === 'AbortError')) say(err.message || text('upload_error', 'Import failed.'), true);
            } finally {
                uploading = false;
                if (!destroyed) progressEl.hidden = true;
            }
            if (destroyed) return uploaded;
            if (typeof loadBootstrap === 'function') loadBootstrap().catch(() => {});
            await refresh();
            const fresh = uploaded.filter(item => shown.some(entry => entry.path === item && selectable(entry)));
            if (fresh.length) select(isMulti ? fresh : fresh.slice(0, 1));
            return uploaded;
        }

        // ---- events ----
        function onClick(event) {
            const target = event.target;
            const action = target.closest('[data-fd-action]');
            const row = target.closest('.vd-file-dialog-row');
            if (sortMenu && !target.closest('.vd-file-dialog-menu') && !(action && action.dataset.fdAction === 'sort')) closeSortMenu();
            const menuItem = target.closest('[data-fd-menu]');
            if (menuItem) {
                if (menuItem.dataset.fdMenu === 'by') applySort(menuItem.dataset.value, sortAsc);
                else applySort(sortBy, menuItem.dataset.value === 'asc');
                closeSortMenu();
                toolButton('sort').focus();
                return;
            }
            const sortButton = target.closest('[data-fd-sort]');
            if (sortButton) { applySort(sortButton.dataset.fdSort, sortButton.dataset.fdSort === sortBy ? !sortAsc : true); return; }
            if (action) {
                const name = action.dataset.fdAction;
                if (name === 'back' && histIdx > 0) { histIdx -= 1; navigate(hist[histIdx], { history: false }); }
                else if (name === 'forward' && histIdx < hist.length - 1) { histIdx += 1; navigate(hist[histIdx], { history: false }); }
                else if (name === 'up' && path !== rootPath) navigate(parentOf(path));
                else if (name === 'newfolder') createFolder();
                else if (name === 'sort') openSortMenu();
                else if (name === 'view') setView(viewMode === 'grid' ? 'list' : 'grid');
                else if (name === 'preview') setPreview(!previewOn);
                else if (name === 'hidden') { showHidden = !showHidden; fileDialogWritePrefs({ hidden: showHidden }); renderList(); updateToolbar(); }
                else if (name === 'favorite') { fileDialogToggleFavorite(path); renderSidebar(); updateToolbar(); }
                else if (name === 'retry') refresh();
                else if (name === 'device' && cfg.onDevice) cfg.onDevice();
                return;
            }
            const place = target.closest('[data-root]');
            if (place && sidebar.contains(place)) { navigate(place.dataset.root || rootPath); return; }
            const crumb = target.closest('[data-crumb]');
            if (crumb) { navigate(crumb.dataset.crumb); return; }
            if (target === crumbs || target.classList.contains('vd-file-dialog-crumb-fill')) { startPathEdit(); return; }
            if (row) pick(Number(row.dataset.entryIndex), event);
        }

        function setView(next) {
            viewMode = next;
            fileDialogWritePrefs({ view: viewMode });
            const keep = activeIndex;
            renderList();
            updateToolbar();
            if (keep >= 0) setActive(keep, false);
        }

        function setPreview(on) {
            previewOn = hasPreview && on;
            fileDialogWritePrefs({ preview: previewOn });
            updateToolbar();
            if (previewOn && preview) preview.show(selectedEntries()); else if (preview) preview.clear();
        }

        function onKeydown(event) {
            const target = event.target;
            const inField = target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
            const mod = event.ctrlKey || event.metaKey;
            const consume = () => { event.preventDefault(); event.stopPropagation(); };
            if (sortMenu && target.closest('.vd-file-dialog-menu')) {
                const items = [...sortMenu.querySelectorAll('button')];
                const at = items.indexOf(target);
                if (event.key === 'Escape') { consume(); closeSortMenu(); toolButton('sort').focus(); }
                else if (event.key === 'ArrowDown') { consume(); items[(at + 1) % items.length].focus(); }
                else if (event.key === 'ArrowUp') { consume(); items[(at - 1 + items.length) % items.length].focus(); }
                else if (event.key === 'Tab') closeSortMenu();
                return;
            }
            if (mod && !event.altKey && event.key.toLowerCase() === 'l') { consume(); startPathEdit(); return; }
            if (mod && !event.altKey && event.key.toLowerCase() === 'f') { consume(); searchInput.focus(); searchInput.select(); return; }
            if (target === searchInput) {
                if (event.key === 'Escape' && searchInput.value) { consume(); searchInput.value = ''; onSearchInput(); }
                else if (event.key === 'Enter') { consume(); if (rowEls.length) { setActive(0, true); } }
                else if (event.key === 'ArrowDown' && rowEls.length) { consume(); setActive(0, true); }
                return;
            }
            if (inField) return;
            if (event.key === 'Escape') {
                if (query) { consume(); searchInput.value = ''; onSearchInput(); }
                return;
            }
            if (event.altKey && event.key === 'ArrowUp') { consume(); toolButton('up').click(); return; }
            if (event.altKey && event.key === 'ArrowLeft') { consume(); toolButton('back').click(); return; }
            if (event.altKey && event.key === 'ArrowRight') { consume(); toolButton('forward').click(); return; }
            if (!target.closest('.vd-file-dialog-list')) {
                if (event.key === '/' && !mod) { consume(); searchInput.focus(); }
                return;
            }
            const grid = viewMode === 'grid';
            const cols = columns();
            const page = Math.max(1, Math.floor(list.clientHeight / (rowEls[0] ? rowEls[0].offsetHeight || 32 : 32)) - 1) * (grid ? cols : 1);
            switch (event.key) {
                case 'ArrowDown': consume(); moveTo(activeIndex + (grid ? cols : 1), event); return;
                case 'ArrowUp': consume(); moveTo(activeIndex - (grid ? cols : 1), event); return;
                case 'ArrowRight': if (grid) { consume(); moveTo(activeIndex + 1, event); } return;
                case 'ArrowLeft': if (grid) { consume(); moveTo(activeIndex - 1, event); } return;
                case 'Home': consume(); moveTo(0, event); return;
                case 'End': consume(); moveTo(shown.length - 1, event); return;
                case 'PageDown': consume(); moveTo(activeIndex + page, event); return;
                case 'PageUp': consume(); moveTo(activeIndex - page, event); return;
                case 'Backspace': consume(); toolButton('up').click(); return;
                case 'F2': consume(); renameActive(); return;
                case 'Enter': {
                    consume();
                    if (isFolder && mod) { if (cfg.onActivate) cfg.onActivate(targetPath()); return; }
                    if (activeIndex >= 0) {
                        const entry = entryAt(activeIndex);
                        if (entry && !isDir(entry) && selectable(entry) && !selected.has(entry.path)) select([entry.path], { anchor: activeIndex });
                        activate(activeIndex);
                    }
                    return;
                }
                case ' ': {
                    consume();
                    const entry = entryAt(activeIndex);
                    if (entry && selectable(entry)) {
                        const next = new Set(isMulti ? selected : []);
                        if (selected.has(entry.path) && isMulti) next.delete(entry.path); else next.add(entry.path);
                        select(next, { anchor: activeIndex });
                    }
                    return;
                }
                default:
            }
            if (mod && event.key.toLowerCase() === 'a' && isMulti) { consume(); select(shown.filter(selectable).map(entry => entry.path), { anchor: 0 }); return; }
            if (event.key.length === 1 && !mod && !event.altKey && event.key !== ' ') { event.stopPropagation(); typeAhead(event.key); }
        }

        function onKeyup(event) {
            // A button would click itself on Space/Enter release; the row handlers already acted on keydown.
            if ((event.key === ' ' || event.key === 'Enter') && event.target.closest && event.target.closest('.vd-file-dialog-row')) event.preventDefault();
        }

        function hasFiles(event) {
            return Array.from((event.dataTransfer && event.dataTransfer.types) || []).includes('Files');
        }

        function setDrop(on) {
            const active = on && (cfg.device || canUpload);
            dropEl.hidden = !active;
            list.classList.toggle('is-dropping', !!active);
        }

        function wireDrop() {
            const opts = { signal: life.signal };
            root.addEventListener('dragenter', event => { if (!hasFiles(event)) return; event.preventDefault(); dragDepth += 1; setDrop(true); }, opts);
            root.addEventListener('dragover', event => {
                if (!hasFiles(event)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = cfg.device || canUpload ? 'copy' : 'none';
            }, opts);
            root.addEventListener('dragleave', event => { if (!hasFiles(event)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) setDrop(false); }, opts);
            root.addEventListener('drop', event => {
                if (!hasFiles(event)) return;
                event.preventDefault();
                event.stopPropagation();
                dragDepth = 0;
                setDrop(false);
                const files = Array.from(event.dataTransfer.files || []);
                if (cfg.device && cfg.onDropFiles) cfg.onDropFiles(files);
                else uploadFiles(files);
            }, opts);
        }

        function wireEvents() {
            const opts = { signal: life.signal };
            root.addEventListener('click', onClick, opts);
            root.addEventListener('dblclick', event => {
                const row = event.target.closest('.vd-file-dialog-row');
                if (row) activate(Number(row.dataset.entryIndex));
            }, opts);
            root.addEventListener('keydown', onKeydown, opts);
            root.addEventListener('keyup', onKeyup, opts);
            searchInput.addEventListener('input', onSearchInput, opts);
            list.addEventListener('focusin', event => {
                const row = event.target.closest && event.target.closest('.vd-file-dialog-row');
                if (row) { activeIndex = Number(row.dataset.entryIndex); rowEls.forEach((el, i) => { el.tabIndex = i === activeIndex ? 0 : -1; }); }
            }, opts);
            // Image errors and loads do not bubble: capture them on the list. A failed thumbnail leaves the icon beneath.
            list.addEventListener('error', event => { if (event.target.classList && event.target.classList.contains('vd-file-dialog-thumb')) event.target.remove(); }, Object.assign({ capture: true }, opts));
            list.addEventListener('load', event => { if (event.target.classList && event.target.classList.contains('vd-file-dialog-thumb')) event.target.classList.add('is-loaded'); }, Object.assign({ capture: true }, opts));
            document.addEventListener('pointerdown', event => { if (sortMenu && !sortMenu.contains(event.target) && !toolButton('sort').contains(event.target)) closeSortMenu(); }, opts);
            const refreshSide = () => { renderSidebar(); updateToolbar(); };
            window.addEventListener('aurago:fm-favorites', refreshSide, opts);
            window.addEventListener('storage', event => { if (event.key === FILE_DIALOG_FAVORITES_KEY || event.key === FILE_DIALOG_PREFS_KEY) refreshSide(); }, opts);
            wireDrop();
        }

        function destroy() {
            if (destroyed) return;
            destroyed = true;
            starting = false;
            readyResolve();
            life.abort();
            if (loadAbort) loadAbort.abort();
            if (searchAbort) searchAbort.abort();
            timers.forEach(id => window.clearTimeout(id));
            timers.clear();
            if (observer) observer.disconnect();
            if (preview) preview.destroy();
            closeSortMenu();
            host.replaceChildren();
        }

        // ---- initial state ----
        wireEvents();
        renderSidebar();
        renderCrumbs();
        renderList();
        updateToolbar();
        if (preview && previewOn) preview.show([]);
        if (source.workspace) {
            // Hide default places that do not exist; a failed or empty root listing keeps them all.
            fileDialogSourceList(source, '', life.signal).then(result => {
                if (destroyed) return;
                rootNames = new Set(result.entries.filter(isDir).map(entry => String(entry.name).toLowerCase()));
                renderSidebar();
            }).catch(() => {});
        }

        return {
            get path() { return path; },
            get selection() { return selectedEntries(); },
            get target() { return targetPath(); },
            get entries() { return entries; },
            get busy() { return uploading; },
            get failed() { return !!loadError; },
            get reported() { return firstReported; },
            start,
            whenReady: () => readyPromise,
            startSoon(candidates) { later(() => start(candidates), 0); },
            navigate: target => navigate(target, { strict: false }),
            refresh,
            rerender() { const keep = selectedEntries().map(entry => entry.path); renderList(); selected = new Set(keep); updateSelectionDOM(); },
            selectPaths(paths) { select(paths); },
            uploadFiles,
            focus: focusList,
            focusSearch() { searchInput.focus(); },
            destroy
        };
    }
