// Project list and folder actions. Writes require an explicit choice, including the first save of a demo.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const pinsKey = 'aurago.wasbas.pinned.v1';

    IDE.createLibrary = function ({ root, nodes, ctx, state, projects, t, esc, readonly, readStore, writeStore,
        act, confirmDiscard, projectFiles, projectErrorText, notifyError, flash, switchRoot, kept, assetRoot, layout, getEditor }) {
        const util = IDE.projectUtil;
        const list = nodes.projects;
        const controller = new AbortController();
        const options = { signal: controller.signal };
        const pins = new Set(readStore(pinsKey).split('\n').filter(Boolean));
        const label = key => t('wasbas.library.' + key);
        const focusRow = path => Array.from(list.querySelectorAll('[data-wb="project"]')).find(el => el.dataset.root === path)?.focus();
        let revision = 0;
        let busy = false;

        function mark() {
            const p = state.project;
            for (const el of root.querySelectorAll('[data-wb="project"], [data-wb="example"]')) {
                const current = el.dataset.id ? p?.gallery?.id === el.dataset.id : !p?.single && p?.root === el.dataset.root;
                if (current) el.setAttribute('aria-current', 'true');
                else el.removeAttribute('aria-current');
            }
        }

        function render() {
            const items = state.projectList.slice().sort((a, b) => Number(pins.has(b.path)) - Number(pins.has(a.path)));
            list.innerHTML = items.map(({ path, name }) => {
                const pinned = pins.has(path);
                const actions = [pinned ? 'unpin' : 'pin'];
                if (!readonly) actions.push('rename', 'duplicate', 'trash');
                const title = esc(label('actions') + ' · ' + name);
                return '<li class="wb-project-row" data-pinned="' + pinned + '">' +
                    '<button type="button" class="wb-item" data-wb="project" data-root="' + esc(path) + '" title="' + esc(path) + '">' +
                    '<span class="wb-item-title">' + esc(name) + '</span></button>' +
                    '<button type="button" class="wb-icon-btn" data-wb="more" aria-expanded="false" aria-label="' + title + '" title="' + title + '">•••</button>' +
                    '<div class="wb-project-actions" hidden>' + actions.map(action =>
                        '<button type="button" data-action="' + action + '">' + esc(label(action)) +
                        (action === 'rename' ? '<kbd>F2</kbd>' : '') + '</button>').join('') + '</div></li>';
            }).join('');
            nodes['projects-empty'].hidden = !!items.length;
            mark();
        }

        async function refresh() {
            const token = ++revision;
            try {
                const items = await projects.list();
                if (state.disposed || token !== revision) return;
                state.projectList = items;
                render();
            } catch (err) {
                if (!state.disposed && token === revision) notifyError(projectErrorText(err));
            }
        }

        function pin(path, replacement) {
            pins.delete(path);
            if (replacement) pins.add(replacement);
            writeStore(pinsKey, Array.from(pins).join('\n'));
        }

        function close() {
            const open = list.querySelector('[aria-expanded="true"]');
            if (!open) return;
            open.setAttribute('aria-expanded', 'false');
            open.nextElementSibling.hidden = true;
            return open;
        }

        function toggle(row) {
            const button = row.querySelector('[data-wb="more"]');
            if (close() === button) return;
            button.setAttribute('aria-expanded', 'true');
            button.nextElementSibling.hidden = false;
            button.nextElementSibling.firstElementChild.focus();
        }

        async function exclusive(fn) {
            if (busy || state.disposed) return;
            busy = true;
            list.setAttribute('aria-busy', 'true');
            try { await fn(); }
            catch (err) {
                if (!state.disposed && err?.name !== 'AbortError') notifyError(projectErrorText(err));
            } finally {
                list.removeAttribute('aria-busy');
                busy = false;
            }
        }

        function keep() {
            return exclusive(async () => {
                const p = state.project;
                if (readonly || !p?.preview) return;
                const suggestion = util.freeName(p.gallery?.id || t('wasbas.project.default_name'), state.projectList.map(item => item.name));
                const name = await ctx.promptDialog(label('keep'), suggestion);
                if (name == null || state.disposed || p !== state.project) return;
                const { files } = projectFiles();
                if (!files.some(f => f.path === util.MANIFEST)) {
                    files.push({ path: util.MANIFEST, text: JSON.stringify({ entry: p.entry }, null, 2) + '\n' });
                }
                const result = await projects.copyExample({ files, assets: p.gallery?.assets }, name, p.assets);
                if (state.disposed) return;
                if (state.project === p) kept(result.root, result.versions, files);
                flash(t('wasbas.project.created', { name: util.basename(result.root) }));
                await refresh();
            });
        }

        // Use the active selection line, preserving existing code and avoiding
        // collisions with case-insensitive BASIC names in all project buffers.
        function assetCode(item) {
            const base = 'gm' + item.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 30);
            const used = new Set(projectFiles().files.flatMap(f => f.text.toLowerCase().match(/[a-z_]\w*/g) || []));
            let handle = base;
            for (let n = 2; used.has(handle.toLowerCase()); n++) handle = base + n;
            const rate = item.frames > 1 && item.fps ? ' · ' + item.fps + ' fps' : '';
            const note = (item.name + ' · ' + item.pack + rate).replace(/[\r\n]/g, ' ');
            const code = 'Dim ' + handle + ' As Integer = ' + item.loader + '("' + item.path + '")';
            return code + "  ' " + note + (item.frames > 1 ? '\nSetFrames ' + handle + ', ' + item.width + ', ' + item.height : '');
        }

        function canInsertAsset() {
            const project = state.project, target = assetRoot();
            if (readonly || !getEditor() || !state.current || !(project?.preview || target)) return false;
            const path = project.single ? util.normalize(project.root.slice(target.length) + '/' + state.current) : state.current;
            return /\.bas$/i.test(path) && !/^server\//i.test(path);
        }

        function insertAsset() {
            if (!canInsertAsset() || state.disposed || busy) return;
            const project = state.project, path = state.current, token = state.token;
            const target = assetRoot();
            const dialog = document.createElement('dialog');
            const local = key => t('wasbas.assets.' + key);
            dialog.className = 'wb-agent wb-catalog';
            dialog.setAttribute('aria-label', local('insert'));
            dialog.innerHTML = '<header><h2>' + esc(local('insert')) + '</h2><span>Game Maker Studio</span></header>' +
                '<div class="wb-catalog-tools"><div class="wb-actions">' +
                [['2d', '2D'], ['3d', '3D'], ['sound', local('sound')]].map(([key, title]) =>
                    '<button type="button" class="wb-btn" data-kind="' + key + '">' + esc(title) + '</button>').join('') +
                '</div><input type="search" maxlength="100" aria-label="' + esc(local('search')) + '" placeholder="' + esc(local('search')) + '"></div>' +
                '<div class="wb-catalog-grid"></div><div class="wb-catalog-pager"><button class="wb-btn" data-prev>' + esc(t('wasbas.search.previous')) +
                '</button><p role="status"></p><button class="wb-btn" data-next>' + esc(t('wasbas.search.next')) + '</button></div>' +
                '<pre dir="ltr"></pre><div class="wb-actions"><button class="wb-btn" data-close>' + esc(t('wasbas.export.cancel')) +
                '</button><button class="wb-btn" data-variant="primary" data-insert disabled>' + esc(local('insert')) + '</button></div>';
            const find = sel => dialog.querySelector(sel);
            const input = find('input'), grid = find('.wb-catalog-grid'), result = find('p'), code = find('pre');
            const insert = find('[data-insert]'), prev = find('[data-prev]'), next = find('[data-next]');
            const kinds = [...dialog.querySelectorAll('[data-kind]')];
            const session = new AbortController();
            const { signal } = session;
            let search, timer, kind = '2d', offset = 0, selected, copying = false;
            const post = (name, body, signal) => ctx.api('/api/wasbas/library/' + name,
                { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const active = () => !signal.aborted && !state.disposed && state.project === project && state.token === token && state.current === path;

            // The browser can deliver a queued play event after a search
            // changes. A detached card must never select the old result.
            function clearResults() {
                for (const audio of grid.querySelectorAll('audio')) {
                    audio.onplay = null;
                    audio.pause();
                    audio.removeAttribute('src');
                    audio.load();
                }
                grid.replaceChildren();
            }

            function finish() {
                if (signal.aborted) return;
                session.abort();
                search?.abort();
                clearTimeout(timer);
                clearResults();
                controller.signal.removeEventListener('abort', finish);
                dialog.close();
                dialog.remove();
            }

            function card(item) {
                const tile = document.createElement('div');
                const button = document.createElement('button');
                const title = document.createElement('strong');
                const pack = document.createElement('small');
                title.textContent = item.name;
                pack.textContent = item.pack + (item.frames > 1 ? ' · ×' + item.frames : '');
                const url = '/api/wasbas/library/preview?path=' + encodeURIComponent(item.path);
                if (kind === 'sound') {
                    const audio = document.createElement('audio');
                    audio.controls = true;
                    audio.preload = 'none';
                    audio.src = url;
                    audio.onplay = () => {
                        for (const other of grid.querySelectorAll('audio')) if (other !== audio) other.pause();
                        button.click();
                    };
                    tile.append(audio);
                } else {
                    const image = document.createElement('img');
                    image.alt = '';
                    image.loading = 'lazy';
                    image.src = url;
                    button.append(image);
                }
                button.append(title, pack);
                button.setAttribute('aria-pressed', 'false');
                button.onclick = () => {
                    if (copying || !grid.contains(button)) return;
                    grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
                    button.setAttribute('aria-pressed', 'true');
                    selected = item;
                    code.textContent = assetCode(item);
                    insert.disabled = false;
                };
                tile.prepend(button);
                return tile;
            }

            function refresh(start, delay = 0) {
                if (copying) return;
                clearTimeout(timer);
                search?.abort();
                offset = start;
                selected = null;
                code.textContent = '';
                clearResults();
                grid.dataset.kind = kind;
                prev.disabled = next.disabled = insert.disabled = true;
                result.textContent = t('wasbas.run.loading');
                for (const el of kinds) el.setAttribute('aria-pressed', String(el.dataset.kind === kind));
                const request = search = new AbortController();
                timer = setTimeout(async () => {
                    try {
                        const reply = await post('search', { kind, query: input.value.trim(), offset }, request.signal);
                        if (request.signal.aborted) return;
                        const items = reply.items || [];
                        grid.replaceChildren(...items.map(card));
                        grid.scrollTop = 0;
                        prev.disabled = offset === 0;
                        next.disabled = offset + items.length >= reply.total;
                        result.textContent = items.length ? (offset + 1) + '–' + (offset + items.length) + ' / ' + reply.total : t('wasbas.layout.none');
                    } catch (err) {
                        if (!request.signal.aborted) result.textContent = local('unavailable');
                    }
                }, delay);
            }

            insert.onclick = async () => {
                if (copying || !selected || !active()) return;
                copying = true;
                insert.disabled = input.disabled = true;
                result.textContent = t('wasbas.run.loading');
                try {
                    const data = await post('file', { path: selected.path }, signal);
                    if (!active()) return finish();
                    const files = util.catalogAssets(data.assets);
                    if (!files.has(selected.path)) throw new Error('incomplete import');
                    if (target) {
                        await projects.importAssets(target, files, signal);
                    } else {
                        const combined = new Map([...(project.assets || []), ...files]);
                        let total = 0;
                        for (const bytes of combined.values()) total += bytes.byteLength;
                        if (total > 64 * 1024 * 1024) throw Object.assign(new Error(), { code: 'asset_limit' });
                        project.assets = combined;
                    }
                    if (!active()) return finish();
                    const source = assetCode(selected);
                    finish();
                    layout.editor();
                    getEditor().insertLines(source);
                    flash(t('wasbas.assets.added', { path: selected.path }));
                } catch (err) {
                    if (signal.aborted) return;
                    result.textContent = err.code === 'asset_limit' ? t('wasbas.export.limit')
                        : err.code === 'file_exists' ? projectErrorText(err) : local('failed');
                    copying = insert.disabled = input.disabled = false;
                }
            };
            for (const el of kinds) el.onclick = () => { if (!copying) { kind = el.dataset.kind; refresh(0); } };
            prev.onclick = () => refresh(Math.max(0, offset - 12));
            next.onclick = () => refresh(offset + 12);
            input.oninput = () => refresh(0, 180);
            find('[data-close]').onclick = finish;
            dialog.oncancel = event => { event.preventDefault(); finish(); };
            dialog.onkeydown = event => {
                if (event.key === 'F5' || (event.ctrlKey || event.metaKey) && /^[ps]$/i.test(event.key)) event.preventDefault();
                event.stopPropagation();
            };
            controller.signal.addEventListener('abort', finish, { once: true });
            root.append(dialog);
            dialog.showModal();
            input.focus();
            refresh(0);
        }

        async function manage(row, action) {
            close();
            const path = row.querySelector('[data-wb="project"]').dataset.root;
            const item = state.projectList.find(entry => entry.path === path);
            if (!item) return;
            if (action === 'pin' || action === 'unpin') {
                pin(path, action === 'pin' ? path : '');
                render();
                focusRow(path);
                return;
            }
            if (readonly) return;
            focusRow(path);
            const { name } = item;
            let answer;
            if (action === 'trash') {
                if (!await ctx.confirmDialog(label('trash'), t('wasbas.library.confirm', { name }))) return;
                const current = state.project?.root;
                if ((current === path || current?.startsWith(path + '/')) && !await confirmDiscard('wasbas.library.discard')) return;
            } else {
                const suggestion = action === 'rename' ? name : util.freeName(name, state.projectList.map(entry => entry.name));
                answer = await ctx.promptDialog(label(action), suggestion);
                if (answer == null || (action === 'rename' && answer.trim() === name)) return;
            }
            if (state.disposed) return;
            // Once trash is confirmed the active editor must not accept new edits during the move.
            const lock = action === 'trash';
            if (lock) root.inert = true;
            let result;
            try { result = await projects.manage(action, path, answer); }
            finally { if (lock) root.inert = false; }
            if (state.disposed) return;
            if (action !== 'duplicate') {
                if (pins.has(path)) pin(path, result.root);
                switchRoot(path, result.root);
            }
            if (action === 'duplicate') flash(t('wasbas.project.created', { name: util.basename(result.root) }));
            await refresh();
            if (result.root) focusRow(result.root);
        }

        list.addEventListener('click', event => {
            const row = event.target.closest('.wb-project-row');
            if (!row) return;
            const action = event.target.closest('[data-action]')?.dataset.action;
            if (action) act(() => exclusive(() => manage(row, action)));
            else if (event.target.closest('[data-wb="more"]')) toggle(row);
            else close();
        }, options);
        list.addEventListener('contextmenu', event => {
            const row = event.target.closest('.wb-project-row');
            if (!row) return;
            event.preventDefault();
            toggle(row);
        }, options);
        list.addEventListener('keydown', event => {
            const row = event.target.closest('.wb-project-row');
            if (!row) return;
            if (event.key === 'Escape' && row.querySelector('[aria-expanded="true"]')) {
                event.stopPropagation();
                close()?.focus();
            } else if (event.key === 'F2' || event.key === 'Delete') {
                event.preventDefault();
                act(() => exclusive(() => manage(row, event.key === 'F2' ? 'rename' : 'trash')));
            }
        }, options);
        root.addEventListener('pointerdown', event => { if (!list.contains(event.target)) close(); }, options);
        return { refresh, mark, keep, canInsertAsset, insertAsset, dispose: () => controller.abort() };
    };
})();
