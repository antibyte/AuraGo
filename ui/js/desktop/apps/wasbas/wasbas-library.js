// Project list and folder actions. Writes require an explicit choice, including the first save of a demo.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const pinsKey = 'aurago.wasbas.pinned.v1';

    IDE.createLibrary = function ({ root, nodes, ctx, state, projects, t, esc, readonly, readStore, writeStore,
        act, confirmDiscard, projectFiles, projectErrorText, notifyError, flash, switchRoot, kept }) {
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
                const result = await projects.copyExample({ files, assets: p.gallery?.assets }, name);
                if (state.disposed) return;
                if (state.project === p) kept(result.root, result.versions, files);
                flash(t('wasbas.project.created', { name: util.basename(result.root) }));
                await refresh();
            });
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
        return { refresh, mark, keep, dispose: () => controller.abort() };
    };
})();
