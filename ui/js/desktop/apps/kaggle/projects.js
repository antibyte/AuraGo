// Page "projects": the cards of all projects, or the files of one project with upload, preview and row actions.
(function () {
    'use strict';

    const PARALLEL = 4;
    const FILTER_FROM = 8;
    // This project belongs to the Chibi Sensei app: the server refuses deletions there.
    const FOREIGN_TITLE = 'Chibi Sensei';
    const DESKTOP_DRAG = 'application/x-aurago-desktop-files';
    const ENDED_SESSIONS = ['stopped', 'error'];

    const isNotebook = name => /\.ipynb$/i.test(name);
    const filesPath = id => '/projects/' + encodeURIComponent(id) + '/files';
    const countText = (kit, count) => (count === 1 ? kit.t('file_one') : kit.t('files_n', kit.number(count)));

    function factsOf(files) {
        const newest = [...files].sort((a, b) => String(b.modified || '').localeCompare(String(a.modified || '')));
        return {
            count: files.length,
            size: files.reduce((sum, file) => sum + (Number(file.size) || 0), 0),
            modified: newest[0]?.modified || '',
            notebook: newest.find(file => isNotebook(file.name))?.name || ''
        };
    }

    // Dialog for a new project, also used by the start page. Opens the project afterwards.
    async function createProject(kit) {
        const input = kit.h('input', { type: 'text', autocomplete: 'off', maxlength: '200' });
        const field = kit.field({ label: kit.t('title'), control: input, required: true });
        const created = await kit.dialog({
            title: kit.t('new_project'),
            body: field,
            submit: { key: 'create_project', run: () => {
                const title = input.value.trim();
                if (!title) {
                    field.setError(kit.t('required'));
                    input.focus();
                    throw new Error(kit.t('required'));
                }
                return kit.api('/projects', { method: 'POST', body: { title } });
            } }
        });
        if (!created || kit.disposed) return;
        await kit.projects(true).catch(() => {});
        kit.go({ page: 'projects', project: created.id });
    }

    function storageLine(kit) {
        const used = Number(kit.status.storage_bytes);
        const max = Number(kit.status.max_storage_bytes);
        if (!Number.isFinite(used) || !max) return null;
        const text = kit.t('storage_of', kit.bytes(used), kit.bytes(max));
        return kit.h('div', { class: 'kg-storage' },
            kit.h('span', { text }),
            kit.h('div', { class: 'kg-meter', role: 'img', 'aria-label': text }, kit.h('i', { vars: { width: Math.max(1, Math.min(100, used / max * 100)) + '%' } })));
    }

    // With Kaggle switched off the files stay visible; changes wait for the settings.
    function disabledNote(kit) {
        if (kit.status.enabled !== false) return null;
        return kit.h('div', { class: 'kg-note' },
            kit.h('span', { class: 'kg-note-icon' }, kit.icon('power')),
            kit.h('div', {}, kit.h('b', { text: kit.t('setup_disabled_title') }), kit.h('p', { text: kit.t('projects_disabled_text') })),
            kit.link({ key: 'open_settings', href: '/config#kaggle', icon: 'settings', variant: 'quiet', action: 'open_settings' }));
    }

    // ---- all projects -------------------------------------------------------------------------------------------------
    function mountList(host, route, kit) {
        const h = kit.h;
        const state = route.state || (route.state = { facts: {} });
        let disposed = false;
        const create = kit.button({ key: 'new_project', icon: 'plus', variant: 'primary', action: 'new_project', onClick: () => { createProject(kit); } });
        const storage = h('div', { class: 'kg-head-side' });
        const notes = h('div', { class: 'kg-notes', hidden: true });
        const body = h('div', { class: 'kg-sec-body' });
        host.append(
            h('header', { class: 'kg-head' }, h('div', { class: 'kg-head-title' }, h('h1', { text: kit.t('projects') }), h('p', { text: kit.t('projects_lead') })), storage, create),
            notes, body);

        function paintFacts(card, id) {
            const facts = state.facts[id];
            if (!facts) return;
            const line = card.querySelector('.kg-facts');
            const actions = card.querySelector('.kg-card-actions');
            if (facts.failed) {
                line.replaceChildren(h('span', { text: kit.t('files_unreadable') }));
                actions.replaceChildren();
                return;
            }
            const fact = (icon, text) => h('span', {}, kit.icon(icon), text);
            line.replaceChildren(fact('file', countText(kit, facts.count)));
            if (facts.count) line.append(fact('size', kit.bytes(facts.size)));
            if (facts.modified) card.querySelector('.kg-by').textContent = kit.t('changed_ago', kit.ago(facts.modified));
            actions.replaceChildren();
            if (facts.notebook) {
                actions.append(kit.button({
                    label: facts.notebook.replace(/\.ipynb$/i, ''), icon: 'notebooks', size: 'small', action: 'open_notebook',
                    onClick: () => { kit.go({ page: 'notebook', project: id, file: facts.notebook }); }
                }));
            }
        }

        function card(project) {
            const element = h('article', { class: 'kg-card kg-project', data: { ref: project.id } },
                h('div', { class: 'kg-cover' }, kit.cover('notebooks', 'project-' + project.id)),
                h('div', { class: 'kg-card-body' },
                    h('h3', {}, h('button', { type: 'button', class: 'kg-card-open', title: project.title, text: project.title, data: { action: 'open_project' }, on: { click: () => kit.go({ page: 'projects', project: project.id }) } })),
                    h('span', { class: 'kg-by', text: project.created ? kit.t('created_ago', kit.ago(project.created)) : '' }),
                    h('div', { class: 'kg-facts' }, h('i', { class: 'kg-bone', vars: { '--w': '120px' } })),
                    h('div', { class: 'kg-card-actions' })));
            paintFacts(element, project.id);
            return element;
        }

        // The cards are usable at once; their file facts arrive a few at a time. Known facts stay until the new ones are in.
        async function loadFacts(projects, cards) {
            const open = [...projects];
            const worker = async () => {
                for (let project; !disposed && (project = open.shift());) {
                    let facts = { failed: true };
                    try {
                        facts = factsOf(await kit.api(filesPath(project.id)) || []);
                    } catch (error) {
                        if (error.name === 'AbortError') return;
                    }
                    if (disposed) return;
                    if (JSON.stringify(facts) === JSON.stringify(state.facts[project.id])) continue;
                    state.facts[project.id] = facts;
                    paintFacts(cards.get(project.id), project.id);
                }
            };
            await Promise.all(Array.from({ length: PARALLEL }, worker));
        }

        function render(projects) {
            if (!projects.length) {
                body.replaceChildren(kit.empty({
                    icon: 'projects',
                    title: kit.t('first_project_title'),
                    text: kit.t('first_project_text'),
                    action: { key: 'new_project', icon: 'plus', variant: 'primary', action: 'first_project', reason: kit.can('write'), onClick: () => { createProject(kit); } }
                }));
                return;
            }
            const sorted = [...projects].sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
            const cards = new Map(sorted.map(project => [project.id, card(project)]));
            body.replaceChildren(h('div', { class: 'kg-grid' }, [...cards.values()]));
            loadFacts(sorted, cards);
        }

        function paintStatus() {
            kit.block(create, kit.can('write'));
            storage.replaceChildren(...[storageLine(kit)].filter(Boolean));
            notes.replaceChildren(...[disabledNote(kit)].filter(Boolean));
            notes.hidden = !notes.childElementCount;
        }

        async function load() {
            body.replaceChildren(kit.skeleton('card', 3));
            try {
                const [projects] = await Promise.all([kit.projects(true), kit.refreshStatus()]);
                if (disposed) return;
                paintStatus();
                render(projects);
            } catch (error) {
                if (!disposed && error.name !== 'AbortError') body.replaceChildren(kit.failure(error, load));
            }
        }
        load();
        return { dispose() { disposed = true; } };
    }

    // ---- one project ----------------------------------------------------------------------------------------------------
    function mountProject(host, route, kit) {
        const h = kit.h;
        const files = window.KaggleProjectFiles;
        const id = route.project;
        const state = route.state || (route.state = { sort: 'name', dir: 1, filter: '' });
        const offs = [];
        const sessions = new Map();
        const rows = new Map();
        let disposed = false;
        let project = null;
        let loaded = false;
        let reloads = 0;
        let dragDepth = 0;

        const heading = h('h1', { text: route.title || '' });
        const usage = h('p', { class: 'kg-usage' });
        const newNotebook = kit.button({ key: 'new_notebook', icon: 'plus', variant: 'primary', action: 'new_notebook', onClick: () => { createNotebook().catch(error => kit.fail(error)); } });
        const upload = kit.button({ key: 'upload', icon: 'upload', action: 'upload', onClick: () => { pick().catch(error => kit.fail(error)); } });
        const picker = h('input', { type: 'file', multiple: true, hidden: true, data: { role: 'upload' } });
        picker.addEventListener('change', () => {
            queue.fromFiles(picker.files);
            picker.value = '';
        });
        const notes = h('div', { class: 'kg-notes', hidden: true });
        const filter = h('input', { type: 'search', placeholder: kit.t('filter_files'), 'aria-label': kit.t('filter_files') });
        const filterBox = h('div', { class: 'kg-filter-field', hidden: true }, kit.icon('search'), filter);
        const body = h('div', { class: 'kg-sec-body' });
        const queue = files.uploader(kit, {
            project: id,
            names: () => (state.files || []).map(file => file.name),
            onStored: () => reload().catch(error => kit.fail(error))
        });
        const drop = h('div', { class: 'kg-drop', hidden: true, 'aria-hidden': 'true' },
            h('div', {}, kit.icon('upload'), h('b', { text: kit.t('drop_title') }), h('span', { text: kit.t('drop_text') })));

        host.append(
            h('header', { class: 'kg-head' },
                h('span', { class: 'kg-head-art' }, kit.cover('notebooks', 'project-' + id)),
                h('div', { class: 'kg-head-title' }, heading, usage),
                h('div', { class: 'kg-actions' }, newNotebook, upload)),
            notes, picker, queue.element,
            h('section', { class: 'kg-sec' }, h('div', { class: 'kg-sec-head' }, h('h2', { text: kit.t('files') }), filterBox), body));

        const foreign = () => project?.title === FOREIGN_TITLE;
        const changeReason = () => (foreign() ? kit.t('foreign_project') : kit.can('write'));
        const deleteReason = () => (foreign() ? kit.t('foreign_project') : kit.status.read_only ? kit.t('read_only') : kit.can('write'));

        function paintHead() {
            if (project) {
                heading.textContent = project.title;
                kit.setTitle(project.title);
            }
            kit.block(newNotebook, kit.can('write'));
            kit.block(upload, changeReason());
            const own = (state.files || []).reduce((sum, file) => sum + (Number(file.size) || 0), 0);
            const total = Number(kit.status.storage_bytes);
            const max = Number(kit.status.max_storage_bytes);
            const parts = [];
            if (state.files) parts.push(countText(kit, state.files.length), kit.t('project_uses', kit.bytes(own)));
            if (Number.isFinite(total) && max) parts.push(kit.t('storage_of', kit.bytes(total), kit.bytes(max)));
            usage.textContent = parts.join(' · ');
            const shown = [disabledNote(kit)];
            if (foreign()) {
                shown.push(h('div', { class: 'kg-note', data: { note: 'foreign' } },
                    h('span', { class: 'kg-note-icon' }, kit.icon('lock')),
                    h('div', {}, h('b', { text: kit.t('foreign_project') }), h('p', { text: kit.t('foreign_project_text') }))));
            }
            notes.replaceChildren(...shown.filter(Boolean));
            notes.hidden = !notes.childElementCount;
        }

        // ---- actions ------------------------------------------------------------------------------------------------
        async function createNotebook() {
            const input = h('input', { type: 'text', autocomplete: 'off', maxlength: '180', placeholder: kit.t('notebook_name_example') });
            const field = kit.field({ label: kit.t('notebook_name'), control: input, required: true, hint: kit.t('notebook_name_hint') });
            const taken = (state.files || []).map(file => file.name);
            // A taken name stays in the dialog with a free one filled in.
            const suggest = value => {
                input.value = files.freeName(value, taken).replace(/\.ipynb$/i, '');
                input.focus();
                throw new Error(kit.t('notebook_exists', value));
            };
            const name = await kit.dialog({
                title: kit.t('new_notebook'),
                body: field,
                submit: { key: 'new_notebook', run: async () => {
                    let value = input.value.trim();
                    if (!value) {
                        field.setError(kit.t('required'));
                        input.focus();
                        throw new Error(kit.t('required'));
                    }
                    if (!isNotebook(value)) value += '.ipynb';
                    value = files.safeName(value);
                    if (taken.some(entry => entry.toLowerCase() === value.toLowerCase())) suggest(value);
                    const cell = { id: crypto.randomUUID().replaceAll('-', ''), cell_type: 'code', source: '', metadata: {}, execution_count: null, outputs: [] };
                    try {
                        await kit.api('/projects/' + encodeURIComponent(id) + '/notebooks/' + encodeURIComponent(value), {
                            method: 'PUT',
                            headers: { 'If-None-Match': '*' },
                            body: { nbformat: 4, nbformat_minor: 5, metadata: { kernelspec: { name: 'python3', display_name: 'Python 3', language: 'python' } }, cells: [cell] }
                        });
                    } catch (error) {
                        if (error.status !== 409) throw error;
                        taken.push(value);
                        suggest(value);
                    }
                    return value;
                } }
            });
            if (!name || disposed) return;
            state.files = null;
            kit.go({ page: 'notebook', project: id, file: name });
        }

        async function pick() {
            const dialogs = window.AuraDesktopFileDialogs;
            if (!dialogs?.pickFiles) {
                picker.click();
                return;
            }
            const picked = await dialogs.pickFiles({ multiple: true, app: 'kaggle', initialPath: 'Documents' });
            if (!disposed && picked?.length) queue.fromFiles(picked);
        }

        async function remove(file) {
            const confirmed = await kit.confirm({ title: kit.t('delete_file_title'), text: kit.t('delete_file_text', file.name), key: 'delete_file', danger: true });
            if (!confirmed || disposed) return;
            try {
                await kit.api(filesPath(id) + '/' + encodeURIComponent(file.name), { method: 'DELETE', headers: { 'If-Match': '"' + file.stamp + '"' } });
            } catch (error) {
                if (error.status !== 409) throw error;
                await reload();
                kit.toast(kit.t('delete_changed', file.name), { tone: 'warn', sticky: true });
                return;
            }
            if (disposed) return;
            await reload();
            kit.toast(kit.t('file_deleted', file.name), { tone: 'ok' });
            (body.querySelector('.kg-file-open') || upload).focus();
        }

        function open(file) {
            if (isNotebook(file.name)) kit.go({ page: 'notebook', project: id, file: file.name });
            else files.preview(kit, id, file);
        }

        function save(file) {
            const link = h('a', { href: files.url(id, file.name), download: file.name, hidden: true });
            kit.root.append(link);
            link.click();
            link.remove();
        }

        function menu(anchor, file) {
            kit.menu(anchor, [
                { key: 'open', icon: isNotebook(file.name) ? 'play' : 'file', action: 'menu_open', run: () => open(file) },
                { key: 'save_to_computer', icon: 'down', action: 'menu_save', run: () => save(file) },
                window.KaggleSubmit ? { key: 'submit_to_competition', icon: 'competitions', action: 'menu_submit', reason: kit.can('submit'), run: () => window.KaggleSubmit.open(kit, { project: id, file: file.name }) } : null,
                { key: 'delete_file', icon: 'trash', danger: true, action: 'menu_delete', reason: deleteReason() || (file.stamp ? '' : kit.t('delete_changed', file.name)), run: () => remove(file) }
            ]);
        }

        // ---- table ------------------------------------------------------------------------------------------------------
        function fileRow(file) {
            const type = files.typeOf(file.name);
            const openButton = h('button', { type: 'button', class: 'kg-file-open', title: file.name, text: file.name, data: { action: 'open_file' }, on: { click: () => open(file) } });
            const kernel = h('span', { class: 'kg-kernel', hidden: true });
            const more = kit.button({ icon: 'more', title: kit.t('file_actions', file.name), variant: 'quiet', size: 'small', action: 'file_menu', onClick: () => menu(more, file) });
            const row = h('tr', { class: 'kg-file', data: { file: file.name } },
                h('td', { class: 'kg-col-name' }, h('div', { class: 'kg-file-name' },
                    h('span', { class: 'kg-file-tile', data: { type: type.id } }, kit.icon(type.icon)),
                    h('div', {}, openButton, h('small', { class: 'kg-file-meta', text: [kit.bytes(file.size), kit.ago(file.modified)].filter(Boolean).join(' · ') }), kernel))),
                h('td', { class: 'kg-col-type', text: kit.t('file_type_' + type.id) }),
                h('td', { class: 'kg-col-size is-number', text: kit.bytes(file.size) }),
                h('td', { class: 'kg-col-time', text: kit.ago(file.modified), title: kit.date(file.modified) }),
                h('td', { class: 'kg-col-menu' }, more));
            // The whole row opens the file; the name stays the keyboard target.
            row.addEventListener('click', event => {
                if (!event.target.closest('button, a')) open(file);
            });
            row.kgKernel = kernel;
            return row;
        }

        function paintKernels() {
            for (const [name, row] of rows) {
                const session = [...sessions.values()].find(entry => entry.project_id === id && entry.file === name && !ENDED_SESSIONS.includes(entry.status));
                const slot = row.kgKernel;
                slot.hidden = !session;
                if (!session) {
                    slot.replaceChildren();
                    continue;
                }
                if (slot.dataset.session === session.id && slot.childElementCount) continue;
                slot.dataset.session = session.id;
                slot.replaceChildren(
                    h('span', { class: 'kg-kernel-state' }, h('i', { class: 'kg-dot', data: { tone: 'ok' } }), kit.t('kernel_running')),
                    kit.button({ key: 'stop_kernel', icon: 'stop', size: 'small', variant: 'quiet', action: 'stop_kernel', onClick: async () => {
                        await kit.api('/runtime', { method: 'POST', body: { operation: 'stop', session_id: session.id } });
                        if (disposed) return;
                        sessions.set(session.id, { ...session, status: 'stopped' });
                        paintKernels();
                        row.querySelector('.kg-file-open').focus();
                    } }));
            }
        }

        function ordered() {
            const needle = state.filter.trim().toLocaleLowerCase(kit.lang);
            const collator = new Intl.Collator(kit.lang, { numeric: true, sensitivity: 'base' });
            const compare = {
                name: (a, b) => collator.compare(a.name, b.name),
                size: (a, b) => a.size - b.size,
                modified: (a, b) => String(a.modified || '').localeCompare(String(b.modified || ''))
            }[state.sort];
            // Notebooks stay on top in every order.
            return (state.files || [])
                .filter(file => !needle || file.name.toLocaleLowerCase(kit.lang).includes(needle))
                .sort((a, b) => Number(isNotebook(b.name)) - Number(isNotebook(a.name)) || compare(a, b) * state.dir || collator.compare(a.name, b.name));
        }

        function sortHead(key, label, extra) {
            const active = state.sort === key;
            const button = h('button', { type: 'button', class: 'kg-sort', data: { sort: key }, on: { click: () => {
                if (state.sort === key) state.dir = -state.dir;
                else {
                    state.sort = key;
                    state.dir = key === 'name' ? 1 : -1;
                }
                renderTable();
                body.querySelector('[data-sort="' + key + '"]').focus();
            } } }, label, active ? kit.icon(state.dir > 0 ? 'up' : 'chevron_down') : null);
            return h('th', { class: extra, 'aria-sort': active ? (state.dir > 0 ? 'ascending' : 'descending') : 'none', scope: 'col' }, button);
        }

        function tableKeys(event) {
            const table = event.currentTarget;
            const row = event.target.closest('tr.kg-file');
            if (!row) return;
            if (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') {
                event.preventDefault();
                row.querySelector('[data-action="file_menu"]').click();
                return;
            }
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            const all = [...table.querySelectorAll('tr.kg-file')];
            const next = all[all.indexOf(row) + (event.key === 'ArrowDown' ? 1 : -1)];
            if (!next) return;
            event.preventDefault();
            next.querySelector(event.target.closest('[data-action="file_menu"]') ? '[data-action="file_menu"]' : '.kg-file-open').focus();
        }

        function clearFilter() {
            filter.value = state.filter = '';
            renderTable();
        }

        function renderTable() {
            const held = body.contains(document.activeElement) ? document.activeElement : null;
            const heldFile = held?.closest('tr.kg-file')?.dataset.file;
            rows.clear();
            const all = state.files || [];
            filterBox.hidden = all.length < FILTER_FROM;
            if (filterBox.hidden) state.filter = '';
            if (!all.length) {
                body.replaceChildren(kit.empty({
                    icon: 'upload',
                    title: kit.t('no_project_files'),
                    text: kit.t(foreign() ? 'foreign_project_text' : 'empty_project_text'),
                    action: foreign() ? null : { key: 'upload', icon: 'upload', action: 'upload_first', reason: changeReason(), onClick: () => { pick().catch(error => kit.fail(error)); } }
                }));
                return;
            }
            const list = ordered();
            if (!list.length) {
                body.replaceChildren(kit.empty({ icon: 'search', title: kit.t('no_file_matches'), action: { key: 'clear_search', action: 'clear_filter', onClick: () => {
                    clearFilter();
                    filter.focus();
                } } }));
                return;
            }
            for (const file of list) rows.set(file.name, fileRow(file));
            const table = h('table', { class: 'kg-table kg-files', on: { keydown: tableKeys } },
                h('thead', {}, h('tr', {},
                    sortHead('name', kit.t('file_name'), 'kg-col-name'),
                    h('th', { class: 'kg-col-type', scope: 'col', text: kit.t('file_type') }),
                    sortHead('size', kit.t('size'), 'kg-col-size is-number'),
                    sortHead('modified', kit.t('file_changed'), 'kg-col-time'),
                    h('th', { class: 'kg-col-menu', scope: 'col' }, h('span', { class: 'kg-sr-only', text: kit.t('more') })))),
                h('tbody', {}, [...rows.values()]));
            body.replaceChildren(h('div', { class: 'kg-table-card' }, table));
            paintKernels();
            // A listing that arrives while the user is in the table keeps their place.
            if (heldFile) rows.get(heldFile)?.querySelector('[data-action="' + held.dataset.action + '"]')?.focus({ preventScroll: true });
        }

        filter.value = state.filter;
        filter.addEventListener('input', () => {
            state.filter = filter.value;
            renderTable();
        });
        filter.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || !filter.value) return;
            event.preventDefault();
            clearFilter();
        });

        // ---- loading ----------------------------------------------------------------------------------------------------
        async function reload() {
            const ticket = ++reloads;
            const list = await kit.api(filesPath(id)) || [];
            await kit.refreshStatus().catch(() => {});
            if (disposed || ticket !== reloads) return;
            const same = rows.size && JSON.stringify(list) === JSON.stringify(state.files);
            state.files = list;
            paintHead();
            if (!same) renderTable();
        }

        async function load() {
            body.replaceChildren(kit.skeleton('row', 4));
            try {
                const [projects] = await Promise.all([kit.projects(), kit.refreshStatus()]);
                if (disposed) return;
                project = projects.find(entry => entry.id === id) || (await kit.projects(true)).find(entry => entry.id === id);
                if (disposed) return;
                if (!project) {
                    body.replaceChildren(kit.empty({ icon: 'projects', title: kit.t('project_not_found'), action: { key: 'all_projects', action: 'all_projects', onClick: () => { kit.go({ page: 'projects' }); } } }));
                    newNotebook.hidden = upload.hidden = true;
                    return;
                }
                paintHead();
                // Back shows the listing it had at once and then what changed meanwhile.
                if (state.files) renderTable();
                await reload();
                if (disposed) return;
                loaded = true;
                loadSessions();
            } catch (error) {
                if (!disposed && error.name !== 'AbortError') body.replaceChildren(kit.failure(error, load));
            }
        }

        async function loadSessions() {
            try {
                const list = await kit.api('/runtime', { method: 'POST', body: { operation: 'sessions' } });
                if (disposed) return;
                for (const session of Array.isArray(list) ? list : []) sessions.set(session.id, session);
                paintKernels();
            } catch (_) {
                // The files stay usable without the local runtime; its state shows in the notebook.
            }
        }

        offs.push(kit.hub.on('session', session => {
            if (!session?.id) return;
            sessions.set(session.id, { ...sessions.get(session.id), ...session });
            paintKernels();
        }));

        // A download into this project shows up when it is done.
        const delivered = new Set();
        const arrivals = () => {
            const fresh = kit.hub.jobs().filter(job => job.status === 'completed' && job.subject?.project_id === id && !delivered.has(job.id));
            fresh.forEach(job => delivered.add(job.id));
            return fresh.length > 0;
        };
        arrivals();
        offs.push(kit.hub.on('jobs', () => { if (arrivals() && loaded) reload().catch(() => {}); }));

        // ---- drop ---------------------------------------------------------------------------------------------------------
        // The whole stage takes files, so that a drop beside the table counts as well. The listeners sit on the document
        // in the capture phase: the desktop shell refuses file drags on app windows before they would reach the stage.
        const stage = host.closest('.kg-stage');
        const carries = event => {
            const types = [...(event.dataTransfer?.types || [])];
            return types.includes('Files') || types.includes(DESKTOP_DRAG);
        };
        const hideDrop = () => {
            dragDepth = 0;
            drop.hidden = true;
        };
        const listeners = {
            dragenter: event => {
                if (!carries(event)) return;
                event.preventDefault();
                event.stopPropagation();
                dragDepth++;
                drop.hidden = !!changeReason() || !loaded;
            },
            dragover: event => {
                if (!carries(event)) return;
                event.preventDefault();
                event.stopPropagation();
                event.dataTransfer.dropEffect = changeReason() ? 'none' : 'copy';
            },
            dragleave: event => {
                if (!carries(event)) return;
                event.stopPropagation();
                if (--dragDepth <= 0) hideDrop();
            },
            drop: event => {
                if (!carries(event)) return;
                event.preventDefault();
                event.stopPropagation();
                hideDrop();
                const reason = changeReason();
                if (reason) {
                    kit.toast(reason, { tone: 'warn' });
                    return;
                }
                if (!loaded) return;
                let paths = [];
                try { paths = JSON.parse(event.dataTransfer.getData(DESKTOP_DRAG) || '{}').paths || []; } catch (_) {}
                if (paths.length) queue.fromDesktop(paths.filter(Boolean));
                else queue.fromFiles(event.dataTransfer.files);
            }
        };
        stage.append(drop);
        const guarded = Object.entries(listeners).map(([type, listener]) => [type, event => { if (stage.contains(event.target)) listener(event); }]);
        for (const [type, listener] of guarded) document.addEventListener(type, listener, true);

        paintHead();
        load();

        return {
            async leave() {
                if (!queue.busy()) return true;
                return kit.confirm({ title: kit.t('leave_upload_title'), text: kit.t('leave_upload_text'), key: 'leave_upload', danger: true });
            },
            search() {
                if (filterBox.hidden) return false;
                filter.focus();
                return true;
            },
            dispose() {
                disposed = true;
                queue.dispose();
                offs.forEach(off => off());
                for (const [type, listener] of guarded) document.removeEventListener(type, listener, true);
                drop.remove();
            }
        };
    }

    window.KagglePages = window.KagglePages || {};
    window.KagglePages.projects = {
        create: createProject,
        mount(host, route, kit) {
            host.classList.add('kg-work');
            return route.project ? mountProject(host, route, kit) : mountList(host, route, kit);
        }
    };
})();
