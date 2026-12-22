// The notebook page of the Kaggle app and the two dialogs the editor needs from the workbench: the files of a
// local start and the run on Kaggle.
(function () {
    'use strict';

    const SHAPE_KEYS = { NvidiaTeslaT4: 'nb_machine_shape_t4', NvidiaL4: 'nb_machine_shape_l4' };
    const SOURCE_KINDS = [
        { field: 'datasetDataSources', key: 'datasets', placeholder: 'nb_source_dataset_hint' },
        { field: 'competitionDataSources', key: 'competitions', placeholder: 'nb_source_competition_hint' },
        { field: 'modelDataSources', key: 'models', placeholder: 'nb_source_model_hint' }
    ];
    const TITLE_MIN = 5;
    const TITLE_MAX = 50;

    // Resolves with the chosen file names, [] when the project holds nothing else, null when cancelled.
    async function selectFiles(kit, project, notebook) {
        const h = kit.h;
        const files = await kit.api('/projects/' + encodeURIComponent(project) + '/files');
        const others = (files || []).filter(file => file.name !== notebook);
        if (!others.length) return [];
        const boxes = others.map(file => h('input', { type: 'checkbox', value: file.name }));
        return kit.dialog({
            title: kit.t('select_files'),
            body: [
                h('p', { text: kit.t('local_files_hint') }),
                h('div', { class: 'kg-file-list' }, others.map((file, index) => h('label', { class: 'kg-check' },
                    boxes[index],
                    h('span', { text: file.name }),
                    h('small', { text: file.size === undefined ? '' : kit.bytes(file.size) }))))
            ],
            submit: { key: 'continue', run: () => boxes.filter(box => box.checked).map(box => box.value) }
        });
    }

    const slugOf = title => String(title).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    function titleFrom(file) {
        const name = file.replace(/\.ipynb$/i, '').replace(/[-_]+/g, ' ').trim();
        return (name.charAt(0).toUpperCase() + name.slice(1)).slice(0, TITLE_MAX);
    }

    // A list of references as removable chips. Enter adds, it never sends the dialog.
    function sourceField(kit, kind) {
        const h = kit.h;
        const values = [];
        const chips = h('ul', { class: 'kg-chips' });
        const input = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: kit.t(kind.placeholder) });
        function paint() {
            chips.replaceChildren(...values.map((value, index) => h('li', { class: 'kg-source-chip' }, h('span', { text: value }),
                kit.button({ icon: 'close', variant: 'quiet', size: 'small', title: kit.t('nb_remove_item', value), action: 'remove_source', onClick: () => {
                    values.splice(index, 1);
                    paint();
                    input.focus();
                } }))));
        }
        function add() {
            for (const value of input.value.split(/[\s,]+/).filter(Boolean)) if (!values.includes(value)) values.push(value);
            input.value = '';
            paint();
        }
        input.addEventListener('keydown', event => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            add();
        });
        const button = kit.button({ icon: 'plus', title: kit.t('nb_add_source'), action: 'add_source', onClick: add });
        const field = kit.field({ label: kit.t(kind.key), control: h('div', { class: 'kg-source-add' }, input, button) });
        return {
            nodes: h('div', null, field, chips),
            // A typed but not yet added reference counts as well.
            read() {
                add();
                return values.slice();
            }
        };
    }

    function choice(kit, type, name, value, caption, checked, disabled) {
        const input = kit.h('input', { type, name, value, checked, disabled });
        return { input, label: kit.h('label', { class: 'kg-check' }, input, kit.h('span', { text: caption })) };
    }

    // The run on Kaggle: owner and slug, the frozen notebook, SAVE_AND_RUN_ALL, and only the resources the
    // policy grants.
    async function remoteRun(kit, { file, doc }) {
        const h = kit.h;
        await kit.refreshStatus();
        const reason = kit.can('execute', 'save_kernel');
        if (reason) throw Error(reason);
        const { account } = await kit.api('/test', { method: 'POST', body: {} });
        if (!account) throw Error(kit.t('account_unreachable'));
        const policy = kit.status.policy || {};
        const owners = [account, ...(policy.allowed_owners || []).filter(owner => owner.toLowerCase() !== account.toLowerCase())];

        const owner = owners.length > 1 ? h('select', null, owners.map(name => h('option', { value: name, text: name }))) : null;
        const title = h('input', { type: 'text', value: titleFrom(file), maxlength: TITLE_MAX, autocomplete: 'off' });
        const titleField = kit.field({ label: kit.t('title'), control: title, required: true });
        const slug = h('p', { class: 'kg-run-slug', 'aria-live': 'polite' });
        const preview = () => {
            const name = slugOf(title.value);
            slug.textContent = name ? 'kaggle.com/code/' + (owner ? owner.value : account) + '/' + name : '';
        };
        title.addEventListener('input', () => {
            titleField.setError('');
            preview();
        });
        owner?.addEventListener('change', preview);
        preview();

        const hidden = choice(kit, 'radio', 'kg-visibility', 'private', kit.t('private'), true);
        const shown = choice(kit, 'radio', 'kg-visibility', 'public', kit.t('public'), false, !policy.allow_publish);
        const visibility = h('fieldset', { class: 'kg-choice' }, h('legend', { text: kit.t('nb_visibility') }), hidden.label, shown.label,
            policy.allow_publish ? null : h('small', { class: 'kg-field-hint', text: kit.t('nb_publish_off') }));

        const switches = {};
        for (const [key, grant] of [['gpu', 'allow_gpu'], ['tpu', 'allow_tpu'], ['internet', 'allow_internet']]) {
            if (policy[grant]) switches[key] = choice(kit, 'checkbox', 'kg-' + key, key, kit.t(key), false);
        }
        const shapes = policy.allow_gpu ? policy.allowed_machine_shapes || [] : [];
        const shape = shapes.length ? h('select', null, h('option', { value: '', text: kit.t('default') }),
            shapes.map(name => h('option', { value: name, text: SHAPE_KEYS[name] ? kit.t(SHAPE_KEYS[name]) : name }))) : null;
        const shapeField = shape ? kit.field({ label: kit.t('nb_machine_shape'), control: shape }) : null;
        const syncShape = () => { if (shapeField) shapeField.hidden = !switches.gpu?.input.checked; };
        // Kaggle runs a notebook on one kind of accelerator.
        switches.gpu?.input.addEventListener('change', () => {
            if (switches.gpu.input.checked && switches.tpu) switches.tpu.input.checked = false;
            syncShape();
        });
        switches.tpu?.input.addEventListener('change', () => {
            if (switches.tpu.input.checked && switches.gpu) switches.gpu.input.checked = false;
            syncShape();
        });
        syncShape();
        const resources = Object.keys(switches).length
            ? h('fieldset', { class: 'kg-choice' }, h('legend', { text: kit.t('nb_resources') }), Object.values(switches).map(entry => entry.label))
            : null;
        const sources = SOURCE_KINDS.map(kind => ({ field: kind.field, control: sourceField(kit, kind) }));

        const job = await kit.dialog({
            title: kit.t('kaggle_run'),
            body: [
                h('p', { text: kit.t('nb_remote_note') }),
                titleField, slug,
                owner ? kit.field({ label: kit.t('owner'), control: owner }) : null,
                visibility, resources, shapeField,
                sources.map(source => source.control.nodes)
            ],
            submit: {
                key: 'kaggle_run',
                icon: 'cloud',
                run: async () => {
                    const name = title.value.trim();
                    const short = slugOf(name);
                    if (name.length < TITLE_MIN || !short) {
                        titleField.setError(kit.t('nb_title_too_short', TITLE_MIN));
                        title.focus();
                        throw Error(kit.t('nb_title_too_short', TITLE_MIN));
                    }
                    const parameters = {
                        slug: (owner ? owner.value : account) + '/' + short,
                        newTitle: name,
                        text: JSON.stringify(doc),
                        kernelType: 'notebook',
                        language: 'python',
                        kernelExecutionType: 'SAVE_AND_RUN_ALL',
                        isPrivate: !shown.input.checked,
                        enableGpu: !!switches.gpu?.input.checked,
                        enableTpu: !!switches.tpu?.input.checked,
                        enableInternet: !!switches.internet?.input.checked
                    };
                    if (parameters.enableGpu && shape?.value) parameters.machineShape = shape.value;
                    for (const source of sources) {
                        const values = source.control.read();
                        if (values.length) parameters[source.field] = values;
                    }
                    const result = await kit.op('notebooks', 'save_kernel', parameters);
                    return result.job;
                }
            }
        });
        if (!job) return;
        const show = { label: kit.t('jobs'), run: () => kit.go({ page: 'jobs' }) };
        if (job.status === 'failed' || job.status === 'unknown') kit.toast(job.error || kit.t('state_' + job.status), { tone: 'bad', action: show });
        else kit.toast(kit.t('job_created'), { tone: 'ok', action: show });
    }

    window.KaggleNotebookPage = { selectFiles, remoteRun, slugOf };

    window.KagglePages = window.KagglePages || {};
    window.KagglePages.notebook = {
        mount(host, route, kit) {
            let disposed = false;
            let editor = null;
            const open = () => window.KaggleNotebook(host, {
                kit,
                api: kit.api,
                t: key => kit.t(key),
                events: kit.hub.source,
                project: route.project,
                projectTitle: kit.project(route.project)?.title || route.project,
                file: route.file,
                windowId: kit.windowId,
                unavailable: operation => kit.can(operation.grant, operation.operation),
                isClosed: () => disposed || kit.disposed,
                exit: () => kit.up({ page: 'projects', project: route.project })
            });
            // The editor needs the project title and the grants before it builds its toolbar. It is built
            // here and nowhere else: the shell mounts this page like every other one.
            const load = () => {
                host.replaceChildren(kit.skeleton('text', 3), kit.skeleton('row', 2));
                Promise.all([kit.projects(), kit.refreshStatus()]).catch(() => {})
                    .then(() => (disposed || kit.disposed ? null : open()))
                    .then(instance => {
                        if (disposed) instance?.dispose();
                        else editor = instance;
                    })
                    .catch(error => { if (!disposed) host.replaceChildren(kit.failure(error, load)); });
            };
            load();
            return {
                dispose() {
                    disposed = true;
                    editor?.dispose();
                }
            };
        }
    };
})();
