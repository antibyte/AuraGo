// KaggleTransfers: everything that brings something from Kaggle into a project. Download to a project, notebook
// import, the project chooser and free file names. Kaggle never overwrites a project file, so a taken name is
// answered with a free one instead of an error from the server.
(function () {
    'use strict';

    const NEW_PROJECT = '+new';
    const NAME_LIMIT = 239;
    const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

    // The rules of the server (kaggle.validFile).
    function validName(name) {
        return !!name && name !== '.' && name !== '..' && name.length <= NAME_LIMIT && !/[/\\:\u0000]/.test(name)
            && !name.startsWith('.') && !name.endsWith('.') && name.trim() === name && !RESERVED.test(name.split('.')[0]);
    }

    function safeName(value) {
        const base = String(value || '').split('/').pop().replace(/[\\:\u0000]+/g, '-').trim().replace(/^\.+|\.+$/g, '');
        return base.slice(-NAME_LIMIT) || 'download';
    }

    const freeName = (files, name) => window.KaggleProjectFiles.freeName(name, files.map(file => file.name));
    const listFiles = (kit, project) => kit.api('/projects/' + encodeURIComponent(project) + '/files').then(rows => rows || []);

    const settingsNote = (kit, reason) => kit.h('div', { class: 'kg-tr-note' },
        kit.icon('lock'),
        kit.h('span', { text: reason }),
        kit.link({ key: 'open_settings', href: '/config#kaggle', icon: 'settings', variant: 'quiet', action: 'open_settings' }));

    // Existing projects plus "New project" in place; with no project at all only the name field is shown.
    function projectField(kit, { project } = {}) {
        const h = kit.h;
        const select = h('select', { disabled: true }, h('option', { value: '', text: kit.t('loading') }));
        const title = h('input', { type: 'text', autocomplete: 'off', maxlength: '120', disabled: true });
        const choice = kit.field({ label: kit.t('project'), control: select });
        const naming = kit.field({ label: kit.t('tr_project_name'), control: title, required: true });
        const node = h('div', { class: 'kg-project-field' }, choice, naming);
        const listeners = [];
        naming.hidden = true;

        const current = () => (select.value === NEW_PROJECT ? '' : select.value);
        function sync() {
            const fresh = select.value === NEW_PROJECT;
            naming.hidden = !fresh;
            title.disabled = !fresh;
            listeners.forEach(listener => listener(current()));
        }
        select.addEventListener('change', () => {
            sync();
            if (select.value === NEW_PROJECT) title.focus();
        });

        function fill(projects) {
            const options = projects.map(entry => h('option', { value: entry.id, text: entry.title }));
            options.push(h('option', { value: NEW_PROJECT, text: kit.t('tr_project_new') }));
            select.replaceChildren(...options);
            const wanted = [project, kit.lastProject].find(id => projects.some(entry => entry.id === id));
            select.value = wanted || (projects[0] ? projects[0].id : NEW_PROJECT);
            select.disabled = false;
            // Without a project there is nothing to choose from.
            choice.hidden = !projects.length;
            sync();
            if (!projects.length && node.isConnected) title.focus();
        }

        const ready = kit.projects(true).then(fill, error => {
            if (error.name === 'AbortError') return;
            fill([]);
            choice.hidden = false;
            choice.setError(error.message);
        });

        return {
            node,
            current,
            onChange(listener) { listeners.push(listener); },
            async resolve() {
                await ready;
                if (select.value !== NEW_PROJECT) {
                    kit.lastProject = select.value;
                    return select.value;
                }
                const name = title.value.trim();
                if (!name) {
                    naming.setError(kit.t('required'));
                    title.focus();
                    throw new Error(kit.t('tr_project_name_missing'));
                }
                naming.setError('');
                const created = await kit.api('/projects', { method: 'POST', body: { title: name } });
                // A second try of the same dialog must reuse this project instead of creating another.
                select.insertBefore(h('option', { value: created.id, text: created.title || name }), select.lastChild);
                select.value = created.id;
                choice.hidden = false;
                sync();
                kit.lastProject = created.id;
                await kit.projects(true).catch(() => {});
                return created.id;
            }
        };
    }

    // The file name of a dialog. Until the user types, a name that is taken in the chosen project is replaced by a free one.
    function nameField(kit, project, { label, value, hint }) {
        const h = kit.h;
        const input = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', data: { field: 'file' } });
        input.value = value;
        const field = kit.field({ label, control: input, required: true, hint });
        const note = field.querySelector('.kg-field-hint');
        let edited = false;
        let request = 0;

        function reset() {
            note.textContent = hint;
            note.classList.remove('is-suggestion');
            input.removeAttribute('aria-invalid');
        }
        function suggest(taken, next) {
            input.value = next;
            note.textContent = kit.t('tr_name_suggested', taken, next);
            note.classList.add('is-suggestion');
        }
        input.addEventListener('input', () => {
            edited = true;
            reset();
        });
        project.onChange(async id => {
            const turn = ++request;
            if (edited) return;
            input.value = value;
            reset();
            if (!id) return;
            const files = await listFiles(kit, id).catch(() => null);
            if (!files || edited || turn !== request) return;
            const free = freeName(files, value);
            if (free !== value) suggest(value, free);
        });

        // Puts a free name into the field and stops the submit with the reason.
        function refuse(files, name) {
            edited = true;
            reset();
            input.value = freeName(files.concat({ name }), name);
            input.focus();
            throw new Error(kit.t('tr_name_taken', name));
        }

        return {
            field,
            value: () => input.value.trim(),
            check(name) {
                if (validName(name)) return;
                input.setAttribute('aria-invalid', 'true');
                input.focus();
                throw new Error(kit.t('tr_name_invalid'));
            },
            async checkFree(id, name) {
                const files = await listFiles(kit, id);
                if (freeName(files, name) !== name) refuse(files, name);
            },
            async refuse(id, name) {
                refuse(await listFiles(kit, id), name);
            }
        };
    }

    async function download(kit, { domain, operation, parameters, fileName, title }) {
        const h = kit.h;
        const reason = kit.can('download', operation);
        const project = projectField(kit);
        const target = nameField(kit, project, { label: kit.t('tr_target_name'), value: safeName(fileName), hint: kit.t('tr_no_overwrite') });
        const job = await kit.dialog({
            title: kit.t('download_to_project'),
            body: [
                title ? h('p', { class: 'kg-dialog-detail', text: title }) : null,
                reason ? settingsNote(kit, reason) : null,
                project.node,
                target.field
            ],
            submit: { key: 'verb_download', icon: 'down', reason, action: 'download_confirm', run: async () => {
                const file = target.value();
                target.check(file);
                const id = await project.resolve();
                await target.checkFree(id, file);
                const result = await kit.op(domain, operation, parameters, { project_id: id, file });
                return { ...result.job, file };
            } }
        });
        if (job && !kit.disposed) {
            kit.toast(kit.t('tr_download_started', job.file), { tone: 'ok', action: { label: kit.t('tr_show_jobs'), run: () => kit.go({ page: 'jobs' }) } });
        }
        return job || null;
    }

    // get_kernel answers the source as ipynb JSON (notebook) or as plain code (script).
    function toDocument(kit, data) {
        const blob = data?.blob || {};
        const language = blob.language || data?.metadata?.language || '';
        const type = String(blob.kernelType || data?.metadata?.kernelType || '').toLowerCase();
        if (type === 'script') {
            const content = window.KaggleNotebookModel.fromScript(blob.source, language);
            return content ? { content } : { unsupported: language || kit.t('tr_language_unknown') };
        }
        try {
            const content = JSON.parse(blob.source);
            if (content && Array.isArray(content.cells)) return { content };
        } catch (_) {}
        return { invalid: true };
    }

    function refusal(kit, result) {
        if (result.unsupported) return kit.t('tr_language_unsupported', result.unsupported);
        return result.invalid ? kit.t('tr_source_unreadable') : '';
    }

    async function importNotebook(kit, { ref, title } = {}) {
        const h = kit.h;
        const [userName, kernelSlug] = kit.ref(ref).split('/');
        const reason = kit.can('write') || kit.can('read');
        const project = projectField(kit);
        const target = nameField(kit, project, { label: kit.t('tr_notebook_name'), value: safeName((kernelSlug || 'notebook') + '.ipynb'), hint: kit.t('tr_import_hint') });
        const note = h('div', { class: 'kg-tr-note', role: 'alert', hidden: true });
        let source = null;

        // One read of the notebook: the dialog asks at once, so that a language it cannot take is said before "Import".
        function read() {
            if (!source) {
                source = kit.op('notebooks', 'get_kernel', { userName, kernelSlug }).then(data => toDocument(kit, data));
                source.catch(() => { source = null; });
            }
            return source;
        }
        function warn(text) {
            if (!text || !note.isConnected) return;
            const href = kit.site('notebooks', ref);
            note.replaceChildren(kit.icon('warn'), h('span', { text }));
            if (href) note.append(kit.link({ key: 'open_on_kaggle', href, icon: 'out', variant: 'quiet', action: 'open_on_kaggle' }));
            note.hidden = false;
            kit.block(note.closest('dialog').querySelector('[data-action="import_confirm"]'), text);
        }
        if (!reason) read().then(result => warn(refusal(kit, result)), () => {});

        const done = await kit.dialog({
            title: kit.t('import_notebook'),
            body: [
                title ? h('p', { class: 'kg-dialog-detail', text: title }) : null,
                reason ? settingsNote(kit, reason) : null,
                note,
                project.node,
                target.field
            ],
            submit: { key: 'tr_import', icon: 'down', reason, action: 'import_confirm', run: async () => {
                const result = await read();
                if (refusal(kit, result)) throw new Error(refusal(kit, result));
                let file = target.value();
                if (file && !/\.ipynb$/i.test(file)) file += '.ipynb';
                target.check(file);
                const id = await project.resolve();
                await target.checkFree(id, file);
                try {
                    await kit.api('/projects/' + encodeURIComponent(id) + '/notebooks/' + encodeURIComponent(file), { method: 'PUT', headers: { 'If-None-Match': '*' }, body: result.content });
                } catch (error) {
                    // Another window took the name between the check and the write.
                    if (error.status === 409) await target.refuse(id, file);
                    throw error;
                }
                return { project: id, file };
            } }
        });
        if (!done || kit.disposed) return null;
        await kit.go({ page: 'notebook', project: done.project, file: done.file });
        kit.toast(kit.t('tr_imported', done.file), { tone: 'ok' });
        return done;
    }

    window.KaggleTransfers = { download, importNotebook, projectField };
})();
